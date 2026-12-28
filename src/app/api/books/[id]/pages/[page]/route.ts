import { NextResponse } from 'next/server';
import { BookFileMissingError, getPageImage } from '@/lib/book-pages';
import { canReadPublishedBook } from '@/lib/book-security.mjs';
import { pagesVersion, parsePageNumber, parsePageWidth } from '@/lib/page-images.mjs';
import { prisma } from '@/lib/prisma';

const fail = (error: string, status: number) => NextResponse.json({ error }, { status, headers: { 'Cache-Control': 'no-store' } });

/** One page of a PUBLISHED book as a JPEG. Unpublished and unknown books return 404. */
export async function GET(request: Request, context: { params: Promise<{ id: string; page: string }> }) {
  const { id, page: pageParam } = await context.params;
  const query = new URL(request.url).searchParams;
  const page = parsePageNumber(pageParam);
  const width = parsePageWidth(query.get('w'));
  if (!page || !width) return fail('Page not found.', 404);

  const book = await prisma.book.findUnique({ where: { id }, select: { filePath: true, isPublished: true } });
  if (!book || !canReadPublishedBook(book)) return fail('Book not found.', 404);

  try {
    const jpeg = await getPageImage(book.filePath, page, width);
    if (!jpeg) return fail('Page not found.', 404);
    // The address changes when the PDF is replaced, so this device may keep the picture.
    // "private": shared caches never hold it, so an unpublished book is not served to others.
    const current = query.get('v') === pagesVersion(book.filePath);
    return new Response(jpeg, {
      headers: {
        'Content-Type': 'image/jpeg',
        'Content-Length': String(jpeg.byteLength),
        'Cache-Control': current ? 'private, max-age=2592000, immutable' : 'no-store',
        'X-Content-Type-Options': 'nosniff',
      },
    });
  } catch (error) {
    console.error(`[books] Could not make page ${page} of book ${id}`, error);
    return error instanceof BookFileMissingError ? fail('Book file is unavailable.', 404) : fail('This page could not be prepared.', 500);
  }
}
