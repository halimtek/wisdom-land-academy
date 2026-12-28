import { notFound } from 'next/navigation';
import { AlertTriangle } from 'lucide-react';
import { getI18n } from '@/i18n/page';
import { BookFileMissingError, getBookManifest } from '@/lib/book-pages';
import { pagesVersion, parsePageNumber } from '@/lib/page-images.mjs';
import { prisma } from '@/lib/prisma';
import BookReader from './book-reader';

type Props = { params: Promise<{ id: string }>; searchParams: Promise<{ page?: string | string[] }> };

// No Suspense or loading.tsx here on purpose: streamed content is revealed by a script,
// and the first page must also appear on old phones where scripts fail.
export default async function ReadBookPage({ params, searchParams }: Props) {
  const [{ id }, query, { m, path }] = await Promise.all([params, searchParams, getI18n()]);
  const book = await prisma.book.findUnique({ where: { id }, select: { id: true, title: true, author: true, isPublished: true, filePath: true } });
  if (!book || !book.isPublished) notFound();
  const backHref = path(`/library/books/${book.id}`);

  const manifest = await getBookManifest(book.filePath).catch((error: unknown) => {
    console.error(`[books] Could not open book ${book.id}`, error);
    return error instanceof Error ? error : new Error(String(error));
  });
  if (manifest instanceof Error) {
    const t = m.reader;
    const missing = manifest instanceof BookFileMissingError;
    const message = missing ? t.errMissing
      : manifest.name === 'PasswordException' ? t.errPassword
      : manifest.name === 'InvalidPDFException' ? t.errInvalid
      : t.errServer;
    return (
      <div className="wla-reader">
        <div className="wla-reader-overlay wla-reader-error" role="alert">
          <AlertTriangle size={40} aria-hidden="true" />
          <h2>{t.errTitle}</h2>
          <p>{message}</p>
          <div className="wla-reader-error-actions">
            {!missing && <a href={`/api/books/${book.id}/file`} className="wla-button wla-button-gold">{t.openPdf}</a>}
            <a href={backHref} className="wla-button wla-button-light">{t.backToBook}</a>
            <a href={path('/library')} className="wla-button wla-button-light">{t.library}</a>
          </div>
        </div>
      </div>
    );
  }

  return (
    <BookReader
      bookId={book.id}
      title={book.title}
      author={book.author}
      backHref={backHref}
      version={pagesVersion(book.filePath)}
      sizes={manifest.sizes}
      requestedPage={parsePageNumber(query.page)}
    />
  );
}
