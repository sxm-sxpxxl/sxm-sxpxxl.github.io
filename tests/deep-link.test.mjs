import { test } from 'node:test';
import assert from 'node:assert/strict';
import { landAfterBoot, makeContext } from '../static/js/pages.js';
import { safeHash } from '../static/js/router.js';
import { el, mountedContact } from './helpers/fake-contact.mjs';

const mounted = mountedContact;

// what app.js does after the first mount
const land = (s, hash, scroll = () => s.fallback.push(hash)) => {
  s.fallback = [];
  return landAfterBoot({ doc: s.doc, page: s.root, route: { hash }, scroll });
};

test('contact under the boot screen: a record link opens its product and record at mount and scrolls to it only when the boot ends', async () => {
  for (const reducedMotion of [false, true]) {
    const hash = '#ki-3-chart-flickers-on-resize';
    const s = await mounted({ hash, boot: true, reducedMotion });
    try {
      assert.ok(s.row.classList.contains('open'), 'the record is open at once');
      assert.equal(s.sec.open, true);
      assert.equal(s.page.dataset.product, 'ui-factory');
      assert.deepEqual(s.row.scrolls, [], 'no scroll under the pin');
      land(s, hash);
      s.html.classList.remove('boot');
      s.doc.fire('bootend');
      assert.deepEqual(s.row.scrolls, [{ behavior: reducedMotion ? 'auto' : 'smooth', block: 'start' }]);
      assert.deepEqual(s.fallback, [], 'the module took the hash');
      s.doc.fire('bootend');
      assert.equal(s.row.scrolls.length, 1, 'once');
    } finally { s.unmount(); }
  }
});

test('contact under the boot screen: "Write to me" (#cfMsg) focuses the field at mount and brings the form to the middle when the boot ends', async () => {
  const s = await mounted({ hash: '#cfMsg', boot: true });
  try {
    assert.deepEqual(s.msg.focused, { preventScroll: true });
    assert.deepEqual(s.cf.scrolls, []);
    land(s, '#cfMsg');
    s.doc.fire('bootend');
    assert.deepEqual(s.cf.scrolls, [{ behavior: 'smooth', block: 'center' }]);
    assert.deepEqual(s.fallback, []);
  } finally { s.unmount(); }
});

test('contact without a boot: the record and #cfMsg are scrolled to at mount, as before', async () => {
  const a = await mounted({ hash: '#ki-3' });
  try { assert.deepEqual(a.row.scrolls, [{ behavior: 'auto', block: 'start' }]); } finally { a.unmount(); }
  const b = await mounted({ hash: '#cfMsg' });
  try { assert.deepEqual(b.cf.scrolls, [{ behavior: 'smooth', block: 'center' }]); } finally { b.unmount(); }
});

test('contact: a record link keeps the focus off the message field, at mount, through the router and after the boot, as before', async () => {
  for (const hash of ['#ki-3-chart-flickers-on-resize', '#ki-3', '#faq-7-how-do-i']) {
    const a = await mounted({ hash });   // a full load without a boot, or an arrival through the router
    try { assert.equal(a.msg.focused, undefined, hash); } finally { a.unmount(); }
    const b = await mounted({ hash, boot: true });
    try {
      land(b, hash);
      b.html.classList.remove('boot');
      b.doc.fire('bootend');
      assert.equal(b.msg.focused, undefined, `${hash} under the boot`);
    } finally { b.unmount(); }
  }
});

test('contact: "Write to me" (#cfMsg) and a plain visit still put the cursor in the message field', async () => {
  for (const hash of ['#cfMsg', '', '#about']) {
    const s = await mounted({ hash });
    try { assert.deepEqual(s.msg.focused, { preventScroll: true }, hash || 'plain'); } finally { s.unmount(); }
  }
});

test('contact on a touch screen: "Write to me" (#cfMsg) still takes the field, a plain visit leaves the keyboard down', async () => {
  const w = await mounted({ hash: '#cfMsg', touch: 'coarse' });
  try { assert.deepEqual(w.msg.focused, { preventScroll: true }, 'the link was asked for'); } finally { w.unmount(); }
  for (const hash of ['', '#about']) {
    const p = await mounted({ hash, touch: 'coarse' });
    try { assert.equal(p.msg.focused, undefined, hash || 'plain'); } finally { p.unmount(); }
  }
});

test('contact: a product switch, by click or by a record link, tells the router the new address through ctx.sync', async () => {
  const s = await mounted();
  try {
    s.prodSpans[1].fire('click');
    assert.equal(s.synced.length, 1);
    assert.equal(new URL(s.synced[0]).searchParams.get('product'), 'ui-factory');
    assert.equal(s.replaced.length, 1);
    assert.equal(String(s.replaced[0][2]), s.synced[0], 'the same address as history');
    s.prodSpans[1].fire('click');
    assert.equal(s.synced.length, 1, 'the product shown: nothing');
  } finally { s.unmount(); }
  const r = await mounted({ hash: '#ki-3' });
  try { assert.equal(new URL(r.synced.at(-1)).searchParams.get('product'), 'ui-factory'); } finally { r.unmount(); }
});

test('contact: mount hands the live background a still scene, unmount takes it back', async () => {
  const s = await mounted();
  try {
    assert.equal(s.uses.length, 1);
    assert.equal(s.uses[0].still, true);
    assert.equal(typeof s.uses[0].draw, 'function');
  } finally { s.unmount(); }
  assert.equal(s.uses.length, 2);
  assert.equal(s.uses.at(-1), null);
});

// ---- landAfterBoot alone ----
function bare({ boot = true, cancel = false } = {}) {
  const html = el(); if (boot) html.classList.add('boot');
  const doc = el({ documentElement: html }), page = el(), seen = [], scrolled = [];
  page.addEventListener('samepage', (e) => { seen.push(e.detail.route.hash); if (cancel) e.preventDefault(); });
  return { doc, page, seen, scrolled, scroll: (h) => scrolled.push(h) };
}

test('landAfterBoot: when the boot ends, the hash goes to the page as samepage, else to the element with that id', () => {
  const a = bare();
  landAfterBoot({ doc: a.doc, page: a.page, route: { hash: '#about-me' }, scroll: a.scroll });
  assert.deepEqual(a.seen, []);
  a.doc.fire('bootend');
  assert.deepEqual(a.seen, ['#about-me']);
  assert.deepEqual(a.scrolled, ['#about-me'], 'nobody took it: the plain id scroll');
  a.doc.fire('bootend');
  assert.equal(a.seen.length, 1, 'once');
  const b = bare({ cancel: true });
  landAfterBoot({ doc: b.doc, page: b.page, route: { hash: '#ui-factory' }, scroll: b.scroll });
  b.doc.fire('bootend');
  assert.deepEqual(b.seen, ['#ui-factory']);
  assert.deepEqual(b.scrolled, [], 'the module took it');
});

test('landAfterBoot: nothing without a hash, without a boot, after the visitor has gone elsewhere, or once forgotten', () => {
  for (const hash of ['', '#']) {
    const a = bare();
    landAfterBoot({ doc: a.doc, page: a.page, route: { hash }, scroll: a.scroll });
    assert.equal(a.doc.listeners(), 0, 'no hash: the page stays at the top');
  }
  const b = bare({ boot: false });
  landAfterBoot({ doc: b.doc, page: b.page, route: { hash: '#x' }, scroll: b.scroll });
  assert.equal(b.doc.listeners(), 0, 'no boot: the module has scrolled itself');
  const c = bare();
  landAfterBoot({ doc: c.doc, page: c.page, route: { hash: '#x' }, scroll: c.scroll, still: () => false });
  c.doc.fire('bootend');
  assert.deepEqual(c.seen, []); assert.deepEqual(c.scrolled, []);
  assert.equal(c.doc.listeners(), 0);
  const d = bare();
  const forget = landAfterBoot({ doc: d.doc, page: d.page, route: { hash: '#x' }, scroll: d.scroll });
  forget();
  assert.equal(d.doc.listeners(), 0);
});

test('makeContext: boot says whether the module mounts under the boot screen', () => {
  const win = (boot) => ({
    matchMedia: () => ({ matches: false }), performance: { now: () => 0 },
    document: { documentElement: { classList: { contains: (c) => boot && c === 'boot' } } },
  });
  assert.equal(makeContext(win(true), { search: '', hash: '#x' }).boot, true);
  assert.equal(makeContext(win(false), { search: '', hash: '#x' }).boot, false);
});

test('safeHash: a bad percent sequence gives null instead of throwing, a good hash its id', () => {
  assert.equal(safeHash('#%E0%A4%A'), null);
  assert.equal(safeHash('#cfMsg'), 'cfMsg');
  assert.equal(safeHash('#a%20b'), 'a b');
  assert.equal(safeHash(''), null);
  assert.equal(safeHash('#'), null);
});
