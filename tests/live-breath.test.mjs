import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { GRAIN_TILE, GRAIN_OPACITY, GRAIN_FPS, noiseTile, breathe, pausedOf, mountBreath } from '../static/js/live/breath.js';
import { readPage, readOut } from './helpers/site.mjs';

const fakeCanvas = () => {
  const c = { width: 0, height: 0, put: null, toDataURL: () => 'data:image/png;base64,TILE' };
  c.getContext = () => ({
    createImageData: (w, h) => ({ width: w, height: h, data: new Uint8ClampedArray(w * h * 4) }),
    putImageData: (d) => { c.put = d; },
  });
  return c;
};
const seeded = () => { let s = 7; return (a, b) => { s = (s * 16807) % 2147483647; return a + (s / 2147483647) * (b - a); }; };

// an element whose background moves are logged; frames run by hand
const setup = ({ paused = () => false, reduced = false } = {}) => {
  const moves = [];
  const el = { style: { set backgroundPosition(v) { moves.push(v); } } };
  const queue = [];
  let clock = 0;
  const h = breathe(el, { raf: (fn) => queue.push(fn), now: () => clock, paused, reduced, rnd: seeded() });
  const run = (ms, step = 1000 / 60) => { for (const end = clock + ms; clock < end; clock += step) queue.splice(0).forEach((fn) => fn()); };
  return { moves, run, h, queued: () => queue.length };
};

test('the constants: a 180 px tile, at 3 % opacity, moved 3 times a second', () => {
  assert.equal(GRAIN_TILE, 180);
  assert.equal(GRAIN_OPACITY, 0.03);
  assert.equal(GRAIN_FPS, 3);
});

test('the tile is 180 x 180 specks, each black or white with its own alpha', () => {
  const c = noiseTile(fakeCanvas(), seeded());
  assert.equal(c.width, 180); assert.equal(c.height, 180);
  const d = c.put.data;
  assert.equal(d.length, 180 * 180 * 4);
  const alphas = new Set(), tones = new Set();
  for (let i = 0; i < d.length; i += 4) {
    assert.ok(d[i] === 0 || d[i] === 255);
    assert.equal(d[i], d[i + 1]); assert.equal(d[i], d[i + 2]);
    tones.add(d[i]); alphas.add(d[i + 3]);
  }
  assert.deepEqual([...tones].sort(), [0, 255]);
  assert.ok(alphas.size > 200, 'alpha spreads over 0-255');
});

test('the grain moves GRAIN_FPS times a second, to whole-pixel offsets inside the tile', () => {
  const s = setup();
  const first = s.moves.length;
  assert.equal(first, 1, 'one place to start from');
  s.run(3000);
  const n = s.moves.length - first;
  assert.ok(n >= 3 * GRAIN_FPS - 1 && n <= 3 * GRAIN_FPS, `${n} moves in 3 s`);
  for (const m of s.moves) {
    const [x, y] = /^(\d+)px (\d+)px$/.exec(m).slice(1).map(Number);
    assert.ok(x >= 0 && x < 180 && y >= 0 && y < 180, m);
  }
});

test('a hidden tab or the boot screen holds the grain where it is, and it goes on after', () => {
  let hide = true;
  const s = setup({ paused: () => hide });
  s.run(2000);
  assert.equal(s.moves.length, 1);
  hide = false;
  s.run(2000);
  assert.ok(s.moves.length > 4);
});

test('the pause is a hidden tab or html.boot', () => {
  const classes = new Set(['js']);
  const doc = { hidden: false, documentElement: { classList: { contains: (c) => classes.has(c) } } };
  const paused = pausedOf(doc);
  assert.equal(paused(), false);
  classes.add('boot'); assert.equal(paused(), true);
  classes.delete('boot'); doc.hidden = true; assert.equal(paused(), true);
});

test('under the boot screen the mounted grain is painted but does not move', () => {
  const classes = new Set(['js', 'boot']);
  const moves = [], style = { set backgroundPosition(v) { moves.push(v); } };
  const doc = {
    hidden: false, documentElement: { classList: { contains: (c) => classes.has(c) } },
    getElementById: (id) => (id === 'grain' ? { style } : null),
    createElement: () => fakeCanvas(),
  };
  const queue = []; let clock = 0;
  mountBreath(doc, { raf: (fn) => queue.push(fn), now: () => clock, rnd: seeded() });
  assert.equal(style.backgroundImage, 'url(data:image/png;base64,TILE)');
  assert.equal(Number(style.opacity), GRAIN_OPACITY);
  for (; clock < 2000; clock += 16) queue.splice(0).forEach((fn) => fn());
  assert.equal(moves.length, 1);
  classes.delete('boot');
  for (; clock < 4000; clock += 16) queue.splice(0).forEach((fn) => fn());
  assert.ok(moves.length > 4);
});

test('under reduced motion the grain stays still: one place, no frames asked for', () => {
  const s = setup({ reduced: true });
  s.run(3000);
  assert.equal(s.moves.length, 1);
  assert.equal(s.queued(), 0);
});

test('the shell has the grain layer right after #bg, fixed over the whole window and under the page', () => {
  const html = readPage('/');
  assert.match(html, /<canvas id="bg" aria-hidden="true"><\/canvas>\s*<div class="grain" id="grain" aria-hidden="true"><\/div>\s*<div class="px" id="px">/);
  const css = readOut('main.css');
  assert.match(css, /\.grain\s*\{[^}]*position:\s*fixed[^}]*inset:\s*0[^}]*z-index:\s*-1[^}]*pointer-events:\s*none/);
});

test('app.js mounts the breathing grain once', () => {
  const app = readFileSync(new URL('../static/js/app.js', import.meta.url), 'utf8');
  assert.equal((app.match(/mountBreath\(/g) || []).length, 1);
});
