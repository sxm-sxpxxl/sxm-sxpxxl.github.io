// A fake Contact page for mounting static/js/pages/contact.js under node --test: listeners, classes, the product
// switch, and records whose bodies (.ki-fold) record every animate() call.
import { afterBoot } from '../../static/js/pages.js';

// ---- a small DOM: listeners, classes, and whatever a module asks a stub for ----
export function el(extra = {}) {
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
    getClientRects: () => [{}], contains: (x) => x === e, remove() { e.removed = true; }, cloneNode: () => el(),
    ...extra,
  };
  e.firstElementChild = extra.firstElementChild || { firstChild: { after() {} } };
  return e;
}

export const PRODUCTS = [{ key: 'ui-line-chart', name: 'UI Line Chart', versions: ['0.9.14'] }, { key: 'ui-factory', name: 'UI Factory', versions: ['1.2.0'] }];

// a record: the row (a button) and its body row, whose .ki-fold measures `height` and logs its motions to `log`
// (the title row's cells log theirs too, as 'cell' and 'cell-finish')
function record(id, prod, sec, log, height) {
  const animated = (target, kind) => (keyframes, options) => {
    let resolve;
    const a = {
      el: target, keyframes, options, finished: new Promise((r) => { resolve = r; }), finishes: 0,
      finish() { a.finishes++; log.push([kind ? `${kind}-finish` : 'finish', a]); resolve(a); },
      end() { resolve(a); }, // the motion runs to its end by itself
    };
    log.push([kind || 'animate', a]);
    return a;
  };
  const fold = el({ scrollHeight: height });
  fold.animate = animated(fold);
  const cells = [el(), el()];
  for (const c of cells) c.animate = animated(c, 'cell');
  const body = el();
  body.querySelector = (q) => (q === '.ki-fold' ? fold : body.stub(q));
  const row = el({ id, cells, nextElementSibling: body, closest: (q) => (q === 'details' ? sec : null) });
  row.dataset.prod = prod;
  row.querySelector = (q) => (q === '.st' ? { classList: ['st', 'investigating'] } : row.stub(q));
  row.click = () => row.fire('click');
  return { row, body, fold, cells };
}

// touch: 'coarse' or 'hover' makes `(pointer: coarse)` or `(hover: none)` match; audio: what the page gets as ctx.audio.
// The Turnstile widget hands out a token through token(); a send goes to `net` (net.calls, net.reply() the answer).
export function contactPage({ hash = '', boot = false, reducedMotion = false, touch = false, audio } = {}) {
  const ids = {
    'p-contact': el(), cfPkg: el({ tagName: 'SELECT' }), 'contact-data': el({ textContent: JSON.stringify(PRODUCTS) }),
    cf: el({ dataset: { sitekey: 'k', endpoint: '/send' }, getBoundingClientRect: () => ({ left: 100, top: 300, right: 740, bottom: 900, width: 640, height: 600 }) }),
    cfMsg: el({ value: '' }), cfDrop: el(), cfUnity: el({ value: '' }), cfWrap: el(), cfDone: el(), cfAgain: el(), cfSendErr: el(),
  };
  const pick = el({ getBoundingClientRect: () => ({ left: 100, top: 240, right: 740, bottom: 280, width: 640, height: 40 }) });
  const named = { '.cf-pick': pick };
  const prodSpans = PRODUCTS.map((p) => { const s = el(); s.dataset.p = p.key; s.click = () => s.fire('click'); return s; });
  const typeSpans = ['bug', 'question', 'suggestion'].map((t) => { const s = el(); s.dataset.t = t; s.click = () => s.fire('click'); return s; });
  typeSpans[0].classList.add('on');
  const sec = el(), log = [];
  // ki-3 belongs to the second product, ki-1 to the first one, shown at mount
  const r3 = record('ki-3-chart-flickers-on-resize', 'ui-factory', sec, log, 240);
  const r1 = record('ki-1-tooltip-flickers', 'ui-line-chart', sec, log, 180);
  const rows = [r1.row, r3.row];
  const lists = { '#cfProd [data-p]': prodSpans, '#cfType [data-t]': typeSpans, '#ki .ki-r, #faq .ki-r': rows, '#ki .ki-r': rows };
  const absent = new Set(['.ki-unfixed', '#kiFixedSec', '#faqList']);
  const root = el();
  root.querySelector = (q) => (absent.has(q) ? null : named[q] || (q.startsWith('#') && ids[q.slice(1)] ? ids[q.slice(1)] : root.stub(q)));
  root.querySelectorAll = (q) => lists[q] || [];
  const html = el(); if (boot) html.classList.add('boot');
  // the document: what contact.js reaches through the `document` global (the glow's layers go into its body)
  const appended = [];
  const body = el({ append: (...xs) => appended.push(...xs) });
  const doc = el({ documentElement: html, body, hidden: false, createElement: (t) => el({ tagName: t.toUpperCase() }), createElementNS: (ns, t) => el({ tagName: t }) });
  // the frame queue and the clock: frames(ms, n) runs n frames, ms apart
  let clock = 0, frameId = 0;
  const queued = new Map();
  const frames = (ms = 16, n = 1) => {
    for (let i = 0; i < n; i++) { clock += ms; const due = [...queued.values()]; queued.clear(); due.forEach((fn) => fn(clock)); }
  };
  const synced = [], replaced = [];
  const uses = [];
  const live = { use: (sc) => uses.push(sc), canvas: () => ({}), dpr: 1 };
  const ctx = { params: new URLSearchParams(''), hash, reducedMotion, boot, live, audio, sync: (h) => synced.push(h), now: () => clock, afterBoot: (fn) => afterBoot(doc, fn) };
  const ts = { opts: null };
  const net = { calls: [], reply: () => ({ status: 200, json: async () => ({ ok: true }) }) };
  const globals = {
    document: doc,
    window: { turnstile: { render: (where, o) => { ts.opts = o; return 1; }, reset() {}, remove() {} }, scrollX: 0, scrollY: 0, innerWidth: 1200, innerHeight: 800, getComputedStyle: () => ({ borderRadius: '6px' }) },
    fetch: async (url, o) => { net.calls.push([url, o]); return net.reply(); },
    requestAnimationFrame: (fn) => { queued.set(++frameId, fn); return frameId; },
    cancelAnimationFrame: (id) => queued.delete(id),
    matchMedia: (q) => ({ matches: (q === '(pointer: coarse)' && touch === 'coarse') || (q === '(hover: none)' && touch === 'hover') }),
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
  return {
    root, doc, html, row: r3.row, body: r3.body, fold: r3.fold, first: r1, sec, log,
    cf: ids.cf, msg: ids.cfMsg, page: ids['p-contact'], prodSpans, typeSpans, ctx, synced, replaced, uses, restore,
    appended, frames, pending: () => queued.size,
    pick, wrap: ids.cfWrap, done: ids.cfDone, again: ids.cfAgain, sendErr: ids.cfSendErr, net,
    token: (t = 'tok') => ts.opts.callback(t),
  };
}

// inject: mount()'s third argument (animate, wait, envelopeSound)
export async function mountedContact(opts = {}) {
  const s = contactPage(opts);
  const mod = await import('../../static/js/pages/contact.js');
  mod.mount(s.root, s.ctx, opts.inject);
  s.unmount = () => { mod.unmount(); s.restore(); };
  return s;
}
