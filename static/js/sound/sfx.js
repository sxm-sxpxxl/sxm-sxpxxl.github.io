// The small sounds of the interface: a click, a tab, a tick for every key typed in the form, and the neon crackle
// (task 5's boot screen calls it). The decisions are pure functions; installSfx only wires them to the page.

const TAB_SEL = '.tab[data-p], #mnuOv a[data-p]';
const CLICKABLE = 'button, a, summary, [role="button"]';
const FIELD = 'textarea, input:not([type="file"]):not([type="checkbox"]):not([type="radio"])';

// 'tab' | 'click' | null for the element a click landed on; `openTab` is the tab the visitor is on
export function clickKind(target, openTab) {
  if (!target) return null;
  if (target.closest('#snd')) return null;
  const tab = target.closest(TAB_SEL);
  if (tab) return tab.dataset.p !== openTab ? 'tab' : null;
  if (target.matches('input')) return null;   // the click a label passes on to its input is not a second click
  if (target.closest('input, textarea, select, label') && !target.closest('.cf-drop')) return null;
  if (target.closest('#p-metta .mc-entry')) return null;   // wiping the ash off is not a click
  return target.closest(CLICKABLE) || target.closest('.cf-drop') ? 'click' : null;   // the attach label is a click though it is a label
}

const GAP = 22;   // ms between two key ticks
const TYPED = ['insertText', 'insertLineBreak', 'insertFromPaste', 'insertFromDrop'];

// one key tick: { state, tick: { gain, rate } | null }; `state` is { last } (undefined at first)
export function typingTick(state, ev, now, rnd = Math.random) {
  const last = state && state.last !== undefined ? state.last : -Infinity;
  const kept = { last };
  if (ev.isComposing) return { state: kept, tick: null };
  const type = ev.inputType || 'insertText', del = type.startsWith('delete');
  if (!del && !TYPED.includes(type)) return { state: kept, tick: null };
  if (now - last < GAP) return { state: kept, tick: null };
  return {
    state: { last: now },
    tick: { gain: 0.2 * (0.85 + rnd() * 0.3), rate: (del ? 0.82 : 1) * (0.92 + rnd() * 0.16) },
  };
}

// the sparks of the neon-crackle recording, in seconds
export const CRACKLE_TICKS = [1.86, 2.09, 2.245, 2.61, 3.085, 3.135, 3.92, 4.355, 7.865, 8.23, 8.505, 8.8];
const CRACKLE_LEN = 0.085, CRACKLE_GAP = 0.141;

// two short sparks, each a random one of the recording
export function crackle(audio, rnd = Math.random, { direct = false } = {}) {
  if (!audio.live()) return;
  [0, CRACKLE_GAP].forEach((at) => {
    audio.play('neon-crackle', {
      at, dur: CRACKLE_LEN, direct,
      offset: CRACKLE_TICKS[Math.min(CRACKLE_TICKS.length - 1, Math.floor(rnd() * CRACKLE_TICKS.length))],
      gain: 0.22 + rnd() * 0.12,
      rate: 0.94 + rnd() * 0.14,
    });
  });
}

export function installSfx(doc, audio, { touch = false, now = () => performance.now(), rnd = Math.random } = {}) {
  const site = doc.querySelector('.px');
  if (!site) return;
  const isField = (t) => !!(t && t.matches && t.matches(FIELD));

  // capture: the tab is still the old one while we look
  site.addEventListener('click', (e) => {
    const kind = clickKind(e.target, doc.body.dataset.tab);
    if (kind === 'tab') audio.play('ui-tab', { gain: 0.35 });
    else if (kind === 'click') audio.play('ui-click', { gain: 0.45 });
  }, true);
  site.addEventListener('change', (e) => {
    if (e.target && e.target.matches && e.target.matches('select')) audio.play('ui-click', { gain: 0.45 });
  });

  if (!touch) {   // a touch screen's keyboard makes its own sound
    let state;
    site.addEventListener('focusin', (e) => { if (audio.wanted() && isField(e.target)) audio.sample('ui-click'); });
    site.addEventListener('input', (e) => {
      if (!isField(e.target)) return;
      const r = typingTick(state, e, now(), rnd);
      state = r.state;
      if (r.tick) audio.play('ui-click', { gain: r.tick.gain, rate: r.tick.rate, dur: 0.12 });
    });
  }

  // gesture() warms the two UI recordings; the crackle waits for sound to go live so the boot's first one is heard
  let warmed = false;
  const warm = ({ live }) => {
    if (!live) { warmed = false; return; }
    if (!warmed) { warmed = true; audio.sample('neon-crackle'); }
  };
  audio.subscribe(warm);
  warm({ live: audio.live() });
}
