import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, statSync } from 'node:fs';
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
  assert.match(html, /<img[^>]*src="\/img\/metta\/mc-logo-h\.webp"[^>]*width="2560"[^>]*height="1440"[^>]*alt="Metta Corpse"/);
  const webp = new URL('../static/img/metta/mc-logo-h.webp', import.meta.url);
  assert.ok(existsSync(webp), 'the logo file is there');
  assert.ok(statSync(webp).size <= 2600 * 1024, `the logo weighs ${statSync(webp).size}`);   // the author chose lossless alpha (2.49 MB) over the 0.79 MB cut
  assert.ok(!existsSync(new URL('../static/img/metta/mc-logo-h.png', import.meta.url)), 'the heavy PNG is not shipped');
  // a phone picks the 1280 px copy (the logo is ~105% of the window wide: 375 px x 3 = ~1200 device px), a wide screen the full one
  const img = html.match(/<img[^>]*mc-logo-h\.webp[^>]*>/)[0];
  assert.match(img, /srcset="\/img\/metta\/mc-logo-h-1280\.webp 1280w, \/img\/metta\/mc-logo-h\.webp 2560w"/);
  assert.match(img, /sizes="105vw"/);
  const small = new URL('../static/img/metta/mc-logo-h-1280.webp', import.meta.url);
  assert.ok(existsSync(small) && statSync(small).size <= 700 * 1024, 'the phone copy is there and light');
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
  const restore = () => { for (const k of Object.keys(stubs)) { if (saved[k]) Object.defineProperty(globalThis, k, saved[k]); else delete globalThis[k]; } };
  let out;
  try { out = fn(); } catch (e) { restore(); throw e; }
  if (out && typeof out.then === 'function') return out.finally(restore);   // an async body keeps the stubs until it is done
  restore();
  return out;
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

// ---- the ash on the games' text ----
import { ashCover } from '../static/js/pages/metta.js';

// a page that counts what is put on it: children, classes, listeners
function ashRoot() {
  const classes = new Set(), L = {}, children = [];
  const page = { ...fakePage(), children, L,
    classList: { add: (c) => classes.add(c), remove: (c) => classes.delete(c), contains: (c) => classes.has(c) },
    appendChild: (c) => { children.push(c); c.remove = () => children.splice(children.indexOf(c), 1); return c; },
    addEventListener: (t, fn) => (L[t] ||= []).push(fn), removeEventListener: (t, fn) => { L[t] = (L[t] || []).filter(f => f !== fn); } };
  return { page, root: { querySelector: (s) => (s === '#p-metta' ? page : null) } };
}
function withAshDom(fn) {
  const winL = {}, made = [];
  const canvas = () => { const c = { style: {}, classList: { add() {} }, setAttribute() {}, getContext: () => ({}), getBoundingClientRect: () => ({ left: 0, top: 0 }) }; made.push(c); return c; };
  const stubs = {
    document: { fonts: undefined, hidden: false, documentElement: { classList: { contains: () => false } }, createElement: canvas, addEventListener() {}, removeEventListener() {} },
    window: { devicePixelRatio: 1, matchMedia: () => ({ matches: false }), addEventListener: (t, f) => (winL[t] ||= []).push(f), removeEventListener: (t, f) => { winL[t] = (winL[t] || []).filter(x => x !== f); } },
    cancelAnimationFrame() {}, requestAnimationFrame: () => 1, performance: { now: () => 0 },
  };
  const saved = {};
  for (const k of Object.keys(stubs)) { saved[k] = Object.getOwnPropertyDescriptor(globalThis, k); Object.defineProperty(globalThis, k, { value: stubs[k], configurable: true, writable: true }); }
  try { return fn({ winL, made }); } finally {
    for (const k of Object.keys(stubs)) { if (saved[k]) Object.defineProperty(globalThis, k, saved[k]); else delete globalThis[k]; }
  }
}
const listening = (L) => Object.entries(L).filter(([k]) => k.startsWith("pointer")).reduce((n, [, a]) => n + a.length, 0);   // the pointer ones: the letters listen to resizes

test('mount lays the ash canvas on the page once the boot is over; unmount takes it all off', () => withAshDom(({ winL }) => {
  const { page, root } = ashRoot();
  let later = null;
  mount(root, { reducedMotion: false, now: () => 0, afterBoot: (fn) => { later = fn; return () => { later = null; }; } });
  assert.equal(page.children.length, 0, 'nothing under the boot screen');
  later();
  assert.equal(page.children.length, 1, 'the canvas');
  assert.ok(ashCover() && typeof ashCover().frame === 'function');
  assert.ok(listening(page.L) > 0 && listening(winL) > 0);
  unmount();
  assert.equal(page.children.length, 0);
  assert.equal(listening(page.L), 0); assert.equal(listening(winL), 0);
  assert.ok(!page.classList.contains('ash-cover'));
  assert.equal(ashCover(), null);
}));

test('unmount before the boot ends forgets the ash', () => withAshDom(() => {
  const { root } = ashRoot();
  let forgot = false;
  mount(root, { reducedMotion: false, now: () => 0, afterBoot: () => () => { forgot = true; } });
  unmount();
  assert.ok(forgot);
}));

test('under reduced motion there is no ash: no canvas, no classes, no listeners', () => withAshDom(({ winL, made }) => {
  const { page, root } = ashRoot();
  mount(root, { reducedMotion: true, now: () => 0, afterBoot: (fn) => { fn(); return () => {}; } });
  assert.equal(made.length, 0); assert.equal(page.children.length, 0);
  assert.ok(!page.classList.contains('ash-cover'));
  assert.equal(listening(page.L), 0); assert.equal(listening(winL), 0);
  unmount();
}));

// ---- the logo waits for its decoding ----
function logoRoot(img) {
  const classes = new Set();
  const page = { ...fakePage(), classList: { add: (c) => classes.add(c), remove: (c) => classes.delete(c), contains: (c) => classes.has(c) },
    querySelector: (s) => (s === '.mc-pic img' ? img : null) };
  return { classes, root: { querySelector: (s) => (s === '#p-metta' ? page : null) } };
}
const later = () => new Promise((r) => setImmediate(r));

test('an unloaded logo hides the page until it is decoded', () => withDom(async () => {
  let done; const img = { complete: false, naturalWidth: 0, decode: () => new Promise((r) => (done = r)) };
  const { classes, root } = logoRoot(img);
  mount(root, {});
  assert.ok(classes.has('mc-wait'));
  done(); await later();
  assert.ok(!classes.has('mc-wait'));
  unmount();
}));

test('a loaded logo never hides the page', () => withDom(() => {
  const img = { complete: true, naturalWidth: 1280, decode: () => Promise.resolve() };
  const { classes, root } = logoRoot(img);
  mount(root, {});
  assert.ok(!classes.has('mc-wait'));
  unmount();
}));

test('a logo that fails to decode shows the page all the same', () => withDom(async () => {
  let fail; const img = { complete: false, naturalWidth: 0, decode: () => new Promise((_, r) => (fail = r)) };
  const { classes, root } = logoRoot(img);
  mount(root, {});
  assert.ok(classes.has('mc-wait'));
  fail(new Error('x')); await later();
  assert.ok(!classes.has('mc-wait'));
  unmount();
}));

test('without decode() the load and error events end the wait', () => withDom(() => {
  const L = {}, img = { complete: false, naturalWidth: 0,
    addEventListener: (t, fn) => (L[t] ||= []).push(fn), removeEventListener: (t, fn) => { L[t] = (L[t] || []).filter(f => f !== fn); } };
  const { classes, root } = logoRoot(img);
  mount(root, {});
  assert.ok(classes.has('mc-wait'));
  L.load[0]();
  assert.ok(!classes.has('mc-wait'));
  unmount();
  assert.equal((L.load || []).length, 0); assert.equal((L.error || []).length, 0);
}));

test('unmount before the decoding settles leaves the page alone', () => withDom(async () => {
  let done; const img = { complete: false, naturalWidth: 0, decode: () => new Promise((r) => (done = r)) };
  const { classes, root } = logoRoot(img);
  mount(root, {});
  unmount();
  assert.doesNotThrow(() => done());
  await later();
  assert.ok(classes.has('mc-wait'), 'the dead page is not touched');
}));

test('the logo is invisible while it waits and fades in, but not under reduced motion', () => {
  const css = readOut('main.css').replace(/\s+/g, ' ');
  assert.match(css, /#p-metta\.mc-wait \.mc-pic img\s*\{[^}]*opacity:\s*0/);
  assert.match(css, /\.mc-pic img\s*\{[^}]*transition:\s*opacity \.35s ease-out/);
  assert.match(css, /prefers-reduced-motion:\s*reduce\)\s*\{.*?\.mc-pic img\s*\{[^}]*transition:\s*none/);
});
