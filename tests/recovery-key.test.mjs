import test from 'node:test';
import assert from 'node:assert/strict';
import { recoveryIsEnabled, recoveryKeyMatches } from '../src/lib/recovery-key.mjs';

const KEY = 'k7Qm-2vXz-9TpL-4wRb-8sNc-1hJd';

test('password reset is off without a long enough key, whatever is typed', () => {
  for (const configured of [undefined, '', '   ', 'short', 'x'.repeat(23), ' '.repeat(40)]) {
    assert.equal(recoveryIsEnabled(configured), false);
    assert.equal(recoveryKeyMatches(configured, configured ?? ''), false);
  }
});

test('only the exact key matches; spaces around a pasted key are ignored', () => {
  assert.equal(recoveryKeyMatches(KEY, KEY), true);
  assert.equal(recoveryKeyMatches(KEY, ` ${KEY}\n`), true);
  for (const wrong of ['', KEY.slice(0, -1), `${KEY}x`, KEY.toLowerCase()]) assert.equal(recoveryKeyMatches(KEY, wrong), false);
});
