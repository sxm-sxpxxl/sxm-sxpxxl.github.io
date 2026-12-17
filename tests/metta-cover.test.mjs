import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildCover, stepCover, blowCover, maskAlpha, shiftCover, nearly, onlyMoved } from '../static/js/metta/cover.js';

// a fixed random: mulberry32, as rnd(a, b) in [a, b)
function seeded(seed = 7) {
  let s = seed >>> 0;
  const next = () => {
    s = (s + 0x6D2B79F5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  return (a, b) => a + (b - a) * next();
}
// always the low end: every dust test passes where its chance is above 0
const low = (a) => a;

// one game: the text box 200 × 68 at (100, 100); a big title and two lines; the letters left of it
function layoutAt(dx = 0, dy = 0, wrap = false) {
  const runs = [
    { s: 'Title', x: 100 + dx, y: 100 + dy, font: 'normal 400 24px Serif', size: 24, color: '#ccc', ls: 'normal' },
    { s: 'line one', x: 100 + dx, y: 134 + dy, font: 'normal 400 12px Sans', size: 12, color: '#ccc', ls: 'normal' },
    { s: 'line two', x: 100 + dx, y: 152 + dy, font: 'normal 400 12px Sans', size: 12, color: '#ccc', ls: 'normal' },
  ];
  if (wrap) runs.push({ s: 'two', x: 100 + dx, y: 168 + dy, font: 'normal 400 12px Sans', size: 12, color: '#ccc', ls: 'normal' });
  return [{ x: 100 + dx, y: 100 + dy, w: 200, h: wrap ? 84 : 68,
    letter: { text: 'AB', x: 10 + dx, y: 100 + dy, size: 40, font: 'normal 400 40px Serif', ls: 'normal' }, runs }];
}

// the letters: a 40 × 40 square of the given alpha; the text: a strip of alpha 255 under each run (skip = runs left out)
function rasterOf({ letterAlpha = 255, skip = [] } = {}) {
  return {
    letter: () => ({ w: 40, h: 40, alpha: new Uint8Array(1600).fill(letterAlpha), ox: 0, oy: 0 }),
    text: (block) => {
      const w = block.w, h = block.h, alpha = new Uint8Array(w * h);
      block.runs.forEach((r, i) => {
        if (skip.includes(i)) return;
        const x0 = Math.round(r.x - block.x), y0 = Math.round(r.y - block.y);
        for (let y = y0 + 2; y < y0 + r.size; y++) for (let x = x0; x < x0 + 150; x++) alpha[y * w + x] = 255;
      });
      return { w, h, alpha, scale: 1 };
    },
  };
}

const build = (o = {}) => buildCover(o.layout || layoutAt(), { rnd: o.rnd || seeded(), raster: o.raster || rasterOf() });
const letters = (m) => m.frags.filter(f => f.wt === 1);
const dust = (m) => m.frags.filter(f => f.wt === 0.6);
const away = (f, by = 50, t = 0) => { f.home = false; f.x = f.hx + by; f.y = f.hy; f.vx = 0; f.vy = 0; f.t = t; };

test('buildCover: one letter grain on each 4 px cell of the letters with cover ≥ .3', () => {
  const m = build();
  const ls = letters(m);
  assert.equal(ls.length, 100);
  for (const f of ls) {
    assert.ok(f.s >= 1.8 && f.s < 2.8, `size ${f.s}`);
    assert.ok(f.a > 0 && f.a <= 0.5 * 1.15);
    const cx = f.hx - 10 - 2, cy = f.hy - 100 - 2;
    const rx = Math.round(cx / 4) * 4, ry = Math.round(cy / 4) * 4;
    assert.ok(Math.abs(cx - rx) <= 1 && Math.abs(cy - ry) <= 1, 'centre of its cell ±1');
    assert.ok(f.home && f.x === f.hx && f.y === f.hy);
  }
});

test('buildCover: cells of the letters with cover .2 are skipped', () => {
  const m = build({ raster: rasterOf({ letterAlpha: 51 }) });
  assert.equal(letters(m).length, 0);
  assert.ok(dust(m).length > 0);
});

test('buildCover: the dust stays within the text ± 26, size 1–1.8, opacity .1–.24, weight .6', () => {
  const m = build();
  const ds = dust(m);
  assert.ok(ds.length > 50);
  for (const f of ds) {
    assert.ok(f.hx >= 100 - 26 && f.hx <= 300 + 26 && f.hy >= 100 - 26 && f.hy <= 168 + 26, `at ${f.hx},${f.hy}`);
    assert.ok(f.s >= 1 && f.s < 1.8);
    assert.ok(f.a >= 0.1 && f.a < 0.24);
    assert.ok(f.cell >= 0);
  }
  const fullHalf = build({ rnd: low });
  assert.ok(dust(fullHalf).length > ds.length, 'the dust is a chance, not every step');
});

test('buildCover: grains are 5–7-sided flakes lying still', () => {
  for (const f of build().frags) {
    assert.ok(f.pts.length >= 10 && f.pts.length <= 14 && f.pts.length % 2 === 0);
    assert.ok(f.lie >= 0.55 && f.lie < 1 && f.w >= 0.55 && f.w < 1.45);
    assert.ok(Math.abs(f.vr) <= 3 && f.vf >= 1 && f.vf < 3);
    assert.ok(Math.abs(f.fl - Math.acos(Math.min(1, (f.lie - 0.2) / 0.8))) < 1e-12);
    assert.equal(f.rot, f.rot0);
  }
});

test('buildCover: a block per game, its field the text ± 26 in 6 px cells, a line per line with ink', () => {
  const m = build();
  assert.equal(m.blocks.length, 1);
  const B = m.blocks[0];
  assert.deepEqual([B.x, B.y, B.w, B.h, B.gw, B.gh], [74, 74, 252, 120, 42, 20]);
  assert.equal(B.lines.length, 3);
  assert.ok(B.lines.every(l => l.c.length > 0));
  assert.equal(B.reveal, 0);
  assert.equal(B.open, false);
  assert.ok(m.frags.every(f => f.home));
  assert.equal(build({ raster: rasterOf({ skip: [2] }) }).blocks[0].lines.length, 2);
  // the title is one line though it is tall
  const t = B.lines[0];
  assert.ok(t.y0 === 26 && Math.abs(t.y1 - (26 + 1.3 * 24)) < 1e-9);
  assert.equal(m.dirty, null);
  assert.deepEqual(m.out, []);
  assert.deepEqual(m.in, []);
});

test('stepCover: no brush moves nothing', () => {
  const m = build();
  const r = stepCover(m, 0.05, 1, null);
  assert.ok(m.frags.every(f => f.home && f.x === f.hx && f.y === f.hy));
  assert.equal(r.touched, 0);
  assert.equal(r.moving.length, 0);
  assert.deepEqual(m.out, []);
});

test('stepCover: a grain 40 px from the hand leaves home, t = 0, its box goes to m.out', () => {
  const m = build();
  const f = dust(m)[40];
  const r = stepCover(m, 0.05, 1, { x: f.x + 40, y: f.y, vx: 0, vy: 0, touch: false });
  assert.equal(f.home, false);
  assert.ok(f.t >= 0 && f.t <= 0.05 + 1e-9);
  assert.ok(f.vx < 0, 'pushed away from the hand');
  assert.ok(r.touched > 0 && r.moving.includes(f));
  const s = f.s + 2;
  assert.ok(m.out.some(b => b.x0 === f.hx - s && b.y0 === f.hy - s && b.x1 === f.hx + s && b.y1 === f.hy + s));
  assert.ok(m.dirty.x0 <= f.hx - s && m.dirty.x1 >= f.hx + s);
  assert.equal(m.stale, true);
});

test('stepCover: 75 px from a finger (R 70) is untouched, from a mouse (R 80) it is wiped', () => {
  const a = build(), b = build();
  const fa = dust(a)[40], fb = dust(b)[40];
  stepCover(a, 0.05, 1, { x: fa.x + 75, y: fa.y, vx: 0, vy: 0, touch: true });
  stepCover(b, 0.05, 1, { x: fb.x + 75, y: fb.y, vx: 0, vy: 0, touch: false });
  assert.equal(fa.home, true);
  assert.equal(fb.home, false);
});

test('stepCover: a fast hand carries the grain along, a slow one moves it out of the way', () => {
  const a = build(), b = build();
  const fa = dust(a)[40], fb = dust(b)[40];
  // the grain is left of the hand; the hand moves right
  stepCover(a, 0.05, 1, { x: fa.x + 30, y: fa.y, vx: 1500, vy: 0, touch: false });
  stepCover(b, 0.05, 1, { x: fb.x + 30, y: fb.y, vx: 0, vy: 0, touch: false });
  assert.ok(fa.vx > 0, `fast: ${fa.vx}`);
  assert.ok(fb.vx < 0, `slow: ${fb.vx}`);
});

test('stepCover: speed is at most 900', () => {
  const m = build();
  const f = dust(m).reduce((a, g) => (g.w > a.w ? g : a));   // the lightest grain is pushed hardest
  stepCover(m, 0.2, 1, { x: f.x + 0.5, y: f.y, vx: -1500, vy: 1500, touch: false });
  for (const g of m.frags) assert.ok(Math.hypot(g.vx, g.vy) <= 900 + 1e-9);
  assert.ok(Math.abs(Math.hypot(f.vx, f.vy) - 900) < 1e-6, `clamped to 900: ${Math.hypot(f.vx, f.vy)}`);
});

test('stepCover: until 10 s after the push a grain is not pulled home; at 13 s fully', () => {
  const m = build();
  const f = dust(m)[40];
  away(f, 50, 9.8);
  stepCover(m, 0.1, 0, null);
  assert.ok(Math.abs(f.vx - Math.sin(f.ph) * 10 * 0.1) < 1e-9, `no pull: ${f.vx}`);
  assert.ok(Math.abs(f.vy - 5 * 0.1) < 1e-9);
  away(f, 50, 12.95);
  stepCover(m, 0.1, 0, null);
  assert.ok(Math.abs(f.vx - (-50 * 6 * 0.1) * Math.exp(-3 * 0.1)) < 1e-9, `full pull: ${f.vx}`);
});

test('stepCover: back home it stands exactly on its home, home = true, in m.in', () => {
  const m = build();
  const f = dust(m)[40];
  stepCover(m, 0.05, 0, { x: f.x + 20, y: f.y + 10, vx: 300, vy: -200, touch: false });
  const gone = m.frags.filter(g => !g.home);
  assert.ok(gone.length > 0);
  let T = 0.05;
  for (let i = 0; i < 600; i++, T += 0.05) stepCover(m, 0.05, T, null);
  for (const g of gone) {
    assert.equal(g.home, true);
    assert.equal(g.x, g.hx); assert.equal(g.y, g.hy);
    assert.equal(g.vx, 0); assert.equal(g.vy, 0);
    assert.equal(g.rot, g.rot0);
    assert.ok(m.in.includes(g));
  }
});

test('cover: all home gives val 1 and the mask alpha 1 − keep', () => {
  const m = build({ rnd: low });
  stepCover(m, 0.05, 0, null);
  const B = m.blocks[0];
  for (let i = 0; i < B.gw * B.gh; i++) if (B.wsum[i] > 0) assert.ok(Math.abs(B.val[i] - 1) < 1e-6);
  assert.ok(maskAlpha(B, 0.95).every(v => v === Math.round(255 * (1 - 0.95))));
  assert.ok(maskAlpha(B, 0.88).every(v => v === Math.round(255 * 0.12)));
  assert.equal(maskAlpha(B, 0.95).length, B.gw * B.gh);
});

test('maskAlpha: a cell without weights takes the mean of its weighted neighbours, none of them: 0', () => {
  const val = new Float32Array([1, 0, -1, 0.5, -1, -1, -1, -1, -1]);
  const a = maskAlpha({ gw: 3, gh: 3, val }, 1);
  assert.ok(a instanceof Uint8ClampedArray);
  assert.equal(a[0], 0); // val 1
  assert.equal(a[1], 255); // val 0
  assert.equal(a[4], Math.round(255 * (1 - 0.5))); // centre: neighbours 1, 0, .5
  assert.equal(a[2], 255); // neighbour 0 only
  assert.equal(a[8], 255); // no weighted neighbour
});

test('cover: a grain 11 px or more off gives its cell nothing, 6 px off half', () => {
  const m = build();
  const f = dust(m)[40], B = m.blocks[0];
  stepCover(m, 0, 0, null);
  const full = B.cov[f.cell];
  away(f, 11);
  stepCover(m, 0, 0, null);
  assert.ok(Math.abs(B.cov[f.cell] - (full - f.wt)) < 1e-6);
  away(f, 6);
  stepCover(m, 0, 0, null);
  assert.ok(Math.abs(B.cov[f.cell] - (full - f.wt * 0.5)) < 1e-6);
});

// wipe the grains lying on the given cells of block 0
function wipeCells(m, cells, t = 3) {
  const set = new Set(cells);
  for (const f of m.frags) if (f.b === 0 && set.has(f.cell)) away(f, 50, t);
}

test('open: 90 % wiped over the lines opens the block; its flown grains get t ≤ 0', () => {
  const m = build();
  const B = m.blocks[0];
  const cells = B.lines.flatMap(l => l.c.filter((c, i) => i % 10 !== 9));
  wipeCells(m, cells);
  const r = stepCover(m, 0, 0, null);
  assert.ok(B.reveal >= 0.85, `reveal ${B.reveal}`);
  assert.equal(B.open, true);
  assert.deepEqual(r.opened, [0]);
  assert.deepEqual(r.closed, []);
  for (const f of m.frags) if (!f.home) assert.ok(f.t <= 0);
});

test('open: only the big title wiped (one line of three) does not open', () => {
  const m = build();
  const B = m.blocks[0];
  wipeCells(m, B.lines[0].c);
  const r = stepCover(m, 0, 0, null);
  assert.ok(Math.abs(B.reveal - 1 / 3) < 0.05, `reveal ${B.reveal}`);
  assert.equal(B.open, false);
  assert.deepEqual(r.opened, []);
});

test('open: not while a grain of the block is on its way back', () => {
  const m = build();
  const B = m.blocks[0];
  wipeCells(m, B.lines.flatMap(l => l.c));
  const f = m.frags.find(g => g.b === 0 && !g.home);
  f.t = 11;
  const r = stepCover(m, 0, 0, null);
  assert.ok(B.reveal >= 0.85);
  assert.equal(B.open, false);
  assert.deepEqual(r.opened, []);
});

test('open: an open block closes on its first grain starting back', () => {
  const m = build();
  const B = m.blocks[0];
  wipeCells(m, B.lines.flatMap(l => l.c));
  assert.deepEqual(stepCover(m, 0, 0, null).opened, [0]);
  assert.deepEqual(stepCover(m, 0, 0, null).opened, []);
  assert.equal(B.open, true);
  m.frags.find(g => g.b === 0 && !g.home).t = 10.5;
  const r = stepCover(m, 0, 0, null);
  assert.equal(B.open, false);
  assert.deepEqual(r.closed, [0]);
});

test('nearly forgives 1.4 px and not 1.6; onlyMoved tells a shift from a new wrap', () => {
  assert.equal(nearly(10, 11.4), true);
  assert.equal(nearly(10, 11.6), false);
  assert.equal(nearly({ a: [1, 2] }, { a: [1.4, 2] }), true);
  assert.equal(nearly({ a: [1, 2] }, { a: [1, 2, 3] }), false);
  assert.equal(nearly(10, 12, 3), true);
  assert.equal(nearly('a', 'a'), true);
  assert.equal(nearly('a', 'b'), false);
  assert.equal(onlyMoved(layoutAt(), layoutAt(0, 30)), true);
  assert.equal(onlyMoved(layoutAt(), layoutAt(30, 30)), true);
  assert.equal(onlyMoved(layoutAt(), layoutAt(0, 30, true)), false);
  assert.equal(nearly(layoutAt(), layoutAt(0, 30)), false);
});

test('shiftCover moves homes, places and the block box by the same', () => {
  const m = build();
  const f = dust(m)[40];
  away(f, 20);
  const before = m.frags.map(g => [g.hx, g.hy, g.x, g.y]);
  const B = m.blocks[0], bx = B.x, by = B.y;
  shiftCover(m, [[5, 30]]);
  assert.deepEqual([B.x, B.y], [bx + 5, by + 30]);
  m.frags.forEach((g, i) => assert.deepEqual([g.hx, g.hy, g.x, g.y],
    [before[i][0] + 5, before[i][1] + 30, before[i][2] + 5, before[i][3] + 30]));
});

// ---- blowCover (the keyboard's breath) ----

const two = () => [...layoutAt(), ...layoutAt(0, 400)];
const rasterTwo = () => ({
  letter: () => ({ w: 40, h: 40, alpha: new Uint8Array(1600).fill(255), ox: 0, oy: 0 }),
  text: (block) => rasterOf().text(block),
});
const centre = (B) => [B.x + B.w / 2, B.y + B.h / 2];

test('blowCover: every grain of the block leaves home with t 0; the other block is untouched', () => {
  const m = build({ layout: two(), raster: rasterTwo() });
  blowCover(m, 0, seeded(3));
  const mine = m.frags.filter(f => f.b === 0), other = m.frags.filter(f => f.b === 1);
  assert.ok(mine.length > 0 && other.length > 0);
  for (const f of mine) assert.ok(!f.home && f.t === 0, 'gone');
  for (const f of other) assert.ok(f.home && f.vx === 0 && f.vy === 0, 'untouched');
});

test('blowCover: the speed is 300-600 px/s, away from the block centre within 0.6 rad', () => {
  const m = build();
  blowCover(m, 0, seeded(5));
  const [cx, cy] = centre(m.blocks[0]);
  for (const f of m.frags) {
    const v = Math.hypot(f.vx, f.vy);
    assert.ok(v >= 300 - 1e-6 && v <= 600 + 1e-6, `speed ${v}`);
    let d = Math.atan2(f.vy, f.vx) - Math.atan2(f.hy - cy, f.hx - cx);
    d = Math.atan2(Math.sin(d), Math.cos(d));
    assert.ok(Math.abs(d) <= 0.6 + 1e-6, `angle ${d}`);
  }
});

test('blowCover: the grains are marked for the cache like a swept one', () => {
  const m = build();
  blowCover(m, 0, seeded(5));
  assert.equal(m.out.length, m.frags.length);
  assert.ok(m.dirty && m.stale);
});

test('blowCover: after 0.5 s of steps the block is reported opened, once, and the other is not', () => {
  const m = build({ layout: two(), raster: rasterTwo() });
  blowCover(m, 0, seeded(3));
  const opened = [];
  let T = 0;
  for (let i = 0; i < 5; i++) { T += 0.1; opened.push(...stepCover(m, 0.1, T, null).opened); }
  assert.deepEqual(opened, [0]);
  assert.ok(m.blocks[0].open && !m.blocks[1].open);
});

test('blowCover on a block whose grains already fly sends them out again with t 0', () => {
  const m = build();
  const f = dust(m)[3];
  away(f, 30, 8);
  blowCover(m, 0, seeded(1));
  assert.equal(f.t, 0);
  assert.ok(Math.hypot(f.vx, f.vy) >= 300 - 1e-6);
});
