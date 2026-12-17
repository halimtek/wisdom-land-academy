/*
 * Makes the page pictures of every book ahead of time, so even the first reader
 * does not wait. Safe to stop and run again: finished pages are skipped. PDFs and
 * the database are only read; pictures are added under book-pages/ in storage.
 *
 *   npm run books:prepare
 */
import 'dotenv/config';
import { prepareBookPages } from '../src/lib/book-pages';
import { prisma } from '../src/lib/prisma';

async function main() {
  const books = await prisma.book.findMany({ select: { title: true, filePath: true }, orderBy: { createdAt: 'asc' } });
  let problems = 0;
  for (const [index, book] of books.entries()) {
    const label = `[${index + 1}/${books.length}] ${book.title}`;
    try {
      const { total, failed } = await prepareBookPages(book.filePath);
      if (failed.length) problems += 1;
      console.log(`${label}: ${total - failed.length} of ${total} pages ready${failed.length ? ` (failed: ${failed.join(', ')})` : ''}`);
    } catch (error) {
      problems += 1;
      console.error(`${label}: could not be opened`, error);
    }
  }
  await prisma.$disconnect();
  process.exit(problems ? 1 : 0);
}

void main();
