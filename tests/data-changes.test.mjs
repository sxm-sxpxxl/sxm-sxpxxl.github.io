import { test } from 'node:test';
import assert from 'node:assert/strict';
import { diffData, commentBody, MAX_COMMENT } from '../tools/data/changes.mjs';
import { run } from '../tools/data/notify.mjs';

const ki = (o = {}) => ({ id: 3, slug: 's', product: 'ui-factory', title: 'T', line: 'L', status: 'planned',
  version: '7.0.1', affects: 'all', reported: '2026-01-01', fix: 'planned for 7.0.2', body_html: '<p>a</p>', ...o });
const faq = (o = {}) => ({ id: 1, slug: 'q', product: 'ui-factory', question: 'Q?', answer_html: '<p>A</p>', ...o });
const prod = (o = {}) => ({ version: '7.0.2', versions: ['7.0.2', '7.0.1'], unity: '2022.3+', price: 'free', asset_store_url: '', ...o });
const data = (o = {}) => ({
  ki: { items: [ki()] }, faq: { items: [faq()] },
  live: { products: { 'ui-factory': prod(), 'ui-line-chart': prod({ price: '$19.99' }) } }, ...o,
});
const names = { 'ui-factory': 'UI Factory', 'ui-line-chart': 'UI Line Chart' };
const d = (a, b) => diffData(a, b, { names });

test('first run and no change', () => {
  assert.deepEqual(d(null, data()), ['first build with live data']);
  assert.deepEqual(d(data(), data()), []);
});

test('known issues added, removed, changed', () => {
  const next = data({ ki: { items: [ki(), ki({ id: 5, title: 'New', status: 'wontfix' })] } });
  assert.deepEqual(d(data(), next), ['KI-5 added: “New” (UI Factory, Won\'t fix)']);
  assert.deepEqual(d(next, data()), ['KI-5 removed: “New”']);
  const unknown = data({ ki: { items: [ki({ id: 6, title: 'X', product: 'zzz', status: 'investigating' })] } });
  assert.deepEqual(d(data({ ki: { items: [] } }), unknown), ['KI-6 added: “X” (zzz, Investigating)']);
  const ch = (o) => d(data(), data({ ki: { items: [ki(o)] } }));
  assert.deepEqual(ch({ status: 'fixed' }), ['KI-3: status Planned → Fixed']);
  assert.deepEqual(ch({ fix: 'in 7.0.2' }), ['KI-3: fix planned for 7.0.2 → in 7.0.2']);
  assert.deepEqual(ch({ title: 'U' }), ['KI-3: title “T” → “U”']);
  assert.deepEqual(ch({ body_html: '<p>b</p>' }), ['KI-3: text changed']);
  assert.deepEqual(ch({ affects: 'x' }), ['KI-3: affects all → x']);
  assert.deepEqual(ch({ version: '7.0.3' }), ['KI-3: version 7.0.1 → 7.0.3']);
  assert.deepEqual(ch({ line: 'M' }), ['KI-3: line L → M']);
  assert.deepEqual(ch({ reported: '2026-02-02' }), ['KI-3: reported 2026-01-01 → 2026-02-02']);
  assert.deepEqual(ch({ slug: 'other' }), []);
});

test('faq', () => {
  const ch = (items) => d(data(), data({ faq: { items } }));
  assert.deepEqual(ch([faq(), faq({ id: 2, question: 'Two?' })]), ['FAQ 2 added: “Two?”']);
  assert.deepEqual(ch([]), ['FAQ 1 removed: “Q?”']);
  assert.deepEqual(ch([faq({ question: 'R?' })]), ['FAQ 1: question “Q?” → “R?”']);
  assert.deepEqual(ch([faq({ answer_html: '<p>B</p>' })]), ['FAQ 1: answer changed']);
});

test('products', () => {
  const ch = (key, o) => {
    const next = data();
    next.live.products[key] = { ...next.live.products[key], ...o };
    return d(data(), next);
  };
  assert.deepEqual(ch('ui-factory', { version: '7.0.3', versions: ['7.0.3', '7.0.2', '7.0.1'] }),
    ['UI Factory version 7.0.2 → 7.0.3']);
  assert.deepEqual(ch('ui-factory', { versions: ['7.0.2', '7.0.1', '7.0.0'] }), ['UI Factory versions list grew']);
  assert.deepEqual(ch('ui-factory', { unity: '6.0+' }), ['UI Factory Unity 2022.3+ → 6.0+']);
  assert.deepEqual(ch('ui-line-chart', { price: '$24.99' }), ['UI Line Chart price $19.99 → $24.99']);
  assert.deepEqual(ch('ui-line-chart', { asset_store_url: 'https://s/x' }), ['UI Line Chart Asset Store link added: https://s/x']);
  const withLink = data(); withLink.live.products['ui-factory'].asset_store_url = 'https://s/a';
  const other = data(); other.live.products['ui-factory'].asset_store_url = 'https://s/b';
  assert.deepEqual(d(withLink, other), ['UI Factory Asset Store link changed: https://s/a → https://s/b']);
  assert.deepEqual(d(withLink, data()), ['UI Factory Asset Store link removed']);
});

test('mentions and references in Notion text are neutralised', () => {
  const out = d(data(), data({ ki: { items: [ki({ title: 'ping @bob see o/r#12' })] } }));
  assert.ok(out[0].includes('@\u200dbob') && out[0].includes('\u200d#12'));
  assert.ok(!/@(?!\u200d)/.test(out[0]) && !/(?<!\u200d)#/.test(out[0]));
});

test('a record moved to another product and a versions list that only changed', () => {
  assert.deepEqual(d(data(), data({ ki: { items: [ki({ product: 'ui-line-chart' })] } })),
    ['KI-3: product UI Factory → UI Line Chart']);
  const next = data(); next.live.products['ui-factory'].versions = ['7.0.2'];
  assert.deepEqual(d(data(), next), ['UI Factory versions list changed']);
});

test('a long comment is cut on a whole line and says how many were dropped', () => {
  const lines = Array.from({ length: 3000 }, (_, i) => `KI-${i}: text changed${'x'.repeat(30)}`);
  const body = commentBody({ lines, event: 'notion', sha: '', runUrl: 'https://r/1' });
  assert.ok(body.length <= MAX_COMMENT);
  assert.match(body, /- …and \d+ more changes\n/);
  assert.ok(body.trimEnd().endsWith('Run: https://r/1'));
  assert.ok(body.includes('- KI-0: text changed'));
});

test('commentBody per event', () => {
  const base = { lines: ['KI-1: text changed'], sha: 'abcdef1234567', runUrl: 'https://r/1' };
  const head = (event) => commentBody({ ...base, event }).split('\n')[0];
  assert.equal(head('notion'), '**Site rebuilt** — Notion edit');
  assert.equal(head('package-tag'), '**Site rebuilt** — new package tag');
  assert.equal(head('timer'), '**Site rebuilt** — daily check');
  assert.equal(head('workflow_dispatch'), '**Site rebuilt** — button');
  assert.equal(head('push'), '**Site rebuilt** — code change (abcdef1)');
  const body = commentBody({ ...base, event: 'notion' });
  assert.ok(body.includes('- KI-1: text changed'));
  assert.ok(body.trimEnd().endsWith('Run: https://r/1'));
  assert.ok(commentBody({ ...base, lines: [], event: 'push' }).includes('no data changes'));
});

// notify CLI
const json = (status, body) => ({ ok: status < 300, status, json: async () => body, text: async () => JSON.stringify(body) });
const mkEnv = (o = {}) => ({ GITHUB_TOKEN: 't', GITHUB_REPOSITORY: 'o/r', GITHUB_EVENT_NAME: 'repository_dispatch',
  EVENT_ACTION: 'notion', GITHUB_SHA: 'abcdef1234', RUN_URL: 'https://r/1', ...o });

function recorder(routes) {
  const calls = [];
  const fetch = async (url, init = {}) => {
    calls.push({ url, method: init.method || 'GET', body: init.body });
    return routes(url, init.method || 'GET');
  };
  return { calls, fetch };
}
const loader = (prevData, nextData) => (dir) => (dir === 'prev' ? prevData : nextData);
const open = (n) => (u, m) => (m === 'GET' ? json(200, [{ number: 4, title: 'PR', pull_request: {} }, { number: n, title: 'Site updates' }]) : json(201, {}));
const go = (over) => run({ prev: 'prev', next: 'next', env: mkEnv(), log() {}, names, ...over });

test('notify posts one comment to the existing issue', async () => {
  const { calls, fetch } = recorder(open(7));
  const code = await go({ fetch, load: loader(data({ faq: { items: [] } }), data()) });
  assert.equal(code, 0);
  const posts = calls.filter((c) => c.method === 'POST');
  assert.equal(posts.length, 1);
  assert.match(posts[0].url, /\/repos\/o\/r\/issues\/7\/comments$/);
  assert.match(JSON.parse(posts[0].body).body, /FAQ 1 added/);
});

test('notify comments on a closed issue, picks the lowest number and never creates', async () => {
  const { calls, fetch } = recorder((u, m) => (m === 'GET'
    ? json(200, [{ number: 12, title: 'Site updates', state: 'closed' }, { number: 3, title: 'Site updates', state: 'closed', locked: true },
      { number: 2, title: 'Site updates', state: 'closed', pull_request: {} }, { number: 1, title: 'Site updates!', state: 'open' }])
    : json(201, {})));
  const code = await go({ fetch, load: loader(data({ faq: { items: [] } }), data()) });
  assert.equal(code, 0);
  assert.match(calls[0].url, /state=all/);
  const posts = calls.filter((c) => c.method === 'POST');
  assert.equal(posts.length, 1);
  assert.match(posts[0].url, /\/issues\/3\/comments$/);
});

test('notify creates the issue when missing', async () => {
  const { calls, fetch } = recorder((u, m) => (m === 'GET' ? json(200, [{ number: 4, title: 'Other' }])
    : u.endsWith('/issues') ? json(201, { number: 9 }) : json(201, {})));
  const code = await go({ fetch, load: loader(null, data()) });
  assert.equal(code, 0);
  const posts = calls.filter((c) => c.method === 'POST');
  assert.equal(posts.length, 2);
  assert.equal(JSON.parse(posts[0].body).title, 'Site updates');
  assert.match(posts[1].url, /issues\/9\/comments$/);
});

test('notify is silent when nothing changed, except for push and button', async () => {
  const a = recorder(() => json(200, []));
  await go({ fetch: a.fetch, load: loader(data(), data()) });
  assert.equal(a.calls.length, 0);
  for (const ev of ['push', 'workflow_dispatch']) {
    const r = recorder(open(7));
    await go({ fetch: r.fetch, env: mkEnv({ GITHUB_EVENT_NAME: ev }), load: loader(data(), data()) });
    assert.equal(r.calls.filter((c) => c.method === 'POST').length, 1);
  }
});

test('notify turns an API failure into a warning and exit 0', async () => {
  const logs = [];
  const log = (s) => logs.push(s);
  assert.equal(await go({ fetch: async () => json(403, { message: 'no' }), load: loader(null, data()), log }), 0);
  assert.ok(logs.some((l) => l.startsWith('warning:')));
  logs.length = 0;
  const thrower = async () => { throw new Error('boom'); };
  assert.equal(await go({ fetch: thrower, load: loader(null, data()), log }), 0);
  assert.ok(logs.some((l) => l.startsWith('warning:')));
});
