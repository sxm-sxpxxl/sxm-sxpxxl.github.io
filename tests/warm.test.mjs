import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readPage } from './helpers/site.mjs';
import { warmMettaLogo, LOGO } from '../static/js/warm.js';

function setup({ idle = true, saveData = false, tab = 'about', boot = false } = {}) {
  const images = [], idles = [], timers = [];
  class Img {
    constructor() { this.log = []; images.push(this); }
    set sizes(v) { this.log.push('sizes'); this._sizes = v; } get sizes() { return this._sizes; }
    set srcset(v) { this.log.push('srcset'); this._srcset = v; } get srcset() { return this._srcset; }
    set src(v) { this.log.push('src'); this._src = v; } get src() { return this._src; }
  }
  const win = { Image: Img, navigator: { connection: { saveData } },
    setTimeout: (fn, ms) => { timers.push({ fn, ms }); },
    ...(idle ? { requestIdleCallback: (fn, o) => { idles.push({ fn, o }); } } : {}) };
  const doc = { body: { dataset: { tab } }, documentElement: { classList: { contains: (c) => boot && c === 'boot' } } };
  return { win, doc, images, idles, timers };
}

test('warm: an idle callback fetches the logo once, sizes before srcset, then src', () => {
  const s = setup();
  warmMettaLogo({ win: s.win, doc: s.doc });
  assert.equal(s.images.length, 0, 'not before the browser idles');
  assert.equal(s.idles.length, 1);
  assert.deepEqual(s.idles[0].o, { timeout: 4000 });
  s.idles[0].fn();
  assert.equal(s.images.length, 1);
  const i = s.images[0];
  assert.equal(i.sizes, LOGO.sizes); assert.equal(i.srcset, LOGO.srcset); assert.equal(i.src, LOGO.src);
  assert.deepEqual(i.log, ['sizes', 'srcset', 'src']);
  assert.equal(i.decoding, 'async'); assert.equal(i.fetchPriority, 'low');
});

test('warm: without requestIdleCallback a timer of 2 s does it', () => {
  const s = setup({ idle: false });
  warmMettaLogo({ win: s.win, doc: s.doc });
  assert.equal(s.timers[0].ms, 2000);
  s.timers[0].fn();
  assert.equal(s.images.length, 1);
});

test('warm: data saver on, or Metta already open: nothing is fetched', () => {
  for (const o of [{ saveData: true }, { tab: 'metta' }, { saveData: true, boot: true }]) {
    const s = setup(o);
    warmMettaLogo({ win: s.win, doc: s.doc });
    assert.equal(s.idles.length + s.timers.length, 0, JSON.stringify(o));
    assert.equal(s.images.length, 0);
  }
});

test('warm: under the boot screen the image is made at once, at normal priority', () => {
  const s = setup({ boot: true });
  warmMettaLogo({ win: s.win, doc: s.doc });
  assert.equal(s.images.length, 1, 'no idle wait');
  assert.equal(s.idles.length + s.timers.length, 0);
  const i = s.images[0];
  assert.deepEqual(i.log, ['sizes', 'srcset', 'src']);
  assert.equal(i.fetchPriority, undefined, 'not low');
  assert.equal(i.decoding, 'async');
});

test('warm: without the boot screen it waits for idle', () => {
  const s = setup();
  warmMettaLogo({ win: s.win, doc: s.doc });
  assert.equal(s.images.length, 0);
});

test('warm: the strings are those of the img on the built Metta page', () => {
  const img = readPage('/metta-corpse/').match(/<img[^>]*mc-logo-h\.webp[^>]*>/)[0];
  const attr = (n) => img.match(new RegExp(`\\s${n}="([^"]*)"`))[1];
  assert.equal(LOGO.srcset, attr('srcset')); assert.equal(LOGO.sizes, attr('sizes')); assert.equal(LOGO.src, attr('src'));
});
