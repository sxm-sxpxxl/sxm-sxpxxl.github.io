import { test } from 'node:test';
import { readFileSync } from 'node:fs';
import assert from 'node:assert/strict';
import { createSound } from '../static/js/sound/engine.js';
import { fakeContext, fakeTimers, bytesFor } from './helpers/fake-audio.mjs';

const URLS = { theme: { sxm: '/audio/theme-sxm.webm', base: '/audio/theme-base.webm' }, sample: { 'ui-tab': '/a/ui-tab.mp3', 'ui-click': '/a/ui-click.mp3' } };
const flush = () => new Promise((r) => setImmediate(r));

// a browser tab whose visibility the test flips; the engine hears it through `visibility`
function setup({ hidden = false } = {}) {
  const ctx = fakeContext(), timers = fakeTimers(), sets = [];
  const tab = { hidden, fns: [] };
  const visibility = { hidden: () => tab.hidden, subscribe: (fn) => tab.fns.push(fn) };
  const audio = createSound({
    createContext: () => ctx,
    fetchBytes: async () => bytesFor(5),
    storage: { getItem: () => null, setItem: (k, v) => sets.push([k, v]) },
    timers, files: URLS, visibility,
  });
  const flip = (h) => { tab.hidden = h; tab.fns.forEach((fn) => fn()); };
  return { audio, ctx, timers, sets, flip, tab };
}
async function live(opts) {
  const t = setup(opts);
  t.audio.theme('sxm');
  t.audio.gesture();
  await flush();
  t.ctx.advance(2);
  return t;
}
const last = (param) => param.log[param.log.length - 1];

test('a hidden tab ramps the master to 0 in 0.4 s, without stopping the theme or touching the stored choice', async () => {
  const t = await live();
  const master = t.audio.out(), n = master.gain.log.length;
  t.flip(true);
  const end = last(master.gain);
  assert.equal(end.type, 'linear'); assert.equal(end.value, 0);
  assert.ok(Math.abs(end.time - (2 + 0.4)) < 1e-9, `ends at ${end.time}`);
  assert.ok(master.gain.log.length > n);
  t.ctx.advance(0.5);
  assert.equal(master.gain.value, 0);
  assert.ok(t.ctx.sources.every((s) => s.stopCalls.length === 0), 'no source is stopped');
  assert.deepEqual(t.sets, []);
  assert.equal(t.audio.wanted(), true); assert.equal(t.audio.live(), true);
});

test('visible again, the master comes back up to 0.9 over 0.8 s', async () => {
  const t = await live();
  const master = t.audio.out();
  t.flip(true); t.ctx.advance(1);
  t.flip(false);
  const end = last(master.gain);
  assert.equal(end.type, 'linear'); assert.equal(end.value, 0.9);
  assert.ok(Math.abs(end.time - (3 + 0.8)) < 1e-9, `ends at ${end.time}`);
  t.ctx.advance(1);
  assert.ok(Math.abs(master.gain.value - 0.9) < 1e-9);
  assert.ok(t.ctx.sources.every((s) => s.stopCalls.length === 0));
});

test('sound turned off while hidden: visible again, the master stays at 0', async () => {
  const t = await live();
  const master = t.audio.out();
  t.flip(true);
  assert.deepEqual([last(master.gain).value, last(master.gain).time], [0, 2.4], 'hushed first');
  t.ctx.advance(1);
  t.audio.toggle();
  const n = master.gain.log.length;
  t.flip(false);
  assert.equal(master.gain.log.length, n, 'no ramp back');
  t.ctx.advance(2);
  assert.equal(master.gain.value, 0);
});

test('the engine listens to the tab once, and a visible tab changes nothing: the master has its usual fade-in only', async () => {
  const t = await live();
  assert.equal(t.tab.fns.length, 1);
  t.flip(false);
  assert.deepEqual(t.audio.out().gain.log.map((e) => [e.type, e.value]), [['set', 0], ['linear', 0.9]]);
});

test('before the context exists a hidden tab is only remembered; sound that starts while hidden stays quiet', async () => {
  const t = setup();
  t.flip(true);               // no context yet: nothing to ramp, no error
  t.audio.theme('sxm');
  t.audio.gesture();
  await flush();
  const master = t.audio.out();
  assert.equal(last(master.gain).value, 0);
  t.flip(false);
  assert.equal(last(master.gain).value, 0.9);
});

test('a page opened in a background tab starts hushed', async () => {
  const t = setup({ hidden: true });
  t.audio.theme('sxm');
  t.audio.gesture();
  await flush();
  assert.equal(last(t.audio.out().gain).value, 0);
});

test('app.js hands the engine the visibility of the document', () => {
  const app = readFileSync(new URL('../static/js/app.js', import.meta.url), 'utf8');
  assert.match(app, /visibility:\s*\{\s*hidden:\s*\(\) => document\.hidden,\s*subscribe:\s*\(fn\) => document\.addEventListener\('visibilitychange', fn\)\s*\}/);
});
