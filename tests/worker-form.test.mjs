import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { PRODUCTS, INBOX, LIMITS, validateFields, sniffFile, inboxProperties } from '../worker/index.js';

const PNG_BYTES = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0];
const JPG_BYTES = [0xff, 0xd8, 0xff, 0xe0, 0, 0x10];
const fields = (over = {}) => ({ type: 'question', product: 'ui-factory', version: '', unity: '6000.0.1f1', message: 'Hello', ...over });

test('PRODUCTS matches data/products.toml', () => {
  const toml = readFileSync(new URL('../data/products.toml', import.meta.url), 'utf8');
  const keys = [...toml.matchAll(/^key = "(.+)"/gm)].map((m) => m[1]);
  const names = [...toml.matchAll(/^name = "(.+)"/gm)].map((m) => m[1]);
  assert.deepEqual(PRODUCTS, Object.fromEntries(keys.map((k, i) => [k, names[i]])));
});

test('limits are the agreed values', () => {
  assert.deepEqual(LIMITS, { message: 5000, file: 5242880, body: 6291456, short: 32 });
});

test('validateFields accepts a question without a version', () => {
  const r = validateFields(fields());
  assert.equal(r.ok, true);
  assert.equal(r.data.version, '');
});

test('validateFields requires a version for a bug and clears it otherwise', () => {
  assert.equal(validateFields(fields({ type: 'bug' })).ok, false);
  const bug = validateFields(fields({ type: 'bug', version: '0.9.14' }));
  assert.equal(bug.ok, true);
  assert.equal(bug.data.version, '0.9.14');
  assert.equal(validateFields(fields({ type: 'bug', version: '1.0.0;rm' })).ok, false);
  assert.equal(validateFields(fields({ type: 'suggestion', version: '0.9.14' })).data.version, '');
});

test('validateFields rejects unknown type and product', () => {
  assert.equal(validateFields(fields({ type: 'spam' })).ok, false);
  assert.equal(validateFields(fields({ product: 'foo' })).ok, false);
});

test('validateFields checks the message length after trim', () => {
  assert.equal(validateFields(fields({ message: '   \n ' })).ok, false);
  assert.equal(validateFields(fields({ message: 'a'.repeat(5000) })).ok, true);
  assert.equal(validateFields(fields({ message: 'a'.repeat(5001) })).ok, false);
  assert.equal(validateFields(fields({ message: '  hi  ' })).data.message, 'hi');
});

test('validateFields cuts unity to 32 characters', () => {
  assert.equal(validateFields(fields({ unity: 'u'.repeat(40) })).data.unity.length, 32);
});

test('sniffFile accepts a png and reports its type', async () => {
  const r = await sniffFile(new File([new Uint8Array(PNG_BYTES)], 'a.PNG'));
  assert.deepEqual(r, { ok: true, name: 'a.PNG', contentType: 'image/png' });
});

test('sniffFile accepts a jpeg', async () => {
  const r = await sniffFile(new File([new Uint8Array(JPG_BYTES)], 'a.jpeg'));
  assert.equal(r.contentType, 'image/jpeg');
});

test('sniffFile rejects png bytes under a jpg name', async () => {
  assert.equal((await sniffFile(new File([new Uint8Array(PNG_BYTES)], 'a.jpg'))).ok, false);
});

test('sniffFile renames a log to txt', async () => {
  const r = await sniffFile(new File(['NullReferenceException at Foo.Bar\n'], 'Editor.log'));
  assert.deepEqual(r, { ok: true, name: 'Editor.log.txt', contentType: 'text/plain' });
});

test('sniffFile rejects text with a zero byte or broken utf-8', async () => {
  assert.equal((await sniffFile(new File([new Uint8Array([0x61, 0, 0x62])], 'a.txt'))).ok, false);
  assert.equal((await sniffFile(new File([new Uint8Array([0xff, 0xfe, 0])], 'a.txt'))).ok, false);
});

test('sniffFile tolerates a multibyte character cut at the 4096 byte boundary', async () => {
  const text = 'a'.repeat(4095) + 'я' + 'tail';
  assert.equal((await sniffFile(new File([text], 'a.txt'))).ok, true);
});

test('sniffFile rejects other extensions and oversized files', async () => {
  assert.equal((await sniffFile(new File([new Uint8Array([1, 2, 3])], 'a.gif'))).ok, false);
  const big = new File([new Uint8Array(5 * 1048576 + 1)], 'a.txt');
  assert.equal((await sniffFile(big)).ok, false);
});

test('sniffFile keeps only the base name', async () => {
  const r = await sniffFile(new File([new Uint8Array(PNG_BYTES)], '../../x.png'));
  assert.equal(r.name, 'x.png');
  const long = await sniffFile(new File([new Uint8Array(PNG_BYTES)], 'n'.repeat(150) + '.png'));
  assert.ok(long.name.length <= 100);
});

const data = (over = {}) => ({ type: 'bug', product: 'ui-line-chart', version: '0.9.14', unity: '6000.0.1f1', message: 'Hello', ...over });
const chunks = (props) => props[INBOX.message].rich_text.map((c) => c.text.content);

test('inboxProperties collapses whitespace in the title', () => {
  const p = inboxProperties(data({ message: 'Tooltip  flickers\n at the edge' }));
  assert.equal(p[INBOX.title].title[0].text.content, 'Tooltip flickers at the edge');
});

test('inboxProperties cuts a long title by word with an ellipsis', () => {
  const p = inboxProperties(data({ message: 'word '.repeat(100) }));
  const title = p[INBOX.title].title[0].text.content;
  assert.ok(title.length <= 61);
  assert.ok(title.endsWith('…'));
});

test('inboxProperties splits the message into 2000 character chunks', () => {
  const sizes = chunks(inboxProperties(data({ message: 'a'.repeat(4500) }))).map((c) => c.length);
  assert.deepEqual(sizes, [2000, 2000, 500]);
});

test('inboxProperties does not split a surrogate pair at the chunk border', () => {
  const parts = chunks(inboxProperties(data({ message: 'a'.repeat(1999) + '😀' })));
  assert.deepEqual(parts, ['a'.repeat(1999), '😀']);
});

test('inboxProperties does not cut an emoji in the title', () => {
  const p = inboxProperties(data({ message: '😀'.repeat(80) }));
  const title = p[INBOX.title].title[0].text.content;
  assert.equal(title.replace('…', '').replace(/😀/gu, ''), '');
});

test('inboxProperties fills select, status and text properties', () => {
  const p = inboxProperties(data());
  assert.equal(p[INBOX.type].select.name, 'Bug');
  assert.equal(p[INBOX.product].select.name, 'UI Line Chart');
  assert.equal(p[INBOX.status].status.name, 'New');
  assert.equal(p[INBOX.version].rich_text[0].text.content, '0.9.14');
  assert.equal(p[INBOX.unity].rich_text[0].text.content, '6000.0.1f1');
});

test('inboxProperties attaches the upload only when there is one', () => {
  assert.equal(INBOX.attachment in inboxProperties(data()), false);
  const p = inboxProperties(data(), 'up-1', 'a.png');
  assert.deepEqual(p[INBOX.attachment].files, [{ type: 'file_upload', file_upload: { id: 'up-1' }, name: 'a.png' }]);
});

// --- POST /form ---

import worker, { dispatchRequest } from '../worker/index.js';

const ORIGIN = 'https://sxm-sxpxxl.github.io';
const baseEnv = (over = {}) => ({
  SITE_REPO: 'o/r', GITHUB_TOKEN: 'gh', TURNSTILE_SECRET: 'ts', NOTION_INBOX_TOKEN: 'nt', NOTION_INBOX_DB: 'db1',
  FORM_ORIGINS: 'https://sxm-sxpxxl.github.io,http://127.0.0.1:1111,http://localhost:1111', ...over,
});

function formRequest({ origin = ORIGIN, data = {}, file, headers = {}, method = 'POST', path = '/form' } = {}) {
  const fd = new FormData();
  const all = { type: 'question', product: 'ui-line-chart', version: '', unity: '6000.0.1f1', message: 'Hello there', token: 'tok', ...data };
  for (const [k, v] of Object.entries(all)) if (v !== undefined) fd.set(k, v);
  if (file) fd.set('file', file);
  const h = { ...headers, 'CF-Connecting-IP': '203.0.113.7' };
  if (origin) h.Origin = origin;
  return new Request('https://worker.example' + path, method === 'POST' ? { method, body: fd, headers: h } : { method, headers: h });
}

// Fake fetch: answers by address, records calls.
// Request does not set Content-Length for a body; a browser does, so the tests add it unless asked not to.
async function withLength(req) {
  if (req.method !== 'POST' || req.headers.has('content-length')) return req;
  const buf = await req.arrayBuffer();
  const headers = new Headers(req.headers);
  headers.set('content-length', String(buf.byteLength));
  return new Request(req.url, { method: 'POST', body: buf, headers });
}

async function run(request, env = baseEnv(), { siteverify = { success: true, hostname: 'sxm-sxpxxl.github.io' }, pagesStatus = 200, keepLength = false } = {}) {
  if (!keepLength) request = await withLength(request);
  const calls = [];
  const logs = [];
  const realFetch = globalThis.fetch;
  const realLog = console.log;
  globalThis.fetch = async (url, init) => {
    calls.push({ url: String(url), init });
    const u = String(url);
    const json = (o, status = 200) => new Response(JSON.stringify(o), { status });
    if (u.includes('siteverify')) return json(siteverify);
    if (u.endsWith('/v1/file_uploads')) return json({ id: 'up-1' });
    if (u.endsWith('/send')) return json({ id: 'up-1' });
    if (u.endsWith('/v1/pages')) return json({}, pagesStatus);
    return new Response('{}', { status: 204 });
  };
  console.log = (...a) => logs.push(a.join(' '));
  const pending = [];
  try {
    const res = await worker.fetch(request, env, { waitUntil: (p) => pending.push(p) });
    await Promise.all(pending);
    return { res, calls, logs, body: await res.clone().json().catch(() => null) };
  } finally {
    globalThis.fetch = realFetch;
    console.log = realLog;
  }
}

const png = () => new File([new Uint8Array(PNG_BYTES)], 'shot.png', { type: 'image/png' });

test('dispatchRequest carries a payload when given', () => {
  const { init } = dispatchRequest(baseEnv(), 'inbox', { type: 'bug', product: 'ui-factory' });
  assert.deepEqual(JSON.parse(init.body), { event_type: 'inbox', client_payload: { type: 'bug', product: 'ui-factory' } });
  assert.deepEqual(JSON.parse(dispatchRequest(baseEnv(), 'timer').init.body), { event_type: 'timer' });
});

test('form: full path with a png', async () => {
  const { res, calls, body } = await run(formRequest({ data: { type: 'bug', version: '0.9.14' }, file: png() }));
  assert.equal(res.status, 200);
  assert.deepEqual(body, { ok: true });
  assert.equal(res.headers.get('Access-Control-Allow-Origin'), ORIGIN);
  assert.equal(res.headers.get('Vary'), 'Origin');
  assert.equal(calls.length, 5);
  assert.match(calls[0].url, /challenges\.cloudflare\.com\/turnstile\/v0\/siteverify$/);
  assert.equal(calls[1].url, 'https://api.notion.com/v1/file_uploads');
  assert.equal(calls[2].url, 'https://api.notion.com/v1/file_uploads/up-1/send');
  assert.equal(calls[3].url, 'https://api.notion.com/v1/pages');
  assert.match(calls[4].url, /api\.github\.com\/repos\/o\/r\/dispatches$/);
  const sv = new URLSearchParams(calls[0].init.body);
  assert.equal(sv.get('secret'), 'ts');
  assert.equal(sv.get('response'), 'tok');
  assert.equal(sv.has('remoteip'), false);
  assert.equal(calls[1].init.headers.Authorization, 'Bearer nt');
  assert.equal(calls[1].init.headers['Notion-Version'], '2022-06-28');
  assert.deepEqual(JSON.parse(calls[1].init.body), { filename: 'shot.png', content_type: 'image/png' });
  assert.ok(calls[2].init.body instanceof FormData);
  assert.equal(calls[2].init.headers['Content-Type'], undefined);
  assert.equal(calls[2].init.headers.Authorization, 'Bearer nt');
  const page = JSON.parse(calls[3].init.body);
  assert.equal(page.parent.database_id, 'db1');
  assert.equal(page.properties[INBOX.attachment].files[0].file_upload.id, 'up-1');
  assert.equal(page.properties[INBOX.attachment].files[0].name, 'shot.png');
  assert.deepEqual(JSON.parse(calls[4].init.body), { event_type: 'inbox', client_payload: { type: 'bug', product: 'ui-line-chart' } });
});

test('form: a question without a file skips the upload', async () => {
  const { res, calls } = await run(formRequest());
  assert.equal(res.status, 200);
  assert.deepEqual(calls.map((c) => c.url.split('/').pop()), ['siteverify', 'pages', 'dispatches']);
});

test('form: an empty file field counts as no file', async () => {
  const { res, calls } = await run(formRequest({ file: new File([], '') }));
  assert.equal(res.status, 200);
  assert.equal(calls.some((c) => c.url.endsWith('file_uploads')), false);
});

test('form: a string in the file field counts as no file', async () => {
  const { res } = await run(formRequest({ data: { file: 'oops' } }));
  assert.equal(res.status, 200);
});

test('form: foreign or missing origin is 403 without any fetch', async () => {
  for (const origin of ['https://evil.example', null]) {
    const { res, calls, body } = await run(formRequest({ origin }));
    assert.equal(res.status, 403);
    assert.deepEqual(body, { error: 'origin' });
    assert.equal(calls.length, 0);
    assert.equal(res.headers.get('Access-Control-Allow-Origin'), null);
  }
});

test('form: missing secrets are 503', async () => {
  for (const k of ['TURNSTILE_SECRET', 'NOTION_INBOX_TOKEN', 'NOTION_INBOX_DB']) {
    const { res, body, calls } = await run(formRequest(), baseEnv({ [k]: undefined }));
    assert.equal(res.status, 503);
    assert.deepEqual(body, { error: 'server' });
    assert.equal(calls.length, 0);
  }
});

test('form: failed turnstile is 403 check and Notion is not touched', async () => {
  const a = await run(formRequest(), baseEnv(), { siteverify: { success: false } });
  assert.equal(a.res.status, 403);
  assert.deepEqual(a.body, { error: 'check' });
  assert.equal(a.calls.length, 1);
  const b = await run(formRequest(), baseEnv(), { siteverify: { success: true, hostname: 'evil.example' } });
  assert.equal(b.res.status, 403);
  assert.deepEqual(b.body, { error: 'check' });
  assert.equal(b.calls.length, 1);
});

test('form: siteverify network failure is 502', async () => {
  const realFetch = globalThis.fetch;
  const realLog = console.log;
  const logs = [];
  globalThis.fetch = async () => { throw new Error('down'); };
  console.log = (...a) => logs.push(a.join(' '));
  try {
    const res = await worker.fetch(await withLength(formRequest()), baseEnv(), { waitUntil() {} });
    assert.equal(res.status, 502);
    assert.deepEqual(await res.json(), { error: 'server' });
  } finally { globalThis.fetch = realFetch; console.log = realLog; }
  assert.ok(logs.includes('form: siteverify failed'));
});

test('form: a throwing rate limiter is skipped and logged without the ip', async () => {
  const env = baseEnv({ FORM_LIMIT: { limit: async () => { throw new Error('boom'); } } });
  const { res, logs } = await run(formRequest(), env);
  assert.equal(res.status, 200);
  assert.ok(logs.includes('form: rate limit failed'));
  assert.equal(logs.some((l) => l.includes('203.0.113.7')), false);
});

test('form: rate limit', async () => {
  let key;
  const limited = baseEnv({ FORM_LIMIT: { limit: async (o) => { key = o.key; return { success: false }; } } });
  const a = await run(formRequest(), limited);
  assert.equal(a.res.status, 429);
  assert.deepEqual(a.body, { error: 'limit' });
  assert.equal(a.calls.length, 0);
  assert.equal(key, '203.0.113.7');
  const b = await run(formRequest(), baseEnv());
  assert.equal(b.res.status, 200);
  assert.ok(b.logs.includes('form: no rate limit binding'));
});

test('form: size, message and file type limits', async () => {
  const big = await run(formRequest({ headers: { 'content-length': '7000000' } }));
  assert.equal(big.res.status, 413);
  assert.deepEqual(big.body, { error: 'file' });
  const long = await run(formRequest({ data: { message: 'x'.repeat(5001) } }));
  assert.equal(long.res.status, 400);
  assert.deepEqual(long.body, { error: 'fields' });
  const gif = await run(formRequest({ file: new File([new Uint8Array([71, 73, 70])], 'a.gif') }));
  assert.equal(gif.res.status, 415);
  assert.deepEqual(gif.body, { error: 'file' });
  assert.equal(gif.calls.length, 0);
});

test('form: a body without a usable length is 413 before it is read', async () => {
  const none = await run(formRequest(), baseEnv(), { keepLength: true });
  assert.equal(none.res.status, 413);
  assert.deepEqual(none.body, { error: 'file' });
  assert.equal(none.calls.length, 0);
  for (const value of ['0', 'abc', '', '12.5', '-3']) {
    const r = await run(formRequest({ headers: { 'content-length': value } }));
    assert.equal(r.res.status, 413, value);
    assert.deepEqual(r.body, { error: 'file' });
  }
});

test('form: line breaks are counted and stored as \\n, not as the \\r\\n multipart makes of them', async () => {
  const message = ('a'.repeat(165) + '\n').repeat(30) + 'b'.repeat(5000 - 166 * 30);
  assert.equal(message.length, 5000);
  const { res, calls } = await run(formRequest({ data: { message } }));
  assert.equal(res.status, 200);
  const page = JSON.parse(calls.find((c) => c.url.endsWith('/v1/pages')).init.body);
  const stored = page.properties[INBOX.message].rich_text.map((c) => c.text.content).join('');
  assert.equal(stored.includes('\r'), false);
  assert.equal(stored, message);
});

test('form: unreadable body is 400', async () => {
  const req = new Request('https://worker.example/form', { method: 'POST', body: 'not a form', headers: { Origin: ORIGIN, 'Content-Type': 'multipart/form-data; boundary=x' } });
  const { res, body } = await run(req);
  assert.equal(res.status, 400);
  assert.deepEqual(body, { error: 'fields' });
});

test('form: Notion failure is 502, no dispatch, and logs hold no user data', async () => {
  const message = 'secret message text';
  const file = new File([new Uint8Array(PNG_BYTES)], 'private-name.png');
  const { res, calls, logs, body } = await run(formRequest({ data: { message }, file }), baseEnv(), { pagesStatus: 400 });
  assert.equal(res.status, 502);
  assert.deepEqual(body, { error: 'server' });
  assert.equal(calls.some((c) => c.url.includes('github')), false);
  assert.ok(logs.includes('form: notion 400'));
  for (const l of logs) {
    assert.equal(l.includes(message), false);
    assert.equal(l.includes('private-name'), false);
    assert.equal(l.includes('203.0.113.7'), false);
    assert.equal(l.includes('Bearer'), false);
  }
});

test('form: OPTIONS and other methods', async () => {
  const ok = await run(formRequest({ method: 'OPTIONS' }));
  assert.equal(ok.res.status, 204);
  assert.equal(ok.res.headers.get('Access-Control-Allow-Origin'), ORIGIN);
  assert.equal(ok.res.headers.get('Access-Control-Allow-Methods'), 'POST');
  const bad = await run(formRequest({ method: 'OPTIONS', origin: 'https://evil.example' }));
  assert.equal(bad.res.status, 403);
  const get = await run(formRequest({ method: 'GET' }));
  assert.equal(get.res.status, 404);
});
