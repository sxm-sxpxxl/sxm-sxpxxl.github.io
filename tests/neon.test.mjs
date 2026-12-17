import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { mountNeon, TOUCH_COOL_MS, HOLD_MS, HOLD_SLOP, IGNITE_GAP_MS, IGNITE_DELAY_MS } from '../static/js/sxm/neon.js';
import { neonLevel, neonMoving, igniteSteps, TWITCH_MS, DIP_LIGHT } from '../static/js/sxm/neon-cut.js';
import { makeContext } from '../static/js/pages.js';

// ---- a synthetic logo: 300 x 200, two orange letters A (x 40-60) and B (x 140-160), a teal stroke under them ----
function scene() {
  const W = 300, H = 200, data = new Uint8ClampedArray(W * H * 4);
  const fill = (x0, y0, x1, y1, [r, g, b], a = 255) => {
    for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) { const i = (y * W + x) * 4; data[i] = r; data[i + 1] = g; data[i + 2] = b; data[i + 3] = a; }
  };
  fill(36, 36, 64, 104, [251, 125, 34], 60);   // a little glow round A, under it
  fill(40, 40, 60, 100, [251, 125, 34]);
  fill(140, 40, 160, 100, [251, 125, 34]);
  fill(20, 150, 280, 160, [40, 213, 228]);
  return { data, width: W, height: H };
}
const A = { clientX: 50, clientY: 60 }, B = { clientX: 150, clientY: 60 }, EMPTY = { clientX: 100, clientY: 20 };

function el() {
  const classes = new Set(), ls = {};
  return {
    classList: { add: (...c) => c.forEach((x) => classes.add(x)), remove: (...c) => c.forEach((x) => classes.delete(x)), contains: (c) => classes.has(c) },
    has: (c) => classes.has(c),
    addEventListener: (t, fn) => { (ls[t] ||= new Set()).add(fn); }, removeEventListener: (t, fn) => { ls[t]?.delete(fn); },
    fire: (t, ev = {}) => { for (const fn of [...(ls[t] || [])]) fn({ type: t, pointerType: 'mouse', ...ev }); },
    listeners: () => Object.values(ls).reduce((n, s) => n + s.size, 0),
  };
}

let srcN = 0;
function setup({ ignite = false, rnd, reduced = false, boot = false, read, render, wait, live = true, wanted = true, src = `/logo-${++srcN}.png` } = {}) {
  const idles = [], idleCancels = [];
  let clock = 1000;
  const root = el(); if (boot) root.classList.add('boot');
  const observers = [];
  class RO { constructor(fn) { this.fn = fn; observers.push(this); } observe() {} disconnect() { this.gone = true; } }
  const doc = { documentElement: root, hidden: false, ...el(), defaultView: { ResizeObserver: RO } };
  const img = { ...el(), src, currentSrc: src }, canvas = el();
  const crop = { ...el(), ownerDocument: doc, getBoundingClientRect: () => ({ left: 0, top: 0, width: 300, height: 200 }),
    querySelector: (s) => (s === 'img' ? img : s === 'canvas.neo' ? canvas : null) };
  const rafQ = new Map(); let rafN = 0; const cancelled = [];
  const draws = [];
  const views = [];
  const fakeRender = ({ cut }) => {
    const v = { cut, laid: 0, destroyed: false,
      layout() { v.laid++; return true; },
      draw(levelOf) { draws.push(Object.fromEntries(cut.pieces.map((p) => [p.k, levelOf(p.k)]))); },
      destroy() { v.destroyed = true; } };
    views.push(v);
    return v;
  };
  const sound = { crackles: [], hums: [], crackle(k) { sound.crackles.push(k); }, hum(on) { sound.hums.push(on); } };
  const subs = new Set();
  const audio = { samples: [], isLive: live, isWanted: wanted, wanted: () => audio.isWanted, live: () => audio.isLive,
    sample(n) { audio.samples.push(n); return Promise.resolve(null); },
    subscribe(fn) { subs.add(fn); return () => subs.delete(fn); },
    emit(s) { for (const fn of [...subs]) fn(s); }, subs };
  const warns = [];
  const timers = new Map(); let timerN = 0; const clearedTimers = [];
  const neon = mountNeon(crop, {
    sound, audio, reduced, now: () => clock,
    setTimeout: (fn, ms) => { timers.set(++timerN, { fn, ms, due: clock + ms }); return timerN; },
    clearTimeout: (id) => { clearedTimers.push(id); timers.delete(id); },
    raf: (fn) => { rafQ.set(++rafN, fn); return rafN; }, caf: (id) => { cancelled.push(id); rafQ.delete(id); },
    rnd, ignite, wait: wait || (() => Promise.resolve()), read: read || (() => Promise.resolve(scene())), render: render || fakeRender, warn: (...a) => warns.push(a),
    idle: (fn) => { idles.push(fn); return () => idleCancels.push(fn); },
  });
  // runs the pending frames at time ms (and only those)
  const frame = (ms) => { clock = ms; const q = [...rafQ.values()]; rafQ.clear(); q.forEach((fn) => fn(ms)); };
  // runs frames every 16 ms up to ms
  const until = (ms) => { while (clock < ms) frame(Math.min(ms, clock + 16)); };
  const at = (ms) => { clock = ms; };
  // moves the clock to ms and fires the timers that are due, in order
  const tick = (ms) => {
    clock = ms;
    for (const [id, t] of [...timers].sort((a, b) => a[1].due - b[1].due)) if (t.due <= ms && timers.has(id)) { timers.delete(id); t.fn(); }
  };
  const resize = () => observers.filter((o) => !o.gone).forEach((o) => o.fn());
  const runIdle = () => idles.splice(0).forEach((fn) => fn());
  const cools = () => [...timers.values()].filter((t) => t.ms === TOUCH_COOL_MS).length;   // the hold timers are not these
  return { timers, cools, tick, idles, idleCancels, runIdle, neon, resize, crop, img, canvas, doc, root, sound, audio, warns, draws, views, rafQ, cancelled, frame, until, at, get clock() { return clock; } };
}
const ready = () => new Promise((r) => setTimeout(r, 0));
const kOf = (s, ev) => s.views[0].cut.label[ev.clientY * 300 + ev.clientX];
const last = (s, ev) => s.draws.at(-1)[kOf(s, ev)];

test('mountNeon: the pointer on a letter twitches it with one crackle through the gate, then it flares with the hum', async () => {
  const s = setup(); await ready();
  assert.equal(s.views.length, 1);
  s.frame(1000);
  assert.ok(s.crop.has('ready'), 'the canvas has drawn: the picture steps back');
  s.at(1100); s.crop.fire('pointermove', A);
  assert.equal(s.sound.crackles.length, 1);
  assert.match(s.sound.crackles[0], /^logo-/);
  assert.notEqual(s.sound.crackles[0], 'tab-sxm');
  assert.deepEqual(s.sound.hums, [true]);
  s.frame(1100);
  assert.equal(last(s, A).glow, 0, 'the first dip');
  assert.equal(last(s, B).glow, 1, 'the other letter stays lit');
  s.until(1100 + 700);
  assert.equal(last(s, A).flare, 1);
  assert.equal(last(s, A).bright, 1.5);
  s.frame(2000);
  assert.equal(s.rafQ.size, 0, 'no frames while nothing changes');
  s.crop.fire('pointermove', A);
  assert.equal(s.sound.crackles.length, 1, 'the same letter again: nothing new');
});

test('mountNeon: back on the same letter before 0.9 s, it flares at once with no twitch', async () => {
  const s = setup(); await ready();
  s.at(1000); s.crop.fire('pointermove', A);
  s.until(1800);
  s.crop.fire('pointerleave', {});
  assert.deepEqual(s.sound.hums, [true, false]);
  s.until(1850);
  s.crop.fire('pointermove', A);
  assert.equal(s.sound.crackles.length, 1);
  s.frame(1866);
  assert.equal(last(s, A).glow, 1, 'no dip');
  assert.ok(last(s, A).flare > 0.8);
  // after 0.9 s it twitches again
  s.crop.fire('pointerleave', {}); s.until(2500);
  s.crop.fire('pointermove', A);
  assert.equal(s.sound.crackles.length, 2);
});

test('mountNeon: from one letter to the next the hum stays; a twitch within 120 ms of another has no crackle', async () => {
  const s = setup(); await ready();
  s.at(1000); s.crop.fire('pointermove', A);
  s.at(1050); s.crop.fire('pointermove', B);
  assert.equal(s.sound.crackles.length, 1, '120 ms between any twitches');
  s.at(1400); s.crop.fire('pointermove', A);
  s.at(1600); s.crop.fire('pointermove', B);
  assert.equal(s.sound.crackles.length, 2);
  assert.notEqual(s.sound.crackles[0], s.sound.crackles[1]);
  assert.deepEqual(s.sound.hums, [true], 'no hum(false) between letters');
  s.crop.fire('pointermove', EMPTY);
  assert.deepEqual(s.sound.hums, [true, false]);
});

test('mountNeon: after the pointer leaves, 0.6 s and it is as before', async () => {
  const s = setup(); await ready();
  s.at(1000); s.crop.fire('pointermove', A); s.until(1800);
  s.crop.fire('pointerleave', {});
  s.until(2400);
  assert.equal(last(s, A).flare, 0);
  s.frame(2500);
  assert.equal(s.rafQ.size, 0);
});

test('mountNeon: reduced motion does nothing at all: no cut, no listeners, no sound', async () => {
  let read = 0;
  const s = setup({ reduced: true, read: () => { read++; return Promise.resolve(scene()); } }); await ready();
  assert.equal(read, 0);
  assert.equal(s.crop.listeners(), 0);
  assert.equal(s.audio.subs.size, 0);
  assert.deepEqual(s.audio.samples, []);
  s.crop.fire('pointermove', A);
  assert.deepEqual(s.sound.crackles, []); assert.deepEqual(s.sound.hums, []);
  assert.ok(!s.crop.has('ready'));
});

test('mountNeon: under html.boot the logo does not answer; once boot ends it does', async () => {
  const s = setup({ boot: true }); await ready();
  s.crop.fire('pointermove', A); s.crop.fire('pointerdown', { ...A, pointerType: 'touch' });
  assert.deepEqual(s.sound.crackles, []); assert.deepEqual(s.sound.hums, []);
  s.root.classList.remove('boot');
  s.doc.fire('bootend'); s.runIdle(); await ready();
  s.crop.fire('pointermove', A);
  assert.equal(s.sound.crackles.length, 1);
});

test('mountNeon: under html.boot the logo is cut only after the boot ends, at an idle moment', async () => {
  let reads = 0;
  const s = setup({ boot: true, read: () => { reads++; return Promise.resolve(scene()); } }); await ready();
  assert.equal(reads, 0, 'nothing is cut while the boot types');
  assert.equal(s.idles.length, 0);
  s.root.classList.remove('boot');
  s.doc.fire('bootend');
  assert.equal(reads, 0, 'not at once either');
  assert.equal(s.idles.length, 1, 'an idle moment is asked for');
  s.doc.fire('bootend');
  assert.equal(s.idles.length, 1, 'once');
  s.runIdle(); await ready();
  assert.equal(reads, 1);
  assert.equal(s.views.length, 1);
  const t = setup(); await ready();
  assert.equal(t.idles.length, 0, 'without a boot the cut starts at mount');
  assert.equal(t.views.length, 1);
});

test('mountNeon: unmounted under the boot, or between its end and the idle moment, it never cuts and leaves nothing behind', async () => {
  let reads = 0;
  const read = () => { reads++; return Promise.resolve(scene()); };
  const a = setup({ boot: true, read });
  a.neon.stop();
  assert.equal(a.doc.listeners(), 0, 'no bootend listener stays');
  a.doc.fire('bootend');
  assert.equal(a.idles.length, 0);
  const b = setup({ boot: true, read });
  b.doc.fire('bootend');
  assert.equal(b.idles.length, 1);
  b.neon.stop();
  assert.equal(b.idleCancels.length, 1, 'the idle callback is cancelled');
  b.runIdle(); await ready();   // a callback that comes anyway does nothing
  assert.equal(reads, 0);
  assert.equal(b.views.length, 0);
});

test('mountNeon: a touch lights the letter until the next touch (or its cool-down)', async () => {
  const s = setup(); await ready();
  const touch = { pointerType: 'touch' };
  s.crop.fire('pointermove', { ...A, ...touch });
  assert.deepEqual(s.sound.crackles, [], 'a moving finger is not hover');
  s.at(1000); s.crop.fire('pointerdown', { ...A, ...touch });
  assert.equal(s.sound.crackles.length, 1);
  s.crop.fire('pointerleave', touch);
  s.until(2000);
  assert.equal(last(s, A).flare, 1, 'it burns on after the finger lifts');
  s.crop.fire('pointerdown', { ...EMPTY, ...touch });
  assert.deepEqual(s.sound.hums, [true, false]);
  s.until(2700);
  assert.equal(last(s, A).flare, 0);
});

test('mountNeon: a touched target cools by itself TOUCH_COOL_MS after the touch', async () => {
  assert.equal(TOUCH_COOL_MS, 1500);
  const s = setup(); await ready();
  const touch = { pointerType: 'touch' };
  s.at(1000); s.crop.fire('pointerdown', { ...A, ...touch }); s.crop.fire('pointerup', touch);   // a tap
  assert.equal(s.cools(), 1);
  s.until(2400); s.tick(2400);
  assert.equal(last(s, A).flare, 1, 'still lit at 1400 ms');
  assert.deepEqual(s.sound.hums, [true]);
  s.tick(2500);
  assert.deepEqual(s.sound.hums, [true, false], 'cooling after 1500 ms: no hum');
  s.until(3200);
  assert.equal(last(s, A).flare, 0);
  assert.equal(s.cools(), 0);
});

test('mountNeon: a second touch cancels the pending cool and starts a fresh one', async () => {
  const s = setup(); await ready();
  const touch = { pointerType: 'touch' };
  s.at(1000); s.crop.fire('pointerdown', { ...A, ...touch }); s.crop.fire('pointerup', touch);
  s.at(2000); s.crop.fire('pointerdown', { ...B, ...touch }); s.crop.fire('pointerup', touch);
  assert.equal(s.cools(), 1, 'one timer only');
  s.until(3400); s.tick(3400);
  assert.equal(last(s, B).flare, 1, 'still lit 1400 ms after the second touch');
  assert.deepEqual(s.sound.hums, [true]);
  s.tick(3500);
  assert.deepEqual(s.sound.hums, [true, false]);
  // the same target touched again also starts afresh
  s.at(4000); s.crop.fire('pointerdown', { ...A, ...touch }); s.crop.fire('pointerup', touch);
  s.at(5000); s.crop.fire('pointerdown', { ...A, ...touch }); s.crop.fire('pointerup', touch); s.crop.fire('pointerup', touch);   // a tap
  assert.equal(s.cools(), 1);
  s.tick(5400);
  assert.deepEqual(s.sound.hums, [true, false, true]);
  s.tick(6500);
  assert.deepEqual(s.sound.hums, [true, false, true, false]);
});

test('mountNeon: a touch on nothing cools at once and leaves no timer', async () => {
  const s = setup(); await ready();
  const touch = { pointerType: 'touch' };
  s.at(1000); s.crop.fire('pointerdown', { ...A, ...touch });
  s.at(1200); s.crop.fire('pointerdown', { ...EMPTY, ...touch });
  assert.deepEqual(s.sound.hums, [true, false]);
  assert.equal(s.cools(), 0);
});

test('mountNeon: the mouse path sets no timer', async () => {
  const s = setup(); await ready();
  s.at(1000); s.crop.fire('pointermove', A);
  s.crop.fire('pointerdown', A);
  s.crop.fire('pointerleave', {});
  assert.equal(s.cools(), 0);
  assert.deepEqual(s.sound.hums, [true, false]);
});

test('mountNeon: a hidden tab and stop() clear a pending cool', async () => {
  const touch = { pointerType: 'touch' };
  const a = setup(); await ready();
  a.at(1000); a.crop.fire('pointerdown', { ...A, ...touch });
  assert.equal(a.cools(), 1);
  a.doc.hidden = true; a.doc.fire('visibilitychange');
  assert.equal(a.cools(), 0);
  const b = setup(); await ready();
  b.at(1000); b.crop.fire('pointerdown', { ...A, ...touch });
  assert.equal(b.cools(), 1);
  b.neon.stop();
  assert.equal(b.cools(), 0);
});

test('mountNeon: stop() takes the frames, the listeners and the subscription, and the hum goes', async () => {
  const s = setup(); await ready();
  s.at(1000); s.crop.fire('pointermove', A);
  assert.equal(s.rafQ.size, 1);
  const n = s.draws.length;
  s.neon.stop();
  assert.equal(s.rafQ.size, 0); assert.equal(s.cancelled.length, 1);
  assert.deepEqual(s.sound.hums, [true, false]);
  assert.equal(s.crop.listeners(), 0);
  assert.equal(s.doc.listeners(), 0);
  assert.equal(s.audio.subs.size, 0);
  assert.ok(s.views[0].destroyed); assert.ok(!s.crop.has('ready'));
  s.crop.fire('pointermove', B);
  s.audio.emit({ wanted: true, live: true });
  assert.equal(s.draws.length, n);
  assert.deepEqual(s.sound.hums, [true, false]);
  s.neon.stop();   // twice is fine
});

test('mountNeon: stop() before the picture is cut leaves nothing behind', async () => {
  let resolve;
  const s = setup({ read: () => new Promise((r) => { resolve = r; }) });
  s.neon.stop();
  resolve(scene()); await ready();
  assert.equal(s.views.length, 0);
  assert.ok(!s.crop.has('ready'));
  assert.equal(s.rafQ.size, 0);
  assert.deepEqual(s.warns, []);
});

test('mountNeon: a picture that cannot be read or a canvas without a context leaves the picture and one warning', async () => {
  const a = setup({ read: () => Promise.reject(new Error('EncodingError')) }); await ready();
  assert.equal(a.warns.length, 1);
  assert.ok(!a.crop.has('ready'));
  a.crop.fire('pointermove', A);
  assert.deepEqual(a.sound.crackles, []);
  const b = setup({ render: () => { throw new Error('no 2d context'); } }); await ready();
  assert.equal(b.warns.length, 1);
  assert.ok(!b.crop.has('ready'));
  b.crop.fire('pointermove', A);
  assert.deepEqual(b.sound.crackles, []);
  b.neon.stop();
});

test('mountNeon: a hum asked for before sound was live is asked again when it becomes live (R4)', async () => {
  const s = setup({ live: false }); await ready();
  s.crop.fire('pointermove', A);
  assert.deepEqual(s.sound.hums, [true]);
  s.audio.isLive = true;
  s.audio.emit({ wanted: true, live: true });
  assert.deepEqual(s.sound.hums, [true, true]);
  s.crop.fire('pointerleave', {});
  s.audio.emit({ wanted: true, live: true });
  assert.deepEqual(s.sound.hums, [true, true, false], 'not after the pointer left');
});

test('mountNeon: the recordings are fetched on SXM Tools when sound is on, and not with it off', async () => {
  const s = setup(); await ready();
  assert.ok(s.audio.samples.includes('neon-crackle') && s.audio.samples.includes('neon-hum'));
  const off = setup();
  off.audio.samples.length = 0;
  off.audio.wanted = () => false;
  off.audio.emit({ wanted: false, live: false });
  assert.deepEqual(off.audio.samples, []);
});

test('mountNeon: a hidden browser tab lets the flare go', async () => {
  const s = setup(); await ready();
  s.crop.fire('pointermove', A);
  s.doc.hidden = true; s.doc.fire('visibilitychange');
  assert.deepEqual(s.sound.hums, [true, false]);
});

// ---- the whole chain on fake canvases: the default reader and renderer, mounted by sxm.js with ctx's neonSound ----
function fakeCanvasDoc(pic) {
  const ctx2d = (c) => ({
    canvas: c, globalAlpha: 1, globalCompositeOperation: 'source-over', filter: 'none', imageSmoothingQuality: 'low',
    ops: [],
    clearRect() {}, putImageData() {},
    drawImage(src, x, y, w, h) { this.ops.push(['drawImage', src, x, y, w, h]); if (src.pic) c.pic = src.pic; },
    createImageData: (w, h) => ({ width: w, height: h, data: new Uint8ClampedArray(w * h * 4) }),
    getImageData(x0, y0, w, h) {   // the picture scaled to this canvas, nearest pixel
      const out = new Uint8ClampedArray(w * h * 4), p = c.pic;
      if (p) for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
        const sx = Math.min(p.width - 1, Math.floor((x0 + x + 0.5) * p.width / c.width)), sy = Math.min(p.height - 1, Math.floor((y0 + y + 0.5) * p.height / c.height));
        for (let i = 0; i < 4; i++) out[(y * w + x) * 4 + i] = p.data[(sy * p.width + sx) * 4 + i];
      }
      return { data: out, width: w, height: h };
    },
  });
  const made = [];
  const canvas = () => { const c = { width: 300, height: 150, ...el() }; c.getContext = () => (c.g ||= ctx2d(c)); made.push(c); return c; };
  return { canvas, made };
}

test('sxm.js mounts the neon with the one neonSound of the context and unmount stops it (R6)', async () => {
  const src = readFileSync('static/js/pages/sxm.js', 'utf8');
  assert.doesNotMatch(src, /createNeonSound/, 'no second instance: the gate is shared with the header tab');
  const app = readFileSync('static/js/app.js', 'utf8');
  assert.match(app, /makeContext\(window, route, audio, live, neonSound\)/);
  const win = { matchMedia: () => ({ matches: false }), performance: { now: () => 0 } };
  const ns = {};
  assert.equal(makeContext(win, { search: '', hash: '' }, null, null, ns).neonSound, ns);

  const { mount, unmount } = await import('../static/js/pages/sxm.js');
  const pic = scene(), cv = fakeCanvasDoc(pic);
  const root = el();
  const doc = { ...el(), documentElement: root, hidden: false, defaultView: { devicePixelRatio: 1 }, createElement: () => cv.canvas(),
    getElementById: () => null };
  const img = { ...el(), pic, naturalWidth: pic.width, naturalHeight: pic.height, decode: () => Promise.resolve() };
  const neo = cv.canvas();
  const crop = { ...el(), ownerDocument: doc, getBoundingClientRect: () => ({ left: 0, top: 0, width: 300, height: 200 }),
    querySelector: (s) => (s === 'img' ? img : s === 'canvas.neo' ? neo : null) };
  const lb = { addEventListener() {}, removeEventListener() {}, classList: { remove() {} } };
  const page = { ownerDocument: doc, closest: () => null, addEventListener() {}, removeEventListener() {},
    querySelector: (q) => (q === '#lb' ? lb : q === '.logo-crop' ? crop : null), querySelectorAll: () => [] };
  const neonSound = { crackles: [], hums: [], crackle(k) { neonSound.crackles.push(k); }, hum(on) { neonSound.hums.push(on); } };
  const audio = { wanted: () => false, live: () => false, subscribe: () => () => {}, sample: () => Promise.resolve(null) };
  const frames = [];
  const realRaf = globalThis.requestAnimationFrame;
  globalThis.requestAnimationFrame = (fn) => { frames.push(fn); return frames.length; };
  globalThis.cancelAnimationFrame = () => {};
  try {
    mount(page, { audio, live: null, neonSound, reducedMotion: false, now: () => 5000, hash: '' });
    await ready(); await ready();
    frames.splice(0).forEach((fn) => fn(5000));
    assert.ok(crop.has('ready'), 'the canvas drew the logo');
    assert.ok(neo.g.ops.some((o) => o[0] === 'drawImage'));
    crop.fire('pointermove', A);
    assert.equal(neonSound.crackles.length, 1, 'the crackle goes through ctx.neonSound');
    assert.deepEqual(neonSound.hums, [true]);
    unmount();
    assert.deepEqual(neonSound.hums, [true, false], 'unmount lets the hum go');
    assert.equal(crop.listeners(), 0);
  } finally {
    globalThis.requestAnimationFrame = realRaf;
    delete globalThis.cancelAnimationFrame;
  }
});

// ---- fix round 1 ----
test('mountNeon: the picture is read and cut once per address; another address is read again', async () => {
  let reads = 0;
  const read = () => { reads++; return Promise.resolve(scene()); };
  const a = setup({ read, src: '/same.png' }); await ready();
  a.neon.stop();
  const b = setup({ read, src: '/same.png' }); await ready();
  assert.equal(reads, 1, 'the second mount skips the read and the cut');
  assert.equal(b.views[0].cut, a.views[0].cut, 'the same cut');
  b.crop.fire('pointermove', A);
  assert.equal(b.sound.crackles.length, 1, 'and it answers');
  setup({ read, src: '/other.png' }); await ready();
  assert.equal(reads, 2);
});

test('mountNeon: a failed read is not kept: the next mount tries again', async () => {
  let reads = 0;
  setup({ src: '/flaky.png', read: () => { reads++; return Promise.reject(new Error('EncodingError')); } }); await ready();
  setup({ src: '/flaky.png', read: () => { reads++; return Promise.resolve(scene()); } }); await ready();
  assert.equal(reads, 2);
});

test('canvasRenderer: the screen layout is made once per size and kept with the cut', async () => {
  const { canvasRenderer } = await import('../static/js/sxm/neon.js');
  const { cutLogo } = await import('../static/js/sxm/neon-cut.js');
  const pic = scene(), cut = cutLogo(pic.data, pic.width, pic.height), cv = fakeCanvasDoc(pic);
  let w = 300;
  const doc = { defaultView: { devicePixelRatio: 1 }, createElement: () => cv.canvas() };
  const crop = { getBoundingClientRect: () => ({ left: 0, top: 0, width: w, height: w * 2 / 3 }) };
  const img = { pic };
  const one = canvasRenderer({ crop, canvas: cv.canvas(), img, cut, doc });
  assert.equal(one.layout(), true);
  const made = cv.made.length;
  const two = canvasRenderer({ crop, canvas: cv.canvas(), img, cut, doc });
  assert.equal(two.layout(), true, 'a new canvas still needs its first frame');
  assert.equal(cv.made.length, made + 1, 'only the new screen canvas: no reading, no pieces made again');
  w = 150;
  assert.equal(two.layout(), true);
  assert.ok(cv.made.length > made + 1, 'another size is laid out afresh');
});

test('mountNeon: a layout that fails on resize after the first frame brings the picture back, with one warning', async () => {
  let fail = false;
  const render = ({ cut }) => ({ cut, layout() { if (fail) throw new Error('tainted'); return true; }, draw() {}, destroy() {} });
  const s = setup({ render }); await ready();
  s.frame(1000);
  assert.ok(s.crop.has('ready'));
  fail = true;
  s.resize(); s.resize(); s.resize();
  assert.ok(!s.crop.has('ready'), 'the picture shows again');
  assert.equal(s.warns.length, 1);
  s.frame(1100);
  assert.ok(!s.crop.has('ready'), 'and no frame brings the empty canvas back');
  s.crop.fire('pointermove', A);
  assert.deepEqual(s.sound.crackles, []);
});

test('mountNeon: sound off at mount fetches nothing', async () => {
  const s = setup({ wanted: false }); await ready();
  s.audio.emit({ wanted: false, live: false });
  s.crop.fire('pointermove', A);
  assert.deepEqual(s.audio.samples, []);
});

test('mountNeon: the recordings are asked for once per turn of sound on, not on every sound event', async () => {
  const s = setup(); await ready();
  const n = s.audio.samples.length;
  assert.equal(n, 2);
  s.audio.emit({ wanted: true, live: false });
  s.audio.emit({ wanted: true, live: true });
  s.audio.emit({ wanted: true, live: true });
  assert.equal(s.audio.samples.length, 2);
  s.audio.isWanted = false; s.audio.emit({ wanted: false, live: false });
  s.audio.isWanted = true; s.audio.emit({ wanted: true, live: false });
  s.audio.emit({ wanted: true, live: true });
  assert.equal(s.audio.samples.length, 4, 'once more after sound was turned off and on');
});

// ---- a held finger draws the neon ----
const finger = { pointerType: 'touch', pointerId: 7 };
const tm = () => { const ev = { prevented: 0, preventDefault() { ev.prevented++; } }; return ev; };

test('mountNeon: a finger held HOLD_MS on the logo drags the light, and the page does not scroll', async () => {
  assert.equal(HOLD_MS, 300); assert.equal(HOLD_SLOP, 10);
  const s = setup(); await ready();
  s.at(1000); s.crop.fire('pointerdown', { ...A, ...finger });
  const early = tm(); s.crop.fire('touchmove', early);
  assert.equal(early.prevented, 0, 'before the hold, the page may scroll');
  s.tick(1300);
  s.at(1400); s.crop.fire('pointermove', { ...B, ...finger });
  s.until(2200);
  assert.equal(last(s, B).flare, 1, 'the piece under the finger burns');
  assert.equal(last(s, A).flare, 0, 'the old one cooled');
  const mv = tm(); s.crop.fire('touchmove', mv);
  assert.equal(mv.prevented, 1);
  s.tick(5000);
  assert.equal(last(s, B).flare, 1, 'no cool timer runs while the finger is down');
  s.crop.fire('pointermove', { ...EMPTY, ...finger });
  assert.deepEqual(s.sound.hums.at(-1), false, 'onto nothing it cools');
});

test('mountNeon: a quick swipe past the slop starts no drag, scrolls, and the piece cools in TOUCH_COOL_MS', async () => {
  const s = setup(); await ready();
  s.at(1000); s.crop.fire('pointerdown', { ...A, ...finger });
  s.at(1100); s.crop.fire('pointermove', { clientX: 70, clientY: 60, ...finger });
  s.tick(1210);
  s.at(1500); s.crop.fire('pointermove', { ...B, ...finger });
  const mv = tm(); s.crop.fire('touchmove', mv);
  assert.equal(mv.prevented, 0);
  assert.equal(s.sound.crackles.length, 1, 'B was not lit');
  s.until(2400); s.tick(2400);
  assert.equal(last(s, A).flare, 1, 'still lit at 1400 ms');
  s.tick(2500);
  assert.deepEqual(s.sound.hums, [true, false]);
});

test('mountNeon: after a drag the last piece cools TOUCH_COOL_MS after the finger lifts', async () => {
  const s = setup(); await ready();
  s.at(1000); s.crop.fire('pointerdown', { ...A, ...finger });
  s.tick(1300);
  s.at(1400); s.crop.fire('pointermove', { ...B, ...finger });
  s.at(3000); s.crop.fire('pointerup', finger);
  s.until(4400); s.tick(4400);
  assert.equal(last(s, B).flare, 1, 'still lit 1400 ms after the lift');
  s.tick(4500);
  assert.deepEqual(s.sound.hums, [true, false]);
  const mv = tm(); s.crop.fire('touchmove', mv);
  assert.equal(mv.prevented, 0, 'the drag is over');
});

test('mountNeon: pointercancel and lostpointercapture end the drag', async () => {
  for (const type of ['pointercancel', 'lostpointercapture']) {
    const s = setup(); await ready();
    s.at(1000); s.crop.fire('pointerdown', { ...A, ...finger });
    s.tick(1300);
    s.crop.fire(type, { ...finger, target: s.crop });
    const mv = tm(); s.crop.fire('touchmove', mv);
    assert.equal(mv.prevented, 0, type);
    s.crop.fire('pointermove', { ...B, ...finger });
    assert.equal(s.sound.crackles.length, 1, 'B is not lit by a finger that is no longer dragging');
    assert.equal(s.timers.size, 1, 'the cool timer runs');
  }
});

test('mountNeon: a hidden tab and stop() clear the hold and the drag', async () => {
  const a = setup(); await ready();
  a.at(1000); a.crop.fire('pointerdown', { ...A, ...finger });
  a.neon.stop();
  assert.equal(a.timers.size, 0);
  const b = setup(); await ready();
  b.at(1000); b.crop.fire('pointerdown', { ...A, ...finger });
  b.doc.hidden = true; b.doc.fire('visibilitychange');
  assert.equal(b.timers.size, 0, 'no hold timer');
  b.tick(1300);
  const mv = tm(); b.crop.fire('touchmove', mv);
  assert.equal(mv.prevented, 0);
  const c = setup(); await ready();
  c.at(1000); c.crop.fire('pointerdown', { ...A, ...finger }); c.tick(1300);
  c.doc.hidden = true; c.doc.fire('visibilitychange');
  const mv2 = tm(); c.crop.fire('touchmove', mv2);
  assert.equal(mv2.prevented, 0);
});

test('mountNeon: the mouse neither holds nor drags', async () => {
  const s = setup(); await ready();
  s.at(1000); s.crop.fire('pointerdown', A);
  assert.equal(s.timers.size, 0);
  const mv = tm(); s.crop.fire('touchmove', mv);
  assert.equal(mv.prevented, 0);
  s.at(2000); s.crop.fire('pointermove', B);
  assert.equal(s.sound.crackles.length, 2, 'hover still lights');
  s.crop.fire('pointerup', {});
  assert.deepEqual(s.sound.hums, [true]);
});

// ---- the ignition: the logo lights piece by piece when the tab opens ----
const ignTimers = (s) => [...s.timers.values()].filter((t) => t.ms >= IGNITE_DELAY_MS && t.ms !== TOUCH_COOL_MS && t.ms !== HOLD_MS);

test('igniteSteps: the mark clockwise from the top, then sxm, tools, the motto words left to right', () => {
  const t = (id, box, word = false) => ({ id, word, box });
  const piece = (k, tube, target) => ({ k, tube, target });
  const cut = {
    targets: [t('r', [90, 40, 100, 50]), t('l', [0, 40, 10, 50]), t('b', [40, 90, 60, 100]), t('top', [40, 0, 60, 10]),
      t('s1', [0, 120, 10, 130]), t('s2', [20, 120, 30, 130]), t('t1', [0, 150, 10, 160]),
      t('w2', [200, 300, 210, 310], true), t('w0', [0, 300, 10, 310], true), t('w1', [100, 300, 110, 310], true)],
    pieces: [piece(1, 'mark', 'r'), piece(2, 'mark', 'l'), piece(3, 'mark', 'b'), piece(4, 'mark', 'top'),
      piece(5, 'sxm', 's1'), piece(6, 'sxm', 's2'), piece(7, 'tools', 't1'),
      piece(8, 'motto', 'w2'), piece(9, 'motto', 'w0'), piece(10, 'motto', 'w1')],
  };
  assert.deepEqual(igniteSteps(cut), [['top'], ['r'], ['b'], ['l'], ['s1', 's2'], ['t1'], ['w0'], ['w1'], ['w2']]);
});

test('ignition: an off event is dipped until its time, then the plain twitch, then lit with no flare', () => {
  assert.equal(IGNITE_DELAY_MS, 150); assert.equal(IGNITE_GAP_MS, 60);
  const ev = { tw: 100, off: true };
  const pre = neonLevel(ev, 50);
  assert.equal(pre.glow, 0); assert.equal(pre.light, DIP_LIGHT); assert.equal(pre.flare, 0);
  assert.equal(neonLevel(ev, 99).glow, 0);
  assert.equal(neonLevel(ev, 100).glow, 0, 'the twitch begins with a dip');
  assert.equal(neonLevel(ev, 100 + 100).glow, 1, 'lit between its dips');
  const post = neonLevel(ev, 100 + TWITCH_MS);
  assert.equal(post.glow, 1); assert.equal(post.light, 1); assert.equal(post.flare, 0);
  assert.equal(neonLevel(ev, 5000).flare, 0);
});

test('ignition: neonMoving is true while pending and during the twitch, false after', () => {
  const ev = { tw: 100, off: true };
  assert.equal(neonMoving(ev, 0), true);
  assert.equal(neonMoving(ev, 100 + TWITCH_MS - 1), true);
  assert.equal(neonMoving(ev, 100 + TWITCH_MS), false);
});

test('ignition: after the first draw every target is dark and lights in the fixed order, 150 + i * 60 ms', async () => {
  const s = setup({ ignite: true }); await ready();
  const ids = s.views[0].cut.targets.map((t) => t.id);
  assert.equal(ids.length, 3);
  const order = igniteSteps(s.views[0].cut).flat();
  s.frame(1000);
  assert.deepEqual(ignTimers(s).map((t) => t.ms).sort((a, b) => a - b), [150, 210, 270]);
  for (const p of s.views[0].cut.pieces) assert.equal(s.draws[0][p.k].glow, 0, 'dark at the first draw');
  assert.ok(s.crop.has('ready'));
  const lit = (ms, id) => { s.until(ms); const p = s.views[0].cut.pieces.find((x) => x.target === id); return s.draws.at(-1)[p.k]; };
  s.tick(1149); assert.deepEqual(s.sound.crackles, []);
  s.tick(1150); assert.deepEqual(s.sound.crackles, ['logo-' + order[0]]);
  s.tick(1209); assert.equal(s.sound.crackles.length, 1);
  s.tick(1210); assert.deepEqual(s.sound.crackles, order.slice(0, 2).map((i) => 'logo-' + i));
  s.tick(1270); assert.deepEqual(s.sound.crackles, order.map((i) => 'logo-' + i), 'one crackle per target');
  assert.equal(ignTimers(s).length, 0);
  assert.equal(lit(1140, order[0]).glow, 0, 'the first is still dark before its time');
  assert.equal(lit(1160, order[0]).glow, 0, 'and dips when it starts');
  assert.equal(lit(1160, order[2]).glow, 0, 'the last is still dark');
  assert.equal(lit(1500, order[0]).glow, 1);
  assert.equal(lit(1700, order[2]).glow, 1);
  assert.equal(lit(1700, order[2]).flare, 0, 'no flare');
  s.frame(3000);
  assert.equal(s.rafQ.size, 0, 'frames stop when the last one is lit');
});

test('ignition: a touch on a waiting target lights it now, once, with no second crackle', async () => {
  const s = setup({ ignite: true }); await ready();
  s.frame(1000);
  const kA = kOf(s, A), idA = s.views[0].cut.pieces.find((p) => p.k === kA).target;
  s.at(1010); s.crop.fire('pointermove', A);
  assert.deepEqual(s.sound.crackles, ['logo-' + idA]);
  s.frame(1010);
  assert.equal(s.draws.at(-1)[kA].glow, 0, 'its own twitch');
  s.until(1100);
  assert.equal(s.draws.at(-1)[kA].glow, 1, 'lit between the dips');
  s.crop.fire('pointerleave', {});
  s.tick(2000);
  assert.equal(s.sound.crackles.filter((c) => c === 'logo-' + idA).length, 1, 'no second crackle');
  assert.equal(s.sound.crackles.length, 3);
});

test('ignition: under html.boot nothing is lit or dimmed; after bootend the ignition starts', async () => {
  const s = setup({ boot: true, ignite: true }); await ready();
  assert.equal(ignTimers(s).length, 0); assert.equal(s.draws.length, 0);
  s.root.classList.remove('boot'); s.doc.fire('bootend'); s.runIdle(); await ready();
  assert.equal(ignTimers(s).length, 0, 'not before the first draw');
  s.frame(2000);
  assert.equal(ignTimers(s).length, 3);
  s.tick(2150);
  assert.equal(s.sound.crackles.length, 1);
});

test('ignition: unmount clears the timers; a failed layout stops it', async () => {
  const s = setup({ ignite: true }); await ready();
  s.frame(1000);
  const ids = ignTimers(s).length; assert.equal(ids, 3);
  s.neon.stop();
  assert.equal(ignTimers(s).length, 0);
  s.tick(5000);
  assert.deepEqual(s.sound.crackles, []);
  const f = setup({ ignite: true }); await ready();
  f.frame(1000);
  f.views[0].layout = () => { throw new Error('boom'); };
  f.resize();
  assert.equal(ignTimers(f).length, 0);
  f.tick(5000);
  assert.deepEqual(f.sound.crackles, []);
});

test('ignition: a step with several targets starts them together and crackles once', async () => {
  const s = setup({ ignite: true }); await ready();
  for (const p of s.views[0].cut.pieces) if (p.tube === 'mark') p.tube = 'sxm';   // A and B are one step now
  const steps = igniteSteps(s.views[0].cut);
  assert.equal(steps[0].length, 2);
  s.frame(1000);
  assert.deepEqual(ignTimers(s).map((t) => t.ms).sort((a, b) => a - b), [150, 210]);
  const [a, b] = steps[0].map((id) => s.views[0].cut.pieces.find((p) => p.target === id).k);
  s.until(1160);
  assert.equal(s.draws.at(-1)[a].glow, 0); assert.equal(s.draws.at(-1)[b].glow, 0);
  s.tick(1150);
  assert.deepEqual(s.sound.crackles, ['logo-' + steps[0][0]]);
  s.tick(1210);
  assert.equal(s.sound.crackles.length, 2);
});

test('igniteSteps: a top piece a hair left of the centre still comes first (the real top pin sits at -90.3°)', () => {
  const t = (id, box) => ({ id, word: false, box });
  const cut = {
    targets: [t('top', [38, 0, 60, 10]), t('ur', [60, 10, 80, 30]), t('ul', [20, 10, 40, 30]), t('b', [40, 90, 60, 100])],
    pieces: [{ k: 1, tube: 'mark', target: 'top' }, { k: 2, tube: 'mark', target: 'ur' }, { k: 3, tube: 'mark', target: 'ul' }, { k: 4, tube: 'mark', target: 'b' }],
  };
  assert.deepEqual(igniteSteps(cut).flat(), ['top', 'ur', 'b', 'ul']);
});

test('ignition: the motto words wait IGNITE_WORD_GAP_MS each, the rest IGNITE_GAP_MS', async () => {
  const { igniteDelays, IGNITE_WORD_GAP_MS } = await import('../static/js/sxm/neon.js');
  assert.equal(IGNITE_WORD_GAP_MS, 300);
  const steps = [['a'], ['b'], ['s1', 's2'], ['w0'], ['w1'], ['w2']];
  const word = (id) => id[0] === 'w';
  assert.deepEqual(igniteDelays(steps, word), [150, 210, 270, 330, 630, 930]);
});

const blank = () => { const p = scene(); return { ...p, data: new Uint8ClampedArray(p.data.length) }; };

test('mountNeon: an empty read is read again; the neon ends ready and drawn after the retry', async () => {
  let reads = 0;
  const s = setup({ src: '/blank-once.png', read: () => Promise.resolve(++reads === 1 ? blank() : scene()) }); await ready(); await ready();
  assert.equal(reads, 2);
  assert.equal(s.views.length, 1);
  s.frame(1000);
  assert.ok(s.crop.has('ready'));
  assert.ok(s.draws.length > 0 && s.draws.at(-1)[s.views[0].cut.pieces[0].k], 'the pieces are drawn');
  assert.deepEqual(s.warns, []);
});

test('mountNeon: a read that is always empty keeps the plain picture with one warning, and is not kept for the next visit', async () => {
  let reads = 0;
  const waits = [];
  const s = setup({ src: '/blank-always.png', wait: (ms) => { waits.push(ms); return Promise.resolve(); }, read: () => { reads++; return Promise.resolve(blank()); } });
  await ready(); await ready();
  assert.equal(reads, 3, 'three tries in all');
  assert.deepEqual(waits, [250, 250]);
  assert.equal(s.views.length, 0);
  assert.equal(s.warns.length, 1);
  s.frame(1000);
  assert.ok(!s.crop.has('ready'));
  const t = setup({ src: '/blank-always.png', read: () => { reads++; return Promise.resolve(scene()); } }); await ready(); await ready();
  assert.equal(reads, 4, 'the next mount reads again');
  t.frame(1000);
  assert.ok(t.crop.has('ready'));
});

test('mountNeon: a layout that throws for an empty copy never marks ready', async () => {
  const render = () => ({ layout() { throw new Error('the logo copy came back empty'); }, draw() {}, destroy() {} });
  const s = setup({ render }); await ready();
  s.frame(1000);
  assert.ok(!s.crop.has('ready'));
  assert.equal(s.warns.length, 1);
});

test('canvasRenderer: an empty copy of the picture throws and is not kept with the cut', async () => {
  const { canvasRenderer } = await import('../static/js/sxm/neon.js');
  const { cutLogo } = await import('../static/js/sxm/neon-cut.js');
  const pic = scene(), cut = cutLogo(pic.data, pic.width, pic.height), cv = fakeCanvasDoc(pic);
  const doc = { defaultView: { devicePixelRatio: 1 }, createElement: () => cv.canvas() };
  const crop = { getBoundingClientRect: () => ({ left: 0, top: 0, width: 300, height: 200 }) };
  let img = { pic: blank() };
  const view = canvasRenderer({ crop, canvas: cv.canvas(), img, cut, doc });
  assert.throws(() => view.layout(), /empty/);
  assert.equal(cut.layouts.size, 0, 'the empty layout is not cached');
  img.pic = pic;   // the next try, with a good copy, works
  const again = canvasRenderer({ crop, canvas: cv.canvas(), img, cut, doc });
  assert.equal(again.layout(), true);
  assert.equal(cut.layouts.size, 1);
});

// the plain picture is the whole lit logo: while the cut is under way it must not show, or the logo is seen lit and
// then goes dark for its ignition (seen on a phone, where the cut is slow)
test('mountNeon: with the ignition the lit picture is hidden until the canvas draws, and comes back if the neon fails', async () => {
  const s = setup({ ignite: true, boot: true }); await ready();
  assert.ok(s.crop.has('wait'), 'hidden from the mount, under the boot screen too');
  s.root.classList.remove('boot'); s.doc.fire('bootend'); s.runIdle(); await ready();
  assert.ok(s.crop.has('wait'), 'still hidden while the first frame waits');
  s.frame(1000);
  assert.ok(s.crop.has('ready') && !s.crop.has('wait'), 'the canvas has drawn');
  s.neon.stop();
  assert.ok(!s.crop.has('wait'));
  const a = setup({ ignite: true, read: () => Promise.reject(new Error('EncodingError')) }); await ready();
  assert.ok(!a.crop.has('wait'), 'a picture that cannot be read shows');
  const b = setup({ ignite: true, render: () => { throw new Error('no 2d context'); } }); await ready();
  assert.ok(!b.crop.has('wait'), 'a canvas without a context: the picture shows');
  let fail = false;
  const c = setup({ ignite: true, render: ({ cut }) => ({ cut, layout() { if (fail) throw new Error('tainted'); return true; }, draw() {}, destroy() {} }) });
  await ready(); c.frame(1000); fail = true; c.resize();
  assert.ok(!c.crop.has('wait') && !c.crop.has('ready'), 'a failed layout: the picture shows');
  const d = setup({ ignite: false }); await ready();
  assert.ok(!d.crop.has('wait'), 'no ignition: the lit picture may stay until the canvas draws');
  const r = setup({ ignite: true, reduced: true }); await ready();
  assert.ok(!r.crop.has('wait'), 'reduced motion: the plain picture');
});
