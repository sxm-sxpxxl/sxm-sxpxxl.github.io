// The wiping of the ash on Metta Corpse: a brush on small rocks, in grains of one recording (grains.js) while a hand
// is down. The level follows the hand's speed and how many of the ash's home grains it moved (the prototype's
// sweepSound): a hand that only brushes the air above a few grains is quieter than one that sweeps a heap.

import { createGrains, grainLevel } from './grains.js';

export const SWEEP = 'ash-brush';
const MAX_DT = 0.1;   // s: a longer step (a tab that was hidden) lets out no burst
const HEAP = 30;      // moved home grains that give the full level

// 0…1: grainLevel(speed) · (0.35 + 0.65 · min(1, touched / 30))
export function sweepLevel(speed, touched) {
  return grainLevel(speed) * (0.35 + 0.65 * Math.min(1, Math.max(0, touched) / HEAP));
}

export function createSweep(audio, { rnd = Math.random } = {}) {
  const voice = createGrains(audio, SWEEP, { rnd });
  return {
    // fetches the recording, only while sound is on
    need() { return voice.need(); },
    // the hand moved at `speed` px/s over `touched` home grains for `dt` s; (0, 0, 0) is the hand let go
    feed(speed, touched, dt) {
      if (!(dt > 0)) { voice.reset(); return 0; }
      if (dt >= MAX_DT) { voice.reset(); dt = MAX_DT; }   // back after a gap: what was gathered before it is dropped
      return voice.feed(sweepLevel(speed, touched), dt, { gain: 1 });
    },
    stop() { voice.stop(); },
  };
}
