import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createSound, THEME_OF } from '../static/js/sound/engine.js';
import { rmsOf } from '../static/js/sound/neon-sound.js';
import { fakeContext, fakeTimers, bytesFor, gainOf, filterOf } from './helpers/fake-audio.mjs';

const URLS = {
  theme: { sxm: '/audio/theme-sxm.webm', etudes: '/audio/theme-etudes.webm', base: '/audio/theme-base.webm', metta: '/audio/theme-metta.webm' },
  sample: { 'ui-tab': '/audio/ui-tab.mp3', 'ui-click': '/audio/ui-click.mp3', 'neon-crackle': '/audio/neon-crackle.mp3', 'neon-hum': '/audio/neon-hum.mp3' },
};
const flush = () => new Promise((r) => setImmediate(r));
const near = (a, b, msg) => assert.ok(Math.abs(a - b) < 1e-9, `${msg || ''} ${a} vs ${b}`);

function setup({ stored = null, getThrows = false, setThrows = false, seconds = 5, visibility } = {}) {
  const ctx = fakeContext(), timers = fakeTimers(), fetches = [], sets = [];
  const storage = {
    getItem(k) { if (getThrows) throw new Error('denied'); return k === 'persona-sound' ? stored : null; },
    setItem(k, v) { if (setThrows) throw new Error('denied'); sets.push([k, v]); },
  };
  let contexts = 0;
  const audio = createSound({
    createContext: () => { contexts++; return ctx; },
    fetchBytes: async (url) => { fetches.push(url); return bytesFor(url.includes('neon-hum') ? 10 : url.includes('/ui-') || url.includes('neon') ? 0.5 : seconds); },
    storage, timers, files: URLS, visibility,
  });
  return { audio, ctx, timers, fetches, sets, contexts: () => contexts };
}
async function started(opts, theme = 'sxm') {
  const t = setup(opts);
  t.audio.theme(theme);
  t.audio.gesture();
  await flush();
  return t;
}
// decodes of themes only (the samples are 0.5 s long, themes 5 s)
const themeDecodes = (t) => t.ctx.decodeCalls.filter((c) => c.duration === 5).length;
const trio = (log) => log.map((e) => [e.type, e.value, e.time]);

test('THEME_OF maps tabs to theme files', () => {
  assert.deepEqual(THEME_OF, { sxm: 'sxm', etudes: 'etudes', metta: 'metta', about: 'base', contact: 'base' });
});

test('stored off: nothing is fetched and gesture does nothing', async () => {
  const t = setup({ stored: 'off' });
  assert.equal(t.audio.wanted(), false);
  t.audio.theme('sxm'); t.audio.prefetch('etudes'); t.audio.gesture();
  await flush();
  assert.equal(t.fetches.length, 0);
  assert.equal(t.contexts(), 0);
  assert.equal(t.audio.live(), false);
  assert.equal(await t.audio.sample('ui-tab'), null);
  assert.equal(t.fetches.length, 0);
});

test('before a gesture the current theme is only remembered and its bytes fetched', async () => {
  const t = setup();
  t.audio.theme('etudes');
  await flush();
  assert.deepEqual(t.fetches, [URLS.theme.etudes]);
  assert.equal(t.contexts(), 0);
  assert.equal(t.audio.context(), null);
  assert.equal(t.audio.out(), null);
  assert.equal(t.audio.wanted(), true);
  assert.equal(t.audio.live(), false);
});

test('gesture starts the current theme and fades the master in', async () => {
  const t = await started();
  assert.equal(t.audio.live(), true);
  const master = t.audio.out();
  assert.equal(t.audio.context(), t.ctx);
  assert.deepEqual(trio(master.gain.log), [['set', 0, 0], ['linear', 0.9, 0.8]]);
  assert.equal(t.ctx.sources.length, 1);
  const src = t.ctx.sources[0];
  assert.equal(src.loop, true);
  assert.deepEqual(src.startCalls, [[0, 0]]);
  const g = gainOf(src), lp = filterOf(src);
  assert.deepEqual(trio(g.gain.log), [['set', 0, 0], ['linear', 1, 1.6]]);
  assert.ok(lp.frequency.value >= 20000);
  assert.equal(g.out[0], master);
  // then every theme is fetched once, compressed
  for (const u of Object.values(URLS.theme)) assert.equal(t.fetches.filter((x) => x === u).length, 1, u);
  assert.equal(themeDecodes(t), 1);
});

test('a gesture the browser did not honour leaves the context suspended; the next one tries again', async () => {
  const t = setup();
  t.ctx.resumeTo = 'suspended';
  t.audio.theme('sxm');
  t.audio.gesture(); await flush();
  assert.equal(t.audio.live(), false);
  assert.equal(t.ctx.sources.length, 0);
  t.ctx.resumeTo = 'running';
  t.audio.gesture(); await flush();
  assert.equal(t.audio.live(), true);
  assert.equal(t.ctx.sources.length, 1);
});

test('subscribe is told about every change and can unsubscribe', async () => {
  const t = setup();
  const seen = [];
  const off = t.audio.subscribe((s) => seen.push(s));
  t.audio.theme('sxm'); t.audio.gesture(); await flush();
  t.audio.toggle();
  assert.deepEqual(seen, [{ wanted: true, live: true }, { wanted: false, live: false }]);
  off();
  t.audio.toggle(); await flush();
  assert.equal(seen.length, 2);
});

test('switching crosses only when the new theme sounds', async () => {
  const t = await started();
  t.ctx.advance(2);
  const a = t.ctx.sources[0], ga = gainOf(a);
  t.ctx.decodeMode = 'manual';
  t.audio.theme('etudes'); await flush();
  assert.equal(t.ctx.pendingDecodes.length, 1);
  assert.equal(t.ctx.sources.length, 1);
  assert.equal(ga.gain.value, 1);
  assert.equal(ga.gain.log.length, 2);          // nothing new done to the old theme
  t.ctx.pendingDecodes[0].resolve(); await flush();
  assert.equal(t.ctx.sources.length, 2);
  const gb = gainOf(t.ctx.sources[1]);
  assert.deepEqual(trio(gb.gain.log), [['set', 0, 2], ['linear', 1, 3.6]]);
  assert.deepEqual(trio(ga.gain.log.slice(2)), [['set', 1, 2], ['linear', 0, 3.6]]);
  t.timers.run(1599);
  assert.equal(a.stopped, false);
  t.timers.run(1);
  assert.equal(a.stopped, true);
  assert.equal(t.ctx.sources[1].stopped, false);
});

for (const mode of ['fail', 'manual']) {
  test(`a theme that never sounds lets the old one go after 10 s (decode ${mode})`, async () => {
    const rejections = [], onRej = (e) => rejections.push(e);
    process.on('unhandledRejection', onRej);
    const warns = [], realWarn = console.warn;
    console.warn = (...a) => warns.push(a);
    try {
      const t = await started();
      t.ctx.advance(2);
      const ga = gainOf(t.ctx.sources[0]);
      t.ctx.decodeMode = mode;
      t.audio.theme('etudes'); await flush();
      t.timers.run(9999); await flush();
      assert.equal(ga.gain.log.length, 2, 'still untouched at 9.999 s');
      t.timers.run(1); await flush();
      assert.deepEqual(ga.gain.log.slice(2).map((e) => [e.type, e.value]), [['set', 1], ['linear', 0]]);
      t.timers.run(5000); await flush(); await flush();
      assert.equal(t.ctx.sources.length, 1);
      assert.equal(warns.length, 1);
      assert.deepEqual(rejections, []);
    } finally { console.warn = realWarn; process.off('unhandledRejection', onRej); }
  });
}

test('coming back mid-fade resumes where it was', async () => {
  const t = await started();
  t.ctx.advance(2);
  const a = t.ctx.sources[0], ga = gainOf(a);
  t.audio.theme('etudes'); await flush();
  const b = t.ctx.sources[1];
  t.ctx.advance(0.8);
  near(ga.gain.value, 0.5);
  t.audio.theme('sxm'); await flush();
  assert.equal(t.ctx.sources.length, 2);
  assert.equal(a.startCalls.length, 1, 'no new start for A');
  const [set, ramp] = ga.gain.log.slice(-2);
  assert.equal(set.type, 'set'); near(set.value, 0.5);
  assert.equal(ramp.type, 'linear'); assert.equal(ramp.value, 1); near(ramp.time, 0.8 + 2 + 1.6);
  t.timers.run(1600);
  assert.equal(a.stopped, false, 'A is not stopped by its old leave');
  assert.equal(b.stopped, true, 'B went instead');
});

test('A to B to A before B has decoded never starts B', async () => {
  const t = await started();
  t.ctx.advance(2);
  t.ctx.decodeMode = 'manual';
  t.audio.theme('etudes'); t.audio.theme('sxm'); await flush();
  t.ctx.pendingDecodes[0].resolve(); await flush();
  assert.equal(t.ctx.sources.length, 1);
  assert.equal(gainOf(t.ctx.sources[0]).gain.value, 1);
});

test('a theme comes back at its offset', async () => {
  const t = await started();             // themes are 5 s long
  t.ctx.advance(12);
  t.audio.theme('etudes'); await flush();
  t.timers.run(1600);
  t.ctx.advance(1.6);
  t.audio.theme('sxm'); await flush();
  assert.equal(t.ctx.sources.length, 3);
  assert.deepEqual(t.ctx.sources[2].startCalls, [[0, 12 % 5]]);
});

test('only sounding themes stay decoded', async () => {
  const t = await started();
  assert.equal(themeDecodes(t), 1);
  t.audio.theme('etudes'); await flush();
  assert.equal(themeDecodes(t), 2);
  t.timers.run(1600);                     // sxm has gone: its AudioBuffer is let go
  const fetched = t.fetches.length;
  t.audio.theme('sxm'); await flush();
  assert.equal(themeDecodes(t), 3, 'decoded again from a copy of the bytes');
  assert.equal(t.fetches.length, fetched, 'the bytes are kept, nothing fetched again');
});

test('a theme still fading out is not decoded again when it comes back', async () => {
  const t = await started();
  t.audio.theme('etudes'); await flush();
  t.timers.run(800);
  t.audio.theme('sxm'); await flush();    // back mid-fade: uses the live source, no decode
  assert.equal(themeDecodes(t), 2);
});

test('hold keeps the theme back until release', async () => {
  const t = setup();
  t.audio.hold(true);
  t.audio.theme('sxm');
  t.audio.gesture(); await flush();
  assert.equal(t.audio.live(), true);
  assert.equal(t.ctx.sources.length, 0);
  t.audio.theme('etudes'); await flush();
  assert.equal(t.ctx.sources.length, 0);
  t.audio.hold(false); await flush();
  assert.equal(t.ctx.sources.length, 1);
  assert.equal(themeDecodes(t), 1);   // only the latest theme
});

test('preview muffles the other theme and ducks the playing one', async () => {
  const t = await started();
  t.ctx.advance(2);
  const ga = gainOf(t.ctx.sources[0]);
  t.audio.preview('base'); await flush();
  const b = t.ctx.sources[1], gb = gainOf(b), lb = filterOf(b);
  assert.deepEqual(trio(gb.gain.log), [['set', 0, 2], ['linear', 0.35, 2.5]]);
  assert.equal(lb.frequency.ramps('exp').at(-1).value, 700);
  assert.equal(lb.frequency.value, 700);
  assert.deepEqual(trio(ga.gain.log.slice(2)), [['set', 1, 2], ['linear', 0.45, 2.4]]);
  t.ctx.advance(1);
  t.audio.endPreview();
  assert.deepEqual(gb.gain.log.slice(2).map((e) => [e.type, e.time]), [['set', 3], ['linear', 3.6]]);
  assert.equal(gb.gain.log.at(-1).value, 0);
  const up = ga.gain.log.at(-1);
  assert.deepEqual([up.type, up.value, up.time], ['linear', 1, 3.6]);
  t.timers.run(600);
  assert.equal(b.stopped, true);
});

test('preview does nothing before live, for the playing theme, or under hold', async () => {
  const t = setup();
  t.audio.theme('sxm');
  t.audio.preview('base'); await flush();
  assert.equal(t.ctx.sources.length, 0);
  t.audio.gesture(); await flush();
  t.audio.preview('sxm'); await flush();
  assert.equal(t.ctx.sources.length, 1);
  t.audio.hold(true);
  t.audio.preview('base'); await flush();
  assert.equal(t.ctx.sources.length, 1);
});

test('theme() during preview opens the wall: filter opens, gain goes to 1, no new start', async () => {
  const t = await started();
  t.ctx.advance(2);
  const ga = gainOf(t.ctx.sources[0]);
  t.audio.preview('base'); await flush();
  const b = t.ctx.sources[1], gb = gainOf(b), lb = filterOf(b);
  t.ctx.advance(1);
  t.audio.theme('base'); await flush();
  assert.equal(t.ctx.sources.length, 2);
  assert.equal(b.startCalls.length, 1);
  const f = lb.frequency.ramps('exp').at(-1);
  assert.equal(f.value, 20000); near(f.time, 3 + 1.6);
  const up = gb.gain.log.at(-1);
  assert.deepEqual([up.type, up.value], ['linear', 1]); near(up.time, 3 + 1.6);
  assert.equal(ga.gain.log.at(-1).value, 0, 'the old theme goes');
  t.timers.run(1600);
  assert.equal(t.ctx.sources[0].stopped, true);
  assert.equal(b.stopped, false);
});

test('a preview ended before its theme decoded starts nothing', async () => {
  const t = await started();
  t.ctx.decodeMode = 'manual';
  t.audio.preview('base'); await flush();
  t.audio.endPreview();
  t.ctx.pendingDecodes[0].resolve(); await flush();
  assert.equal(t.ctx.sources.length, 1);
});

test('toggle off silences everything at once and is remembered', async () => {
  const t = await started();
  t.ctx.advance(2);
  t.ctx.decodeMode = 'manual';
  t.audio.theme('etudes'); await flush();      // a transition is pending: a decode and the 10 s timer
  t.ctx.advance(1);
  t.audio.toggle();
  assert.equal(t.audio.wanted(), false);
  assert.equal(t.audio.live(), false);
  assert.deepEqual(t.sets, [['persona-sound', 'off']]);
  assert.deepEqual(trio(t.audio.out().gain.log.slice(-2)), [['set', 0.9, 3], ['linear', 0, 3.6]]);
  const a = t.ctx.sources[0], ga = gainOf(a);
  t.timers.run(600);
  assert.equal(a.stopped, true);
  t.ctx.pendingDecodes[0].resolve(); await flush();
  const rampsBefore = ga.gain.log.length;
  t.timers.run(30000); await flush();
  assert.equal(t.ctx.sources.length, 1, 'nothing starts afterwards');
  assert.equal(ga.gain.log.length, rampsBefore);
  assert.equal(t.timers.pending, 0);
});

test('toggle back on plays the current theme again', async () => {
  const t = await started();
  t.audio.toggle(); t.timers.run(600);
  t.audio.toggle(); await flush();
  assert.deepEqual(t.sets.map((s) => s[1]), ['off', 'on']);
  assert.equal(t.audio.live(), true);
  assert.equal(t.ctx.sources.length, 2);
  assert.equal(t.ctx.sources[1].stopped, false);
});

test('storage that throws counts as on', async () => {
  const t = setup({ getThrows: true, setThrows: true });
  assert.equal(t.audio.wanted(), true);
  t.audio.theme('sxm'); t.audio.gesture(); await flush();
  assert.equal(t.audio.live(), true);
  t.audio.toggle();
  assert.equal(t.audio.wanted(), false);
  assert.equal(t.audio.live(), false);
  t.audio.toggle(); await flush();
  assert.equal(t.audio.wanted(), true);
});

test('sample downloads and decodes once, then comes from the cache', async () => {
  const t = await started();
  const a = await t.audio.sample('ui-tab'), b = await t.audio.sample('ui-tab');
  assert.equal(a, b);
  assert.equal(t.fetches.filter((u) => u === URLS.sample['ui-tab']).length, 1);
  assert.equal(t.ctx.decodeCalls.length, 3);   // the theme, ui-tab and ui-click (warmed at the gesture)
  assert.equal(await t.audio.sample('nope'), null);
});

test('sample asked before the gesture waits for the context', async () => {
  const t = setup();
  let got;
  t.audio.sample('ui-click').then((b) => { got = b; });
  await flush();
  assert.equal(got, undefined);
  t.audio.gesture(); await flush();
  assert.equal(got.duration, 0.5);
});

test('decodeAudioData in the callback form works too', async () => {
  const t = setup();
  t.ctx.decodeStyle = 'callback';
  t.audio.theme('sxm'); t.audio.gesture(); await flush();
  assert.equal(t.ctx.sources.length, 1);
});

test('a sample that fails to decode gives null and one warning', async () => {
  const warns = [], realWarn = console.warn;
  console.warn = (...a) => warns.push(a);
  try {
    const t = await started();
    t.ctx.decodeMode = 'fail';
    assert.equal(await t.audio.sample('neon-crackle'), null);
    assert.equal(warns.length, 1);
  } finally { console.warn = realWarn; }
});

test('play goes direct when asked', async () => {
  const t = await started();
  await t.audio.sample('ui-tab');
  const before = t.ctx.sources.length;
  t.audio.play('ui-tab', { direct: true });
  t.audio.play('ui-tab');
  const [d, m] = t.ctx.sources.slice(before);
  const bus = gainOf(d).out[0];
  assert.notEqual(bus, t.audio.out(), 'not through the master');
  assert.ok(bus.out.includes(t.ctx.destination), 'its own node ends at the destination');
  assert.equal(gainOf(m).out[0], t.audio.out());
  assert.equal(d.loop, false);
});

test('direct plays go through a node that hushes with the tab but ignores the master level', async () => {
  const tab = { hidden: false, fns: [] };
  const visibility = { hidden: () => tab.hidden, subscribe: (fn) => tab.fns.push(fn) };
  const flip = (h) => { tab.hidden = h; tab.fns.forEach((fn) => fn()); };
  const t = await started({ visibility });
  await t.audio.sample('ui-tab');
  t.audio.play('ui-tab', { direct: true });
  const bus = gainOf(t.ctx.sources.at(-1)).out[0];
  t.ctx.advance(0.1);   // the master is still fading in (0.8 s), the direct node is not
  assert.equal(bus.gain.value, 1);
  assert.ok(t.audio.out().gain.value < 0.9);
  flip(true);
  t.ctx.advance(0.2);
  assert.ok(bus.gain.value > 0 && bus.gain.value < 1, 'on its way down');
  t.ctx.advance(0.2);
  near(bus.gain.value, 0, 'hidden: silent in 0.4 s');
  t.audio.play('ui-tab', { direct: true });
  assert.equal(gainOf(t.ctx.sources.at(-1)).out[0], bus, 'one node for all direct sounds');
  flip(false);
  t.ctx.advance(0.4);
  assert.ok(bus.gain.value > 0.3 && bus.gain.value < 1);
  t.ctx.advance(0.4);
  near(bus.gain.value, 1, 'shown: back to 1 in 0.8 s');
});

test('play: gain, rate, start time, offset and a short fade at the end of dur', async () => {
  const t = await started();
  await t.audio.sample('ui-tab');
  t.ctx.advance(10);
  t.audio.play('ui-tab', { gain: 0.35, rate: 1.08, at: 0.5, offset: 0.25, dur: 0.12 });
  const s = t.ctx.sources.at(-1), g = gainOf(s);
  assert.deepEqual(s.startCalls, [[10.5, 0.25]]);
  assert.equal(s.playbackRate.value, 1.08);
  near(s.stopCalls[0], 10.62);
  assert.deepEqual(g.gain.log.map((e) => [e.type, e.value]), [['set', 0.35], ['set', 0.35], ['linear', 0]]);
  near(g.gain.log[1].time, 10.5 + 0.12 - 0.03);
  near(g.gain.log[2].time, 10.62);
  t.audio.play('ui-tab', { gain: 0.45 });
  const plain = gainOf(t.ctx.sources.at(-1));
  assert.equal(plain.gain.value, 0.45);
  assert.equal(t.ctx.sources.at(-1).stopCalls.length, 0);
});

test('play does nothing while not live, and drops a sample that is not decoded yet', async () => {
  const t = setup();
  t.audio.play('ui-tab');
  assert.equal(t.ctx.sources.length, 0);
  t.audio.gesture(); await flush();
  t.audio.play('neon-crackle');          // not decoded yet: loaded for next time, not played late
  assert.equal(t.ctx.sources.length, 0);
  await t.audio.sample('neon-crackle');
  t.audio.play('neon-crackle');
  assert.equal(t.ctx.sources.length, 1);
  t.audio.toggle();
  t.audio.play('neon-crackle');
  assert.equal(t.ctx.sources.length, 1);
});

test('A to B to A decodes only two themes in all', async () => {
  const t = await started();
  t.ctx.advance(2);
  t.audio.theme('etudes'); await flush();
  t.ctx.advance(0.5);
  t.audio.theme('sxm'); await flush();
  t.timers.run(5000);
  assert.equal(themeDecodes(t), 2);
});

for (const mode of ['fail', 'manual']) {
  test(`leaving a theme before it sounded gives no warning (decode ${mode})`, async () => {
    const warns = [], realWarn = console.warn;
    console.warn = (...a) => warns.push(a);
    try {
      const t = await started();
      t.ctx.advance(2);
      t.ctx.decodeMode = mode;
      t.audio.theme('etudes'); t.audio.theme('sxm'); await flush();
      t.timers.run(10000); await flush();
      assert.deepEqual(warns, []);
      assert.equal(gainOf(t.ctx.sources[0]).gain.value, 1);
    } finally { console.warn = realWarn; }
  });
}

test('the wall ducks every audible theme, also while a switch is pending', async () => {
  const t = await started();
  t.ctx.advance(2);
  const ga = gainOf(t.ctx.sources[0]);
  t.ctx.decodeMode = 'manual';
  t.audio.theme('etudes'); await flush();       // etudes pending, sxm still the only voice
  t.audio.preview('base'); await flush();
  assert.deepEqual(trio(ga.gain.log.slice(2)), [['set', 1, 2], ['linear', 0.45, 2.4]]);
  t.ctx.pendingDecodes[0].resolve(); await flush();   // etudes decodes while the wall is up
  assert.equal(t.ctx.sources.length, 2);
  const gb = gainOf(t.ctx.sources[1]);
  assert.deepEqual(trio(gb.gain.log), [['set', 0, 2], ['linear', 0.45, 3.6]]);
  t.ctx.advance(1);
  t.audio.endPreview();
  const up = gb.gain.log.at(-1);
  assert.deepEqual([up.type, up.value], ['linear', 1]); near(up.time, 3 + 0.6);
});

test('the first gesture warms the two interface samples', async () => {
  const t = await started();
  assert.ok(t.fetches.includes(URLS.sample['ui-tab']));
  assert.ok(t.fetches.includes(URLS.sample['ui-click']));
  assert.ok(!t.fetches.includes(URLS.sample['neon-crackle']));
});

test('a sample still waiting for a context gives null when sound is turned off', async () => {
  const t = setup();
  let got;
  t.audio.sample('ui-tab').then((b) => { got = b; });
  await flush();
  assert.equal(got, undefined);
  t.audio.toggle(); await flush();
  assert.equal(got, null);
});

test('an off, on and sample while a load waits for the context: the entry that is cached afterwards stays cached', async () => {
  const t = setup();
  t.audio.sample('ui-tab'); await flush();       // bytes are in, waiting for a context
  t.audio.toggle(); t.audio.toggle();            // off (the waiter gets null) and on again, in one go
  assert.equal(await t.audio.sample('ui-tab'), null, 'the old load gave up');
  assert.equal((await t.audio.sample('ui-tab')).duration, 0.5);
  assert.equal((await t.audio.sample('ui-tab')).duration, 0.5);
  assert.equal(t.fetches.filter((u) => u === URLS.sample['ui-tab']).length, 2, 'the new entry is kept, not fetched again');
});

test('a hover over a theme that is still sounding while another decodes leaves it alone', async () => {
  const t = await started();
  t.ctx.advance(2);
  const ga = gainOf(t.ctx.sources[0]);
  t.ctx.decodeMode = 'manual';
  t.audio.theme('etudes'); await flush();        // etudes pending, sxm still sounds
  const n = ga.gain.log.length;
  t.audio.preview('sxm'); await flush();
  t.audio.endPreview();
  t.timers.run(3000);
  assert.equal(ga.gain.log.length, n, 'not ducked, not left');
  assert.equal(ga.gain.value, 1);
  assert.ok(!t.ctx.sources[0].stopped);
  assert.equal(filterOf(t.ctx.sources[0]).frequency.value, 20000);
});

test('a context that left running is resumed by the next gesture', async () => {
  const t = await started();
  assert.equal(t.audio.live(), true);
  const n = t.ctx.resumeCalls;
  t.audio.gesture();
  assert.equal(t.ctx.resumeCalls, n, 'running: nothing to do');
  t.ctx.state = 'suspended';
  t.audio.gesture(); await flush();
  assert.equal(t.ctx.resumeCalls, n + 1);
  assert.equal(t.ctx.state, 'running');
  t.ctx.state = 'interrupted';
  t.ctx.resume = () => Promise.reject(new Error('not allowed'));
  t.audio.gesture(); await flush();             // a refusal is not an unhandled rejection
  assert.equal(t.audio.live(), true);
});

test('a context that cannot be created warns once, not on every gesture', async () => {
  const warns = [], realWarn = console.warn;
  console.warn = (...a) => warns.push(a);
  try {
    let tries = 0;
    const audio = createSound({
      createContext: () => { tries++; throw new Error('no audio'); },
      fetchBytes: async () => bytesFor(0.5), storage: { getItem: () => null, setItem() {} }, timers: fakeTimers(), files: URLS,
    });
    const waiting = audio.sample('ui-tab');
    await flush();
    audio.gesture(); audio.gesture(); audio.gesture(); await flush();
    assert.equal(tries, 1);
    assert.equal(warns.length, 1);
    assert.equal(audio.live(), false);
    assert.equal(await waiting, null, 'a sample waiting for the context gives up');
  } finally { console.warn = realWarn; }
});

test('a sample that failed is not fetched again by play(), an explicit sample() may retry', async () => {
  const warns = [], realWarn = console.warn;
  console.warn = (...a) => warns.push(a);
  try {
    const t = await started();
    t.ctx.decodeMode = 'fail';
    const url = URLS.sample['neon-crackle'], count = () => t.fetches.filter((u) => u === url).length;
    for (let i = 0; i < 3; i++) { assert.equal(t.audio.play('neon-crackle'), null); await flush(); }
    assert.equal(count(), 1);
    assert.equal(warns.length, 1);
    t.ctx.decodeMode = 'ok';
    assert.equal(t.audio.play('neon-crackle'), null); await flush();
    assert.equal(count(), 1, 'still remembered');
    assert.equal((await t.audio.sample('neon-crackle')).duration, 0.5);
    assert.equal(count(), 2, 'the explicit call tried again');
    assert.ok(t.audio.play('neon-crackle'), 'and it plays now');
  } finally { console.warn = realWarn; }
});

const HUM = { from: 2.7, to: 7.9, overlap: 0.4, rms: 0.03, fadeIn: 0.38 };
const humOf = (t) => t.ctx.sources.filter((s) => s.loop && s.buffer && Math.abs(s.buffer.duration - 4.8) < 0.01);

test('loop: not live gives null and fetches nothing', async () => {
  const t = setup();
  assert.equal(t.audio.loop('neon-hum', HUM), null);
  t.audio.gesture(); t.audio.toggle(); await flush();
  assert.equal(t.audio.loop('neon-hum', HUM), null);
  assert.equal(t.fetches.filter((u) => u.includes('neon-hum')).length, 0);
});

test('loop plays a seamless buffer on repeat through the master at rms / loop rms', async () => {
  const t = await started();
  t.ctx.advance(3);
  const h = t.audio.loop('neon-hum', HUM); await flush();
  assert.ok(h && typeof h.stop === 'function');
  const [src] = humOf(t);
  near(src.buffer.length / src.buffer.sampleRate, 4.8);
  assert.equal(src.loop, true);
  const g = gainOf(src);
  assert.equal(g.out[0], t.audio.out());
  const k = 0.03 / rmsOf([src.buffer.getChannelData(0), src.buffer.getChannelData(1)]);
  assert.deepEqual(trio(g.gain.log), [['set', 0, 3], ['linear', k, 3.38]]);
});

test('loop: the buffer is built once, a second loop reuses it and fetches nothing', async () => {
  const t = await started();
  t.audio.loop('neon-hum', HUM); await flush();
  const buffers = t.ctx.buffers.length;
  t.audio.loop('neon-hum', HUM); await flush();
  assert.equal(t.ctx.buffers.length, buffers);
  assert.equal(t.fetches.filter((u) => u.includes('neon-hum')).length, 1);
  assert.equal(humOf(t).length, 2);
});

test('loop.stop(0.6) fades to 0 over 0.6 s, then stops and lets go of the source', async () => {
  const t = await started();
  const h = t.audio.loop('neon-hum', HUM); await flush();
  const [src] = humOf(t), g = gainOf(src);
  t.ctx.advance(2);
  h.stop(0.6);
  const up = g.gain.log.at(-1);
  assert.deepEqual([up.type, up.value], ['linear', 0]); near(up.time, 2.6);
  t.timers.run(599);
  assert.equal(src.stopped, false);
  t.timers.run(1);
  assert.equal(src.stopped, true);
  assert.equal(src.disconnected, true);
  h.stop(0.6);
  assert.equal(src.stopCalls.length, 1);
});

test('toggle() off stops a loop like a theme, no timer or source stays', async () => {
  const t = await started();
  t.audio.loop('neon-hum', HUM); await flush();
  const [src] = humOf(t);
  t.audio.toggle();
  t.timers.run(600);
  assert.equal(src.stopped, true);
  assert.equal(t.timers.pending, 0);
});

test('a loop stopped before its buffer is ready never starts; one asked for and then toggled off neither', async () => {
  const t = await started();
  t.audio.loop('neon-hum', HUM).stop(0.6);
  await flush();
  assert.equal(humOf(t).length, 0);
  t.audio.loop('neon-hum', HUM);
  t.audio.toggle();
  await flush();
  assert.equal(humOf(t).length, 0);
  t.timers.run(600);
  assert.equal(t.timers.pending, 0);
});

function tabbed(hidden) {
  const tab = { hidden, fns: [] };
  return { visibility: { hidden: () => tab.hidden, subscribe: (fn) => tab.fns.push(fn) }, flip: (h) => { tab.hidden = h; tab.fns.forEach((fn) => fn()); } };
}

test('the direct node follows the tab between the context and the engine going live: hidden in that window', async () => {
  const v = tabbed(false), t = setup({ visibility: v.visibility });
  t.ctx.resumeTo = 'suspended';
  t.audio.gesture(); await flush();   // the context exists, sound is not live yet
  assert.equal(t.audio.live(), false);
  const bus = t.ctx.gains[1];
  v.flip(true); t.ctx.advance(0.5);
  near(bus.gain.value, 0, 'hidden before live');
  t.ctx.resumeTo = 'running'; t.audio.gesture(); await flush(); t.ctx.advance(1);
  assert.equal(t.audio.live(), true);
  near(bus.gain.value, 0, 'still quiet once live');
});

test('the direct node follows the tab between the context and the engine going live: created hidden, then shown', async () => {
  const v = tabbed(true), t = setup({ visibility: v.visibility });
  t.ctx.resumeTo = 'suspended';
  t.audio.gesture(); await flush();
  const bus = t.ctx.gains[1];
  near(bus.gain.value, 0, 'created hidden');
  v.flip(false); t.ctx.advance(1);
  near(bus.gain.value, 1, 'shown before live');
  t.ctx.resumeTo = 'running'; t.audio.gesture(); await flush(); t.ctx.advance(1);
  near(bus.gain.value, 1, 'and live');
});
