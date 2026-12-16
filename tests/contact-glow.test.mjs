import { test } from 'node:test';
import assert from 'node:assert/strict';
import { el, mountedContact } from './helpers/fake-contact.mjs';
import { mountGlow, glowFrame, glowColor, GLOW, GLOW_SPEED, GLOW_FADE } from '../static/js/contact/glow.js';
import { afterBoot } from '../static/js/pages.js';
import { readOut } from './helpers/site.mjs';

// ---- a fake page for the glow alone: three fields, a chip, a clock and a frame queue ----
// observers: true hands the glow fake IntersectionObserver and ResizeObserver classes (s.io, s.ro: the instances)
function scene({ reduced = false, boot = false, hidden = false, observers = false } = {}) {
  let t = 0, nextId = 1, sent = false, flying = false;
  const q = new Map(), cancelled = [];
  const html = el(); if (boot) html.classList.add('boot');
  const made = [];
  const body = el({ append: (...xs) => xs.forEach((x) => made.push(x)) });
  const doc = el({
    documentElement: html, body, hidden,
    createElement: () => { const x = el(); x.remove = () => { x.removed = true; }; return x; },
  });
  const field = (id, rect) => {
    const f = el({ id, getBoundingClientRect: () => f.rect });
    f.rect = rect; f.shown = true;
    f.getClientRects = () => (f.shown ? [f.rect] : []);
    f.contains = (x) => x === f;
    return f;
  };
  const msg = field('cfMsg', { left: 10, top: 20, width: 300, height: 120 });
  const pkg = field('cfPkg', { left: 10, top: 180, width: 140, height: 40 });
  const unity = field('cfUnity', { left: 170, top: 180, width: 140, height: 40 });
  const chip = el();
  const root = el();
  const styles = [];
  const win = el({ scrollX: 0, scrollY: 100, innerWidth: 1200, innerHeight: 800, getComputedStyle: (f) => { styles.push(f); return { borderRadius: '6px' }; } });
  const obs = { io: null, ro: null };
  const fake = (key) => class {
    constructor(cb, opts) { this.cb = cb; this.opts = opts; this.watched = []; this.off = false; obs[key] = this; }
    observe(f) { this.watched.push(f); }
    disconnect() { this.off = true; this.watched = []; }
  };
  const glow = mountGlow({
    root, fields: [msg, pkg, unity], doc, win, reduced, sent: () => sent, off: () => flying,
    IO: observers ? fake('io') : undefined, RO: observers ? fake('ro') : undefined,
    raf: (fn) => { const id = nextId++; q.set(id, fn); return id; },
    caf: (id) => { cancelled.push(id); q.delete(id); },
    now: () => t,
  });
  const step = (ms = 16, n = 1) => {
    for (let i = 0; i < n; i++) {
      t += ms;
      const due = [...q.values()]; q.clear();
      for (const fn of due) fn(t);
    }
  };
  const focus = (target) => root.fire('focusin', { target });
  const rings = () => made.filter((x) => x.className === 'cf-glow');
  const halos = () => made.filter((x) => x.className === 'cf-glow-halo');
  const lit = (x) => x.style.display === 'block';
  // the observer reports on fields: [field, in view?] pairs
  const report = (...pairs) => obs.io.cb(pairs.map(([target, isIntersecting]) => ({ target, isIntersecting })));
  return { glow, msg, pkg, unity, chip, root, doc, html, body, made, q, cancelled, step, focus, rings, halos, lit, win, styles, obs, report, setSent: (v) => { sent = v; }, setFlying: (v) => { flying = v; } };
}

test('glow: the stand\'s defaults are the constants', () => {
  assert.equal(GLOW, 0.55);
  assert.equal(GLOW_SPEED, 0.18);
  assert.equal(GLOW_FADE, 0.3);
  assert.equal(glowColor(0.5), 'rgba(255,244,228,0.500)');
});

test('glow: one frame is the stand\'s «блик + дыхание»: two glints running round, a breathing ring and halo', () => {
  const C = glowColor, G = 0.4, breath = 0.25;
  const f = glowFrame({ G, ang: 90, breath, reduced: false });
  assert.equal(f.ring, `conic-gradient(from 90.00deg, ${C(0)} 0deg, ${C(G)} 38deg, ${C(0)} 80deg, ${C(0)} 180deg, ${C(G * 0.55)} 218deg, ${C(0)} 260deg), ${C(G * (0.12 + 0.25 * breath))}`);
  assert.equal(f.halo, `0 0 12.50px ${C(G * (0.06 + 0.16 * breath))}`);
  // reduced motion: the mean, still
  const r = glowFrame({ G, ang: 90, breath, reduced: true });
  assert.equal(r.ring, C(G * 0.3));
  assert.equal(r.halo, `0 0 15px ${C(G * 0.14)}`);
});

test('glow: only the three fields light up; the product/type chips do not', () => {
  const s = scene();
  s.focus(s.chip);
  s.step(16, 30);
  assert.equal(s.made.length, 0, 'a chip makes no glow');
  assert.equal(s.q.size, 0, 'and no frames');
  for (const f of [s.msg, s.pkg, s.unity]) {
    s.focus(f);
    s.step(16, 60);
    assert.ok(s.glow.level(f) > 0.9, `${f.id} lights up`);
  }
  assert.equal(s.rings().length, 3);
  s.glow.stop();
});

test('glow: the ring sits on the field\'s box in page coordinates, every frame', () => {
  const s = scene();
  s.focus(s.msg);
  s.step(16, 30);
  const [ring] = s.rings(), [halo] = s.halos();
  for (const x of [ring, halo]) {
    assert.ok(s.lit(x));
    assert.deepEqual([x.style.left, x.style.top, x.style.width, x.style.height, x.style.borderRadius], ['9px', '119px', '302px', '122px', '6px']);
  }
  assert.match(ring.style.background, /^conic-gradient\(from /);
  // the textarea is resized and the page scrolls: the ring follows in the next frame
  s.msg.rect = { left: 10, top: 20, width: 300, height: 200 };
  s.win.scrollY = 400;
  s.step();
  assert.deepEqual([ring.style.top, ring.style.height], ['419px', '202px']);
  s.glow.stop();
});

test('glow: moving to another field, the old glow fades out where it is and the new one fades in, never travelling', () => {
  const s = scene();
  s.focus(s.msg);
  s.step(16, 60);
  const msgRing = s.rings()[0];
  s.focus(s.unity);
  s.step(16, 3);
  const unityRing = s.rings()[1];
  assert.ok(s.glow.level(s.msg) > 0.3 && s.glow.level(s.msg) < 1, 'the old one is fading');
  assert.ok(s.glow.level(s.unity) > 0 && s.glow.level(s.unity) < 0.7, 'the new one is coming');
  assert.equal(msgRing.style.left, '9px', 'the old glow stays on its field');
  assert.equal(unityRing.style.left, '169px', 'the new glow is on its own field from the start');
  s.step(16, 60);
  assert.ok(!s.lit(msgRing), 'faded out');
  assert.ok(s.lit(unityRing));
  // a click elsewhere (a chip, the page) leaves the last chosen field lit
  s.focus(s.chip);
  s.step(16, 60);
  assert.ok(s.glow.level(s.unity) > 0.9);
  assert.ok(s.lit(unityRing));
  s.glow.stop();
});

test('glow: fades in over GLOW_FADE (time constant a third of it)', () => {
  const s = scene();
  s.focus(s.msg);
  s.step(0);        // the first frame starts the clock
  s.step(100);      // one time constant
  assert.ok(Math.abs(s.glow.level(s.msg) - (1 - Math.exp(-1))) < 1e-9);
  s.glow.stop();
});

test('glow: nothing under the boot screen; it comes when the boot ends and the loop is woken', () => {
  const s = scene({ boot: true });
  s.focus(s.msg);
  s.step(16, 30);
  assert.equal(s.glow.level(s.msg), 0);
  assert.ok(s.rings().every((r) => !s.lit(r)));
  assert.equal(s.q.size, 0, 'no frames while it waits');
  s.html.classList.remove('boot');
  s.glow.wake();
  s.step(16, 60);
  assert.ok(s.glow.level(s.msg) > 0.9);
  s.glow.stop();
});

test('glow: a field that is not rendered (hidden for Question) has no glow, and gets it back when shown', () => {
  const s = scene();
  s.focus(s.unity);
  s.step(16, 60);
  s.unity.shown = false;
  s.step();
  assert.ok(!s.lit(s.rings()[0]));
  assert.equal(s.glow.level(s.unity), 0);
  s.step(16, 5);
  assert.equal(s.q.size, 0, 'idle: the loop stopped');
  s.unity.shown = true;
  s.glow.wake();
  s.step(16, 60);
  assert.ok(s.lit(s.rings()[0]));
  s.glow.stop();
});

test('glow: after the form is sent it fades out and the loop stops', () => {
  const s = scene();
  s.focus(s.msg);
  s.step(16, 60);
  s.setSent(true);
  s.step(16, 120);
  assert.ok(!s.lit(s.rings()[0]));
  assert.equal(s.q.size, 0);
  s.glow.stop();
});

test('glow: while the letter flies (off) the glow is gone at once, not faded, and the loop stops; it comes back after', () => {
  const s = scene();
  s.focus(s.msg);
  s.step(16, 60);
  assert.ok(s.lit(s.rings()[0]));
  s.setFlying(true);
  s.glow.wake();
  s.step();
  assert.ok(!s.lit(s.rings()[0]), 'out in one frame');
  assert.equal(s.glow.level(s.msg), 0);
  assert.equal(s.q.size, 0);
  s.setFlying(false);
  s.glow.wake();
  s.step(16, 60);
  assert.ok(s.lit(s.rings()[0]));
  s.glow.stop();
});

test('glow: a hidden tab draws nothing; the glow comes back when the tab is seen', () => {
  const s = scene();
  s.focus(s.msg);
  s.step(16, 60);
  s.doc.hidden = true;
  s.doc.fire('visibilitychange');
  s.step();
  assert.ok(!s.lit(s.rings()[0]));
  assert.equal(s.q.size, 0);
  s.doc.hidden = false;
  s.doc.fire('visibilitychange');
  s.step(16, 60);
  assert.ok(s.lit(s.rings()[0]));
  s.glow.stop();
});

test('glow: the frame loop runs only while a glow is visible', () => {
  const s = scene();
  s.step(16, 5);
  assert.equal(s.q.size, 0, 'no field chosen: no frames');
  s.focus(s.msg);
  assert.equal(s.q.size, 1, 'a field chosen: one frame asked');
  s.focus(s.msg);
  assert.equal(s.q.size, 1, 'never two loops');
  s.step(16, 200);
  assert.equal(s.q.size, 1, 'it keeps running while lit (the glint runs)');
  s.glow.stop();
  assert.equal(s.q.size, 0);
});

test('glow: a lit field scrolled out of sight asks for no frames, and lights again when it is back (rect check, no observer)', () => {
  const s = scene();
  s.focus(s.msg);
  s.step(16, 60);
  s.msg.rect = { left: 10, top: 1400, width: 300, height: 120 };   // the page scrolled: the field is below the screen
  s.win.fire('scroll');
  s.step();
  assert.equal(s.q.size, 0, 'out of sight: the loop rests');
  s.win.fire('scroll');
  s.step(16, 5);
  assert.equal(s.q.size, 0, 'a scroll that leaves it out asks one look and rests again');
  assert.ok(s.glow.level(s.msg) > 0.9, 'it is still the lit field');
  s.msg.rect = { left: 10, top: 500, width: 300, height: 120 };
  s.win.fire('scroll');
  assert.equal(s.q.size, 1, 'back in view: the loop wakes');
  s.step(16, 3);
  assert.equal(s.q.size, 1, 'and keeps running');
  assert.ok(s.lit(s.rings()[0]));
  assert.equal(s.rings()[0].style.top, '599px', 'on the field where it is now');
  s.glow.stop();
  assert.equal(s.win.listeners(), 0, 'stop() takes the window listeners away');
});

test('glow: with an IntersectionObserver, a lit field out of sight asks for no frames and is not even measured; coming into view wakes it', () => {
  const s = scene({ observers: true });
  s.focus(s.msg);
  s.step(16, 60);
  assert.deepEqual(s.obs.io.watched, [s.msg]);
  let measured = 0;
  const box = s.msg.getBoundingClientRect;
  s.msg.getBoundingClientRect = () => { measured++; return box(); };
  s.report([s.msg, false]);
  s.step();
  assert.equal(s.q.size, 0, 'out of sight: no frames');
  s.win.fire('scroll');
  assert.equal(s.q.size, 0, 'a scroll asks for no frame: the observer will say when it is back');
  s.step(16, 5);
  assert.equal(s.q.size, 0);
  assert.equal(measured, 0, 'no layout read while it is away');
  s.report([s.msg, true]);
  assert.equal(s.q.size, 1, 'back in view: woken');
  s.step(16, 3);
  assert.equal(s.q.size, 1);
  assert.ok(measured > 0 && s.lit(s.rings()[0]));
  s.glow.stop();
  assert.ok(s.obs.io.off && s.obs.ro.off, 'stop() disconnects both observers');
});

test('glow: a glow fading out of sight is simply gone, the loop does not wait on it', () => {
  const s = scene({ observers: true });
  s.focus(s.msg);
  s.step(16, 60);
  s.focus(s.unity);
  s.step(16, 2);
  s.report([s.msg, false], [s.unity, false]);
  s.step();
  assert.equal(s.glow.level(s.msg), 0);
  assert.ok(!s.lit(s.rings()[0]));
  assert.equal(s.q.size, 0);
  s.glow.stop();
});

test('glow: the field\'s corner radius is read once, and again only after a resize of the window', () => {
  const s = scene();
  s.focus(s.msg);
  s.step(16, 120);
  assert.deepEqual(s.styles, [s.msg]);
  s.win.fire('resize');
  s.step(16, 10);
  assert.deepEqual(s.styles, [s.msg, s.msg]);
  s.glow.stop();
});

test('glow: under reduced motion the loop stops once the fade has settled; a resize of the window, a field or the page puts the still ring back', () => {
  const s = scene({ reduced: true, observers: true });
  s.focus(s.msg);
  s.step(16, 60);
  assert.equal(s.glow.level(s.msg), 1, 'settled');
  assert.equal(s.q.size, 0, 'no frames after the fade');
  const [ring] = s.rings();
  const still = ring.style.background;
  s.msg.rect = { left: 10, top: 20, width: 300, height: 200 };   // the textarea was dragged taller
  s.obs.ro.cb([]);
  assert.equal(s.q.size, 1, 'a field resized wakes it');
  s.step();
  assert.equal(ring.style.height, '202px', 'the ring is put back on the field');
  assert.equal(ring.style.background, still, 'still at its mean');
  assert.equal(s.q.size, 0, 'and rests again');
  assert.ok(s.obs.ro.watched.includes(s.root), 'the page is watched too: a line shown above a field moves it');
  s.win.fire('resize');
  assert.equal(s.q.size, 1, 'resize');
  s.step();
  assert.equal(s.q.size, 0, 'resize');
  s.glow.stop();
});

test('glow: reduced motion shows a still ring at the mean and a still halo, fading in and out', () => {
  const s = scene({ reduced: true });
  s.focus(s.msg);
  s.step(16, 60);
  const [ring] = s.rings(), [halo] = s.halos();
  const a = s.glow.level(s.msg);
  assert.equal(ring.style.background, glowColor(GLOW * a * 0.3));
  assert.equal(halo.style.boxShadow, `0 0 15px ${glowColor(GLOW * a * 0.14)}`);
  s.step(16, 200);
  const b = ring.style.background, h = halo.style.boxShadow;
  s.step(16, 37);
  assert.equal(ring.style.background, b, 'no glint, no breath');
  assert.equal(halo.style.boxShadow, h);
  s.focus(s.pkg);
  s.step(16, 3);
  assert.ok(s.glow.level(s.msg) < 1 && s.glow.level(s.msg) > 0, 'fades out, not cut');
  s.glow.stop();
});

test('glow: stop() removes every glow element, the frame and the listeners', () => {
  const s = scene();
  s.focus(s.msg); s.step(16, 30);
  s.focus(s.unity); s.step(16, 3);
  assert.ok(s.made.length === 4);
  s.glow.stop();
  assert.ok(s.made.every((x) => x.removed));
  assert.equal(s.q.size, 0);
  assert.equal(s.root.listeners(), 0);
  assert.equal(s.doc.listeners(), 0);
  s.focus(s.pkg);
  assert.equal(s.q.size, 0, 'dead');
});

test('glow: the ring is a 1.5 px border mask over a halo, in the stylesheet', () => {
  const css = readOut('main.css');
  const ring = css.match(/\.cf-glow\s*\{([^}]*)\}/)?.[1] ?? '';
  for (const p of [/padding:\s*1\.5px/, /mask-composite:\s*exclude/, /z-index:\s*4/]) assert.match(ring, p);
  assert.match(css, /\.cf-glow-halo\s*\{[^}]*z-index:\s*3/);
  assert.match(css, /\.cf-glow,\s*\.cf-glow-halo\s*\{[^}]*position:\s*absolute[^}]*pointer-events:\s*none/);
});

// ---- afterBoot: what the module runs once the boot screen is gone ----
test('afterBoot: at once without a boot; on bootend under it, once; forgotten on demand', () => {
  const calls = [];
  const html = el(), doc = el({ documentElement: html });
  afterBoot(doc, () => calls.push('now'));
  assert.deepEqual(calls, ['now']);
  html.classList.add('boot');
  afterBoot(doc, () => calls.push('later'));
  assert.deepEqual(calls, ['now']);
  html.classList.remove('boot');
  doc.fire('bootend'); doc.fire('bootend');
  assert.deepEqual(calls, ['now', 'later']);
  html.classList.add('boot');
  const forget = afterBoot(doc, () => calls.push('never'));
  forget();
  doc.fire('bootend');
  assert.equal(calls.length, 2);
  assert.equal(doc.listeners(), 0);
});

// ---- the contact tab ----
test('contact: the message field takes the focus when the tab opens, without a scroll', async () => {
  const s = await mountedContact();
  try { assert.deepEqual(s.msg.focused, { preventScroll: true }); } finally { s.unmount(); }
});

test('contact under the boot screen: the message field takes the focus when the boot ends, not before', async () => {
  const s = await mountedContact({ boot: true });
  try {
    assert.equal(s.msg.focused, undefined);
    s.html.classList.remove('boot');
    s.doc.fire('bootend');
    assert.deepEqual(s.msg.focused, { preventScroll: true });
  } finally { s.unmount(); }
});

test('contact: a product or type chip picked (click, or Enter through click) puts the cursor in the message field', async () => {
  const s = await mountedContact();
  try {
    for (const chip of [s.prodSpans[1], s.typeSpans[1], s.typeSpans[0]]) {
      s.msg.focused = undefined;
      chip.fire('click');
      assert.deepEqual(s.msg.focused, { preventScroll: true });
    }
    s.msg.focused = undefined;
    s.typeSpans[2].fire('keydown', { key: 'Enter' });
    assert.deepEqual(s.msg.focused, { preventScroll: true });
  } finally { s.unmount(); }
});

test('contact on a touch screen: no focus on open or after a chip (it would pop the keyboard)', async () => {
  for (const touch of ['coarse', 'hover']) {
    const s = await mountedContact({ touch });
    try {
      assert.equal(s.msg.focused, undefined, touch);
      s.typeSpans[1].fire('click');
      s.prodSpans[1].fire('click');
      assert.equal(s.msg.focused, undefined, touch);
    } finally { s.unmount(); }
  }
});

test('contact: the focused message field glows; unmount leaves no glow, no frame and no document listener', async () => {
  const s = await mountedContact();
  try {
    s.root.fire('focusin', { target: s.msg });
    s.frames(16, 30);
    const rings = s.appended.filter((x) => x.className === 'cf-glow');
    assert.equal(rings.length, 1);
    assert.equal(rings[0].style.display, 'block');
  } finally { s.unmount(); }
  assert.ok(s.appended.length > 0 && s.appended.every((x) => x.removed));
  assert.equal(s.pending(), 0);
  assert.equal(s.doc.listeners(), 0);
});
