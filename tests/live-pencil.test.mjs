import { test } from 'node:test';
import assert from 'node:assert/strict';
import { figure, pickKind, pencilModel, advancePencil, pencilScene, SHEET_MAX_PX, GUTTER_MIN } from '../static/js/live/pencil.js';
import { mount, unmount } from '../static/js/pages/etudes.js';

const near = (a, b, e = 1e-9) => assert.ok(Math.abs(a - b) < e, `${a} vs ${b}`);
const seeded = (seed = 7) => { let s = seed; return (a, b) => { s = (s * 16807) % 2147483647; return a + (s / 2147483647) * (b - a); }; };
const KINDS = ['curve', 'circle', 'scribble', 'hatch', 'stack'];

// a 2D context that records every call, with the globalAlpha / composite / fill in force at the time
const fakeCtx = () => {
  const calls = [], pats = [], grads = [];
  return new Proxy({ calls, pats, grads }, {
    get(t, k) {
      if (k in t) return t[k];
      if (k === 'createPattern') return (...a) => { pats.push(a); return { pattern: a[0] }; };
      if (k === 'createRadialGradient' || k === 'createLinearGradient') return (...a) => { const gr = { a, stops: [] }; gr.addColorStop = (o, c) => gr.stops.push([o, c]); grads.push(gr); return gr; };
      return (...a) => { calls.push({ op: k, a, fill: t.fillStyle, stroke: t.strokeStyle, comp: t.globalCompositeOperation }); };
    },
    set(t, k, v) { t[k] = v; return true; },
  });
};
const fakeCanvas = (w, h) => { const g = fakeCtx(); return { width: w, height: h, g, getContext: () => g }; };
// the drawImage a band of the sheet should make: the source in store px (whole rows), the target in CSS px
const bandArgs = (sheet, cssW, cssH, top, bottom) => {
  const ky = sheet.height / cssH, y0 = Math.floor(top * ky), y1 = Math.min(sheet.height, Math.ceil(bottom * ky));
  return [sheet, 0, y0, sheet.width, y1 - y0, 0, y0 / ky, cssW, (y1 - y0) / ky];
};
const sameArgs = (got, want) => { assert.equal(got.length, want.length); got.forEach((v, i) => (i === 0 ? assert.equal(v, want[0]) : near(v, want[i], 1e-6))); };
const factory = () => { const made = []; const f = (w, h) => { const c = fakeCanvas(w, h); made.push(c); return c; }; f.made = made; return f; };

test('pickKind: the thresholds 0.22 / 0.38 / 0.56 / 0.82', () => {
  assert.equal(pickKind(0.1), 'curve');
  assert.equal(pickKind(0.3), 'circle');
  assert.equal(pickKind(0.5), 'scribble');
  assert.equal(pickKind(0.7), 'hatch');
  assert.equal(pickKind(0.9), 'stack');
});

test('figure: every kind gives segments in time order and ends within its bounds', () => {
  const bounds = { curve: [2.5, 4], circle: [2, 3], scribble: [1.6, 2.6] };
  for (let seed = 1; seed < 40; seed++) for (const kind of KINDS) {
    const f = figure(kind, 500, 400, seeded(seed));
    assert.ok(f.segs.length > 0, kind);
    for (let i = 1; i < f.segs.length; i++) assert.ok(f.segs[i].at >= f.segs[i - 1].at, `${kind} at order`);
    assert.ok(f.segs.at(-1).at < f.end, `${kind} the last segment comes before the end`);
    for (const s of f.segs) for (const v of [s.x1, s.y1, s.x2, s.y2, s.at, s.k]) assert.ok(Number.isFinite(v));
    if (bounds[kind]) assert.ok(f.end >= bounds[kind][0] && f.end <= bounds[kind][1], `${kind} end ${f.end}`);
  }
  assert.equal(figure('curve', 500, 400, seeded()).segs.length, 60);
  assert.equal(figure('circle', 500, 400, seeded()).segs.length, 64);
  assert.equal(figure('scribble', 500, 400, seeded()).segs.length, 89);
});

test('figure: a circle has radius 22..70 around its place', () => {
  for (let seed = 1; seed < 20; seed++) {
    const f = figure('circle', 500, 400, seeded(seed));
    for (const s of f.segs) { const r = Math.hypot(s.x1 - 500, s.y1 - 400); assert.ok(r >= 22 - 1.5 && r <= 70 + 1.5, `r ${r}`); }
  }
});

test('figure: hatching lines are 0.05 s apart at 0.8 strength, inside a box of at most 150 x 110', () => {
  for (let seed = 1; seed < 30; seed++) {
    const f = figure('hatch', 500, 400, seeded(seed));
    f.segs.forEach((s, i) => {
      near(s.at, i * 0.05);
      assert.equal(s.k, 0.8);
      for (const [x, y] of [[s.x1, s.y1], [s.x2, s.y2]]) assert.ok(Math.abs(x - 500) <= 75 + 1e-9 && Math.abs(y - 400) <= 55 + 1e-9);
    });
    near(f.end, f.segs.length * 0.05);
  }
});

test('figure: a stack is 3 to 5 discs 12 px high and 16 px apart, each traced around in 0.45 s, not stamped', () => {
  const counts = new Set();
  for (let seed = 1; seed < 40; seed++) {
    const f = figure('stack', 500, 400, seeded(seed * 104729));
    const discs = [];
    for (const s of f.segs) (discs[Math.floor(s.at / 0.45 + 1e-9)] ||= []).push(s);
    const n = discs.length;
    counts.add(n);
    assert.ok(n >= 3 && n <= 5);
    near(f.end, n * 0.45);
    let w0 = 0;
    discs.forEach((d, q) => {
      assert.ok(d.length >= 8, `disc ${q}: ${d.length} pieces`);
      // the pen goes round: the pieces follow on, one after another, evenly over the disc's time, and close the ring
      near(d[0].at, q * 0.45);
      for (let i = 1; i < d.length; i++) {
        assert.ok(d[i].at > d[i - 1].at, 'no two pieces of a disc at once');
        near(d[i].at - d[i - 1].at, 0.45 / d.length, 1e-9);
        near(d[i].x1, d[i - 1].x2); near(d[i].y1, d[i - 1].y2);
      }
      near(d.at(-1).x2, d[0].x1); near(d.at(-1).y2, d[0].y1);
      for (const s of d) { assert.equal(s.k, 1); assert.ok(Math.hypot(s.x2 - s.x1, s.y2 - s.y1) <= 11, 'short pieces'); }
      const ys = d.flatMap((s) => [s.y1, s.y2]), xs = d.flatMap((s) => [s.x1, s.x2]);
      near(Math.min(...ys), 400 - q * 16, 1); near(Math.max(...ys) - Math.min(...ys), 12, 2);
      const w = Math.max(...xs) - Math.min(...xs);
      if (q === 0) { w0 = w; assert.ok(w0 >= 89 && w0 <= 151, `w0 ${w0}`); } else near(w, w0 * (1 - q / (n + 1)), 2);
    });
  }
  assert.deepEqual([...counts].sort(), [3, 4, 5]);
});

test('advancePencil: a stack is drawn at an even pace, step by step, and is heard as a rustle', () => {
  const base = seeded(31), rnd = (a, b) => (a === 0 && b === 1 ? 0.9 : base(a, b));
  const m = pencilModel(1200, 3000, rnd);
  m.limit = 1; m.spawn = 0; m.nextErase = 1e9;
  const byDisc = [];
  let ticks = 0, t = 0;
  do {
    const r = advancePencil(m, 1 / 60, rnd);
    (byDisc[Math.floor(t / 0.45)] ||= []).push(r.lead);
    t += 1 / 60; ticks += r.ticks;
  } while (m.strokes.length);
  assert.equal(ticks, 0);
  assert.ok(byDisc.length >= 3);
  // within a disc the pen keeps its pace (an upper, narrower disc is slower as a whole)
  for (const d of byDisc) {
    const inner = d.slice(1, -1), mean = inner.reduce((x, y) => x + y, 0) / inner.length;
    assert.ok(mean > 0);
    for (const v of inner) assert.ok(v > mean * 0.4 && v < mean * 1.8, `lead ${v} vs mean ${mean}`);
  }
});

test('pencilModel: an empty sheet, the first figure due at 0.3 s, 14..18 figures to a sheet, the eraser at 6..9 s', () => {
  const m = pencilModel(1200, 3000, seeded());
  assert.equal(m.spawn, 0.3);
  assert.deepEqual(m.strokes, []);
  assert.deepEqual(m.marks, []);
  assert.equal(m.count, 0);
  assert.ok(Number.isInteger(m.limit) && m.limit >= 14 && m.limit <= 18);
  assert.ok(m.nextErase >= 6 && m.nextErase <= 9);
  assert.equal(m.wipe, null);
  assert.equal(m.eraser, null);
});

test('advancePencil: the first figure comes at 0.3 s, and the pen moves only while a figure is drawn', () => {
  const rnd = seeded(2);   // a first figure that rustles (hatching ticks instead)
  const m = pencilModel(1200, 3000, rnd);
  let r = advancePencil(m, 0.29, rnd);
  assert.equal(m.strokes.length, 0);
  assert.equal(r.lead, 0);
  assert.deepEqual(r.segs, []);
  r = advancePencil(m, 0.02, rnd);
  assert.equal(m.strokes.length, 1);
  assert.equal(m.count, 1);
  assert.ok(r.lead > 0);
  const [x, y] = m.marks[0];
  assert.ok(x >= 80 && x <= 1120 && y >= 90 && y <= 1100 - 80);
  // the first figure runs to its end with the pen moving every frame, then the pen rests until the next one
  m.limit = 1;   // no second figure comes along
  const end = m.strokes[0].end;
  let t = 0.02;
  while (m.strokes.length) {
    r = advancePencil(m, 1 / 30, rnd);
    t += 1 / 30;
    assert.ok(r.lead > 0, `lead at ${t}`);
  }
  assert.ok(t >= end - 1e-9);
  for (let i = 0; i < 30; i++) assert.equal(advancePencil(m, 1 / 30, rnd).lead, 0);
  // and with a gap between two figures the pen rests in it
  const g = pencilModel(1200, 3000, rnd);
  g.strokes = []; g.spawn = 0;
  advancePencil(g, 0.01, rnd);
  const first = g.strokes[0];
  g.spawn = first.end + 1;
  while (g.strokes.length) advancePencil(g, 1 / 30, rnd);
  assert.equal(advancePencil(g, 1 / 30, rnd).lead, 0);
  assert.equal(g.strokes.length, 0);
});

test('advancePencil: the segments come out on time, each once', () => {
  const rnd = seeded(3);
  const m = pencilModel(1200, 3000, rnd);
  m.limit = 1;
  advancePencil(m, 0.29, rnd);
  let r = advancePencil(m, 0.02, rnd);   // the figure starts and is 0.02 s old
  assert.equal(m.strokes.length, 1);
  const s = m.strokes[0];
  const seen = new Map();
  let age = 0.02;
  const take = (segs, from, to) => {
    for (const g of segs) {
      assert.ok(s.segs.includes(g), 'a segment of the figure');
      assert.ok(!seen.has(g), 'once');
      assert.ok(g.at <= to + 1e-9 && g.at > from - 1e-9, `at ${g.at} in (${from}, ${to}]`);
      seen.set(g, true);
    }
  };
  take(r.segs, -1, age);
  while (m.strokes.length) { r = advancePencil(m, 1 / 30, rnd); take(r.segs, age, age + 1 / 30); age += 1 / 30; }
  assert.equal(seen.size, s.segs.length);
});

test('advancePencil: never more than three figures at once, never more than 12 places remembered', () => {
  const rnd = seeded(11);
  const m = pencilModel(1200, 3000, rnd);
  m.limit = 1000;
  for (let i = 0; i < 30 * 120; i++) {
    advancePencil(m, 1 / 30, rnd);
    assert.ok(m.strokes.length <= 3);
    assert.ok(m.marks.length <= 12);
  }
  assert.equal(m.marks.length, 12);
});

test('advancePencil: after 14..18 figures and the last stroke, a sweep at W/2.2 wipes the sheet; then a fresh start in 1.2 s', () => {
  const rnd = seeded(5), W = 1100;
  const m = pencilModel(W, 3000, rnd);
  const limit = m.limit;
  let r, t = 0, steps = 0;
  while (!(r = advancePencil(m, 1 / 30, rnd)).wipe) { t += 1 / 30; assert.ok(++steps < 30 * 200); }
  assert.equal(m.count, limit);
  assert.equal(m.strokes.length, 0);
  near(r.wipe.x, -80 + (W / 2.2) / 30);
  near(r.rubSpeed, W / 2.2);
  assert.equal(r.rub, null);
  // during the sweep no new figure and no eraser
  while (r.wipe && r.wipe.x - 80 <= W) {
    r = advancePencil(m, 1 / 30, rnd);
    assert.equal(r.rub, null);
    assert.equal(r.segs.length, 0);
    near(r.rubSpeed, W / 2.2);
  }
  assert.ok(r.wipe.x - 80 > W, 'the step that takes it past W + 80 still reports it, so the sheet is cleared');
  assert.equal(m.wipe, null);
  assert.equal(m.count, 0);
  assert.deepEqual(m.marks, []);
  assert.ok(m.limit >= 14 && m.limit <= 18);
  r = advancePencil(m, 1.19, rnd);
  assert.equal(r.wipe, null);
  assert.equal(r.rubSpeed, 0);
  assert.equal(m.strokes.length, 0);
  advancePencil(m, 0.02, rnd);
  assert.equal(m.strokes.length, 1);
});

test('advancePencil: the first eraser comes after 6..9 s and rubs along its path', () => {
  const rnd = seeded(9);
  const m = pencilModel(1200, 3000, rnd);
  const first = m.nextErase;
  let t = 0, r;
  do { r = advancePencil(m, 1 / 30, rnd); t += 1 / 30; } while (!r.rub && t < 20);
  assert.ok(r.rub);
  assert.ok(t >= 6 && t >= first - 1e-9 && t <= first + 1 / 30 + 1e-9, `t ${t}`);
  const e = m.eraser;
  assert.ok(e.dur >= 1.8 && e.dur <= 2.8);
  assert.ok(e.ang >= -0.5 && e.ang <= 0.5);
  const u = e.t / e.dur;
  near(r.rub.x, e.x0 + Math.sin(u * 2 * Math.PI * 3) * 55 + (u - 0.5) * 40);
  near(r.rub.y, e.y0 + Math.cos(u * 2 * Math.PI * 2) * 18);
  assert.ok(r.rubSpeed > 0);
  assert.ok(m.nextErase >= 7 - 1e-9 && m.nextErase <= 11);
});

test('advancePencil: the eraser picks a place but not the last two, and only with four or more places', () => {
  const marks = [[100, 100], [200, 200], [300, 300], [400, 400], [500, 500]];
  for (let seed = 1; seed < 40; seed++) {
    const rnd = seeded(seed);
    const m = pencilModel(1200, 3000, rnd);
    m.spawn = 100; m.marks = marks.map((p) => p.slice()); m.nextErase = 0.01;
    const r = advancePencil(m, 1 / 30, rnd);
    assert.ok(r.rub);
    assert.ok([100, 200, 300].includes(m.eraser.x0), `x0 ${m.eraser.x0}`);
  }
  const rnd = seeded();
  const few = pencilModel(1200, 3000, rnd);
  few.spawn = 100; few.marks = marks.slice(0, 3); few.nextErase = 0;
  for (let i = 0; i < 60; i++) assert.equal(advancePencil(few, 1 / 30, rnd).rub, null);
  // a sweep keeps the eraser away
  const busy = pencilModel(1200, 3000, rnd);
  busy.count = busy.limit; busy.marks = marks.slice(); busy.nextErase = 0;
  for (let i = 0; i < 30; i++) assert.equal(advancePencil(busy, 1 / 30, rnd).rub, null);
});

test('advancePencil: the eraser ends after its time and the pen of the eraser rests', () => {
  const rnd = seeded(2);
  const m = pencilModel(1200, 3000, rnd);
  m.spawn = 100; m.marks = [[100, 100], [200, 200], [300, 300], [400, 400]]; m.nextErase = 0.01;
  advancePencil(m, 1 / 30, rnd);
  const dur = m.eraser.dur;
  let t = 1 / 30, r;
  while (m.eraser) { r = advancePencil(m, 1 / 30, rnd); t += 1 / 30; }
  assert.ok(r.rub, 'the last step still rubs');
  assert.ok(t >= dur - 1e-9);
  r = advancePencil(m, 1 / 30, rnd);
  assert.equal(r.rub, null);
  assert.equal(r.rubSpeed, 0);
});

test('advancePencil: the sheet fades once a second', () => {
  const rnd = seeded();
  const m = pencilModel(1200, 3000, rnd);
  let fades = 0;
  for (let i = 0; i < 300; i++) if (advancePencil(m, 1 / 30, rnd).fade) fades++;
  assert.ok(fades >= 9 && fades <= 10, `${fades} fades in 10 s`);
  assert.equal(advancePencil(pencilModel(1200, 3000, rnd), 0.5, rnd).fade, false);
});

test('pencilScene: before any step it draws only the dotted paper, as a pattern, with no sheet and no stroke', () => {
  const canvas = factory();
  const scene = pencilScene({ canvas, dpr: 2 });
  assert.ok(!scene.still);
  scene.init(1200, 3000, seeded());
  assert.equal(canvas.made.length, 1, 'init makes the dot tile only');
  const tile = canvas.made[0];
  assert.deepEqual([tile.width, tile.height], [24, 24]);
  const dot = tile.g.calls.filter((c) => c.op === 'fillRect');
  assert.equal(dot.length, 1);
  assert.deepEqual(dot[0].a.slice(2), [1.2, 1.2]);
  assert.equal(dot[0].fill, 'rgba(238,240,245,.07)');
  const g = fakeCtx();
  scene.draw(g, 1200, 3000);
  assert.equal(g.pats.length, 1);
  assert.equal(g.pats[0][0], tile);
  assert.equal(g.calls.filter((c) => c.op === 'fillRect').length, 1);
  for (const op of ['drawImage', 'stroke', 'lineTo']) assert.equal(g.calls.filter((c) => c.op === op).length, 0, op);
  assert.equal(canvas.made.length, 1);
});

// the figures a model starts, with the segments each one puts out
const figuresOf = (m, rnd, steps, band, avoid, ceiling) => {
  const figs = [];
  for (let i = 0; i < steps; i++) {
    const before = new Set(m.strokes);
    advancePencil(m, 1 / 30, rnd, band, avoid, ceiling);
    for (const s of m.strokes) if (!before.has(s)) figs.push(s);
  }
  return figs;
};

test('advancePencil: with a ceiling every new figure lies below it and 16 px more, with a band from 0 as well', () => {
  for (const band of [undefined, { top: 0, bottom: 900 }, { top: 300, bottom: 1200 }]) {
    for (const avoid of [undefined, { left: 410, right: 1510 }]) {
      const m = pencilModel(1920, 3000, seeded(41)), rnd = seeded(43);
      let n = 0;
      for (let i = 0; i < 30 * 200; i++) {
        const before = new Set(m.strokes);
        advancePencil(m, 1 / 30, rnd, band, avoid, 130);
        for (const s of m.strokes) if (!before.has(s)) { n++; assert.ok(s.top >= 146 - 1e-6, `top ${s.top}`); }
      }
      assert.ok(n > 20, 'many figures');
    }
  }
});

test('advancePencil: with no ceiling the figures are what they were', () => {
  const run = (ceiling) => {
    const m = pencilModel(1920, 3000, seeded(41)), rnd = seeded(43);
    return figuresOf(m, rnd, 30 * 100, { top: 0, bottom: 900 }, undefined, ceiling).map((s) => [s.top, s.bottom, s.segs.length, s.segs[0].x1, s.segs[0].y1]);
  };
  assert.deepEqual(run(null), run(undefined));
  // a ceiling far above the page changes nothing either
  assert.deepEqual(run(-1000), run(undefined));
});

test('advancePencil: with a column to avoid, every figure lies whole in a side gutter, 24 px clear of it', () => {
  const W = 1920, avoid = { left: 410, right: 1510 };
  let n = 0;
  const sides = new Set();
  for (let seed = 1; seed < 30; seed++) {
    const rnd = seeded(seed * 7919), m = pencilModel(W, 3000, rnd);
    m.limit = 1000;
    for (const f of figuresOf(m, rnd, 30 * 30, undefined, avoid)) {
      const xs = f.segs.flatMap((g) => [g.x1, g.x2]), lo = Math.min(...xs), hi = Math.max(...xs);
      const left = lo >= 80 - 1e-6 && hi <= 410 - 24 + 1e-6, right = lo >= 1510 + 24 - 1e-6 && hi <= W - 80 + 1e-6;
      assert.ok(left || right, `figure from ${lo} to ${hi}`);
      sides.add(left ? 'left' : 'right');
      n++;
    }
    for (const [x] of m.marks) assert.ok(x < 410 - 24 || x > 1510 + 24, `mark ${x}`);
  }
  assert.ok(n > 300, `${n} figures`);
  assert.equal(sides.size, 2);
  // with the visible band as well
  const rnd = seeded(5), m = pencilModel(W, 8000, rnd);
  m.limit = 1000;
  for (const [, y] of (figuresOf(m, rnd, 30 * 30, { top: 5000, bottom: 5800 }, avoid), m.marks)) assert.ok(y >= 5000 && y <= 5800);
});

test('advancePencil: gutters narrower than the smallest figure: figures come across the page as before, in the band', () => {
  assert.equal(GUTTER_MIN, 90);
  // a 1280 px window around a 1100 px column: no gutter at all; a 1300 px one with gutters of 80 px each
  for (const [W, avoid] of [[1280, { left: 90, right: 1190 }], [1300, { left: 184, right: 1116 }], [400, { left: 0, right: 400 }]]) {
    const rnd = seeded(3), m = pencilModel(W, 8000, rnd);
    m.limit = 1000;
    let under = 0;
    figuresOf(m, rnd, 30 * 40, { top: 5000, bottom: 5800 }, avoid);
    assert.ok(m.marks.length >= 10, `W ${W}: ${m.marks.length} figures`);
    for (const [x, y] of m.marks) {
      assert.ok(x >= 80 && x <= W - 80, `x ${x}`);
      assert.ok(y >= 5000 && y <= 5800, `y ${y}`);
      if (x > avoid.left && x < avoid.right) under++;
    }
    if (W > 400) assert.ok(under >= m.marks.length / 2, `W ${W}: most under the column, ${under} of ${m.marks.length}`);
    const xs = m.marks.map(([x]) => x);
    assert.ok(Math.max(...xs) - Math.min(...xs) > (W - 160) / 3, `spread ${Math.min(...xs)}..${Math.max(...xs)}`);
  }
  // one gutter just wide enough: figures come, all in it
  const rnd = seeded(3), m = pencilModel(1400, 3000, rnd);
  m.limit = 1000;
  const figs = figuresOf(m, rnd, 30 * 20, undefined, { left: 194, right: 1296 });
  assert.ok(figs.length > 5);
  for (const f of figs) for (const g of f.segs) assert.ok(g.x1 >= 80 - 1e-6 && g.x1 <= 170 + 1e-6 && g.x2 <= 170 + 1e-6, `x ${g.x1}`);
});

test('advancePencil: the gutter is picked at random, weighted by its width', () => {
  // the left gutter is 80..380 (300 px), the right one 1420..1520 (100 px): three in four figures go left
  const W = 1600, avoid = { left: 404, right: 1396 };
  let left = 0, all = 0;
  for (let seed = 1; seed < 40; seed++) {
    const rnd = seeded(seed * 104729), m = pencilModel(W, 3000, rnd);
    m.limit = 1000;
    for (const f of figuresOf(m, rnd, 30 * 20, undefined, avoid)) { all++; if (f.segs[0].x1 < 800) left++; }
  }
  assert.ok(all > 300, `${all}`);
  assert.ok(Math.abs(left / all - 0.75) < 0.07, `${left} of ${all} on the left`);
});

test('pencilScene: the sheet is made on the first step, spans the page in 512 px steps within 8 Mpx, and the strokes go on it', () => {
  const canvas = factory();
  const scene = pencilScene({ canvas, dpr: 2 });
  scene.init(1600, 3000, seeded());
  scene.step(0.31, 0.31);
  assert.equal(canvas.made.length, 2);
  const sheet = canvas.made[1];
  assert.ok(sheet.width * sheet.height <= SHEET_MAX_PX + 8000, `${sheet.width} x ${sheet.height}`);
  near(sheet.width / sheet.height, 1600 / 3072, 0.01);
  for (let i = 0; i < 60; i++) scene.step(1 / 30, 0.31 + i / 30);
  assert.ok(sheet.g.calls.filter((c) => c.op === 'stroke').length > 0, 'strokes on the sheet');
  const g = fakeCtx();
  scene.draw(g, 1600, 3000, { top: 500, bottom: 1500 });
  assert.equal(g.calls.filter((c) => c.op === 'stroke').length, 0, 'no stroke on the screen');
  const img = g.calls.filter((c) => c.op === 'drawImage');
  assert.equal(img.length, 1);
  sameArgs(img[0].a, bandArgs(sheet, 1600, 3072, 500, 1500));
  assert.ok(img[0].a[4] < sheet.height / 2, 'a band of the sheet, not all of it');
  // a short page gets a short sheet at the full ratio
  const c2 = factory(), s2 = pencilScene({ canvas: c2, dpr: 2 });
  s2.init(800, 600, seeded());
  s2.step(0.1, 0.1);
  assert.deepEqual([c2.made[1].width, c2.made[1].height], [1600, 2048]);
});

test('pencilScene: a very tall page gets a sheet down to its bottom, no more than 8 Mpx and 8192 px high', () => {
  assert.equal(SHEET_MAX_PX, 8e6);
  const canvas = factory();
  const scene = pencilScene({ canvas, dpr: 2 });
  scene.init(1200, 20000, seeded());
  scene.step(0.31, 0.31);
  const sheet = canvas.made[1];
  assert.ok(sheet.height <= 8192, `${sheet.height}`);
  assert.ok(sheet.width * sheet.height <= 8e6, `${sheet.width} x ${sheet.height}`);
  near(sheet.width / sheet.height, 1200 / 20480, 0.002);
  const g = fakeCtx();
  scene.draw(g, 1200, 20000);
  sameArgs(g.calls.find((c) => c.op === 'drawImage').a, bandArgs(sheet, 1200, 20480, 0, 20000));
  // the wipe, the fade and the eraser's rub reach the bottom of the sheet
  for (let i = 0; i < 40; i++) scene.step(1 / 30, 0.31 + i / 30);
  const fade = sheet.g.calls.find((c) => c.op === 'fillRect' && c.comp === 'destination-out' && c.fill === 'rgba(0,0,0,.012)');
  assert.deepEqual(fade.a, [0, 0, 1200, 20480]);
});

test('pencilScene: the page grows or shrinks without an init: the sheet follows in 512 px steps and keeps its drawing', () => {
  const canvas = factory();
  let band = { top: 0, bottom: 800 };
  const scene = pencilScene({ canvas, dpr: 1, view: () => band });
  scene.init(1000, 2000, seeded());
  scene.step(0.31, 0.31);
  const first = canvas.made[1];
  assert.equal(first.height, 2048);
  // a fold inside the same bucket: the same sheet
  scene.draw(fakeCtx(), 1000, 2040);
  scene.step(1 / 30, 0.34);
  assert.equal(canvas.made.length, 2);
  // past the bucket: a taller sheet with the old drawing laid on it, the old store let go
  scene.draw(fakeCtx(), 1000, 2600);
  scene.step(1 / 30, 0.37);
  assert.equal(canvas.made.length, 3);
  const next = canvas.made[2];
  assert.equal(next.height, 3072);
  const copy = next.g.calls.find((c) => c.op === 'drawImage');
  assert.equal(copy.a[0], first);
  assert.deepEqual(copy.a.slice(1), [0, 0], 'the store scale is the same: a copy pixel for pixel, no resampling');
  const lastTransform = next.g.calls.filter((c) => c.op === 'setTransform' && next.g.calls.indexOf(c) < next.g.calls.indexOf(copy)).at(-1);
  assert.deepEqual(lastTransform.a, [1, 0, 0, 1, 0, 0], 'under the identity transform');
  assert.deepEqual([first.width, first.height], [0, 0]);
  const g = fakeCtx();
  scene.draw(g, 1000, 2600);
  sameArgs(g.calls.find((c) => c.op === 'drawImage').a, [next, 0, 0, 1000, 2600, 0, 0, 1000, 2600]);
  // and the model knows the new height: scrolled below the old bottom, figures come there
  band = { top: 2200, bottom: 2500 };
  const before = next.g.calls.length;
  for (let i = 0; i < 30 * 10; i++) scene.step(1 / 30, 1 + i / 30);
  const ys = next.g.calls.slice(before).filter((c) => c.op === 'moveTo').map((c) => c.a[1]);
  assert.ok(ys.some((y) => y > 2100), `lowest ${Math.max(...ys)}`);
});

test('advancePencil: figures come inside the visible band of the page, 80 px from the sides', () => {
  const rnd = seeded(17);
  const m = pencilModel(1200, 8000, rnd);
  m.limit = 1000;
  const band = { top: 5000, bottom: 5800 };
  for (let i = 0; i < 30 * 60; i++) advancePencil(m, 1 / 30, rnd, band);
  assert.equal(m.marks.length, 12);
  for (const [x, y] of m.marks) {
    assert.ok(x >= 80 && x <= 1120, `x ${x}`);
    assert.ok(y >= 5000 && y <= 5800, `y ${y}`);
  }
  // at the very bottom the band is cut at H - 80
  const b = pencilModel(1200, 8000, rnd);
  b.limit = 1000;
  for (let i = 0; i < 30 * 60; i++) advancePencil(b, 1 / 30, rnd, { top: 7500, bottom: 8300 });
  for (const [, y] of b.marks) assert.ok(y >= 7500 && y <= 8000 - 80, `y ${y}`);
  // and at the top at 90
  const t = pencilModel(1200, 8000, rnd);
  t.limit = 1000;
  for (let i = 0; i < 30 * 60; i++) advancePencil(t, 1 / 30, rnd, { top: 0, bottom: 700 });
  for (const [, y] of t.marks) assert.ok(y >= 90 && y <= 700, `y ${y}`);
});

test('advancePencil: with no band the figures keep to the top of the page', () => {
  const rnd = seeded(19);
  const m = pencilModel(1200, 8000, rnd);
  m.limit = 1000;
  let low = 0;
  for (let i = 0; i < 30 * 60; i++) { advancePencil(m, 1 / 30, rnd); for (const [, y] of m.marks) low = Math.max(low, y); }
  for (const [, y] of m.marks) assert.ok(y >= 90 && y <= 1100 - 80, `y ${y}`);
  assert.ok(low <= 1020);
});

test('advancePencil: the eraser picks a place the reader sees when there is one, else any earlier place', () => {
  const marks = [[100, 100], [200, 5200], [300, 300], [400, 5400], [500, 500], [600, 600]];
  const band = { top: 5000, bottom: 5800 };
  const seen = new Set();
  for (let seed = 1; seed < 40; seed++) {
    const rnd = seeded(seed);
    const m = pencilModel(1200, 8000, rnd);
    m.spawn = 100; m.marks = marks.map((p) => p.slice()); m.nextErase = 0.01;
    advancePencil(m, 1 / 30, rnd, band);
    assert.ok([200, 400].includes(m.eraser.x0), `x0 ${m.eraser.x0}`);
    seen.add(m.eraser.x0);
  }
  assert.equal(seen.size, 2);
  // none in view (the last two do not count): any earlier one
  const rnd = seeded(3);
  const m = pencilModel(1200, 8000, rnd);
  m.spawn = 100; m.marks = [[100, 100], [200, 200], [300, 300], [400, 5400], [500, 5500]]; m.nextErase = 0.01;
  advancePencil(m, 1 / 30, rnd, band);
  assert.ok([100, 200, 300].includes(m.eraser.x0), `x0 ${m.eraser.x0}`);
});

// a model whose every pick in [0, 1) is `pick`: the first figure is pickKind(pick); one figure and no eraser
const single = (pick, H = 3000) => {
  const base = seeded(23), rnd = (a, b) => (a === 0 && b === 1 ? pick : base(a, b));
  const m = pencilModel(1200, H, rnd);
  m.limit = 1; m.spawn = 0; m.nextErase = 1e9;
  return { m, rnd };
};

test('advancePencil: a hatching line ticks once, on the step it starts, and hatching adds nothing to the lead', () => {
  const { m, rnd } = single(0.7);
  let r = advancePencil(m, 1 / 30, rnd);
  const s = m.strokes[0];
  let ticks = 0;
  for (;;) {
    assert.equal(r.ticks, r.segs.length, 'a tick for each line that starts now');
    assert.equal(r.lead, 0, 'no rustle under the hatching');
    ticks += r.ticks;
    if (!m.strokes.length) break;
    r = advancePencil(m, 1 / 30, rnd);
  }
  assert.equal(ticks, s.segs.length);
  // the other figures keep the rustle and do not tick
  for (const pick of [0.1, 0.3, 0.5, 0.9]) {
    const o = single(pick);
    let lead = 0, t = 0;
    do { const q = advancePencil(o.m, 1 / 30, o.rnd); lead += q.lead; t += q.ticks; } while (o.m.strokes.length);
    assert.ok(lead > 0, `${pickKind(pick)} rustles`);
    assert.equal(t, 0, `${pickKind(pick)} does not tick`);
  }
});

test('advancePencil: a figure outside the band is silent, no lead and no tick, and sounds again in view', () => {
  const here = { top: 5000, bottom: 5800 }, away = { top: 0, bottom: 800 };
  for (const [pick, key] of [[0.1, 'lead'], [0.7, 'ticks']]) {
    const { m, rnd } = single(pick, 8000);
    advancePencil(m, 1 / 30, rnd, here);
    assert.equal(m.strokes.length, 1);
    let quiet = 0;
    for (let i = 0; i < 4; i++) quiet += advancePencil(m, 1 / 30, rnd, away)[key];
    assert.equal(quiet, 0, `${key} off screen`);
    let loud = 0;
    for (let i = 0; i < 20 && m.strokes.length; i++) loud += advancePencil(m, 1 / 30, rnd, here)[key];
    assert.ok(loud > 0, `${key} in view`);
  }
});

test('advancePencil: the eraser rubs silently outside the band; the sweep, the page tall, is heard anywhere', () => {
  const rnd = seeded(2);
  const m = pencilModel(1200, 8000, rnd);
  m.spawn = 100; m.marks = [[100, 100], [200, 200], [300, 300], [400, 400]]; m.nextErase = 0.01;
  const away = { top: 5000, bottom: 5800 };
  let r = advancePencil(m, 1 / 30, rnd, away);
  assert.ok(r.rub, 'it still rubs (and is drawn)');
  assert.equal(r.rubSpeed, 0);
  r = advancePencil(m, 1 / 30, rnd, away);
  assert.equal(r.rubSpeed, 0);
  r = advancePencil(m, 1 / 30, rnd, { top: 0, bottom: 800 });
  assert.ok(r.rubSpeed > 0, 'in view it is heard');
  const w = pencilModel(1200, 8000, rnd);
  w.count = w.limit;
  near(advancePencil(w, 1 / 30, rnd, away).rubSpeed, 1200 / 2.2);
});

test('pencilScene: onPen hears a tick for each hatching line', () => {
  const heard = [];
  const scene = pencilScene({ canvas: factory(), dpr: 1, onPen: (kind, v, dt) => heard.push([kind, v, dt]) });
  scene.init(1200, 3000, seeded(104729));
  for (let i = 0; i < 30 * 30; i++) scene.step(1 / 30, i / 30);
  const ticks = heard.filter((h) => h[0] === 'tick');
  assert.ok(ticks.length > 0, 'hatching ticks');
  for (const t of ticks) assert.deepEqual(t, ['tick', 1, 1 / 30]);
});

test('pencilScene: a new init (a new width) gives a new clean sheet on the next step', () => {
  const canvas = factory();
  const scene = pencilScene({ canvas, dpr: 1 });
  scene.init(1200, 3000, seeded());
  scene.step(0.31, 0.31);
  scene.init(900, 3000);
  const g = fakeCtx();
  scene.draw(g, 900, 3000);
  assert.equal(g.calls.filter((c) => c.op === 'drawImage').length, 0);
  scene.step(0.1, 0.41);
  assert.equal(canvas.made.length, 3);
  assert.equal(canvas.made[2].width, 900);
});

test('pencilScene: onPen hears the lead and the rub on every step', () => {
  const heard = [];
  const scene = pencilScene({ canvas: factory(), dpr: 1, onPen: (kind, speed, dt) => heard.push([kind, speed, dt]) });
  scene.init(1200, 3000, seeded(2));   // a first figure that rustles
  scene.step(0, 0);
  scene.step(0.31, 0.31);
  scene.step(0.1, 0.41);
  assert.equal(heard.length, 6);
  assert.deepEqual(heard.map((h) => h[0]), ['lead', 'rub', 'lead', 'rub', 'lead', 'rub']);
  assert.deepEqual(heard.slice(0, 2), [['lead', 0, 0], ['rub', 0, 0]]);
  assert.ok(heard[4][1] > 0);
  assert.equal(heard[4][2], 0.1);
  assert.doesNotThrow(() => { const s = pencilScene({ canvas: factory(), dpr: 1 }); s.init(800, 600, seeded()); s.step(0.5, 0.5); });
});

test('pencilScene: the eraser is drawn on the screen over the sheet, its rub on the sheet', () => {
  const canvas = factory();
  const scene = pencilScene({ canvas, dpr: 1 });
  scene.init(1200, 3000, seeded(4));
  let t = 0, g;
  for (; t < 12; t += 1 / 30) {
    scene.step(1 / 30, t);
    g = fakeCtx();
    scene.draw(g, 1200, 3000);
    if (g.calls.some((c) => c.op === 'roundRect')) break;
  }
  assert.ok(t < 12, 'the eraser shows up');
  const rr = g.calls.find((c) => c.op === 'roundRect');
  assert.deepEqual(rr.a, [-30, -12, 60, 24, 5]);
  assert.ok(g.calls.findIndex((c) => c.op === 'drawImage') < g.calls.indexOf(rr));
  assert.ok(g.calls.find((c) => c.op === 'stroke').stroke === 'rgba(238,240,245,.28)');
  const sheet = canvas.made[1];
  assert.ok(sheet.g.calls.some((c) => c.op === 'fillRect' && c.comp === 'destination-out' && c.a[2] === 52));
});

test('Études mounts the pencil and unmount takes it away', () => {
  const used = [];
  const live = { use: (s) => used.push(s), pointer: () => null, canvas: (w, h) => fakeCanvas(w, h), dpr: 1 };
  const root = { querySelectorAll: () => [] };
  mount(root, { live });
  assert.equal(used.length, 1);
  assert.equal(typeof used[0].step, 'function');
  assert.equal(typeof used[0].draw, 'function');
  unmount();
  assert.equal(used.length, 2);
  assert.equal(used[1], null);
  unmount();
  assert.equal(used.length, 2, 'a second unmount does nothing');
  assert.doesNotThrow(() => mount(root, {}), 'a page without the live host still mounts');
  unmount();
});

test('Études hands the pencil the part of the page in the window, read from the #bg canvas', () => {
  const used = [], made = [];
  const live = { use: (s) => used.push(s), pointer: () => null, canvas: (w, h) => { const c = fakeCanvas(w, h); made.push(c); return c; }, dpr: 1 };
  let top = -5000;
  const bg = { getBoundingClientRect: () => ({ top, left: 0, width: 1200, height: 8000 }) };
  const doc = { getElementById: (id) => (id === 'bg' ? bg : null), defaultView: { innerHeight: 800 } };
  const root = { ownerDocument: doc, querySelectorAll: () => [], querySelector: () => null };
  mount(root, { live });
  const scene = used[0];
  scene.init(1200, 8000, seeded(29));
  for (let i = 0; i < 30 * 20; i++) scene.step(1 / 30, i / 30);
  const ys = made[1].g.calls.filter((c) => c.op === 'moveTo').map((c) => c.a[1]);
  assert.ok(ys.length > 0);
  // figures reach at most ~300 px from their place
  for (const y of ys) assert.ok(y >= 5000 - 320 && y <= 5800 + 320, `y ${y}`);
  unmount();
});

test('Études keeps the pencil under the header: ceiling() is the .bar bottom in the canvas\'s px', () => {
  const used = [], made = [];
  const live = { use: (s) => used.push(s), pointer: () => null, canvas: (w, h) => { const c = fakeCanvas(w, h); made.push(c); return c; }, dpr: 1 };
  const bg = { getBoundingClientRect: () => ({ top: 0, left: 0, width: 390, height: 3000 }) };
  const bar = { isConnected: true, getBoundingClientRect: () => ({ bottom: 110 }) };
  const doc = { getElementById: (id) => (id === 'bg' ? bg : null), querySelector: (q) => (q === '.bar' ? bar : null), defaultView: { innerHeight: 800 } };
  const root = { ownerDocument: doc, querySelectorAll: () => [], querySelector: () => null };
  mount(root, { live });
  used[0].init(390, 3000, seeded(33));
  for (let i = 0; i < 30 * 30; i++) used[0].step(1 / 30, i / 30);
  const ys = made[1].g.calls.filter((c) => c.op === 'moveTo').map((c) => c.a[1]);
  assert.ok(ys.length > 0);
  for (const y of ys) assert.ok(y >= 126 - 3, `y ${y}`);
  unmount();
});

test('Études keeps the pencil out of the page\'s column: avoid() is the #page box in the canvas\'s px', () => {
  const used = [], made = [];
  const live = { use: (s) => used.push(s), pointer: () => null, canvas: (w, h) => { const c = fakeCanvas(w, h); made.push(c); return c; }, dpr: 1 };
  const bg = { getBoundingClientRect: () => ({ top: 0, left: 0, width: 1920, height: 3000 }) };
  const doc = { getElementById: (id) => (id === 'bg' ? bg : null), defaultView: { innerHeight: 1000 } };
  const root = { ownerDocument: doc, querySelectorAll: () => [], querySelector: () => null,
    getBoundingClientRect: () => ({ left: 410, right: 1510, top: 62, width: 1100, height: 2900 }) };
  mount(root, { live });
  used[0].init(1920, 3000, seeded(31));
  for (let i = 0; i < 30 * 30; i++) used[0].step(1 / 30, i / 30);
  const xs = made[1].g.calls.filter((c) => c.op === 'moveTo').map((c) => c.a[0]);
  assert.ok(xs.length > 0);
  for (const x of xs) assert.ok(x <= 386 + 2 || x >= 1534 - 2, `x ${x}`);
  unmount();
});

// the host hands scenes rnd(a, b), a number in [a, b) (host.js defaultRnd); a [0, 1) generator that ignores a and b
// gives a sheet limit of 0 or 1 and a sweep nearly every frame, which looks like "no figures"
test('end to end: 10 s at 30 fps with the host rnd(a, b) draw every started figure onto the sheet, second by second', () => {
  const canvas = factory();
  const scene = pencilScene({ canvas, dpr: 1 });
  scene.init(1000, 900, seeded(104729));   // seeded already scales to rnd(a, b); this seed draws 42+ strokes in every second
  const strokesBySecond = [];
  let leadSteps = 0;
  const lead = pencilScene({ canvas: factory(), dpr: 1, onPen: (k, v) => { if (k === 'lead' && v > 0) leadSteps++; } });
  lead.init(1000, 900, seeded(13));
  for (let i = 0; i < 300; i++) {
    scene.step(1 / 30, i / 30);
    lead.step(1 / 30, i / 30);
    if (i % 30 === 29) strokesBySecond.push(canvas.made[1].g.calls.filter((c) => c.op === 'stroke').length);
  }
  for (let s = 1; s < 10; s++) assert.ok(strokesBySecond[s] > strokesBySecond[s - 1], `new strokes in second ${s + 1}: ${strokesBySecond}`);
  assert.ok(leadSteps > 200, `the pen moves in ${leadSteps} of 300 steps`);
  // the model itself: each figure that started has put out its segments as its time went by
  const rnd = seeded(21), m = pencilModel(1000, 900, rnd);
  const started = [], out = new Set();
  for (let i = 0; i < 300; i++) {
    const before = new Set(m.strokes);
    const r = advancePencil(m, 1 / 30, rnd);
    for (const s of m.strokes) if (!before.has(s)) started.push(s);
    for (const g of r.segs) out.add(g);
  }
  assert.ok(started.length >= 5, `${started.length} figures in 10 s`);
  for (const s of started) if (!m.strokes.includes(s)) assert.ok(s.segs.every((g) => out.has(g)), 'a finished figure put out all its segments');
});

test('pencilScene: a new init lets go of the old sheet, and the dot pattern is made once per context', () => {
  const canvas = factory();
  const scene = pencilScene({ canvas, dpr: 1 });
  scene.init(1200, 3000, seeded());
  scene.step(0.31, 0.31);
  const old = canvas.made[1];
  scene.init(900, 3000);
  assert.deepEqual([old.width, old.height], [0, 0]);
  const g = fakeCtx();
  scene.draw(g, 900, 3000);
  scene.draw(g, 900, 3000);
  assert.equal(g.pats.length, 1);
  const g2 = fakeCtx();
  scene.draw(g2, 900, 3000);
  assert.equal(g2.pats.length, 1);
});

test('pencilScene: the dots and the sheet are drawn only in the view band; the eraser is drawn as before', () => {
  const canvas = factory();
  const scene = pencilScene({ canvas, dpr: 1 });
  scene.init(1200, 3000, seeded(4));
  let g, t = 0;
  for (; t < 12; t += 1 / 30) {
    scene.step(1 / 30, t);
    g = fakeCtx();
    scene.draw(g, 1200, 3000, { top: 1000, bottom: 1800 });
    if (g.calls.some((c) => c.op === 'roundRect')) break;
  }
  assert.ok(t < 12, 'the eraser shows up');
  const dots = g.calls.filter((c) => c.op === 'fillRect');
  assert.equal(dots.length, 1);
  assert.deepEqual(dots[0].a, [24, 1000, 1176, 800]);
  const img = g.calls.find((c) => c.op === 'drawImage');
  assert.deepEqual(img.a, [canvas.made[1], 0, 1000, 1200, 800, 0, 1000, 1200, 800]);
  assert.deepEqual(g.calls.find((c) => c.op === 'roundRect').a, [-30, -12, 60, 24, 5]);
});

test('pencilScene: a band at the page edge keeps the dots inside the paper margin', () => {
  const scene = pencilScene({ canvas: factory(), dpr: 1 });
  scene.init(1200, 3000, seeded());
  const top = fakeCtx();
  scene.draw(top, 1200, 3000, { top: 0, bottom: 800 });
  assert.deepEqual(top.calls.find((c) => c.op === 'fillRect').a, [24, 24, 1176, 776]);
  const bottom = fakeCtx();
  scene.draw(bottom, 1200, 3000, { top: 2500, bottom: 3000 });
  assert.deepEqual(bottom.calls.find((c) => c.op === 'fillRect').a, [24, 2500, 1176, 500]);
});

test('pencilScene: the store scale is kept in the band: a source in store px, a target in CSS px', () => {
  const canvas = factory();
  const scene = pencilScene({ canvas, dpr: 2 });
  scene.init(800, 600, seeded());
  scene.step(0.1, 0.1);   // a 1600 x 2048 sheet for a 800 x 1024 CSS one
  const g = fakeCtx();
  scene.draw(g, 800, 600, { top: 100, bottom: 400 });
  assert.deepEqual(g.calls.find((c) => c.op === 'drawImage').a, [canvas.made[1], 0, 200, 1600, 600, 0, 100, 800, 300]);
});

test('pencilScene: a sheet remade at a store scale that has changed is resampled, one made at the same scale is copied 1:1', () => {
  // dpr 2 on a wide page: the pixel budget pulls the scale down, and it falls further with every taller sheet
  const canvas = factory();
  const scene = pencilScene({ canvas, dpr: 2 });
  scene.init(1200, 2000, seeded());
  scene.step(0.31, 0.31);
  const first = canvas.made[1];
  scene.draw(fakeCtx(), 1200, 2600);
  scene.step(1 / 30, 0.34);
  const next = canvas.made[2];
  assert.notEqual(next.width / 1200, first.width / 1200, 'the scale changed');
  const copy = next.g.calls.find((c) => c.op === 'drawImage');
  assert.equal(copy.a[0], first);
  assert.deepEqual(copy.a.slice(1), [0, 0, 1200, 2048], 'the old sheet laid at the CSS size it stands for');
  const k = next.width / 1200;
  const t = next.g.calls.find((c) => c.op === 'setTransform');
  near(t.a[0], k, 1e-3); near(t.a[3], k, 1e-3);
});

test('pencilScene: the eraser outline stays whole on the canvas, its centre kept 30 / 12 px from the edges', () => {
  const canvas = factory();
  const scene = pencilScene({ canvas, dpr: 1 });
  scene.init(1200, 3000, seeded(4));
  let t = 0, g, centre;
  for (; t < 12; t += 1 / 30) {
    scene.step(1 / 30, t);
    g = fakeCtx();
    scene.draw(g, 1200, 3000);
    if (g.calls.some((c) => c.op === 'roundRect')) { centre = g.calls.find((c) => c.op === 'translate').a; break; }
  }
  assert.ok(t < 12, 'the eraser shows up');
  const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
  for (const [W, H] of [[100, 50], [1200, 3000], [60, 24], [40, 10]]) {
    const small = fakeCtx();
    scene.draw(small, W, H);
    const tr = small.calls.find((c) => c.op === 'translate');
    assert.ok(tr, `${W}x${H}`);
    near(tr.a[0], clamp(centre[0], 30, Math.max(30, W - 30)), 1e-9);
    near(tr.a[1], clamp(centre[1], 12, Math.max(12, H - 12)), 1e-9);
  }
});
