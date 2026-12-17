'use client';

import Link from 'next/link';
import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from 'react';
import {
  ArrowLeft, Bookmark, BookmarkCheck, ChevronLeft, ChevronRight, Library,
  Maximize, Minimize, X, ZoomIn, ZoomOut,
} from 'lucide-react';
import { PAGE_WIDTH, PAGE_WIDTH_LARGE, needsLargeImage, pageImageUrl } from '@/lib/page-images.mjs';
import { clampPage, progressPercent } from '@/lib/reading-state.mjs';
import { getReadingState, saveProgress, saveZoomPreference, toggleBookmarkFor, useReadingState } from '@/lib/reading-storage';
import { useReadingTracker } from '@/components/reading/use-reading-tracker';
import { ReaderChip, useIdleSignOut } from '@/components/reading/whos-reading';
import { useI18n } from '@/i18n/client';
import { fmt } from '@/i18n/locales.mjs';
import type { Messages } from '@/i18n/messages/en';
import '../../../library-v2.css';

/*
 * Single-page book reader. Every page is an ordinary picture made by the server
 * (src/lib/book-pages.ts), so it opens quickly on any phone or tablet:
 *
 * - The server sends the first page inside the HTML (StaticReader), with plain
 *   links for Previous/Next. That version works even where JavaScript does not run.
 * - The phone-sized picture is always shown first; tablets, computers and zoomed
 *   pages then switch to a sharper one once it has arrived.
 * - The neighbouring pages are downloaded ahead of time so page turns are instant.
 */

type Zoom = 'page-width' | 'page-fit' | number;
type Size = [number, number];
type FullscreenDoc = Document & { webkitFullscreenEnabled?: boolean; webkitFullscreenElement?: Element | null; webkitExitFullscreen?: () => void };
type FullscreenEl = HTMLElement & { webkitRequestFullscreen?: () => void };
type ReaderProps = {
  bookId: string; title: string; author: string | null; backHref: string;
  /** Changes when the PDF is replaced. */
  version: string;
  /** Width and height of every page, in PDF points. */
  sizes: Size[];
  /** Page asked for in the address (?page=), if any. */
  requestedPage: number | null;
};

const STALLED_MS = 25_000;
const RETRY_MS = 1_500;
const AUTO_RETRIES = 2;
const SHARPEN_DELAY_MS = 300;
const MIN_SCALE = 0.3;
const MAX_SCALE = 5;
const noopSubscribe = () => () => {};

function scaleFor([width, height]: Size, zoom: Zoom, stage: { w: number; h: number }) {
  if (typeof zoom === 'number') return zoom;
  const pad = stage.w < 600 ? 8 : 24;
  const fitWidth = Math.max(MIN_SCALE / 3, (stage.w - pad * 2) / width);
  return zoom === 'page-width' ? fitWidth : Math.max(MIN_SCALE / 3, Math.min(fitWidth, (stage.h - pad * 2) / height));
}

export default function BookReader(props: ReaderProps) {
  // Browser-only state (resume page, preferences) is read after hydration, never during SSR.
  const mounted = useSyncExternalStore(noopSubscribe, () => true, () => false);
  return mounted ? <ReaderInner {...props} /> : <StaticReader {...props} />;
}

/** The server-rendered reader: one picture and plain links, no JavaScript needed. */
function StaticReader({ bookId, title, author, backHref, version, sizes, requestedPage }: ReaderProps) {
  const { m } = useI18n();
  const t = m.reader;
  const total = sizes.length;
  const page = clampPage(requestedPage ?? 1, total);
  const [width, height] = sizes[page - 1];
  return (
    <div className="wla-reader">
      <header className="wla-reader-bar wla-reader-top">
        <a href={backHref} className="wla-reader-back" aria-label={t.backLabel}>
          <ArrowLeft size={22} aria-hidden="true" className="flip-rtl" />
          <span>{t.back}</span>
        </a>
        <div className="wla-reader-title">
          <strong dir="auto">{title}</strong>
          <span dir="auto">{author || m.common.schoolName}</span>
        </div>
      </header>
      <div className="wla-reader-stage">
        <div className="wla-reader-scroller">
          <div className="wla-page-wrap wla-page-wrap-static">
            {/* eslint-disable-next-line @next/next/no-img-element -- already sized by our server; must work without JavaScript */}
            <img className="wla-page-image" src={pageImageUrl(bookId, version, page, PAGE_WIDTH)} width={width} height={height} alt={fmt(t.pageOf, { n: page, total })} />
          </div>
        </div>
      </div>
      <footer className="wla-reader-bar wla-reader-bottom" aria-label={t.controls}>
        <div className="wla-reader-nav" dir="ltr">
          {page > 1 && <a className="wla-nav-button" href={`?page=${page - 1}`}><ChevronLeft size={26} aria-hidden="true" /><span>{t.previous}</span></a>}
          <span className="wla-page-form">{fmt(t.pageOf, { n: page, total })}</span>
          {page < total && <a className="wla-nav-button" href={`?page=${page + 1}`}><span>{t.next}</span><ChevronRight size={26} aria-hidden="true" /></a>}
        </div>
      </footer>
    </div>
  );
}

function subscribeFullscreen(cb: () => void) {
  document.addEventListener('fullscreenchange', cb);
  document.addEventListener('webkitfullscreenchange', cb);
  return () => {
    document.removeEventListener('fullscreenchange', cb);
    document.removeEventListener('webkitfullscreenchange', cb);
  };
}

function ReaderInner({ bookId, title, author, backHref, version, sizes, requestedPage }: ReaderProps) {
  const { m, path } = useI18n();
  const t: Messages['reader'] = m.reader;
  const rootRef = useRef<HTMLDivElement>(null);
  const scrollerRef = useRef<HTMLDivElement>(null);
  const touchRef = useRef<{ x: number; y: number; t: number } | null>(null);
  const saveTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const lastSaved = useRef('');

  // Frozen once per mount so saving progress never restarts loading.
  const [initial] = useState(() => {
    const state = getReadingState();
    return { page: clampPage(requestedPage ?? state.books[bookId]?.page ?? 1, sizes.length), zoom: (state.prefs.zoom === 'page-fit' ? 'page-fit' : 'page-width') as Zoom };
  });
  const numPages = sizes.length;
  const pageRef = useRef(initial.page);
  const scaleRef = useRef(1);

  const [page, setPage] = useState(initial.page);
  const [zoom, setZoom] = useState<Zoom>(initial.zoom);
  const [stage, setStage] = useState({ w: 0, h: 0 });
  const [loadedPage, setLoadedPage] = useState(0);
  const [failedPage, setFailedPage] = useState(0);
  const [tries, setTries] = useState({ page: 0, count: 0 });
  const [sharpSrc, setSharpSrc] = useState('');
  const [pageDraft, setPageDraft] = useState<string | null>(null);
  const [focus, setFocus] = useState(false);
  const [bookmarksOpen, setBookmarksOpen] = useState(false);
  const [resumeNotice, setResumeNotice] = useState(initial.page > 1 ? initial.page : 0);

  const [signedOutNotice, setSignedOutNotice] = useState(false);
  const readingState = useReadingState();
  const bookmarks = readingState.books[bookId]?.bookmarks ?? [];
  const isBookmarked = bookmarks.includes(page);
  const canFullscreen = useSyncExternalStore(
    noopSubscribe,
    () => Boolean(document.fullscreenEnabled || (document as FullscreenDoc).webkitFullscreenEnabled),
    () => false,
  );
  const isFullscreen = useSyncExternalStore(
    subscribeFullscreen,
    () => Boolean(document.fullscreenElement || (document as FullscreenDoc).webkitFullscreenElement),
    () => false,
  );

  // Progress is browser-local (localStorage) and only written when it actually changes.
  const flushProgress = useCallback(() => {
    if (saveTimer.current) { clearTimeout(saveTimer.current); saveTimer.current = null; }
    const key = `${pageRef.current}/${numPages}`;
    if (key === lastSaved.current) return;
    lastSaved.current = key;
    saveProgress(bookId, pageRef.current, numPages);
  }, [bookId, numPages]);

  // The address is only a starting point: after a reload, continue from the saved page instead.
  useEffect(() => {
    if (requestedPage !== null) window.history.replaceState(window.history.state, '', window.location.pathname);
  }, [requestedPage]);

  // Track the reading area size (rotation, focus mode, fullscreen, window resize).
  useEffect(() => {
    const el = scrollerRef.current;
    if (!el) return;
    let timer: ReturnType<typeof setTimeout> | null = null;
    let first = true;
    const measure = () => {
      const w = el.clientWidth;
      const h = el.clientHeight;
      setStage((prev) => (Math.abs(prev.w - w) < 2 && Math.abs(prev.h - h) < 2 ? prev : { w, h }));
    };
    const observer = new ResizeObserver(() => {
      if (first) { first = false; measure(); return; }
      if (timer) clearTimeout(timer);
      timer = setTimeout(measure, 150);
    });
    observer.observe(el);
    return () => {
      observer.disconnect();
      if (timer) clearTimeout(timer);
    };
  }, []);

  const size = sizes[page - 1];
  const scale = stage.w > 0 ? scaleFor(size, zoom, stage) : 0;
  useEffect(() => { if (scale > 0) scaleRef.current = scale; }, [scale]);

  const attempt = tries.page === page ? tries.count : 0;
  const phoneSrc = pageImageUrl(bookId, version, page, PAGE_WIDTH) + (attempt ? `&try=${attempt}` : '');
  const largeSrc = pageImageUrl(bookId, version, page, PAGE_WIDTH_LARGE);
  const pageLoaded = loadedPage === page;
  const pageError = failedPage === page && !pageLoaded;

  const tryAgain = useCallback(() => {
    const current = pageRef.current;
    setFailedPage(0);
    setTries((prev) => ({ page: current, count: prev.page === current ? prev.count + 1 : 1 }));
  }, []);

  // A picture that failed is asked for again by itself (weak Wi-Fi), then offers "Try again".
  const retryTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const onPageFailed = () => {
    if (attempt >= AUTO_RETRIES) { setFailedPage(page); return; }
    if (retryTimer.current) clearTimeout(retryTimer.current);
    retryTimer.current = setTimeout(() => { if (pageRef.current === page) tryAgain(); }, RETRY_MS);
  };
  useEffect(() => () => { if (retryTimer.current) clearTimeout(retryTimer.current); }, []);

  // Offer "Try again" when nothing arrives; the picture still appears if it comes later.
  useEffect(() => {
    if (pageLoaded) return;
    const timer = setTimeout(() => setFailedPage(page), STALLED_MS);
    return () => clearTimeout(timer);
  }, [page, pageLoaded, attempt]);

  // Once this page is visible, download its neighbours.
  useEffect(() => {
    if (!pageLoaded) return;
    for (const n of [page + 1, page + 2, page - 1]) {
      if (n >= 1 && n <= numPages) new Image().src = pageImageUrl(bookId, version, n, PAGE_WIDTH);
    }
  }, [bookId, version, page, pageLoaded, numPages]);

  // Larger screens and zoomed pages: switch to the sharper picture when it is ready.
  const wantsSharp = pageLoaded && scale > 0 && sharpSrc !== largeSrc && needsLargeImage(size[0] * scale, window.devicePixelRatio);
  useEffect(() => {
    if (!wantsSharp) return;
    const image = new Image();
    const timer = setTimeout(() => {
      image.onload = () => setSharpSrc(largeSrc);
      image.src = largeSrc;
    }, SHARPEN_DELAY_MS);
    return () => { clearTimeout(timer); image.onload = null; };
  }, [wantsSharp, largeSrc]);

  // Flush position when the tab is hidden or closed (Safari may not run unmount cleanup).
  useEffect(() => {
    const onHide = () => flushProgress();
    const onVisibility = () => { if (document.visibilityState === 'hidden') flushProgress(); };
    window.addEventListener('pagehide', onHide);
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      window.removeEventListener('pagehide', onHide);
      document.removeEventListener('visibilitychange', onVisibility);
      flushProgress();
    };
  }, [flushProgress]);

  const goTo = useCallback((target: number) => {
    const next = clampPage(target, numPages);
    if (next === pageRef.current) return;
    pageRef.current = next;
    setPage(next);
    setResumeNotice(0);
    scrollerRef.current?.scrollTo({ top: 0, left: 0 });
    if (saveTimer.current) clearTimeout(saveTimer.current);
    saveTimer.current = setTimeout(flushProgress, 800);
  }, [flushProgress, numPages]);

  const zoomBy = useCallback((factor: number) => {
    setZoom((current) => {
      const from = typeof current === 'number' ? current : scaleRef.current;
      return Math.round(Math.max(MIN_SCALE, Math.min(MAX_SCALE, from * factor)) * 100) / 100;
    });
  }, []);

  const setFit = (mode: 'page-width' | 'page-fit') => {
    setZoom(mode);
    saveZoomPreference(mode);
  };

  // Keyboard: arrows / Page Up / Page Down turn pages, + and - zoom.
  useEffect(() => {
    function onKey(event: KeyboardEvent) {
      const target = event.target as HTMLElement | null;
      if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.isContentEditable)) return;
      if (event.metaKey || event.ctrlKey || event.altKey) return;
      const key = event.key;
      if (key === 'ArrowRight' || key === 'PageDown') { event.preventDefault(); goTo(pageRef.current + 1); }
      else if (key === 'ArrowLeft' || key === 'PageUp') { event.preventDefault(); goTo(pageRef.current - 1); }
      else if (key === 'Home') { event.preventDefault(); goTo(1); }
      else if (key === 'End') { event.preventDefault(); goTo(numPages); }
      else if (key === '+' || key === '=') { event.preventDefault(); zoomBy(1.2); }
      else if (key === '-') { event.preventDefault(); zoomBy(1 / 1.2); }
    }
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [goTo, numPages, zoomBy]);

  // Horizontal swipe turns the page (only when the page isn't scrolled sideways).
  const onTouchStart = (event: React.TouchEvent) => {
    touchRef.current = event.touches.length === 1 ? { x: event.touches[0].clientX, y: event.touches[0].clientY, t: Date.now() } : null;
  };
  const onTouchEnd = (event: React.TouchEvent) => {
    const start = touchRef.current;
    touchRef.current = null;
    const el = scrollerRef.current;
    if (!start || !el || event.changedTouches.length !== 1) return;
    const dx = event.changedTouches[0].clientX - start.x;
    const dy = event.changedTouches[0].clientY - start.y;
    if (Date.now() - start.t > 700 || Math.abs(dx) < 60 || Math.abs(dx) < Math.abs(dy) * 1.5) return;
    const atRight = el.scrollLeft + el.clientWidth >= el.scrollWidth - 2;
    const atLeft = el.scrollLeft <= 2;
    if (dx < 0 && atRight) goTo(pageRef.current + 1);
    else if (dx > 0 && atLeft) goTo(pageRef.current - 1);
  };

  const toggleFullscreen = () => {
    const fsDoc = document as FullscreenDoc;
    if (document.fullscreenElement || fsDoc.webkitFullscreenElement) {
      if (document.exitFullscreen) void document.exitFullscreen().catch(() => undefined);
      else fsDoc.webkitExitFullscreen?.();
      return;
    }
    const el = rootRef.current as FullscreenEl | null;
    if (!el) return;
    if (el.requestFullscreen) void el.requestFullscreen().catch(() => undefined);
    else el.webkitRequestFullscreen?.();
  };

  const submitPage = (event: React.FormEvent) => {
    event.preventDefault();
    const value = Number(pageDraft);
    if (Number.isFinite(value) && value >= 1) goTo(Math.trunc(value));
    setPageDraft(null);
    (document.activeElement as HTMLElement | null)?.blur();
  };

  // Reading tracking for signed-in students ("Who's reading?"); anonymous reading is not tracked.
  const tracking = useReadingTracker({ bookId, page, numPages, ready: pageLoaded });
  useIdleSignOut(tracking.signedIn, () => setSignedOutNotice(true));
  // A signed-in student resumes from their own saved page (siblings may share this iPad).
  const resumedFromServer = useRef(false);
  useEffect(() => {
    if (requestedPage !== null || resumedFromServer.current || !tracking.serverPage) return;
    resumedFromServer.current = true;
    if (tracking.serverPage !== pageRef.current) { goTo(tracking.serverPage); setResumeNotice(tracking.serverPage); }
  }, [requestedPage, tracking.serverPage, goTo]);

  const percent = progressPercent({ page, numPages });
  const zoomLabel = scale > 0 ? `${Math.round(scale * 100)}%` : '–';

  return (
    <div ref={rootRef} className={`wla-reader${focus ? ' wla-reader-focus' : ''}`}>
      <header className="wla-reader-bar wla-reader-top">
        <Link href={backHref} className="wla-reader-back" aria-label={t.backLabel} onClick={flushProgress}>
          <ArrowLeft size={22} aria-hidden="true" className="flip-rtl" />
          <span>{t.back}</span>
        </Link>
        <div className="wla-reader-title">
          <strong dir="auto">{title}</strong>
          <span dir="auto">{author || m.common.schoolName}</span>
        </div>
        <ReaderChip />
        <Link href={path('/library')} className="wla-icon-button" aria-label={t.returnLibrary} title={t.library} onClick={flushProgress}>
          <Library size={22} aria-hidden="true" />
        </Link>
        {canFullscreen && (
          <button type="button" className="wla-icon-button" onClick={toggleFullscreen} aria-label={isFullscreen ? t.exitFullscreen : t.enterFullscreen}>
            {isFullscreen ? <Minimize size={22} aria-hidden="true" /> : <Maximize size={22} aria-hidden="true" />}
          </button>
        )}
        <div className="wla-reader-progress" role="progressbar" aria-label={t.progress} aria-valuemin={0} aria-valuemax={100} aria-valuenow={percent}>
          <span style={{ width: `${percent}%` }} />
        </div>
      </header>

      <div className="wla-reader-stage">
        <div
          ref={scrollerRef}
          className="wla-reader-scroller"
          onTouchStart={onTouchStart}
          onTouchEnd={onTouchEnd}
          onContextMenu={(event) => event.preventDefault()}
        >
          <div className="wla-page-wrap">
            {scale > 0 && (
              // eslint-disable-next-line @next/next/no-img-element -- already sized by our server
              <img
                key={`${page}:${attempt}`}
                className="wla-page-image"
                src={sharpSrc === largeSrc ? largeSrc : phoneSrc}
                style={{ width: Math.floor(size[0] * scale), height: Math.floor(size[1] * scale) }}
                alt={fmt(t.pageOf, { n: page, total: numPages })}
                draggable={false}
                onLoad={() => { setLoadedPage(page); setFailedPage(0); }}
                onError={onPageFailed}
              />
            )}
          </div>
        </div>

        {!pageLoaded && !pageError && (
          <div key={page} className="wla-page-status wla-page-status-wait" role="status"><span className="wla-spinner wla-spinner-small" /> {fmt(t.loadingPage, { n: page })}</div>
        )}

        {pageError && (
          <div className="wla-page-status wla-page-status-error" role="alert">
            {fmt(t.pageFailed, { n: page })}
            <button type="button" onClick={tryAgain}>{m.common.tryAgain}</button>
          </div>
        )}

        {resumeNotice > 1 && (
          <div className="wla-toast" role="status">
            <span>{fmt(t.continuing, { n: resumeNotice })}</span>
            <button type="button" onClick={() => { goTo(1); setResumeNotice(0); }}>{t.startOver}</button>
            <button type="button" aria-label={m.common.dismiss} onClick={() => setResumeNotice(0)}><X size={18} aria-hidden="true" /></button>
          </div>
        )}

        {tracking.finishedNow && (
          <div className="wla-toast wr-toast-finished" role="status">
            <span>{t.finishedToast}</span>
            <button type="button" aria-label={m.common.dismiss} onClick={tracking.dismissFinished}><X size={18} aria-hidden="true" /></button>
          </div>
        )}

        {signedOutNotice && (
          <div className="wla-toast" role="status">
            <span>{t.signedOutToast}</span>
            <button type="button" aria-label={m.common.dismiss} onClick={() => setSignedOutNotice(false)}><X size={18} aria-hidden="true" /></button>
          </div>
        )}

        {focus && (
          <button type="button" className="wla-focus-exit" onClick={() => setFocus(false)}>
            <Minimize size={18} aria-hidden="true" /> {t.showControls}
          </button>
        )}

        {bookmarksOpen && (
          <div className="wla-sheet-backdrop" onClick={() => setBookmarksOpen(false)}>
            <section className="wla-sheet" role="dialog" aria-modal="true" aria-label={t.bookmarks} onClick={(event) => event.stopPropagation()}>
              <header>
                <h2>{t.bookmarks}</h2>
                <button type="button" className="wla-icon-button wla-icon-dark" aria-label={t.closeBookmarks} onClick={() => setBookmarksOpen(false)}><X size={22} aria-hidden="true" /></button>
              </header>
              {bookmarks.length === 0 ? (
                <p className="wla-sheet-empty">{t.noBookmarks}</p>
              ) : (
                <ul>
                  {bookmarks.map((mark) => (
                    <li key={mark}>
                      <button type="button" onClick={() => { goTo(mark); setBookmarksOpen(false); }}>
                        <Bookmark size={18} aria-hidden="true" /> {fmt(t.pageN, { n: mark })}
                      </button>
                      <button type="button" className="wla-sheet-remove" aria-label={fmt(t.removeBookmark, { n: mark })} onClick={() => toggleBookmarkFor(bookId, mark, numPages)}>
                        <X size={18} aria-hidden="true" />
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </section>
          </div>
        )}
      </div>

      <footer className="wla-reader-bar wla-reader-bottom" aria-label={t.controls}>
        {/* Page order follows the PDF, not the interface language, so this stays left-to-right. */}
        <div className="wla-reader-nav" dir="ltr">
          <button type="button" className="wla-nav-button" onClick={() => goTo(page - 1)} disabled={page <= 1} aria-label={t.previousPage}>
            <ChevronLeft size={26} aria-hidden="true" /><span>{t.previous}</span>
          </button>
          <form className="wla-page-form" onSubmit={submitPage}>
            <label htmlFor="wla-page-input" className="wla-sr">{t.goToPage}</label>
            <input
              id="wla-page-input"
              className="wla-page-input"
              type="text"
              inputMode="numeric"
              pattern="[0-9]*"
              enterKeyHint="go"
              autoComplete="off"
             
              value={pageDraft ?? String(page)}
              onFocus={(event) => { setPageDraft(String(page)); event.currentTarget.select(); }}
              onChange={(event) => setPageDraft(event.target.value.replace(/\D/g, '').slice(0, 5))}
              onBlur={() => setPageDraft(null)}
            />
            <span aria-live="polite">{fmt(t.of, { total: numPages })}</span>
          </form>
          <button type="button" className="wla-nav-button" onClick={() => goTo(page + 1)} disabled={page >= numPages} aria-label={t.nextPage}>
            <span>{t.next}</span><ChevronRight size={26} aria-hidden="true" />
          </button>
        </div>
        <div className="wla-reader-tools">
          <button type="button" className="wla-chip wla-chip-icon" onClick={() => zoomBy(1 / 1.2)} disabled={scale <= MIN_SCALE} aria-label={t.zoomOut}><ZoomOut size={20} aria-hidden="true" /></button>
          <span className="wla-zoom-value" aria-label={fmt(t.zoom, { value: zoomLabel })}>{zoomLabel}</span>
          <button type="button" className="wla-chip wla-chip-icon" onClick={() => zoomBy(1.2)} disabled={scale >= MAX_SCALE} aria-label={t.zoomIn}><ZoomIn size={20} aria-hidden="true" /></button>
          <button type="button" className={`wla-chip${zoom === 'page-width' ? ' is-active' : ''}`} onClick={() => setFit('page-width')} aria-pressed={zoom === 'page-width'}>{t.fitWidth}</button>
          <button type="button" className={`wla-chip${zoom === 'page-fit' ? ' is-active' : ''}`} onClick={() => setFit('page-fit')} aria-pressed={zoom === 'page-fit'}>{t.fitPage}</button>
          <button type="button" className="wla-chip" onClick={() => toggleBookmarkFor(bookId, page, numPages)} aria-pressed={isBookmarked}>
            {isBookmarked ? <BookmarkCheck size={18} aria-hidden="true" /> : <Bookmark size={18} aria-hidden="true" />}
            {isBookmarked ? t.bookmarked : t.bookmark}
          </button>
          <button type="button" className="wla-chip" onClick={() => setBookmarksOpen(true)}>{t.savedPages}{bookmarks.length ? ` (${bookmarks.length})` : ''}</button>
          <button type="button" className="wla-chip" onClick={() => setFocus(true)}>{t.focus}</button>
        </div>
      </footer>
    </div>
  );
}
