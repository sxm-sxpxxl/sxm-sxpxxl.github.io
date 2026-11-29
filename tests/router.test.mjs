import { test } from 'node:test';
import assert from 'node:assert/strict';
import { routeOf, createRouter } from '../static/js/router.js';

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
