import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readdirSync } from 'node:fs';
import { readOut } from './helpers/site.mjs';

const FAMILIES = ['Geologica', 'JetBrains Mono', 'Poiret One', 'Port Lligat Sans', 'Reenie Beanie', 'Shantell Sans', 'Long Cang', 'Lacquer'];

test('every family is self-hosted with its licence', () => {
  const css = readOut('main.css');
  for (const f of FAMILIES) {
    const slug = f.toLowerCase().replace(/ /g, '-');
    assert.ok(existsSync(`static/fonts/${slug}/OFL.txt`), `${f}: OFL.txt`);
    assert.ok(readdirSync(`static/fonts/${slug}`).some(n => n.endsWith('.woff2')), `${f}: woff2`);
    assert.match(css, new RegExp(String.raw`@font-face\{[^}]*font-family:\s*['"]?${f}['"]?`), `${f}: @font-face`);
  }
  for (const c of ['#131417', '#eef0f5', '#969ba8', '#25272e', '#28d5e4', '#fb7d22', '#66d87f']) assert.ok(css.toLowerCase().includes(c), c);
});
