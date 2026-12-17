import type { NextConfig } from "next";

// Next.js 16 (Turbopack) build.
//
// NOTE: `cacheComponents` and `partialPrefetching` are intentionally disabled
// (`partialPrefetching` requires `cacheComponents`). Caching uses route segment
// config instead: the homepage and other public pages export
// `revalidate = 300`, so they are cached and refreshed at most every five
// minutes, and admin changes refresh them immediately via
// `revalidatePublicPages()` (src/lib/revalidate-public.ts). Admin, login and
// reader pages still render per request.
// Files the book page renderer (src/lib/book-pages.ts) opens at run time; output
// tracing cannot see them, and Vercel only ships files that are traced.
const pdfRendererFiles = [
  'node_modules/pdfjs-dist/legacy/build/pdf.mjs',
  'node_modules/pdfjs-dist/legacy/build/pdf.worker.mjs',
  'node_modules/pdfjs-dist/{cmaps,standard_fonts,wasm,iccs}/**/*',
  'node_modules/@napi-rs/canvas*/**/*',
];

const nextConfig: NextConfig = {
  turbopack: {},
  serverExternalPackages: ['pdfjs-dist', '@napi-rs/canvas'],
  outputFileTracingIncludes: {
    '/api/books/**': pdfRendererFiles,
    '/api/admin/books': pdfRendererFiles,
    '/*/library/books/**': pdfRendererFiles,
  },
  images: {
    // Only these local paths may be optimized, and only without a query string.
    // Without this, any query string creates a new cache entry and a new image
    // transformation, so the monthly optimization quota could be exhausted by
    // requesting the same image with endless variants.
    localPatterns: [
      { pathname: '/api/site-media/**', search: '' },
      { pathname: '/images/**', search: '' },
    ],
  },
};

export default nextConfig;
