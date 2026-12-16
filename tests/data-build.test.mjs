import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, writeFileSync, mkdtempSync, readdirSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { spawnSync } from 'node:child_process';
import { buildData, missingSources } from '../tools/data/build.mjs';
import { parseProducts, downloadImages } from '../tools/data/build-data.mjs';
import { SourceError } from '../tools/data/sources.mjs';

const read = (p) => JSON.parse(readFileSync(new URL(`../${p}`, import.meta.url), 'utf8'));
const sampleKi = read('data/known-issues.json');
const sampleFaq = read('data/faq.json');
const sampleLive = read('data/live.json');

const t = (s) => ({ type: 'title', title: [{ plain_text: s }] });
const rt = (s) => ({ type: 'rich_text', rich_text: s ? [{ plain_text: s }] : [] });
const sel = (s) => ({ type: 'select', select: { name: s } });
const PAGE_ID = { 'ui-line-chart': '11111111-aaaa-4aaa-8aaa-111111111111', 'ui-factory': '22222222-bbbb-4bbb-8bbb-222222222222' };
const rel = (key) => ({ type: 'relation', relation: [{ id: PAGE_ID[key] }], has_more: false });
const keyOfName = (n) => (/factory/i.test(n) ? 'ui-factory' : 'ui-line-chart');
const date = (s) => ({ type: 'date', date: { start: s } });
const uid = (prefix, number) => ({ type: 'unique_id', unique_id: { prefix, number } });
const run = (plain, ann = {}) => ({ plain_text: plain, href: null, annotations: ann });
const blk = (type, rich, extra = {}) => ({ id: `${Math.random()}`.replace('.', 'a'), type, has_children: false, [type]: { rich_text: rich, ...extra } });
const para = (s) => blk('paragraph', [run(s)]);

const ki = (n, title, product, status, line, first, fix, reported) => ({ id: `ki-${n}`, properties: {
  Title: t(title), ID: uid('KI', n), Product: rel(keyOfName(product)), Status: sel(status), Workaround: rt(line),
  'First affected version': rt(first), 'Fix version': rt(fix), Reported: date(reported) } });

const kiPages = [
  ki(4, 'Mesh cache grows after domain reload', 'ui-factory', 'Fixed', 'Fixed in 7.0.2.', '7.0.0', '7.0.2', '2026-07-14'),
  ki(2, 'CSV import ignores a quoted header row', 'ui-line-chart', 'Planned', 'Workaround: remove the quotes from the header.', '0.9.10', '0.9.15', '2026-10-03'),
  ki(3, 'No support for Unity 2021', 'UI Factory', "Won't fix", 'The minimum is 2022.3.', '', '', '2026-08-21'),
  ki(1, 'Tooltip flickers at the chart edge', 'UI Line Chart', 'Investigating', 'Workaround: set the tooltip offset to 4 px or more.', '0.9.12', '', '2026-10-12'),
];
const kiBodies = {
  'ki-1': [
    para('When the pointer is within a few pixels of the plot edge, the point tooltip switches sides every frame and appears to flicker.'),
    blk('heading_3', [run('Workaround')]),
    blk('numbered_list_item', [run('Select the chart in UI Builder and open '), run('Point Tooltip', { bold: true }), run('.')]),
    blk('numbered_list_item', [run('Set '), run('Offset', { bold: true }), run(' to 4 px or more.')]),
  ],
  'ki-2': [
    blk('paragraph', [run('A CSV dataset whose header row is wrapped in quotes is read as data, so the first point becomes '), run('NaN', { code: true }), run('.')]),
    blk('heading_3', [run('Workaround')]),
    blk('code', [run('x,y        ← instead of  "x","y"\n0,6\n2,5')], { language: 'plain text' }),
  ],
  'ki-3': [para('UI Factory relies on mesh APIs that appeared in Unity 2022.3. Back-porting would mean a second code path for an old editor, so it is not planned.')],
  'ki-4': [para('After every domain reload the factory kept the previous meshes alive. Update to 7.0.2.')],
};

const faq = (n, question, product) => ({ id: `faq-${n}`, properties: { Question: t(question), ID: uid('FAQ', n), Product: rel(keyOfName(product)) } });
const faqPages = [
  faq(3, 'Can I use UI Factory in a commercial project?', 'ui-factory'),
  faq(1, 'Which Unity versions are supported?', 'ui-line-chart'),
  faq(4, 'How do I install it?', 'ui-factory'),
  faq(2, 'Can I update the chart from my own script while the game runs?', 'ui-line-chart'),
];
const faqBodies = Object.fromEntries(sampleFaq.items.map((r) => [`faq-${r.id}`, [para(r.answer_html.replace(/^<p>|<\/p>$/g, ''))]]));

const productRow = (key, price, url = null) => ({ id: PAGE_ID[key], properties: { Key: t(key), Price: typeof price === 'number' ? { type: 'number', number: price } : rt(price), 'Asset Store URL': { type: 'url', url } } });

const sources = {
  notion: { known_issues: 'db-ki', faq: 'db-faq', products: 'db-products' },
  packages: {
    'ui-line-chart': { repo: 'sxm/ui-line-chart', package_json: 'Packages/chart/package.json' },
    'ui-factory': { repo: 'sxm/ui-factory', package_json: 'package.json' },
  },
};
const products = [{ key: 'ui-line-chart', name: 'UI Line Chart' }, { key: 'ui-factory', name: 'UI Factory' }];

function fakes({ price = 19.99, edited, imageUrl = 'https://s3.example/a.png?sig=1', faqRows = faqPages, productRows } = {}) {
  const bodies = { ...kiBodies, ...faqBodies };
  if (imageUrl) bodies['ki-3'] = [...kiBodies['ki-3'], { id: 'abcd-1234', type: 'image', has_children: false, ...(edited ? { last_edited_time: edited } : {}), image: { type: 'file', file: { url: imageUrl }, caption: [] } }];
  const rows = productRows ?? [productRow('ui-line-chart', price), productRow('ui-factory', 0)];
  return {
    notion: {
      queryAll: async (db) => ({ 'db-ki': kiPages, 'db-faq': faqRows, 'db-products': rows })[db],
      blocksAll: async (id) => bodies[id] ?? [],
    },
    github: {
      tags: async (repo) => (repo.endsWith('chart')
        ? ['v0.9.10', 'v0.9.11', 'v0.9.12', 'v0.9.13', 'v0.9.14', 'nightly']
        : ['7.0.2', '7.0.1', '7.0.0', '6.2.0', '6.1.3']),
      file: async (repo, path, ref) => {
        if (repo.endsWith('chart')) assert.equal(ref, 'v0.9.14');
        else assert.equal(ref, '7.0.2');
        return JSON.stringify({ name: 'x', unity: repo.endsWith('chart') ? '6000.0' : '2022.3' });
      },
    },
  };
}
const build = (opts) => buildData({ ...fakes(opts), sources, products });

test('buildData reproduces the sample files', async () => {
  const { files, warnings } = await build({ imageUrl: null });
  assert.deepEqual(JSON.parse(files['known-issues.json']), sampleKi);
  assert.deepEqual(JSON.parse(files['faq.json']), sampleFaq);
  assert.deepEqual(JSON.parse(files['live.json']), sampleLive);
  assert.deepEqual(warnings, []);
  for (const text of Object.values(files)) assert.ok(text.endsWith('}\n') && text.startsWith('{\n  '));
});

test('a web link in a known issue or FAQ body opens in a new tab with rel=noopener; the page adds nothing at run time', async () => {
  const f = fakes({ imageUrl: null });
  const link = blk('paragraph', [run('See '), { plain_text: 'the docs', href: 'https://example.com/docs', annotations: {} }, run('.')]);
  const first = f.notion.blocksAll;
  f.notion.blocksAll = async (id) => (id === 'ki-1' || id === 'faq-1' ? [...(await first(id)), link] : first(id));
  const { files } = await buildData({ ...f, sources, products });
  const a = '<a href="https://example.com/docs" target="_blank" rel="noopener">the docs</a>';
  assert.ok(JSON.parse(files['known-issues.json']).items.find((r) => r.id === 1).body_html.includes(a));
  assert.ok(JSON.parse(files['faq.json']).items.find((r) => r.id === 1).answer_html.includes(a));
  const page = readFileSync(new URL('../static/js/pages/contact.js', import.meta.url), 'utf8');
  assert.doesNotMatch(page, /\.ki-body a\[href/, 'no runtime pass over record links');
});

test('records come out sorted by id', async () => {
  const { files } = await build({ imageUrl: null });
  assert.deepEqual(JSON.parse(files['known-issues.json']).items.map((r) => r.id), [1, 2, 3, 4]);
});

test('hash ignores temporary image urls but follows the data', async () => {
  const a = await build({ imageUrl: 'https://s3.example/a.png?sig=1' });
  const b = await build({ imageUrl: 'https://s3.example/a.png?sig=2' });
  assert.equal(a.images.length, 1);
  assert.equal(a.hash, b.hash);
  assert.match(a.hash, /^[0-9a-f]{64}$/);
  assert.notEqual(a.hash, (await build({ imageUrl: 'https://s3.example/a.png?sig=1', price: 24.99 })).hash);
  assert.notEqual(a.hash, (await build({ imageUrl: null })).hash);
});

test('a replaced picture or a newer block changes the hash; page order does not', async () => {
  const base = await build({ imageUrl: 'https://s3.example/p/a.png?sig=1', edited: '2026-12-01T10:00:00.000Z' });
  const sameFile = await build({ imageUrl: 'https://s3.example/p/a.png?sig=2&x=3#h', edited: '2026-12-01T10:00:00.000Z' });
  assert.equal(base.hash, sameFile.hash);
  assert.notEqual(base.hash, (await build({ imageUrl: 'https://s3.example/p/b.png?sig=1', edited: '2026-12-01T10:00:00.000Z' })).hash);
  assert.notEqual(base.hash, (await build({ imageUrl: 'https://s3.example/p/a.png?sig=1', edited: '2026-12-02T10:00:00.000Z' })).hash);
  const f = fakes({ imageUrl: 'https://s3.example/p/a.png?sig=1' });
  const first = f.notion.blocksAll;
  f.notion.blocksAll = async (id) => (id === 'ki-4'
    ? [...(await first(id)), { id: 'ffff-0001', type: 'image', has_children: false, image: { type: 'external', external: { url: 'https://x.example/z.png' }, caption: [] } }]
    : first(id));
  const withTwo = await buildData({ ...f, sources, products });
  const reversed = { ...f, notion: { ...f.notion, queryAll: async (db) => (await f.notion.queryAll(db)).slice().reverse() } };
  assert.equal(withTwo.hash, (await buildData({ ...reversed, sources, products })).hash);
});

test('a source error from notion rejects buildData with the same error', async () => {
  const f = fakes();
  const boom = new SourceError('notion: 401', { source: 'notion', status: 401 });
  f.notion.queryAll = async () => { throw boom; };
  await assert.rejects(buildData({ ...f, sources, products }), (err) => err === boom);
});

test('an empty FAQ database gives an empty list without warnings', async () => {
  const { files, warnings } = await build({ imageUrl: null, faqRows: [] });
  assert.deepEqual(JSON.parse(files['faq.json']), { items: [] });
  assert.deepEqual(warnings, []);
});

test('a product without a row keeps empty price and link and warns', async () => {
  const { files, warnings } = await build({ imageUrl: null, productRows: [productRow('ui-factory', 'free')] });
  const live = JSON.parse(files['live.json']).products['ui-line-chart'];
  assert.equal(live.price, '');
  assert.equal(live.asset_store_url, '');
  assert.equal(live.version, '0.9.14');
  // records related to the missing row are skipped too, each with its own warning
  assert.ok(warnings.some((w) => /^ui-line-chart: no row in the products database/.test(w)));
  assert.ok(warnings.some((w) => /^KI-1: the related product is not in the products database, skipped$/.test(w)));
  assert.equal(warnings.length, 5);
});

test('a product with only pre-release tags has no version and no releases; unity is read at the newest tag', async () => {
  const seen = [];
  const f = fakes({ imageUrl: null });
  f.github = {
    tags: async (repo) => (repo.endsWith('chart') ? ['v0.9.15-beta', 'v0.9.14-beta'] : ['7.0.2', '7.0.1']),
    file: async (repo, path, ref) => { seen.push(ref); return JSON.stringify({ unity: '6000.0' }); },
  };
  const { files, warnings } = await buildData({ ...f, sources, products });
  assert.deepEqual(seen, ['v0.9.15-beta', '7.0.2']);
  const live = JSON.parse(files['live.json']).products['ui-line-chart'];
  assert.equal(live.version, '');
  assert.deepEqual(live.versions, []);
  assert.equal(live.unity, '6.0+');
  assert.ok(!warnings.some((w) => /no release tags/.test(w)));
});

test('a product without any tag has empty unity and the no-tags warning', async () => {
  const f = fakes({ imageUrl: null });
  f.github = { tags: async (repo) => (repo.endsWith('chart') ? [] : ['7.0.2']), file: async () => JSON.stringify({ unity: '6000.0' }) };
  const { files, warnings } = await buildData({ ...f, sources, products });
  const live = JSON.parse(files['live.json']).products['ui-line-chart'];
  assert.deepEqual([live.version, live.versions, live.unity], ['', [], '']);
  assert.ok(warnings.includes('ui-line-chart: no release tags found'));
});

test('when a plain and a suffixed tag collapse, package.json is read at the plain tag', async () => {
  const seen = [];
  const f = fakes({ imageUrl: null });
  f.github = {
    tags: async (repo) => (repo.endsWith('chart') ? ['v0.9.14-beta', 'v0.9.14'] : ['7.0.2']),
    file: async (repo, path, ref) => { seen.push(ref); return JSON.stringify({ unity: '6000.0' }); },
  };
  await buildData({ ...f, sources, products });
  assert.deepEqual(seen, ['v0.9.14', '7.0.2']);
});

test('missingSources names every empty value', () => {
  assert.deepEqual(missingSources(sources, products), []);
  const empty = { notion: { known_issues: '', faq: '', products: '' },
    packages: { 'ui-line-chart': { repo: '', package_json: '' }, 'ui-factory': { repo: '', package_json: '' } } };
  assert.deepEqual(missingSources(empty, products), [
    'notion.known_issues', 'notion.faq', 'notion.products',
    'packages.ui-line-chart.repo', 'packages.ui-line-chart.package_json',
    'packages.ui-factory.repo', 'packages.ui-factory.package_json',
  ]);
});

test('parseProducts reads key and name from products.toml', () => {
  const list = parseProducts(readFileSync(new URL('../data/products.toml', import.meta.url), 'utf8'));
  assert.deepEqual(list, products);
});

test('downloadImages fetches https only and stays inside the folder', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'img-'));
  const seen = [];
  const fetch = async (url) => { seen.push(url); return new Response(new Uint8Array([1, 2, 3])); };
  const warnings = await downloadImages([
    { blockId: 'a', url: 'https://s3.example/a.png?sig=1', file: 'a.png' },
    { blockId: 'b', url: 'http://s3.example/b.png', file: 'b.png' },
    { blockId: 'c', url: 'file:///etc/passwd', file: 'c.png' },
    { blockId: 'd', url: 'https://s3.example/d.png', file: '../d.png' },
  ], dir, { fetch });
  assert.deepEqual(seen, ['https://s3.example/a.png?sig=1']);
  assert.deepEqual(readdirSync(dir), ['a.png']);
  assert.equal(warnings.length, 3);
  assert.ok(!existsSync(join(dir, '..', 'd.png')));
});

test('downloadImages turns a failed download into a SourceError', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'img-'));
  const fetch = async () => new Response('no', { status: 403 });
  await assert.rejects(downloadImages([{ blockId: 'a', url: 'https://s3.example/a.png', file: 'a.png' }], dir, { fetch, sleep: async () => {} }),
    (err) => err instanceof SourceError && err.source === 'notion' && err.status === 403);
});

test('CLI: usage, sources file and token problems all exit 2 without touching the network', () => {
  const cli = new URL('../tools/data/build-data.mjs', import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1');
  const env = { ...process.env, NOTION_TOKEN: 'x', GH_DATA_TOKEN: 'x' };
  const dir = mkdtempSync(join(tmpdir(), 'out-'));
  const emptyFile = join(dir, 'empty.json');
  writeFileSync(emptyFile, JSON.stringify({ notion: { known_issues: '', faq: '', products: '' }, packages: {} }));
  const badFile = join(dir, 'bad.json');
  writeFileSync(badFile, '{ not json');
  const go = (argv, e = env) => spawnSync(process.execPath, [cli, ...argv], { env: e, encoding: 'utf8' });

  assert.equal(go([]).status, 2);
  let r = go(['--out', dir, '--img', dir, '--sources', emptyFile]);
  assert.equal(r.status, 2);
  assert.match(r.stderr, /notion\.known_issues/);
  assert.match(r.stderr, /packages\.ui-line-chart\.repo/);
  r = go(['--out', dir, '--img', dir, '--sources', badFile]);
  assert.equal(r.status, 2);
  assert.match(r.stderr, /cannot read sources file/);
  assert.doesNotMatch(r.stderr, /\n\s+at /);
  r = go(['--out', dir, '--img', dir, '--sources', join(dir, 'missing.json')]);
  assert.equal(r.status, 2);
  const noToken = { ...process.env };
  delete noToken.NOTION_TOKEN;
  r = go(['--out', dir, '--img', dir, '--sources', emptyFile], noToken);
  assert.equal(r.status, 2);
  assert.match(r.stderr, /NOTION_TOKEN/);
});

test('CLI refuses --out data outside CI and does not touch the samples', () => {
  const cli = new URL('../tools/data/build-data.mjs', import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1');
  const env = { ...process.env, NOTION_TOKEN: 'x', GH_DATA_TOKEN: 'x' };
  delete env.CI;
  const r = spawnSync(process.execPath, [cli, '--out', 'data', '--img', mkdtempSync(join(tmpdir(), 'img-'))], { env, encoding: 'utf8' });
  assert.equal(r.status, 2);
  assert.match(r.stderr, /overwrite the committed samples/);
  assert.match(r.stderr, /\.data-live/);
});
