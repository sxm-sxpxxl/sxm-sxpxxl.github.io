import { test } from 'node:test';
import assert from 'node:assert/strict';
import { wrapIndex, sideOf, slidePlan, neighbours, readyWithin } from '../static/js/carousel.js';

test('carousel sides', () => {
  assert.equal(wrapIndex(-1, 7), 6); assert.equal(wrapIndex(7, 7), 0);
  assert.equal(sideOf(6, 0, 1), 1); assert.equal(sideOf(0, 6, -1), -1); assert.equal(sideOf(1, 5), 1); assert.equal(sideOf(5, 2), -1);
});

test('slidePlan: the new frame drifts in 48 px from its side and fades in, the old one leaves the other way and fades, 0.32 s', () => {
  const { enter, leave } = slidePlan(1, false);
  assert.equal(enter.options.duration, 320); assert.equal(leave.options.duration, 320);
  assert.deepEqual(enter.keyframes, [{ transform: 'translateX(48px)', opacity: 0 }, { transform: 'none', opacity: 1 }]);
  assert.deepEqual(leave.keyframes, [{ transform: 'none', opacity: 1 }, { transform: 'translateX(-48px)', opacity: 0 }]);
  const back = slidePlan(-1, false);
  assert.equal(back.enter.keyframes[0].transform, 'translateX(-48px)');
  assert.equal(back.leave.keyframes[1].transform, 'translateX(48px)');
});
test('slidePlan: reduced motion only dissolves', () => {
  const { enter, leave } = slidePlan(1, true);
  for (const p of [enter, leave]) for (const k of p.keyframes) assert.deepEqual(Object.keys(k), ['opacity']);
  assert.equal(enter.keyframes[0].opacity, 0); assert.equal(leave.keyframes[1].opacity, 0);
});
test('neighbours: both sides, round the ends', () => {
  assert.deepEqual(neighbours(3, 7), [2, 4]); assert.deepEqual(neighbours(0, 7), [6, 1]); assert.deepEqual(neighbours(6, 7), [5, 0]);
});
test('readyWithin: decoded first, or the time, whichever comes first; a broken frame still answers', async () => {
  const now = Date.now();
  await readyWithin({ decode: () => Promise.resolve() }, 5000);
  assert.ok(Date.now() - now < 1000, 'a decoded frame does not wait');
  const t = Date.now();
  await readyWithin({ decode: () => new Promise(() => {}) }, 40);
  assert.ok(Date.now() - t >= 30, 'a slow frame waits for the limit');
  await readyWithin({ decode: () => Promise.reject(new Error('broken')) }, 5000);
  await readyWithin({ decode: () => { throw new Error('sync'); } }, 5000);
});
