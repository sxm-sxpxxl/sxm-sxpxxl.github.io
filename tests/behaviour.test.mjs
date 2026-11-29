import { test } from 'node:test';
import assert from 'node:assert/strict';
import { installDragGuard } from '../static/js/behaviour.js';

test('a picture is never dragged, a link is', () => {
  const listeners = {}; const doc = { addEventListener: (t, f) => (listeners[t] = f), removeEventListener() {} };
  installDragGuard(doc);
  const ev = (tag) => ({ target: { nodeType: 1, closest: (s) => (s.includes('img') && tag === 'IMG' ? {} : null) }, prevented: false, preventDefault() { this.prevented = true; } });
  const img = ev('IMG'), a = ev('A'); listeners.dragstart(img); listeners.dragstart(a);
  assert.equal(img.prevented, true); assert.equal(a.prevented, false);
});

test('the guard ignores non-element targets and can be removed', () => {
  const listeners = {}; const removed = [];
  const doc = { addEventListener: (t, f) => (listeners[t] = f), removeEventListener: (t, f) => removed.push([t, f]) };
  const off = installDragGuard(doc);
  const text = { target: { nodeType: 3 }, prevented: false, preventDefault() { this.prevented = true; } };
  listeners.dragstart(text);
  assert.equal(text.prevented, false);
  off();
  assert.deepEqual(removed, [['dragstart', listeners.dragstart]]);
});
