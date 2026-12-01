import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { slugOf, plainText, productKeyOf, kiRecord, faqRecord, productLive } from '../tools/data/records.mjs';

const t = (s) => ({ type: 'title', title: s ? [{ plain_text: s }] : [] });
const rt = (s) => ({ type: 'rich_text', rich_text: s ? [{ plain_text: s }] : [] });
const sel = (s) => ({ type: 'select', select: s ? { name: s } : null });
const date = (s) => ({ type: 'date', date: s ? { start: s } : null });
const uid = (prefix, number) => ({ type: 'unique_id', unique_id: { prefix, number } });

const products = [{ key: 'ui-line-chart', name: 'UI Line Chart' }, { key: 'ui-factory', name: 'UI Factory' }];
const rels = { 'ui-line-chart': ['0.9.14', '0.9.13', '0.9.12', '0.9.11', '0.9.10'], 'ui-factory': ['7.0.2'] };
const kiPage = (over = {}) => ({ properties: {
  Title: t('Tooltip flickers at the chart edge'), ID: uid('KI', 1), Product: sel('UI Line Chart'),
  Status: sel('Investigating'), Workaround: rt('Workaround: set the tooltip offset to 4 px or more.'),
  'First affected version': rt('0.9.12'), 'Fix version': rt(''), Reported: date('2026-10-12'), ...over } });

const sampleKi = JSON.parse(readFileSync('data/known-issues.json', 'utf8')).items;
const sampleFaq = JSON.parse(readFileSync('data/faq.json', 'utf8')).items;
const { body_html, ...firstKi } = sampleKi[0];
const { answer_html, ...firstFaq } = sampleFaq[2];

test('slugOf', () => {
  assert.equal(slugOf('Can I use UI Factory in a commercial project?'), 'can-i-use-ui-factory-in-a-commercial-project');
  assert.equal(slugOf('Tooltip flickers at the chart edge'), 'tooltip-flickers-at-the-chart-edge');
  assert.equal(slugOf('  --A & B!! '), 'a-b');
});

test('plainText', () => {
  assert.equal(plainText(t('A')), 'A');
  assert.equal(plainText(sel('X')), 'X');
  assert.equal(plainText(sel(null)), '');
  assert.equal(plainText({ type: 'url', url: null }), '');
  assert.equal(plainText(date('2026-01-02')), '2026-01-02');
  assert.equal(plainText(uid('KI', 7)), '7');
  assert.equal(plainText(undefined), '');
});

test('productKeyOf', () => {
  assert.equal(productKeyOf('ui-factory', products), 'ui-factory');
  assert.equal(productKeyOf('UI Line Chart', products), 'ui-line-chart');
  assert.equal(productKeyOf('Nope', products), null);
});

test('kiRecord matches the first sample record', () => {
  const { record, warnings } = kiRecord(kiPage(), products, rels);
  assert.deepEqual(record, firstKi);
  assert.deepEqual(Object.keys(record), Object.keys(firstKi));
  assert.deepEqual(warnings, []);
});

test('kiRecord wontfix', () => {
  const { record } = kiRecord(kiPage({ Status: sel("Won't fix") }), products, rels);
  assert.equal(record.status, 'wontfix');
  assert.equal(record.fix, 'not planned');
});

test('kiRecord unknown product, missing id, missing reported, unknown status', () => {
  let r = kiRecord(kiPage({ Product: sel('Nope') }), products, rels);
  assert.equal(r.record, null);
  assert.match(r.warnings[0], /^KI-1: /);
  r = kiRecord(kiPage({ ID: { type: 'unique_id', unique_id: null } }), products, rels);
  assert.equal(r.record, null);
  assert.equal(r.warnings.length, 1);
  r = kiRecord(kiPage({ Reported: date(null) }), products, rels);
  assert.equal(r.record.reported, '—');
  assert.match(r.warnings[0], /^KI-1: /);
  r = kiRecord(kiPage({ Status: sel('Weird') }), products, rels);
  assert.equal(r.record, null);
  assert.match(r.warnings[0], /^KI-1: /);
});

test('kiRecord prefixes version warnings', () => {
  const { record, warnings } = kiRecord(kiPage({ Status: sel('Fixed') }), products, rels);
  assert.ok(record);
  assert.ok(warnings.length > 0 && warnings.every((w) => w.startsWith('KI-1: ')));
});

test('faqRecord matches the sample record', () => {
  const page = { properties: { Question: t('Can I use UI Factory in a commercial project?'), ID: uid('FAQ', 3), Product: sel('ui-factory') } };
  const { record, warnings } = faqRecord(page, products);
  assert.deepEqual(record, firstFaq);
  assert.deepEqual(Object.keys(record), Object.keys(firstFaq));
  assert.deepEqual(warnings, []);
  assert.equal(faqRecord({ properties: { ...page.properties, ID: uid('FAQ', null) } }, products).record, null);
  assert.equal(faqRecord({ properties: { ...page.properties, Product: sel('x') } }, products).record, null);
});

test('productLive', () => {
  const page = { properties: { Key: t('ui-line-chart'), Price: rt('$19.99'), 'Asset Store URL': { type: 'url', url: null } } };
  assert.deepEqual(productLive(page), { key: 'ui-line-chart', price: '$19.99', asset_store_url: '' });
});

const num = (n) => ({ type: 'number', number: n });
const status = (s) => ({ type: 'status', status: s ? { name: s } : null });

test('plainText reads status and number', () => {
  assert.equal(plainText(status('Fixed')), 'Fixed');
  assert.equal(plainText(status(null)), '');
  assert.equal(plainText(num(19.99)), '19.99');
  assert.equal(plainText(num(null)), '');
});

test('kiRecord accepts a Notion status property and a curly apostrophe', () => {
  let r = kiRecord(kiPage({ Status: status('Investigating') }), products, rels);
  assert.equal(r.record.status, 'investigating');
  assert.deepEqual(r.warnings, []);
  r = kiRecord(kiPage({ Status: sel('Won\u2019t fix') }), products, rels);
  assert.equal(r.record.status, 'wontfix');
});

test('kiRecord and faqRecord warn about a missing property, an unsupported type and an empty title', () => {
  const noStatus = kiPage();
  delete noStatus.properties.Status;
  let r = kiRecord(noStatus, products, rels);
  assert.ok(r.warnings.includes('KI-1: property "Status" is missing'));
  r = kiRecord(kiPage({ Status: { type: 'formula', formula: {} } }), products, rels);
  assert.ok(r.warnings.includes('KI-1: property "Status" has type "formula", which is not supported'));
  r = kiRecord(kiPage({ Title: t('') }), products, rels);
  assert.equal(r.record, null);
  assert.ok(r.warnings.some((w) => /^KI-1: empty title, skipped/.test(w)));
  // a database that keeps Notion's default title column "Name"
  const named = kiPage();
  named.properties.Name = named.properties.Title;
  delete named.properties.Title;
  r = kiRecord(named, products, rels);
  assert.equal(r.record, null);
  assert.ok(r.warnings.includes('KI-1: property "Title" is missing'));

  const faq = { properties: { Name: t('Q?'), ID: uid('FAQ', 3), Product: sel('ui-factory') } };
  r = faqRecord(faq, products);
  assert.equal(r.record, null);
  assert.ok(r.warnings.includes('FAQ-3: property "Question" is missing'));
  assert.ok(r.warnings.includes('FAQ-3: empty question, skipped'));
});

test('productLive formats a number price as dollars and zero or empty as free', () => {
  const price = (n, w = []) => productLive({ properties: { Key: t('ui-line-chart'), Price: num(n), 'Asset Store URL': { type: 'url', url: null } } }, w).price;
  assert.equal(price(19.99), '$19.99');
  assert.equal(price(20), '$20');
  assert.equal(price(19.5), '$19.50');
  assert.equal(price(0), 'free');
  const w = [];
  assert.equal(price(null, w), 'free');
  assert.deepEqual(w, ['product "ui-line-chart": price is empty, shown as free']);
  const w0 = [];
  assert.equal(price(0, w0), 'free');
  assert.deepEqual(w0, []);
  const w2 = [];
  assert.equal(price(19.999, w2), '$20.00');
  assert.equal(price(19.994, w2), '$19.99');
  assert.equal(price(19.99, w2), '$19.99');
  assert.deepEqual(w2, ['product "ui-line-chart": price 19.999 rounded to $20.00', 'product "ui-line-chart": price 19.994 rounded to $19.99']);
});

test('productLive leaves a negative number price empty and warns naming the product', () => {
  const w = [];
  const row = productLive({ properties: { Key: t('ui-line-chart'), Price: num(-5), 'Asset Store URL': { type: 'url', url: null } } }, w);
  assert.equal(row.price, '');
  assert.deepEqual(w, ['product "ui-line-chart": negative price, left empty']);
});

test('productLive keeps a text price as typed and plainText keeps plain numbers', () => {
  const page = { properties: { Key: t('k'), Price: rt(' from $5 '), 'Asset Store URL': { type: 'url', url: null } } };
  assert.equal(productLive(page).price, 'from $5');
  assert.equal(plainText(num(20)), '20');
});

test('productLive reads a number price and warns about a missing property', () => {
  const warnings = [];
  const row = productLive({ properties: { Key: t('ui-line-chart'), Price: num(19.99) } }, warnings);
  assert.equal(row.price, '$19.99');
  assert.deepEqual(warnings, ['product "ui-line-chart": property "Asset Store URL" is missing']);
  const w2 = [];
  productLive({ properties: { Key: t('k'), Price: rt('$5'), 'Asset Store URL': { type: 'url', url: null } } }, w2);
  assert.deepEqual(w2, []);
});

const rel = (...ids) => ({ type: 'relation', relation: ids.map((id) => ({ id })), has_more: false });
const LINE = '11111111-aaaa-4aaa-8aaa-111111111111', FACT = '22222222-bbbb-4bbb-8bbb-222222222222';
const pageKeys = { [LINE.replace(/-/g, '')]: 'ui-line-chart', [FACT.replace(/-/g, '')]: 'ui-factory' };

test('a relation product resolves to the key of the related products row', () => {
  let r = kiRecord(kiPage({ Product: rel(LINE) }), products, rels, pageKeys);
  assert.equal(r.record.product, 'ui-line-chart');
  assert.deepEqual(r.warnings, []);
  r = kiRecord(kiPage({ Product: rel(FACT.toUpperCase().replace(/-/g, '')) }), products, rels, pageKeys);
  assert.equal(r.record.product, 'ui-factory');
  const faq = { properties: { Question: t('Q?'), ID: uid('FAQ', 3), Product: rel(FACT) } };
  r = faqRecord(faq, products, pageKeys);
  assert.equal(r.record.product, 'ui-factory');
  assert.deepEqual(r.warnings, []);
});

test('a relation product that is empty, unknown, double or cut off skips the record with a warning', () => {
  const faq = (Product) => ({ properties: { Question: t('Q?'), ID: uid('FAQ', 3), Product } });
  const cases = [
    [rel(), /no product/],
    [rel('99999999-cccc-4ccc-8ccc-999999999999'), /not in the products database/],
    [rel(LINE, FACT), /more than one product/],
    [{ ...rel(LINE), has_more: true }, /more than 25|has_more|too many/],
    [rel(LINE, FACT), /more than one product/],
  ];
  for (const [prop, re] of cases) {
    let r = kiRecord(kiPage({ Product: prop }), products, rels, pageKeys);
    assert.equal(r.record, null);
    assert.ok(r.warnings.some((w) => w.startsWith('KI-1: ') && re.test(w) && w.endsWith(', skipped')), r.warnings.join('|'));
    r = faqRecord(faq(prop), products, pageKeys);
    assert.equal(r.record, null);
    assert.ok(r.warnings.some((w) => w.startsWith('FAQ-3: ') && re.test(w) && w.endsWith(', skipped')), r.warnings.join('|'));
  }
});

test('a relation to a row whose key is not a manual product skips the record', () => {
  const r = kiRecord(kiPage({ Product: rel(LINE) }), products, rels, { [LINE.replace(/-/g, '')]: 'ui-other' });
  assert.equal(r.record, null);
  assert.ok(r.warnings.some((w) => /unknown product "ui-other", skipped$/.test(w)));
});

test('a select product still works next to a page map', () => {
  assert.equal(kiRecord(kiPage(), products, rels, pageKeys).record.product, 'ui-line-chart');
});
