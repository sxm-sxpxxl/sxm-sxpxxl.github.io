// The sound of the sent letter (R-T10g, the stand's 'both' variant): the paper folds — a burst of grains of the
// pencil-rustle recording — the flap closes with two lower grains, and the envelope flies off on a soft whoosh,
// white noise through a band-pass that sweeps up while it pans to the right.
// Everything goes through the engine (ctx.audio): nothing sounds unless sound is live, the master and the hidden-tab
// hush apply, and a recording that is not in yet leaves the paper silent. The grains are normalised like the
// rustle's (grains.js), so their level does not depend on how quiet the recording is.

import { createGrains } from './grains.js';
import { RUSTLE, LEVEL } from './rustle.js';

export const ENV_PAPER = 0.5;    // the level of the fold's grains, before the master (the grains' own normalising sets how loud it is in the end)
export const ENV_FLAP = 0.35;    // the flap's grains (the stand's 0.35 / 0.5 of the fold)
export const ENV_WHOOSH = 0.11;  // the whoosh's peak, before the master

const FOLD = { n: 7, spread: 0.4, rate: 1 };
const FLAP = { n: 2, spread: 0.08, rate: 0.8 };
const WHOOSH = { dur: 0.9, from: 380, to: 2600, sweep: 0.85, peak: 0.3, q: 1.4, pan: 0.7, tail: 0.05 };

const SILENT = { need: () => Promise.resolve(), fold() {}, flap() {}, fly() {}, stop() {} };

export function createEnvelopeSound(audio, { rnd = Math.random } = {}) {
  if (!audio) return SILENT;
  const paper = createGrains(audio, RUSTLE, { rnd });
  const whooshes = new Set();
  let stopped = false;

  const burst = ({ n, spread, rate }, level) => {
    if (stopped) return;
    for (let i = 0; i < n; i++) paper.one(level, { gain: LEVEL, rate, spread });
  };

  function whoosh() {
    if (stopped || !audio.live()) return;
    const c = audio.context(), out = audio.out();
    if (!c || !out) return;
    const { dur } = WHOOSH, t = c.currentTime, n = Math.floor(c.sampleRate * dur);
    const b = c.createBuffer(1, n, c.sampleRate), ch = b.getChannelData(0);
    for (let i = 0; i < n; i++) ch[i] = rnd() * 2 - 1;
    const src = c.createBufferSource(), bp = c.createBiquadFilter(), g = c.createGain();
    const pan = typeof c.createStereoPanner === 'function' ? c.createStereoPanner() : null;
    src.buffer = b;
    bp.type = 'bandpass';
    bp.Q.value = WHOOSH.q;
    bp.frequency.setValueAtTime(WHOOSH.from, t);
    bp.frequency.exponentialRampToValueAtTime(WHOOSH.to, t + dur * WHOOSH.sweep);
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(ENV_WHOOSH, t + dur * WHOOSH.peak);
    g.gain.linearRampToValueAtTime(0, t + dur);
    src.connect(bp); bp.connect(g);
    if (pan) {
      pan.pan.setValueAtTime(0, t);
      pan.pan.linearRampToValueAtTime(WHOOSH.pan, t + dur);
      g.connect(pan); pan.connect(out);
    } else g.connect(out);
    whooshes.add(src);
    src.onended = () => {
      whooshes.delete(src);
      try { src.disconnect(); bp.disconnect(); g.disconnect(); if (pan) pan.disconnect(); } catch { /* ignore */ }
    };
    src.start(t);
    src.stop(t + dur + WHOOSH.tail);
  }

  return {
    // fetches the recording, only while sound is on (asked again later if it did not come)
    need: () => (stopped ? Promise.resolve() : paper.need()),
    fold: () => burst(FOLD, ENV_PAPER),
    flap: () => burst(FLAP, ENV_FLAP),
    fly: whoosh,
    // the page is left: what has not sounded yet is taken back, and nothing sounds from now on
    stop() {
      if (stopped) return;
      stopped = true;
      paper.stop();
      for (const src of whooshes) { try { src.stop(); } catch { /* ignore */ } }
      whooshes.clear();
    },
  };
}
