import { test } from 'node:test';
import assert from 'node:assert/strict';
import { clickKind, typingTick, crackle, CRACKLE_TICKS, installSfx } from '../static/js/sound/sfx.js';

// a target without a DOM: `is` lists the selectors it matches itself, `inside` those an ancestor matches
function el({ is = [], inside = [], p } = {}) {
  const has = (list, sel) => sel.split(',').map((s) => s.trim()).some((s) => list.includes(s));
  return {
    dataset: p ? { p } : {},
    matches: (sel) => has(is, sel),
    closest(sel) {
      if (has(is, sel)) return this;
      if (has(inside, sel)) return { dataset: p ? { p } : {} };
      return null;
    },
  };
}
const TAB = '.tab[data-p]';

test('clickKind: a tab other than the open one is a tab sound, the open one is silent', () => {
  assert.equal(clickKind(el({ is: [TAB, 'a'], p: 'etudes' }), 'sxm'), 'tab');
  assert.equal(clickKind(el({ is: [TAB, 'a'], p: 'sxm' }), 'sxm'), null);
  assert.equal(clickKind(el({ inside: [TAB], p: 'etudes' }), 'sxm'), 'tab');
});

test('clickKind: what the keys click is a click: role=button controls, buttons', () => {
  for (const is of [['[role="button"]'], ['button']]) assert.equal(clickKind(el({ is }), 'sxm'), 'click', is[0]);
  assert.equal(clickKind(el({ inside: ['[role="button"]'] }), 'sxm'), 'click');
});

test('clickKind: the sound switch is silent', () => {
  assert.equal(clickKind(el({ is: ['#snd', 'button'] }), 'sxm'), null);
  assert.equal(clickKind(el({ inside: ['#snd', 'button'] }), 'sxm'), null);
});

test('clickKind: fields and labels are silent, the attach label is a click', () => {
  for (const f of ['input', 'textarea', 'select', 'label']) assert.equal(clickKind(el({ is: [f] }), 'sxm'), null, f);
  assert.equal(clickKind(el({ inside: ['label'] }), 'sxm'), null);
  assert.equal(clickKind(el({ is: ['label', '.cf-drop'] }), 'sxm'), 'click');
  assert.equal(clickKind(el({ inside: ['label', '.cf-drop'] }), 'sxm'), 'click');
  assert.equal(clickKind(el({ is: ['input'], inside: ['label', '.cf-drop'] }), 'sxm'), null); // the label passes its click on to the input
});

test('clickKind: buttons, links, summary and role=button are clicks', () => {
  for (const s of ['button', 'a', 'summary', '[role="button"]']) {
    assert.equal(clickKind(el({ is: [s] }), 'sxm'), 'click', s);
    assert.equal(clickKind(el({ inside: [s] }), 'sxm'), 'click', s);
  }
  assert.equal(clickKind(el(), 'sxm'), null);
});

test('clickKind: wiping the ash on Metta Corpse is silent', () => {
  assert.equal(clickKind(el({ is: ['#p-metta .mc-entry', 'a'] }), 'metta'), null);
  assert.equal(clickKind(el({ inside: ['#p-metta .mc-entry', 'a'] }), 'metta'), null);
});

const key = (inputType, extra = {}) => ({ inputType, isComposing: false, ...extra });
const mid = () => 0.5;

test('typingTick: insertText gives gain near 0.2 and a rate of 0.92-1.08', () => {
  for (const r of [0, 0.5, 0.999]) {
    const { tick } = typingTick(undefined, key('insertText'), 1000, () => r);
    assert.ok(tick.gain >= 0.2 * 0.85 - 1e-9 && tick.gain <= 0.2 * 1.15 + 1e-9, String(tick.gain));
    assert.ok(tick.rate >= 0.92 - 1e-9 && tick.rate <= 1.08 + 1e-9, String(tick.rate));
  }
  const { tick } = typingTick(undefined, key('insertText'), 1000, mid);
  assert.ok(Math.abs(tick.gain - 0.2) < 1e-9 && Math.abs(tick.rate - 1) < 1e-9);
});

test('typingTick: deleting lowers the rate by 0.82', () => {
  const { tick } = typingTick(undefined, key('deleteContentBackward'), 1000, mid);
  assert.ok(Math.abs(tick.rate - 0.82) < 1e-9);
});

test('typingTick: a paste is one tick, composing and other edits are silent', () => {
  assert.ok(typingTick(undefined, key('insertFromPaste'), 1000, mid).tick);
  assert.equal(typingTick(undefined, key('insertText', { isComposing: true }), 1000, mid).tick, null);
  assert.equal(typingTick(undefined, key('formatBold'), 1000, mid).tick, null);
});

test('typingTick: a second tick sooner than 22 ms is dropped, one after it is heard', () => {
  const a = typingTick(undefined, key('insertText'), 1000, mid);
  const b = typingTick(a.state, key('insertText'), 1021, mid);
  assert.equal(b.tick, null);
  const c = typingTick(b.state, key('insertText'), 1022, mid);
  assert.ok(c.tick);
});

test('CRACKLE_TICKS are the spec seconds', () => {
  assert.deepEqual(CRACKLE_TICKS, [1.86, 2.09, 2.245, 2.61, 3.085, 3.135, 3.92, 4.355, 7.865, 8.23, 8.505, 8.8]);
});

function fakeAudio({ live = true, wanted = true } = {}) {
  const plays = [], samples = [], subs = [];
  return {
    plays, samples, subs, state: { live, wanted },
    live() { return this.state.live; }, wanted() { return this.state.wanted; },
    play(name, o) { if (this.state.live) plays.push({ name, ...o }); return null; },
    sample(n) { samples.push(n); return Promise.resolve(null); },
    subscribe(fn) { subs.push(fn); return () => {}; },
  };
}

test('crackle: two ticks of 85 ms, the second 141 ms later, each a random tick of the recording', () => {
  const audio = fakeAudio();
  let i = 0; const seq = [0, 0.5, 0.5, 0.5, 0.999, 0, 0, 0];
  crackle(audio, () => seq[i++ % seq.length], { direct: true });
  assert.equal(audio.plays.length, 2);
  const [a, b] = audio.plays;
  for (const p of [a, b]) {
    assert.equal(p.name, 'neon-crackle');
    assert.ok(CRACKLE_TICKS.includes(p.offset), String(p.offset));
    assert.equal(p.dur, 0.085);
    assert.ok(p.gain >= 0.22 && p.gain <= 0.34, String(p.gain));
    assert.ok(p.rate >= 0.94 && p.rate <= 1.08, String(p.rate));
    assert.equal(p.direct, true);
  }
  assert.equal(a.at, 0);
  assert.ok(Math.abs(b.at - 0.141) < 1e-9);
});

test('crackle: scale multiplies the gain of every spark; without it the gain is the neon\'s own', () => {
  const half = fakeAudio(), full = fakeAudio();
  crackle(half, () => 0.5, { scale: 0.5 });
  crackle(full, () => 0.5);
  assert.equal(half.plays.length, 2);
  for (const p of half.plays) assert.ok(p.gain >= 0.11 && p.gain <= 0.17, String(p.gain));
  for (const p of full.plays) assert.ok(p.gain >= 0.22 && p.gain <= 0.34, String(p.gain));
  assert.ok(Math.abs(half.plays[0].gain * 2 - full.plays[0].gain) < 1e-9);
});

test('crackle: nothing when the sound is not live', () => {
  const audio = fakeAudio({ live: false });
  crackle(audio, Math.random);
  assert.equal(audio.plays.length, 0);
});

// ---- installSfx on a small fake document ----
function fakeDoc() {
  const px = { L: {}, addEventListener(t, fn, cap) { (this.L[t] ||= []).push({ fn, cap }); }, fire(t, e) { (this.L[t] || []).forEach((l) => l.fn(e)); } };
  return { px, body: { dataset: { tab: 'sxm' } }, querySelector: (s) => (s === '.px' ? px : null), getElementById: (id) => (id === 'px' ? px : null) };
}
const field = (extra = {}) => ({ matches: (s) => /textarea|input/.test(s), ...extra });

test('installSfx: clicks sound on capture, tabs 0.35, clicks 0.45, the open tab is silent', () => {
  const doc = fakeDoc(), audio = fakeAudio();
  installSfx(doc, audio, { touch: false });
  const l = doc.px.L.click[0];
  assert.equal(l.cap, true);
  doc.px.fire('click', { target: el({ is: [TAB], p: 'etudes' }) });
  doc.px.fire('click', { target: el({ is: ['button'] }) });
  doc.px.fire('click', { target: el({ is: [TAB], p: 'sxm' }) });
  assert.deepEqual(audio.plays.map((p) => [p.name, p.gain]), [['ui-tab', 0.35], ['ui-click', 0.45]]);
});

test('installSfx: a select change clicks', () => {
  const doc = fakeDoc(), audio = fakeAudio();
  installSfx(doc, audio, { touch: false });
  doc.px.fire('change', { target: { matches: (s) => s === 'select' } });
  doc.px.fire('change', { target: { matches: () => false } });
  assert.deepEqual(audio.plays.map((p) => [p.name, p.gain]), [['ui-click', 0.45]]);
});

test('installSfx: typing in a field ticks for 120 ms; never on touch, never outside a field', () => {
  let t = 1000;
  const doc = fakeDoc(), audio = fakeAudio();
  installSfx(doc, audio, { touch: false, now: () => (t += 100), rnd: () => 0.5 });
  doc.px.fire('input', { target: field(), inputType: 'insertText', isComposing: false });
  doc.px.fire('input', { target: { matches: () => false }, inputType: 'insertText', isComposing: false });
  assert.equal(audio.plays.length, 1);
  assert.equal(audio.plays[0].name, 'ui-click');
  assert.equal(audio.plays[0].dur, 0.12);

  const doc2 = fakeDoc(), audio2 = fakeAudio();
  installSfx(doc2, audio2, { touch: true });
  doc2.px.fire('input', { target: field(), inputType: 'insertText', isComposing: false });
  doc2.px.fire('focusin', { target: field() });
  assert.equal(audio2.plays.length, 0);
  assert.deepEqual(audio2.samples, []);
});

test('installSfx: focus in a field loads the click sample only while sound is wanted', () => {
  const doc = fakeDoc(), audio = fakeAudio();
  installSfx(doc, audio, { touch: false });
  doc.px.fire('focusin', { target: field() });
  assert.deepEqual(audio.samples, ['ui-click']);
  audio.state.wanted = false;
  doc.px.fire('focusin', { target: field() });
  assert.deepEqual(audio.samples, ['ui-click']);
});

test('installSfx: the crackle recording is not warmed here (the boot warms it)', () => {
  const doc = fakeDoc(), audio = fakeAudio({ live: false });
  installSfx(doc, audio, { touch: false });
  assert.equal(audio.subs.length, 0);
  assert.equal(audio.samples.length, 0);
});
