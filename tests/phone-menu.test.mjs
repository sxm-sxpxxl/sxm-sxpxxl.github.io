import { test } from 'node:test';
import assert from 'node:assert/strict';
import { neighbours, stripLayout } from '../static/js/phone-menu.js';
import { TABS } from '../static/js/router.js';
import { readOut } from './helpers/site.mjs';

test('three around: the circle closes at both ends', () => {
  assert.deepEqual(neighbours(TABS, 'about'), { prev: 'contact', cur: 'about', next: 'sxm' });
  assert.deepEqual(neighbours(TABS, 'contact'), { prev: 'metta', cur: 'contact', next: 'about' });
  assert.deepEqual(neighbours(TABS, 'etudes'), { prev: 'sxm', cur: 'etudes', next: 'metta' });
});

test('the current tab sits between its neighbours with equal gaps', () => {
  const w = { prev: 60, cur: 90, next: 70 }, x = stripLayout(w, 340);
  assert.equal(x.prevX, 0); assert.equal(x.nextX, 340 - 70);
  assert.equal(x.curX - (x.prevX + w.prev), x.nextX - (x.curX + w.cur));
});

test('the narrow layouts are media queries of the built stylesheet', () => {
  const css = readOut('main.css');
  assert.match(css, /@media \(max-width: 700px\)/);
  assert.match(css, /@media \(min-width: 701px\) and \(max-width: 880px\)/);
  assert.match(css, /@media \(max-height: 500px\)/);
  assert.doesNotMatch(css, /@container/);
});
