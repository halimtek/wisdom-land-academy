// Names and sizes of the page pictures made from book PDFs (see book-pages.ts).

/** Phone-sized picture: always shown first. */
export const PAGE_WIDTH = 1000;
/** Sharper picture for tablets, computers and zooming in. */
export const PAGE_WIDTH_LARGE = 1600;
export const PAGE_WIDTHS = [PAGE_WIDTH, PAGE_WIDTH_LARGE];

/** Storage folder of one PDF's pictures. PDFs have random names, so a replaced PDF gets a new folder. */
const folder = (/** @type {string} */ filePath) => `book-pages/${filePath.replace(/\.pdf$/i, '')}`;

/** @param {string} filePath */
export const manifestKey = (filePath) => `${folder(filePath)}/manifest.json`;

/** @param {string} filePath @param {number} page @param {number} width */
export const pageImageKey = (filePath, page, width) => `${folder(filePath)}/w${width}/${page}.jpg`;

/** Every stored object made from a PDF with `numPages` pages. @param {string} filePath @param {number} numPages */
export function derivedKeys(filePath, numPages) {
  const keys = [];
  for (const width of PAGE_WIDTHS) for (let page = 1; page <= numPages; page++) keys.push(pageImageKey(filePath, page, width));
  keys.push(manifestKey(filePath)); // last: it says how many pictures there are to remove
  return keys;
}

/** Changes when the PDF is replaced, so browsers may keep pictures for a long time. @param {string} filePath */
export const pagesVersion = (filePath) => filePath.replace(/\.pdf$/i, '').replace(/[^a-zA-Z0-9]/g, '').slice(-12);

/** @param {string} bookId @param {string} version @param {number} page @param {number} width */
export const pageImageUrl = (bookId, version, page, width) => `/api/books/${encodeURIComponent(bookId)}/pages/${page}?w=${width}&v=${version}`;

/** A positive whole page number from a URL, or null. @param {unknown} value */
export function parsePageNumber(value) {
  return typeof value === 'string' && /^[1-9]\d{0,4}$/.test(value) ? Number(value) : null;
}

/** @param {string | null} value */
export function parsePageWidth(value) {
  const width = value === null ? PAGE_WIDTH : Number(value);
  return PAGE_WIDTHS.includes(width) ? width : null;
}

/** True if a page shown `cssWidth` wide on this screen looks better with the large picture. @param {number} cssWidth @param {number} pixelRatio */
export const needsLargeImage = (cssWidth, pixelRatio) => cssWidth * Math.min(pixelRatio || 1, 2) > PAGE_WIDTH * 1.1;

/** @param {unknown} value @returns {{ sizes: [number, number][] } | null} */
export function parseManifest(value) {
  const sizes = value && typeof value === 'object' && 'sizes' in value ? value.sizes : null;
  if (!Array.isArray(sizes) || sizes.length === 0) return null;
  const valid = sizes.every((s) => Array.isArray(s) && s.length === 2 && s.every((n) => Number.isFinite(n) && n > 0));
  return valid ? { sizes } : null;
}
