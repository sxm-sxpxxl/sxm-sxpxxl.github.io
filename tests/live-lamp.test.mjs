import { test } from 'node:test';
import assert from 'node:assert/strict';
import { lampTarget, followStep, lampScene } from '../static/js/live/lamp.js';
import { mount, unmount } from '../static/js/pages/about.js';

const near = (a, b, e = 1e-9) => assert.ok(Math.abs(a - b) < e, `${a} vs ${b}`);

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
  return new Proxy({ calls, grads, pats }, {
    get(t, k) {
      if (k in t) return t[k];
      if (k === 'createRadialGradient') return (...a) => { const gr = { a, stops: [] }; gr.addColorStop = (o, c) => gr.stops.push([o, c]); grads.push(gr); return gr; };
      if (k === 'createPattern') return (...a) => { pats.push(a); return { pattern: a[0] }; };
      return (...a) => { calls.push([k, ...a, t.globalAlpha]); };
    },
    set(t, k, v) { t[k] = v; return true; },
  });
};

test('lampTarget: with no mouse the lamp wanders from (W/2, 300)', () => {
  assert.deepEqual(lampTarget(0, 1000, null), { x: 500, y: 300 });
  const p = lampTarget(10, 1000, null);
  near(p.x, 1000 * (0.5 + 0.25 * Math.sin(1.1)));
  near(p.y, 300 + 80 * Math.sin(1.5));
});

test('lampTarget: a mouse that moved within 3 s is the target, an idle one is not', () => {
  assert.deepEqual(lampTarget(10, 1000, { x: 40, y: 90, idle: 1 }), { x: 40, y: 90 });
  assert.deepEqual(lampTarget(10, 1000, { x: 40, y: 90, idle: 3 }), { x: 40, y: 90 });
  assert.deepEqual(lampTarget(10, 1000, { x: 40, y: 90, idle: 4 }), lampTarget(10, 1000, null));
});

test('followStep: 98% of the way in a second, nothing for dt = 0', () => {
  const f = { x: 0, y: 100 };
  followStep(f, { x: 100, y: 0 }, 1);
  near(f.x, 98); near(f.y, 2);
  const s = { x: 5, y: 6 };
  followStep(s, { x: 100, y: 100 }, 0);
  assert.deepEqual(s, { x: 5, y: 6 });
});

test('the lamp scene steps every frame, and stands at (W/2, 300) with its light and 0.03 grain after init', () => {
  const scene = lampScene({ pointer: () => null, canvas: (w, h) => Object.assign(fakeCanvas(), { width: w, height: h }), rnd: seeded() });
  assert.ok(!scene.still);
  scene.init(1000, 3000);
  const g = fakeCtx();
  scene.draw(g, 1000, 3000);
  assert.deepEqual(g.grads[0].a, [500, 300, 0, 500, 300, 520]);
  assert.deepEqual(g.grads[0].stops, [[0, 'rgba(238,240,245,.07)'], [1, 'rgba(238,240,245,0)']]);
  const fills = g.calls.filter((c) => c[0] === 'fillRect');
  assert.equal(fills.length, 2);
  assert.equal(fills.at(-1)[5], 0.03);
});

test('after steps towards the mouse the light moves to it', () => {
  let p = { x: 100, y: 800, idle: 0 };
  const scene = lampScene({ pointer: () => p, canvas: () => fakeCanvas(), rnd: seeded() });
  scene.init(1000, 3000);
  for (let i = 0; i < 30; i++) scene.step(1 / 30, 1 + i / 30);
  const g = fakeCtx();
  scene.draw(g, 1000, 3000);
  const [x, y] = g.grads[0].a;
  assert.ok(x < 130 && x >= 100, `x ${x}`);
  assert.ok(y > 770 && y <= 800, `y ${y}`);
  p = null; // the mouse leaves: the light drifts back to the path
  for (let i = 0; i < 90; i++) scene.step(1 / 30, 2 + i / 30);
  const g2 = fakeCtx();
  scene.draw(g2, 1000, 3000);
  assert.ok(g2.grads[0].a[0] > 300);
});

test('about mounts the lamp and unmount takes it away', () => {
  const used = [];
  const live = { use: (s) => used.push(s), pointer: () => null, canvas: () => fakeCanvas() };
  mount({}, { live });
  assert.equal(used.length, 1);
  assert.equal(typeof used[0].step, 'function');
  unmount();
  assert.equal(used.length, 2);
  assert.equal(used[1], null);
  unmount();
  assert.equal(used.length, 2, 'a second unmount does nothing');
  assert.doesNotThrow(() => mount({}, {}), 'a page without the live host still mounts');
  unmount();
});

test('a resize before the first step re-centres the lamp, one after steps keeps its place', () => {
  const lampX = (scene, W) => { const g = fakeCtx(); scene.draw(g, W, 3000); return g.grads[0].a[0]; };
  const still = lampScene({ pointer: () => null, canvas: () => fakeCanvas(), rnd: seeded() });
  still.init(1000, 3000);
  still.init(600, 3000);
  assert.equal(lampX(still, 600), 300);
  const moved = lampScene({ pointer: () => ({ x: 100, y: 800, idle: 0 }), canvas: () => fakeCanvas(), rnd: seeded() });
  moved.init(1000, 3000);
  moved.step(0.1, 0.1);
  const before = lampX(moved, 1000);
  moved.init(600, 3000);
  assert.equal(lampX(moved, 600), before);
});

test('the lamp draws its light and grain only in the view band, the grain tile still anchored to the page', () => {
  const scene = lampScene({ pointer: () => null, canvas: (w, h) => Object.assign(fakeCanvas(), { width: w, height: h }), rnd: seeded() });
  scene.init(1000, 3000);
  const g = fakeCtx();
  scene.draw(g, 1000, 3000, { top: 1200, bottom: 2000 });
  const fills = g.calls.filter((c) => c[0] === 'fillRect');
  assert.equal(fills.length, 2);
  assert.deepEqual(fills[0].slice(1, 5), [0, 1200, 1000, 800], 'the light');
  assert.deepEqual(fills[1].slice(1, 5), [0, 1200, 1000, 800], 'the grain');
  assert.equal(fills[1][5], 0.03);
  assert.equal(g.calls.some((c) => c[0] === 'translate' || c[0] === 'setTransform'), false, 'the pattern is not moved: it stays on page coordinates');
});

test('the lamp without a view draws the whole page', () => {
  const scene = lampScene({ pointer: () => null, canvas: () => fakeCanvas(), rnd: seeded() });
  scene.init(1000, 3000);
  const g = fakeCtx();
  scene.draw(g, 1000, 3000);
  const fills = g.calls.filter((c) => c[0] === 'fillRect');
  assert.deepEqual(fills.map((c) => c.slice(1, 5)), [[0, 0, 1000, 3000], [0, 0, 1000, 3000]]);
});
