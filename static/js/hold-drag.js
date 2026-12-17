// The hold-then-drag gesture of a finger: it goes down, stays within HOLD_SLOP px for HOLD_MS, and a drag begins. While the
// drag lasts the page does not scroll (a non-passive touchmove listener prevents it); a finger that leaves the slop before
// the hold ends is a scroll and nothing is prevented. The drag ends on pointerup, pointercancel or lostpointercapture of
// that finger (a lostpointercapture only when it is the element's own). A second finger on the element is ignored while one
// is tracked. A mouse is ignored. The touchmove listener is there only from the finger's pointerdown to its end, so a page
// pays for it only while a finger is down on a target; so is a contextmenu preventer (the long press menu).
// holdDrag(el, { onDrag(active), accept(e), setTimeout, clearTimeout }) → { active, cancel(), stop() }
// onDrag(true) at the start of a drag and onDrag(false) when the finger ends it; cancel() ends a drag without onDrag
// (the owner is doing it), stop() also removes every listener. accept(e) says whether a pointerdown may start a hold.

export const HOLD_MS = 300;          // a finger held this long starts a drag
export const HOLD_SLOP = 10;         // …if it stays within this many px of where it went down

export function holdDrag(el, {
  onDrag = () => {}, accept = () => true,
  setTimeout: setTimer = (fn, ms) => globalThis.setTimeout(fn, ms), clearTimeout: clearTimer = (id) => globalThis.clearTimeout(id),
} = {}) {
  let holdId = null, active = false, fingerId = null, downX = 0, downY = 0, listening = false;
  const prevent = (e) => { if (active) e.preventDefault(); };
  // a held finger is the phone's long press: without this it opens the image or text menu over the gesture
  const noMenu = (e) => e.preventDefault();
  const listen = (on) => {
    if (on === listening) return;
    listening = on;
    if (on) { el.addEventListener('touchmove', prevent, { passive: false }); el.addEventListener('contextmenu', noMenu); }
    else { el.removeEventListener('touchmove', prevent, { passive: false }); el.removeEventListener('contextmenu', noMenu); }
  };
  const clearHold = () => { if (holdId !== null) { clearTimer(holdId); holdId = null; } };
  const reset = () => { clearHold(); active = false; fingerId = null; listen(false); };
  const down = (e) => {
    if (e.pointerType === 'mouse') return;
    if (fingerId !== null && e.pointerId !== fingerId) return;   // one gesture per element: a second finger is not ours
    reset();
    if (!accept(e)) return;
    fingerId = e.pointerId; downX = e.clientX; downY = e.clientY;
    listen(true);
    holdId = setTimer(() => { holdId = null; active = true; onDrag(true); }, HOLD_MS);
  };
  const move = (e) => {
    if (e.pointerType === 'mouse' || e.pointerId !== fingerId || holdId === null) return;
    if (Math.hypot(e.clientX - downX, e.clientY - downY) > HOLD_SLOP) clearHold();   // a scroll
  };
  const end = (e) => {
    if (e.pointerType === 'mouse' || e.pointerId !== fingerId) return;
    if (e.type === 'lostpointercapture' && e.target !== el) return;   // the capture moved from a child: not the end
    const was = active;
    reset();
    if (was) onDrag(false);
  };
  const types = [['pointerdown', down], ['pointermove', move], ['pointerup', end], ['pointercancel', end], ['lostpointercapture', end]];
  for (const [t, fn] of types) el.addEventListener(t, fn);
  return {
    get active() { return active; },
    cancel: reset,
    stop() { reset(); for (const [t, fn] of types) el.removeEventListener(t, fn); },
  };
}
