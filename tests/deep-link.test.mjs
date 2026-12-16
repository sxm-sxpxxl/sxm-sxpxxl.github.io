import { test } from 'node:test';
import assert from 'node:assert/strict';
import { landAfterBoot, makeContext } from '../static/js/pages.js';

// ---- a small DOM: listeners, classes, and whatever a module asks a stub for ----
function el(extra = {}) {
  const L = {}, classes = new Set(), attrs = {}, kids = new Map();
  const e = {
    tagName: 'DIV', id: '', dataset: {}, style: {}, textContent: '', isConnected: true,
    classList: { add: (...c) => c.forEach((x) => classes.add(x)), remove: (...c) => c.forEach((x) => classes.delete(x)), contains: (c) => classes.has(c),
      toggle(c, f) { if (f === undefined ? !classes.has(c) : f) classes.add(c); else classes.delete(c); } },
    setAttribute: (k, v) => { attrs[k] = String(v); }, removeAttribute: (k) => { delete attrs[k]; }, getAttribute: (k) => attrs[k],
    addEventListener: (t, fn) => (L[t] ||= []).push(fn), removeEventListener: (t, fn) => { L[t] = (L[t] || []).filter((f) => f !== fn); },
    dispatchEvent(ev) { (L[ev.type] || []).slice().forEach((fn) => fn(ev)); return !ev.defaultPrevented; },
    fire: (t, ev = {}) => (L[t] || []).slice().forEach((fn) => fn({ type: t, preventDefault() {}, ...ev })),
    listeners: () => Object.values(L).flat().length,
    stub: (q) => { if (!kids.has(q)) kids.set(q, el()); return kids.get(q); },
    querySelector: (q) => e.stub(q), querySelectorAll: () => [], closest: (q) => e.stub('closest ' + q),
    append() {}, replaceChildren() {}, replaceWith() {}, after() {}, focus(o) { e.focused = o || {}; },
    scrollIntoView(o) { e.scrolls.push(o); }, scrolls: [],
    getBoundingClientRect: () => ({ left: 0, top: 0, right: 0, width: 0, height: 0 }),
    ...extra,
  };
  e.firstElementChild = extra.firstElementChild || { firstChild: { after() {} } };
  return e;
}

const PRODUCTS = [{ key: 'ui-line-chart', name: 'UI Line Chart', versions: ['0.9.14'] }, { key: 'ui-factory', name: 'UI Factory', versions: ['1.2.0'] }];

function contactPage({ hash = '', boot = false, reducedMotion = false } = {}) {
  const ids = {
    'p-contact': el(), cfPkg: el({ tagName: 'SELECT' }), 'contact-data': el({ textContent: JSON.stringify(PRODUCTS) }),
    cf: el({ dataset: { sitekey: 'k', endpoint: '/send' } }), cfMsg: el(), cfDrop: el(),
  };
  const prodSpans = PRODUCTS.map((p) => { const s = el(); s.dataset.p = p.key; s.click = () => s.fire('click'); return s; });
  const typeSpans = ['bug', 'question', 'suggestion'].map((t) => { const s = el(); s.dataset.t = t; return s; });
  typeSpans[0].classList.add('on');
  const sec = el();
  const row = el({ id: 'ki-3-chart-flickers-on-resize', nextElementSibling: el(), closest: (q) => (q === 'details' ? sec : null) });
  row.dataset.prod = 'ui-factory';
  row.querySelector = (q) => (q === '.st' ? { classList: ['st', 'investigating'] } : row.stub(q));
  const lists = { '#cfProd [data-p]': prodSpans, '#cfType [data-t]': typeSpans, '#ki .ki-r, #faq .ki-r': [row], '#ki .ki-r': [row] };
  const absent = new Set(['.ki-unfixed', '#kiFixedSec', '#faqList']);
  const root = el();
  root.querySelector = (q) => (absent.has(q) ? null : q.startsWith('#') && ids[q.slice(1)] ? ids[q.slice(1)] : root.stub(q));
  root.querySelectorAll = (q) => lists[q] || [];
  const html = el(); if (boot) html.classList.add('boot');
  const doc = el({ documentElement: html });
  const synced = [], replaced = [];
  const uses = [];
  const live = { use: (sc) => uses.push(sc), canvas: () => ({}), dpr: 1 };
  const ctx = { params: new URLSearchParams(''), hash, reducedMotion, boot, live, sync: (h) => synced.push(h) };
  const globals = {
    document: { createElement: (t) => el({ tagName: t.toUpperCase() }) },
    window: { turnstile: { render: () => 1, reset() {}, remove() {} } },
    location: { href: 'https://site.test/contact/', origin: 'https://site.test' },
    history: { state: 's', replaceState: (...a) => replaced.push(a) },
  };
  const saved = {};
  for (const [k, v] of Object.entries(globals)) {
    saved[k] = Object.getOwnPropertyDescriptor(globalThis, k);
    Object.defineProperty(globalThis, k, { value: v, configurable: true, writable: true });
  }
  const restore = () => {
    for (const [k, d] of Object.entries(saved)) { if (d) Object.defineProperty(globalThis, k, d); else delete globalThis[k]; }
  };
  return { root, doc, html, row, sec, cf: ids.cf, msg: ids.cfMsg, page: ids['p-contact'], prodSpans, ctx, synced, replaced, uses, restore };
}

async function mounted(opts) {
  const s = contactPage(opts);
  const mod = await import('../static/js/pages/contact.js');
  mod.mount(s.root, s.ctx);
  s.unmount = () => { mod.unmount(); s.restore(); };
  return s;
}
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

test('app.js lands the first route after the boot through landAfterBoot, and the sxm tab no longer listens for bootend itself', async () => {
  const { readFileSync } = await import('node:fs');
  const app = readFileSync('static/js/app.js', 'utf8');
  assert.match(app, /landAfterBoot\(\{ doc: document, page, route: first, scroll: scrollToHash/);
  for (const f of ['static/js/pages/sxm.js', 'static/js/pages/contact.js']) assert.doesNotMatch(readFileSync(f, 'utf8'), /bootend/, f);
});
