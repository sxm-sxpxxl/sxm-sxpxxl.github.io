import { test } from 'node:test';
import assert from 'node:assert/strict';
import { activeFrames, grainLevel, createGrains } from '../static/js/sound/grains.js';
import { gainOf, filterOf } from './helpers/fake-audio.mjs';
import { seeded, standIn, inLoud, stubAudio } from './helpers/stand-in-audio.mjs';

const near = (a, b, e = 1e-9) => assert.ok(Math.abs(a - b) < e, `${a} vs ${b}`);

// one grain: its source, gain envelope and filter
function grainOf(src) {
  const g = gainOf(src), ramps = g.gain.log;
  const t0 = ramps[0].time, peak = ramps[1], end = ramps[2];
  return { src, g, t0, len: end.time - t0, peakAt: peak.time - t0, peak: peak.value, start: ramps[0].value, endV: end.value,
    offset: src.startCalls[0][1], at: src.startCalls[0][0], rate: src.playbackRate.value, filter: filterOf(src) };
}

test('activeFrames: the working 20 ms frames lie only inside the loud stretches, not in the last nine frames', () => {
  const b = standIn();
  const { act, norm } = activeFrames(b.getChannelData(0), b.sampleRate, b.duration);
  assert.ok(act.length > 0);
  for (const n of act) assert.ok(inLoud(n * 0.02) && inLoud(n * 0.02 + 0.0199), `frame ${n}`);
  // 165 frames: the last nine (156..164) are left out even though 156..159 are loud
  assert.ok(act.includes(155));
  for (let n = 156; n < 165; n++) assert.ok(!act.includes(n), `frame ${n}`);
  assert.ok(act.includes(50) && act.includes(74) && act.includes(150));
  // norm = 0.12 / the mean loudness of the working frames
  const d = b.getChannelData(0), F = 160;
  let sum = 0;
  for (const n of act) { let e = 0; for (let j = n * F; j < n * F + F; j++) e += d[j] * d[j]; sum += Math.sqrt(e / F); }
  near(norm, 0.12 / (sum / act.length), 1e-6);
});

test('grainLevel: 15 px/s is silence, 665 full, 340 half, clamped', () => {
  near(grainLevel(15), 0);
  near(grainLevel(665), 1);
  near(grainLevel(340), 0.5);
  assert.equal(grainLevel(0), 0);
  assert.equal(grainLevel(5000), 1);
});

test('createGrains: feed(1, 1) is 34 grains, feed(0, 1) none and the accumulator starts over', async () => {
  const a = stubAudio(), g = createGrains(a, 'pencil-rustle', { rnd: seeded() });
  await g.need();
  assert.deepEqual(a.asked, ['pencil-rustle']);
  g.feed(1, 1);
  assert.equal(a.c.sources.length, 34);
  g.feed(0, 1);
  assert.equal(a.c.sources.length, 34);
  // 0.02 s of 34 a second is 0.68 of a grain; a pause in between drops it, so the next 0.02 s is still none
  const b = stubAudio(), h = createGrains(b, 'x', { rnd: seeded() });
  await h.need();
  h.feed(1, 0.02); h.feed(0, 1); h.feed(1, 0.02);
  assert.equal(b.c.sources.length, 0);
  h.feed(1, 0.02);
  assert.equal(b.c.sources.length, 1, 'without a pause they add up');
  h.reset(); h.feed(1, 0.02); h.reset(); h.feed(1, 0.02);
  assert.equal(b.c.sources.length, 1, 'reset() drops what was gathered');
  g.feed(0.5, 1);
  assert.equal(a.c.sources.length, 34 + 21);
});

test('createGrains: each grain starts in a loud place, lasts 0.09–0.16 s, pitched 0.94–1.06 × rate, rises to its peak at 0.45', async () => {
  const a = stubAudio(), g = createGrains(a, 'x', { rnd: seeded(11) });
  await g.need();
  a.c.currentTime = 2;
  g.feed(1, 3, { rate: 0.75 });
  g.feed(1, 3);
  assert.equal(a.c.sources.length, 34 * 6);
  const lens = [];
  a.c.sources.forEach((src, i) => {
    const r = grainOf(src), rate = i < 102 ? 0.75 : 1;
    assert.equal(src.buffer, a.buffer);
    assert.ok(inLoud(r.offset), `offset ${r.offset}`);
    assert.ok(r.len >= 0.09 - 1e-9 && r.len <= 0.16 + 1e-9, `len ${r.len}`);
    assert.ok(r.rate >= 0.94 * rate - 1e-9 && r.rate <= 1.06 * rate + 1e-9, `rate ${r.rate}`);
    assert.equal(r.start, 0);
    near(r.peakAt, 0.45 * r.len);
    assert.equal(r.endV, 0);
    assert.ok(r.t0 >= 2 && r.t0 <= 2.03, `starts within 30 ms: ${r.t0}`);
    near(r.at, r.t0);
    assert.equal(gainOf(src).out[0], a.master, 'into audio.out()');
    lens.push(r.len);
  });
  assert.ok(Math.max(...lens) - Math.min(...lens) > 0.04, 'the lengths vary');
});

test('createGrains: the peak is 0.5 · level · gain · norm', async () => {
  const a = stubAudio(), g = createGrains(a, 'x', { rnd: seeded() });
  await g.need();
  const b = a.buffer, { norm } = activeFrames(b.getChannelData(0), b.sampleRate, b.duration);
  g.feed(0.5, 1, { gain: 0.5 });
  for (const src of a.c.sources) near(grainOf(src).peak, 0.5 * 0.5 * 0.5 * norm);
});

test('createGrains: lowpass 1200 puts a low-pass filter at 1200 Hz between the source and the gain, none without it', async () => {
  const a = stubAudio(), g = createGrains(a, 'x', { rnd: seeded() });
  await g.need();
  g.feed(1, 0.5);
  const plain = a.c.sources.slice();
  assert.ok(plain.length > 0);
  for (const s of plain) assert.equal(filterOf(s), null);
  assert.equal(a.c.filters.length, 0);
  g.feed(1, 0.5, { lowpass: 1200 });
  const low = a.c.sources.slice(plain.length);
  assert.ok(low.length > 0);
  for (const s of low) {
    const f = filterOf(s);
    assert.ok(f);
    assert.equal(f.type, 'lowpass');
    assert.equal(f.frequency.value, 1200);
    assert.equal(f.out[0], gainOf(s));
  }
});

test('createGrains: nothing sounds before sound is live or before the recording is in', async () => {
  const a = stubAudio({ live: false }), g = createGrains(a, 'x', { rnd: seeded() });
  g.feed(1, 1);   // no buffer yet
  assert.equal(a.c.sources.length, 0);
  await g.need();
  g.feed(1, 1);   // a buffer, but not live
  assert.equal(a.c.sources.length, 0);
  a.isLive = true;
  g.feed(1, 1);
  assert.equal(a.c.sources.length, 34);
  a.isLive = false;   // sound turned off: the context is still there, the grains are not
  g.feed(1, 1);
  assert.equal(a.c.sources.length, 34);
  // a recording that is not there (an unknown name: sample() gives null) stays silent, and need() asks again later
  const n = stubAudio({ buffer: null }), h = createGrains(n, 'pencil-rustle', { rnd: seeded() });
  await h.need();
  h.feed(1, 1);
  assert.equal(n.c.sources.length, 0);
  n.buffer = standIn();
  await h.need();
  assert.equal(n.asked.length, 2);
  h.feed(1, 1);
  assert.equal(n.c.sources.length, 34);
  await h.need();
  assert.equal(n.asked.length, 2, 'once it is in, need() asks no more');
});

test('createGrains: need() with sound off asks for nothing; two calls while one is on its way ask once', async () => {
  const a = stubAudio({ wanted: false }), g = createGrains(a, 'x', { rnd: seeded() });
  await g.need();
  assert.deepEqual(a.asked, []);
  a.on = true;
  const p = g.need(); g.need();
  await p;
  assert.equal(a.asked.length, 1);
});

test('createGrains: the recording is looked through once, whatever the number of voices', async () => {
  const a = stubAudio();
  let reads = 0;
  const d = a.buffer.getChannelData(0);
  a.buffer.getChannelData = () => { reads++; return d; };
  const voices = [1, 2, 3, 4].map(() => createGrains(a, 'x', { rnd: seeded() }));
  for (const v of voices) await v.need();
  assert.equal(reads, 1);
});

test('createGrains: stop() takes back the grains that have not started yet, and no more come', async () => {
  const a = stubAudio(), g = createGrains(a, 'x', { rnd: seeded() });
  await g.need();
  g.feed(1, 1);
  a.c.currentTime = 0.015;
  const later = a.c.sources.filter((s) => s.startCalls[0][0] > 0.015);
  assert.ok(later.length > 0);
  g.stop();
  for (const s of later) assert.ok(s.stopped, 'a grain not started yet is taken back');
  g.feed(1, 1);
  assert.equal(a.c.sources.length, 34);
});

test('createGrains: stop() also ends the grains already sounding, over 20 ms, and lets go of their nodes', async () => {
  const a = stubAudio(), g = createGrains(a, 'x', { rnd: seeded() });
  await g.need();
  g.feed(1, 1);
  a.c.currentTime = 0.05;   // some started long enough ago to be playing
  const playing = a.c.sources.filter((s) => s.startCalls[0][0] <= 0.05);
  assert.ok(playing.length > 0);
  g.stop();
  for (const s of playing) {
    assert.ok(s.stopCalls.length > 0, 'told to stop');
    assert.ok(Math.abs(Math.min(...s.stopCalls) - 0.07) < 1e-9, 'in 20 ms');
    const gn = gainOf(s);
    assert.equal(gn.gain.valueAt(0.07), 0, 'its gain is down by then');
    s.onended();
    assert.ok(gn.disconnected, 'its nodes are let go');
  }
  assert.ok(a.c.sources.every((s) => s.stopped));
});

test('createGrains: the grains it keeps track of stay few however long it feeds', async () => {
  const a = stubAudio(), g = createGrains(a, 'x', { rnd: seeded() });
  await g.need();
  for (let i = 0; i < 40; i++) { g.feed(1, 1); a.c.currentTime += 1.5; }
  g.stop();
  const stopped = a.c.sources.filter((s) => s.stopped && s.stopCalls.some((t) => Math.abs(t - (a.c.currentTime + 0.02)) < 1e-9));
  assert.ok(stopped.length > 0 && stopped.length < 60, `${stopped.length} grains were still tracked`);
});

test('createGrains: one(level) plays exactly one grain, leaves the accumulator alone, and keeps the gates', async () => {
  const a = stubAudio(), g = createGrains(a, 'x', { rnd: seeded() });
  await g.need();
  g.feed(1, 0.02);   // 0.68 of a grain gathered
  assert.equal(g.one(0.5, { gain: 0.2 }), 1);
  assert.equal(a.c.sources.length, 1);
  const b = a.buffer, { norm } = activeFrames(b.getChannelData(0), b.sampleRate, b.duration);
  near(grainOf(a.c.sources[0]).peak, 0.5 * 0.5 * norm * 0.2);
  g.feed(1, 0.02);
  assert.equal(a.c.sources.length, 2, 'what feed gathered is still there');
  g.one(1, { rate: 0.75, lowpass: 1200 });
  const r = grainOf(a.c.sources[2]);
  assert.ok(r.rate >= 0.94 * 0.75 - 1e-9 && r.rate <= 1.06 * 0.75 + 1e-9);
  assert.equal(r.filter.frequency.value, 1200);
  assert.equal(g.one(0), 0);
  g.stop();
  assert.equal(g.one(1), 0);
  assert.equal(a.c.sources.length, 3);
  const off = stubAudio({ live: false }), h = createGrains(off, 'x', { rnd: seeded() });
  await h.need();
  assert.equal(h.one(1), 0);
  assert.equal(off.c.sources.length, 0);
  const none = stubAudio({ buffer: null }), k = createGrains(none, 'x', { rnd: seeded() });
  await k.need();
  assert.equal(k.one(1), 0);
  assert.equal(none.c.sources.length, 0);
});

test('createGrains: one(level, { spread }) starts its grain anywhere in the next `spread` s instead of within the 30 ms jitter', async () => {
  const a = stubAudio(), g = createGrains(a, 'x', { rnd: () => 0.99 });
  await g.need();
  g.one(1, { spread: 0.4 });
  near(grainOf(a.c.sources[0]).at, 0.99 * 0.4);
  g.one(1);
  near(grainOf(a.c.sources[1]).at, 0.99 * 0.03);
  a.c.advance(0.1);
  g.stop();
  assert.equal(a.c.sources[0].stopped, true, 'a grain still waiting is taken back');
});
