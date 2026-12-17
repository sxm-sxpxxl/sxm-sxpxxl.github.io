// The two photos of the About portrait. Every PHOTO_EVERY_MS the picture changes with a crackle, no fade: the other
// photo, the own one, the other, the own, the other (held CRACKLE_MS each, the last one stays). The count starts when
// the tab opens, stands while the boot screen is up (its end starts a full wait) or the browser tab is hidden, and starts
// again from zero on the return. The state is the class `ph-b` on .portrait (set: the studio photo shows). Every flip goes to all the
// portraits inside root, and the copy inside the lens always gets the opposite, so the circle never shows what is
// around it. Under reduced motion nothing changes (and nothing is scheduled). The sparks are the neon's crackle at half
// the volume, only with the sound on.
// mountPhotos(root, { doc, setTimeout, clearTimeout, reduced, audio, rnd }) → { stop() }
import { crackle } from '../sound/sfx.js';

export const PHOTO_EVERY_MS = 8000;
export const CRACKLE_MS = [60, 50, 90, 40];   // how long each state of a crackle lasts, the last one is for good

export function mountPhotos(root, {
  doc,
  setTimeout: setTimer = (fn, ms) => globalThis.setTimeout(fn, ms), clearTimeout: clearTimer = (id) => globalThis.clearTimeout(id),
  reduced = false, audio = null, rnd = Math.random,
}) {
  if (reduced || !root || !root.querySelectorAll) return { stop() {} };
  const html = doc.documentElement;
  let everyId = null;      // the wait for the next crackle
  const stepIds = new Set();   // the states of a crackle in progress
  let stopped = false;

  // `other` is whether the page shows the studio photo; the copy in the lens shows the opposite
  function set(other) {
    const lens = root.querySelector('.lens');
    for (const p of root.querySelectorAll('.portrait')) p.classList.toggle('ph-b', lens && lens.contains(p) ? !other : other);
  }
  const page = () => {   // a NodeList has no find: Array.from first
    const lens = root.querySelector('.lens');
    return Array.from(root.querySelectorAll('.portrait')).find((p) => !(lens && lens.contains(p)));
  };

  function arm() {
    if (everyId !== null) clearTimer(everyId);
    everyId = setTimer(fire, PHOTO_EVERY_MS);
  }
  function fire() {
    everyId = null;
    if (stopped || doc.hidden) return;   // the return of the tab starts the count again
    arm();   // the next one counts from the start of this one
    const p = page();
    if (!p) return;
    const start = !p.classList.contains('ph-b');   // the first state of the crackle is the one the page is not in
    if (audio) crackle(audio, rnd, { scale: 0.5 });
    let at = 0;
    CRACKLE_MS.forEach((ms, i) => {
      const on = i % 2 === 0 ? start : !start;   // other, own, other, own, other
      if (i === 0) set(on);
      else {
        const id = setTimer(() => { stepIds.delete(id); if (!stopped) set(on); }, at);
        stepIds.add(id);
      }
      at += ms;
    });
    // the last state is the first one's kind again and stays
    const last = setTimer(() => { stepIds.delete(last); if (!stopped) set(start); }, at);
    stepIds.add(last);
  }
  const onVisible = () => {
    if (stopped) return;
    if (doc.hidden) { if (everyId !== null) { clearTimer(everyId); everyId = null; } return; }
    if (!booting) arm();
  };
  // the boot screen holds the count; its end starts a whole wait
  let booting = html.classList.contains('boot');
  const onBootEnd = () => {
    if (stopped || !booting) return;
    booting = false;
    if (!doc.hidden) arm();
  };

  doc.addEventListener('visibilitychange', onVisible);
  if (booting) doc.addEventListener('bootend', onBootEnd);
  else if (!doc.hidden) arm();

  return {
    stop() {
      stopped = true;
      doc.removeEventListener('visibilitychange', onVisible);
      doc.removeEventListener('bootend', onBootEnd);
      if (everyId !== null) { clearTimer(everyId); everyId = null; }
      for (const id of stepIds) clearTimer(id);
      stepIds.clear();
    },
  };
}
