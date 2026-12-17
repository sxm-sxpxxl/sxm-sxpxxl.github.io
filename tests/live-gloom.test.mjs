import { test } from 'node:test';
import assert from 'node:assert/strict';
import { gloomModel, advanceGloom, gloomScene } from '../static/js/live/gloom.js';

const seeded = (s = 7) => (a, b) => { s = (s * 16807) % 2147483647; return a + (s / 2147483647) * (b - a); };
const fakeCanvas = () => ({ width: 0, height: 0, getContext: () => ({
  createImageData: (w, h) => ({ data: new Uint8ClampedArray(w * h * 4) }), putImageData() {} }) });

test('gloomModel: six fog patches within the page and the stated sizes and speeds', () => {
  const m = gloomModel(1400, 1300, seeded());
  assert.equal(m.fog.length, 6);
  for (const f of m.fog) {
    assert.ok(f.x >= 0 && f.x <= 1400 && f.y >= 0 && f.y <= 900, 'place');
    assert.ok(f.r >= 260 && f.r <= 520, 'radius');
    assert.ok(Math.abs(f.vx) <= 6 && Math.abs(f.vy) <= 3, 'speed');
  }
  const small = gloomModel(400, 500, seeded());
  for (const f of small.fog) assert.ok(f.y <= 500);
});

test('gloomModel: the flakes follow the page area, 50 to 160, spread over the whole page', () => {
  assert.equal(gloomModel(1400, 1300, seeded()).flakes.length, 130);
  assert.equal(gloomModel(375, 1500, seeded()).flakes.length, 50);
  const big = gloomModel(3000, 3000, seeded());
  assert.equal(big.flakes.length, 160);
  assert.ok(big.flakes.some((f) => f.y > 1500) && big.flakes.every((f) => f.y >= 0 && f.y <= 3000));
});

test('advanceGloom: the breath is 0 at t = 0 and 1 at t = 6', () => {
  const m = gloomModel(1000, 1000, seeded());
  advanceGloom(m, 0.01, 0, null, seeded());
  assert.ok(Math.abs(m.breath) < 1e-9);
  advanceGloom(m, 0.01, 6, null, seeded());
  assert.ok(Math.abs(m.breath - 1) < 1e-9);
});

test('advanceGloom: a patch past x > W + 300 turns back', () => {
  const m = gloomModel(1000, 1000, seeded());
  m.fog[0].x = 1301; m.fog[0].vx = 5;
  advanceGloom(m, 0.1, 1, null, seeded());
  assert.equal(m.fog[0].vx, -5);
  m.fog[1].y = -201; m.fog[1].vy = -2;
  advanceGloom(m, 0.1, 1, null, seeded());
  assert.equal(m.fog[1].vy, 2);
});

test('advanceGloom: a flake below H + 12 is replaced by a new one at the top', () => {
  const m = gloomModel(1000, 1000, seeded());
  const old = m.flakes[0];
  old.y = 1013; old.vy = 0;
  advanceGloom(m, 0.01, 1, null, seeded(3));
  assert.notEqual(m.flakes[0], old);
  assert.ok(m.flakes[0].y < 0 && m.flakes[0].y > -12.5, 'at y = -12, then one step');
  assert.ok(m.flakes[0].x >= 0 && m.flakes[0].x <= 1000);
  assert.equal(m.flakes.length, 71);
  m.flakes[1].x = 1041;
  const o2 = m.flakes[1];
  advanceGloom(m, 0.01, 1.1, null, seeded(4));
  assert.notEqual(m.flakes[1], o2, 'out sideways too');
});

test('advanceGloom: with no pointer the push of the air only dies down', () => {
  const m = gloomModel(1000, 1000, seeded());
  m.flakes[0].ex = 40; m.flakes[0].ey = -30;
  advanceGloom(m, 0.1, 1, null, seeded());
  assert.ok(m.flakes[0].ex > 0 && m.flakes[0].ex < 40);
  assert.ok(m.flakes[0].ey < 0 && m.flakes[0].ey > -30);
});

test('advanceGloom: the pointer speed is the change of place per step, capped at 1500; a first sight and a lost pointer give 0', () => {
  const m = gloomModel(1000, 1000, seeded());
  advanceGloom(m, 0.1, 1, { x: 500, y: 500, idle: 0 }, seeded());
  assert.deepEqual(m.mv, { x: 0, y: 0 });
  advanceGloom(m, 0.1, 1.1, { x: 520, y: 490, idle: 0 }, seeded());
  assert.ok(Math.abs(m.mv.x - 200) < 1e-9 && Math.abs(m.mv.y + 100) < 1e-9);
  advanceGloom(m, 0.01, 1.11, { x: 920, y: 0, idle: 0 }, seeded());
  assert.deepEqual(m.mv, { x: 1500, y: -1500 });
  advanceGloom(m, 0.1, 1.2, null, seeded());
  assert.deepEqual(m.mv, { x: 0, y: 0 });
});

test('advanceGloom: a pointer in the flakes stirs them', () => {
  const m = gloomModel(1000, 1000, seeded());
  const f = m.flakes[0]; f.x = 500; f.y = 500;
  advanceGloom(m, 0.05, 1, { x: 480, y: 500, idle: 0 }, seeded());
  assert.ok(m.flakes[0].ex > 0, 'pushed away from the pointer on its left');
});

// a context that logs, in order, what the scene paints
function logCtx() {
  const log = [];
  const g = new Proxy({}, {
    get: (_, k) => {
      if (k === 'createRadialGradient') return (...a) => { log.push(a[2] === 0 ? 'fog' : 'vignette'); return { addColorStop() {} }; };
      if (k === 'createPattern') return () => { log.push('grain'); return {}; };
      return (...a) => { if (k === 'fill') log.push('flake'); };
    },
    set: () => true,
  });
  return { g, log };
}

test('gloomScene: a frame without any step shows fog, flakes and the vignette (the reduced-motion frame)', () => {
  const sc = gloomScene({ pointer: () => null, canvas: fakeCanvas });
  sc.init(1000, 1000, seeded());
  const { g, log } = logCtx();
  sc.draw(g, 1000, 1000);
  assert.equal(log.filter((x) => x === 'fog').length, 6);
  assert.equal(log.filter((x) => x === 'flake').length, 71);
  assert.equal(log.filter((x) => x === 'vignette').length, 1);
});

test('gloomScene: far flakes under the vignette, near ones over it, the grain last', () => {
  const r = seeded(5), sc = gloomScene({ pointer: () => null, canvas: fakeCanvas });
  sc.init(1000, 1000, seeded(5));
  const m = gloomModel(1000, 1000, r), far = m.flakes.filter((f) => f.z <= 0.6).length;
  assert.ok(far > 0 && far < 71);
  const { g, log } = logCtx();
  sc.draw(g, 1000, 1000);
  const v = log.indexOf('vignette');
  assert.equal(log.slice(0, v).filter((x) => x === 'flake').length, far);
  assert.equal(log.slice(v + 1).filter((x) => x === 'flake').length, 71 - far);
  assert.equal(log.at(-1), 'grain');
  assert.equal(log.filter((x) => x === 'fog').length, 6);
  assert.ok(log.indexOf('fog') < log.indexOf('flake'), 'fog first');
});

test('gloomScene: step moves the flakes and reads the pointer', () => {
  let asked = 0;
  const sc = gloomScene({ pointer: () => { asked++; return null; }, canvas: fakeCanvas });
  sc.init(1000, 1000, seeded());
  sc.step(0.1, 1);
  assert.equal(asked, 1);
});

test('gloomScene: the scene works without a pointer function', () => {
  const sc = gloomScene({ canvas: fakeCanvas });
  sc.init(500, 500, seeded());
  assert.doesNotThrow(() => { sc.step(0.1, 1); sc.draw(logCtx().g, 500, 500); });
});

test('gloomScene: resize(W, H) gives the flakes the new height, so they fall to the new bottom before they come back', () => {
  const sc = gloomScene({ pointer: () => null, canvas: fakeCanvas });
  sc.init(1000, 500, seeded());
  sc.resize(1000, 3000);
  for (let i = 0; i < 600; i++) sc.step(0.1, i * 0.1);
  const ys = [];
  const g = new Proxy({}, { get: (t, k) => (k === 'translate' ? (x, y) => ys.push(y) : () => ({ addColorStop() {} })), set: () => true });
  sc.draw(g, 1000, 3000);
  assert.ok(Math.max(...ys) > 700, `the lowest flake is at ${Math.max(...ys)}`);
});
