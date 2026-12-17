// The film tremor of the Metta Corpse logo. The CSS animation mcFilm (sass/_shell.scss) jumps between 11 positions;
// FILM repeats them (in units of --sh), so the ash on the text can tremble in step with the logo.
export const FILM = [[0, 0], [0.6, -0.4], [-0.5, 0.3], [0.3, 0.7], [-0.7, -0.2], [0.2, -0.6], [0.7, 0.2], [-0.3, 0.6],
  [-0.6, -0.5], [0.5, 0.4], [-0.2, -0.3]];
export const FILM_MS = 1100;
// keyframes stand every 9 % of 1.1 s = 99 ms; the last one holds 110 ms
const STEP_MS = FILM_MS * 0.09;

export function filmAt(ms, sh = 1) {
  const i = Math.min(FILM.length - 1, Math.floor((((ms % FILM_MS) + FILM_MS) % FILM_MS) / STEP_MS));
  return [FILM[i][0] * sh, FILM[i][1] * sh];
}

// the position of the element's mcFilm animation right now; no animation (reduced motion, no support): no shift.
// The time is the animation's own clock, so the ash and the logo jump together. A clock that is not a finite number
// (an unresolved time, a typed value) gives no shift rather than a throw in the ash's frame loop
export function filmShift(el) {
  const anims = typeof el?.getAnimations === 'function' ? el.getAnimations() : [];
  const a = anims.find(x => x.animationName === 'mcFilm');
  const ms = a && a.currentTime !== null ? Number(a.currentTime) : NaN;
  return Number.isFinite(ms) ? filmAt(ms) : [0, 0];
}
