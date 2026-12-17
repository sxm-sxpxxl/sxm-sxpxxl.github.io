import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readPage, readOut, textOf } from './helpers/site.mjs';

test('Metta Corpse copy, games and letters', () => {
  const html = readPage('/metta-corpse/'), t = textOf(html);
  for (const s of ['The games I am working toward. Two so far, both still more of a dream than a game.',
    'Both games are at the very start, so what you read here may still change as the work goes on.',
    'Light of Salva’s Tower', 'Auspicious Birthplace', 'then ↓']) assert.ok(t.includes(s), s);
  const lines = [...html.matchAll(/<span class="ln">([^<]+)<\/span>/g)].map(m => m[1]);
  assert.deepEqual(lines, ['You run, and it follows.', 'It wears a new face every time,', 'but you always know who it is.',
    'You are held so close you can’t breathe,', 'and still you are afraid of being let go.']);
  assert.match(html, /data-ab="LoST"/); assert.match(html, /data-ab="AB"/);
  assert.equal([...html.matchAll(/class="mc-meta">concept</g)].length, 2);
  assert.match(html, /<h1[^>]*class="[^"]*big[^"]*"[^>]*>Metta/);
});

test('Metta Corpse logo picture and the mark coefficients', () => {
  const html = readPage('/metta-corpse/');
  assert.match(html, /<img[^>]*src="\/img\/metta\/mc-logo-h\.png"[^>]*alt="Metta Corpse"/);
  for (const c of ['.mc-mark', '.mc-smoke', '.mc-pic']) assert.ok(html.includes(`class="${c.slice(1)}"`), c);
});

test('then ↓ stands 40px from each game, and the letters follow the chosen left variant', () => {
  const css = readOut('main.css').replace(/\s+/g, ' ');
  assert.match(css, /\.mc-link\s*\{[^}]*margin:\s*40px 0 40px 3px/);
  assert.doesNotMatch(css, /\.mc-link \+ \.mc-entry/);
  assert.match(css, /\.mc-entry::before\s*\{[^}]*content:\s*attr\(data-ab\)/);
});

// ---- the live background ----
import { mount, unmount } from '../static/js/pages/metta.js';

function withDom(fn) {
  const stubs = { document: { fonts: undefined }, window: { addEventListener() {}, removeEventListener() {} },
    cancelAnimationFrame() {}, requestAnimationFrame: () => 1 };
  const saved = {};
  for (const k of Object.keys(stubs)) { saved[k] = Object.getOwnPropertyDescriptor(globalThis, k); globalThis[k] = stubs[k]; }
  try { return fn(); } finally {
    for (const k of Object.keys(stubs)) { if (saved[k]) Object.defineProperty(globalThis, k, saved[k]); else delete globalThis[k]; }
  }
}
const fakePage = () => ({ isConnected: false, getClientRects: () => [], getBoundingClientRect: () => ({ width: 0 }), style: { setProperty() {} }, querySelectorAll: () => [], querySelector: () => null });
const fakeRoot = () => { const page = fakePage(); return { querySelector: (s) => (s === '#p-metta' ? page : null) }; };

test('mount puts the gloom scene on the live host, unmount takes it off', () => withDom(() => {
  const used = [], live = { use: (s) => used.push(s), pointer: () => null, canvas: () => ({}), dpr: 1 };
  mount(fakeRoot(), { live });
  assert.equal(used.length, 1);
  assert.equal(typeof used[0].init, 'function'); assert.equal(typeof used[0].step, 'function'); assert.equal(typeof used[0].draw, 'function');
  unmount();
  assert.equal(used.length, 2); assert.equal(used[1], null);
}));

test('mount without ctx.live puts nothing and does not fail', () => withDom(() => {
  assert.doesNotThrow(() => { mount(fakeRoot(), {}); unmount(); });
}));
