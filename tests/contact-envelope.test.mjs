import { test } from 'node:test';
import assert from 'node:assert/strict';
import { el, mountedContact } from './helpers/fake-contact.mjs';
import { sendOff, comeBack } from '../static/js/contact/envelope.js';
import { settle } from './helpers/stand-in-audio.mjs';

// ---- motions by hand: every animate() is logged and ends when the test says so; wait() too ----
function motions({ throws = false } = {}) {
  const log = [], waits = [];
  const animate = (target, kf, o) => {
    if (throws) throw new Error('no animate');
    let end;
    const a = { el: target, kf, o, cancelled: false, cancel() { a.cancelled = true; }, finished: new Promise((r) => { end = r; }) };
    a.end = () => end(a);
    log.push(a);
    return a;
  };
  const wait = (ms) => new Promise((r) => waits.push({ ms, go: r }));
  return { log, waits, animate, wait };
}
const sounds = () => {
  const said = [];
  return { said, need() { said.push('need'); return Promise.resolve(); }, fold() { said.push('fold'); }, flap() { said.push('flap'); }, fly() { said.push('fly'); }, stop() { said.push('stop'); } };
};
const box = (left, top, width, height) => () => ({ left, top, width, height, right: left + width, bottom: top + height });
const ticks = async (n = 4) => { for (let i = 0; i < n; i++) await settle(); };

// ---- envelope.js on a small page: the product row and the form, each with a clone that has ids, a frame and a select ----
function letter({ reduced = false, boot = false, throws = false } = {}) {
  const m = motions({ throws }), sound = sounds(), layers = [];
  const kids = (x) => { x.kids = []; x.append = (...k) => x.kids.push(...k); return x; };
  const html = el(); if (boot) html.classList.add('boot');
  const doc = el({
    documentElement: html, body: el({ append: (...x) => layers.push(...x) }),
    createElement: (t) => kids(el({ tagName: t.toUpperCase() })), createElementNS: (ns, t) => kids(el({ tagName: t, ns })),
  });
  const win = { scrollX: 0, scrollY: 50, innerWidth: 1200, innerHeight: 800 };
  const cloneOf = (name, value) => {
    const inner = el({ id: 'inner' }), frame = el(), sel = el({ value: '' });
    inner.setAttribute('id', 'inner');
    const c = el({ name });
    c.setAttribute('id', name);
    c.querySelectorAll = (q) => (q === '[id]' ? [inner] : q === 'iframe, script' ? [frame] : q === 'select' ? [sel] : []);
    return Object.assign(c, { inner, frame, sel, value });
  };
  const prod = el({ getBoundingClientRect: box(100, 240, 640, 40) });
  const form = el({ getBoundingClientRect: box(100, 300, 600, 600) });
  const formSel = el({ value: '0.9.13' });
  form.querySelectorAll = (q) => (q === 'select' ? [formSel] : []);
  const clones = { prod: cloneOf('cfPick'), form: cloneOf('cf') };
  prod.cloneNode = () => clones.prod;
  form.cloneNode = () => clones.form;
  const done = el(), landed = [], dressed = [];
  const flight = sendOff({
    doc, win, prod, form, done, reduced, sound, animate: m.animate, wait: m.wait,
    land: () => landed.push({ prodDisplay: prod.style.display }), dress: (c) => dressed.push(c),
  });
  return { ...m, sound, layers, doc, win, prod, form, done, clones, landed, dressed, flight };
}
const sheetOf = (s) => s.layers.find((x) => x.tagName === 'DIV' && x.kids.some((k) => k.name));
const skyOf = (s) => s.layers.find((x) => x.tagName === 'DIV' && x.kids[0]?.tagName === 'svg');

test('envelope: the product row and the form go onto one sheet over their union; the originals hide; clones lose ids and frames', () => {
  const s = letter();
  const sheet = sheetOf(s);
  assert.ok(sheet, 'a sheet in the body');
  for (const p of ['position:absolute', 'left:100px', 'top:290px', 'width:640px', 'height:660px', 'pointer-events:none']) assert.ok(sheet.style.cssText.includes(p), p);
  assert.equal(sheet.getAttribute('aria-hidden'), 'true');
  assert.deepEqual(sheet.kids, [s.clones.prod, s.clones.form]);
  for (const c of sheet.kids) {
    assert.equal(c.getAttribute('id'), undefined);
    assert.equal(c.inner.getAttribute('id'), undefined);
    assert.ok(c.frame.removed, 'no second Turnstile frame');
  }
  assert.ok(s.clones.form.style.cssText.includes('top:60px') && s.clones.form.style.cssText.includes('width:600px'));
  assert.equal(s.clones.form.sel.value, '0.9.13', 'the picked version shows in the clone');
  assert.deepEqual(s.dressed, [s.clones.prod, s.clones.form]);
  assert.equal(s.prod.style.visibility, 'hidden');
  assert.equal(s.form.style.visibility, 'hidden');
});

test('envelope: the fold — 440 ms to 230×146 at the centre, paper colours; the clones fade in 300 ms; the paper rustles', () => {
  const s = letter();
  const sheet = sheetOf(s), fold = s.log.find((a) => a.el === sheet);
  assert.deepEqual(fold.kf, [
    { transform: 'none', borderColor: 'transparent', background: 'rgba(0,0,0,0)', boxShadow: 'none' },
    { transform: `scale(${230 / 640}, ${146 / 660})`, borderColor: 'rgba(52,46,38,.6)', background: '#e9e3d6', boxShadow: '0 6px 18px rgba(0,0,0,.45)' },
  ]);
  assert.deepEqual(fold.o, { duration: 440, easing: 'cubic-bezier(.5,0,.2,1)', fill: 'forwards' });
  assert.ok(sheet.style.cssText.includes('transform-origin:50% 50%'));
  for (const c of sheet.kids) {
    const f = s.log.find((a) => a.el === c);
    assert.deepEqual(f.kf, [{ opacity: 1 }, { opacity: 0 }]);
    assert.deepEqual(f.o, { duration: 300, easing: 'ease-in', fill: 'forwards' });
  }
  assert.deepEqual(s.sound.said, ['fold']);
});

test('envelope: the envelope is a 230×146 SVG in a fixed, clipping layer (no scrollbar), centred on the letter, with a shadow', () => {
  const s = letter();
  const sky = skyOf(s);
  for (const p of ['position:fixed', 'inset:0', 'overflow:hidden', 'pointer-events:none']) assert.ok(sky.style.cssText.includes(p), p);
  assert.equal(sky.getAttribute('aria-hidden'), 'true');
  const svg = sky.kids[0];
  assert.equal(svg.getAttribute('width'), '230');
  assert.equal(svg.getAttribute('height'), '146');
  // the union is 100..740 × 240..900 in the viewport: centre 420, 570
  for (const p of ['left:305px', 'top:497px', 'drop-shadow']) assert.ok(svg.style.cssText.includes(p), p);
  const [rect, flap, sides] = svg.kids;
  assert.equal(rect.tagName, 'rect');
  assert.equal(rect.getAttribute('fill'), '#e9e3d6');
  assert.equal(rect.getAttribute('stroke'), 'rgba(52,46,38,.6)');
  assert.equal(rect.getAttribute('opacity'), '0');
  assert.equal(flap.getAttribute('d'), `M1 1 L115 ${146 * 0.56} L229 1`);
  assert.equal(flap.getAttribute('pathLength'), '1');
  assert.equal(flap.getAttribute('stroke-dashoffset'), '1');
  assert.equal(sides.getAttribute('opacity'), '0');
  assert.match(sides.getAttribute('d'), /^M1 145 L.* M229 145 L/);
});

test('envelope: fold, then box, flap and sides, a 620 ms hold, then the flight; land comes only after it', async () => {
  const s = letter();
  const svg = skyOf(s).kids[0], [rect, flap, sides] = svg.kids, sheet = sheetOf(s);
  assert.equal(s.log.some((a) => [rect, flap, sides].includes(a.el)), false, 'nothing of the envelope before the fold ends');
  s.log.find((a) => a.el === sheet).end();
  await ticks();
  assert.ok(sheet.removed);
  const of = (x) => s.log.find((a) => a.el === x);
  assert.deepEqual([of(rect).kf, of(rect).o], [[{ opacity: 0 }, { opacity: 1 }], { duration: 120, fill: 'forwards' }]);
  assert.deepEqual([of(flap).kf, of(flap).o], [[{ strokeDashoffset: 1 }, { strokeDashoffset: 0 }], { duration: 300, delay: 60, easing: 'ease-out', fill: 'forwards' }]);
  assert.deepEqual([of(sides).kf, of(sides).o], [[{ opacity: 0 }, { opacity: 0.55 }], { duration: 260, delay: 220, fill: 'forwards' }]);
  assert.deepEqual(s.sound.said, ['fold', 'flap']);
  assert.deepEqual(s.waits.map((w) => w.ms), [620]);
  assert.equal(of(svg), undefined, 'no flight during the hold');
  s.waits[0].go();
  await ticks();
  const fly = of(svg);
  assert.deepEqual(fly.kf, [
    { transform: 'translate(0px, 0px) rotate(0deg)', opacity: 1 },
    { transform: 'translate(0px, 8px) rotate(2deg)', opacity: 1, offset: 0.15 },
    { transform: 'translate(660px, -560px) rotate(-14deg) scale(.6)', opacity: 0 },
  ]);
  assert.deepEqual(fly.o, { duration: 900, easing: 'cubic-bezier(.55,0,.35,1)', fill: 'forwards' });
  assert.deepEqual(s.sound.said, ['fold', 'flap', 'fly']);
  assert.equal(s.landed.length, 0);
  fly.end();
  assert.equal(await s.flight.finished, true);
  assert.deepEqual(s.landed, [{ prodDisplay: 'none' }], 'lands once, the product row already out of the flow');
  assert.ok(s.layers.every((x) => x.removed), 'every layer gone');
  assert.equal(s.prod.style.visibility, '');
  assert.equal(s.form.style.visibility, '');
  const shown = of(s.done);
  assert.deepEqual(shown.kf, [{ opacity: 0, transform: 'translateY(6px)' }, { opacity: 1, transform: 'none' }]);
  assert.deepEqual(shown.o, { duration: 450, easing: 'ease-out' });
});

test('envelope under reduced motion: no fold, no flight, no whoosh — the form fades out in 200 ms, the thanks in 250', async () => {
  const s = letter({ reduced: true });
  assert.equal(s.layers.length, 0, 'no sheet, no envelope');
  const outs = s.log.filter((a) => a.el === s.form || a.el === s.prod);
  assert.equal(outs.length, 2);
  for (const a of outs) { assert.deepEqual(a.kf, [{ opacity: 1 }, { opacity: 0 }]); assert.equal(a.o.duration, 200); }
  assert.deepEqual(s.sound.said, ['fold'], 'one soft paper burst, no whoosh');
  outs.forEach((a) => a.end());
  assert.equal(await s.flight.finished, true);
  assert.deepEqual(s.landed, [{ prodDisplay: 'none' }]);
  assert.ok(outs.every((a) => a.cancelled), 'the fade lets go, so the form is visible when it comes back');
  const shown = s.log.find((a) => a.el === s.done);
  assert.deepEqual(shown.kf, [{ opacity: 0 }, { opacity: 1 }]);
  assert.equal(shown.o.duration, 250);
  assert.ok(!s.sound.said.includes('fly'));
});

test('envelope under the boot screen: no motion, it lands at once', async () => {
  const s = letter({ boot: true });
  assert.equal(await s.flight.finished, true);
  assert.equal(s.landed.length, 1);
  assert.equal(s.layers.length, 0);
  assert.deepEqual(s.sound.said, []);
});

test('envelope: cancel() mid-flight takes every layer away, shows the originals again and never lands or sounds again', async () => {
  const s = letter();
  s.log.find((a) => a.el === sheetOf(s)).end();
  await ticks();
  s.flight.cancel();
  assert.ok(s.layers.every((x) => x.removed));
  assert.equal(s.prod.style.visibility, '');
  assert.equal(s.form.style.visibility, '');
  assert.equal(await s.flight.finished, false);
  s.waits[0].go();
  await ticks();
  assert.deepEqual(s.sound.said, ['fold', 'flap']);
  assert.equal(s.landed.length, 0);
  assert.equal(s.prod.style.display, undefined);
});

test('envelope: without a working animate() the thanks still come', async () => {
  const s = letter({ throws: true });
  assert.equal(await s.flight.finished, true);
  assert.equal(s.landed.length, 1);
  assert.ok(s.layers.every((x) => x.removed));
  assert.equal(s.form.style.visibility, '');
});

test('envelope: comeBack() puts the product row back in the flow and fades it and the form in over 350 ms', () => {
  const m = motions(), prod = el(), form = el();
  prod.style.display = 'none';
  comeBack({ prod, form, animate: m.animate });
  assert.equal(prod.style.display, '');
  assert.deepEqual(m.log.map((a) => [a.el, a.kf, a.o.duration]), [[prod, [{ opacity: 0 }, { opacity: 1 }], 350], [form, [{ opacity: 0 }, { opacity: 1 }], 350]]);
});

// ---- the Contact page: a real send through the fake network ----
async function contact(opts = {}) {
  const m = motions(), sound = sounds();
  const s = await mountedContact({ audio: {}, ...opts, inject: { animate: m.animate, wait: m.wait, envelopeSound: () => sound } });
  await settle();
  s.token();
  s.msg.value = 'The tooltip disappears on the last point';
  const submit = async () => { s.cf.fire('submit'); await ticks(); };
  // runs the flight to its end, one step at a time
  const fly = async () => {
    for (let i = 0; i < 6; i++) {
      for (const a of m.log.filter((x) => !x.ended && x.el !== s.done)) { a.ended = true; a.end(); }
      for (const w of m.waits.splice(0)) w.go();
      await ticks();
    }
  };
  return { s, m, sound, submit, fly };
}

test('contact: a failed send keeps the error line and plays no envelope', async () => {
  const { s, m, sound, submit } = await contact();
  try {
    s.net.reply = () => ({ status: 500, json: async () => ({ ok: false, error: 'server' }) });
    await submit();
    assert.equal(s.net.calls.length, 1);
    assert.match(s.sendErr.textContent, /^Couldn't send it/);
    assert.equal(m.log.length, 0);
    assert.ok(!sound.said.includes('fold'));
    assert.ok(!s.wrap.classList.contains('cf-sent'));
  } finally { s.unmount(); }
});

test('contact: a successful send folds the letter and flies it off before the thanks show; then the thanks take the focus', async () => {
  const { s, m, sound, submit, fly } = await contact();
  try {
    await submit();
    assert.equal(s.net.calls.length, 1);
    assert.ok(m.log.length > 0, 'the fold started');
    assert.ok(!s.wrap.classList.contains('cf-sent'), 'not yet');
    assert.equal(s.done.focused, undefined);
    await fly();
    assert.deepEqual(sound.said.filter((x) => x !== 'need'), ['fold', 'flap', 'fly']);
    assert.ok(s.wrap.classList.contains('cf-sent'));
    assert.equal(s.pick.style.display, 'none', 'the product row leaves no gap');
    assert.deepEqual(s.done.focused, { preventScroll: true });
    assert.ok(m.log.some((a) => a.el === s.done && a.o.duration === 450));
    const ours = s.appended.filter((x) => x.className !== 'cf-glow' && x.className !== 'cf-glow-halo');
    assert.ok(ours.length > 0 && ours.every((x) => x.removed), 'no layer left');
  } finally { s.unmount(); }
});

test('contact: the glow is gone while the letter flies', async () => {
  const { s, submit, fly } = await contact();
  try {
    s.root.fire('focusin', { target: s.msg });
    s.frames(16, 30);
    const ring = s.appended.find((x) => x.className === 'cf-glow');
    assert.equal(ring.style.display, 'block');
    await submit();
    s.frames(16, 1);
    assert.equal(ring.style.display, 'none');
    await fly();
    s.frames(16, 30);
    assert.equal(ring.style.display, 'none');
  } finally { s.unmount(); }
});

test('contact: a second submit during the flight sends nothing', async () => {
  const { s, submit } = await contact();
  try {
    await submit();
    s.token('fresh');
    await submit();
    assert.equal(s.net.calls.length, 1);
  } finally { s.unmount(); }
});

test('contact under reduced motion: no envelope and no whoosh, the thanks still come', async () => {
  const { s, m, sound, submit, fly } = await contact({ reducedMotion: true });
  try {
    await submit();
    await fly();
    assert.ok(!sound.said.includes('fly') && !sound.said.includes('flap'));
    assert.equal(s.appended.filter((x) => x.tagName === 'svg' || x.kids?.length).length, 0);
    assert.ok(!m.log.some((a) => a.kf[1]?.transform?.startsWith('scale')));
    assert.ok(s.wrap.classList.contains('cf-sent'));
    assert.equal(s.pick.style.display, 'none');
  } finally { s.unmount(); }
});

test('contact: leaving the page mid-flight removes the layers, shows the originals and lets no more sound out', async () => {
  const { s, m, sound, submit } = await contact();
  await submit();
  m.log[0].end();
  await ticks();
  s.unmount();
  const ours = s.appended.filter((x) => x.className !== 'cf-glow' && x.className !== 'cf-glow-halo');
  assert.ok(ours.length > 0 && ours.every((x) => x.removed));
  assert.equal(s.pick.style.visibility, '');
  assert.equal(s.cf.style.visibility, '');
  assert.ok(sound.said.includes('stop'));
  for (const w of m.waits.splice(0)) w.go();
  await ticks();
  assert.ok(!sound.said.includes('fly'));
  assert.ok(!s.wrap.classList.contains('cf-sent'));
});

test('contact: «write another one» brings the product row back, fades it and the form in, the cursor in the message without a scroll', async () => {
  const { s, m, submit, fly } = await contact();
  try {
    await submit();
    await fly();
    s.msg.focused = undefined;
    s.again.fire('click');
    assert.ok(!s.wrap.classList.contains('cf-sent'));
    assert.equal(s.pick.style.display, '');
    assert.ok(m.log.some((a) => a.el === s.pick && a.o.duration === 350));
    assert.ok(m.log.some((a) => a.el === s.cf && a.o.duration === 350));
    assert.deepEqual(s.msg.focused, { preventScroll: true });
  } finally { s.unmount(); }
});

test('contact on a touch screen: «write another one» does not focus the message (no keyboard pops up); the form takes the focus', async () => {
  for (const touch of ['coarse', 'hover']) {
    const { s, submit, fly } = await contact({ touch });
    try {
      await submit();
      await fly();
      s.cf.focused = undefined;
      s.again.fire('click');
      assert.equal(s.msg.focused, undefined, touch);
      assert.equal(s.cf.tabIndex, -1, `${touch}: the form can take the focus`);
      assert.deepEqual(s.cf.focused, { preventScroll: true }, `${touch}: the focus stays on the form, not on <body>`);
      assert.equal(s.pick.style.display, '');
    } finally { s.unmount(); }
  }
});
