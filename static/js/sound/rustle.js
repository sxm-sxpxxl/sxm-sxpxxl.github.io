// The pencil's rustle on Études: graphite on paper, in grains of one recording (grains.js), while a pen draws.
// Two pens, the title's and the pencil behind the page ('title' | 'bg'), each with a lead and a rub ('lead' | 'rub':
// the eraser, the sweep that clears the sheet, the title running back). Every pair is a voice with its own
// accumulator. The background is half as loud as the title; a rub is the same recording lower and duller.
// A hatching line of the background is a 'tick': one grain of its own as the line starts.

import { createGrains, grainLevel } from './grains.js';

export const RUSTLE = 'pencil-rustle';
export const LEVEL = 0.4;   // the whole rustle, as the author turned it down by ear on the listening stand
export const PEN = 0.5;   // the Études pens' share of LEVEL (the author turned the strokes down); the envelope keeps LEVEL
export const HATCH_TICK = 0.3;  // the level of the grain each hatching line gets
const GAIN = { title: 1, bg: 0.5 };
const KIND = { lead: { rate: 1, lowpass: 0 }, rub: { rate: 0.75, lowpass: 1200 } };
const MAX_DT = 0.1;   // s: a longer step (a tab that was hidden) lets out no burst

export function createRustle(audio, { rnd = Math.random } = {}) {
  const voices = {};
  for (const s of Object.keys(GAIN)) for (const k of Object.keys(KIND)) voices[s + ' ' + k] = createGrains(audio, RUSTLE, { rnd });
  const all = Object.values(voices);
  let stopped = false;
  return {
    // fetches the recording, only while sound is on
    need() { return stopped ? Promise.resolve() : Promise.all(all.map((v) => v.need())); },
    // the pen `source` moved at `speed` px/s for `dt` s, leading or rubbing (`kind`)
    // ('tick': one grain at HATCH_TICK · `speed`, the tick's strength)
    pen(source, kind, speed, dt) {
      if (kind === 'tick') {
        const t = voices[source + ' lead'];
        return stopped || !t ? 0 : t.one(HATCH_TICK * speed, { gain: LEVEL * PEN * GAIN[source], ...KIND.lead });
      }
      const v = voices[source + ' ' + kind];
      if (stopped || !v) return 0;
      if (dt >= MAX_DT) { v.reset(); dt = MAX_DT; }   // back after a gap (the host caps its step at 0.1 s): what was gathered before it is dropped
      return v.feed(grainLevel(speed), dt, { gain: LEVEL * PEN * GAIN[source], ...KIND[kind] });
    },
    stop() {
      stopped = true;
      for (const v of all) v.stop();
    },
  };
}
