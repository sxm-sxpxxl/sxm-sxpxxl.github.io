import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readPage } from './helpers/site.mjs';

const TABS = ['/', '/about/', '/etudes/', '/metta-corpse/', '/contact/'];
const anchors = (html) => [...html.matchAll(/<a\b[^>]*>/g)].map((m) => m[0]);
const hrefOf = (a) => (/\shref="([^"]*)"/.exec(a) || [])[1];

test('every outside link on every tab opens in a new tab, with rel=noopener', () => {
  let n = 0;
  for (const path of TABS) {
    for (const a of anchors(readPage(path)).filter((a) => /^https?:\/\//.test(hrefOf(a) ?? ''))) {
      n++;
      assert.match(a, /\starget="_blank"/, `${path}: ${a}`);
      assert.match(a, /\srel="[^"]*\bnoopener\b[^"]*"/, `${path}: ${a}`);
    }
  }
  assert.ok(n > 40, `${n} outside links found`);
});

test('links inside the site and mailto stay in the same tab', () => {
  let n = 0;
  for (const path of TABS) {
    for (const a of anchors(readPage(path)).filter((a) => /^(\/|#|mailto:)/.test(hrefOf(a) ?? ''))) {
      n++;
      assert.doesNotMatch(a, /\starget=/, `${path}: ${a}`);
    }
  }
  assert.ok(n > 10, `${n} inside links found`);
});
