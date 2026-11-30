import { test } from 'node:test';
import assert from 'node:assert/strict';
import { copyText, copySay } from '../static/js/copy.js';

const denied = { writeText: async () => { throw new Error('denied'); } };

test('copy: clipboard first, then the old command, else false', async () => {
  assert.equal(await copyText('a', { clipboard: { writeText: async () => {} }, legacy: () => false }), true);
  assert.equal(await copyText('a', { clipboard: denied, legacy: () => true }), true);
  assert.equal(await copyText('a', { clipboard: undefined, legacy: () => false }), false);
  assert.equal(await copyText('a', { clipboard: denied, legacy: () => false }), false);
});

test('copy: the old command is not tried when the clipboard worked', async () => {
  let tried = false;
  await copyText('a', { clipboard: { writeText: async () => {} }, legacy: () => { tried = true; return true; } });
  assert.equal(tried, false);
});

const fakeEl = () => {
  const el = { textContent: 'copy', ok: false };
  el.classList = { toggle: (_, v) => { el.ok = v; }, remove: () => { el.ok = false; } };
  return el;
};

test('copySay: says it, then goes back to the old label', async () => {
  const el = fakeEl();
  copySay(el, true, 'copied ✓', 'copy', 20);
  assert.equal(el.textContent, 'copied ✓'); assert.equal(el.ok, true);
  await new Promise((r) => setTimeout(r, 60));
  assert.equal(el.textContent, 'copy'); assert.equal(el.ok, false);
});

test('copySay: a second call restarts the wait', async () => {
  const el = fakeEl();
  copySay(el, true, 'one', 'copy', 60);
  await new Promise((r) => setTimeout(r, 40));
  copySay(el, true, 'two', 'copy', 60);
  await new Promise((r) => setTimeout(r, 40));
  assert.equal(el.textContent, 'two');
  await new Promise((r) => setTimeout(r, 60));
  assert.equal(el.textContent, 'copy');
});
