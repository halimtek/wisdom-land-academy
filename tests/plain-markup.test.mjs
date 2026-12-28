import test from 'node:test';
import assert from 'node:assert/strict';
import { textBlocks } from '../src/lib/plain-markup.mjs';

test('headings, bold and paragraphs', () => {
  assert.deepEqual(textBlocks('# About us\nWe are **WLA** here.\n\nSecond.'), [
    { heading: true, parts: [{ text: 'About us', bold: false }] },
    { heading: false, parts: [{ text: 'We are ', bold: false }, { text: 'WLA', bold: true }, { text: ' here.', bold: false }] },
    { heading: false, parts: [{ text: 'Second.', bold: false }] },
  ]);
});

test('other text is left exactly as typed', () => {
  assert.deepEqual(textBlocks(null), []);
  for (const text of ['5 ** 2', '#1 school', '<b>hi</b>', '**open']) {
    assert.deepEqual(textBlocks(text), [{ heading: false, parts: [{ text, bold: false }] }]);
  }
});
