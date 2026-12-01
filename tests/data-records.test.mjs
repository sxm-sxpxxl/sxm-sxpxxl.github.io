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
