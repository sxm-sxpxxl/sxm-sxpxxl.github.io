import { test } from 'node:test';
import assert from 'node:assert/strict';
import { collectLinks, checkLink, parseSimpleToml } from '../tools/data/check-links.mjs';

test('collectLinks keeps only non-empty addresses and labels each', () => {
  const links = collectLinks({
    products: [
      { key: 'a', docs_url: 'https://d.example/a', github_url: '', openupm_url: 'https://openupm.example/a' },
      { key: 'b', docs_url: '', github_url: 'https://g.example/b', openupm_url: '' },
    ],
    live: { products: { a: { asset_store_url: 'https://store.example/a' }, b: { asset_store_url: '' } } },
    etudes: { earlier: [{ slug: 'x', repo: 'https://g.example/x' }, { slug: 'y', repo: '' }] },
    credits: { me: { linkedin: 'https://l.example/me', github: '' } },
  });
  assert.deepEqual(links.map((l) => l.url), [
    'https://d.example/a', 'https://openupm.example/a', 'https://g.example/b',
    'https://store.example/a', 'https://g.example/x', 'https://l.example/me',
  ]);
  for (const l of links) assert.ok(l.where);
});

test('parseSimpleToml reads sections, arrays of tables and plain strings', () => {
  const t = parseSimpleToml('# c\n[me]\nlinkedin = "u"\n[[product]]\nkey = "a"\ndocs_url = ""\n[[product]]\nkey = "b"\n');
  assert.equal(t.me.linkedin, 'u');
  assert.equal(t.product.length, 2);
  assert.equal(t.product[0].docs_url, '');
});

const res = (status) => async () => ({ status });

test('checkLink verdicts', async () => {
  assert.equal(await checkLink('u', { fetch: res(200) }), 'ok');
  assert.equal(await checkLink('u', { fetch: res(404) }), 'broken');
  assert.equal(await checkLink('u', { fetch: res(410) }), 'broken');
  assert.equal(await checkLink('u', { fetch: res(403) }), 'unknown');
  assert.equal(await checkLink('u', { fetch: res(429) }), 'unknown');
  assert.equal(await checkLink('u', { fetch: res(401) }), 'unknown');
});

test('checkLink retries HEAD 405 as GET', async () => {
  const methods = [];
  const f = async (url, o) => { methods.push(o.method); return { status: o.method === 'HEAD' ? 405 : 200 }; };
  assert.equal(await checkLink('u', { fetch: f }), 'ok');
  assert.deepEqual(methods, ['HEAD', 'GET']);
});

test('checkLink retries once on 5xx and on network errors', async () => {
  let n = 0;
  assert.equal(await checkLink('u', { fetch: async () => ({ status: ++n === 1 ? 503 : 200 }) }), 'ok');
  assert.equal(await checkLink('u', { fetch: res(500) }), 'broken');
  let calls = 0;
  const boom = async () => { calls++; throw new Error('down'); };
  assert.equal(await checkLink('u', { fetch: boom }), 'broken');
  assert.equal(calls, 2);
});

test('checkLink sends the follow-redirect and user-agent options', async () => {
  let seen;
  await checkLink('u', { fetch: async (u, o) => { seen = o; return { status: 200 }; } });
  assert.equal(seen.redirect, 'follow');
  assert.equal(seen.headers['User-Agent'], 'persona-links');
});

test('checkLink leaves non-standard statuses unknown and only 500-599 broken', async () => {
  let calls = 0;
  assert.equal(await checkLink('u', { fetch: async () => { calls++; return { status: 999 }; } }), 'unknown');
  assert.equal(calls, 1);
  calls = 0;
  assert.equal(await checkLink('u', { fetch: async () => { calls++; return { status: 503 }; } }), 'broken');
  assert.equal(calls, 2);
  let n = 0;
  assert.equal(await checkLink('u', { fetch: async () => ({ status: ++n === 1 ? 503 : 200 }) }), 'ok');
});
