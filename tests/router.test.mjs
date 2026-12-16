import { test } from 'node:test';
import assert from 'node:assert/strict';
import { routeOf, createRouter, isOpenTabClick } from '../static/js/router.js';

const O = 'https://sxm-sxpxxl.github.io';

test('routeOf maps addresses to tabs', () => {
  assert.deepEqual(routeOf('/', O), { tab: 'sxm', path: '/', search: '', hash: '' });
  assert.equal(routeOf('/about', O).path, '/about/');
  assert.equal(routeOf('/metta-corpse/', O).tab, 'metta');
  assert.deepEqual(routeOf('/contact/?product=ui-factory#ki-3-x', O), { tab: 'contact', path: '/contact/', search: '?product=ui-factory', hash: '#ki-3-x' });
  assert.equal(routeOf('https://github.com/x', O), null);
  assert.equal(routeOf('/fonts/geologica/OFL.txt', O), null);
  assert.equal(routeOf('/main.css', O), null);
});

test('the last navigation wins', async () => {
  const rendered = [];
  const fetchPage = (path, signal) => new Promise((res, rej) => {
    const t = setTimeout(() => res({ tab: routeOf(path, O).tab, title: path, html: path }), path === '/about/' ? 50 : 5);
    signal.addEventListener('abort', () => { clearTimeout(t); rej(new DOMException('aborted', 'AbortError')); });
  });
  const r = createRouter({ origin: O, fetchPage, render: (p) => rendered.push(p.title) });
  const a = r.go(O + '/about/'), b = r.go(O + '/etudes/');
  assert.deepEqual(await Promise.all([a, b]), [false, true]);
  assert.deepEqual(rendered, ['/etudes/']);
});

test('back and forward render without a new history entry', async () => {
  const calls = [];
  const r = createRouter({ origin: O, fetchPage: async (path) => ({ tab: routeOf(path, O).tab, title: path, html: '' }),
    render: (page, route, opts) => calls.push([route.tab, opts.push]) });
  await r.go(O + '/contact/?product=ui-factory#ki-3-x'); await r.go(O + '/', { push: false });
  assert.deepEqual(calls, [['contact', true], ['sxm', false]]);
});

function recorder(start) {
  const log = { fetched: [], rendered: [], same: [] };
  const router = createRouter({
    origin: O, current: O + start,
    fetchPage: async (path) => { log.fetched.push(path); return { tab: routeOf(path, O).tab, title: path, html: '' }; },
    render: (p, route) => log.rendered.push(route.path),
    onSamePage: (route, opts) => log.same.push([route.hash, opts.push]),
  });
  return { router, log };
}

test('a hash on the open page scrolls in place and does not fetch', async () => {
  const { router, log } = recorder('/contact/?product=ui-factory');
  assert.equal(await router.go(O + '/contact/?product=ui-factory#ki-3-x'), true);
  assert.deepEqual(log.fetched, []);
  assert.deepEqual(log.rendered, []);
  assert.deepEqual(log.same, [['#ki-3-x', true]]);
  // the same anchor again: no new history entry; back to it: scroll only
  await router.go(O + '/contact/?product=ui-factory#ki-3-x');
  await router.go(O + '/contact/?product=ui-factory#faq-1-a', { push: false });
  assert.deepEqual(log.same, [['#ki-3-x', true], ['#ki-3-x', false], ['#faq-1-a', false]]);
  assert.deepEqual(log.fetched, []);
});

test('the open tab itself is silent', async () => {
  const { router, log } = recorder('/contact/?product=ui-factory');
  assert.equal(await router.go(O + '/contact/?product=ui-factory'), true);
  assert.deepEqual([log.fetched, log.rendered, log.same], [[], [], []]);
});

test('a different search on the same tab still fetches', async () => {
  const { router, log } = recorder('/contact/');
  await router.go(O + '/contact/?product=ui-factory');
  assert.deepEqual(log.fetched, ['/contact/?product=ui-factory']);
  assert.deepEqual(log.rendered, ['/contact/']);
});

test('the route follows renders, so the new page counts as open', async () => {
  const { router, log } = recorder('/');
  await router.go(O + '/about/');
  await router.go(O + '/about/#team');
  assert.deepEqual(log.fetched, ['/about/']);
  assert.deepEqual(log.same, [['#team', true]]);
});

test('the first page mounts once even if a tab is clicked before its module loads', async () => {
  const { createMounter } = await import('../static/js/pages.js');
  const log = [];
  const gates = {};
  const mod = (tab) => ({ mount: () => log.push('mount ' + tab), unmount: () => log.push('unmount ' + tab) });
  const load = (tab) => new Promise((res) => { gates[tab] = () => res(mod(tab)); });
  const m = createMounter({ load, root: {}, context: () => ({}) });
  const first = m.show({ tab: 'sxm' });       // initial import still loading
  m.release();                                // the router starts rendering another tab
  const next = m.show({ tab: 'about' });
  gates.about(); await next;                  // the navigation finishes first
  gates.sxm(); await first;                   // the stale initial import resolves late
  assert.deepEqual(log, ['mount about']);
  m.release();
  assert.deepEqual(log, ['mount about', 'unmount about']);
});

test('a click on the open header tab without a hash is silent, the others navigate', () => {
  assert.equal(isOpenTabClick('contact', 'contact', '/contact/', O), true);
  assert.equal(isOpenTabClick('contact', 'contact', '/contact/#cfMsg', O), false);
  assert.equal(isOpenTabClick('about', 'contact', '/about/', O), false);
  assert.equal(isOpenTabClick('sxm', 'sxm', '/', O), true);
  assert.equal(isOpenTabClick('contact', 'contact', 'https://elsewhere.test/contact/', O), false);
});

test('sync(href): an address changed in place becomes the current one', async () => {
  const { router, log } = recorder('/');
  router.sync(O + '/#ui-factory');
  await router.go(O + '/#ui-factory');   // same as now: not a change of hash
  assert.deepEqual(log.same, [['#ui-factory', false]]);
  router.sync(O + '/elsewhere/');        // not a page of this site: ignored
  await router.go(O + '/#x');
  assert.deepEqual(log.fetched, []);
});
