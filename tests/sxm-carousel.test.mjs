import { test, mock } from 'node:test';
import assert from 'node:assert/strict';

const tick = () => new Promise((r) => setImmediate(r));
function el(extra = {}) {
  const L = {}, classes = new Set(), attrs = {};
  const e = {
    dataset: {}, style: {}, ...extra,
    classList: { add: (c) => classes.add(c), remove: (c) => classes.delete(c), contains: (c) => classes.has(c), toggle(c, f) { (f === undefined ? !classes.has(c) : f) ? classes.add(c) : classes.delete(c); } },
    setAttribute: (k, v) => { attrs[k] = String(v); }, removeAttribute: (k) => { delete attrs[k]; }, getAttribute: (k) => attrs[k],
    addEventListener: (t, fn) => (L[t] ||= []).push(fn), removeEventListener: (t, fn) => { L[t] = (L[t] || []).filter((f) => f !== fn); },
    fire: (t, e2 = {}) => (L[t] || []).slice().forEach((fn) => fn({ preventDefault() {}, ...e2 })),
    listeners: () => Object.values(L).flat().length,
  };
  return e;
}
const frames = ['f0.png', 'f1.png', 'f2.png', 'f3.png'];
function setup({ reducedMotion = false, hidden = false } = {}) {
  const anims = [], preloaded = [], focused = [];
  const decodes = new Map(); // img -> { resolve, reject }
  let imgN = 0;
  const view = el({ children: [] });
  const img = () => {
    const i = el({ src: '', id: ++imgN });
    i.cloneNode = () => img();
    i.remove = () => { view.children = view.children.filter((c) => c !== i); };
    i.decode = () => new Promise((resolve, reject) => decodes.set(i, { resolve, reject }));
    i.animate = (kf, opts) => {
      const a = { img: i, kf, opts, done: false, cancelled: false, finish() { a.done = true; }, cancel() { a.cancelled = true; }, finished: null };
      a.finished = new Promise((r) => { a.end = r; }); anims.push(a); return a;
    };
    return i;
  };
  const first = img(); first.src = frames[0]; view.children.push(first);
  view.appendChild = (n) => { view.children.push(n); return n; };
  view.querySelector = (q) => (q === 'img' ? view.children[0] : null);
  view.focus = () => focused.push('view');
  const arrows = [el(), el()]; arrows[0].classList.add('l'); arrows[1].classList.add('r');
  const clicks = { arr: 0, lb: 0 };
  for (const a of arrows) a.click = () => { clicks.arr++; a.fire('click'); };
  const dots = frames.map((_, k) => { const d = el(); d.setAttribute('aria-label', `Frame ${k + 1} of 4`); return d; });
  dots[0].classList.add('on'); dots[0].setAttribute('aria-current', 'true');
  const shot = el();
  const gal = el({ dataset: { i: '0', frames: frames.join(' ') },
    querySelector: (q) => (q === '.shot' ? shot : q === '.view' ? view : null),
    querySelectorAll: (q) => (q === '.dot' ? dots : q === '.arr' ? arrows : []) });
  const lbAnims = [];
  const lbImg = el({ decode: () => Promise.resolve(), animate(kf, opts) { const a = { kf, opts, cancelled: false, cancel() { a.cancelled = true; } }; lbAnims.push(a); return a; } });
  const lbL = el({ focus: () => { doc.activeElement = lbL; focused.push('arrL'); } }), lbR = el({ focus: () => { doc.activeElement = lbR; focused.push('arrR'); } });
  lbL.classList.add('lb-arr'); lbL.classList.add('l'); lbR.classList.add('lb-arr'); lbR.classList.add('r');
  for (const a of [lbL, lbR]) a.click = () => { clicks.lb++; lb.fire('click', { target: { closest: (q) => (q === '.lb-arr' ? a : null) } }); };
  const lbBox = el({ children: [], replaceChildren(...n) { lbBox.children = n; } }), lbLive = el({ textContent: '' });
  const lb = el({ querySelector: (q) => (q === 'img' ? lbImg : q === '.lb-dots' ? lbBox : q === '.lb-live' ? lbLive : null),
    querySelectorAll: (q) => (q === '.lb-arr' ? [lbL, lbR] : []), focus: () => { doc.activeElement = lb; focused.push('lb'); } });
  const html = el();
  const doc = { ...el(), hidden, activeElement: null,
    createElement: () => { const d = el(); d.focus = () => { doc.activeElement = d; focused.push('dot'); }; return d; }, documentElement: html,
    defaultView: { Image: class { set src(v) { preloaded.push(v); } } }, getElementById: () => null };
  const root = el({ ownerDocument: doc, closest: () => null,
    querySelector: (q) => (q === '#lb' ? lb : null), querySelectorAll: (q) => (q === '.gal' ? [gal] : []) });
  return { clicks, root, gal, view, dots, arrows, lb, lbImg, lbAnims, lbL, lbR, lbBox, lbLive, html, doc, anims, preloaded, decodes, focused, shot,
    ctx: { live: null, hash: '', reducedMotion }, cur: () => view.children[0] };
}
const [L, R] = [0, 1];
const dotOn = (s) => s.dots.map((d) => d.classList.contains('on'));

test('carousel: an arrow slides the new frame in from its side, the old one out the other way', async () => {
  const { mount, unmount } = await import('../static/js/pages/sxm.js');
  const s = setup(); mount(s.root, s.ctx);
  s.arrows[R].fire('click');
  assert.equal(s.gal.dataset.i, '1');
  assert.deepEqual(dotOn(s), [false, true, false, false]);
  assert.equal(s.dots[1].getAttribute('aria-current'), 'true'); assert.equal(s.dots[0].getAttribute('aria-current'), undefined);
  assert.equal(s.view.children.length, 2);
  s.decodes.get(s.view.children[1]).resolve(); await tick();
  assert.equal(s.anims.length, 2);
  const [enter, leave] = s.anims;
  assert.equal(enter.img.src, 'f1.png'); assert.equal(enter.kf[0].transform, 'translateX(48px)');
  assert.equal(leave.img.src, 'f0.png'); assert.equal(leave.kf[1].transform, 'translateX(-48px)');
  assert.equal(enter.opts.duration, 320);
  s.anims.forEach((a) => a.end()); await tick();
  assert.equal(s.view.children.length, 1); assert.equal(s.cur().src, 'f1.png');
  unmount();
});
test('carousel: the arrow keeps its side round the end; a dot goes where it stands', async () => {
  const { mount, unmount } = await import('../static/js/pages/sxm.js');
  const s = setup(); mount(s.root, s.ctx);
  s.arrows[L].fire('click'); // 0 -> 3 by the left arrow: the frame comes from the left
  s.decodes.get(s.view.children[1]).resolve(); await tick();
  assert.equal(s.gal.dataset.i, '3'); assert.equal(s.anims[0].kf[0].transform, 'translateX(-48px)');
  s.dots[0].fire('click'); // 3 -> 0 by a dot, which lies to the left
  s.decodes.get(s.view.children[1]).resolve(); await tick();
  assert.equal(s.anims.at(-2).kf[0].transform, 'translateX(-48px)');
  s.dots[3].fire('click'); // 0 -> 3 by a dot: from the right
  s.decodes.get(s.view.children[1]).resolve(); await tick();
  assert.equal(s.anims.at(-2).kf[0].transform, 'translateX(48px)');
  unmount();
});
test('carousel: the next click finishes the running slide; never more than two frames, and two only during a slide', async () => {
  const { mount, unmount } = await import('../static/js/pages/sxm.js');
  const s = setup(); mount(s.root, s.ctx);
  assert.equal(s.view.children.length, 1);
  s.arrows[R].fire('click');
  s.decodes.get(s.view.children[1]).resolve(); await tick();
  assert.equal(s.view.children.length, 2);
  s.arrows[R].fire('click'); // the first slide is over at once, the second begins
  assert.ok(s.anims.slice(0, 2).every((a) => a.done));
  assert.equal(s.view.children.length, 2);
  assert.equal(s.view.children[0].src, 'f1.png');
  s.arrows[R].fire('click'); // a third click while the second still waits for decoding
  assert.equal(s.view.children.length, 2);
  assert.equal(s.view.children[0].src, 'f2.png'); assert.equal(s.view.children[1].src, 'f3.png');
  assert.equal(s.gal.dataset.i, '3');
  s.decodes.get(s.view.children[1]).resolve(); await tick();
  s.anims.forEach((a) => a.end()); await tick();
  assert.equal(s.view.children.length, 1); assert.equal(s.cur().src, 'f3.png');
  assert.equal(s.cur().style.opacity, '');
  unmount();
});
test('carousel: a slow frame slides after 0.3 s', async () => {
  mock.timers.enable({ apis: ['setTimeout'] });
  try {
    const { mount, unmount } = await import('../static/js/pages/sxm.js');
    const s = setup(); mount(s.root, s.ctx);
    s.arrows[R].fire('click');
    mock.timers.tick(299); await tick();
    assert.equal(s.anims.length, 0);
    mock.timers.tick(1); await tick();
    assert.equal(s.anims.length, 2);
    unmount();
  } finally { mock.timers.reset(); }
});
test('carousel: a broken frame still changes, the next click works', async () => {
  const { mount, unmount } = await import('../static/js/pages/sxm.js');
  const s = setup(); mount(s.root, s.ctx);
  s.arrows[R].fire('click');
  s.decodes.get(s.view.children[1]).reject(new Error('broken')); await tick();
  assert.equal(s.anims.length, 2);
  s.arrows[R].fire('click');
  assert.equal(s.gal.dataset.i, '2');
  s.decodes.get(s.view.children[1]).resolve(); await tick();
  s.anims.forEach((a) => a.end()); await tick();
  assert.equal(s.view.children.length, 1); assert.equal(s.cur().src, 'f2.png');
  unmount();
});
test('carousel: reduced motion dissolves without moving', async () => {
  const { mount, unmount } = await import('../static/js/pages/sxm.js');
  const s = setup({ reducedMotion: true }); mount(s.root, s.ctx);
  s.arrows[R].fire('click'); s.decodes.get(s.view.children[1]).resolve(); await tick();
  assert.equal(s.anims.length, 2);
  for (const a of s.anims) for (const k of a.kf) assert.deepEqual(Object.keys(k), ['opacity']);
  unmount();
});
test('carousel: a hidden browser tab swaps at once, nothing animates or piles up', async () => {
  const { mount, unmount } = await import('../static/js/pages/sxm.js');
  const s = setup({ hidden: true }); mount(s.root, s.ctx);
  s.arrows[R].fire('click'); s.arrows[R].fire('click');
  assert.equal(s.anims.length, 0); assert.equal(s.view.children.length, 1); assert.equal(s.cur().src, 'f2.png');
  unmount();
});
test('carousel: the neighbours of the shown frame are loaded ahead', async () => {
  const { mount, unmount } = await import('../static/js/pages/sxm.js');
  const s = setup(); mount(s.root, s.ctx);
  s.arrows[R].fire('click');
  assert.ok(s.preloaded.includes('f0.png') && s.preloaded.includes('f2.png'));
  unmount();
});
test('carousel: unmount while waiting for a frame or in the middle of a slide does not throw and leaves one frame', async () => {
  const { mount, unmount } = await import('../static/js/pages/sxm.js');
  const s = setup(); mount(s.root, s.ctx);
  s.arrows[R].fire('click'); // waiting for decode
  const late = s.decodes.get(s.view.children[1]);
  unmount();
  assert.equal(s.view.children.length, 1); assert.equal(s.cur().src, 'f1.png');
  late.resolve(); await tick();
  assert.equal(s.anims.length, 0);
  const t = setup(); mount(t.root, t.ctx);
  t.arrows[R].fire('click'); t.decodes.get(t.view.children[1]).resolve(); await tick();
  unmount();
  assert.ok(t.anims.every((a) => a.done)); assert.equal(t.view.children.length, 1);
  t.arrows[R].fire('click'); assert.equal(t.gal.dataset.i, '1'); // listeners are gone
});
test('carousel: the frame opens full screen, Escape or a click closes it and focus goes back to the frame; the page stops scrolling meanwhile', async () => {
  const { mount, unmount } = await import('../static/js/pages/sxm.js');
  const s = setup(); mount(s.root, s.ctx);
  s.arrows[R].fire('click'); s.decodes.get(s.view.children[1]).resolve(); await tick();
  s.view.fire('click'); // a button: Enter and Space arrive as clicks
  assert.ok(s.lb.classList.contains('on')); assert.equal(s.lbImg.src, 'f1.png');
  assert.ok(s.html.classList.contains('lb-open'));
  assert.deepEqual(s.focused, ['lb']);
  s.doc.fire('keydown', { key: 'Escape' });
  assert.equal(s.lb.classList.contains('on'), false); assert.equal(s.html.classList.contains('lb-open'), false);
  assert.deepEqual(s.focused, ['lb', 'view']);
  s.view.fire('click'); s.lb.fire('click');
  assert.equal(s.lb.classList.contains('on'), false); assert.deepEqual(s.focused, ['lb', 'view', 'lb', 'view']);
  s.doc.fire('keydown', { key: 'Escape' }); // closed already: no stray focus move
  assert.equal(s.focused.length, 4);
  s.view.fire('click');
  unmount(); // takes the lock off too
  assert.equal(s.html.classList.contains('lb-open'), false);
});
test('carousel: Tab inside the full screen frame stays on it', async () => {
  const { mount, unmount } = await import('../static/js/pages/sxm.js');
  const s = setup(); mount(s.root, s.ctx);
  s.view.fire('click');
  let prevented = false;
  s.doc.fire('keydown', { key: 'Tab', preventDefault() { prevented = true; } });
  assert.ok(prevented);
  unmount();
});
test('carousel: a swipe goes by its direction and does not open the frame', async () => {
  const { mount, unmount } = await import('../static/js/pages/sxm.js');
  const s = setup(); mount(s.root, s.ctx);
  s.shot.fire('touchstart', { touches: [{ clientX: 200 }] });
  let prevented = false;
  s.shot.fire('touchend', { changedTouches: [{ clientX: 100 }], preventDefault() { prevented = true; } });
  assert.ok(prevented); assert.equal(s.gal.dataset.i, '1'); assert.equal(s.clicks.arr, 1, 'the matching arrow is clicked, once');
  s.decodes.get(s.view.children[1]).resolve(); await tick();
  assert.equal(s.anims[0].kf[0].transform, 'translateX(48px)');
  unmount();
});
test('carousel: a swipe in the gallery does nothing when the page is zoomed, or when it began with two fingers', async () => {
  const { mount, unmount } = await import('../static/js/pages/sxm.js');
  const s = setup(); mount(s.root, s.ctx);
  const swipe = (start) => { let p = false; s.shot.fire('touchstart', { touches: start }); s.shot.fire('touchend', { changedTouches: [{ clientX: 100 }], preventDefault() { p = true; } }); return p; };
  s.doc.defaultView.visualViewport = { scale: 2 };
  assert.equal(swipe([{ clientX: 200 }]), false); assert.equal(s.clicks.arr, 0);
  s.doc.defaultView.visualViewport = { scale: 1 };
  assert.equal(swipe([{ clientX: 200 }, { clientX: 260 }]), false); assert.equal(s.clicks.arr, 0);
  assert.equal(swipe([{ clientX: 200 }]), true, 'scale 1 still swipes'); assert.equal(s.clicks.arr, 1);
  unmount();
});

// ---- fix round 1 ----
function twoProducts() {
  const s = setup(), preloaded = s.preloaded;
  const mk = (key, list, open) => {
    const gal = el({ dataset: { i: '0', frames: list.join(' ') }, querySelector: () => null, querySelectorAll: () => [] });
    const ph = el(), pb = el();
    const p = el({ scrollIntoView() {}, querySelector: (q) => (q === '.gal' ? gal : q === '.ph' ? ph : q === '.pb' ? pb : null) });
    p.dataset.key = key; if (open) p.classList.add('open');
    return { p, ph };
  };
  const a = mk('a', ['a0', 'a1', 'a2', 'a3'], true), b = mk('b', ['b0', 'b1', 'b2'], false);
  s.root.querySelectorAll = (q) => (q === '.prod' ? [a.p, b.p] : []);
  return { ...s, a, b, preloaded };
}
test('carousel: the open product has its neighbours loaded at mount, the closed ones wait until opened', async () => {
  const { mount, unmount } = await import('../static/js/pages/sxm.js');
  const s = twoProducts(); mount(s.root, s.ctx);
  assert.deepEqual([...s.preloaded].sort(), ['a1', 'a3']);
  s.b.ph.fire('click');
  assert.ok(s.preloaded.includes('b1') && s.preloaded.includes('b2'));
  unmount();
});
test('carousel: the frame label is spoken after a change, not at mount', async () => {
  const { mount, unmount } = await import('../static/js/pages/sxm.js');
  const s = setup();
  const live = el({ textContent: '' });
  const q = s.gal.querySelector;
  s.gal.querySelector = (x) => (x === '.live' ? live : q(x));
  mount(s.root, s.ctx);
  assert.equal(live.textContent, '');
  s.arrows[R].fire('click');
  assert.equal(live.textContent, 'Frame 2 of 4');
  unmount();
});

// ---- paging in the full screen frame ----
const target = (arrow) => ({ target: { closest: (q) => (q === '.lb-arr' ? arrow : null) } });
const open = async (s) => { s.view.fire('click'); await tick(); };
test('lightbox: the arrows page round both ends, the dots and the live region follow, the carousel behind follows at once', async () => {
  const { mount, unmount } = await import('../static/js/pages/sxm.js');
  const s = setup(); mount(s.root, s.ctx); await open(s);
  assert.equal(s.lbBox.children.length, 4);
  assert.deepEqual(s.lbBox.children.map((d) => d.getAttribute('aria-label')), [1, 2, 3, 4].map((n) => `Frame ${n} of 4`));
  assert.equal(s.lbBox.children[0].getAttribute('aria-current'), 'true');
  s.lb.fire('click', target(s.lbR));
  assert.ok(s.lb.classList.contains('on'), 'a click on an arrow does not close');
  assert.equal(s.lbImg.src, 'f1.png'); assert.equal(s.lbBox.children[1].getAttribute('aria-current'), 'true'); assert.equal(s.lbBox.children[0].getAttribute('aria-current'), undefined); assert.equal(s.lbLive.textContent, 'Frame 2 of 4');
  assert.equal(s.gal.dataset.i, '1'); assert.deepEqual(dotOn(s), [false, true, false, false]);
  assert.equal(s.dots[1].getAttribute('aria-current'), 'true');
  assert.equal(s.anims.length, 0, 'the carousel behind does not slide'); assert.equal(s.view.children.length, 1); assert.equal(s.cur().src, 'f1.png');
  assert.ok(s.preloaded.includes('f2.png') && s.preloaded.includes('f0.png'));
  s.lb.fire('click', target(s.lbL)); s.lb.fire('click', target(s.lbL));
  assert.equal(s.lbImg.src, 'f3.png'); assert.equal(s.gal.dataset.i, '3');
  s.lb.fire('click', target(s.lbR));
  assert.equal(s.lbImg.src, 'f0.png');
  unmount();
});
test('lightbox: ArrowLeft/ArrowRight page while it is open, not while closed; Escape closes and the frame button shows the last frame', async () => {
  const { mount, unmount } = await import('../static/js/pages/sxm.js');
  const s = setup(); mount(s.root, s.ctx);
  s.doc.fire('keydown', { key: 'ArrowRight' }); assert.equal(s.gal.dataset.i, '0');
  await open(s);
  s.doc.fire('keydown', { key: 'ArrowRight' }); s.doc.fire('keydown', { key: 'ArrowRight' });
  assert.equal(s.lbImg.src, 'f2.png'); assert.equal(s.clicks.lb, 2, 'each key is one click on the arrow, so one sound and one page');
  s.doc.fire('keydown', { key: 'ArrowLeft' }); assert.equal(s.lbImg.src, 'f1.png'); assert.equal(s.clicks.lb, 3);
  s.doc.fire('keydown', { key: 'Escape' });
  assert.equal(s.lb.classList.contains('on'), false); assert.equal(s.focused.at(-1), 'view'); assert.equal(s.cur().src, 'f1.png');
  unmount();
});
test('lightbox: a backdrop click closes; an image change fades 0.2 s after decode, instantly under reduced motion', async () => {
  const { mount, unmount } = await import('../static/js/pages/sxm.js');
  const s = setup(); mount(s.root, s.ctx); await open(s);
  s.lb.fire('click', target(s.lbR)); await tick();
  assert.equal(s.lbAnims.length, 1); assert.equal(s.lbAnims[0].opts.duration, 200); assert.equal(s.lbImg.style.opacity, '');
  s.lb.fire('click'); assert.equal(s.lb.classList.contains('on'), false);
  unmount();
  const r = setup({ reducedMotion: true }); mount(r.root, r.ctx); await open(r);
  r.lb.fire('click', target(r.lbR)); await tick();
  assert.equal(r.lbImg.src, 'f1.png'); assert.equal(r.lbAnims.length, 0);
  unmount();
});
test('lightbox: a swipe pages by the carousel threshold; a short move does not', async () => {
  const { mount, unmount } = await import('../static/js/pages/sxm.js');
  const s = setup(); mount(s.root, s.ctx); await open(s);
  let prevented = 0;
  const swipe = (a, b) => { s.lb.fire('touchstart', { touches: [{ clientX: a }] }); s.lb.fire('touchend', { changedTouches: [{ clientX: b }], preventDefault() { prevented++; } }); };
  swipe(200, 180); assert.equal(s.lbImg.src, 'f0.png');
  swipe(200, 100); assert.equal(s.lbImg.src, 'f1.png'); assert.equal(prevented, 1); assert.equal(s.clicks.lb, 1);
  swipe(100, 200); assert.equal(s.lbImg.src, 'f0.png');
  unmount();
});
test('lightbox: Tab and Shift+Tab cycle through the arrows and the dots and never leave', async () => {
  const { mount, unmount } = await import('../static/js/pages/sxm.js');
  const s = setup(); mount(s.root, s.ctx); await open(s);
  const tab = (shiftKey) => { let p = false; s.doc.fire('keydown', { key: 'Tab', shiftKey, preventDefault() { p = true; } }); return p; };
  assert.ok(tab(false)); assert.equal(s.doc.activeElement, s.lbL);
  assert.ok(tab(false)); assert.equal(s.doc.activeElement, s.lbR);
  for (let k = 0; k < 4; k++) { assert.ok(tab(false)); assert.equal(s.doc.activeElement, s.lbBox.children[k]); }
  assert.ok(tab(false)); assert.equal(s.doc.activeElement, s.lbL);
  assert.ok(tab(true)); assert.equal(s.doc.activeElement, s.lbBox.children[3]);
  unmount();
});
test('lightbox: a held arrow key pages once, its repeats do nothing (and the page does not scroll)', async () => {
  const { mount, unmount } = await import('../static/js/pages/sxm.js');
  const s = setup(); mount(s.root, s.ctx); await open(s);
  let prevented = 0;
  const key = (k, repeat) => s.doc.fire('keydown', { key: k, repeat, preventDefault() { prevented++; } });
  key('ArrowRight', false); key('ArrowRight', true); key('ArrowRight', true);
  assert.equal(s.lbImg.src, 'f1.png'); assert.equal(s.clicks.lb, 1);
  key('ArrowLeft', true); assert.equal(s.lbImg.src, 'f1.png');
  assert.equal(prevented, 4);
  unmount();
});
test('lightbox: a second finger makes it a pinch, not a swipe', async () => {
  const { mount, unmount } = await import('../static/js/pages/sxm.js');
  const s = setup(); mount(s.root, s.ctx); await open(s);
  s.lb.fire('touchstart', { touches: [{ clientX: 200 }] });
  s.lb.fire('touchstart', { touches: [{ clientX: 200 }, { clientX: 260 }] });
  s.lb.fire('touchend', { changedTouches: [{ clientX: 60 }] });
  assert.equal(s.lbImg.src, 'f0.png'); assert.equal(s.clicks.lb, 0);
  unmount();
});
test('lightbox: a zoomed page (visualViewport.scale above 1) does not swipe', async () => {
  const { mount, unmount } = await import('../static/js/pages/sxm.js');
  const s = setup(); mount(s.root, s.ctx); await open(s);
  s.doc.defaultView.visualViewport = { scale: 1.5 };
  s.lb.fire('touchstart', { touches: [{ clientX: 200 }] });
  s.lb.fire('touchend', { changedTouches: [{ clientX: 60 }], preventDefault() {} });
  assert.equal(s.lbImg.src, 'f0.png'); assert.equal(s.clicks.lb, 0);
  s.doc.defaultView.visualViewport = { scale: 1 };
  s.lb.fire('touchstart', { touches: [{ clientX: 200 }] });
  s.lb.fire('touchend', { changedTouches: [{ clientX: 60 }], preventDefault() {} });
  assert.equal(s.clicks.lb, 1);
  unmount();
});
test('lightbox: with one frame Tab keeps the focus on the dialog itself', async () => {
  const { mount, unmount } = await import('../static/js/pages/sxm.js');
  const s = setup(); s.gal.dataset.frames = 'only.png'; mount(s.root, s.ctx); await open(s);
  s.doc.activeElement = null;
  for (const shiftKey of [false, true]) {
    let p = false;
    s.doc.fire('keydown', { key: 'Tab', shiftKey, preventDefault() { p = true; } });
    assert.ok(p); assert.equal(s.doc.activeElement, s.lb);
  }
  unmount();
});
test('lightbox styles: two fingers may zoom (one swipes), the page behind does not scroll-chain, one padding rule; the scrollbar gutter is global', async () => {
  const { readOut } = await import('./helpers/site.mjs');
  const css = readOut('main.css');
  const lb = css.match(/(^|\})\.lb\s*\{[^}]*\}/g);
  assert.equal(lb.length, 1, 'one .lb rule outside the media queries');
  assert.match(lb[0], /touch-action:\s*pinch-zoom/);
  assert.match(lb[0], /overscroll-behavior:\s*contain/);
  assert.match(lb[0], /padding:\s*24px 72px 51px/);
  assert.equal(css.match(/scrollbar-gutter/g).length, 1);
  const { readFileSync } = await import('node:fs');
  assert.match(readFileSync('sass/_shell.scss', 'utf8'), /html\s*\{\s*scrollbar-gutter:\s*stable/);
  assert.doesNotMatch(readFileSync('sass/_sxm.scss', 'utf8'), /scrollbar-gutter/);
});
test('lightbox: a product with one frame shows no arrows; unmount while open releases everything', async () => {
  const { mount, unmount } = await import('../static/js/pages/sxm.js');
  const s = setup(); s.gal.dataset.frames = 'only.png'; mount(s.root, s.ctx); await open(s);
  assert.equal(s.lbL.hidden, true); assert.equal(s.lbR.hidden, true); assert.equal(s.lbBox.children.length, 0);
  s.doc.fire('keydown', { key: 'ArrowRight' }); assert.equal(s.lbImg.src, 'only.png');
  unmount();
  assert.equal(s.html.classList.contains('lb-open'), false); assert.equal(s.lb.listeners(), 0); assert.equal(s.doc.listeners(), 0);
  const t = setup(); mount(t.root, t.ctx); await open(t); unmount();
  assert.equal(t.html.classList.contains('lb-open'), false); assert.equal(t.lb.listeners(), 0);
});

test('lightbox: a dot jumps to its frame with the carousel behind following, and does not close', async () => {
  const { mount, unmount } = await import('../static/js/pages/sxm.js');
  const s = setup(); mount(s.root, s.ctx); await open(s);
  const dot = s.lbBox.children[3];
  dot.dataset.k = dot.dataset.k; // the index lives on the dot
  s.lb.fire('click', { target: { closest: (q) => (q === '.lb-dot' ? dot : null) } }); await tick();
  assert.ok(s.lb.classList.contains('on'));
  assert.equal(s.lbImg.src, 'f3.png'); assert.equal(s.gal.dataset.i, '3'); assert.equal(s.cur().src, 'f3.png');
  assert.equal(s.lbBox.children[3].getAttribute('aria-current'), 'true'); assert.equal(s.lbLive.textContent, 'Frame 4 of 4');
  assert.equal(s.lbAnims.length, 1);
  unmount();
});

test('keys: Enter and Space on a closed product header click it once; the action runs once', async () => {
  const { mount, unmount } = await import('../static/js/pages/sxm.js');
  const s = twoProducts(); mount(s.root, s.ctx);
  let clicks = 0;
  s.b.ph.focus = () => {};
  s.b.ph.click = () => { clicks++; s.b.ph.fire('click'); };
  let opened = 0;
  for (const key of ['Enter', ' ']) {
    s.b.p.classList.remove('open');
    let prevented = false;
    s.b.ph.fire('keydown', { key, preventDefault() { prevented = true; } });
    assert.ok(prevented); assert.ok(s.b.p.classList.contains('open'));
    opened++;
  }
  assert.equal(clicks, opened, 'one click per key');
  s.b.ph.fire('keydown', { key: 'a' }); assert.equal(clicks, opened);
  unmount();
});

test('keys: a product opened by Enter or Space keeps the focus on its header; a mouse click does not take it', async () => {
  const { mount, unmount } = await import('../static/js/pages/sxm.js');
  const s = twoProducts(); mount(s.root, s.ctx);
  const focusCalls = [];
  s.b.ph.focus = (o) => focusCalls.push(o);
  s.b.ph.click = () => s.b.ph.fire('click');
  s.b.ph.fire('click');
  assert.ok(s.b.p.classList.contains('open'));
  assert.deepEqual(focusCalls, [], 'a click leaves the focus alone');
  assert.equal(s.b.ph.getAttribute('tabindex'), undefined);
  for (const key of ['Enter', ' ']) {
    s.b.p.classList.remove('open');
    focusCalls.length = 0;
    s.b.ph.fire('keydown', { key });
    assert.ok(s.b.p.classList.contains('open'));
    assert.deepEqual(focusCalls, [{ preventScroll: true }], key);
    assert.equal(s.b.ph.getAttribute('tabindex'), '-1');
    assert.equal(s.b.ph.getAttribute('role'), undefined);
    assert.equal(s.b.ph.getAttribute('aria-expanded'), undefined);
  }
  unmount();
});

test('keys: the contact segments and the issue / FAQ entries click on Enter and Space instead of running their action beside the click', async () => {
  const { readFileSync } = await import('node:fs');
  const src = readFileSync('static/js/pages/contact.js', 'utf8');
  const keydowns = [...src.matchAll(/on\((\w+), 'keydown', \(e\) => \{[\s\S]*?\n\s*\}\);/g)].map((m) => m[0]);
  assert.equal(keydowns.length, 2);
  for (const k of keydowns) { assert.match(k, /\.click\(\)/); assert.doesNotMatch(k, /setOpen|fn\(/); }
});
