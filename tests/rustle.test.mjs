import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRustle, HATCH_TICK, LEVEL, PEN } from '../static/js/sound/rustle.js';
import { activeFrames } from '../static/js/sound/grains.js';
import { gainOf, filterOf } from './helpers/fake-audio.mjs';
import { seeded, stubAudio, settle } from './helpers/stand-in-audio.mjs';
import { mount, unmount } from '../static/js/pages/etudes.js';

const near = (a, b, e = 1e-9) => assert.ok(Math.abs(a - b) < e, `${a} vs ${b}`);
const peakOf = (src) => gainOf(src).gain.log[1].value;

async function ready(opts) {
  const a = stubAudio(opts), r = createRustle(a, { rnd: seeded() });
  await r.need();
  return { a, r };
}

test('createRustle: the title\'s pen at LEVEL 0.4 × PEN 0.5 of the grain formula, twice as loud as the pencil behind the page', async () => {
  const { a, r } = await ready();
  r.pen('title', 'lead', 340, 1);
  const title = a.c.sources.slice();
  r.pen('bg', 'lead', 340, 1);
  const bg = a.c.sources.slice(title.length);
  assert.ok(title.length > 0 && bg.length > 0);
  // the title at 0.4 × 0.5 of the grain formula (the author's level, the pens' share of it), the background half
  assert.equal(LEVEL, 0.4);
  assert.equal(PEN, 0.5);
  const b = a.buffer, { norm } = activeFrames(b.getChannelData(0), b.sampleRate, b.duration);
  const p = 0.5 * 0.5 * norm * 0.4 * 0.5;
  for (const s of title) near(peakOf(s), p);
  for (const s of bg) near(peakOf(s), p / 2);
  assert.deepEqual(a.asked.every((n) => n === 'pencil-rustle'), true);
  assert.ok(a.asked.length > 0);
});

test('createRustle: a rub (the eraser, the sweep, the title running back) is pitched ×0.75 through a 1200 Hz low-pass', async () => {
  const { a, r } = await ready();
  for (let i = 0; i < 20; i++) r.pen('bg', 'rub', 665, 0.1);
  for (let i = 0; i < 20; i++) r.pen('title', 'rub', 665, 0.1);
  assert.ok(a.c.sources.length > 40);
  for (const s of a.c.sources) {
    const v = s.playbackRate.value;
    assert.ok(v >= 0.94 * 0.75 - 1e-9 && v <= 1.06 * 0.75 + 1e-9, `rate ${v}`);
    assert.equal(filterOf(s).frequency.value, 1200);
  }
  const n = a.c.sources.length;
  for (let i = 0; i < 20; i++) r.pen('title', 'lead', 665, 0.1);
  const lead = a.c.sources.slice(n);
  assert.ok(lead.length > 0);
  for (const s of lead) { assert.equal(filterOf(s), null); assert.ok(s.playbackRate.value >= 0.94 - 1e-9); }
});

test('createRustle: under 15 px/s it is silent', async () => {
  const { a, r } = await ready();
  for (let i = 0; i < 100; i++) { r.pen('title', 'lead', 14.9, 0.1); r.pen('bg', 'rub', 10, 0.1); r.pen('bg', 'lead', 0, 0.1); }
  assert.equal(a.c.sources.length, 0);
});

test('createRustle: each pen and kind gathers on its own', async () => {
  // 0.02 s at full speed is 0.68 of a grain: one each for four voices is none, a second for one of them is one
  const { a, r } = await ready();
  r.pen('title', 'lead', 665, 0.02); r.pen('bg', 'lead', 665, 0.02); r.pen('title', 'rub', 665, 0.02); r.pen('bg', 'rub', 665, 0.02);
  assert.equal(a.c.sources.length, 0, 'four voices, four accumulators');
  r.pen('title', 'lead', 665, 0.02);
  assert.equal(a.c.sources.length, 1);
  assert.equal(filterOf(a.c.sources[0]), null);
  r.pen('bg', 'lead', 665, 0.02);
  assert.equal(a.c.sources.length, 2);
  near(peakOf(a.c.sources[1]), peakOf(a.c.sources[0]) / 2);
});

test('createRustle: a 5 s step after a hidden tab gives no more grains than a 0.1 s step', async () => {
  const one = await ready(), five = await ready();
  one.r.pen('title', 'lead', 665, 0.1);
  five.r.pen('title', 'lead', 665, 5);
  assert.ok(one.a.c.sources.length > 0);
  assert.ok(five.a.c.sources.length <= one.a.c.sources.length, `${five.a.c.sources.length} vs ${one.a.c.sources.length}`);
  // and what a voice had gathered before the gap is dropped, not let out in a burst
  const { a, r } = await ready();
  r.pen('bg', 'lead', 665, 0.02);
  r.pen('bg', 'lead', 665, 5);
  assert.ok(a.c.sources.length <= 3, `${a.c.sources.length}`);
});

test('createRustle: the host\'s capped step of exactly 0.1 s after a hidden tab drops what was gathered', async () => {
  const { a, r } = await ready();
  r.pen('bg', 'lead', 665, 0.02);   // 0.68 of a grain gathered
  r.pen('bg', 'lead', 665, 0.1);    // 3.4 more: 4 without the reset, 3 with it
  assert.equal(a.c.sources.length, 3);
});

test('createRustle: need() with sound off downloads nothing', async () => {
  const a = stubAudio({ wanted: false }), r = createRustle(a, { rnd: seeded() });
  await r.need();
  assert.deepEqual(a.asked, []);
  r.pen('title', 'lead', 665, 0.1);
  assert.equal(a.c.sources.length, 0);
});

test('createRustle: not a grain after stop(), even when the recording comes in after it', async () => {
  const { a, r } = await ready();
  r.pen('title', 'lead', 665, 0.1);
  const n = a.c.sources.length;
  r.stop();
  for (let i = 0; i < 20; i++) { r.pen('title', 'lead', 665, 0.1); r.pen('bg', 'rub', 665, 0.1); }
  assert.equal(a.c.sources.length, n);
  const b = stubAudio(), q = createRustle(b, { rnd: seeded() });
  const p = q.need();
  q.stop();
  await p; await settle();
  q.pen('title', 'lead', 665, 0.1);
  assert.equal(b.c.sources.length, 0);
});

// ---- Études: the voices wired to the pencil and the pen ----

// a small DOM: the h1 with the pen's SVG, a document with fonts, a window with frames on demand
function classes() {
  const set = new Set();
  return { add: (...c) => c.forEach((x) => set.add(x)), remove: (...c) => c.forEach((x) => set.delete(x)), contains: (c) => set.has(c), toggle: (c, f) => ((f ?? !set.has(c)) ? set.add(c) : set.delete(c)) };
}
function listeners(o) {
  o.L = {};
  o.addEventListener = (t, fn) => { (o.L[t] ||= []).push(fn); };
  o.removeEventListener = (t, fn) => { o.L[t] = (o.L[t] || []).filter((f) => f !== fn); };
  return o;
}
function el(cls = []) {
  const e = { children: [], parentNode: null, attrs: new Map(), classList: classes() };
  cls.forEach((c) => e.classList.add(c));
  e.setAttribute = (k, v) => e.attrs.set(k, String(v));
  e.getAttribute = (k) => (e.attrs.has(k) ? e.attrs.get(k) : null);
  e.removeAttribute = (k) => e.attrs.delete(k);
  e.appendChild = (c) => { c.parentNode = e; e.children.push(c); return c; };
  e.remove = () => { if (e.parentNode) { e.parentNode.children = e.parentNode.children.filter((c) => c !== e); e.parentNode = null; } };
  e.all = () => e.children.flatMap((c) => [c, ...c.all()]);
  e.querySelector = (sel) => e.all().find((n) => n.classList.contains(sel.slice(1))) || null;
  return listeners(e);
}
function page() {
  const h1 = el(), w = h1.appendChild(el(['et-w'])), svg = w.appendChild(el(['et-pen']));
  svg.appendChild(el(['et-ms'])); svg.appendChild(el(['et-sw']));
  const fonts = { load: () => Promise.resolve([{}]), check: () => true };
  const doc = listeners({ documentElement: el(), hidden: false, fonts, createElementNS: () => el() });
  let clock = 0, id = 0;
  const frames = new Map();
  doc.defaultView = {
    performance: { now: () => clock },
    requestAnimationFrame: (fn) => { frames.set(++id, fn); return id; },
    cancelAnimationFrame: (i) => frames.delete(i),
    getComputedStyle: () => ({ fontSize: '104px' }),
  };
  const run = (ms = 1000 / 60) => { clock += ms; const f = [...frames.values()]; frames.clear(); f.forEach((fn) => fn(clock)); };
  const root = { ownerDocument: doc, querySelector: (s) => (s === 'h1.big' ? h1 : null), querySelectorAll: () => [] };
  return { root, run, frames };
}
// a rustle that writes down what it is told
function spyRustle() {
  const s = { needs: 0, pens: [], stops: 0 };
  s.make = (audio) => { s.audio = audio; return { need: () => { s.needs++; }, pen: (...a) => { s.pens.push(a); }, stop: () => { s.stops++; } }; };
  return s;
}

test('Études: mount with sound on asks for the recording; turning sound on while it is open asks again', async () => {
  const a = stubAudio({ wanted: true, live: false });
  const p = page();
  mount(p.root, { audio: a });
  await settle();
  assert.ok(a.asked.includes('pencil-rustle'), 'mount asks');
  unmount();
  const off = stubAudio({ wanted: false, live: false });
  mount(page().root, { audio: off });
  await settle();
  assert.deepEqual(off.asked, [], 'sound off: nothing');
  off.on = true; off.emit();
  await settle();
  assert.ok(off.asked.includes('pencil-rustle'), 'sound turned on on Études');
  unmount();
});

test('Études: the pencil feeds the bg voice, the title\'s pen the title voice; unmount stops and lets go', async () => {
  const spy = spyRustle(), a = stubAudio();
  const used = [];
  const live = { use: (s) => used.push(s), canvas: (w, h) => ({ width: w, height: h, getContext: () => new Proxy({}, { get: (t, k) => (k in t ? t[k] : () => ({ addColorStop() {} })), set: (t, k, v) => { t[k] = v; return true; } }) }), dpr: 1 };
  const p = page();
  mount(p.root, { audio: a, live }, { rustle: spy.make });
  assert.equal(spy.audio, a);
  assert.ok(spy.needs >= 1, 'need() at mount');
  a.emit();
  assert.ok(spy.needs >= 2, 'need() when the sound tells');
  const scene = used[0];
  scene.init(1200, 3000, (lo, hi) => lo + (hi - lo) / 2);
  scene.step(0.1, 0.1);
  const bg = spy.pens.filter((x) => x[0] === 'bg');
  assert.deepEqual(bg.map((x) => x[1]), ['lead', 'rub']);
  assert.equal(bg[0][3], 0.1);
  await settle();
  for (let i = 0; i < 30; i++) p.run();
  const title = spy.pens.filter((x) => x[0] === 'title');
  assert.ok(title.some((x) => x[1] === 'lead' && x[2] > 0), 'the title writes and rustles');
  assert.equal(spy.pens.length, bg.length + title.length);
  assert.equal(a.subs.size, 1);
  unmount();
  assert.equal(spy.stops, 1);
  assert.equal(a.subs.size, 0, 'no longer listens to the sound');
  const n = spy.pens.length;
  a.emit(); p.run();
  assert.equal(spy.pens.length, n);
});

test('Études: the real voices sound only through ctx.audio and stop at unmount', async () => {
  const a = stubAudio();
  const used = [];
  const live = { use: (s) => used.push(s), canvas: () => ({ width: 0, height: 0, getContext: () => new Proxy({}, { get: (t, k) => (k in t ? t[k] : () => ({ addColorStop() {} })), set: (t, k, v) => { t[k] = v; return true; } }) }), dpr: 1 };
  mount({ querySelectorAll: () => [] }, { audio: a, live });
  await settle();
  const scene = used[0];
  scene.init(1200, 3000, (lo, hi) => lo + (hi - lo) / 2);
  for (let i = 0; i < 300; i++) scene.step(0.1, i / 10);
  assert.ok(a.c.sources.length > 0, 'the pencil rustles');
  for (const s of a.c.sources) assert.equal(gainOf(s).out[0], a.master);
  unmount();
  const n = a.c.sources.length;
  for (let i = 0; i < 100; i++) scene.step(0.1, 30 + i / 10);
  assert.equal(a.c.sources.length, n, 'not a grain after unmount');
});

test('Études: with reduced motion nothing moves, so the rustle is never fetched', async () => {
  const a = stubAudio({ wanted: true, live: true });
  mount(page().root, { audio: a, reducedMotion: true });
  await settle();
  a.emit();
  await settle();
  assert.deepEqual(a.asked, []);
  assert.equal(a.subs.size, 0, 'no listening to the sound either');
  unmount();
});

test('Études: without sound in ctx it mounts as before', () => {
  assert.doesNotThrow(() => { mount({ querySelectorAll: () => [] }, {}); unmount(); });
});

test('createRustle: a hatching tick of the pencil behind the page is one grain at HATCH_TICK, at the background\'s gain', async () => {
  assert.equal(HATCH_TICK, 0.3);
  const { a, r } = await ready();
  r.pen('bg', 'lead', 665, 0.02);   // a rustle under way keeps what it gathered
  assert.equal(r.pen('bg', 'tick', 1, 1 / 30), 1);
  assert.equal(a.c.sources.length, 1);
  const b = a.buffer, { norm } = activeFrames(b.getChannelData(0), b.sampleRate, b.duration);
  near(peakOf(a.c.sources[0]), 0.5 * HATCH_TICK * norm * 0.4 * 0.5 * 0.5);   // LEVEL × PEN × the background
  assert.equal(filterOf(a.c.sources[0]), null);
  r.pen('bg', 'lead', 665, 0.02);
  assert.equal(a.c.sources.length, 2);
  r.stop();
  assert.equal(r.pen('bg', 'tick', 1, 1 / 30), 0);
});
