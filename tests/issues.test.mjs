import { test } from 'node:test';
import assert from 'node:assert/strict';
import { anchorOf, parseDeepLink, countsFor } from '../static/js/contact/issues.js';

test('anchors survive a title change', () => {
  assert.equal(anchorOf('ki', 12, 'chart-flickers-on-resize'), 'ki-12-chart-flickers-on-resize');
  assert.equal(anchorOf('faq', 7, 'how'), 'faq-7-how');
  assert.deepEqual(parseDeepLink('#ki-12-anything-else'), { kind: 'ki', id: 12 });
  assert.deepEqual(parseDeepLink('#faq-7'), { kind: 'faq', id: 7 });
  assert.equal(parseDeepLink('#ki-x'), null); assert.equal(parseDeepLink(''), null);
});

test('deep links that name no record are ignored', () => {
  for (const h of ['#', '#ki', '#faq', '#kiosk-3', '#ki-', '#about', '#ki-3x', '#KI-3']) assert.equal(parseDeepLink(h), null, h);
  assert.deepEqual(parseDeepLink('ki-3-x'), { kind: 'ki', id: 3 }); // the leading # is optional
  assert.deepEqual(parseDeepLink('#ki-3-caf%C3%A9'), { kind: 'ki', id: 3 });
});

test('counts per product', () => {
  const items = [{ product: 'a', status: 'planned' }, { product: 'a', status: 'fixed' }, { product: 'b', status: 'wontfix' }];
  assert.deepEqual(countsFor(items, 'a'), { open: 1, fixed: 1 }); assert.deepEqual(countsFor(items, 'b'), { open: 1, fixed: 0 });
  assert.deepEqual(countsFor(items, 'c'), { open: 0, fixed: 0 });
});

test('listParts: the empty list is one line, no section and no header', async () => {
  const { listParts } = await import('../static/js/contact/issues.js');
  assert.deepEqual(listParts({ open: 2, fixed: 1 }, 3), { openSec: true, openNone: false, openText: 'No open issues for this product.', fixedSec: true, faqTable: true, faqNone: false });
  assert.deepEqual(listParts({ open: 0, fixed: 1 }, 0), { openSec: false, openNone: true, openText: 'No open issues for this product.', fixedSec: true, faqTable: false, faqNone: true });
  assert.deepEqual(listParts({ open: 0, fixed: 0 }, 1), { openSec: false, openNone: true, openText: 'Nothing here for this product.', fixedSec: false, faqTable: true, faqNone: false });
  assert.deepEqual(listParts({ open: 1, fixed: 0 }, 0), { openSec: true, openNone: false, openText: 'Nothing here for this product.', fixedSec: false, faqTable: false, faqNone: true });
});
