import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createEnvelopeSound, ENV_PAPER, ENV_FLAP, ENV_WHOOSH } from '../static/js/sound/envelope-sound.js';
import { activeFrames } from '../static/js/sound/grains.js';
import { LEVEL, RUSTLE } from '../static/js/sound/rustle.js';
import { gainOf } from './helpers/fake-audio.mjs';
import { seeded, stubAudio } from './helpers/stand-in-audio.mjs';

const near = (a, b, e = 1e-9) => assert.ok(Math.abs(a - b) < e, `${a} vs ${b}`);
const normOf = (b) => activeFrames(b.getChannelData(0), b.sampleRate, b.duration).norm;
const grains = (a) => a.c.sources.filter((s) => s.buffer === a.buffer);

test('envelope sound: the levels the author tunes are exported', () => {
  assert.equal(ENV_PAPER, 0.5);
  assert.equal(ENV_FLAP, 0.35);
  assert.equal(ENV_WHOOSH, 0.11);
});

test('envelope sound: need() asks the engine for the pencil rustle, only while sound is wanted', async () => {
  const a = stubAudio(), s = createEnvelopeSound(a, { rnd: seeded() });
  await s.need();
  assert.deepEqual(a.asked, [RUSTLE]);
  const off = stubAudio({ wanted: false }), t = createEnvelopeSound(off, { rnd: seeded() });
  await t.need();
  assert.deepEqual(off.asked, []);
});

test('envelope sound: the fold is 7 grains of the rustle over 0.4 s, as loud as the title pen at level 0.5', async () => {
  const a = stubAudio(), s = createEnvelopeSound(a, { rnd: seeded(5) });
  await s.need();
  s.fold();
  const g = grains(a), norm = normOf(a.buffer);
  assert.equal(g.length, 7);
  for (const src of g) {
    const at = src.startCalls[0][0];
    assert.ok(at >= 0 && at <= 0.4, `starts at ${at}`);
    const gain = gainOf(src);
    near(gain.gain.log[1].value, 0.5 * ENV_PAPER * norm * LEVEL);
    assert.equal(gain.out[0], a.master, 'through audio.out()');
    assert.ok(src.playbackRate.value >= 0.94 - 1e-9 && src.playbackRate.value <= 1.06 + 1e-9);
  }
  assert.ok(Math.max(...g.map((x) => x.startCalls[0][0])) > 0.1, 'spread out, not a clump');
});

test('envelope sound: the paper keeps LEVEL 0.4, untouched by the Études pens\' PEN share', async () => {
  assert.equal(LEVEL, 0.4);
  const a = stubAudio(), s = createEnvelopeSound(a, { rnd: seeded(5) });
  await s.need();
  s.fold();
  const g = grains(a), norm = normOf(a.buffer);
  assert.ok(g.length > 0);
  for (const src of g) near(gainOf(src).gain.log[1].value, 0.5 * ENV_PAPER * norm * 0.4);
});

test('envelope sound: the flap is 2 grains over 0.08 s at pitch × 0.8', async () => {
  const a = stubAudio(), s = createEnvelopeSound(a, { rnd: seeded(9) });
  await s.need();
  s.flap();
  const g = grains(a), norm = normOf(a.buffer);
  assert.equal(g.length, 2);
  for (const src of g) {
    assert.ok(src.startCalls[0][0] <= 0.08);
    assert.ok(src.playbackRate.value >= 0.94 * 0.8 - 1e-9 && src.playbackRate.value <= 1.06 * 0.8 + 1e-9);
    near(gainOf(src).gain.log[1].value, 0.5 * ENV_FLAP * norm * LEVEL);
  }
});

test('envelope sound: the whoosh is noise through a band-pass sweeping 380 → 2600 Hz, panned 0 → 0.7, into audio.out()', async () => {
  const a = stubAudio(), s = createEnvelopeSound(a, { rnd: seeded() });
  a.c.advance(2);
  s.fly();
  const t = 2;
  assert.equal(a.c.sources.length, 1);
  const src = a.c.sources[0];
  assert.equal(src.buffer.numberOfChannels, 1);
  assert.equal(src.buffer.length, Math.floor(a.c.sampleRate * 0.9));
  const ch = src.buffer.getChannelData(0);
  assert.ok(ch.every((v) => v >= -1 && v <= 1) && new Set(ch.slice(0, 50)).size > 40, 'white noise');
  const bp = src.out[0];
  assert.equal(bp.kind, 'filter');
  assert.equal(bp.type, 'bandpass');
  assert.equal(bp.Q.value, 1.4);
  assert.deepEqual(bp.frequency.log.map(({ type, value, time }) => [type, value, +time.toFixed(6)]),
    [['set', 380, t], ['exp', 2600, +(t + 0.85 * 0.9).toFixed(6)]]);
  const g = bp.out[0];
  assert.equal(g.kind, 'gain');
  assert.deepEqual(g.gain.log.map(({ type, value, time }) => [type, value, +time.toFixed(6)]),
    [['set', 0, t], ['linear', ENV_WHOOSH, +(t + 0.3 * 0.9).toFixed(6)], ['linear', 0, +(t + 0.9).toFixed(6)]]);
  const pan = g.out[0];
  assert.equal(pan.kind, 'panner');
  assert.deepEqual(pan.pan.log.map(({ type, value, time }) => [type, value, +time.toFixed(6)]), [['set', 0, t], ['linear', 0.7, +(t + 0.9).toFixed(6)]]);
  assert.equal(pan.out[0], a.master);
  assert.deepEqual(src.startCalls[0], [t, undefined]);
  near(src.stopCalls[0], t + 0.95);
});

test('envelope sound: without a StereoPanner the whoosh goes straight from its gain to audio.out()', () => {
  const a = stubAudio(), s = createEnvelopeSound(a, { rnd: seeded() });
  delete a.c.createStereoPanner;
  s.fly();
  const g = a.c.sources[0].out[0].out[0];
  assert.equal(g.out[0], a.master);
});

test('envelope sound: silent and without errors when sound is not live, or the recording is not in', async () => {
  const a = stubAudio({ live: false }), s = createEnvelopeSound(a, { rnd: seeded() });
  await s.need();
  s.fold(); s.flap(); s.fly();
  assert.equal(a.c.sources.length, 0);
  const n = stubAudio({ buffer: null }), t = createEnvelopeSound(n, { rnd: seeded() });
  await t.need();
  t.fold(); t.flap();
  assert.equal(n.c.sources.length, 0);
  const none = createEnvelopeSound(null);
  none.need(); none.fold(); none.flap(); none.fly(); none.stop();
});

test('envelope sound: stop() takes back the grains and the whoosh not heard yet, and nothing sounds after it', async () => {
  const a = stubAudio(), s = createEnvelopeSound(a, { rnd: seeded(3) });
  await s.need();
  s.fold();
  s.fly();
  const whoosh = a.c.sources.find((x) => x.buffer !== a.buffer);
  const before = a.c.sources.length;
  s.stop();
  assert.ok(grains(a).every((x) => x.stopped), 'waiting grains stopped');
  assert.equal(whoosh.stopCalls.length, 2, 'the whoosh is stopped now, not only at its end');
  s.fold(); s.flap(); s.fly();
  assert.equal(a.c.sources.length, before);
});
