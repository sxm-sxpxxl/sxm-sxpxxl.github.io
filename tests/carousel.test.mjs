import { test } from 'node:test';
import assert from 'node:assert/strict';
import { wrapIndex, sideOf } from '../static/js/carousel.js';

test('carousel sides', () => {
  assert.equal(wrapIndex(-1, 7), 6); assert.equal(wrapIndex(7, 7), 0);
  assert.equal(sideOf(6, 0, 1), 1); assert.equal(sideOf(0, 6, -1), -1); assert.equal(sideOf(1, 5), 1); assert.equal(sideOf(5, 2), -1);
});
