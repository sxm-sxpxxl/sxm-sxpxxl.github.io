import { test } from 'node:test';
import assert from 'node:assert/strict';
import { run } from '../tools/data/inbox-note.mjs';

const json = (status, body) => ({ ok: status < 300, status, json: async () => body });
const names = { 'ui-factory': 'UI Factory', 'ui-line-chart': 'UI Line Chart' };
const env = (o = {}) => ({ GITHUB_TOKEN: 't', GITHUB_REPOSITORY: 'o/r', INBOX_TYPE: 'bug', INBOX_PRODUCT: 'ui-line-chart', ...o });

function recorder(routes) {
  const calls = [];
  const fetch = async (url, init = {}) => {
    calls.push({ url, method: init.method || 'GET', body: init.body });
    return routes(url, init.method || 'GET');
  };
  return { calls, fetch };
}
const go = (over) => run({ env: env(), log() {}, names, ...over });
const posts = (calls) => calls.filter((c) => c.method === 'POST');

test('inbox note comments on the closed Inbox issue', async () => {
  const { calls, fetch } = recorder((u, m) => (m === 'GET'
    ? json(200, [{ number: 9, title: 'Inbox', state: 'closed', locked: true }, { number: 2, title: 'Other' }]) : json(201, {})));
  assert.equal(await go({ fetch }), 0);
  assert.match(calls[0].url, /state=all/);
  assert.equal(posts(calls).length, 1);
  assert.match(posts(calls)[0].url, /\/repos\/o\/r\/issues\/9\/comments$/);
  assert.equal(JSON.parse(posts(calls)[0].body).body, 'New bug · UI Line Chart — open Inbox in Notion.');
});

test('inbox note creates the Inbox issue when it is missing', async () => {
  const { calls, fetch } = recorder((u, m) => (m === 'GET' ? json(200, [])
    : u.endsWith('/issues') ? json(201, { number: 5 }) : json(201, {})));
  await go({ fetch });
  const p = posts(calls);
  assert.equal(p.length, 2);
  const made = JSON.parse(p[0].body);
  assert.equal(made.title, 'Inbox');
  assert.equal(made.body, 'New messages from the contact form land in the Notion inbox. This issue only says that one arrived.');
  assert.match(p[1].url, /issues\/5\/comments$/);
});

test('inbox note ignores an unknown type or product without any request', async () => {
  for (const o of [{ INBOX_TYPE: '<script>' }, { INBOX_PRODUCT: 'nope' }, { INBOX_PRODUCT: '__proto__' }, { INBOX_TYPE: undefined }]) {
    const logs = [];
    const { calls, fetch } = recorder(() => json(200, []));
    assert.equal(await go({ fetch, env: env(o), log: (s) => logs.push(s) }), 0);
    assert.equal(calls.length, 0);
    assert.ok(logs[0].startsWith('warning:'));
  }
});

test('inbox note turns a GitHub failure into a warning and exit 0', async () => {
  const logs = [];
  assert.equal(await go({ fetch: async () => json(500, {}), log: (s) => logs.push(s) }), 0);
  assert.ok(logs.some((l) => l.startsWith('warning: inbox note was not posted:')));
});
