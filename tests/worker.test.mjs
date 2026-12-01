import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHmac } from 'node:crypto';
import worker, { eventForCron, verifySignature, shouldRebuild, dispatchRequest } from '../worker/index.js';

const SECRET = 'whsec-test';
const sign = (body, secret = SECRET) => 'sha256=' + createHmac('sha256', secret).update(body).digest('hex');
const env = { GITHUB_TOKEN: 'ghp_test', SITE_REPO: 'sxm-sxpxxl/sxm-sxpxxl.github.io', NOTION_WEBHOOK_SECRET: SECRET };
const post = (body, headers = {}) => new Request('https://w.example/notion', { method: 'POST', body, headers });
const makeCtx = () => { const p = []; return { p, waitUntil: (x) => p.push(x) }; };
const withFetch = async (fn) => {
  const real = globalThis.fetch, calls = [];
  globalThis.fetch = async (url, init) => { calls.push({ url, init }); return new Response(null, { status: 204 }); };
  try { await fn(calls); } finally { globalThis.fetch = real; }
};

test('verifySignature: right, foreign, missing header, missing prefix', async () => {
  const body = '{"type":"page.created"}';
  assert.equal(await verifySignature(body, sign(body), SECRET), true);
  assert.equal(await verifySignature(body, sign(body, 'other'), SECRET), false);
  assert.equal(await verifySignature(body, null, SECRET), false);
  assert.equal(await verifySignature(body, sign(body).slice(7), SECRET), false);
  assert.equal(await verifySignature(body, sign(body).slice(0, -2), SECRET), false);
});
test('eventForCron: two timers and a foreign string', () => {
  assert.equal(eventForCron('0 4 * * *'), 'timer');
  assert.equal(eventForCron('0 5 * * 1'), 'links');
  assert.equal(eventForCron('*/5 * * * *'), null);
});
test('shouldRebuild: page events only', () => {
  assert.equal(shouldRebuild({ type: 'page.properties_updated' }), true);
  assert.equal(shouldRebuild({ type: 'database.created' }), false);
  assert.equal(shouldRebuild({}), false);
});
test('dispatchRequest: address, headers, body', () => {
  const { url, init } = dispatchRequest(env, 'notion');
  assert.equal(url, 'https://api.github.com/repos/sxm-sxpxxl/sxm-sxpxxl.github.io/dispatches');
  assert.equal(init.method, 'POST');
  assert.equal(init.headers.Authorization, 'Bearer ghp_test');
  assert.equal(init.headers.Accept, 'application/vnd.github+json');
  assert.equal(init.headers['X-GitHub-Api-Version'], '2022-11-28');
  assert.equal(init.headers['User-Agent'], 'persona-worker');
  assert.equal(init.body, '{"event_type":"notion"}');
});
test('fetch: the Notion handshake logs the token and answers 200', async () => {
  const logs = [], real = console.log;
  console.log = (...a) => logs.push(a.join(' '));
  try {
    const res = await worker.fetch(post('{"verification_token":"secret_abc"}'), {}, makeCtx());
    assert.equal(res.status, 200);
  } finally { console.log = real; }
  assert.deepEqual(logs, ['notion verification token: secret_abc']);
});
test('fetch: GET /notion and other paths are 404', async () => {
  assert.equal((await worker.fetch(new Request('https://w.example/notion'), env, makeCtx())).status, 404);
  assert.equal((await worker.fetch(new Request('https://w.example/', { method: 'POST', body: '{}' }), env, makeCtx())).status, 404);
});
test('fetch: no secret is 503, a bad signature is 401, nothing is dispatched', async () => {
  await withFetch(async (calls) => {
    const body = '{"type":"page.content_updated"}', ctx = makeCtx();
    assert.equal((await worker.fetch(post(body, { 'X-Notion-Signature': sign(body) }), { ...env, NOTION_WEBHOOK_SECRET: undefined }, ctx)).status, 503);
    assert.equal((await worker.fetch(post(body, { 'X-Notion-Signature': sign(body, 'x') }), env, ctx)).status, 401);
    assert.equal((await worker.fetch(post(body), env, ctx)).status, 401);
    await Promise.all(ctx.p);
    assert.equal(calls.length, 0);
  });
});
test('fetch: a signed page event answers 200 and dispatches notion once', async () => {
  await withFetch(async (calls) => {
    const body = '{"type":"page.content_updated"}', ctx = makeCtx();
    const res = await worker.fetch(post(body, { 'X-Notion-Signature': sign(body) }), env, ctx);
    assert.equal(res.status, 200);
    await Promise.all(ctx.p);
    assert.equal(calls.length, 1);
    assert.equal(calls[0].init.body, '{"event_type":"notion"}');
  });
});
test('fetch: a signed non-page event does not dispatch', async () => {
  await withFetch(async (calls) => {
    const body = '{"type":"database.created"}', ctx = makeCtx();
    assert.equal((await worker.fetch(post(body, { 'X-Notion-Signature': sign(body) }), env, ctx)).status, 200);
    await Promise.all(ctx.p);
    assert.equal(calls.length, 0);
  });
});
test('scheduled: the weekly cron dispatches links, an unknown one nothing', async () => {
  await withFetch(async (calls) => {
    const ctx = makeCtx();
    await worker.scheduled({ cron: '0 5 * * 1' }, env, ctx);
    await worker.scheduled({ cron: '1 1 1 1 1' }, env, ctx);
    await Promise.all(ctx.p);
    assert.equal(calls.length, 1);
    assert.equal(calls[0].init.body, '{"event_type":"links"}');
  });
});
test('dispatch: a thrown fetch is logged with the type and message, not the token', async () => {
  const real = globalThis.fetch, logs = [], realLog = console.log;
  globalThis.fetch = async () => { throw new Error('network down'); };
  console.log = (...a) => logs.push(a.join(' '));
  try {
    const ctx = makeCtx();
    await worker.scheduled({ cron: '0 4 * * *' }, env, ctx);
    await Promise.all(ctx.p);
  } finally { globalThis.fetch = real; console.log = realLog; }
  assert.deepEqual(logs, ['dispatch timer failed: network down']);
});
test('fetch: a body over 1 MB is 413 before parsing', async () => {
  const big = '{"type":"page.created","x":"' + 'a'.repeat(1024 * 1024) + '"}';
  assert.equal((await worker.fetch(post(big), env, makeCtx())).status, 413);
  const small = post('{}', { 'content-length': String(2 * 1024 * 1024) });
  assert.equal((await worker.fetch(small, env, makeCtx())).status, 413);
});
