import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { buildWith, readPage, textOf } from './helpers/site.mjs';

const live = {
  products: {
    'ui-line-chart': { version: '0.9.99', versions: ['0.9.99', '0.9.14'], unity: '6.3+', price: '$24.99', asset_store_url: 'https://assetstore.unity.com/packages/x' },
    'ui-factory': { version: '7.0.2', versions: ['7.0.2', '7.0.1', '7.0.0', '6.2.0', '6.1.3'], unity: '2022.3+', price: 'free', asset_store_url: '' },
  },
};

test('products.toml no longer holds the live fields', () => {
  const toml = readFileSync(new URL('../data/products.toml', import.meta.url), 'utf8');
  assert.ok(!/^\s*(version|versions|unity|price|asset_store_url)\s*=/m.test(toml));
});

test('the pages take version, unity, price and the store link from data/live.json', () => {
  const out = buildWith({ 'data/live.json': JSON.stringify(live) });
  const read = (p) => readFileSync(`${out}${p}index.html`, 'utf8');
  const home = read('/'), t = textOf(home);
  assert.ok(t.includes('0.9.99') && t.includes('6.3+') && t.includes('$24.99'));
  assert.match(home, /<a class="neon" href="https:\/\/assetstore\.unity\.com\/packages\/x" target="_blank" rel="noopener">Asset Store →<\/a>/);
  const chart = home.slice(home.indexOf('data-key="ui-line-chart"'), home.indexOf('data-key="ui-factory"'));
  assert.ok(!chart.includes('coming soon'));
  const contact = read('/contact/');
  assert.match(contact, /<select id="cfPkg">[\s\S]*?<option value="0\.9\.99" selected>0\.9\.99<span class="cf-tag"><i> · <\/i>latest<\/span>/);
  assert.ok(contact.includes('"versions":["0.9.99","0.9.14"]'));
});

test('a product without releases: no version badge, "not released yet" in the Contact form, no versions in the data', () => {
  const none = { ...live, products: { ...live.products, 'ui-line-chart': { version: '', versions: [], unity: '6.0+', price: '$19.99', asset_store_url: '' } } };
  const out = buildWith({ 'data/live.json': JSON.stringify(none) });
  const read = (p) => readFileSync(`${out}${p}index.html`, 'utf8');
  const home = read('/');
  const chart = home.slice(home.indexOf('data-key="ui-line-chart"'), home.indexOf('data-key="ui-factory"'));
  assert.ok(!chart.includes('<i>version</i>'));
  assert.ok(chart.includes('<i>unity</i>') && /<i>(store|price)<\/i>/.test(chart));
  const factory = home.slice(home.indexOf('data-key="ui-factory"'));
  assert.ok(factory.includes('<i>version</i>'));
  const contact = read('/contact/');
  assert.doesNotMatch(contact, /<select id="cfPkg"/);
  assert.match(contact, /<span class="cf-nov" id="cfPkg">not released yet<\/span>/);
  assert.ok(contact.includes('"key":"ui-line-chart","name":"UI Line Chart","versions":[]'));
});
