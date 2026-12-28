import 'server-only';

import path from 'node:path';
import type { PDFDocumentProxy } from 'pdfjs-dist';
import { PAGE_WIDTH, derivedKeys, manifestKey, pageImageKey, parseManifest } from '@/lib/page-images.mjs';
import { putObject, readWholeObject, removeObjects } from '@/lib/storage';

/*
 * Turns book PDFs into ordinary JPEG pictures, one per page.
 *
 * Phones used to download a PDF engine and draw every page themselves, which took
 * up to a minute (or never finished) on cheap or older devices. Now the server draws
 * each page once, keeps the picture next to the PDF in storage, and every device
 * only has to show an image. Pictures are made the first time a page is opened,
 * ahead of time after an upload, or for all books with `npm run books:prepare`.
 */

export type BookManifest = { sizes: [number, number][] };
export class BookFileMissingError extends Error { name = 'BookFileMissingError'; }

const JPEG_QUALITY = 72;
const MAX_PIXELS = 12_000_000; // very tall pages are drawn smaller
const IDLE_CLOSE_MS = 60_000;
const MAX_OPEN_PDFS = 2;
const MAX_CACHED_MANIFESTS = 300;

/* --------------------------- Open documents --------------------------- */

type OpenPdf = { doc: Promise<PDFDocumentProxy>; users: number; timer: ReturnType<typeof setTimeout> | null };
const openPdfs = new Map<string, OpenPdf>();

async function loadPdf(filePath: string) {
  const data = await readWholeObject(filePath);
  if (!data) throw new BookFileMissingError(`PDF ${filePath} is not in storage.`);
  const pdfjs = await import('pdfjs-dist/legacy/build/pdf.mjs');
  const assets = path.join(/* turbopackIgnore: true */ process.cwd(), 'node_modules', 'pdfjs-dist');
  return pdfjs.getDocument({
    data,
    cMapUrl: `${assets}/cmaps/`,
    cMapPacked: true,
    standardFontDataUrl: `${assets}/standard_fonts/`,
    wasmUrl: `${assets}/wasm/`,
    iccUrl: `${assets}/iccs/`,
    enableXfa: false,
    verbosity: pdfjs.VerbosityLevel.ERRORS,
  }).promise;
}

function closePdf(filePath: string, entry: OpenPdf) {
  if (entry.timer) clearTimeout(entry.timer);
  if (openPdfs.get(filePath) === entry) openPdfs.delete(filePath);
  entry.doc.then((doc) => doc.loadingTask.destroy()).catch(() => undefined);
}

/** Runs `work` with the opened PDF, which stays open briefly for the next pages. */
async function withPdf<T>(filePath: string, work: (doc: PDFDocumentProxy) => Promise<T>): Promise<T> {
  let entry = openPdfs.get(filePath);
  if (!entry) {
    entry = { doc: loadPdf(filePath), users: 0, timer: null };
    openPdfs.set(filePath, entry);
  }
  const current = entry;
  if (current.timer) { clearTimeout(current.timer); current.timer = null; }
  current.users += 1;
  try {
    return await work(await current.doc);
  } catch (error) {
    if (openPdfs.get(filePath) === current) openPdfs.delete(filePath); // reopen next time
    throw error;
  } finally {
    current.users -= 1;
    if (current.users === 0) {
      if (openPdfs.get(filePath) !== current) closePdf(filePath, current);
      else {
        current.timer = setTimeout(() => closePdf(filePath, current), IDLE_CLOSE_MS);
        current.timer.unref?.();
        for (const [key, other] of openPdfs) {
          if (openPdfs.size <= MAX_OPEN_PDFS) break;
          if (other !== current && other.users === 0) closePdf(key, other);
        }
      }
    }
  }
}

/* ------------------------------ Work queue ------------------------------ */

// Drawing is CPU and memory heavy: one page at a time, and a class opening the
// same page at once shares one drawing.
let queue: Promise<unknown> = Promise.resolve();
const inFlight = new Map<string, Promise<unknown>>();

function once<T>(key: string, work: () => Promise<T>): Promise<T> {
  const running = inFlight.get(key) as Promise<T> | undefined;
  if (running) return running;
  const result = queue.then(work).finally(() => inFlight.delete(key));
  inFlight.set(key, result);
  queue = result.catch(() => undefined);
  return result;
}

async function store(key: string, bytes: Uint8Array<ArrayBuffer>, type: string) {
  try {
    await putObject(key, new File([bytes], 'page', { type }), type);
  } catch (error) {
    // Another server may have stored the same picture first. Otherwise the reader still
    // gets this picture and the next request tries to store it again.
    if ((error as NodeJS.ErrnoException).code === 'EEXIST' || /KeyAlreadyExists|Duplicate|HTTP 409/.test(String(error))) return;
    console.error(`[book-pages] Could not store ${key}`, error);
  }
}

/* ------------------------------- Manifest ------------------------------- */

const manifests = new Map<string, BookManifest>();

function remember(filePath: string, manifest: BookManifest) {
  if (manifests.size >= MAX_CACHED_MANIFESTS) manifests.delete(manifests.keys().next().value!);
  manifests.set(filePath, manifest);
  return manifest;
}

async function storedManifest(filePath: string): Promise<BookManifest | null> {
  const cached = manifests.get(filePath);
  if (cached) return cached;
  const bytes = await readWholeObject(manifestKey(filePath));
  if (!bytes) return null;
  const manifest = parseManifest(JSON.parse(new TextDecoder().decode(bytes))) as BookManifest | null;
  return manifest ? remember(filePath, manifest) : null;
}

/** Number of pages and the size of each one (PDF points, rotation applied). */
export async function getBookManifest(filePath: string): Promise<BookManifest> {
  return (await storedManifest(filePath)) ?? once(manifestKey(filePath), () => withPdf(filePath, async (doc) => {
    const sizes: [number, number][] = [];
    for (let n = 1; n <= doc.numPages; n++) {
      const { width, height } = (await doc.getPage(n)).getViewport({ scale: 1 });
      sizes.push([Math.round(width), Math.round(height)]);
    }
    await store(manifestKey(filePath), new TextEncoder().encode(JSON.stringify({ sizes })), 'application/json');
    return remember(filePath, { sizes });
  }));
}

/* ------------------------------- Pictures ------------------------------- */

type NodeCanvas = { canvas: HTMLCanvasElement & { data(): Buffer } };
type CanvasFactory = { create(width: number, height: number): NodeCanvas; destroy(target: NodeCanvas): void };

async function drawPage(doc: PDFDocumentProxy, pageNumber: number, width: number) {
  const { default: sharp } = await import('sharp');
  const page = await doc.getPage(pageNumber);
  const base = page.getViewport({ scale: 1 });
  const scale = Math.min(width / base.width, Math.sqrt(MAX_PIXELS / (base.width * base.height)));
  const viewport = page.getViewport({ scale });
  const size = { width: Math.max(1, Math.round(viewport.width)), height: Math.max(1, Math.round(viewport.height)) };
  const factory = doc.canvasFactory as CanvasFactory;
  const target = factory.create(size.width, size.height);
  try {
    await page.render({ canvas: target.canvas, viewport }).promise;
    const jpeg = await sharp(target.canvas.data(), { raw: { ...size, channels: 4 } })
      .flatten({ background: '#ffffff' })
      .jpeg({ quality: JPEG_QUALITY, mozjpeg: true }) // progressive: a rough page appears early on slow networks
      .toBuffer();
    return new Uint8Array(jpeg);
  } finally {
    factory.destroy(target);
    page.cleanup();
  }
}

/** The JPEG of one page, or null if the book has no such page. */
export async function getPageImage(filePath: string, page: number, width: number) {
  const key = pageImageKey(filePath, page, width);
  const stored = await readWholeObject(key);
  if (stored) return stored;
  if (page > (await getBookManifest(filePath)).sizes.length) return null;
  return once(key, async () => {
    const jpeg = await withPdf(filePath, (doc) => drawPage(doc, page, width));
    await store(key, jpeg, 'image/jpeg');
    return jpeg;
  });
}

/** Makes the phone-sized pictures of a book ahead of time, up to a time limit. */
export async function prepareBookPages(filePath: string, { maxMs = Infinity }: { maxMs?: number } = {}) {
  const started = Date.now();
  const total = (await getBookManifest(filePath)).sizes.length;
  const failed: number[] = [];
  let page = 1;
  for (; page <= total && Date.now() - started < maxMs; page++) {
    try {
      await getPageImage(filePath, page, PAGE_WIDTH);
    } catch (error) {
      failed.push(page);
      console.error(`[book-pages] Could not draw page ${page} of ${filePath}`, error);
    }
  }
  return { total, done: page - 1 - failed.length, failed };
}

/** Removes everything made from a PDF that was replaced or deleted. Never throws. */
export async function removeBookPages(filePath: string) {
  try {
    const manifest = await storedManifest(filePath);
    manifests.delete(filePath);
    if (manifest) await removeObjects(derivedKeys(filePath, manifest.sizes.length));
  } catch (error) {
    console.error(`[book-pages] Could not remove the page pictures of ${filePath}`, error);
  }
}
