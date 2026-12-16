import { test } from 'node:test';
import assert from 'node:assert/strict';
import { scribble, lureDelay, lurePick, installTabsFx, TWITCH_MS } from '../static/js/tabs-fx.js';
import { fakeTimers } from './helpers/fake-audio.mjs';
import { readOut } from './helpers/site.mjs';

const seeded = (s = 11) => (a, b) => { s = (s * 16807) % 2147483647; return a + (s / 2147483647) * (b - a); };

test('the tabTwitch keyframes dip at 0 and 141 ms, are lit in between and after 330 ms, and last TWITCH_MS', () => {
  const css = readOut('main.css');
  const body = css.match(/@keyframes tabTwitch\s*\{((?:[^{}]*\{[^}]*\})*)\s*\}/)[1];
  const keys = [];   // [offset 0..1, opacity]
  for (const [, at, op] of body.matchAll(/([\d%,\s]+|from|to)\s*\{[^}]*opacity:\s*([\d.]+)/g)) {
    for (const p of at.split(',')) keys.push([p.trim() === 'from' ? 0 : p.trim() === 'to' ? 1 : parseFloat(p) / 100, Number(op)]);
  }
  keys.sort((a, b) => a[0] - b[0]);
  const run = css.match(/\.tab\.tw \.tl\s*\{[^}]*animation:\s*tabTwitch ([\d.]+)s steps\(1,\s*end\)/);
  assert.ok(run, 'stepped, so each level holds until the next key');
  const ms = Number(run[1]) * 1000;
  assert.equal(ms, TWITCH_MS, 'the script takes the class off when the keyframes end');
  const at = (t) => { let v = 1; for (const [k, o] of keys) if (t / ms >= k) v = o; return v; };
  assert.ok(at(0) < 0.5);
  assert.ok(at(141) < 0.5);
  assert.equal(at(100), 1);
  assert.equal(at(330), 1);
  assert.equal(at(ms - 1), 1);
});

const coords = (d) => [...d.matchAll(/(-?\d+(?:\.\d+)?) (-?\d+(?:\.\d+)?)/g)].map((m) => [Number(m[1]), Number(m[2])]);

test('scribble: one stroke along the word and a short one back, different each time', () => {
  const a = scribble(80, seeded(1)), b = scribble(80, seeded(2));
  assert.notEqual(a, b);
  for (const d of [a, b]) {
    const c = coords(d);
    assert.ok(c[0][0] >= -2 && c[0][0] <= 1, 'starts at the left edge of the word');
    const far = Math.max(...c.map((p) => p[0]));
    assert.ok(far > 80, 'runs past the end of the word');
    assert.ok(c.at(-1)[0] < 80 * 0.5, 'comes back toward the start');
    assert.ok(Math.abs(c.at(-1)[0] - c[0][0]) < Math.abs(far - c[0][0]));
  }
});

test('lureDelay: 2.5 to 5 s', () => {
  const r = (v) => (a, b) => a + v * (b - a);
  assert.equal(lureDelay(r(0)), 2500);
  assert.equal(lureDelay(r(1)), 5000);
  assert.equal(lureDelay(r(0.5)), 3750);
});

test('lurePick: never the open tab, only a visible one, nothing when all are hidden', () => {
  const tabs = ['sxm', 'etudes', 'metta'];
  const first = (a) => a;     // rnd that always picks the lowest
  assert.equal(lurePick(tabs, 'sxm', () => true, first), 'etudes');
  for (let i = 0; i < 30; i++) assert.notEqual(lurePick(tabs, 'etudes', () => true, seeded(i + 1)), 'etudes');
  assert.equal(lurePick(tabs, 'about', (t) => t === 'metta', seeded(4)), 'metta');
  assert.equal(lurePick(tabs, 'sxm', () => false, seeded(4)), null);
  assert.equal(lurePick(tabs, 'sxm', (t) => t === 'sxm', seeded(4)), null);   // the only visible one is open
});

// ---- a fake document: just what the module touches ----
function el(tag = 'div') {
  const classes = new Set(), at = {}, ls = {};
  const e = {
    tag, dataset: {}, style: {}, children: [], attrs: at, width: 60, offsetWidth: 60, clientWidth: 1000, offsetHeight: 62,
    classList: { add: (...c) => c.forEach((x) => classes.add(x)), remove: (...c) => c.forEach((x) => classes.delete(x)), contains: (c) => classes.has(c), toggle: (c, f) => { if (f === undefined ? !classes.has(c) : f) classes.add(c); else classes.delete(c); } },
    setAttribute: (k, v) => { at[k] = String(v); }, getAttribute: (k) => (k in at ? at[k] : null), removeAttribute: (k) => { delete at[k]; },
    addEventListener: (t, fn) => { (ls[t] ||= new Set()).add(fn); }, removeEventListener: (t, fn) => { ls[t]?.delete(fn); },
    fire: (t, ev = {}) => { for (const fn of [...(ls[t] || [])]) fn({ pointerType: 'mouse', ...ev }); },
    listeners: (t) => (ls[t] ? ls[t].size : 0),
    getBoundingClientRect: () => ({ left: 100, top: 20, width: e.width, height: 20 }),
    querySelector: (sel) => e.children.find((c) => c.match?.(sel)) || null,
    has: (c) => classes.has(c),
  };
  return e;
}
function setup({ open = 'about', reduced = false, boot = false, noCanvas = false } = {}) {
  const timers = fakeTimers();
  let clock = 0;
  const tab = (p) => { const t = el('a'); t.dataset.p = p; t.match = (s) => s.includes(`[data-p="${p}"]`); return t; };
  const tabs = { sxm: tab('sxm'), etudes: tab('etudes'), metta: tab('metta') };
  const tt = { etudes: el('span'), metta: el('span') };
  const scrib = el('svg'), path = el('path'); path.getTotalLength = () => 100;
  scrib.children = [path]; scrib.match = (s) => s === '.t-scrib'; path.match = (s) => s === 'path';
  tt.etudes.match = tt.metta.match = (s) => s === '.tt';
  tabs.etudes.children = [tt.etudes, scrib]; tabs.metta.children = [tt.metta];
  tabs[open]?.classList.add('on');
  const turb = el('feTurbulence'), bar = el('header'), px = el('div');
  const calls = [];
  const gctx = new Proxy({}, { get: (_, k) => (...a) => calls.push(k), set: () => true });
  const canvas = el('canvas'); canvas.getContext = () => gctx; canvas.width = canvas.height = 0;
  const rafQ = [];
  const root = el('html'); if (boot) root.classList.add('boot');
  const comp = (t) => ({ opacity: t.opacityValue ?? '1', display: t.displayValue ?? 'block' });
  const doc = {
    documentElement: root, hidden: false,
    defaultView: { getComputedStyle: comp, devicePixelRatio: 1 },
    _ls: {},
    addEventListener(t, fn) { (doc._ls[t] ||= new Set()).add(fn); }, removeEventListener(t, fn) { doc._ls[t]?.delete(fn); },
    emit(t) { for (const fn of [...(doc._ls[t] || [])]) fn({}); },
    getElementById: (id) => ({ tabBoilT: turb, px, tabFx: noCanvas ? null : canvas }[id] || null),
    querySelector: (s) => { const m = /data-p="(\w+)"/.exec(s); if (m && s.startsWith('.tab')) return tabs[m[1]] || null; if (s === '.bar') return bar; return null; },
  };
  const sound = { plays: [], crackle(k) { sound.plays.push(k); } };
  const audio = { samples: [], sample(n) { audio.samples.push(n); return Promise.resolve(null); } };
  const fx = installTabsFx(doc, { audio, sound, reduced, timers, now: () => clock, rnd: seeded(5), raf: (fn) => { rafQ.push(fn); return rafQ.length; }, caf: () => {} });
  const frame = (ms) => { clock = ms; const q = rafQ.splice(0); q.forEach((fn) => fn(ms)); };
  return { fx, doc, tabs, tt, turb, scrib, path, timers, sound, audio, canvas, calls, frame, rafQ, root };
}
const mouse = { pointerType: 'mouse' }, touch = { pointerType: 'touch' };
const anyLure = (s) => s.tabs.sxm.has('tw') || s.tt.etudes.has('boil') || s.tt.metta.has('shake');

test('the pointer over SXM TOOLS: a twitch with the crackle of the part, the sample preloaded', () => {
  const s = setup();
  s.tabs.sxm.fire('pointerenter', mouse);
  assert.ok(s.tabs.sxm.has('tw'));
  assert.deepEqual(s.sound.plays, ['tab-sxm']);
  assert.ok(s.audio.samples.includes('neon-crackle'));
  s.timers.run(500);
  assert.ok(!s.tabs.sxm.has('tw'), 'the class goes after the twitch');
});

test('the open SXM TOOLS does not twitch under the pointer; a touch does nothing', () => {
  const s = setup({ open: 'sxm' });
  s.tabs.sxm.fire('pointerenter', mouse);
  assert.ok(!s.tabs.sxm.has('tw')); assert.deepEqual(s.sound.plays, []);
  const t = setup();
  t.tabs.sxm.fire('pointerenter', touch); t.tabs.etudes.fire('pointerenter', touch); t.tabs.metta.fire('pointerenter', touch);
  assert.ok(!t.tabs.sxm.has('tw') && !t.tt.etudes.has('boil') && !t.tt.metta.has('shake'));
  assert.deepEqual(t.sound.plays, []);
});

test('the pointer over ETUDES: the letters boil, the seed changes every 125 ms while the pointer stays, a stroke in 0.45 s', () => {
  const s = setup();
  s.tabs.etudes.fire('pointerenter', mouse);
  assert.ok(s.tt.etudes.has('boil'));
  assert.ok(s.scrib.has('on'));
  assert.match(s.path.style.transition, /\.45s/);
  const seeds = [];
  for (let i = 0; i < 6; i++) { s.timers.run(125); seeds.push(s.turb.getAttribute('seed')); }
  assert.equal(new Set(seeds).size, 6, 'a new seed at every beat');
  assert.ok(s.tt.etudes.has('boil'), 'still boiling while the pointer is on the tab');
  s.tabs.etudes.fire('pointerleave', mouse);
  assert.ok(!s.scrib.has('on'));
  s.timers.run(1000);
  assert.ok(!s.tt.etudes.has('boil'));
});

test('the pointer over METTA CORPSE: the name trembles and ash falls on the canvas', () => {
  const s = setup();
  s.tabs.metta.fire('pointerenter', mouse);
  assert.ok(s.tt.metta.has('shake'));
  assert.ok(s.fx.state().flakes >= 4);
  assert.equal(s.rafQ.length, 1, 'one frame loop for the flakes');
  s.timers.run(240);
  assert.ok(s.fx.state().flakes >= 10, 'more come while the pointer stays');
  s.frame(16); s.frame(32);
  assert.ok(s.calls.includes('fill'));
  s.tabs.metta.fire('pointerleave', mouse);
  assert.ok(!s.tt.metta.has('shake'));
});

test('the flake loop stops when no flakes are left, and does not start without a canvas', () => {
  const s = setup();
  s.tabs.metta.fire('pointerenter', mouse);
  s.tabs.metta.fire('pointerleave', mouse);
  for (let t = 0, i = 0; i < 400 && s.rafQ.length; i++) { t += 50; s.frame(t); }
  assert.equal(s.rafQ.length, 0, 'the raf is not asked for again');
  assert.equal(s.fx.state().flakes, 0);
  const n = setup({ noCanvas: true });
  assert.doesNotThrow(() => n.tabs.metta.fire('pointerenter', mouse));
  assert.equal(n.rafQ.length, 0);
  assert.ok(n.tt.metta.has('shake'));
});

test('the lure: every 2.5-5 s a tab that is not open acts by itself, without sound', () => {
  const s = setup({ open: 'about' });
  let acts = 0, was = false;
  for (let ms = 0; ms < 60000; ms += 50) {
    s.timers.run(50);
    const now = anyLure(s);
    if (now && !was) acts++;
    was = now;
  }
  assert.ok(acts >= 10 && acts <= 24, `acts=${acts}`);
  assert.deepEqual(s.sound.plays, []);
  assert.deepEqual(s.audio.samples, []);
});

test('the lure waits 2.5 s before the first sign and never longer than 5 s', () => {
  const s = setup({ open: 'about' });
  s.timers.run(2400);
  assert.ok(!anyLure(s));
  let first = -1;
  for (let ms = 2400; ms <= 5000 && first < 0; ms += 10) { s.timers.run(10); if (anyLure(s)) first = ms; }
  assert.ok(first >= 2400 && first <= 5000, `first sign at ${first}`);
});

test('the lure picks only tabs that are shown (not far, not transparent, not zero wide)', () => {
  const s = setup({ open: 'about' });
  s.tabs.sxm.classList.add('far'); s.tabs.etudes.opacityValue = '0';
  s.tabs.metta.getBoundingClientRect = () => ({ left: 0, top: 0, width: 0, height: 0 });
  s.timers.run(30000);
  assert.ok(!anyLure(s));
});

test('while html.boot is up, nothing answers the pointer and nothing is lured', () => {
  const s = setup({ boot: true });
  s.tabs.sxm.fire('pointerenter', mouse); s.tabs.etudes.fire('pointerenter', mouse); s.tabs.metta.fire('pointerenter', mouse);
  s.timers.run(30000);
  assert.ok(!anyLure(s));
  assert.deepEqual(s.sound.plays, []); assert.equal(s.rafQ.length, 0);
  s.root.classList.remove('boot');
  s.tabs.sxm.fire('pointerenter', mouse);
  assert.ok(s.tabs.sxm.has('tw'), 'after the boot the pointer works');
});

test('reduced motion: nothing moves, nothing is lured, nothing is listened to', () => {
  const s = setup({ reduced: true });
  s.tabs.sxm.fire('pointerenter', mouse); s.tabs.etudes.fire('pointerenter', mouse); s.tabs.metta.fire('pointerenter', mouse);
  s.timers.run(30000);
  assert.ok(!anyLure(s));
  assert.deepEqual(s.sound.plays, []); assert.equal(s.timers.pending, 0);
  assert.doesNotThrow(() => s.fx.stop());
});

test('a hidden browser tab: the lure stands, and coming back brings no burst', () => {
  const s = setup({ open: 'about' });
  s.doc.hidden = true; s.doc.emit('visibilitychange');
  s.timers.run(60000);
  assert.ok(!anyLure(s));
  assert.equal(s.timers.pending, 0, 'no timer is waiting while hidden');
  s.doc.hidden = false; s.doc.emit('visibilitychange');
  s.timers.run(2400);
  assert.ok(!anyLure(s), 'a fresh delay, not the missed ones');
  let seen = false;
  for (let i = 0; i < 270 && !seen; i++) { s.timers.run(10); seen = anyLure(s); }
  assert.ok(seen, 'and then it beckons again');
});

test('hidden with flakes in the air: the loop stops and the flakes do not jump on return', () => {
  const s = setup();
  s.tabs.metta.fire('pointerenter', mouse); s.tabs.metta.fire('pointerleave', mouse);
  s.frame(16);
  s.doc.hidden = true; s.doc.emit('visibilitychange');
  s.frame(32);
  assert.equal(s.rafQ.length, 0, 'no frame is asked for while hidden');
  s.doc.hidden = false; s.doc.emit('visibilitychange');
  assert.equal(s.rafQ.length, 1, 'the loop resumes');
  const n = s.fx.state().flakes;
  s.frame(600000);   // ten minutes later, in one frame
  assert.ok(s.fx.state().flakes >= n - 1, 'the step is short: the flakes did not all age out in one frame');
});

test('the frame step is capped: a frame that comes very late does not age the flakes out', () => {
  const s = setup();
  s.tabs.metta.fire('pointerenter', mouse); s.tabs.metta.fire('pointerleave', mouse);
  s.frame(16); s.frame(32);
  const n = s.fx.state().flakes;
  assert.ok(n >= 4);
  s.frame(600000);   // the page was frozen for ten minutes, visible all the while
  assert.equal(s.fx.state().flakes, n, 'one short step, nobody ages out');
});

test('the mouse rests on METTA CORPSE and the browser tab is hidden: no ash piles up, no shake', () => {
  const s = setup();
  s.tabs.metta.fire('pointerenter', mouse);
  s.doc.hidden = true; s.doc.emit('visibilitychange');
  const n = s.fx.state().flakes;
  assert.ok(!s.tt.metta.has('shake'));
  s.timers.run(10000);
  assert.equal(s.fx.state().flakes, n, 'the flake count does not grow while hidden');
  assert.equal(s.timers.pending, 0);
  s.doc.hidden = false; s.doc.emit('visibilitychange');
  s.timers.run(1000);
  assert.equal(s.fx.state().flakes, n, 'and nothing is shed on return until the pointer comes again');
});

test('the mouse rests on ETUDES and the browser tab is hidden: the boil stops', () => {
  const s = setup();
  s.tabs.etudes.fire('pointerenter', mouse);
  s.timers.run(250);
  s.doc.hidden = true; s.doc.emit('visibilitychange');
  assert.ok(!s.tt.etudes.has('boil'));
  assert.ok(!s.scrib.has('on'));
  assert.equal(s.fx.state().boiling, false);
  assert.equal(s.timers.pending, 0);
});

test('shed does nothing while the page is hidden', () => {
  const s = setup();
  s.doc.hidden = true;
  s.tabs.metta.fire('pointerenter', mouse);
  assert.equal(s.fx.state().flakes, 0);
  assert.equal(s.rafQ.length, 0);
});

test('tab flakes spin and flip like the prototype ones, and sway by sin(t/320)*5', () => {
  const s = setup();
  s.tabs.metta.fire('pointerenter', mouse);
  const f = s.fx.flakesForTest();
  assert.ok(f.length >= 4);
  for (const k of f) {
    assert.ok(Math.abs(k.vr) <= 3, 'vr in +-3');
    assert.ok(k.vf >= 1 && k.vf <= 3, 'vf in 1..3');
    assert.equal(k.amp, 5);
    assert.ok(Math.abs(k.sw - 1000 / 320) < 1e-9);
  }
});

test('the open tab is never lured', () => {
  for (const open of ['sxm', 'etudes', 'metta']) {
    const s = setup({ open });
    const seen = { sxm: 0, etudes: 0, metta: 0 };
    for (let ms = 0; ms < 120000; ms += 20) {
      s.timers.run(20);
      if (s.tabs.sxm.has('tw')) seen.sxm++;
      if (s.tt.etudes.has('boil')) seen.etudes++;
      if (s.tt.metta.has('shake')) seen.metta++;
    }
    assert.equal(seen[open], 0, 'the open ' + open + ' stayed quiet');
    assert.ok(Object.entries(seen).filter(([k]) => k !== open).every(([, v]) => v > 0), 'the others were lured');
  }
});

test('stop() takes everything off', () => {
  const s = setup();
  s.tabs.sxm.fire('pointerenter', mouse); s.tabs.etudes.fire('pointerenter', mouse); s.tabs.metta.fire('pointerenter', mouse);
  s.fx.stop();
  for (const t of [s.tabs.sxm, s.tabs.etudes, s.tabs.metta]) for (const ev of ['pointerenter', 'pointerleave']) assert.equal(t.listeners(ev), 0, ev);
  assert.ok(!anyLure(s) && !s.scrib.has('on'));
  assert.equal(s.timers.pending, 0);
  assert.equal(s.doc._ls.visibilitychange.size, 0);
  assert.equal(s.fx.state().flakes, 0);
  s.frame(100);
  assert.equal(s.rafQ.length, 0);
  assert.doesNotThrow(() => s.fx.stop());
});
