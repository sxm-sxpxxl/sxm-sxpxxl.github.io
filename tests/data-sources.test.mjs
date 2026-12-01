import { test } from 'node:test';
import assert from 'node:assert/strict';
import { SourceError, request, notion, github } from '../tools/data/sources.mjs';

const json = (body, status = 200, headers = {}) => new Response(JSON.stringify(body), { status, headers });
const rig = (...answers) => {
  const calls = [], pauses = [];
  const fetch = async (url, init) => {
    calls.push({ url, init });
    const a = answers.shift();
    if (a instanceof Error) throw a;
    return a;
  };
  return { calls, pauses, fetch, sleep: async (ms) => { pauses.push(ms); } };
};

test('429 with Retry-After waits that long and then succeeds', async () => {
  const r = rig(new Response('', { status: 429, headers: { 'Retry-After': '2' } }), json({ ok: 1 }));
  const res = await request('https://x/y', {}, { fetch: r.fetch, sleep: r.sleep, source: 'notion' });
  assert.deepEqual(await res.json(), { ok: 1 });
  assert.deepEqual(r.pauses, [2000]);
});

test('500 four times gives a SourceError with the status after three pauses', async () => {
  const r = rig(...[1, 2, 3, 4].map(() => new Response('', { status: 500 })));
  await assert.rejects(request('https://x/y', {}, { fetch: r.fetch, sleep: r.sleep, source: 'github' }),
    (e) => e instanceof SourceError && e.status === 500 && e.source === 'github');
  assert.deepEqual(r.pauses, [1000, 2000, 4000]);
  assert.equal(r.calls.length, 4);
});

test('401 fails at once and a thrown fetch has status null', async () => {
  const r = rig(new Response('', { status: 401 }));
  await assert.rejects(request('https://x/y', {}, { fetch: r.fetch, sleep: r.sleep, source: 'notion' }),
    (e) => e instanceof SourceError && e.status === 401);
  assert.deepEqual(r.pauses, []);
  assert.equal(r.calls.length, 1);
  const r2 = rig(new TypeError('down'));
  await assert.rejects(request('https://x/y', {}, { fetch: r2.fetch, sleep: r2.sleep, source: 'notion' }),
    (e) => e instanceof SourceError && e.status === null && e.source === 'notion');
});

test('queryAll follows next_cursor and sends the Notion headers', async () => {
  const r = rig(json({ results: [{ id: 'a' }], has_more: true, next_cursor: 'c2' }), json({ results: [{ id: 'b' }], has_more: false, next_cursor: null }));
  const pages = await notion({ token: 't', fetch: r.fetch, sleep: r.sleep }).queryAll('db1');
  assert.deepEqual(pages.map((p) => p.id), ['a', 'b']);
  assert.equal(r.calls[0].url, 'https://api.notion.com/v1/databases/db1/query');
  assert.equal(r.calls[0].init.method, 'POST');
  assert.equal(r.calls[0].init.headers.Authorization, 'Bearer t');
  assert.equal(r.calls[0].init.headers['Notion-Version'], '2022-06-28');
  assert.equal(JSON.parse(r.calls[0].init.body).page_size, 100);
  assert.equal(JSON.parse(r.calls[0].init.body).start_cursor, undefined);
  assert.equal(JSON.parse(r.calls[1].init.body).start_cursor, 'c2');
});

test('blocksAll puts the children of list items into children, recursively', async () => {
  const r = rig(
    json({ results: [{ id: 'p', type: 'paragraph', has_children: false }, { id: 'l', type: 'bulleted_list_item', has_children: true }], has_more: false }),
    json({ results: [{ id: 'l2', type: 'numbered_list_item', has_children: true }], has_more: false }),
    json({ results: [{ id: 'l3', type: 'bulleted_list_item', has_children: false }], has_more: false }));
  const blocks = await notion({ token: 't', fetch: r.fetch, sleep: r.sleep }).blocksAll('page1');
  assert.equal(blocks[0].children, undefined);
  assert.equal(blocks[1].children[0].id, 'l2');
  assert.equal(blocks[1].children[0].children[0].id, 'l3');
  assert.match(r.calls[0].url, /blocks\/page1\/children\?page_size=100$/);
  assert.match(r.calls[1].url, /blocks\/l\/children/);
});

test('blocksAll pages through next_cursor', async () => {
  const r = rig(json({ results: [{ id: 'a', type: 'paragraph' }], has_more: true, next_cursor: 'n' }), json({ results: [{ id: 'b', type: 'paragraph' }], has_more: false }));
  const blocks = await notion({ token: 't', fetch: r.fetch, sleep: r.sleep }).blocksAll('p');
  assert.deepEqual(blocks.map((b) => b.id), ['a', 'b']);
  assert.match(r.calls[1].url, /start_cursor=n/);
});

test('tags follows the Link header rel="next"', async () => {
  const next = 'https://api.github.com/repositories/1/tags?per_page=100&page=2';
  const r = rig(json([{ name: 'v1' }], 200, { Link: `<${next}>; rel="next", <https://api.github.com/x?page=2>; rel="last"` }), json([{ name: 'v2' }]));
  const tags = await github({ token: 'g', fetch: r.fetch, sleep: r.sleep }).tags('o/n');
  assert.deepEqual(tags, ['v1', 'v2']);
  assert.equal(r.calls[0].url, 'https://api.github.com/repos/o/n/tags?per_page=100');
  assert.equal(r.calls[1].url, next);
  assert.equal(r.calls[0].init.headers.Authorization, 'Bearer g');
  assert.equal(r.calls[0].init.headers['X-GitHub-Api-Version'], '2022-11-28');
  assert.equal(r.calls[0].init.headers['User-Agent'], 'persona-data');
});

test('file asks for the raw contents at a ref', async () => {
  const r = rig(new Response('{"version":"1.0.0"}'));
  const text = await github({ token: 'g', fetch: r.fetch, sleep: r.sleep }).file('o/n', 'Packages/a/package.json', 'v1');
  assert.equal(text, '{"version":"1.0.0"}');
  assert.equal(r.calls[0].url, 'https://api.github.com/repos/o/n/contents/Packages/a/package.json?ref=v1');
  assert.equal(r.calls[0].init.headers.Accept, 'application/vnd.github.raw+json');
});

test('a 200 notion response with invalid JSON is a SourceError', async () => {
  const r = rig(new Response('<html>oops', { status: 200 }));
  await assert.rejects(notion({ token: 't', fetch: r.fetch, sleep: r.sleep }).queryAll('db'),
    (e) => e instanceof SourceError && e.source === 'notion' && e.status === 200);
});

test('a github body that cannot be read is a SourceError', async () => {
  const broken = { ok: true, status: 200, headers: new Headers(), text: async () => { throw new TypeError('terminated'); } };
  const r = rig(broken);
  await assert.rejects(github({ token: 'g', fetch: r.fetch, sleep: r.sleep }).file('o/n', 'p', 'v1'),
    (e) => e instanceof SourceError && e.source === 'github' && e.status === 200);
});

test('a failed request puts a short part of the body in the message, never the headers', async () => {
  const r = rig(json({ object: 'error', message: 'Could not find database. Share it with the integration.' }, 404, { 'X-Secret': 'hunter2' }));
  await assert.rejects(request('https://x/y', {}, { fetch: r.fetch, sleep: r.sleep, source: 'notion' }),
    (e) => e.status === 404 && /404 for https:\/\/x\/y: Could not find database\. Share it/.test(e.message) && !/hunter2/.test(e.message));
  const r2 = rig(new Response('x'.repeat(500), { status: 403 }));
  await assert.rejects(request('https://x/y', {}, { fetch: r2.fetch, sleep: r2.sleep, source: 'github' }),
    (e) => e.message.endsWith(': ' + 'x'.repeat(200)));
});
