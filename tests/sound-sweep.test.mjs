import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createSweep, sweepLevel, SWEEP } from '../static/js/sound/sweep.js';
import { gainOf } from './helpers/fake-audio.mjs';
import { seeded, stubAudio, settle } from './helpers/stand-in-audio.mjs';
import { mount, unmount } from '../static/js/pages/metta.js';

const near = (a, b, e = 1e-9) => assert.ok(Math.abs(a - b) < e, `${a} vs ${b}`);

async function ready(opts) {
  const a = stubAudio(opts), s = createSweep(a, { rnd: seeded() });
  await s.need();
  return { a, s };
}

test('sweepLevel: slow is silent, full speed and a full handful is 1, few moved grains cost down to 0.35', () => {
  assert.equal(sweepLevel(10, 30), 0);
  near(sweepLevel(665, 30), 1);
  near(sweepLevel(665, 0), 0.35);
  near(sweepLevel(340, 15), 0.5 * (0.35 + 0.65 * 0.5));
  near(sweepLevel(665, 300), 1);
});

test('createSweep: sound off asks for nothing; sound on asks once, for ash-brush', async () => {
  assert.equal(SWEEP, 'ash-brush');
  const off = stubAudio({ wanted: false }), q = createSweep(off, { rnd: seeded() });
  await q.need();
  assert.deepEqual(off.asked, []);
  q.feed(665, 30, 0.1);
  assert.equal(off.c.sources.length, 0);
  const { a, s } = await ready();
  await s.need(); await settle();
  assert.deepEqual(a.asked, ['ash-brush']);
});

test('createSweep: a hand gives grains through audio.out(), no hand none', async () => {
  const { a, s } = await ready();
  for (let i = 0; i < 20; i++) s.feed(0, 0, 0);
  assert.equal(a.c.sources.length, 0);
  for (let i = 0; i < 20; i++) s.feed(665, 30, 0.05);
  assert.ok(a.c.sources.length > 5);
  for (const src of a.c.sources) assert.equal(gainOf(src).out[0], a.master);
  const n = a.c.sources.length;
  for (let i = 0; i < 20; i++) s.feed(0, 0, 0);
  assert.equal(a.c.sources.length, n);
});

test('createSweep: the grains follow the level of the hand', async () => {
  const { a, s } = await ready();
  s.feed(665, 30, 0.1);
  const loud = a.c.sources.map((x) => gainOf(x).gain.log[1].value);
  const b = await ready();
  b.s.feed(665, 0, 0.1);
  const soft = b.a.c.sources.map((x) => gainOf(x).gain.log[1].value);
  assert.ok(loud.length > 0 && soft.length > 0);
  near(soft[0] / loud[0], 0.35, 1e-6);
});

test('createSweep: a release drops what was gathered', async () => {
  const { a, s } = await ready();
  s.feed(665, 30, 0.02);   // 0.68 of a grain gathered
  s.feed(0, 0, 0);
  s.feed(665, 30, 0.02);   // 0.68 again: none, because the first was dropped
  assert.equal(a.c.sources.length, 0);
});

test('createSweep: a 5 s step gives no more than 0.1 s, and the host\'s 0.1 s drops what was gathered', async () => {
  const one = await ready(), five = await ready();
  one.s.feed(665, 30, 0.1);
  five.s.feed(665, 30, 5);
  assert.ok(one.a.c.sources.length > 0);
  assert.equal(five.a.c.sources.length, one.a.c.sources.length);
  const { a, s } = await ready();
  s.feed(665, 30, 0.02);
  s.feed(665, 30, 0.1);   // 3.4 more: 4 without the reset, 3 with it
  assert.equal(a.c.sources.length, 3);
});

test('createSweep: not a grain after stop(), even when the recording comes in after it', async () => {
  const { a, s } = await ready();
  s.feed(665, 30, 0.1);
  const n = a.c.sources.length;
  s.stop();
  for (let i = 0; i < 20; i++) s.feed(665, 30, 0.1);
  assert.equal(a.c.sources.length, n);
  const b = stubAudio(), q = createSweep(b, { rnd: seeded() });
  const p = q.need();
  q.stop();
  await p; await settle();
  q.feed(665, 30, 0.1);
  assert.equal(b.c.sources.length, 0);
});

// ---- Metta: the voice wired to the hand ----

async function withDom(fn) {
  const stubs = { document: { fonts: undefined }, window: { addEventListener() {}, removeEventListener() {} },
    cancelAnimationFrame() {}, requestAnimationFrame: () => 1 };
  const saved = {};
  for (const k of Object.keys(stubs)) { saved[k] = Object.getOwnPropertyDescriptor(globalThis, k); globalThis[k] = stubs[k]; }
  try { return await fn(); } finally {
    for (const k of Object.keys(stubs)) { if (saved[k]) Object.defineProperty(globalThis, k, saved[k]); else delete globalThis[k]; }
  }
}
const page = { isConnected: false, getClientRects: () => [], getBoundingClientRect: () => ({ width: 0 }), style: { setProperty() {} }, querySelectorAll: () => [], querySelector: () => null };
const root = { querySelector: (s) => (s === '#p-metta' ? page : null) };
const spy = () => {
  const s = { needs: 0, stops: 0, made: 0, feeds: [] };
  s.make = (audio) => { s.made++; s.audio = audio; return { need: () => { s.needs++; }, feed: (...a) => { s.feeds.push(a); }, stop: () => { s.stops++; } }; };
  return s;
};

test('Metta: with sound on it asks for the recording at mount and when sound turns on; unmount stops the voice and unsubscribes', () => withDom(async () => {
  const sp = spy(), a = stubAudio();
  mount(root, { audio: a }, { sweep: sp.make });
  assert.equal(sp.audio, a);
  assert.equal(sp.needs, 1);
  a.emit();
  assert.equal(sp.needs, 2);
  assert.equal(a.subs.size, 1);
  unmount();
  assert.equal(sp.stops, 1);
  assert.equal(a.subs.size, 0);
  a.emit();
  assert.equal(sp.needs, 2);
}));

test('Metta: under reduced motion there is no voice and no request', () => withDom(async () => {
  const sp = spy(), a = stubAudio({ wanted: true, live: true });
  mount(root, { audio: a, reducedMotion: true }, { sweep: sp.make });
  a.emit();
  assert.equal(sp.made, 0);
  assert.deepEqual(a.asked, []);
  assert.equal(a.subs.size, 0);
  unmount();
}));

test('Metta: the real voice asks for ash-brush only while sound is on', () => withDom(async () => {
  const a = stubAudio({ wanted: false });
  mount(root, { audio: a });
  await settle();
  assert.deepEqual(a.asked, []);
  a.on = true; a.emit();
  await settle();
  assert.deepEqual(a.asked, ['ash-brush']);
  unmount();
}));

test('Metta: without ctx.audio it mounts as before', () => withDom(() => {
  assert.doesNotThrow(() => { mount(root, {}); unmount(); });
}));

test('Metta: the ash\'s onSweep reaches the voice with the same numbers; without a voice it is harmless', () => withDom(async () => {
  for (const withVoice of [true, false]) {
    const sp = spy(), a = withVoice ? stubAudio() : null;
    let opts = null, stopped = 0;
    const mountCover = (pg, o) => { opts = o; return { frame() {}, stop() { stopped++; } }; };
    const ctx = { afterBoot: (fn) => { fn(); return () => {}; } };
    if (a) ctx.audio = a;
    mount(root, ctx, { sweep: sp.make, mountCover });
    assert.ok(opts, 'the cover was mounted');
    opts.onSweep(120, 3, 0.05);
    opts.onSweep(0, 0, 0);
    assert.deepEqual(sp.feeds, withVoice ? [[120, 3, 0.05], [0, 0, 0]] : []);
    unmount();
    assert.equal(stopped, 1);
  }
}));
