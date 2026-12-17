import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { readPage, textOf, buildWith } from './helpers/site.mjs';

test('SXM Tools copy and products', () => {
  const html = readPage('/'), t = textOf(html);
  for (const s of ['I make tools for Unity developers.', 'In each one, I try to follow three principles:',
    'Easy to understand, with nothing on screen that does nothing.', 'It talks to you through hints, notices and clear errors.',
    'It respects your time and your hardware: no waiting, no wasted work.', 'Questions, ideas or a problem?',
    'Let me know, and I\'ll try to help. Known bugs are listed there too.']) assert.ok(t.includes(s), s);
  assert.match(html, /alt="SXM Tools — Intuitive\. Attentive\. Fast\."/);
  assert.match(html, /<div class="prod open"[^>]*data-key="ui-line-chart"/);
  assert.match(html, /<div class="prod"[^>]*data-key="ui-factory"/);
  assert.ok(t.includes('license MIT') && t.includes('price free') && t.includes('unity 2022.3+'));
  assert.ok(t.includes('02 / tools') && t.includes('02 / contact'));
});
// the first docs_url is UI Line Chart's, whatever its current value
const withDocs = () => readFileSync('data/products.toml', 'utf8').replace(/^docs_url = .*$/m, 'docs_url = "https://example.com/docs"');
const blankAddresses = () => readFileSync('data/products.toml', 'utf8').replace(/^(docs_url|github_url|openupm_url) = .*$/gm, '$1 = ""');
const cardOf = (out) => readFileSync(`${out}/index.html`, 'utf8').split('data-key="ui-line-chart"')[1].split('class="prod')[0];
test('UI Line Chart before the store: Docs → and «store | coming soon»', () => {
  const out = buildWith({ 'data/products.toml': withDocs() });
  const card = cardOf(out);
  assert.match(card, /Docs →/); assert.match(textOf(card), /store coming soon/);
  assert.doesNotMatch(card, /Asset Store →/); assert.doesNotMatch(card, /\$19\.99/);
});
test('UI Line Chart in the store: Asset Store → with the price and Docs ↗', () => {
  const live = readFileSync('data/live.json', 'utf8').replace('"asset_store_url": ""', '"asset_store_url": "https://assetstore.unity.com/x"');
  const card = cardOf(buildWith({ 'data/products.toml': withDocs(), 'data/live.json': live }));
  assert.match(card, /href="https:\/\/assetstore\.unity\.com\/x"[^>]*>Asset Store →/); assert.match(card, /\$19\.99/);
  assert.match(card, /href="https:\/\/example\.com\/docs"[^>]*>Docs ↗/);
});
const factoryOf = (html) => html.split('data-key="ui-factory"')[1].split('<div class="row sec">')[0];
test('real addresses: UI Line Chart shows Docs → (the store is not live yet), UI Factory shows GitHub → and OpenUPM ↗', () => {
  const html = readPage('/'), card = cardOf(`${process.cwd()}/.test-public`);
  assert.match(card, /<a class="neon" href="https:\/\/sxm-sxpxxl\.github\.io\/ui-line-chart-docs\/" target="_blank" rel="noopener">Docs →<\/a>/);
  assert.doesNotMatch(card, /Asset Store →/);
  const factory = factoryOf(html);
  assert.match(factory, /<a class="neon" href="https:\/\/github\.com\/sxm-sxpxxl\/ui-factory" target="_blank" rel="noopener">GitHub →<\/a>/);
  assert.match(factory, /<a class="lnk" href="https:\/\/openupm\.com\/packages\/com\.sxm-tools\.ui-factory\/" target="_blank" rel="noopener">OpenUPM ↗<\/a>/);
});
test('empty addresses render no links; the contact button goes to /contact/', () => {
  const out = buildWith({ 'data/products.toml': blankAddresses() });
  const html = readFileSync(`${out}/index.html`, 'utf8');
  assert.doesNotMatch(cardOf(out), /Docs →|Asset Store →/);
  assert.doesNotMatch(factoryOf(html), /GitHub →|OpenUPM ↗/);
  assert.match(html, /<a class="neon" href="\/contact\/#cfMsg">Write to me →<\/a>/);
});
test('the carousel frames and pictures are in the page', () => {
  const html = readPage('/');
  assert.match(html, /data-frames="[^"]*chart-hero\.png[^"]*chart-documentation\.png"/);
  assert.match(html, /data-frames="[^"]*factory-shapes\.png[^"]*factory-usage\.png"/);
  assert.match(html, /src="\/img\/sxm\/sxm-logo\.png"/);
});
test('the carousel markup: labelled buttons, current dot, the frame opens full screen', () => {
  const html = readPage('/');
  const gal = html.split('<div class="gal"')[1].split('</div>\n</div>')[0];
  assert.match(gal, /<button type="button" class="arr l" aria-label="Previous frame">/);
  assert.match(gal, /<button type="button" class="arr r" aria-label="Next frame">/);
  assert.match(gal, /<button type="button" class="view" aria-label="Open frame full screen"><img /);
  assert.match(gal, /<button type="button" class="dot on" aria-label="Frame 1 of 7" aria-current="true">/);
  assert.match(gal, /<button type="button" class="dot" aria-label="Frame 7 of 7">/);
  assert.match(html, /<span class="sr live" role="status" aria-live="polite"><\/span>/);
  assert.match(html, /<div class="lb" id="lb" role="dialog" aria-modal="true" aria-label="Frame full screen" tabindex="-1"><img alt="" draggable="false"><button type="button" class="lb-arr l" aria-label="Previous frame">/);
  assert.match(html, /<button type="button" class="lb-arr r" aria-label="Next frame">/);
  assert.match(html, /<div class="lb-dots"><\/div><span class="sr lb-live" role="status" aria-live="polite"><\/span>/);
});

test('the neon hides the lit picture while it waits to ignite (.logo-crop.wait)', () => {
  const css = readFileSync(new URL('../public/main.css', import.meta.url), 'utf8');
  const rule = css.match(/\.logo-crop\.wait\s*>\s*img:not\(\.off\)\s*\{([^}]*)\}/)?.[1] ?? '';
  assert.match(rule, /opacity:\s*0/);
});

// the unlit logo stands in while the neon gets ready to ignite: same size as the lit one, decorative, unseen without .wait
test('the unlit logo waits in the logo frame: a second picture, hidden unless the neon is about to ignite', () => {
  const html = readPage('/');
  const crop = html.match(/<div class="logo-crop">([\s\S]*?)<\/div>/)?.[1] ?? '';
  const imgs = crop.match(/<img[^>]*>/g) || [];
  assert.equal(imgs.length, 2);
  assert.match(imgs[0], /src="\/img\/sxm\/sxm-logo\.png"/, 'the lit one first: the neon reads the first picture');
  assert.match(imgs[1], /class="off"/); assert.match(imgs[1], /src="\/img\/sxm\/sxm-logo-off\.png"/);
  assert.match(imgs[1], /alt=""/); assert.match(imgs[1], /aria-hidden="true"/);
  const size = (f) => { const b = readFileSync(new URL(`../static/img/sxm/${f}`, import.meta.url)); return [b.readUInt32BE(16), b.readUInt32BE(20)]; };
  assert.deepEqual(size('sxm-logo-off.png'), size('sxm-logo.png'));
  const css = readFileSync(new URL('../public/main.css', import.meta.url), 'utf8');
  assert.match(css.match(/\.logo-crop \.off\s*\{([^}]*)\}/)?.[1] ?? '', /position:\s*absolute[\s\S]*opacity:\s*0/);
  assert.match(css.match(/\.logo-crop\.wait\s*>\s*\.off\s*\{([^}]*)\}/)?.[1] ?? '', /opacity:\s*1/);
  assert.match(css.match(/\.logo-crop\.wait\s*>\s*img:not\(\.off\)\s*\{([^}]*)\}/)?.[1] ?? '', /opacity:\s*0/);
});
