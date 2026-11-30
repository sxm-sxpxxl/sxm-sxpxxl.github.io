import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readPage, textOf } from './helpers/site.mjs';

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
test('About: LinkedIn and GitHub are not shown while their addresses are empty', () => {
  const t = textOf(readPage('/about/'));
  assert.ok(!t.includes('LinkedIn') && !t.includes('GitHub'));
});
test('credits: everyone named, the long group folded', () => {
  const html = readPage('/about/'), t = prose(html);
  for (const who of ['Kevin MacLeod', 'Memoraphile', 'Jovica', 'Badgie42', 'Nosebleed Cinema', 'bassimat (MANTICE)', 'Sadiquecat', 'DeVern', 'steaq', 'BrainClaim', '3bagbrew', 'heyheytheree', 'KorgMS2000B', 'TRP', 'samwd', 'oscaraudiogeek']) assert.ok(t.includes(who), who);
  assert.equal([...html.matchAll(/class="cr-p"/g)].length, 16);
  assert.equal([...html.matchAll(/href="https:\/\/(incompetech\.com|opengameart\.org|freesound\.org)[^"]+"/g)].length, 20);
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
  assert.ok(ext.length >= 36 && ext.every(a => /target="_blank"/.test(a) && /rel="noopener"/.test(a)));
  assert.match(html, /href="https:\/\/creativecommons\.org\/licenses\/by\/4\.0\/"[^>]*>CC BY 4\.0</);
  assert.match(html, /href="https:\/\/creativecommons\.org\/publicdomain\/zero\/1\.0\/"[^>]*>CC0</);
  assert.match(html, /href="https:\/\/freesound\.org\/s\/126088\/"/);
});
