import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  STROKES, penLine, partPath, ease, timeline, titleAt, mountPen,
  HATCH, HOLD, GAP_ENTER, GAP_AGAIN, REWIND_H, HOLD_AT, HATCH_V,
} from '../static/js/etudes/pen.js';

const TL = timeline(), W = TL.WRITE;
const PERIOD = HOLD + REWIND_H + W / 2.2 + GAP_AGAIN + W + HATCH;
const near = (a, b, e = 1e-6) => Math.abs(a - b) <= e;

test('the strokes are the prototype\'s eleven, with their mask widths', () => {
  assert.equal(STROKES.length, 11);
  assert.deepEqual(STROKES.map((s) => s[0]), [30, 26, 26, 28, 28, 34, 40, 26, 26, 26, 26]);
  assert.deepEqual(STROKES[9][1].slice(0, 4), [113, -104, 167, -136]);
  assert.deepEqual(STROKES[10][1], [120, -267, 111, -257, 86, -236, 81, -233, 75, -234]);
});

test('penLine measures a polyline and partPath cuts it', () => {
  const l = penLine([0, 0, 30, 40, 30, 50]);
  assert.deepEqual(l.L, [0, 50, 60]);
  assert.equal(l.len, 60);
  assert.equal(partPath(l, 0), '');
  assert.equal(partPath(l, 25), 'M0 0L15.0 20.0');
  assert.equal(partPath(l, 50), 'M0 0L30 40L30.0 40.0', 'as in the prototype: a cut on a vertex repeats it');
  assert.equal(partPath(l, 60), 'M0 0L30 40L30 50');
  assert.equal(ease(0), 0);
  assert.ok(near(ease(1), 1));
  assert.ok(near(ease(0.5), 0.5));
});

test('timeline: the word in WRITE = 2.7765 s, strokes in order, a breath before the t\'s bar', () => {
  assert.ok(near(W, 2.7765, 0.001), `WRITE ${W}`);
  const s = TL.strokes;
  assert.equal(s.length, 11);
  assert.ok(near(s[0].t0, 0.12));
  for (let i = 1; i < s.length; i++) assert.ok(s[i].t0 >= s[i - 1].t0 + s[i - 1].dur + 0.06, `stroke ${i} after ${i - 1}`);
  assert.ok(s[9].t0 >= s[8].t0 + s[8].dur + 0.28);
  for (const x of s) assert.ok(near(x.dur, Math.max(0.1, x.len / 1700)));
  assert.ok(near(s[10].t0 + s[10].dur, W));
  assert.ok(near(HOLD_AT, GAP_ENTER + W + HATCH));
});

test('titleAt: gap, write, hatch, hold, then rewind and gap, round and round', () => {
  let r = titleAt(0.1, TL);
  assert.equal(r.phase, 'gap'); assert.equal(r.wt, 0); assert.equal(r.h, 0); assert.equal(r.pen, null);

  r = titleAt(0.25 + W / 2, TL);
  assert.equal(r.phase, 'write'); assert.ok(near(r.wt, W / 2)); assert.equal(r.h, 0);
  // W / 2 falls in the lift between the d's bowl and its stem: the pen is checked in the middle of the stem
  const st = TL.strokes[6];
  r = titleAt(0.25 + st.t0 + st.dur / 2, TL);
  assert.equal(r.phase, 'write');
  assert.ok(r.pen, 'the pen is on a stroke');
  const on = TL.strokes.findIndex((s) => r.wt >= s.t0 && r.wt < s.t0 + s.dur);
  assert.ok(on >= 0);
  const p = penLine(STROKES[on][1]);
  const minD = Math.min(...p.p.map(([x, y]) => Math.hypot(x - r.pen.x, y - r.pen.y)));
  assert.ok(minD < 60, 'near the stroke it is on');
  assert.ok(r.v > 0);

  r = titleAt(0.25 + W + 0.4, TL);
  assert.equal(r.phase, 'hatch'); assert.ok(near(r.h, 0.5)); assert.ok(r.pen); assert.ok(r.v > 0);

  r = titleAt(HOLD_AT + 1, TL);
  assert.equal(r.phase, 'hold'); assert.equal(r.wt, Infinity); assert.equal(r.h, 1); assert.equal(r.pen, null); assert.equal(r.v, 0);

  r = titleAt(HOLD_AT + HOLD + 0.1, TL);
  assert.equal(r.phase, 'rewind'); assert.equal(r.wt, Infinity); assert.ok(near(r.h, 1 - 0.1 / REWIND_H));
  r = titleAt(HOLD_AT + HOLD + REWIND_H + W / 4.4, TL);
  assert.equal(r.phase, 'rewind'); assert.ok(near(r.wt, W / 2, 1e-6)); assert.equal(r.h, 0);

  r = titleAt(HOLD_AT + HOLD + REWIND_H + W / 2.2 + 0.3, TL);
  assert.equal(r.phase, 'gap'); assert.equal(r.wt, 0);
  r = titleAt(HOLD_AT + HOLD + REWIND_H + W / 2.2 + GAP_AGAIN + 0.5, TL);
  assert.equal(r.phase, 'write'); assert.ok(near(r.wt, 0.5));

  for (let t = HOLD_AT; t < HOLD_AT + PERIOD; t += 0.0937) {
    const a = titleAt(t, TL), b = titleAt(t + PERIOD, TL);
    assert.equal(a.phase, b.phase, `phase at ${t}`);
    assert.ok(a.wt === b.wt || near(a.wt, b.wt, 1e-6), `wt at ${t}`);
    assert.ok(near(a.h, b.h, 1e-6));
    assert.equal(!a.pen, !b.pen);
    if (a.pen) assert.ok(near(a.pen.x, b.pen.x, 1e-3) && near(a.pen.y, b.pen.y, 1e-3));
  }
});

test('titleAt: the pen is lifted between strokes and before the first', () => {
  const s = TL.strokes;
  assert.equal(titleAt(0.25 + 0.06, TL).pen, null, 'before the first stroke');
  for (let i = 1; i < s.length; i++) {
    const mid = (s[i - 1].t0 + s[i - 1].dur + s[i].t0) / 2;
    const r = titleAt(0.25 + mid, TL);
    assert.equal(r.phase, 'write');
    assert.equal(r.pen, null, `lift before stroke ${i}`);
    assert.equal(r.v, 0);
  }
});

test('titleAt: the shade sweeps in at 0.15 of a pen\'s speed (it is heard quieter), and out at the rewind strokes\' speed', () => {
  assert.equal(HATCH_V, 0.15);
  const h = titleAt(GAP_ENTER + W + HATCH / 2, TL);
  assert.equal(h.phase, 'hatch');
  assert.ok(near(h.v, 1700 * 0.15), `hatch ${h.v}`);
  const r = titleAt(HOLD_AT + HOLD + REWIND_H / 2, TL);
  assert.equal(r.phase, 'rewind'); assert.equal(r.wt, Infinity);
  assert.ok(near(r.v, 1700 * W / (W / 2.2)), `shade-out ${r.v}`);
});

// ---- a small DOM for mountPen ----
function classes() {
  const set = new Set();
  return { set, add: (...c) => c.forEach((x) => set.add(x)), remove: (...c) => c.forEach((x) => set.delete(x)), contains: (c) => set.has(c), toggle: (c, f) => ((f ?? !set.has(c)) ? set.add(c) : set.delete(c)) };
}
function listeners(o) {
  o.L = {};
  o.addEventListener = (t, fn) => { (o.L[t] ||= []).push(fn); };
  o.removeEventListener = (t, fn) => { o.L[t] = (o.L[t] || []).filter((f) => f !== fn); };
  o.fire = (t) => (o.L[t] || []).slice().forEach((f) => f({ type: t }));
  o.count = () => Object.values(o.L).reduce((s, a) => s + a.length, 0);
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
function setup({ font = 'ok', boot = false, hidden = false, io = true, reduced = false } = {}) {
  const h1 = el(), w = h1.appendChild(el(['et-w'])), svg = w.appendChild(el(['et-pen']));
  const ms = svg.appendChild(el(['et-ms'])), sw = svg.appendChild(el(['et-sw']));
  const html = el(); if (boot) html.classList.add('boot');
  let clock = 0, id = 0;
  const frames = new Map(), pens = [];
  const fontCalls = [];
  const fonts = {
    load: (f) => { fontCalls.push(f); return font === 'ok' ? Promise.resolve([{}]) : font === 'none' ? Promise.resolve([]) : font === 'never' ? new Promise(() => {}) : font === 'late' ? new Promise((r) => { fonts.resolve = () => r([{}]); }) : Promise.reject(new Error('net')); },
    check: () => font === 'ok' || font === 'late',
  };
  const doc = listeners({ documentElement: html, hidden, fonts, createElementNS: () => el() });
  const observers = [];
  class IO {
    constructor(cb) { this.cb = cb; this.els = []; observers.push(this); }
    observe(e) { this.els.push(e); }
    disconnect() { this.els = []; this.gone = true; }
    send(on) { this.cb([{ target: h1, isIntersecting: on }]); }
  }
  const win = { getComputedStyle: () => ({ fontSize: '104px' }), ...(io ? { IntersectionObserver: IO } : {}) };
  const raf = (fn) => { id++; frames.set(id, fn); return id; };
  const caf = (i) => { frames.delete(i); };
  const run = (ms = 1000 / 60) => { clock += ms; const f = [...frames.values()]; frames.clear(); f.forEach((fn) => fn(clock)); };
  const opts = { doc, win, now: () => clock, raf, caf, reduced, onPen: (k, v, dt) => pens.push({ k, v, dt }) };
  return { h1, w, svg, ms, sw, html, doc, win, frames, pens, fonts, fontCalls, observers, opts, run, at: () => clock, set: (t) => { clock = t; } };
}
const settle = () => new Promise((r) => setImmediate(r));
const masks = (s) => s.ms.children.map((c) => c.getAttribute('d') || '');
const blank = (s) => masks(s).every((d) => d === '');

test('mountPen: no Reenie Beanie, no pen: the plain heading stays', async () => {
  for (const font of ['fail', 'none']) {
    const s = setup({ font });
    const pen = mountPen(s.h1, s.opts);
    await settle();
    if (s.observers[0]) s.observers[0].send(true);
    assert.equal(s.w.classList.contains('ok'), false, font);
    assert.equal(s.frames.size, 0, `${font}: no frames`);
    pen.stop();
  }
  const s = setup({ font: 'never' });
  const pen = mountPen(s.h1, s.opts);
  await settle();
  s.observers[0].send(true);
  assert.equal(s.w.classList.contains('ok'), false, 'still loading');
  assert.equal(s.frames.size, 0);
  pen.stop();
  assert.match(s.fontCalls[0], /^400 \d+px "Reenie Beanie"$/);
});

test('mountPen: a font that comes after stop() does nothing', async () => {
  const s = setup({ font: 'late' });
  const pen = mountPen(s.h1, s.opts);
  await settle();
  assert.equal(s.w.classList.contains('ok'), false);
  pen.stop();
  s.fonts.resolve();
  await settle();
  assert.equal(s.w.classList.contains('ok'), false);
  assert.equal(s.frames.size, 0);
});

test('mountPen: the font in, the heading seen: written from nothing, the pen reports its speed', async () => {
  const s = setup();
  const pen = mountPen(s.h1, s.opts);
  assert.equal(s.ms.children.length, 11, 'one mask path per stroke');
  assert.equal(s.ms.children[6].getAttribute('stroke-width'), '40');
  await settle();
  assert.equal(s.w.classList.contains('ok'), true);
  assert.equal(s.frames.size, 0, 'not before the observer says it is on screen');
  s.observers[0].send(true);
  assert.equal(s.frames.size, 1);
  assert.ok(s.svg.classList.contains('writing'));
  assert.ok(blank(s), 'empty at the start');
  for (let i = 0; i < 60; i++) s.run();   // 1 s in: writing
  assert.ok(!blank(s), 'some strokes are drawn');
  assert.ok(s.pens.some((p) => p.k === 'lead' && p.v > 0), 'the pen leads');
  // the speed is the tip's, in px: units × 104 / 400
  const t = s.at() / 1000, r = titleAt(t, TL);
  const last = s.pens[s.pens.length - 1];
  assert.ok(near(last.v, r.v * 104 / 400, 1e-9));
  assert.ok(near(last.dt, 1 / 60, 1e-9));
  // the hold: still, whole, the shade on
  s.set((HOLD_AT + 1) * 1000); s.run(0);
  assert.equal(s.svg.classList.contains('writing'), false);
  assert.ok(s.sw.getAttribute('d').length > 50, 'the shade swept in full');
  assert.deepEqual(s.pens[s.pens.length - 1].v, 0, 'no rustle while it holds');
  // the rewind rubs
  s.set((HOLD_AT + HOLD + REWIND_H + W / 2.2 * 0.3) * 1000);
  for (let i = 0; i < 20; i++) s.run();
  assert.ok(s.pens.some((p) => p.k === 'rub' && p.v > 0), 'the pen rubs going back');
  pen.stop();
});

test('mountPen: a path is written only when it changes: nothing in the hold, and a finished stroke is left alone', async () => {
  const s = setup();
  const pen = mountPen(s.h1, s.opts);
  await settle();
  const writes = new Map();
  for (const e of [...s.ms.children, s.sw]) {
    const set = e.setAttribute;
    e.setAttribute = (k, v) => { if (k === 'd') writes.set(e, (writes.get(e) || 0) + 1); set(k, v); };
  }
  s.observers[0].send(true);
  // writing: by the time the third stroke is under way the first is finished and no longer written
  const first = s.ms.children[0];
  s.set((GAP_ENTER + TL.strokes[0].t0 + TL.strokes[0].dur) * 1000 + 20); s.run(0);
  const done = writes.get(first);
  for (let i = 0; i < 10; i++) s.run();
  assert.equal(writes.get(first), done, 'a finished stroke is not rewritten');
  // the hold: the word whole and the shade in full, frame after frame, with no path written
  s.set((HOLD_AT + 0.5) * 1000); s.run(0);
  writes.clear();
  for (let i = 0; i < 120; i++) s.run();
  assert.ok(s.frames.size === 1, 'it is still running');
  assert.equal([...writes.values()].reduce((a, b) => a + b, 0), 0, 'no path data written during the hold');
  pen.stop();
});

test('mountPen: the font size is read again on a resize, so a turned phone keeps the pen\'s speed in px', async () => {
  const s = setup();
  let size = '104px';
  listeners(s.win);
  s.win.getComputedStyle = () => ({ fontSize: size });
  const pen = mountPen(s.h1, s.opts);
  await settle();
  s.observers[0].send(true);
  for (let i = 0; i < 60; i++) s.run();
  size = '52px';
  s.win.fire('resize');
  let r;
  for (let i = 0; i < 120; i++) { s.run(); r = titleAt(s.at() / 1000, TL); if (r.v > 0) break; }
  const last = s.pens[s.pens.length - 1];
  assert.ok(r.v > 0);
  assert.ok(near(last.v, r.v * 52 / 400, 1e-9), `${last.v} vs ${r.v * 52 / 400}`);
  pen.stop();
  assert.equal(s.win.count(), 0, 'no listeners on the window');
});

test('mountPen: under html.boot nothing happens until bootend, then it writes from nothing', async () => {
  const s = setup({ boot: true });
  const pen = mountPen(s.h1, s.opts);
  await settle();
  s.observers[0].send(true);
  for (let i = 0; i < 10; i++) s.run();
  assert.equal(s.frames.size, 0);
  assert.equal(s.pens.filter((p) => p.v > 0).length, 0);
  s.html.classList.remove('boot');
  s.doc.fire('bootend');
  assert.equal(s.frames.size, 1);
  assert.equal(titleAt(0, TL).phase, 'gap');
  assert.ok(blank(s), 'from nothing');
  assert.ok(s.svg.classList.contains('writing'));
  pen.stop();
});

test('mountPen: a hidden tab or the heading off screen stops the frames with the word whole; back, it holds', async () => {
  for (const how of ['hidden', 'offscreen']) {
    const s = setup();
    const pen = mountPen(s.h1, s.opts);
    await settle();
    s.observers[0].send(true);
    for (let i = 0; i < 45; i++) s.run();   // mid-word
    assert.ok(s.svg.classList.contains('writing'));
    if (how === 'hidden') { s.doc.hidden = true; s.doc.fire('visibilitychange'); } else s.observers[0].send(false);
    assert.equal(s.frames.size, 0, `${how}: no frames`);
    assert.equal(s.svg.classList.contains('writing'), false, `${how}: the word whole`);
    assert.equal(s.pens[s.pens.length - 1].v, 0, `${how}: the pen is silent`);
    s.run(5000);
    if (how === 'hidden') { s.doc.hidden = false; s.doc.fire('visibilitychange'); } else s.observers[0].send(true);
    assert.equal(s.frames.size, 1);
    assert.equal(s.svg.classList.contains('writing'), false, 'no empty frame: it goes on from the hold');
    s.run(1000);
    assert.equal(s.svg.classList.contains('writing'), false, 'still holding a second later');
    s.run((HOLD - 1 + REWIND_H + 0.2) * 1000);
    assert.ok(s.svg.classList.contains('writing'), 'then runs back');
    pen.stop();
  }
});

test('mountPen: with reduced motion the word stands whole with its shade, no frames', async () => {
  const s = setup({ reduced: true });
  const pen = mountPen(s.h1, s.opts);
  await settle();
  s.observers[0]?.send(true);
  assert.equal(s.w.classList.contains('ok'), true);
  assert.equal(s.frames.size, 0);
  assert.equal(s.svg.classList.contains('writing'), false);
  assert.ok(s.sw.getAttribute('d').length > 50, 'the shade is there');
  pen.stop();
});

test('mountPen: without IntersectionObserver the heading counts as seen', async () => {
  const s = setup({ io: false });
  const pen = mountPen(s.h1, s.opts);
  await settle();
  assert.equal(s.frames.size, 1);
  pen.stop();
});

test('mountPen: stop() takes the frames, the listeners, the observer and its own marks away', async () => {
  const s = setup();
  const pen = mountPen(s.h1, s.opts);
  await settle();
  s.observers[0].send(true);
  for (let i = 0; i < 30; i++) s.run();
  pen.stop();
  assert.equal(s.frames.size, 0);
  assert.equal(s.doc.count(), 0, 'no listeners on the document');
  assert.ok(s.observers[0].gone);
  assert.equal(s.ms.children.length, 0, 'the mask paths are gone');
  assert.equal(s.w.classList.contains('ok'), false);
  assert.equal(s.svg.classList.contains('writing'), false);
  assert.equal(s.sw.getAttribute('d'), null);
  const n = s.pens.length;
  s.observers[0].send(true); s.doc.fire('bootend'); s.run();
  assert.equal(s.frames.size, 0);
  assert.equal(s.pens.length, n, 'not a word from the pen after stop');
  pen.stop();
  const again = mountPen(s.h1, s.opts);
  assert.equal(s.ms.children.length, 11, 'a remount builds them once');
  again.stop();
  assert.doesNotThrow(() => mountPen(el(), s.opts).stop(), 'a heading without the svg');
});

test('mountPen: font ok but the heading not yet seen, the svg waits empty, not whole', async () => {
  const s = setup();
  const pen = mountPen(s.h1, s.opts);
  assert.ok(blank(s), 'empty before the font');
  assert.equal(s.sw.getAttribute('d') || '', '', 'no shade yet');
  await settle();
  assert.equal(s.w.classList.contains('ok'), true);
  assert.equal(s.frames.size, 0, 'no frames before the observer reports');
  assert.ok(s.svg.classList.contains('writing'), 'the start frame, not the whole word');
  assert.ok(blank(s), 'still empty');
  assert.equal(s.sw.getAttribute('d') || '', '', 'no shade yet');
  s.observers[0].send(true);
  assert.ok(blank(s), 'the pen starts from the same empty frame');
  pen.stop();
});

test('mountPen: after it has run, a pause shows the whole word', async () => {
  const s = setup();
  const pen = mountPen(s.h1, s.opts);
  await settle();
  s.observers[0].send(true);
  for (let i = 0; i < 30; i++) s.run();
  s.observers[0].send(false);
  assert.equal(s.svg.classList.contains('writing'), false, 'whole');
  assert.ok(s.sw.getAttribute('d').length > 50, 'with its shade');
  pen.stop();
});

test('mountPen: reduced motion never waits empty: the word is whole from the start', async () => {
  const s = setup({ reduced: true });
  const pen = mountPen(s.h1, s.opts);
  assert.equal(s.svg.classList.contains('writing'), false, 'whole before the font');
  await settle();
  assert.equal(s.svg.classList.contains('writing'), false, 'whole after it');
  assert.ok(s.sw.getAttribute('d').length > 50);
  pen.stop();
});
