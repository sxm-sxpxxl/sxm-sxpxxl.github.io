import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readPage } from './helpers/site.mjs';

const PAGES = {
  '/': ['sxm', 'SXM Tools'], '/about/': ['about', 'About'], '/etudes/': ['etudes', 'Études'],
  '/metta-corpse/': ['metta', 'Metta Corpse'], '/contact/': ['contact', 'Contact'],
};
for (const [path, [tab, title]] of Object.entries(PAGES)) {
  test(`${path} is the ${tab} tab`, () => {
    const html = readPage(path);
    assert.match(html, new RegExp(`<body[^>]*data-tab="${tab}"`));
    assert.match(html, new RegExp(`<title>persona=sxm-sxpxxl / ${title.toLowerCase()}</title>`));
  });
}
