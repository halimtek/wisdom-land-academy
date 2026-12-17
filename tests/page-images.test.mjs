import assert from 'node:assert/strict';
import test from 'node:test';
import { isSafeBookPath } from '../src/lib/book-security.mjs';
import { derivedKeys, manifestKey, needsLargeImage, pageImageKey, pageImageUrl, pagesVersion, parseManifest, parsePageNumber, parsePageWidth } from '../src/lib/page-images.mjs';

const pdf = '027adf32-d84d-4e0f-a3c2-d3b584166e84.pdf';

test('stored names are safe, distinct per PDF and all covered by cleanup', () => {
  const keys = derivedKeys(pdf, 3);
  assert.equal(new Set(keys).size, 7);
  assert.ok(keys.every(isSafeBookPath));
  assert.ok(keys.includes(pageImageKey(pdf, 3, 1600)) && keys.at(-1) === manifestKey(pdf));
  assert.notEqual(manifestKey(pdf), manifestKey('127adf32-d84d-4e0f-a3c2-d3b584166e84.pdf'));
});

test('page address changes when the PDF is replaced', () => {
  assert.equal(pageImageUrl('b1', pagesVersion(pdf), 2, 1000), '/api/books/b1/pages/2?w=1000&v=d3b584166e84');
});

test('only whole positive pages and known widths are accepted', () => {
  assert.equal(parsePageNumber('12'), 12);
  for (const bad of ['0', '-1', '1.5', '1e3', '', '999999', undefined, ['1']]) assert.equal(parsePageNumber(bad), null);
  assert.equal(parsePageWidth(null), 1000);
  assert.equal(parsePageWidth('1600'), 1600);
  assert.equal(parsePageWidth('9999'), null);
});

test('phones keep the small picture; tablets and zoomed pages get the large one', () => {
  assert.equal(needsLargeImage(374, 3), false);
  assert.equal(needsLargeImage(374 * 2, 3), true);
  assert.equal(needsLargeImage(780, 2), true);
});

test('damaged manifests are rejected', () => {
  assert.deepEqual(parseManifest({ sizes: [[595, 842]] }), { sizes: [[595, 842]] });
  for (const bad of [null, {}, { sizes: [] }, { sizes: [[1]] }, { sizes: [[0, 5]] }]) assert.equal(parseManifest(bad), null);
});
