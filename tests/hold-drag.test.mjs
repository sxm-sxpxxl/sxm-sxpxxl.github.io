import { test } from 'node:test';
import assert from 'node:assert/strict';
import { holdDrag, HOLD_MS, HOLD_SLOP } from '../static/js/hold-drag.js';

function setup(extra = {}) {
  const L = {}, timers = new Map(); let n = 0; const drags = [];
  const el = {
    addEventListener(t, fn) { (L[t] ||= []).push(fn); },
    removeEventListener(t, fn) { L[t] = (L[t] || []).filter((f) => f !== fn); },
    fire(t, ev = {}) { (L[t] || []).slice().forEach((fn) => fn({ type: t, ...ev })); },
    count: (t) => (L[t] || []).length,
  };
  const hd = holdDrag(el, {
    setTimeout: (fn, ms) => { timers.set(++n, { fn, ms }); return n; },
    clearTimeout: (id) => timers.delete(id),
    onDrag: (on) => drags.push(on), ...extra,
  });
  const fire = () => { for (const [id, t] of [...timers]) { timers.delete(id); t.fn(); } };
  return { el, hd, timers, drags, fire };
}
const finger = { pointerType: 'touch', pointerId: 3 };
const tm = () => { const ev = { prevented: 0, preventDefault() { ev.prevented++; } }; return ev; };

test('holdDrag: the constants', () => { assert.equal(HOLD_MS, 300); assert.equal(HOLD_SLOP, 10); });

test('holdDrag: a held finger starts a drag and touchmove is prevented', () => {
  const s = setup();
  s.el.fire('pointerdown', { ...finger, clientX: 5, clientY: 5 });
  assert.equal(s.timers.size, 1); assert.equal([...s.timers.values()][0].ms, HOLD_MS);
  const early = tm(); s.el.fire('touchmove', early);
  assert.equal(early.prevented, 0);
  s.el.fire('pointermove', { ...finger, clientX: 8, clientY: 8 });   // within the slop
  s.fire();
  assert.deepEqual(s.drags, [true]); assert.equal(s.hd.active, true);
  const mv = tm(); s.el.fire('touchmove', mv);
  assert.equal(mv.prevented, 1);
});

test('holdDrag: a quick move past the slop cancels the hold', () => {
  const s = setup();
  s.el.fire('pointerdown', { ...finger, clientX: 5, clientY: 5 });
  s.el.fire('pointermove', { ...finger, clientX: 5, clientY: 5 + HOLD_SLOP + 1 });
  assert.equal(s.timers.size, 0);
  s.fire();
  assert.deepEqual(s.drags, []); assert.equal(s.hd.active, false);
  const mv = tm(); s.el.fire('touchmove', mv);
  assert.equal(mv.prevented, 0);
});

test('holdDrag: up, cancel and lostpointercapture end the drag and the preventer goes', () => {
  for (const type of ['pointerup', 'pointercancel', 'lostpointercapture']) {
    const s = setup();
    s.el.fire('pointerdown', { ...finger, clientX: 0, clientY: 0 }); s.fire();
    s.el.fire(type, { pointerType: 'touch', pointerId: 9, target: s.el });   // another finger
    assert.equal(s.hd.active, true, type + ' of another pointer');
    s.el.fire(type, { ...finger, target: s.el });
    assert.deepEqual(s.drags, [true, false], type); assert.equal(s.hd.active, false);
    const mv = tm(); s.el.fire('touchmove', mv);
    assert.equal(mv.prevented, 0, type);
    assert.equal(s.el.count('touchmove'), 0, 'the listener is removed');
  }
});

test('holdDrag: an up before the hold ends clears the timer', () => {
  const s = setup();
  s.el.fire('pointerdown', { ...finger, clientX: 0, clientY: 0 });
  s.el.fire('pointerup', finger);
  assert.equal(s.timers.size, 0); assert.deepEqual(s.drags, []);
});

test('holdDrag: the mouse is ignored', () => {
  const s = setup();
  s.el.fire('pointerdown', { pointerType: 'mouse', pointerId: 1, clientX: 0, clientY: 0 });
  assert.equal(s.timers.size, 0); assert.equal(s.el.count('touchmove'), 0);
  s.fire(); assert.deepEqual(s.drags, []);
});

test('holdDrag: accept(e) false starts no hold', () => {
  const s = setup({ accept: () => false });
  s.el.fire('pointerdown', { ...finger, clientX: 0, clientY: 0 });
  assert.equal(s.timers.size, 0);
});

test('holdDrag: cancel() and stop() end a drag silently and remove the listeners', () => {
  const a = setup();
  a.el.fire('pointerdown', { ...finger, clientX: 0, clientY: 0 }); a.fire();
  a.hd.cancel();
  assert.equal(a.hd.active, false); assert.deepEqual(a.drags, [true]);
  const b = setup();
  b.el.fire('pointerdown', { ...finger, clientX: 0, clientY: 0 });
  b.hd.stop();
  assert.equal(b.timers.size, 0);
  for (const t of ['pointerdown', 'pointermove', 'pointerup', 'pointercancel', 'lostpointercapture', 'touchmove']) assert.equal(b.el.count(t), 0, t);
});

test('holdDrag: a new pointerdown of the same finger restarts the hold', () => {
  const s = setup();
  s.el.fire('pointerdown', { ...finger, clientX: 0, clientY: 0 }); s.fire();
  s.el.fire('pointerdown', { ...finger, clientX: 0, clientY: 0 });
  assert.equal(s.hd.active, false); assert.equal(s.timers.size, 1);
});

test('holdDrag: a finger held on the target does not open the phone context menu, before and during the drag', () => {
  const s = setup();
  const before = tm(); s.el.fire('contextmenu', before);
  assert.equal(before.prevented, 0, 'no finger down: the menu is left alone');
  s.el.fire('pointerdown', { ...finger, clientX: 5, clientY: 5 });
  const held = tm(); s.el.fire('contextmenu', held);
  assert.equal(held.prevented, 1, 'while held');
  s.fire();
  const dragging = tm(); s.el.fire('contextmenu', dragging);
  assert.equal(dragging.prevented, 1, 'while dragging');
  s.el.fire('pointerup', finger);
  const after = tm(); s.el.fire('contextmenu', after);
  assert.equal(after.prevented, 0, 'after the finger is up');
});

test('holdDrag: one gesture per element, a second finger neither resets nor starts anything', () => {
  // About: the lens is held with one finger, a second finger lands and lifts
  const s = setup();
  s.el.fire('pointerdown', { ...finger, clientX: 0, clientY: 0 }); s.fire();
  s.el.fire('pointerdown', { pointerType: 'touch', pointerId: 9, clientX: 50, clientY: 50 });
  assert.equal(s.timers.size, 0, 'no second hold');
  assert.equal(s.hd.active, true, 'the first drag goes on');
  const mv = tm(); s.el.fire('touchmove', mv);
  assert.equal(mv.prevented, 1, 'the page still does not scroll');
  s.el.fire('pointerup', { pointerType: 'touch', pointerId: 9 });
  assert.equal(s.hd.active, true);
  s.el.fire('pointerup', finger);
  assert.deepEqual(s.drags, [true, false], 'the first finger ends it, with onDrag(false)');
});

test('holdDrag: a second finger during the hold does not restart it, and an unaccepted one does not wipe it (Metta)', () => {
  const s = setup({ accept: (e) => e.pointerId === 3 });
  s.el.fire('pointerdown', { ...finger, clientX: 0, clientY: 0 });
  const [[id, t]] = [...s.timers];
  s.el.fire('pointerdown', { pointerType: 'touch', pointerId: 9, clientX: 0, clientY: 0 });
  assert.deepEqual([...s.timers.keys()], [id], 'the same hold is pending');
  assert.equal(s.el.count('touchmove'), 1, 'the preventer is still there');
  s.fire();
  assert.deepEqual(s.drags, [true]);
});

test('holdDrag: after the first finger is up a new finger starts afresh', () => {
  const s = setup();
  s.el.fire('pointerdown', { ...finger, clientX: 0, clientY: 0 });
  s.el.fire('pointerup', finger);
  s.el.fire('pointerdown', { pointerType: 'touch', pointerId: 9, clientX: 0, clientY: 0 });
  assert.equal(s.timers.size, 1);
});

test('holdDrag: a lostpointercapture fired from a child (capture moved) does not end the drag; the element\'s own does', () => {
  const s = setup();
  s.el.fire('pointerdown', { ...finger, clientX: 0, clientY: 0 }); s.fire();
  s.el.fire('lostpointercapture', { ...finger, target: { child: true } });
  assert.equal(s.hd.active, true);
  assert.deepEqual(s.drags, [true]);
  s.el.fire('lostpointercapture', { ...finger, target: s.el });
  assert.deepEqual(s.drags, [true, false]);
});
