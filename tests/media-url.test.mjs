import test from 'node:test';
import assert from 'node:assert/strict';
import { mediaUrl, mediaVersion, parseMediaKey } from '../src/lib/media-url.mjs';

const first = 'school-content/1a2b3c4d-0000-4000-8000-000000000000.png';
const second = 'school-content/99887766-0000-4000-8000-000000000000.jpg';

test('a replaced photo gets a new address', () => {
  assert.equal(mediaUrl('hero', first), '/api/site-media/hero~1a2b3c4d');
  assert.notEqual(mediaUrl('hero', first), mediaUrl('hero', second));
});

test('the address parses back to its key and version', () => {
  assert.deepEqual(parseMediaKey('content-abc123~1a2b3c4d'), { key: 'content-abc123', version: '1a2b3c4d' });
  assert.deepEqual(parseMediaKey('book-cover-abc'), { key: 'book-cover-abc', version: null });
  assert.deepEqual(parseMediaKey('hero~'), { key: 'hero', version: '' });
});

test('unexpected file names have no version', () => {
  for (const path of [null, undefined, '', '../x.png']) assert.equal(mediaVersion(path), null);
  assert.equal(mediaUrl('logo', null), '/api/site-media/logo');
});
