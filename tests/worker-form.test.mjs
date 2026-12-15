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
