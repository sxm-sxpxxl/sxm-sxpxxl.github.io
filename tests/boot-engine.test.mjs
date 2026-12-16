// The boot screen on the real sound engine (fake audio context, timers, files and document): the pieces are tested
// apart elsewhere, this checks that they agree about who starts what and when.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { runBoot } from '../static/js/boot.js';
import { createSound } from '../static/js/sound/engine.js';
import { soundFiles } from '../static/js/sound/wire.js';
import { fakeContext, fakeTimers, bytesFor } from './helpers/fake-audio.mjs';
import { fakeDoc } from './helpers/fake-doc.mjs';

const flush = async () => { for (let i = 0; i < 5; i++) await new Promise((r) => setImmediate(r)); };
const PROMPT_BY = 3000;

function page({ stored = null, tab = 'sxm' } = {}) {
  const ctx = fakeContext(), timers = fakeTimers(), fetches = [];
  let contexts = 0;
  const audio = createSound({
    createContext: () => { contexts++; return ctx; },
    fetchBytes: async (url) => { fetches.push(url); return bytesFor(/\/(ui-|neon|ash)/.test(url) ? 0.5 : 5); },
    storage: { getItem: (k) => (k === 'persona-sound' ? stored : null), setItem() {} },
    timers, files: soundFiles(),
  });
  const doc = fakeDoc({ tab });
  const bootStore = {};
  runBoot(doc, audio, {
    timers, rnd: () => 0.5, storage: { getItem: (k) => bootStore[k] ?? null, setItem: (k, v) => { bootStore[k] = v; } },
  });
  audio.theme(tab === 'about' || tab === 'contact' ? 'base' : tab);   // what app.js does right after runBoot
  return { ctx, timers, fetches, audio, doc, contexts: () => contexts, themes: () => ctx.sources.filter((s) => s.loop) };
}

test('boot with sound on: no theme before the login, then exactly one, after the release', async () => {
  const p = page();
  p.timers.run(PROMPT_BY); await flush();
  assert.equal(p.contexts(), 0, 'no audio context before a gesture');
  assert.equal(p.themes().length, 0);
  assert.ok(p.fetches.includes('/audio/theme-sxm.webm'), 'the bytes are fetched meanwhile');

  p.doc.fire('click', {});
  await flush();
  assert.equal(p.audio.live(), true);
  assert.equal(p.themes().length, 0, 'the login wakes the audio but the theme is held');
  p.timers.run(1500); await flush();
  assert.equal(p.themes().length, 0, 'still held until the open line');

  p.timers.run(1000); await flush();   // the open line: the theme is let go and decodes
  p.timers.run(60000); await flush();
  assert.ok(!p.doc.documentElement.has('boot'));
  assert.equal(p.themes().length, 1, 'the current theme starts exactly once');
  assert.equal(p.ctx.decodeCalls.filter((c) => c.duration === 5).length, 1);
  assert.equal(p.ctx.sources.filter((s) => s.loop && s.startCalls.length !== 1).length, 0);
});

test('boot with sound stored off: nothing is fetched during the whole boot', async () => {
  const p = page({ stored: 'off' });
  p.timers.run(PROMPT_BY); await flush();
  p.doc.fire('click', {});
  p.timers.run(60000); await flush();
  assert.ok(!p.doc.documentElement.has('boot'), 'the page opened');
  assert.deepEqual(p.fetches, []);
  assert.equal(p.contexts(), 0);
  assert.equal(p.ctx.sources.length, 0);
});
