import { test } from 'node:test';
import assert from 'node:assert/strict';
import { storeSize, mountCover } from '../static/js/metta/cover-dom.js';
import { stepCover } from '../static/js/metta/cover.js';
import { readOut } from './helpers/site.mjs';

// ---- storeSize ----

test('storeSize: whole device pixels, a pixel ratio of at most 2, at most 8 Mp', () => {
  assert.deepEqual(storeSize(1400, 1300, 2), { width: 2800, height: 2600, scale: 2 });
  const tall = storeSize(1400, 4000, 2);
  assert.ok(Number.isInteger(tall.width) && Number.isInteger(tall.height));
  assert.ok(tall.width * tall.height <= 8e6, `${tall.width} x ${tall.height}`);
  assert.ok(tall.width > 1400 && tall.height > 4000);
  assert.equal(tall.scale, tall.width / 1400);
  assert.deepEqual(storeSize(800, 600, 3), storeSize(800, 600, 2));
  assert.deepEqual(storeSize(800, 600, 1), { width: 800, height: 600, scale: 1 });
});

// ---- a small fake page ----

function recorder() {
  const calls = [], props = {};
  const ctx = new Proxy({}, {
    get(_, k) {
      if (k === 'calls') return calls;
      if (k === 'createImageData') return (w, h) => ({ width: w, height: h, data: new Uint8ClampedArray(w * h * 4) });
      if (k in props) return props[k];
      return (...a) => { calls.push([k, ...a]); };
    },
    set(_, k, v) { props[k] = v; return true; },
  });
  return ctx;
}

function el(tag = 'div', rect = { left: 0, top: 0, width: 0, height: 0 }) {
  const classes = new Set(), L = {};
  const e = {
    tag, children: [], parent: null, style: {}, attrs: {}, L,
    classList: { add: (...c) => c.forEach(x => classes.add(x)), remove: (...c) => c.forEach(x => classes.delete(x)),
      contains: (c) => classes.has(c), toggle: (c, f) => ((f ?? !classes.has(c)) ? classes.add(c) : classes.delete(c)) },
    setAttribute(k, v) { e.attrs[k] = String(v); },
    removeAttribute(k) { delete e.attrs[k]; },
    appendChild(c) { c.parent = e; e.children.push(c); return c; },
    remove() { if (e.parent) { e.parent.children = e.parent.children.filter(x => x !== e); e.parent = null; } },
    addEventListener(t, fn) { (L[t] ||= []).push(fn); },
    removeEventListener(t, fn) { L[t] = (L[t] || []).filter(f => f !== fn); },
    fire(t, ev = {}) { (L[t] || []).slice().forEach(fn => fn({ type: t, ...ev })); },
    getBoundingClientRect: () => ({ ...rect, right: rect.left + rect.width, bottom: rect.top + rect.height }),
  };
  return e;
}

const RND = (a, b) => (a === 0 && b === 1 ? 0.999 : (a + b) / 2);   // no dust: only the letter grains, in cell centres

// one game: the field around a 60 x 20 text at (100, 100); its letter a 20 x 20 square of ink at (lx, ly);
// the text raster has ink over the text box
function block({ x = 100, y = 100, w = 60, lx = 100, ly = 100, ls = 20 } = {}) {
  return { ei: 0, x, y, w, h: 20, letter: { text: 'L', x: lx, y: ly, size: ls, font: '20px D', ls: '0px' },
    runs: [{ s: 'abc', x, y, font: '12px T', size: 12, color: '#fff', ls: '0px' }] };
}

function scene({ boot = false, fonts = true, film = [], lay = [block()], io = true } = {}) {
  const page = el('div', { left: 0, top: 0, width: 800.6, height: 600.4 }), list = el('div'), entry = el('div'), pic = el('div');
  entry.contains = (n) => n === entry || (n && n.owner === entry);
  pic.getAnimations = () => film;
  page.querySelector = (s) => ({ '.mc-list': list, '.mc-pic': pic }[s] || null);
  page.querySelectorAll = (s) => (s === '.mc-entry' ? [entry] : []);
  const rootEl = el('html');
  if (boot) rootEl.classList.add('boot');
  const canvases = [], st = { fonts, sel: null, rafs: [], t: 0, layoutCalls: 0, letterCalls: 0, textCalls: 0, sweeps: [], io: null, lay };
  const doc = {
    hidden: false, documentElement: rootEl, L: {},
    fonts: { check: () => st.fonts },
    createElement(t) {
      const c = el(t, { left: 0, top: 0, width: 800, height: 600 });
      if (t === 'canvas') { c.width = 300; c.height = 150; const g = recorder(); c.getContext = () => g; c.g = g; canvases.push(c); }
      return c;
    },
    addEventListener(t, fn) { (doc.L[t] ||= []).push(fn); },
    removeEventListener(t, fn) { doc.L[t] = (doc.L[t] || []).filter(f => f !== fn); },
  };
  class IO {
    constructor(cb) { st.io = { cb, observed: [], off: false }; }
    observe(x) { st.io.observed.push(x); }
    disconnect() { st.io.off = true; }
  }
  const win = el('window');
  win.devicePixelRatio = 1;
  win.getSelection = () => st.sel;
  if (io) win.IntersectionObserver = IO;
  const raster = () => ({
    letter: (l) => { st.letterCalls++; return { w: l.size, h: l.size, alpha: new Uint8Array(l.size * l.size).fill(255), ox: 0, oy: 0 }; },
    text: (f) => {
      st.textCalls++;
      const alpha = new Uint8Array(f.w * f.h);
      for (let yy = 26; yy < 46; yy++) for (let xx = 26; xx < 86; xx++) alpha[yy * f.w + xx] = 255;
      return { w: f.w, h: f.h, alpha, scale: 1 };
    },
  });
  const layout = () => { st.layoutCalls++; return structuredClone(st.lay); };
  st.steps = 0;
  const step = (...a) => { st.steps++; return stepCover(...a); };
  const timers = new Map(); let timerN = 0;
  const opts = { doc, win, setTimeout: (fn, ms) => { timers.set(++timerN, { fn, ms }); return timerN; }, clearTimeout: (id) => timers.delete(id), raf: (fn) => st.rafs.push(fn), now: () => st.t, coarse: false, rnd: RND,
    onSweep: (...a) => st.sweeps.push(a), layout, raster, step };
  const target = { owner: entry, closest: (s) => (s === '.mc-entry' ? entry : null) };
  const tick = (t) => { st.t = t; const q = st.rafs; st.rafs = []; q.forEach(fn => fn()); };
  const down = (x, y, pointerType = 'mouse', button = 0) => list.fire('pointerdown', { pointerType, button, buttons: 1 << (button === 2 ? 1 : 0), clientX: x, clientY: y, target });
  // a move over the list bubbles up to the window
  const move = (x, y, pointerType = 'mouse', buttons = 1) => { const ev = { pointerType, buttons, clientX: x, clientY: y, target }; list.fire('pointermove', ev); win.fire('pointermove', ev); };
  // a key on the focused entry bubbles up to the list; the event notes whether the page's own default was stopped
  const key = (k, extra = {}) => { const ev = { key: k, target, prevented: false, preventDefault() { ev.prevented = true; }, ...extra }; list.fire('keydown', ev); return ev; };
  const ash = () => page.children.find(c => c.tag === 'canvas');
  const hold = () => { for (const [id, t] of [...timers]) { timers.delete(id); t.fn(); } };
  return { page, list, entry, pic, doc, win, st, opts, timers, hold, tick, down, move, key, ash, canvases, mount: () => mountCover(page, opts) };
}

// ---- mounting ----

test('mount puts the ash canvas over the whole page, in whole CSS pixels, and builds the ash', () => {
  const s = scene(), c = s.mount();
  const cv = s.ash();
  assert.ok(cv, 'canvas in the page');
  assert.ok(cv.classList.contains('mc-ash'));
  assert.equal(cv.attrs['aria-hidden'], 'true');
  assert.equal(cv.style.width, '800px'); assert.equal(cv.style.height, '600px');
  assert.equal(cv.width, 800); assert.equal(cv.height, 600);
  assert.ok(s.page.classList.contains('ash-cover'));
  assert.equal(s.st.letterCalls, 1);
  c.stop();
});

test('under the boot screen nothing is measured nor rastered; after bootend the ash is built', () => {
  const s = scene({ boot: true }), c = s.mount();
  c.frame(0.5); s.tick(0); s.tick(100);
  assert.equal(s.st.layoutCalls, 0); assert.equal(s.st.letterCalls, 0);
  assert.ok(!s.page.classList.contains('ash-cover'));
  s.doc.documentElement.classList.remove('boot');
  (s.doc.L.bootend || []).slice().forEach(fn => fn());
  assert.ok(s.st.layoutCalls >= 1); assert.equal(s.st.letterCalls, 1);
  assert.ok(s.page.classList.contains('ash-cover'));
  c.stop();
});

test('while document.fonts.check is false there is no ash and the text shows; once true the ash is built', () => {
  const s = scene({ fonts: false }), c = s.mount();
  c.frame(0.25); c.frame(0.25);
  assert.ok(!s.page.classList.contains('ash-cover'));
  assert.equal(s.st.letterCalls, 0);
  s.st.fonts = true;
  c.frame(0.25); c.frame(0.25);
  assert.ok(s.page.classList.contains('ash-cover'));
  assert.equal(s.st.letterCalls, 1);
  c.stop();
});

// ---- the hand ----

// the letter grain alone at (402, 402), outside the field
const far = () => [block({ lx: 400, ly: 400, ls: 4 })];

test('a pressed mouse on a closed entry and its moves give a hand; moves without a press do not', () => {
  const s = scene({ lay: far() }), c = s.mount();
  s.move(402, 402); c.frame(0.1); c.frame(0.1);
  assert.equal(s.st.sweeps.length, 0);
  s.down(477, 402); c.frame(0.1);
  assert.equal(s.st.sweeps.length, 1);
  assert.deepEqual(s.st.sweeps[0], [0, 1, 0.1]);   // the grain 75 px away is in the mouse's 80
  s.move(487, 402); c.frame(0.1);
  assert.equal(s.st.sweeps.length, 2);
  assert.ok(Math.abs(s.st.sweeps[1][0] - 100) < 1e-6);
  c.stop();
});

test('a finger is a hand of radius 70', () => {
  const s = scene({ lay: far() }), c = s.mount();
  s.down(477, 402, 'touch'); c.frame(0.1);
  assert.deepEqual(s.st.sweeps[0], [0, 0, 0.1]);
  c.stop();
});

test('a press on an open entry gives no hand', () => {
  const s = scene({ lay: far() }), c = s.mount();
  s.entry.classList.add('open');
  s.down(477, 402); c.frame(0.1); s.move(480, 402); c.frame(0.1);
  assert.equal(s.st.sweeps.length, 0);
  c.stop();
});

for (const ev of ['pointerup', 'pointercancel']) {
  test(`${ev} on the window lets the hand go and silences the sweep`, () => {
    const s = scene({ lay: far() }), c = s.mount();
    s.down(477, 402); c.frame(0.1);
    s.win.fire(ev, {});
    assert.deepEqual(s.st.sweeps.at(-1), [0, 0, 0]);
    const n = s.st.sweeps.length;
    s.move(470, 402); c.frame(0.1); c.frame(0.1);
    assert.equal(s.st.sweeps.length, n);
    c.stop();
  });
}

test('the hand speed is the move over the frame step, clamped to ±1500, and 0 in the frame of the press', () => {
  const s = scene({ lay: far() }), c = s.mount();
  s.down(100, 300); s.move(160, 300); c.frame(0.1);
  assert.equal(s.st.sweeps[0][0], 0);
  s.move(170, 300); c.frame(0.1);
  assert.ok(Math.abs(s.st.sweeps[1][0] - 100) < 1e-6);
  s.move(170, 330); c.frame(0.05);
  assert.ok(Math.abs(s.st.sweeps[2][0] - 600) < 1e-6);
  s.move(900, 330); c.frame(0.1);
  assert.equal(s.st.sweeps[3][0], 1500);
  s.move(900 - 1, 300 + 1000); c.frame(0.1);
  assert.ok(Math.abs(s.st.sweeps[4][0] - Math.hypot(10, 1500)) < 1e-6);
  c.stop();
});

// ---- opening and closing ----

// wipe the whole block with the hand held down until the entry opens
function wipe(s, c) {
  s.down(109, 109);
  for (let i = 0; i < 60 && !s.entry.classList.contains('open'); i++) { s.move(109 + (i % 2), 109); c.frame(0.1); }
}

test('a wiped block opens: the entry gets open and the hand is let go', () => {
  const s = scene(), c = s.mount();
  wipe(s, c);
  assert.ok(s.entry.classList.contains('open'));
  assert.deepEqual(s.st.sweeps.at(-1), [0, 0, 0]);
  const n = s.st.sweeps.length;
  s.move(112, 109); c.frame(0.1); c.frame(0.1);
  assert.equal(s.st.sweeps.length, n, 'no hand after opening');
  c.stop();
});

test('the ash coming back closes the entry and drops a selection inside it, not one outside', () => {
  for (const inside of [true, false]) {
    const s = scene(), c = s.mount();
    let removed = false;
    s.st.sel = { rangeCount: 1, anchorNode: inside ? { owner: s.entry } : { owner: null }, removeAllRanges() { removed = true; } };
    wipe(s, c);
    assert.ok(s.entry.classList.contains('open'));
    for (let i = 0; i < 200 && s.entry.classList.contains('open'); i++) c.frame(0.1);
    assert.ok(!s.entry.classList.contains('open'), 'closed');
    assert.equal(removed, inside);
    c.stop();
  }
});

// ---- the keyboard ----

test('the entry gets tabindex 0 with ash-cover and loses it with it; no ash, no tabindex, no label, no role', () => {
  const s = scene({ fonts: false }), c = s.mount();
  c.frame(0.25); c.frame(0.25);
  assert.ok(!s.page.classList.contains('ash-cover'));
  assert.equal(s.entry.attrs.tabindex, undefined);
  s.st.fonts = true;
  c.frame(0.25); c.frame(0.25);
  assert.ok(s.page.classList.contains('ash-cover'));
  assert.equal(s.entry.attrs.tabindex, '0');
  assert.equal(s.entry.attrs['aria-label'], undefined);
  assert.equal(s.entry.attrs.role, undefined);
  c.stop();
  assert.equal(s.entry.attrs.tabindex, undefined, 'stop takes it away');
});

test('a measure that throws takes the tabindex away with the ash', () => {
  const s = scene(), warn = console.warn;
  let boom = false;
  s.opts.layout = () => { if (boom) throw new Error('no layout'); return structuredClone(s.st.lay); };
  const c = s.mount();
  assert.equal(s.entry.attrs.tabindex, '0');
  boom = true;
  console.warn = () => {};
  try { for (let t = 0; t <= 800; t += 100) s.tick(t); } finally { console.warn = warn; }
  assert.ok(!s.page.classList.contains('ash-cover'));
  assert.equal(s.entry.attrs.tabindex, undefined);
  c.stop();
});

// the entry blown open by a key: the model steps until the page's text shows
function blowOpen(s, c, k = 'Enter') {
  const ev = s.key(k);
  for (let i = 0; i < 20 && !s.entry.classList.contains('open'); i++) c.frame(0.1);
  return ev;
}

for (const k of ['Enter', ' ']) {
  test(`${JSON.stringify(k)} on a closed entry blows its ash away and opens it, without a sound`, () => {
    const s = scene(), c = s.mount();
    c.frame(0.1); c.frame(0.1);   // at rest
    const n = s.st.steps;
    const ev = blowOpen(s, c, k);
    assert.ok(s.entry.classList.contains('open'));
    assert.ok(s.st.steps > n, 'the breath wakes the steps');
    assert.equal(ev.prevented, k === ' ', 'a space does not scroll the page');
    assert.ok(s.st.sweeps.every(w => w[0] === 0 && w[1] === 0 && w[2] === 0), 'no sweep sound: it is not a hand');
    c.stop();
  });
}

test('a key wakes a resting model in the same or the next frame', () => {
  const s = scene({ lay: far() }), c = s.mount();
  c.frame(0.1); c.frame(0.1); c.frame(0.1);
  const n = s.st.steps;
  c.frame(0.1);
  assert.equal(s.st.steps, n, 'resting');
  s.key('Enter');
  c.frame(0.1);
  assert.ok(s.st.steps > n, 'stepping again');
  c.stop();
});

test('other keys do nothing, nor do Enter or space on an open entry', () => {
  const s = scene(), c = s.mount();
  c.frame(0.1); c.frame(0.1);   // at rest
  const n = s.st.steps;
  for (const k of ['a', 'Tab', 'ArrowDown']) assert.equal(s.key(k).prevented, false);
  for (let i = 0; i < 5; i++) c.frame(0.1);
  assert.equal(s.st.steps, n, 'nothing woke');
  assert.ok(!s.entry.classList.contains('open'));
  s.entry.classList.add('open');
  for (const k of ['Enter', ' ']) assert.equal(s.key(k).prevented, false);
  for (let i = 0; i < 5; i++) c.frame(0.1);
  assert.equal(s.st.steps, n, 'an open entry is not blown again');
  c.stop();
});

test('a key does nothing without the ash (no model yet)', () => {
  const s = scene({ fonts: false }), c = s.mount();
  assert.equal(s.key('Enter').prevented, false);
  assert.equal(s.key(' ').prevented, false);
  c.frame(0.1);
  c.stop();
});

test('Enter while the mouse is held lets the hand go first, then blows', () => {
  const s = scene({ lay: far() }), c = s.mount();
  s.down(477, 402); c.frame(0.1);
  const n = s.st.sweeps.length;
  s.key('Enter');
  assert.deepEqual(s.st.sweeps[n], [0, 0, 0], 'the hand is let go at once');
  s.move(470, 402); c.frame(0.1); c.frame(0.1);
  assert.ok(s.st.sweeps.slice(n + 1).every(w => w[0] === 0 && w[2] === 0), 'no hand after that');
  assert.equal(s.st.sweeps.length, n + 1);
  const st = s.st.steps;
  c.frame(0.1);
  assert.ok(s.st.steps > st, 'and the breath flies');
  c.stop();
});

test('a repeating Enter does not blow again; the entry opens once', () => {
  const s = scene(), c = s.mount();
  s.key('Enter');
  for (let i = 0; i < 3; i++) s.key('Enter', { repeat: true });
  for (let i = 0; i < 20; i++) c.frame(0.1);
  assert.ok(s.entry.classList.contains('open'));
  assert.equal(s.st.sweeps.filter(w => w[0] === 0 && w[2] === 0).length, 1, 'one opening');
  c.stop();
});

test('an entry opened by a key is closed by the returning ash like one opened by a hand; focus stays', () => {
  const s = scene(), c = s.mount();
  let focused = 0;
  s.entry.focus = () => { focused++; };
  s.entry.blur = () => { focused++; };
  blowOpen(s, c);
  assert.ok(s.entry.classList.contains('open'));
  assert.equal(s.entry.attrs.tabindex, '0', 'still focusable');
  for (let i = 0; i < 300 && s.entry.classList.contains('open'); i++) c.frame(0.1);
  assert.ok(!s.entry.classList.contains('open'), 'closed');
  assert.equal(s.entry.attrs.tabindex, '0');
  assert.equal(focused, 0, 'focus is never moved');
  c.stop();
});

// ---- the layout check ----

test('the layout is checked twice a second; a mere shift moves the ash without a rebuild', () => {
  const s = scene(), c = s.mount();
  const n = s.st.layoutCalls;
  c.frame(0.25);
  assert.equal(s.st.layoutCalls, n);
  c.frame(0.25);
  assert.equal(s.st.layoutCalls, n + 1);
  s.entry.classList.add('open');
  s.st.lay = s.st.lay.map(b => ({ ...b, y: b.y + 30, letter: { ...b.letter, y: b.letter.y + 30 }, runs: b.runs.map(r => ({ ...r, y: r.y + 30 })) }));
  c.frame(0.25); c.frame(0.25);
  assert.equal(s.st.letterCalls, 1, 'no rebuild');
  assert.ok(s.entry.classList.contains('open'));
  c.stop();
});

test('the shift carries the ash: the hand finds the grains at their new place', () => {
  const s = scene({ lay: far() }), c = s.mount();
  s.st.lay = s.st.lay.map(b => ({ ...b, y: b.y + 30, letter: { ...b.letter, y: b.letter.y + 30 }, runs: b.runs.map(r => ({ ...r, y: r.y + 30 })) }));
  c.frame(0.25); c.frame(0.25);
  assert.equal(s.st.letterCalls, 1);
  s.down(477, 402 + 30); c.frame(0.1);
  assert.equal(s.st.sweeps[0][1], 1, 'the grain moved 30 px down with the text');
  c.stop();
});

test('a new width rebuilds the ash and closes every entry', () => {
  const s = scene(), c = s.mount();
  s.entry.classList.add('open');
  s.st.lay = [block({ w: 90 })];
  c.frame(0.25); c.frame(0.25);
  assert.equal(s.st.letterCalls, 2);
  assert.ok(!s.entry.classList.contains('open'));
  c.stop();
});

// ---- frames ----

test('frames: none on a hidden tab, under boot or with the list off screen; at most 30 a second; a step of at most 0.1 s', () => {
  const s = scene({ lay: far() }), c = s.mount();
  s.down(477, 402);
  s.tick(0);                       // the first frame: dt 0
  const dts = () => s.st.sweeps.map(w => w[2]);
  assert.deepEqual(dts(), [0]);
  s.tick(10);                      // too soon after the last
  assert.deepEqual(dts(), [0]);
  s.tick(40);
  assert.ok(Math.abs(dts()[1] - 0.04) < 1e-9);
  s.doc.hidden = true; s.tick(100); s.tick(200);
  assert.equal(dts().length, 2);
  s.doc.hidden = false; s.tick(5000);
  assert.equal(dts()[2], 0.1, 'no jump after the hidden spell');
  s.doc.documentElement.classList.add('boot'); s.tick(5100);
  assert.equal(dts().length, 3);
  s.doc.documentElement.classList.remove('boot');
  assert.deepEqual(s.st.io.observed, [s.list]);
  s.st.io.cb([{ isIntersecting: false }]); s.tick(5200); s.tick(5300);
  assert.equal(dts().length, 3);
  s.st.io.cb([{ isIntersecting: true }]); s.tick(5400);
  assert.equal(dts().length, 4);
  c.stop();
});

test('without IntersectionObserver the loop always runs', () => {
  const s = scene({ lay: far(), io: false }), c = s.mount();
  s.down(477, 402); s.tick(0); s.tick(50); s.tick(100);
  assert.equal(s.st.sweeps.length, 3);
  c.stop();
});

// the translate of each moving grain and the cache's place in the last frame
function lastDraw(film) {
  const s = scene({ film }), c = s.mount(), g = s.ash().g;
  s.down(109, 109);
  for (let i = 0; i < 3; i++) { s.move(109 + i, 109); c.frame(0.1); }
  g.calls.length = 0;
  s.move(112, 109); c.frame(0.1);
  const cache = g.calls.filter(k => k[0] === 'drawImage' && s.canvases.includes(k[1]) && k[1] !== s.ash());
  const moves = g.calls.filter(k => k[0] === 'translate');
  c.stop();
  return { cache, moves };
}

test('the cache and the flying grains are shifted by the logo picture\'s filmShift', () => {
  const still = lastDraw([]), shook = lastDraw([{ animationName: 'mcFilm', currentTime: 150 }]);
  assert.equal(still.cache.length, 1);
  assert.deepEqual(still.cache[0].slice(2), [0, 0, 800, 600]);
  assert.deepEqual(shook.cache[0].slice(2), [0.6, -0.4, 800, 600]);
  assert.ok(still.moves.length > 0);
  assert.equal(shook.moves.length, still.moves.length);
  still.moves.forEach((m, i) => {
    assert.ok(Math.abs(shook.moves[i][1] - m[1] - 0.6) < 1e-9);
    assert.ok(Math.abs(shook.moves[i][2] - m[2] + 0.4) < 1e-9);
  });
});

test('an empty frame (no hand, nothing flying, the same film shift) is not drawn again', () => {
  const s = scene(), c = s.mount(), g = s.ash().g;
  c.frame(0.1);
  g.calls.length = 0;
  c.frame(0.1);
  assert.equal(g.calls.length, 0);
  c.stop();
});

// ---- rest ----

test('with every grain home and no hand a frame does not step the model; a press wakes it', () => {
  const s = scene({ lay: far() }), c = s.mount();
  c.frame(0.1); c.frame(0.1);
  const n = s.st.steps;
  for (let i = 0; i < 5; i++) c.frame(0.1);
  assert.equal(s.st.steps, n, 'resting: no steps');
  s.down(477, 402); c.frame(0.1);
  assert.ok(s.st.steps > n, 'the press brings the steps back');
  assert.equal(s.st.sweeps[0][1], 1, 'and the hand finds the grain');
  c.stop();
});

test('swept grains keep the model stepping, frame after frame, until they lie home again, then it rests', () => {
  const s = scene({ lay: far() }), c = s.mount();
  s.down(477, 402); c.frame(0.1); s.move(470, 402); c.frame(0.1);
  s.win.fire('pointerup', {});
  // 5 s of flight (the grains go home 10 s after the last push): every frame steps
  for (let i = 0; i < 50; i++) {
    const before = s.st.steps;
    c.frame(0.1);
    assert.equal(s.st.steps, before + 1, `frame ${i}: still stepping`);
  }
  for (let i = 0; i < 400; i++) c.frame(0.1);
  const n = s.st.steps;
  for (let i = 0; i < 5; i++) c.frame(0.1);
  assert.equal(s.st.steps, n, 'home: rests');
  c.stop();
});

test('a resting ash is drawn again only when the film shift changes', () => {
  const film = [];
  const s = scene({ film, lay: far() }), c = s.mount(), g = s.ash().g;
  c.frame(0.1); c.frame(0.1);
  const n = s.st.steps;
  g.calls.length = 0;
  c.frame(0.1);
  assert.equal(g.calls.length, 0, 'same shift: no draw');
  film.push({ animationName: 'mcFilm', currentTime: 150 });
  c.frame(0.1);
  const cache = g.calls.filter(k => k[0] === 'drawImage' && k[1] !== s.ash() && s.canvases.includes(k[1]));
  assert.deepEqual(cache.at(-1).slice(2), [0.6, -0.4, 800, 600], 'drawn with the new shift');
  assert.equal(s.st.steps, n, 'and still no steps');
  c.stop();
});

test('a rebuilt or shifted layout wakes the steps', () => {
  for (const lay of [[block({ w: 90, lx: 400, ly: 400, ls: 4 })], far().map(b => ({ ...b, y: b.y + 30, letter: { ...b.letter, y: b.letter.y + 30 }, runs: b.runs.map(r => ({ ...r, y: r.y + 30 })) }))]) {
    const s = scene({ lay: far() }), c = s.mount();
    c.frame(0.1); c.frame(0.1);
    const n = s.st.steps;
    c.frame(0.1);
    assert.equal(s.st.steps, n);
    s.st.lay = lay;
    c.frame(0.25); c.frame(0.25);
    assert.ok(s.st.steps > n);
    c.stop();
  }
});

test('the list coming back on screen checks the layout in the frame that resumes the loop', () => {
  const s = scene({ lay: far() }), c = s.mount();
  s.tick(0);
  s.st.io.cb([{ isIntersecting: false }]); s.tick(40);
  const n = s.st.layoutCalls;
  s.st.io.cb([{ isIntersecting: true }]);
  s.tick(80);
  assert.equal(s.st.layoutCalls, n + 1, 'no wait for the 0.5 s timer');
  c.stop();
});

test('a window resize checks the layout in the next frame; stop lets the listener go', () => {
  const s = scene({ lay: far() }), c = s.mount();
  c.frame(0.1);
  const n = s.st.layoutCalls;
  s.win.fire('resize', {});
  c.frame(0.1);
  assert.equal(s.st.layoutCalls, n + 1);
  c.frame(0.1);
  assert.equal(s.st.layoutCalls, n + 1, 'once, not every frame');
  c.stop();
  assert.equal((s.win.L.resize || []).length, 0);
});

// ---- unmount ----

test('stop removes the canvas, the classes, every listener, the frames and the observer; silences the sweep', () => {
  const s = scene(), c = s.mount();
  s.entry.classList.add('open');
  s.down(109, 109); s.tick(0);
  const n = s.st.sweeps.length;
  c.stop();
  assert.equal(s.ash(), undefined);
  assert.ok(!s.page.classList.contains('ash-cover'));
  assert.ok(!s.entry.classList.contains('open'));
  for (const L of [s.win.L, s.list.L]) for (const k of Object.keys(L)) assert.equal(L[k].length, 0, k);
  assert.ok(s.st.io.off);
  assert.deepEqual(s.st.sweeps.at(-1), [0, 0, 0]);
  const after = s.st.sweeps.length;
  assert.ok(after > n);
  s.tick(100); s.tick(200);
  assert.equal(s.st.rafs.length, 0, 'no more frames asked');
  c.frame(0.1);
  assert.equal(s.st.sweeps.length, after);
});

test('stop under the boot screen forgets the bootend', () => {
  const s = scene({ boot: true }), c = s.mount();
  c.stop();
  s.doc.documentElement.classList.remove('boot');
  (s.doc.L.bootend || []).slice().forEach(fn => fn());
  assert.equal(s.st.layoutCalls, 0);
});

// ---- styles ----

test('the built CSS: the canvas over the page, the letters and closed text transparent under the ash', () => {
  const css = readOut('main.css').replace(/\s+/g, ' ');
  assert.match(css, /#p-metta\s*\{[^}]*position:\s*relative/);
  assert.match(css, /\.mc-ash\s*\{[^}]*position:\s*absolute[^}]*inset:\s*0[^}]*pointer-events:\s*none/);
  assert.match(css, /#p-metta\.ash-cover \.mc-entry::before\s*\{[^}]*color:\s*(?:transparent|rgba\(0, ?0, ?0, ?0\))/);
  assert.match(css, /#p-metta\.ash-cover \.mc-entry:not\(\.open\) :is\(h3, ?p\)\s*\{[^}]*color:\s*(?:transparent|rgba\(0, ?0, ?0, ?0\))/);
  assert.match(css, /\.ash-cover \.mc-entry:focus-visible\s*\{[^}]*outline:\s*1px dashed #908A81[^}]*outline-offset:\s*6px/i);
  assert.match(css, /#p-metta\.ash-cover \.mc-entry:not\(\.open\)\s*\{[^}]*cursor:\s*pointer[^}]*user-select:\s*none[^}]*touch-action:\s*pan-y/);
});

test('a measure that throws leaves the text plain and stops the frames, without breaking the mount', () => {
  const s = scene(), warn = console.warn;
  s.opts.layout = () => { throw new Error('no layout'); };
  console.warn = () => {};
  try {
    const c = s.mount();
    assert.ok(!s.page.classList.contains('ash-cover'));
    assert.equal(s.st.rafs.length, 0);
    c.stop();
  } finally { console.warn = warn; }
});

test('a hand dragged out of the list keeps following the pointer, with no burst of speed on its way back', () => {
  const s = scene({ lay: far() }), c = s.mount();
  s.down(477, 402); c.frame(0.1);
  s.win.fire('pointermove', { pointerType: 'mouse', buttons: 1, clientX: 487, clientY: 402, target: {} });   // outside the list
  c.frame(0.1);
  assert.ok(Math.abs(s.st.sweeps[1][0] - 100) < 1e-6, 'the hand followed outside the list');
  s.win.fire('pointermove', { pointerType: 'mouse', buttons: 1, clientX: 497, clientY: 402, target: {} });
  c.frame(0.1);
  s.move(507, 402); c.frame(0.1);
  assert.ok(Math.abs(s.st.sweeps[2][0] - 100) < 1e-6 && Math.abs(s.st.sweeps[3][0] - 100) < 1e-6, 'no burst on return');
  c.stop();
});

test('with the list off screen the loop rests: no more frames asked; back on screen the frames resume', () => {
  const s = scene({ lay: far() }), c = s.mount();
  s.down(477, 402); s.tick(0);
  s.st.io.cb([{ isIntersecting: false }]);
  s.tick(100);
  assert.equal(s.st.rafs.length, 0, 'no frame asked off screen');
  const n = s.st.sweeps.length;
  s.st.io.cb([{ isIntersecting: true }]);
  assert.equal(s.st.rafs.length, 1, 'one loop again');
  s.st.io.cb([{ isIntersecting: true }]);
  assert.equal(s.st.rafs.length, 1, 'not two loops');
  s.tick(200);
  assert.equal(s.st.sweeps.length, n + 1);
  assert.equal(s.st.rafs.length, 1);
  c.stop();
  s.st.io.cb([{ isIntersecting: true }]);
  assert.equal(s.st.rafs.length, 1, 'a stopped cover does not wake');
});

test('a press of another mouse button than the main one does not wipe', () => {
  const s = scene({ lay: far() }), c = s.mount();
  s.down(477, 402, 'mouse', 2); c.frame(0.1); s.move(480, 402, 'mouse', 2); c.frame(0.1);
  assert.equal(s.st.sweeps.length, 0);
  c.stop();
});

test('a mouse move with the main button up lets the hand go; hovering then does not wipe', () => {
  const s = scene({ lay: far() }), c = s.mount();
  s.down(477, 402); c.frame(0.1);
  s.move(480, 402, 'mouse', 0);
  assert.deepEqual(s.st.sweeps.at(-1), [0, 0, 0]);
  const n = s.st.sweeps.length;
  s.move(470, 402, 'mouse', 0); c.frame(0.1); c.frame(0.1);
  assert.equal(s.st.sweeps.length, n);
  c.stop();
});

test('a finger move is not let go by its buttons', () => {
  const s = scene({ lay: far() }), c = s.mount();
  s.down(477, 402, 'touch'); c.frame(0.1);
  s.move(480, 402, 'touch', 0); c.frame(0.1);
  assert.equal(s.st.sweeps.length, 2);
  assert.equal(s.st.sweeps[1][2], 0.1);
  c.stop();
});

test('the window losing focus lets the hand go', () => {
  const s = scene({ lay: far() }), c = s.mount();
  s.down(477, 402); c.frame(0.1);
  s.win.fire('blur', {});
  assert.deepEqual(s.st.sweeps.at(-1), [0, 0, 0]);
  const n = s.st.sweeps.length;
  s.move(470, 402); c.frame(0.1);
  assert.equal(s.st.sweeps.length, n);
  c.stop();
  assert.equal((s.win.L.blur || []).length, 0);
});

// a selection anchored outside the entry that reaches into it
const reaching = (s) => {
  const sel = { removed: false, rangeCount: 1, anchorNode: { owner: null },
    containsNode: (n, partly) => n === s.entry && partly === true, removeAllRanges() { sel.removed = true; } };
  return sel;
};

test('closing drops a selection that starts outside the entry and reaches into it', () => {
  const s = scene(), c = s.mount(), sel = reaching(s);
  s.st.sel = sel;
  wipe(s, c);
  assert.ok(s.entry.classList.contains('open'));
  for (let i = 0; i < 200 && s.entry.classList.contains('open'); i++) c.frame(0.1);
  assert.ok(!s.entry.classList.contains('open'));
  assert.ok(sel.removed);
  c.stop();
});

test('a rebuild that closes an open entry drops a selection reaching into it', () => {
  const s = scene(), c = s.mount(), sel = reaching(s);
  s.st.sel = sel;
  s.entry.classList.add('open');
  s.st.lay = [block({ w: 90 })];
  c.frame(0.25); c.frame(0.25);
  assert.ok(!s.entry.classList.contains('open'));
  assert.ok(sel.removed);
  c.stop();
});

// ---- a held finger ----

const tmv = () => { const ev = { prevented: 0, preventDefault() { ev.prevented++; } }; return ev; };

test('a finger held 300 ms on a closed game drags: moves keep wiping in any direction and the page does not scroll', () => {
  const s = scene({ lay: far() }), c = s.mount();
  s.down(477, 402, 'touch'); c.frame(0.1);
  assert.equal([...s.timers.values()][0].ms, 300);
  const early = tmv(); s.list.fire('touchmove', early);
  assert.equal(early.prevented, 0, 'before the hold, the page may scroll');
  s.hold();
  s.move(477, 410, 'touch', 0); c.frame(0.1);   // straight down
  const mv = tmv(); s.list.fire('touchmove', mv);
  assert.equal(mv.prevented, 1);
  assert.ok(s.st.sweeps.at(-1)[0] > 0, 'the hand is still wiping');
  s.list.fire('pointerup', { pointerType: 'touch' });
  assert.deepEqual(s.st.sweeps.at(-1), [0, 0, 0], 'the hand is let go');
  const after = tmv(); s.list.fire('touchmove', after);
  assert.equal(after.prevented, 0);
  c.stop();
});

test('a quick vertical move before 300 ms leaves the page to scroll', () => {
  const s = scene({ lay: far() }), c = s.mount();
  s.down(477, 402, 'touch'); c.frame(0.1);
  s.move(477, 440, 'touch', 0);
  assert.equal(s.timers.size, 0, 'the hold is gone');
  s.hold(); c.frame(0.1);
  const mv = tmv(); s.list.fire('touchmove', mv);
  assert.equal(mv.prevented, 0);
  c.stop();
});

test('a lost pointer capture ends the drag and lets the hand go; stop() removes the listeners', () => {
  const s = scene({ lay: far() }), c = s.mount();
  s.down(477, 402, 'touch'); c.frame(0.1); s.hold();
  s.list.fire('lostpointercapture', { pointerType: 'touch', target: s.list });
  assert.deepEqual(s.st.sweeps.at(-1), [0, 0, 0]);
  const mv = tmv(); s.list.fire('touchmove', mv);
  assert.equal(mv.prevented, 0);
  s.down(477, 402, 'touch'); s.hold();
  c.stop();
  assert.equal(s.timers.size, 0);
  assert.equal((s.list.L.touchmove || []).length, 0);
  assert.equal((s.list.L.pointerdown || []).length, 0);
});

test('a mouse starts no hold, and an open game starts none', () => {
  const s = scene({ lay: far() }), c = s.mount();
  s.down(477, 402); assert.equal(s.timers.size, 0);
  s.win.fire('pointerup', {});
  s.entry.classList.add('open');
  s.down(477, 402, 'touch'); assert.equal(s.timers.size, 0);
  c.stop();
});
