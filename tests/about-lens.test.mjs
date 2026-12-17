import { test } from 'node:test';
import assert from 'node:assert/strict';
import { LENS, LENS_FADE_MS, lensPlace, lensCopy, mountLens } from '../static/js/about/lens.js';
import { HOLD_MS, HOLD_SLOP } from '../static/js/hold-drag.js';
import { clickKind } from '../static/js/sound/sfx.js';

// A small DOM: elements with classes and attributes, a real deep clone, simple selectors (`tag`, `.a.b`, `[attr]`
// and comma lists), listeners kept per type, and a rect the test sets (the screen position)
function matches(n, sel) {
  return sel.split(',').map((s) => s.trim()).some((s) => {
    const m = s.match(/^([a-z]*)((?:\.[\w-]+)*)((?:\[[\w-]+\])*)$/);
    if (!m) throw new Error(`selector ${s}`);
    const [, tag, cls, attrs] = m;
    if (tag && n.tag !== tag) return false;
    for (const c of cls.split('.').filter(Boolean)) if (!n.classList.contains(c)) return false;
    for (const a of attrs.match(/[\w-]+/g) || []) if (!n.hasAttribute(a)) return false;
    return true;
  });
}
function listeners() {
  const L = {};
  return {
    L,
    addEventListener(t, fn, opt) { (L[t] ||= []).push({ fn, capture: opt === true || !!(opt && opt.capture) }); },
    removeEventListener(t, fn, opt) {
      const capture = opt === true || !!(opt && opt.capture);
      L[t] = (L[t] || []).filter((l) => !(l.fn === fn && l.capture === capture));
    },
    fire(t, e = {}) {
      const ev = { type: t, prevented: false, preventDefault() { ev.prevented = true; }, ...e };
      (L[t] || []).slice().forEach((l) => l.fn(ev));
      return ev;
    },
    count: () => Object.values(L).reduce((s, a) => s + a.length, 0),
  };
}
class El {
  constructor(tag, { cls = [], attrs = {}, doc = null } = {}) {
    this.tag = tag; this.ownerDocument = doc; this.parentNode = null; this.children = []; this.style = {};
    this.attrs = new Map(Object.entries(attrs)); this.cls = new Set(cls); this.rect = null; this.offsetWidth = 0;
    this.captured = [];
    const set = this.cls;
    this.classList = {
      add: (...c) => c.forEach((x) => set.add(x)), remove: (...c) => c.forEach((x) => set.delete(x)),
      contains: (c) => set.has(c), toggle: (c, f) => ((f ?? !set.has(c)) ? set.add(c) : set.delete(c)),
    };
    Object.assign(this, listeners());
  }
  get className() { return [...this.cls].join(' '); }
  set className(v) { this.cls.clear(); v.split(/\s+/).filter(Boolean).forEach((c) => this.cls.add(c)); }
  setAttribute(k, v) { this.attrs.set(k, String(v)); }
  getAttribute(k) { return this.attrs.has(k) ? this.attrs.get(k) : null; }
  hasAttribute(k) { return this.attrs.has(k); }
  removeAttribute(k) { this.attrs.delete(k); }
  appendChild(c) { if (c.parentNode) c.remove(); c.parentNode = this; this.children.push(c); return c; }
  replaceChildren(...cs) { for (const c of this.children.slice()) c.remove(); cs.forEach((c) => this.appendChild(c)); }
  remove() { if (!this.parentNode) return; const p = this.parentNode; p.children = p.children.filter((c) => c !== this); this.parentNode = null; }
  contains(n) { for (let x = n; x; x = x.parentNode) if (x === this) return true; return false; }
  all() { return this.children.flatMap((c) => [c, ...c.all()]); }
  // a real NodeList has length, indexes, item, forEach and an iterator, and no other Array methods (no find, filter, map)
  querySelectorAll(sel) {
    const list = this.all().filter((n) => matches(n, sel));
    const nl = { length: list.length, item: (i) => list[i] || null, forEach: (f) => list.forEach(f), [Symbol.iterator]: () => list[Symbol.iterator]() };
    list.forEach((n, i) => { nl[i] = n; });
    return nl;
  }
  querySelector(sel) { return this.querySelectorAll(sel)[0] || null; }
  getBoundingClientRect() { return this.rect; }
  setPointerCapture(id) { if (this.captureThrows) throw new Error('NotFoundError'); this.captured.push(id); }
  cloneNode(deep) {
    if (this.noClone) throw new Error('this node must not be cloned');
    const c = new El(this.tag, { cls: [...this.cls], attrs: Object.fromEntries(this.attrs), doc: this.ownerDocument });
    c.style = { ...this.style }; c.rect = this.rect; c.offsetWidth = this.offsetWidth;
    if (deep) for (const k of this.children) c.appendChild(k.cloneNode(true));
    return c;
  }
}
const rect = (left, top, width, height) => ({ left, top, width, height, right: left + width, bottom: top + height, x: left, y: top });

// #page at (100, 50) on the screen, 900 px wide; the portrait at (600, 250), 300 × 400; a credits group below
function aboutPage({ boot = false } = {}) {
  const doc = Object.assign(listeners(), { documentElement: null });
  doc.documentElement = new El('html', { cls: boot ? ['js', 'boot'] : ['js'], doc });
  doc.createElement = (t) => new El(t, { doc });
  const win = listeners();
  const make = (tag, opts, kids = []) => { const e = new El(tag, { ...opts, doc }); kids.forEach((k) => e.appendChild(k)); return e; };
  const img = make('img', { attrs: { src: '/img/about/portrait.jpg', alt: 'Alexey Pestov' } });
  const portrait = make('div', { cls: ['portrait', 'photo'] }, [img]);
  const details = make('details', { cls: ['cr-more'] }, [make('summary', {})]);
  const p = make('div', { cls: ['page', 'on'], attrs: { id: 'p-about' } }, [
    make('div', { cls: ['two'] }, [make('p', { attrs: { id: 'x1' } }), portrait]),
    make('div', { cls: ['cr'] }, [details]),
  ]);
  const root = make('main', { attrs: { id: 'page', tabindex: '-1' } }, [p]);
  root.rect = rect(100, 50, 900, 2000); root.offsetWidth = 900;
  portrait.rect = rect(600, 250, 300, 400);
  img.rect = portrait.rect;
  // scrolling moves everything up by dy on the screen
  const scroll = (dy) => { root.rect = rect(100, root.rect.top - dy, 900, 2000); portrait.rect = rect(600, portrait.rect.top - dy, 300, 400); win.fire('scroll'); };
  // animation frames by hand: the lens does its work in a frame, `flush` runs the ones asked for
  const q = [];
  const raf = (fn) => { q.push(fn); return q.length; };
  const flush = () => { const run = q.splice(0); run.forEach((fn) => fn()); };
  return { doc, win, root, portrait, img, details, scroll: (dy) => { scroll(dy); flush(); }, raf, flush };
}
// timers by hand: `tick(ms)` moves the clock and runs what is due
function clock() {
  let now = 0, id = 0; const T = new Map();
  return {
    setTimeout: (fn, ms) => { T.set(++id, { fn, at: now + ms }); return id; },
    clearTimeout: (i) => { T.delete(i); },
    pending: () => T.size,
    tick(ms) {
      const end = now + ms;
      for (;;) {
        const due = [...T.entries()].filter(([, t]) => t.at <= end).sort((a, b) => a[1].at - b[1].at)[0];
        if (!due) break;
        T.delete(due[0]); now = due[1].at; due[1].fn();
      }
      now = end;
    },
  };
}
const mountT = (s, c) => mountLens(s.root, { doc: s.doc, win: s.win, raf: s.raf, setTimeout: c.setTimeout, clearTimeout: c.clearTimeout });
const lensOf = (s) => s.root.children.find((c) => c.classList.contains('lens')) || null;
const handleOf = (s) => s.root.children.find((c) => c.classList.contains('lens-handle')) || null;
const copyOf = (s) => { const l = lensOf(s); return l ? (l.querySelector('.lens-in').children[0] || null) : null; };
// shown: on the screen and not fading
const isOn = (s) => !!lensOf(s) && lensOf(s).classList.contains('on') && handleOf(s).classList.contains('on')
  && !lensOf(s).classList.contains('fade') && !handleOf(s).classList.contains('fade');
// out of the layout: the .on class is gone
const isGone = (s) => !lensOf(s) || (!lensOf(s).classList.contains('on') && !handleOf(s).classList.contains('on'));
const isFading = (s) => ['on', 'fade'].every((k) => lensOf(s).classList.contains(k) && handleOf(s).classList.contains(k));
const mouse = (s, x, y) => { s.win.fire('pointermove', { pointerType: 'mouse', clientX: x, clientY: y, pointerId: 1 }); s.flush(); };
const touch = (s, on, type, x, y) => { const e = on.fire(type, { pointerType: 'touch', clientX: x, clientY: y, pointerId: 7, target: on }); s.flush(); return e; };
// where the lens and its handle are: the transform, not left and top
const at = (x, y) => `translate3d(${lensPlace(x, y).left}px,${lensPlace(x, y).top}px,0)`;

test('LENS: a 190 px circle, 1.7 times larger', () => {
  assert.deepEqual(LENS, { R: 95, S: 1.7 });
});

test('lensPlace: the circle centred on the point, the copy shifted so that point is in the middle, the handle at 45°', () => {
  assert.deepEqual(lensPlace(200, 300), {
    left: 105, top: 205, inner: 'translate(-245px,-415px) scale(1.7)', handle: { left: 264.6, top: 358.6 },
  });
});

test('lensCopy: a deep copy of the page without ids, inert, hidden from readers, as wide as the page, without the lens', () => {
  const s = aboutPage();
  const old = new El('div', { cls: ['lens'] }); old.appendChild(new El('div', { cls: ['lens-in'] })).appendChild(s.root.cloneNode(true));
  s.root.appendChild(old); s.root.appendChild(new El('div', { cls: ['lens-handle'] }));
  const c = lensCopy(s.root);
  assert.notEqual(c, s.root);
  assert.equal(c.hasAttribute('id'), false);
  assert.equal(c.querySelectorAll('[id]').length, 0);
  assert.ok(c.hasAttribute('inert'));
  assert.equal(c.getAttribute('aria-hidden'), 'true');
  assert.equal(c.style.width, '900px');
  assert.equal(c.querySelectorAll('.lens, .lens-handle').length, 0);
  assert.equal(c.querySelectorAll('.portrait').length, 1, 'the portrait is in the copy');
  assert.equal(s.root.querySelectorAll('[id]').length > 0, true, 'the page keeps its ids');
});

test('mouse: over the portrait the lens shows under the cursor; the copy is built on the first hover, once', () => {
  const s = aboutPage();
  const lens = mountLens(s.root, { doc: s.doc, win: s.win, raf: s.raf });
  assert.equal(lensOf(s), null, 'nothing is built at mount');
  mouse(s, 700, 350);   // page point (600, 300)
  assert.ok(isOn(s));
  const p = lensPlace(600, 300);
  assert.equal(lensOf(s).style.transform, at(600, 300));
  assert.equal(lensOf(s).style.left, '0px', 'moved by the transform, never by left and top');
  assert.equal(lensOf(s).style.top, '0px');
  assert.equal(lensOf(s).querySelector('.lens-in').style.transform, p.inner);
  assert.equal(handleOf(s).style.transform, `translate3d(${p.handle.left}px,${p.handle.top}px,0) rotate(45deg)`);
  const copy = copyOf(s);
  assert.ok(copy && copy.querySelector('.portrait'));
  mouse(s, 710, 360);
  assert.equal(copyOf(s), copy, 'the second hover keeps the copy');
  assert.equal(lensOf(s).style.transform, at(610, 310));
  lens.stop();
});

test('pointer moves are coalesced: three moves before a frame are one update, at the last position', () => {
  const s = aboutPage();
  const lens = mountLens(s.root, { doc: s.doc, win: s.win, raf: s.raf });
  mouse(s, 700, 350);   // the lens is built and shown
  let writes = 0, rects = 0;
  const l = lensOf(s);
  let t = l.style.transform;
  Object.defineProperty(l.style, 'transform', { get: () => t, set: (v) => { writes++; t = v; } });
  const rr = s.root.getBoundingClientRect.bind(s.root);
  s.root.getBoundingClientRect = () => { rects++; return rr(); };
  for (const [x, y] of [[710, 360], [720, 370], [730, 380]]) s.win.fire('pointermove', { pointerType: 'mouse', clientX: x, clientY: y, pointerId: 1 });
  assert.equal(writes, 0, 'nothing is written before the frame');
  s.flush();
  assert.equal(writes, 1);
  assert.equal(rects, 1, 'the page is measured once');
  assert.equal(l.style.transform, at(630, 330), 'the last position, (730, 380) on the screen');
  s.flush();
  assert.equal(writes, 1, 'no frame is left over');
  lens.stop();
});

test('a hide before the frame wins over the pending move; stop() cancels it', () => {
  const s = aboutPage();
  const lens = mountLens(s.root, { doc: s.doc, win: s.win, raf: s.raf });
  mouse(s, 700, 350);
  s.win.fire('pointermove', { pointerType: 'mouse', clientX: 710, clientY: 360, pointerId: 1 });
  s.doc.documentElement.fire('pointerleave', { pointerType: 'mouse' });
  s.flush();
  assert.ok(!isOn(s), 'the lens stays hidden');
  s.win.fire('pointermove', { pointerType: 'mouse', clientX: 710, clientY: 360, pointerId: 1 });
  lens.stop();
  assert.doesNotThrow(() => s.flush());
  assert.equal(lensOf(s), null);
});

test('mouse: off the photo the lens hides; scrolling under a still mouse places it again by the last cursor point', () => {
  const s = aboutPage();
  const lens = mountLens(s.root, { doc: s.doc, win: s.win, raf: s.raf });
  mouse(s, 300, 350);
  assert.ok(!lensOf(s) || !isOn(s), 'not over the photo: nothing shows');
  assert.equal(copyOf(s), null, 'and nothing is built');
  mouse(s, 700, 500);   // page point (600, 450)
  assert.ok(isOn(s));
  s.scroll(100);        // the cursor stands, the page moves up: under it is page point (600, 550)
  assert.ok(isOn(s));
  assert.equal(lensOf(s).style.transform, at(600, 550));
  s.scroll(100);        // the photo has gone up from under the cursor
  assert.ok(!isOn(s));
  mouse(s, 700, 400);
  assert.ok(isOn(s));
  mouse(s, 950, 400);   // right of the photo
  assert.ok(!isOn(s));
  lens.stop();
});

test('mouse: a new page width or an opened <details> builds the copy again', () => {
  const s = aboutPage();
  const lens = mountLens(s.root, { doc: s.doc, win: s.win, raf: s.raf });
  mouse(s, 700, 350);
  const first = copyOf(s);
  s.root.offsetWidth = 700;
  mouse(s, 701, 350);
  const second = copyOf(s);
  assert.notEqual(second, first, 'the width changed');
  assert.equal(second.style.width, '700px');
  mouse(s, 702, 350);
  assert.equal(copyOf(s), second);
  s.details.setAttribute('open', '');
  s.root.fire('toggle', { target: s.details });
  mouse(s, 703, 350);
  const third = copyOf(s);
  assert.notEqual(third, second, 'a details opened');
  assert.ok(third.querySelector('details').hasAttribute('open'));
  assert.equal(third.querySelectorAll('.lens, .lens-handle').length, 0, 'no lens inside the copy after two rebuilds');
  assert.equal(s.root.querySelectorAll('.lens').length, 1, 'one lens on the page');
  // a <details> inside the copy that announces itself is not a change of the page
  s.root.fire('toggle', { target: third.querySelector('details') });
  mouse(s, 704, 350);
  assert.equal(copyOf(s), third);
  lens.stop();
});

test('touch: a quick move past the slop is a scroll: no lens, nothing prevented', () => {
  const s = aboutPage(), c = clock();
  const lens = mountT(s, c);
  touch(s, s.portrait, 'pointerdown', 650, 300);
  c.tick(200);
  touch(s, s.portrait, 'pointermove', 650, 300 + HOLD_SLOP + 20);
  const tm = s.portrait.fire('touchmove', {});
  c.tick(1000);
  assert.equal(lensOf(s), null, 'nothing is built');
  assert.equal(tm.prevented, false);
  lens.stop();
});

test('touch: held for HOLD_MS the lens shows under the finger and the page does not scroll', () => {
  const s = aboutPage(), c = clock();
  const lens = mountT(s, c);
  touch(s, s.portrait, 'pointerdown', 650, 300);   // page point (550, 250)
  c.tick(HOLD_MS - 1);
  s.flush();
  assert.ok(!isOn(s), 'not yet');
  c.tick(1); s.flush();
  assert.ok(isOn(s));
  assert.equal(lensOf(s).style.transform, at(550, 250));
  assert.deepEqual(s.portrait.captured, [7], 'the finger is captured by the photo');
  assert.equal(s.portrait.fire('touchmove', {}).prevented, true);
  lens.stop();
});

test('touch: a drag after the hold moves the lens; another finger does not', () => {
  const s = aboutPage(), c = clock();
  const lens = mountT(s, c);
  touch(s, s.portrait, 'pointerdown', 650, 300);
  c.tick(HOLD_MS); s.flush();
  touch(s, s.portrait, 'pointermove', 700, 500);
  assert.equal(lensOf(s).style.transform, at(600, 450));
  s.portrait.fire('pointermove', { pointerType: 'touch', clientX: 800, clientY: 600, pointerId: 8 });
  s.flush();
  assert.equal(lensOf(s).style.transform, at(600, 450));
  lens.stop();
});

test('touch: the lens starts to fade at the lift and is gone LENS_FADE_MS later', () => {
  assert.equal(LENS_FADE_MS, 250);
  const s = aboutPage(), c = clock();
  const lens = mountT(s, c);
  touch(s, s.portrait, 'pointerdown', 650, 300);
  c.tick(HOLD_MS); s.flush();
  touch(s, s.portrait, 'pointerup', 650, 300);
  assert.ok(isFading(s), 'the fade starts at once, .on stays');
  c.tick(LENS_FADE_MS - 1);
  assert.ok(isFading(s), 'still there at 249 ms');
  assert.ok(!isGone(s));
  c.tick(1);
  assert.ok(isGone(s), '.on is removed at 250 ms');
  lens.stop();
});

test('touch: a pointercancel (the page took the finger) also starts the hide', () => {
  const s = aboutPage(), c = clock();
  const lens = mountT(s, c);
  touch(s, s.portrait, 'pointerdown', 650, 300);
  c.tick(HOLD_MS); s.flush();
  touch(s, s.portrait, 'pointercancel', 650, 300);
  assert.ok(isFading(s));
  c.tick(LENS_FADE_MS);
  assert.ok(isGone(s));
  lens.stop();
});

test('touch: a new hold during the fade cancels it and moves the lens under the finger', () => {
  const s = aboutPage(), c = clock();
  const lens = mountT(s, c);
  touch(s, s.portrait, 'pointerdown', 650, 300);
  c.tick(HOLD_MS); s.flush();
  touch(s, s.portrait, 'pointerup', 650, 300);
  c.tick(100);
  assert.ok(isFading(s));
  touch(s, s.portrait, 'pointerdown', 700, 500);
  c.tick(HOLD_MS); s.flush();   // the old fade was due HOLD_MS - 150 ms ago at most
  assert.ok(isOn(s), 'opaque again');
  assert.equal(lensOf(s).style.transform, at(600, 450));
  c.tick(LENS_FADE_MS * 4);
  assert.ok(isOn(s), 'held still: nothing hides it, no stale timer');
  touch(s, s.portrait, 'pointerup', 700, 500);
  c.tick(LENS_FADE_MS);
  assert.ok(isGone(s), 'the lift starts the fade afresh');
  lens.stop();
});

test('fade: a show 100 ms into the fade removes .fade and .on stays past 250 ms', () => {
  const s = aboutPage(), c = clock();
  const lens = mountT(s, c);
  mouse(s, 700, 350);
  s.doc.documentElement.fire('pointerleave', { pointerType: 'mouse' });
  assert.ok(isFading(s));
  c.tick(100);
  mouse(s, 710, 360);
  assert.ok(isOn(s));
  assert.ok(!lensOf(s).classList.contains('fade') && !handleOf(s).classList.contains('fade'));
  c.tick(LENS_FADE_MS * 2);
  assert.ok(isOn(s), 'no stale timer removes it');
  lens.stop();
});

test('fade: under reduced motion a hide removes .on at once', () => {
  const s = aboutPage(), c = clock();
  const lens = mountLens(s.root, { doc: s.doc, win: s.win, raf: s.raf, setTimeout: c.setTimeout, clearTimeout: c.clearTimeout, reduced: true });
  mouse(s, 700, 350);
  assert.ok(isOn(s));
  s.doc.documentElement.fire('pointerleave', { pointerType: 'mouse' });
  assert.ok(isGone(s));
  assert.ok(!lensOf(s).classList.contains('fade'));
  assert.equal(c.pending(), 0);
  lens.stop();
});

test('fade: reduced motion is read from win.matchMedia by default', () => {
  const s = aboutPage(), c = clock();
  s.win.matchMedia = (q) => ({ matches: q.includes('prefers-reduced-motion') });
  const lens = mountLens(s.root, { doc: s.doc, win: s.win, raf: s.raf, setTimeout: c.setTimeout, clearTimeout: c.clearTimeout });
  mouse(s, 700, 350);
  s.doc.documentElement.fire('pointerleave', { pointerType: 'mouse' });
  assert.ok(isGone(s));
  lens.stop();
});

test('fade: stop() clears the fade timer', () => {
  const s = aboutPage(), c = clock();
  const lens = mountT(s, c);
  mouse(s, 700, 350);
  s.doc.documentElement.fire('pointerleave', { pointerType: 'mouse' });
  assert.equal(c.pending(), 1);
  lens.stop();
  assert.equal(c.pending(), 0);
});

test('touch: a touch outside the photo hides the lens at once and does not stop the scroll', () => {
  const s = aboutPage(), c = clock();
  const lens = mountT(s, c);
  touch(s, s.portrait, 'pointerdown', 650, 300);
  c.tick(HOLD_MS); s.flush();
  // the document also hears the finger that went down on the photo: it does not hide the lens
  touch(s, s.doc, 'pointerdown', 650, 300);
  assert.ok(isOn(s));
  touch(s, s.portrait, 'pointerup', 650, 300);
  const out = touch(s, s.doc, 'pointerdown', 200, 300);
  assert.ok(!isOn(s), 'it fades');
  assert.equal(out.prevented, false);
  c.tick(LENS_FADE_MS);
  assert.ok(isGone(s));
  assert.equal(c.pending(), 0, 'no hide is left waiting');
  lens.stop();
});

test('touch: a capture that throws (a pointer that is not active) still shows the lens', () => {
  const s = aboutPage(), c = clock();
  s.portrait.captureThrows = true;
  const lens = mountT(s, c);
  touch(s, s.portrait, 'pointerdown', 650, 300);
  assert.doesNotThrow(() => { c.tick(HOLD_MS); s.flush(); });
  assert.ok(isOn(s));
  lens.stop();
});

test('touch: a resize or a turn of the phone fades the lens', () => {
  const s = aboutPage(), c = clock();
  const lens = mountT(s, c);
  touch(s, s.portrait, 'pointerdown', 650, 300);
  c.tick(HOLD_MS); s.flush();
  assert.ok(isOn(s));
  s.win.fire('resize');
  assert.ok(!isOn(s));
  c.tick(LENS_FADE_MS);
  assert.ok(isGone(s));
  assert.equal(c.pending(), 0);
  lens.stop();
  assert.equal((s.win.L.resize || []).length, 0, 'stop takes the resize listener away');
});

test('mouse: a mouse is not held: no timer, and the pending touch hide does not touch it', () => {
  const s = aboutPage(), c = clock();
  const lens = mountT(s, c);
  s.portrait.fire('pointerdown', { pointerType: 'mouse', clientX: 700, clientY: 350, pointerId: 1 });
  assert.equal(c.pending(), 0);
  mouse(s, 700, 350);
  assert.ok(isOn(s));
  c.tick(5000);
  assert.ok(isOn(s), 'the mouse lens stays while the cursor is on the photo');
  lens.stop();
});

test('stop() clears the pending hide and the hold', () => {
  const s = aboutPage(), c = clock();
  const lens = mountT(s, c);
  touch(s, s.portrait, 'pointerdown', 650, 300);
  c.tick(HOLD_MS); s.flush();
  touch(s, s.portrait, 'pointerup', 650, 300);
  touch(s, s.portrait, 'pointerdown', 650, 300);
  assert.ok(c.pending() > 0);
  lens.stop();
  assert.equal(c.pending(), 0);
});

test('a rebuild does not clone the old copy', () => {
  const s = aboutPage();
  const lens = mountLens(s.root, { doc: s.doc, win: s.win, raf: s.raf });
  mouse(s, 700, 350);
  copyOf(s).noClone = true;
  s.root.offsetWidth = 800;
  assert.doesNotThrow(() => mouse(s, 701, 350));
  assert.equal(copyOf(s).style.width, '800px');
  lens.stop();
});

test('touch moves on the window are not the mouse', () => {
  const s = aboutPage();
  const lens = mountLens(s.root, { doc: s.doc, win: s.win, raf: s.raf });
  s.win.fire('pointermove', { pointerType: 'touch', clientX: 700, clientY: 350, pointerId: 7 });
  assert.equal(lensOf(s), null);
  lens.stop();
});

test('under the boot screen the lens answers nothing and builds nothing', () => {
  const s = aboutPage({ boot: true }), c = clock();
  const lens = mountT(s, c);
  mouse(s, 700, 350);
  touch(s, s.portrait, 'pointerdown', 700, 350);
  c.tick(HOLD_MS); s.flush();
  s.root.fire('toggle', { target: s.details });
  assert.equal(lensOf(s), null);
  assert.deepEqual(s.portrait.captured, []);
  s.doc.documentElement.classList.remove('boot');
  mouse(s, 700, 350);
  assert.ok(isOn(s), 'once the boot ends it works');
  lens.stop();
});

test('stop() removes the lens, the handle and the copy and every listener', () => {
  const s = aboutPage();
  const before = s.win.count() + s.doc.count() + s.root.count() + s.portrait.count() + s.doc.documentElement.count();
  const c = clock();
  const lens = mountT(s, c);
  touch(s, s.portrait, 'pointerdown', 700, 350);
  c.tick(HOLD_MS); s.flush();
  assert.ok(isOn(s));
  lens.stop();
  assert.equal(lensOf(s), null);
  assert.equal(handleOf(s), null);
  assert.equal(s.root.querySelectorAll('.lens, .lens-in, .lens-handle').length, 0);
  assert.equal(s.win.count() + s.doc.count() + s.root.count() + s.portrait.count() + s.doc.documentElement.count(), before);
  mouse(s, 700, 350);
  assert.equal(lensOf(s), null, 'nothing comes back after stop');
  assert.doesNotThrow(() => lens.stop(), 'a second stop is harmless');
});

test('stop() after the page was wiped does not throw', () => {
  const s = aboutPage();
  const lens = mountLens(s.root, { doc: s.doc, win: s.win, raf: s.raf });
  mouse(s, 700, 350);
  s.root.replaceChildren();
  assert.doesNotThrow(() => lens.stop());
});

test('a page without a portrait mounts nothing', () => {
  const s = aboutPage();
  s.portrait.remove();
  const lens = mountLens(s.root, { doc: s.doc, win: s.win, raf: s.raf });
  mouse(s, 700, 350);
  assert.equal(lensOf(s), null);
  lens.stop();
});

test('the about page mounts the lens and unmount takes it away', async () => {
  const s = aboutPage();
  s.doc.defaultView = s.win;
  const { mount, unmount } = await import('../static/js/pages/about.js');
  mount(s.root, {});
  mouse(s, 700, 350);
  assert.ok(isOn(s));
  unmount();
  assert.equal(lensOf(s), null);
  assert.equal(s.win.count() + s.doc.count() + s.root.count() + s.portrait.count() + s.doc.documentElement.count(), 0);
});

test('clickKind: a touch or a click on the portrait picture is not a click', () => {
  const img = { matches: () => false, closest: () => null, dataset: {} };
  assert.equal(clickKind(img, 'about'), null);
});

const ctxMenu = (s, target) => s.doc.fire('contextmenu', { target });

test('contextmenu: after a touch on the photo the phone menu is prevented', () => {
  const s = aboutPage(), c = clock();
  const lens = mountT(s, c);
  touch(s, s.portrait, 'pointerdown', 650, 300);
  assert.equal(ctxMenu(s, s.img).prevented, true);
  lens.stop();
});

test('contextmenu: with the lens shown, a menu on another element is prevented too', () => {
  const s = aboutPage(), c = clock();
  const lens = mountT(s, c);
  touch(s, s.portrait, 'pointerdown', 650, 300);
  c.tick(HOLD_MS); s.flush();
  assert.ok(isOn(s));
  assert.equal(ctxMenu(s, s.details).prevented, true, 'a finger is held and the lens is up');
  touch(s, s.portrait, 'pointerup', 650, 300);
  c.tick(LENS_FADE_MS);
  assert.ok(!isOn(s));
  assert.equal(ctxMenu(s, s.details).prevented, false, 'a touch is over and the lens is gone: the page menu is left alone');
  lens.stop();
});

test('contextmenu: after a mouse move the photo keeps the normal menu', () => {
  const s = aboutPage(), c = clock();
  const lens = mountT(s, c);
  touch(s, s.portrait, 'pointerdown', 650, 300);
  touch(s, s.portrait, 'pointerup', 650, 300);
  mouse(s, 700, 350);
  assert.equal(ctxMenu(s, s.img).prevented, false);
  lens.stop();
});

test('contextmenu: after stop() nothing is prevented', () => {
  const s = aboutPage(), c = clock();
  const lens = mountT(s, c);
  touch(s, s.portrait, 'pointerdown', 650, 300);
  lens.stop();
  assert.equal(ctxMenu(s, s.img).prevented, false);
  assert.equal((s.doc.L.contextmenu || []).length, 0);
});

test('lensCopy: the copy shows the other photo than the page, whichever the page shows', () => {
  const s = aboutPage();
  const pageHas = () => s.portrait.classList.contains('ph-b');
  const copyHas = (c) => c.querySelector('.portrait').classList.contains('ph-b');
  assert.equal(pageHas(), false);
  assert.equal(copyHas(lensCopy(s.root)), true);
  s.portrait.classList.add('ph-b');
  assert.equal(copyHas(lensCopy(s.root)), false);
  assert.equal(pageHas(), true, 'the page itself is not touched');
});
