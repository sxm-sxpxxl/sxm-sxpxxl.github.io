// The sound on the page: file addresses, the stored preference, the switch, the gesture hooks and the "wall"
// (a tab under the mouse sounds from behind a wall). The engine does the playing; this only wires it to the DOM.
import { THEME_OF, readPref } from './engine.js';
export { readPref };

export function soundFiles(base = '/audio/') {
  const theme = {}, sample = {};
  for (const n of ['sxm', 'etudes', 'base', 'metta']) theme[n] = `${base}theme-${n}.webm`;
  for (const n of ['ui-tab', 'ui-click', 'neon-crackle', 'neon-hum', 'ash-brush']) sample[n] = `${base}${n}.mp3`;
  return { theme, sample };
}

// reading window.localStorage itself throws when site data is blocked: no storage then, the choice lasts the visit
export function safeStorage(win) {
  try { return win.localStorage || null; } catch { return null; }
}

export const switchLabel = (wanted) => (wanted ? 'on' : 'off');

const WALL_DELAY = 250;
const realTimers = { set: (fn, ms) => setTimeout(fn, ms), clear: (id) => clearTimeout(id) };

export function installSound(doc, audio, { timers = realTimers } = {}) {
  const snd = doc.getElementById('snd');
  const root = doc.documentElement;

  // every press and key is a chance to start the context, except on the switch itself (its click decides)
  const gesture = (e) => { if (snd && e.target && snd.contains(e.target)) return; audio.gesture(); };
  for (const type of ['pointerdown', 'pointerup', 'keydown']) doc.addEventListener(type, gesture, true);

  const show = (wanted) => {
    root.classList.toggle('snd-off', !wanted);
    if (snd) snd.setAttribute('aria-label', 'sound ' + switchLabel(wanted));
  };
  show(audio.wanted());
  audio.subscribe(({ wanted }) => show(wanted));
  if (snd) snd.addEventListener('click', () => audio.toggle());

  let pending = null;
  const cancel = () => { if (pending !== null) { timers.clear(pending); pending = null; } };
  for (const tab of doc.querySelectorAll('.tab[data-p]')) {
    tab.addEventListener('pointerenter', (e) => {
      if (e.pointerType !== 'mouse') return;
      cancel();
      pending = timers.set(() => {
        pending = null;
        const name = THEME_OF[tab.dataset.p];
        if (root.classList.contains('boot') || name === THEME_OF[doc.body.dataset.tab]) return;
        audio.preview(name);
      }, WALL_DELAY);
    });
    tab.addEventListener('pointerleave', () => { cancel(); audio.endPreview(); });
  }
}
