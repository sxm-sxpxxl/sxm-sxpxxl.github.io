import { test } from 'node:test';
import assert from 'node:assert/strict';
import { newFlake, stepFlake, drawFlake } from '../static/js/live/ash.js';

// a deterministic rnd(a, b): a little sequence in [0, 1)
const seeded = (s = 7) => (a, b) => { s = (s * 16807) % 2147483647; return a + (s / 2147483647) * (b - a); };

test('newFlake: a polygon of 5-7 corners, at the given place, with its own pace', () => {
  for (let i = 0; i < 20; i++) {
    const f = newFlake(seeded(i + 1), { x: 30, y: 12 });
    assert.equal(f.x, 30); assert.equal(f.y, 12);
    assert.ok(f.pts.length >= 10 && f.pts.length <= 14 && f.pts.length % 2 === 0, 'corners');
    assert.ok(f.s > 0 && f.vy > 0 && f.a > 0 && f.a < 1);
  }
});

test('newFlake: two flakes are not alike', () => {
  const r = seeded(3);
  assert.notDeepEqual(newFlake(r, { x: 0, y: 0 }).pts, newFlake(r, { x: 0, y: 0 }).pts);
});

test('stepFlake: it falls, turns and the wind pushes it aside', () => {
  const f = newFlake(seeded(5), { x: 100, y: 50 });
  const calm = { ...f };
  stepFlake(calm, 0.5, 0);
  assert.ok(calm.y > 50, 'falls');
  assert.notEqual(calm.rot, f.rot, 'turns');
  const windy = { ...f };
  stepFlake(windy, 0.5, 40);
  assert.ok(windy.x > calm.x + 15, 'the wind moves it sideways');
  assert.equal(windy.y, calm.y);
});

test('stepFlake: a flake that was thrown (gravity, sideways speed) follows it', () => {
  const f = { ...newFlake(seeded(9), { x: 0, y: 0 }), vx: 20, vy: 0, g: 16 };
  stepFlake(f, 0.5, 0);
  stepFlake(f, 0.5, 0);
  assert.ok(f.vy > 10 && f.x > 10 && f.y > 0);
});

test('drawFlake: fills one polygon with the given colour and alpha, and restores the canvas', () => {
  const calls = [];
  const g = new Proxy({}, { get: (_, k) => (...a) => calls.push([k, ...a]), set: (_, k, v) => { calls.push(['set', k, v]); return true; } });
  const f = newFlake(seeded(2), { x: 5, y: 6 });
  drawFlake(g, f, '214,209,200', 0.5);
  const names = calls.map((c) => c[0]);
  assert.equal(names[0], 'save'); assert.equal(names.at(-1), 'restore');
  assert.ok(names.includes('fill'));
  assert.deepEqual(calls.find((c) => c[0] === 'set' && c[1] === 'fillStyle')[2], 'rgba(214,209,200,0.5)');
  assert.equal(names.filter((n) => n === 'lineTo').length, f.pts.length / 2 - 1);
});

test('stepFlake: the sway amplitude and rate can be set on the flake (the header tab flakes sway by sin(t*sw)*amp)', () => {
  const f = { ...newFlake(seeded(4), { x: 0, y: 0 }), sw: 3.125, amp: 5, ph: 0, vy: 0, ex: 0, ey: 0 };
  const dt = 0.1;
  stepFlake(f, dt, 0);
  assert.ok(Math.abs(f.x - Math.sin(dt * 3.125) * 5 * dt) < 1e-9);
});

// ---- stirFlake: the pointer moves the air ----
import { stirFlake } from '../static/js/live/ash.js';
const flakeAt = (x, y, extra = {}) => ({ ...newFlake(seeded(11), { x, y }), ex: 0, ey: 0, vr: 0, ...extra });

test('stirFlake: a flake farther than 180 px from the pointer is left alone', () => {
  const f = flakeAt(300, 0), before = { ...f };
  stirFlake(f, { x: 0, y: 0 }, { x: 900, y: 900 }, 0.05);
  assert.deepEqual(f, before);
});

test('stirFlake: a still pointer pushes a near flake away from it', () => {
  const right = flakeAt(40, 0), left = flakeAt(-40, 0), below = flakeAt(0, 40);
  for (const f of [right, left, below]) stirFlake(f, { x: 0, y: 0 }, { x: 0, y: 0 }, 0.05);
  assert.ok(right.ex > 0 && left.ex < 0, 'sideways by the sign of dx');
  assert.ok(below.ey > 0 && Math.abs(below.ex) < 1e-9, 'down when the flake is below');
});

test('stirFlake: a pointer going right carries the flake and spins it, the spin capped at 7', () => {
  const f = flakeAt(0, 100);
  stirFlake(f, { x: 0, y: 100 }, { x: 800, y: 0 }, 0.1);   // d = 0: no push, only the carry
  assert.ok(f.ex > 0, 'carried to the right');
  assert.ok(f.vr > 0);
  const g = flakeAt(0, 100, { vr: 6.99 });
  stirFlake(g, { x: 0, y: 100 }, { x: 1500, y: 0 }, 0.1);
  assert.equal(g.vr, 7);
  const h = flakeAt(0, 100, { vr: -6.99 });
  stirFlake(h, { x: 0, y: 100 }, { x: -1500, y: 0 }, 0.1);
  assert.equal(h.vr, -7);
});
