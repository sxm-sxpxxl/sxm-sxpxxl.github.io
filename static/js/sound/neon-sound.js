// The neon's sound: the crackle behind a pace gate and the hum under the pointer.
// Pure parts (seamLoop, rmsOf, the gate) run in `node --test`; createNeonSound only wires them to the engine.

import { crackle } from './sfx.js';

// A stretch of a recording as a seamless loop: its last `overlap` s laid over its first (equal power).
// channels: Float32Array[]; from/to/overlap in seconds; the result is (to - from - overlap) s long.
export function seamLoop(channels, sampleRate, { from, to, overlap }) {
  const i0 = Math.floor(from * sampleRate), n = Math.floor((to - from) * sampleRate), x = Math.floor(overlap * sampleRate);
  const len = n - x;
  return channels.map((d) => {
    const o = new Float32Array(len);
    for (let i = 0; i < len; i++) {
      if (i < x) {
        const a = (i / x) * Math.PI / 2;
        o[i] = d[i0 + i] * Math.sin(a) + d[i0 + len + i] * Math.cos(a);
      } else o[i] = d[i0 + i];
    }
    return o;
  });
}

// root mean square over every channel together
export function rmsOf(channels) {
  let sum = 0, n = 0;
  for (const d of channels) { for (let i = 0; i < d.length; i++) sum += d[i] * d[i]; n += d.length; }
  return n ? Math.sqrt(sum / n) : 0;
}

// `now` is in seconds. One part (key) no more than once in perKey s, any two crackles no closer than `any` s.
export function createCrackleGate({ perKey = 0.9, any = 0.12 } = {}) {
  const last = new Map();
  let lastAny = -Infinity;
  return (key, now) => {
    const k = last.has(key) ? last.get(key) : -Infinity;
    if (now - k < perKey - 1e-9 || now - lastAny < any - 1e-9) return false;
    last.set(key, now); lastAny = now;
    return true;
  };
}

const HUM = { from: 2.7, to: 7.9, overlap: 0.4, rms: 0.03, fadeIn: 0.38 }, HUM_OUT = 0.6;

export function createNeonSound(audio, { now = () => performance.now() / 1000, rnd = Math.random } = {}) {
  const gate = createCrackleGate();
  let hum = null;
  return {
    crackle(key) { if (gate(key, now())) crackle(audio, rnd); },
    hum(on) {
      if (hum && hum.stopped) hum = null;   // the engine let it go (sound was turned off)
      if (on) { if (!hum) hum = audio.loop('neon-hum', HUM); }
      else if (hum) { hum.stop(HUM_OUT); hum = null; }
    },
  };
}
