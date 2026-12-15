import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import './helpers/fixed-length-stream.mjs';
import { PRODUCTS, INBOX, LIMITS, validateFields, checkFile, readHead, inboxProperties } from '../worker/index.js';
import { sendReport } from '../static/js/contact/send.js';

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
  assert.deepEqual(LIMITS, { message: 5000, file: 5242880, head: 65536, body: 5242880 + 65536, short: 32 });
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

const check = (name, bytes, size = bytes.length) => checkFile({ name, size }, size, bytes.subarray(0, 4096));
const u8 = (a) => new Uint8Array(a);

test('checkFile accepts a png and reports its type', () => {
  assert.deepEqual(check('a.PNG', u8(PNG_BYTES)), { ok: true, file: { name: 'a.PNG', contentType: 'image/png' } });
});

test('checkFile accepts a jpeg', () => {
  assert.equal(check('a.jpeg', u8(JPG_BYTES)).file.contentType, 'image/jpeg');
});

test('checkFile rejects png bytes under a jpg name', () => {
  assert.deepEqual(check('a.jpg', u8(PNG_BYTES)), { ok: false, status: 415 });
});

test('checkFile renames a log to txt', () => {
  const bytes = new TextEncoder().encode('NullReferenceException at Foo.Bar\n');
  assert.deepEqual(check('Editor.log', bytes), { ok: true, file: { name: 'Editor.log.txt', contentType: 'text/plain' } });
});

test('checkFile rejects text with a zero byte or broken utf-8', () => {
  assert.equal(check('a.txt', u8([0x61, 0, 0x62])).status, 415);
  assert.equal(check('a.txt', u8([0xff, 0xfe, 0])).status, 415);
});

test('checkFile tolerates a multibyte character cut at the 4096 byte boundary', () => {
  const bytes = new TextEncoder().encode('a'.repeat(4095) + 'я' + 'tail');
  assert.equal(check('a.txt', bytes).ok, true);
});

test('checkFile rejects other extensions and oversized files', () => {
  assert.equal(check('a.gif', u8([1, 2, 3])).status, 415);
  assert.equal(checkFile({ name: 'a.txt', size: 5 * 1048576 + 1 }, 5 * 1048576 + 1, u8([0x61])).status, 415);
});

test('checkFile keeps only the base name', () => {
  assert.equal(check('../../x.png', u8(PNG_BYTES)).file.name, 'x.png');
  assert.ok(check('n'.repeat(150) + '.png', u8(PNG_BYTES)).file.name.length <= 100);
});

test('checkFile: no file is fine only for an empty rest of the body', () => {
  assert.deepEqual(checkFile(null, 0, u8([])), { ok: true, file: null });
  assert.deepEqual(checkFile(null, 3, u8([1, 2, 3])), { ok: false, status: 400 });
  assert.deepEqual(checkFile({ name: 'a.png', size: 0 }, 0, u8([])), { ok: false, status: 400 });
});

test('checkFile: a declared size that differs from the real one, or a bad meta, is 400', () => {
  assert.equal(checkFile({ name: 'a.png', size: 13 }, 12, u8(PNG_BYTES)).status, 400);
  assert.equal(checkFile({ name: 'a.png', size: 11 }, 12, u8(PNG_BYTES)).status, 400);
  for (const meta of [undefined, 'a.png', 5, [], { size: 12 }, { name: 7, size: 12 }]) assert.equal(checkFile(meta, 12, u8(PNG_BYTES)).status, 400);
});

const streamOf = (bytes, step) => new ReadableStream({
  start(c) { for (let i = 0; i < bytes.length; i += step) c.enqueue(bytes.slice(i, i + step)); c.close(); },
});
const enc = (s) => new TextEncoder().encode(s);

test('readHead finds the head line and the first bytes of the file across tiny chunks', async () => {
  const bytes = enc('{"a":1}\n' + 'x'.repeat(5000));
  const r = await readHead(streamOf(bytes, 1).getReader(), bytes.length);
  assert.equal(r.ok, true);
  assert.deepEqual(r.head, { a: 1 });
  assert.equal(r.fileSize, 5000);
  assert.ok(r.buffered.byteLength >= 4096);
  assert.equal(r.buffered[0], 0x78);
});

test('readHead refuses a missing newline, a non-object head and a short stream', async () => {
  const run1 = (bytes, length = bytes.length) => readHead(streamOf(bytes, 7).getReader(), length);
  assert.deepEqual(await run1(enc('{"a":1}')), { ok: false });
  assert.deepEqual(await run1(enc('[1]\n')), { ok: false });
  assert.deepEqual(await run1(enc('null\n')), { ok: false });
  assert.deepEqual(await run1(enc('nope\n')), { ok: false });
  assert.deepEqual(await run1(enc('{}\nabc'), 100), { ok: false });
  assert.deepEqual(await run1(new Uint8Array(70000).fill(0x61)), { ok: false });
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

const dec = (bytes) => new TextDecoder().decode(bytes);
const concat = (parts) => {
  const out = new Uint8Array(parts.reduce((n, p) => n + p.byteLength, 0));
  let at = 0;
  for (const p of parts) { out.set(p, at); at += p.byteLength; }
  return out;
};

// The body is built by the page's own sendReport: its fake fetch only catches init.body, so page and Worker speak one protocol.
async function pageBody(fields, file) {
  let body;
  await sendReport({ ...fields, file }, { endpoint: 'e', fetch: async (url, init) => { body = init.body; return new Response('{"ok":true}'); } });
  return body;
}

const bodyStream = (bytes, step) => new ReadableStream({
  start(c) { for (let i = 0; i < bytes.length; i += step) c.enqueue(bytes.slice(i, i + step)); c.close(); },
});

// A request as a browser sends it: the body is a stream and content-length is the size of the Blob.
async function formRequest({ origin = ORIGIN, data = {}, file, headers = {}, method = 'POST', path = '/form', chunk, length } = {}) {
  const h = { ...headers, 'CF-Connecting-IP': '203.0.113.7' };
  if (origin) h.Origin = origin;
  if (method !== 'POST') return new Request('https://worker.example' + path, { method, headers: h });
  const fields = { type: 'question', product: 'ui-line-chart', version: '', unity: '6000.0.1f1', message: 'Hello there', token: 'tok', ...data };
  const blob = await pageBody(fields, file);
  const bytes = new Uint8Array(await blob.arrayBuffer());
  if (length !== null && !('content-length' in headers)) h['content-length'] = String(length ?? bytes.length);
  return new Request('https://worker.example' + path, { method, headers: h, body: chunk ? bodyStream(bytes, chunk) : bytes, duplex: 'half' });
}

// A request with exactly these bytes.
function rawRequest(bytes, { length = bytes.length, chunk = 1000 } = {}) {
  return new Request('https://worker.example/form', {
    method: 'POST', headers: { Origin: ORIGIN, 'content-length': String(length) }, body: bodyStream(bytes, chunk), duplex: 'half',
  });
}

async function readAll(stream) {
  const parts = [];
  for await (const part of stream) parts.push(part);
  return concat(parts);
}

// Fake fetch: answers by address, records calls; the body of .../send is read to the end and kept.
async function run(request, env = baseEnv(), { siteverify = { success: true, hostname: 'sxm-sxpxxl.github.io' }, pagesStatus = 200, sendStatus = 200 } = {}) {
  request = await request;
  const calls = [];
  const logs = [];
  const sent = { bytes: null };
  const realFetch = globalThis.fetch;
  const realLog = console.log;
  globalThis.fetch = async (url, init) => {
    calls.push({ url: String(url), init });
    const u = String(url);
    const json = (o, status = 200) => new Response(JSON.stringify(o), { status });
    if (u.includes('siteverify')) return json(siteverify);
    if (u.endsWith('/v1/file_uploads')) return json({ id: 'up-1' });
    if (u.endsWith('/send')) {
      sent.bytes = await readAll(init.body);
      return json({ id: 'up-1' }, sendStatus);
    }
    if (u.endsWith('/v1/pages')) return json({}, pagesStatus);
    return new Response('{}', { status: 204 });
  };
  console.log = (...a) => logs.push(a.join(' '));
  const pending = [];
  try {
    const res = await worker.fetch(request, env, { waitUntil: (p) => pending.push(p) });
    await Promise.all(pending);
    return { res, calls, logs, sent: sent.bytes, body: await res.clone().json().catch(() => null) };
  } finally {
    globalThis.fetch = realFetch;
    console.log = realLog;
  }
}

const pngFile = () => new File([new Uint8Array(PNG_BYTES)], 'shot.png', { type: 'image/png' });
const bigPng = (size = 5000) => { const b = new Uint8Array(size).fill(7); b.set(PNG_BYTES); return b; };
const boundaryOf = (contentType) => contentType.match(/^multipart\/form-data; boundary=(.+)$/)[1];

test('dispatchRequest carries a payload when given', () => {
  const { init } = dispatchRequest(baseEnv(), 'inbox', { type: 'bug', product: 'ui-factory' });
  assert.deepEqual(JSON.parse(init.body), { event_type: 'inbox', client_payload: { type: 'bug', product: 'ui-factory' } });
  assert.deepEqual(JSON.parse(dispatchRequest(baseEnv(), 'timer').init.body), { event_type: 'timer' });
});

test('form: full path with a png', async () => {
  const file = bigPng(10000);
  const { res, calls, body, sent } = await run(formRequest({ data: { type: 'bug', version: '0.9.14' }, file: new File([file], 'shot.png') }));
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
  const b = boundaryOf(calls[2].init.headers['Content-Type']);
  assert.equal(calls[2].init.headers.Authorization, 'Bearer nt');
  const prefix = enc(`--${b}\r\nContent-Disposition: form-data; name="file"; filename="shot.png"\r\nContent-Type: image/png\r\n\r\n`);
  const suffix = enc(`\r\n--${b}--\r\n`);
  assert.deepEqual(sent, concat([prefix, file, suffix]));
  const page = JSON.parse(calls[3].init.body);
  assert.equal(page.parent.database_id, 'db1');
  assert.equal(page.properties[INBOX.attachment].files[0].file_upload.id, 'up-1');
  assert.equal(page.properties[INBOX.attachment].files[0].name, 'shot.png');
  assert.deepEqual(JSON.parse(calls[4].init.body), { event_type: 'inbox', client_payload: { type: 'bug', product: 'ui-line-chart' } });
});

test('form: the same result when the body arrives one byte at a time', async () => {
  const file = bigPng(6000);
  const { res, sent, calls } = await run(formRequest({ data: { type: 'bug', version: '0.9.14' }, file: new File([file], 'shot.png'), chunk: 1 }));
  assert.equal(res.status, 200);
  const b = boundaryOf(calls[2].init.headers['Content-Type']);
  assert.deepEqual(sent, concat([enc(`--${b}\r\nContent-Disposition: form-data; name="file"; filename="shot.png"\r\nContent-Type: image/png\r\n\r\n`), file, enc(`\r\n--${b}--\r\n`)]));
});

test('form: a chunk that ends right after the newline still gets its signature checked', async () => {
  const blob = await pageBody({ type: 'bug', product: 'ui-line-chart', version: '0.9.14', unity: '', message: 'Hello', token: 'tok' }, new File([bigPng(5000)], 'a.jpg'));
  const bytes = new Uint8Array(await blob.arrayBuffer());
  const cut = bytes.indexOf(0x0a) + 1;
  const stream = new ReadableStream({ start(c) { c.enqueue(bytes.slice(0, cut)); c.enqueue(bytes.slice(cut)); c.close(); } });
  const req = new Request('https://worker.example/form', { method: 'POST', headers: { Origin: ORIGIN, 'content-length': String(bytes.length) }, body: stream, duplex: 'half' });
  const { res, body, calls } = await run(req);
  assert.equal(res.status, 415);
  assert.deepEqual(body, { error: 'file' });
  assert.equal(calls.some((c) => c.url.includes('notion')), false);
});

test('form: the request body is never collected', async () => {
  const real = await formRequest({ data: { type: 'bug', version: '0.9.14' }, file: new File([bigPng(9000)], 'shot.png') });
  const trap = () => { throw new Error('the body must not be collected'); };
  const guarded = { headers: real.headers, method: real.method, url: real.url, body: real.body, formData: trap, arrayBuffer: trap, blob: trap, text: trap, bytes: trap, json: trap };
  const { res, sent } = await run(guarded);
  assert.equal(res.status, 200);
  assert.equal(sent.byteLength > 9000, true);
});

test('form: a question without a file skips the upload', async () => {
  const { res, calls } = await run(formRequest());
  assert.equal(res.status, 200);
  assert.deepEqual(calls.map((c) => c.url.split('/').pop()), ['siteverify', 'pages', 'dispatches']);
});

test('form: a question body is the head line and nothing after it', async () => {
  const blob = await pageBody({ type: 'question', product: 'ui-line-chart', version: '', unity: '', message: 'Hello', token: 'tok' }, undefined);
  const text = await blob.text();
  assert.equal(text.indexOf('\n'), text.length - 1);
  assert.equal(JSON.parse(text).file, null);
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
    const res = await worker.fetch(await formRequest(), baseEnv(), { waitUntil() {} });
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

test('form: a body without a usable length is 413 before it is read', async () => {
  const none = await run(formRequest({ length: null }));
  assert.equal(none.res.status, 413);
  assert.deepEqual(none.body, { error: 'file' });
  assert.equal(none.calls.length, 0);
  for (const value of ['0', 'abc', '', '12.5', '-3', String(LIMITS.body + 1)]) {
    const r = await run(formRequest({ headers: { 'content-length': value } }));
    assert.equal(r.res.status, 413, value);
    assert.deepEqual(r.body, { error: 'file' });
    assert.equal(r.calls.length, 0);
  }
});

test('form: a bad head is 400 fields', async () => {
  const cases = {
    'no newline in the first 65536 bytes': new Uint8Array(70000).fill(0x61),
    'array head': enc('[1]\nabc'),
    'not json': enc('nope\n'),
    'null head': enc('null\n'),
  };
  for (const [name, bytes] of Object.entries(cases)) {
    const { res, body, calls } = await run(rawRequest(bytes));
    assert.equal(res.status, 400, name);
    assert.deepEqual(body, { error: 'fields' });
    assert.equal(calls.length, 0);
  }
  const long = await run(formRequest({ data: { message: 'x'.repeat(5001) } }));
  assert.equal(long.res.status, 400);
  assert.deepEqual(long.body, { error: 'fields' });
});

test('form: a declared size that differs from what came, or bytes without a file, is 400', async () => {
  const head = (file) => ({ type: 'bug', product: 'ui-line-chart', version: '0.9.14', unity: '', message: 'Hello', token: 'tok', file });
  const raw = (h, rest) => concat([enc(JSON.stringify(h) + '\n'), rest]);
  const png = bigPng(5000);
  for (const size of [4999, 5001]) {
    const r = await run(rawRequest(raw(head({ name: 'a.png', size }), png)));
    assert.equal(r.res.status, 400, String(size));
    assert.deepEqual(r.body, { error: 'fields' });
    assert.equal(r.calls.length, 0);
  }
  const extra = await run(rawRequest(raw(head(null), enc('stray'))));
  assert.equal(extra.res.status, 400);
  assert.equal(extra.calls.length, 0);
});

test('form: other file types are 415 without any fetch', async () => {
  const gif = await run(formRequest({ file: new File([new Uint8Array([71, 73, 70])], 'a.gif') }));
  assert.equal(gif.res.status, 415);
  assert.deepEqual(gif.body, { error: 'file' });
  assert.equal(gif.calls.length, 0);
});

test('form: a log goes to Notion as a txt with a text type', async () => {
  const { res, sent, calls } = await run(formRequest({ data: { type: 'bug', version: '0.9.14' }, file: new File(['NullReferenceException\n'], 'Editor.log') }));
  assert.equal(res.status, 200);
  assert.deepEqual(JSON.parse(calls[1].init.body), { filename: 'Editor.log.txt', content_type: 'text/plain' });
  assert.match(dec(sent), /filename="Editor\.log\.txt"\r\nContent-Type: text\/plain\r\n\r\n/);
});

test('form: quotes and line breaks in the file name cannot break the multipart head', async () => {
  const { res, sent } = await run(formRequest({ data: { type: 'bug', version: '0.9.14' }, file: new File([new Uint8Array(PNG_BYTES)], 'a"b\r\n.png') }));
  assert.equal(res.status, 200);
  assert.match(dec(sent), /filename="a%22b%0D%0A\.png"\r\n/);
  const cyr = await run(formRequest({ data: { type: 'bug', version: '0.9.14' }, file: new File([new Uint8Array(PNG_BYTES)], 'скрин.png') }));
  assert.match(dec(cyr.sent), /filename="скрин\.png"\r\n/);
});

test('form: Notion refusing the file is 502, and nothing more is called', async () => {
  const { res, calls, body, logs } = await run(formRequest({ data: { type: 'bug', version: '0.9.14' }, file: pngFile() }), baseEnv(), { sendStatus: 400 });
  assert.equal(res.status, 502);
  assert.deepEqual(body, { error: 'server' });
  assert.equal(calls.some((c) => c.url.endsWith('/v1/pages') || c.url.includes('github')), false);
  assert.ok(logs.includes('form: notion 400'));
});

test('form: a body cut short is 502 and the exception stays inside the Worker', async () => {
  const blob = await pageBody({ type: 'bug', product: 'ui-line-chart', version: '0.9.14', unity: '', message: 'secret message text', token: 'tok' }, new File([bigPng(9000)], 'private-name.png'));
  const bytes = new Uint8Array(await blob.arrayBuffer());
  const { res, body, calls, logs } = await run(rawRequest(bytes.subarray(0, bytes.length - 3000), { length: bytes.length }));
  assert.equal(res.status, 502);
  assert.deepEqual(body, { error: 'server' });
  assert.equal(calls.some((c) => c.url.endsWith('/v1/pages') || c.url.includes('github')), false);
  for (const l of logs) {
    assert.equal(l.includes('secret message text'), false);
    assert.equal(l.includes('private-name'), false);
    assert.equal(l.includes('203.0.113.7'), false);
  }
});

test('form: line breaks are counted and stored as \\n', async () => {
  const message = ('a'.repeat(165) + '\n').repeat(30) + 'b'.repeat(5000 - 166 * 30);
  assert.equal(message.length, 5000);
  const { res, calls } = await run(formRequest({ data: { message } }));
  assert.equal(res.status, 200);
  const page = JSON.parse(calls.find((c) => c.url.endsWith('/v1/pages')).init.body);
  const stored = page.properties[INBOX.message].rich_text.map((c) => c.text.content).join('');
  assert.equal(stored, message);
});

test('form: Notion failure is 502, no dispatch, and logs hold no user data', async () => {
  const message = 'secret message text';
  const file = new File([new Uint8Array(PNG_BYTES)], 'private-name.png');
  const { res, calls, logs, body } = await run(formRequest({ data: { message, type: 'bug', version: '0.9.14' }, file }), baseEnv(), { pagesStatus: 400 });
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

test('readHead refuses a content-length shorter than the head line', async () => {
  const bytes = enc('{"a":1}\nabc');
  assert.deepEqual(await readHead(bodyStream(bytes, 3).getReader(), 5), { ok: false });
});

test('form: a type or product that is not a string is 400, however deeply nested', async () => {
  let nested = ['ui-factory'];
  for (let i = 0; i < 5000; i++) nested = [nested];
  const head = (over) => ({ type: 'question', product: 'ui-factory', version: '', unity: '', message: 'Hello', token: 'tok', file: null, ...over });
  for (const over of [{ product: ['ui-factory'] }, { type: ['question'] }, { product: nested }]) {
    assert.equal(validateFields(head(over)).ok, false);
  }
  const deep = '{"type":"question","product":' + '['.repeat(5000) + '"x"' + ']'.repeat(5000) + ',"message":"Hi","file":null}\n';
  const r = await run(rawRequest(enc(deep)));
  assert.equal(r.res.status, 400);
  assert.equal(r.res.headers.get('Access-Control-Allow-Origin'), ORIGIN);
  const arr = await run(rawRequest(enc('{"type":"question","product":["ui-factory"],"message":"Hi","token":"t","file":null}\n')));
  assert.equal(arr.res.status, 400);
  assert.equal(arr.calls.length, 0);
});

test('checkFile does not cut a surrogate pair when it shortens a long name', () => {
  const name = 'a' + '😀'.repeat(80) + '.png';
  const got = check(name, u8(PNG_BYTES), 12);
  assert.equal(got.ok, true);
  assert.ok(got.file.name.length <= 100);
  assert.equal(/[\ud800-\udbff](?![\udc00-\udfff])|(?<![\ud800-\udbff])[\udc00-\udfff]/.test(got.file.name), false);
  assert.ok(got.file.name.endsWith('.png'));
});
