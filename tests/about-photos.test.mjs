import { test } from 'node:test';
import assert from 'node:assert/strict';
import { PHOTO_EVERY_MS, CRACKLE_MS, mountPhotos } from '../static/js/about/photos.js';

// A tiny DOM: elements with a class set, a parent chain and `contains`; a document with `hidden`, <html> and listeners
class El {
  constructor(cls = []) {
    this.cls = new Set(cls); this.kids = []; this.parent = null;
    this.classList = {
      add: (c) => this.cls.add(c), remove: (c) => this.cls.delete(c), contains: (c) => this.cls.has(c),
      toggle: (c, f) => ((f ?? !this.cls.has(c)) ? this.cls.add(c) : this.cls.delete(c)),
    };
  }
  add(k) { k.parent = this; this.kids.push(k); return k; }
  all() { return this.kids.flatMap((k) => [k, ...k.all()]); }
  contains(n) { for (let x = n; x; x = x.parent) if (x === this) return true; return false; }
  // a real NodeList has length, indexes, item, forEach and an iterator, and no other Array methods (no find, filter, map)
  querySelectorAll(sel) {
    const list = this.all().filter((n) => sel.split('.').filter(Boolean).every((c) => n.cls.has(c)));
    const nl = { length: list.length, item: (i) => list[i] || null, forEach: (f) => list.forEach(f), [Symbol.iterator]: () => list[Symbol.iterator]() };
    list.forEach((n, i) => { nl[i] = n; });
    return nl;
  }
  querySelector(sel) { return this.querySelectorAll(sel)[0] || null; }
}
function scene({ boot = false, lens = true } = {}) {
  const root = new El(['page']);
  const page = root.add(new El(['portrait', 'photo']));
  let copy = null;
  if (lens) { const l = root.add(new El(['lens'])); copy = l.add(new El(['portrait', 'photo'])); copy.classList.add('ph-b'); }
  const L = {};
  const html = new El(boot ? ['boot'] : []);
  const doc = {
    hidden: false, documentElement: html,
    addEventListener(t, fn) { (L[t] ||= []).push(fn); },
    removeEventListener(t, fn) { L[t] = (L[t] || []).filter((f) => f !== fn); },
    fire(t) { (L[t] || []).slice().forEach((f) => f({ type: t })); },
    count: () => Object.values(L).reduce((s, a) => s + a.length, 0),
  };
  return { root, page, copy, html, doc };
}
function clock() {
  let now = 0, id = 0; const T = new Map();
  return {
    setTimeout: (fn, ms) => { T.set(++id, { fn, at: now + ms }); return id; },
    clearTimeout: (i) => { T.delete(i); },
    pending: () => T.size,
    tick(ms) {
      const end = now + ms;
      for (;;) {
        const due = [...T.entries()].filter(([, t]) => t.at <= end).sort((a, b) => a[1].at - b[1].at || a[0] - b[0])[0];
        if (!due) break;
        T.delete(due[0]); now = due[1].at; due[1].fn();
      }
      now = end;
    },
  };
}
function fakeAudio({ live = true } = {}) {
  const plays = [];
  return { plays, live: () => live, play(name, o) { if (live) plays.push({ name, ...o }); return null; } };
}
const mount = (s, c, o = {}) => mountPhotos(s.root, { doc: s.doc, setTimeout: c.setTimeout, clearTimeout: c.clearTimeout, reduced: false, audio: null, rnd: () => 0.5, ...o });
const b = (n) => n.classList.contains('ph-b');

test('constants: every 8 s, a crackle of 60, 50, 90 and 40 ms', () => {
  assert.equal(PHOTO_EVERY_MS, 8000);
  assert.deepEqual(CRACKLE_MS, [60, 50, 90, 40]);
});

test('the crackle: nothing before 8 s, then other, own, other, own, other for good; the copy in the lens is always the opposite', () => {
  const s = scene(), c = clock(); mount(s, c);
  const steps = [[7999, false], [8000, true], [8059, true], [8060, false], [8109, false], [8110, true], [8199, true], [8200, false], [8239, false], [8240, true], [9000, true], [15999, true]];
  let t = 0;
  for (const [at, want] of steps) {
    c.tick(at - t); t = at;
    assert.equal(b(s.page), want, `page at ${at}`);
    assert.equal(b(s.copy), !want, `lens copy at ${at}`);
  }
});

test('the next crackle starts 8 s after the start of the last one and brings the forest back', () => {
  const s = scene(), c = clock(); mount(s, c);
  c.tick(16000 - 1); assert.equal(b(s.page), true);
  c.tick(1); assert.equal(b(s.page), false, 'the first state of the second crackle is the forest');
  c.tick(60); assert.equal(b(s.page), true);
  c.tick(50); assert.equal(b(s.page), false);
  c.tick(90); assert.equal(b(s.page), true);
  c.tick(40); assert.equal(b(s.page), false, 'ends on the forest');
  assert.equal(b(s.copy), true);
});

test('without a lens only the page flips', () => {
  const s = scene({ lens: false }), c = clock(); mount(s, c);
  c.tick(8000); assert.equal(b(s.page), true);
});

test('reduced motion: no timers, no listener, the class never changes', () => {
  const s = scene(), c = clock(); const m = mount(s, c, { reduced: true });
  assert.equal(c.pending(), 0);
  c.tick(60000); assert.equal(b(s.page), false);
  assert.equal(s.doc.count(), 0);
  m.stop();
});

test('the boot screen: nothing is armed while it is up; bootend starts a whole 8 s', () => {
  const s = scene({ boot: true }), c = clock(); mount(s, c);
  assert.equal(c.pending(), 0, 'no timer under the boot screen');
  c.tick(20000); assert.equal(b(s.page), false);
  s.html.classList.remove('boot'); s.doc.fire('bootend');
  c.tick(7999); assert.equal(b(s.page), false);
  c.tick(1); assert.equal(b(s.page), true, 'the first crackle comes 8 s after the boot is gone');
});

test('the boot screen: a tab shown again under the boot does not arm; bootend on a hidden tab waits for the return', () => {
  const s = scene({ boot: true }), c = clock(); mount(s, c);
  s.doc.hidden = true; s.doc.fire('visibilitychange');
  s.doc.hidden = false; s.doc.fire('visibilitychange');
  assert.equal(c.pending(), 0);
  s.doc.hidden = true; s.html.classList.remove('boot'); s.doc.fire('bootend');
  assert.equal(c.pending(), 0);
  s.doc.hidden = false; s.doc.fire('visibilitychange');
  c.tick(8000); assert.equal(b(s.page), true);
});

test('stop() under the boot screen removes the bootend listener', () => {
  const s = scene({ boot: true }), c = clock(); const m = mount(s, c);
  assert.equal(s.doc.count(), 2);
  m.stop();
  assert.equal(s.doc.count(), 0);
  s.doc.fire('bootend'); assert.equal(c.pending(), 0);
});

test('without a boot screen there is no bootend listener, and a stray bootend does not re-arm', () => {
  const s = scene(), c = clock(); mount(s, c);
  assert.equal(s.doc.count(), 1);
  c.tick(4000); s.doc.fire('bootend');
  c.tick(4000); assert.equal(b(s.page), true, 'the count was not restarted');
});

test('a hidden tab: no change; back to visible starts the 8 s again', () => {
  const s = scene(), c = clock(); mount(s, c);
  c.tick(5000);
  s.doc.hidden = true; s.doc.fire('visibilitychange');
  c.tick(20000); assert.equal(b(s.page), false);
  s.doc.hidden = false; s.doc.fire('visibilitychange');
  c.tick(7999); assert.equal(b(s.page), false, 'counted afresh from the return');
  c.tick(1); assert.equal(b(s.page), true);
});

test('a timer that fires on a hidden tab (no event yet) changes nothing and leaves no timer', () => {
  const s = scene(), c = clock(); mount(s, c);
  s.doc.hidden = true;
  c.tick(8000); assert.equal(b(s.page), false);
  assert.equal(c.pending(), 0, 'the return of the tab restarts it');
});

test('a tab hidden in the middle of a crackle does not leave it half done', () => {
  const s = scene(), c = clock(); mount(s, c);
  c.tick(8000 + 60 + 10); assert.equal(b(s.page), false);
  s.doc.hidden = true; s.doc.fire('visibilitychange');
  c.tick(200); assert.equal(b(s.page), true, 'the crackle ended on the other photo');
  assert.equal(b(s.copy), false);
});

test('stop() clears the timers and the listener; a crackle in the middle stops where it is', () => {
  const s = scene(), c = clock(); const m = mount(s, c);
  assert.equal(s.doc.count(), 1);
  c.tick(8000 + 60 + 10);
  const was = b(s.page);
  m.stop();
  assert.equal(c.pending(), 0); assert.equal(s.doc.count(), 0);
  c.tick(60000); assert.equal(b(s.page), was);
});

test('stop() before anything: nothing is left', () => {
  const s = scene(), c = clock(); mount(s, c).stop();
  assert.equal(c.pending(), 0); assert.equal(s.doc.count(), 0);
});

test('sound: two sparks of the neon crackle at half the neon gain at the start of each crackle', () => {
  const s = scene(), c = clock(), audio = fakeAudio(); mount(s, c, { audio });
  c.tick(8000);
  assert.equal(audio.plays.length, 2);
  for (const p of audio.plays) { assert.equal(p.name, 'neon-crackle'); assert.ok(p.gain >= 0.11 && p.gain <= 0.17, String(p.gain)); }
  c.tick(240); assert.equal(audio.plays.length, 2, 'only at the start');
  c.tick(8000 - 240); assert.equal(audio.plays.length, 4);
});

test('sound: silent when the sound is off, and with no audio at all; the picture still changes', () => {
  const s = scene(), c = clock(), off = fakeAudio({ live: false }); mount(s, c, { audio: off });
  c.tick(8240); assert.equal(off.plays.length, 0); assert.equal(b(s.page), true);
  const s2 = scene(), c2 = clock(); mount(s2, c2, { audio: null });
  c2.tick(8240); assert.equal(b(s2.page), true);
});
