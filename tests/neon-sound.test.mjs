import { test } from 'node:test';
import assert from 'node:assert/strict';
import { seamLoop, rmsOf, createCrackleGate, createNeonSound } from '../static/js/sound/neon-sound.js';

test('seamLoop: the length, the laid-over start and the untouched middle', () => {
  const sr = 100, d = Float32Array.from({ length: 1000 }, (_, i) => Math.sin(i * 0.37) + 0.1 * i % 1);
  const [o] = seamLoop([d], sr, { from: 2, to: 8, overlap: 1 });
  assert.equal(o.length, (8 - 2 - 1) * sr);
  for (let i = 0; i < 100; i += 7) {
    const a = (i / 100) * Math.PI / 2;
    const want = d[200 + i] * Math.sin(a) + d[200 + 500 + i] * Math.cos(a);
    assert.ok(Math.abs(o[i] - want) < 1e-6, `i=${i}`);
  }
  assert.ok(Math.abs(o[0] - d[700]) < 1e-6, 'starts at the tail');
  for (let i = 100; i < 500; i++) assert.equal(o[i], d[200 + i]);
});

test('seamLoop keeps the channels apart', () => {
  const l = new Float32Array(100).fill(1), r = new Float32Array(100).fill(-1);
  const [a, b] = seamLoop([l, r], 10, { from: 1, to: 9, overlap: 2 });
  assert.equal(a.length, 60);
  assert.ok(a[30] === 1 && b[30] === -1);
});

test('rmsOf of a sine of amplitude 1 is about 0.707', () => {
  const s = Float32Array.from({ length: 4000 }, (_, i) => Math.sin(2 * Math.PI * i / 100));
  assert.ok(Math.abs(rmsOf([s]) - Math.SQRT1_2) < 1e-3);
  assert.equal(rmsOf([]), 0);
});

test('the gate: one part once in 0.9 s, any two no closer than 120 ms', () => {
  const g = createCrackleGate({});
  assert.equal(g('logo-a', 10), true);
  assert.equal(g('logo-a', 10.5), false);
  assert.equal(g('logo-a', 10.9), true);
  assert.equal(g('logo-b', 11.0), false);    // 100 ms after the last one
  assert.equal(g('logo-b', 11.03), true);    // 130 ms
  assert.equal(g('logo-a', 11.1), false);    // 0.2 s after its own
});

function fakeAudio({ live = true } = {}) {
  const a = { plays: [], loops: [], stops: [], live: () => live, play(...x) { a.plays.push(x); return null; },
    loop(name, o) { if (!live) return null; const h = { stopped: false, stop(f) { h.stopped = true; a.stops.push(f); } }; a.loops.push([name, o, h]); return h; } };
  return a;
}

test('crackle(key) plays only through the gate', () => {
  const a = fakeAudio(); let t = 5;
  const n = createNeonSound(a, { now: () => t, rnd: () => 0.5 });
  n.crackle('x');
  assert.equal(a.plays.length, 2);   // two ticks
  t = 5.3; n.crackle('x');
  assert.equal(a.plays.length, 2, 'too soon for the same part');
  t = 6; n.crackle('x');
  assert.equal(a.plays.length, 4);
});

test('hum(true) twice is one loop, hum(false) lets it go in 0.6 s', () => {
  const a = fakeAudio(), n = createNeonSound(a, {});
  n.hum(true); n.hum(true);
  assert.equal(a.loops.length, 1);
  assert.deepEqual(a.loops[0].slice(0, 2), ['neon-hum', { from: 2.7, to: 7.9, overlap: 0.4, rms: 0.03, fadeIn: 0.38 }]);
  n.hum(false);
  assert.deepEqual(a.stops, [0.6]);
  n.hum(true);
  assert.equal(a.loops.length, 2);
});

test('a hum the engine already stopped can start again; sound off starts none', () => {
  const a = fakeAudio(), n = createNeonSound(a, {});
  n.hum(true); a.loops[0][2].stopped = true;
  n.hum(true);
  assert.equal(a.loops.length, 2);
  const off = fakeAudio({ live: false }), m = createNeonSound(off, {});
  m.hum(true); m.hum(false);
  assert.equal(off.loops.length, 0);
});
