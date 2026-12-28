import { createHash, timingSafeEqual } from 'node:crypto';

/** Shorter keys could be guessed, so they are treated as "not set up". */
export const MIN_RECOVERY_KEY_LENGTH = 24;

/** @param {string | undefined} configured the ADMIN_RECOVERY_KEY setting */
export function recoveryIsEnabled(configured) {
  return (configured ?? '').trim().length >= MIN_RECOVERY_KEY_LENGTH;
}

/**
 * Compares in constant time, so response times reveal nothing about the key.
 * @param {string | undefined} configured
 * @param {string} given
 */
export function recoveryKeyMatches(configured, given) {
  if (!recoveryIsEnabled(configured)) return false;
  const digest = (/** @type {string} */ value) => createHash('sha256').update(value.trim()).digest();
  return timingSafeEqual(digest(configured ?? ''), digest(given));
}
