import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, statSync } from 'node:fs';
import { readPage, textOf } from './helpers/site.mjs';

test('Études: lead, Hanoi Tower and six earlier études with videos', () => {
  const html = readPage('/etudes/'), t = textOf(html);
  assert.ok(t.includes('Prototypes and sketches of ideas. Something bigger may grow from them.'));
  assert.ok(t.includes('It will be playable on itch.io, with the source on GitHub, once it is ready.'));
  assert.ok(t.includes('n discs: left → right') && t.includes('T(n) = 2·T(n−1) + 1'));
  const videos = [...html.matchAll(/<video([^>]*)>/g)].map(m => m[1]);
  assert.equal(videos.length, 6);
  for (const v of videos) { assert.match(v, /\bmuted\b/); assert.match(v, /\bloop\b/); assert.match(v, /\bplaysinline\b/); assert.doesNotMatch(v, /\bautoplay\b/); assert.match(v, /poster="\/video\/etudes\/[\w-]+\.jpg"/); }
  for (const y of ['done · 2022', 'done · 2021', 'done · 2020']) assert.ok(t.includes(y), y);
  const slugs = [...html.matchAll(/poster="\/video\/etudes\/([\w-]+)\.jpg"/g)].map(m => m[1]);
  assert.equal(new Set(slugs).size, 6);
  for (const s of slugs) for (const ext of ['mp4', 'jpg']) assert.ok(statSync(`static/video/etudes/${s}.${ext}`).size > 0, `${s}.${ext}`);
  assert.equal(readdirSync('static/video/etudes').length, 12);
});

test('Études: an empty repo shows no GitHub link, a filled one does', async () => {
  const { buildWith } = await import('./helpers/site.mjs');
  const { readFileSync } = await import('node:fs');
  const src = readFileSync('data/etudes.toml', 'utf8');
  // the real data: each of the six earlier études links to its own repo
  const real = [...readPage('/etudes/').matchAll(/<a class="lnk" href="(https:\/\/github\.com\/sxm-sxpxxl\/[\w-]+)" target="_blank" rel="noopener">GitHub ↗<\/a>/g)].map(m => m[1]);
  assert.equal(real.length, 6);
  assert.deepEqual(real, [...src.matchAll(/^repo = "([^"]+)"/gm)].map(m => m[1]));
  // blank repos: no link at all
  const blank = buildWith({ 'data/etudes.toml': src.replace(/^repo = .*$/gm, 'repo = ""') });
  assert.doesNotMatch(readFileSync(`${blank}/etudes/index.html`, 'utf8'), /GitHub ↗/);
  // only the first repo filled: exactly one link
  const one = buildWith({ 'data/etudes.toml': src.replace(/^repo = .*$/gm, 'repo = ""').replace('repo = ""', 'repo = "https://example.com/r"') });
  const html = readFileSync(`${one}/etudes/index.html`, 'utf8');
  assert.match(html, /<a class="lnk" href="https:\/\/example.com\/r" target="_blank" rel="noopener">GitHub ↗<\/a>/);
  assert.equal([...html.matchAll(/GitHub ↗/g)].length, 1);
});
test('Études: the title is text, with the pen\'s SVG over it hidden from screen readers', () => {
  const html = readPage('/etudes/');
  const h1 = html.match(/<h1[^>]*>([\s\S]*?)<\/h1>/)[1];
  assert.match(h1, /^<span class="et-w">Études<svg /);
  const svg = h1.match(/<svg[^>]*>/)[0];
  assert.match(svg, /class="et-pen"/);
  assert.match(svg, /aria-hidden="true"/);
  assert.match(svg, /focusable="false"/);
  assert.match(svg, /viewBox="0 -334 830.8 454"/);
  for (const id of ['etPenMask', 'etPenSweep', 'etPenCut']) assert.match(h1, new RegExp(`<mask id="${id}"`), id);
  for (const id of ['etPenRub', 'etPenSoft']) assert.doesNotMatch(h1, new RegExp(`id="${id}"`), `${id}: the eraser's unused mask is gone`);
  assert.doesNotMatch(h1, /class="et-er"/);
  assert.match(h1, /<g class="et-ms"/);
  assert.match(h1, /<path class="et-sw"/);
  assert.match(h1, /<text class="et-t" x="0" y="0">Études<\/text>/);
  const ids = [...html.matchAll(/\bid="([^"]+)"/g)].map((m) => m[1]);
  assert.equal(new Set(ids).size, ids.length, 'ids are unique on the page');
});
