import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readPage, readOut, textOf, buildWith } from './helpers/site.mjs';
import { readFileSync } from 'node:fs';

// textOf puts a space where a tag was, so a link followed by a full stop reads "Tools .": close that gap
const prose = (html) => textOf(html).replace(/ ([.,’])/g, '$1');

test('About text, portrait and buttons', () => {
  const html = readPage('/about/'), t = prose(html);
  for (const s of ['I\'m Alexey Pestov, a game developer who makes tools for Unity.', 'They\'ve pulled at me since I was a kid.',
    'That\'s why I started SXM Tools.', 'That\'s why I started Études.', 'That\'s why I started Metta Corpse.']) assert.ok(t.includes(s), s);
  assert.ok(!/degree/i.test(t));
  assert.match(html, /<a[^>]*href="\/"[^>]*>SXM Tools<\/a>/); assert.match(html, /<a[^>]*href="\/etudes\/"[^>]*>Études<\/a>/);
  assert.match(html, /<a[^>]*href="\/metta-corpse\/"[^>]*>Metta Corpse<\/a>/);
  assert.match(html, /<img[^>]*src="\/img\/about\/portrait\.jpg"[^>]*alt="Alexey Pestov"/);
  assert.match(html, /<a class="neon"[^>]*href="\/contact\/#cfMsg"[^>]*>Write to me →/);
  assert.ok(t.includes('01 / about') && t.includes('01 / credits'));
});
test('About: two photos in the portrait, the studio one on top for the crackle, a credit for the sound', () => {
  const html = readPage('/about/');
  const imgs = [...html.match(/<div class="portrait photo">([\s\S]*?)<\/div>/)[1].matchAll(/<img[^>]*>/g)].map((m) => m[0]);
  assert.equal(imgs.length, 2);
  assert.match(imgs[0], /src="\/img\/about\/portrait\.jpg"[^>]*alt="Alexey Pestov"/);
  assert.match(imgs[1], /src="\/img\/about\/portrait-2\.jpg"/);
  assert.match(imgs[1], /class="ph-alt"/); assert.match(imgs[1], /alt=""/); assert.match(imgs[1], /aria-hidden="true"/);
  assert.match(imgs[1], /width="750"/); assert.match(imgs[1], /height="1000"/);
  const jpg = readFileSync('static/img/about/portrait-2.jpg');
  assert.ok(jpg.length <= 300 * 1024, `${jpg.length} bytes`);
  let i = 2, w = 0, h = 0;   // the SOF marker holds the size
  while (i < jpg.length) {
    const m = jpg[i + 1], len = jpg.readUInt16BE(i + 2);
    if (m >= 0xC0 && m <= 0xCF && ![0xC4, 0xC8, 0xCC].includes(m)) { h = jpg.readUInt16BE(i + 5); w = jpg.readUInt16BE(i + 7); break; }
    i += 2 + len;
  }
  assert.deepEqual([w, h], [750, 1000]);
  const trp = readFileSync('data/credits.toml', 'utf8').split('\n').find((l) => l.includes('Light switch, fluorescent flickering electric bulb'));
  assert.match(trp, /use = "the crackle of the neon logo and the photos on About"/);
});
test('About: the studio photo lies over the forest one and shows by the class of the portrait, with no fade', () => {
  const css = readOut('main.css');
  const alt = css.match(/\.portrait \.ph-alt\s*\{([^}]*)\}/)?.[1] ?? '';
  assert.match(alt, /position:\s*absolute/); assert.match(alt, /inset:\s*0/); assert.match(alt, /opacity:\s*0/);
  const on = css.match(/\.portrait\.ph-b \.ph-alt\s*\{([^}]*)\}/)?.[1] ?? '';
  assert.match(on, /opacity:\s*1/);
  assert.doesNotMatch(alt + on, /transition/);
});
test('About: LinkedIn and GitHub link to the real addresses', () => {
  const html = readPage('/about/');
  assert.match(html, /<a class="lnk" href="https:\/\/www\.linkedin\.com\/in\/alexey-pestov\/" target="_blank" rel="noopener">LinkedIn ↗<\/a>/);
  assert.match(html, /<a class="lnk" href="https:\/\/github\.com\/sxm-sxpxxl" target="_blank" rel="noopener">GitHub ↗<\/a>/);
});
test('About: LinkedIn and GitHub are not shown while their addresses are empty', () => {
  const data = readFileSync('data/credits.toml', 'utf8').replace(/^linkedin = .*$/m, 'linkedin = ""').replace(/^github = .*$/m, 'github = ""');
  const t = textOf(readFileSync(`${buildWith({ 'data/credits.toml': data })}/about/index.html`, 'utf8'));
  assert.ok(!t.includes('LinkedIn') && !t.includes('GitHub'));
});
test('credits: everyone named, the long group folded', () => {
  const html = readPage('/about/'), t = prose(html);
  for (const who of ['Kevin MacLeod', 'Memoraphile', 'Jovica', 'Badgie42', 'Nosebleed Cinema', 'bassimat (MANTICE)', 'Sadiquecat', 'DeVern', 'steaq', 'BrainClaim', '3bagbrew', 'heyheytheree', 'KorgMS2000B', 'TRP', 'samwd', 'oscaraudiogeek', 'rylandbrooks']) assert.ok(t.includes(who), who);
  assert.equal([...html.matchAll(/class="cr-p"/g)].length, 17);
  assert.equal([...html.matchAll(/href="https:\/\/(incompetech\.com|opengameart\.org|freesound\.org)[^"]+"/g)].length, 21);
  assert.equal([...html.matchAll(/<details class="cr-more"/g)].length, 1);
  assert.match(html, /<details class="cr-more"[\s\S]*Jovica[\s\S]*<\/details>/);
  assert.ok(t.includes('+ show the recordings') && t.includes('− hide'));
  assert.ok(t.includes('Those under CC BY 4.0 are edited.'));
});
test('credits: every author named in the theme note is in the text colour', () => {
  const html = readPage('/about/');
  const note = html.match(/<p class="cr-note">([\s\S]*?)<\/p>/g).join('');
  for (const who of ['Kevin MacLeod', 'Jovica', 'Badgie42', 'Nosebleed Cinema', 'bassimat (MANTICE)', 'Sadiquecat', 'DeVern', 'steaq', 'BrainClaim', '3bagbrew']) {
    assert.ok(note.includes(`<span class="nm">${who}</span>`), who);
  }
});
test('credits: groups, lead, links in a new tab, licences', () => {
  const html = readPage('/about/'), t = prose(html);
  assert.ok(t.includes('Almost everything you hear on this site was made by these people and shared for anyone to use. Thank you all.'));
  assert.deepEqual([...html.matchAll(/<div class="cr-h">([^<]+)<\/div>/g)].map(m => m[1]), ['music', 'the Metta Corpse theme', 'sounds']);
  assert.ok(t.includes('My own mix of Kevin MacLeod’s “Ossuary 6 - Air” and eleven recordings from freesound.org by Jovica, Badgie42, Nosebleed Cinema, bassimat (MANTICE), Sadiquecat, DeVern, steaq, BrainClaim and 3bagbrew.'));
  assert.ok(t.includes('“Limit 70”') && t.includes('the SXM Tools theme, looped') && t.includes('(music by Erik Satie)'));
  assert.ok(t.includes('freesound.org · CC BY 4.0') && t.includes('incompetech.com · CC BY 4.0'));
  const ext = [...html.matchAll(/<a[^>]*href="https:[^"]*"[^>]*>/g)].map(m => m[0]);
  // 38 credit links plus the two of the author (LinkedIn, GitHub) that the real data now fills; every one opens in a new tab
  assert.equal(ext.length, 40);
  const credit = ext.filter(a => !/linkedin\.com\/in\/|github\.com\/sxm-sxpxxl"/.test(a));
  assert.equal(credit.length, 38);
  assert.ok(ext.every(a => /target="_blank"/.test(a) && /rel="noopener"/.test(a)));
  assert.match(html, /href="https:\/\/creativecommons\.org\/licenses\/by\/4\.0\/"[^>]*>CC BY 4\.0</);
  assert.match(html, /href="https:\/\/creativecommons\.org\/publicdomain\/zero\/1\.0\/"[^>]*>CC0</);
  assert.match(html, /href="https:\/\/freesound\.org\/s\/126088\/"/);
});
test('the portrait is styled by classes only, so the lens copy (without ids) looks the same', () => {
  const src = readFileSync('sass/_about.scss', 'utf8').replace(/\/\/[^\n]*/g, '').replace(/\/\*[\s\S]*?\*\//g, '');
  const sels = [...src.matchAll(/([^{};]+)\{/g)].map((m) => m[1].trim()).filter((s) => s.includes('#'));
  for (const s of sels) assert.doesNotMatch(s, /\.two|\.portrait|\.ab-text|\.acts/, s);
});
test('the lens styles: a 190 px circle that lets the pointer through, a handle, touch may scroll over the photo', () => {
  const css = readOut('main.css');
  assert.doesNotMatch(css, /\.portrait\s*\{[^}]*touch-action/, 'a finger on the photo may scroll the page until the hold');
  const lens = css.match(/\.lens\s*\{([^}]*)\}/)?.[1] ?? '';
  for (const p of [/width:\s*190px/, /height:\s*190px/, /border-radius:\s*50%/, /pointer-events:\s*none/, /overflow:\s*hidden/, /background:\s*var\(--ground\)/,
    /border:\s*2px solid color-mix\(in srgb, var\(--ink\) 55%, (transparent|rgba\(0,\s*0,\s*0,\s*0\))\)/, /0 10px 40px rgba\(0,\s*0,\s*0,\s*\.45\)/]) assert.match(lens, p);
  const handle = css.match(/\.lens-handle\s*\{([^}]*)\}/)?.[1] ?? '';
  for (const p of [/width:\s*70px/, /height:\s*12px/, /border-radius:\s*6px/, /pointer-events:\s*none/, /var\(--ink\) 45%/]) assert.match(handle, p);
  assert.match(css, /\.lens\.on\s*,\s*\.lens-handle\.on\s*\{[^}]*display:\s*block/);
});
test('#page clips sideways (clip, not hidden: hidden would break sticky and the anchors), so the lens at the edge adds no scroll', () => {
  const css = readOut('main.css');
  const page = [...css.matchAll(/(?:^|[}\s])#page\s*\{([^}]*)\}/g)].map((m) => m[1]).join(';');
  assert.match(page, /overflow-x:\s*clip/);
  assert.match(page, /position:\s*relative/);
  assert.doesNotMatch(page, /overflow(-x)?:\s*hidden/);
});

test('link underlines are visible on the dark ground, not the divider colour', () => {
  const css = readOut('main.css');
  assert.match(css, /--uline:\s*color-mix\(in srgb,\s*var\(--ink\) 40%,\s*transparent\)/);
  for (const sel of [/\.two p a\s*\{([^}]*)\}/, /\.cr a\s*\{([^}]*)\}/, /\.cf-hint a\s*\{([^}]*)\}/, /\.ki-body a\s*\{([^}]*)\}/, /\.lnk\s*\{([^}]*)\}/]) {
    const rule = css.match(sel)?.[1] ?? '';
    assert.match(rule, /border-bottom:\s*1px solid var\(--uline\)/, String(sel));
  }
});

test('the recordings fold is not a link: no underline, a soft plate under the pointer like the Known Issues sections', () => {
  const css = readOut('main.css');
  const rule = css.match(/\.cr-more\s*>\s*summary\s*\{([^}]*)\}/)?.[1] ?? '';
  assert.doesNotMatch(rule, /border-bottom/);
  assert.match(rule, /border-radius:\s*6px/);
  const hover = css.match(/\.cr-more\s*>\s*summary:hover[^{]*\{([^}]*)\}/)?.[1] ?? '';
  assert.match(hover, /color:\s*var\(--ink\)/);
  assert.match(hover, /background:\s*color-mix\(in srgb,\s*var\(--ink\) 4%,\s*(transparent|rgba\(0,\s*0,\s*0,\s*0\))\)/);   // Sass writes transparent as rgba(0,0,0,0)
});

test('a long press on the photo, the logo or the ash opens no phone menu (iOS callout, text selection)', () => {
  const css = readOut('main.css');
  const rule = css.match(/\.portrait\s*,\s*\.logo-crop\s*,\s*#p-metta\.ash-cover \.mc-entry:not\(\.open\)\s*\{([^}]*)\}/)?.[1] ?? '';
  assert.match(rule, /-webkit-touch-callout:\s*none/);
  assert.match(rule, /user-select:\s*none/);
});

test('a credits heading hangs its «>» in the margin: the word stands over the content, the sections get more air', () => {
  const css = readOut('main.css');
  const h = css.match(/\.cr-h\s*\{([^}]*)\}/)?.[1] ?? '';
  assert.match(h, /position:\s*relative/);
  assert.match(h, /margin:\s*44px 0 0/);
  const b = css.match(/\.cr-h::before\s*\{([^}]*)\}/)?.[1] ?? '';
  assert.match(b, /content:\s*">"/);
  assert.match(b, /position:\s*absolute/);
  assert.match(b, /right:\s*100%/);
});
