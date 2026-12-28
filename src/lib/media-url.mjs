// Addresses of school photos (logo, main photo, content photos).
//
// next/image keeps resized copies for hours and cannot be told to drop them, so the
// address carries a short version taken from the stored file's random name:
// /api/site-media/hero~1a2b3c4d. A replaced photo has a new file name, therefore a new
// address, and shows at once. The media route accepts only the current version, so
// made-up versions cannot be used to create endless resized copies.

/** Version of a stored image ("school-content/<uuid>.<ext>"), or null if it has none. */
export function mediaVersion(imagePath) {
  return /^school-content\/([0-9a-f]{8})-/.exec(imagePath ?? '')?.[1] ?? null;
}

/** Address of the image stored at `imagePath` for a media key ("logo", "hero", "content-<id>"). */
export function mediaUrl(key, imagePath) {
  const version = mediaVersion(imagePath);
  return `/api/site-media/${encodeURIComponent(key)}${version ? `~${version}` : ''}`;
}

/** Splits a requested "key~version"; version is null when the address has none. */
export function parseMediaKey(value) {
  const at = value.lastIndexOf('~');
  return at === -1 ? { key: value, version: null } : { key: value.slice(0, at), version: value.slice(at + 1) };
}
