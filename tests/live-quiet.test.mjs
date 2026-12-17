import { test } from 'node:test';
import assert from 'node:assert/strict';
import { GRAIN, grainTile, drawGrain } from '../static/js/live/paper.js';
import { vignette, quietScene } from '../static/js/live/quiet.js';

// a canvas whose 2D context keeps the pixels put on it
const fakeCanvas = () => {
  const c = { width: 0, height: 0, put: null };
  c.getContext = () => ({
    createImageData: (w, h) => ({ width: w, height: h, data: new Uint8ClampedArray(w * h * 4) }),
    putImageData: (d) => { c.put = d; },
  });
  return c;
};
const seeded = () => { let s = 7; return (a, b) => { s = (s * 16807) % 2147483647; return a + (s / 2147483647) * (b - a); }; };

const fakeCtx = () => {
  const calls = [], grads = [], pats = [];
  const g = new Proxy({ calls, grads, pats }, {
    get(t, k) {
      if (k in t) return t[k];
      if (k === 'createRadialGradient') return (...a) => { const gr = { a, stops: [] }; gr.addColorStop = (o, c) => gr.stops.push([o, c]); grads.push(gr); return gr; };
      if (k === 'createPattern') return (...a) => { pats.push(a); return { pattern: a[0] }; };
      return (...a) => { calls.push([k, ...a, t.globalAlpha]); };
    },
    set(t, k, v) { t[k] = v; return true; },
  });
  return g;
};

test('grainTile is 160 x 160 opaque grey noise, the same for the same rnd', () => {
  assert.equal(GRAIN, 160);
  const a = grainTile(fakeCanvas(), seeded()), b = grainTile(fakeCanvas(), seeded());
  assert.equal(a.width, 160); assert.equal(a.height, 160);
  const d = a.put.data;
  assert.equal(d.length, 160 * 160 * 4);
  for (let i = 0; i < d.length; i += 4) {
    assert.equal(d[i + 3], 255);
    assert.equal(d[i], d[i + 1]); assert.equal(d[i], d[i + 2]);
  }
  assert.deepEqual([...d], [...b.put.data]);
  assert.ok(new Set(d).size > 50, 'it is noise, not a flat fill');
});

test('drawGrain fills the page with the tile as a pattern at the given alpha, and puts the alpha back', () => {
  const g = fakeCtx(), tile = {};
  g.globalAlpha = 1;
  drawGrain(g, tile, 300, 700, 0.035);
  assert.deepEqual(g.pats[0], [tile, 'repeat']);
  const fill = g.calls.find((c) => c[0] === 'fillRect');
  assert.deepEqual(fill.slice(0, 5), ['fillRect', 0, 0, 300, 700]);
  assert.equal(fill[5], 0.035);
  assert.equal(g.calls.at(-1)[0], 'restore');
});

test('the vignette runs from (W/2, 320, r 120) to (W/2, 360, r max(W, H) * 0.75)', () => {
  assert.deepEqual(vignette(1000, 3000), { x0: 500, y0: 320, r0: 120, x1: 500, y1: 360, r1: 2250, edge: 0.35 });
  assert.equal(vignette(1600, 900).r1, 1200);
});

test('the quiet scene is still, draws the vignette and a 0.035 grain once, and builds the tile once', () => {
  let made = 0;
  const scene = quietScene({ canvas: (w, h) => { made++; return Object.assign(fakeCanvas(), { width: w, height: h }); }, rnd: seeded() });
  assert.equal(scene.still, true);
  scene.init(1000, 3000);
  assert.equal(made, 0, 'nothing is built before the first frame');
  const g = fakeCtx();
  scene.draw(g, 1000, 3000);
  assert.equal(g.grads.length, 1);
  assert.deepEqual(g.grads[0].a, [500, 320, 120, 500, 360, 2250]);
  assert.deepEqual(g.grads[0].stops, [[0, 'rgba(0,0,0,0)'], [1, 'rgba(0,0,0,.35)']]);
  const fills = g.calls.filter((c) => c[0] === 'fillRect');
  assert.equal(fills.length, 2);
  assert.equal(fills.at(-1)[5], 0.035);
  assert.equal(made, 1);
  scene.init(800, 3000);
  scene.draw(g, 800, 3000);
  assert.equal(made, 1, 'the tile is the scene\'s, not the frame\'s');
  assert.equal(g.pats.length, 2);
  assert.equal(g.pats[0][0], g.pats[1][0]);
});

test('drawGrain with a band fills only those rows', () => {
  const g = fakeCtx(), tile = {};
  g.globalAlpha = 1;
  drawGrain(g, tile, 300, 700, 0.035, { top: 100, bottom: 400 });
  const fill = g.calls.find((c) => c[0] === 'fillRect');
  assert.deepEqual(fill.slice(0, 5), ['fillRect', 0, 100, 300, 300]);
});
