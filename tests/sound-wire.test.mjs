import { test } from 'node:test';
import assert from 'node:assert/strict';
import { soundFiles, readPref, safeStorage, switchLabel, installSound } from '../static/js/sound/wire.js';
import { fakeTimers } from './helpers/fake-audio.mjs';

test('soundFiles gives the ten addresses of the audio folder', () => {
  const f = soundFiles();
  assert.deepEqual(f.theme, { sxm: '/audio/theme-sxm.webm', etudes: '/audio/theme-etudes.webm', base: '/audio/theme-base.webm', metta: '/audio/theme-metta.webm' });
  assert.deepEqual(f.sample, {
    'ui-tab': '/audio/ui-tab.mp3', 'ui-click': '/audio/ui-click.mp3', 'neon-crackle': '/audio/neon-crackle.mp3',
    'neon-hum': '/audio/neon-hum.mp3', 'ash-brush': '/audio/ash-brush.mp3', 'pencil-rustle': '/audio/pencil-rustle.mp3',
  });
  assert.equal(soundFiles('/x/').theme.sxm, '/x/theme-sxm.webm');
});

test('readPref: off is off, anything else and a throwing storage are on', () => {
  assert.equal(readPref({ getItem: () => 'off' }), false);
  assert.equal(readPref({ getItem: () => 'on' }), true);
  assert.equal(readPref({ getItem: () => null }), true);
  assert.equal(readPref({ getItem: () => { throw new Error('private'); } }), true);
  assert.equal(readPref(null), true);
});

test('switchLabel', () => { assert.equal(switchLabel(true), 'on'); assert.equal(switchLabel(false), 'off'); });

// a small document: listeners by type, a classList, the switch and two tabs
function fakeDoc({ tab = 'sxm' } = {}) {
  const mk = () => { const L = {}; return { L, addEventListener(t, fn) { (L[t] ||= []).push(fn); }, fire(t, e = {}) { (L[t] || []).forEach((fn) => fn(e)); } }; };
  const classes = new Set();
  const classList = { add: (c) => classes.add(c), remove: (c) => classes.delete(c), contains: (c) => classes.has(c), toggle: (c, f) => (f ? classes.add(c) : classes.delete(c)) };
  const doc = Object.assign(mk(), { documentElement: { classList }, body: { dataset: { tab } } });
  const snd = Object.assign(mk(), { attrs: {}, setAttribute(k, v) { this.attrs[k] = v; }, contains: (n) => n === snd });
  const tabs = ['about', 'sxm', 'etudes'].map((p) => Object.assign(mk(), { dataset: { p } }));
  doc.getElementById = (id) => (id === 'snd' ? snd : null);
  doc.querySelectorAll = () => tabs;
  return { doc, snd, tabs, classes };
}
function fakeAudio(wanted = true) {
  const calls = [], subs = [];
  return {
    calls, subs, w: wanted,
    wanted() { return this.w; }, subscribe(fn) { subs.push(fn); },
    gesture: () => calls.push('gesture'), toggle() { this.w = !this.w; calls.push('toggle'); },
    preview: (n) => calls.push('preview:' + n), endPreview: () => calls.push('end'),
  };
}

test('a press, a release, a click and a key anywhere but on the switch are gestures, in the capture phase', () => {
  const { doc, snd } = fakeDoc(), audio = fakeAudio();
  const phases = [];
  const orig = doc.addEventListener;
  doc.addEventListener = (t, fn, o) => { phases.push([t, o]); orig.call(doc, t, fn, o); };
  installSound(doc, audio, { timers: fakeTimers() });
  for (const t of ['pointerdown', 'pointerup', 'click', 'keydown']) assert.ok(phases.find(([x, o]) => x === t && (o === true || (o && o.capture))), t);
  doc.fire('pointerdown', { target: {} });
  doc.fire('keydown', { target: {} });
  doc.fire('click', { target: {} });   // WebKit may not count pointerup as the activation
  doc.fire('pointerup', { target: snd });
  doc.fire('click', { target: snd });
  assert.deepEqual(audio.calls, ['gesture', 'gesture', 'gesture']);
});

test('Escape and the modifier keys alone are not gestures, other keys are', () => {
  const { doc } = fakeDoc(), audio = fakeAudio();
  installSound(doc, audio, { timers: fakeTimers() });
  for (const key of ['Escape', 'Shift', 'Control', 'Alt', 'Meta']) doc.fire('keydown', { target: {}, key });
  assert.deepEqual(audio.calls, []);
  for (const key of ['a', 'Enter', 'Tab']) doc.fire('keydown', { target: {}, key });
  assert.deepEqual(audio.calls, ['gesture', 'gesture', 'gesture']);
});

test('the switch toggles; html.snd-off follows the engine', () => {
  const { doc, snd, classes } = fakeDoc(), audio = fakeAudio(false);
  installSound(doc, audio, { timers: fakeTimers() });
  assert.ok(classes.has('snd-off'));
  snd.fire('click');
  assert.deepEqual(audio.calls, ['toggle']);
  audio.subs.forEach((fn) => fn({ wanted: true, live: false }));
  assert.ok(!classes.has('snd-off'));
  audio.subs.forEach((fn) => fn({ wanted: false, live: false }));
  assert.ok(classes.has('snd-off'));
  assert.equal(snd.attrs['aria-label'], 'sound off');
});

test('the wall: a mouse over another tab for 250 ms, cancelled by leaving', () => {
  const { doc, tabs } = fakeDoc({ tab: 'sxm' }), audio = fakeAudio(), timers = fakeTimers();
  installSound(doc, audio, { timers });
  const [about, sxm, etudes] = tabs;
  etudes.fire('pointerenter', { pointerType: 'mouse' });
  timers.run(249); assert.deepEqual(audio.calls, []);
  timers.run(1); assert.deepEqual(audio.calls, ['preview:etudes']);
  etudes.fire('pointerleave', { pointerType: 'mouse' });
  assert.deepEqual(audio.calls, ['preview:etudes', 'end']);
  audio.calls.length = 0;
  about.fire('pointerenter', { pointerType: 'mouse' });
  about.fire('pointerleave', { pointerType: 'mouse' });
  timers.run(1000);
  assert.deepEqual(audio.calls, ['end']);           // left before 250 ms: nothing sounded
  audio.calls.length = 0;
  sxm.fire('pointerenter', { pointerType: 'mouse' }); timers.run(300);
  assert.deepEqual(audio.calls, []);                // the current tab's own theme
  etudes.fire('pointerenter', { pointerType: 'touch' }); timers.run(300);
  assert.deepEqual(audio.calls, []);                // not a mouse
});

test('no wall while the boot screen runs; about and contact share the base theme', () => {
  const { doc, tabs, classes } = fakeDoc({ tab: 'about' }), audio = fakeAudio(), timers = fakeTimers();
  installSound(doc, audio, { timers });
  const [about, sxm, etudes] = tabs;
  classes.add('boot');
  etudes.fire('pointerenter', { pointerType: 'mouse' }); timers.run(300);
  assert.deepEqual(audio.calls, []);
  classes.delete('boot');
  about.dataset.p = 'contact';   // contact is base too, like the current about
  about.fire('pointerenter', { pointerType: 'mouse' }); timers.run(300);
  assert.deepEqual(audio.calls, []);
  sxm.fire('pointerenter', { pointerType: 'mouse' }); timers.run(300);
  assert.deepEqual(audio.calls, ['preview:sxm']);
});

test('safeStorage: the storage, or null when the getter throws or there is none', () => {
  const st = { getItem: () => 'off' };
  assert.equal(safeStorage({ localStorage: st }), st);
  assert.equal(safeStorage({ get localStorage() { throw new Error('SecurityError'); } }), null);
  assert.equal(safeStorage({}), null);
  assert.equal(readPref(safeStorage({ get localStorage() { throw new Error('x'); } })), true);
});
