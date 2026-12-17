// Grains of a recording that follow a hand or a pen: short pieces taken only where the recording sounds, more of them
// and louder the faster it moves (the prototype's sweepLoad / sweepSound, the wiping of the ash). Shared: the pencil
// rustle on Études uses it now, the ash on Metta Corpse will.
// The analysis and the level are pure; createGrains only wires them to the engine (ctx.audio), so it runs in
// `node --test` on a fake context and on a stand-in buffer.

const FRAME = 0.02;          // s, the frames the loudness is measured in
const LOUD = 0.35;           // of the loudest frame: a working frame
const TAIL = 9;              // the last frames are never taken (a grain must have room to play)
const NORM = 0.12;           // the mean loudness of the working frames is brought to this
const LEN = [0.09, 0.16], JITTER = 0.03, PITCH = [0.94, 1.06], PEAK_AT = 0.45;
const RATE = [8, 26];        // grains a second: 8 + 26 · level
const HALT = 0.02;           // s, a voice that is stopped takes its sounding grains down this fast
const SLOW = 15, FULL = 650; // px/s: silent below, full level at SLOW + FULL

// the working 20 ms frames of one channel, and the gain that brings their mean loudness to 0.12
export function activeFrames(data, sampleRate, duration) {
  const F = Math.floor(sampleRate * FRAME), rms = [];
  for (let i = 0; i + F <= data.length; i += F) {
    let e = 0;
    for (let j = i; j < i + F; j++) e += data[j] * data[j];
    rms.push(Math.sqrt(e / F));
  }
  let mx = 0;
  for (const v of rms) if (v > mx) mx = v;
  const act = [];
  let sum = 0;
  rms.forEach((v, n) => { if (v >= mx * LOUD && (n + TAIL) * FRAME < duration) { act.push(n); sum += v; } });
  return { act, norm: NORM / Math.max(1e-4, sum / Math.max(1, act.length)) };
}

// the level of a hand or a pen moving at `speed` px/s: 0 under 15, 1 from 665
export function grainLevel(speed) {
  return Math.min(1, Math.max(0, (speed - SLOW) / FULL));
}

// a recording is looked through once, however many voices take grains from it
const analysed = new WeakMap();
function analysis(b) {
  let a = analysed.get(b);
  if (!a) { a = activeFrames(b.getChannelData(0), b.sampleRate, b.duration); analysed.set(b, a); }
  return a;
}

// One voice of grains from the recording `name`. need() asks the engine for it (only while sound is wanted; asked
// again later if it did not come); feed(level, dt) lets out the grains due in dt seconds, each
// source → [low-pass] → gain → audio.out(); a pause (level or dt 0) drops what was gathered, as does reset().
// one(level, opts) lets out a single grain now (a hatching line, say), through the same gates, leaving feed's count be;
// with `spread` (s) it starts anywhere in that time from now instead of within the 30 ms jitter (a burst of paper).
// stop() takes back the grains not started yet, ends the sounding ones within 20 ms, and the voice is silent from then on.
export function createGrains(audio, name, { rnd = Math.random } = {}) {
  let buf = null, an = null, loading = null, acc = 0, stopped = false;
  const waiting = new Set();   // grains that may not have started yet: { src, at }
  const pick = ([a, b]) => a + rnd() * (b - a);

  function grain(c, out, level, { gain, rate, lowpass, spread = JITTER }) {
    const t0 = an.act[Math.floor(rnd() * an.act.length)] * FRAME + rnd() * FRAME;
    const len = pick(LEN), at = c.currentTime + rnd() * spread;
    const src = c.createBufferSource(), g = c.createGain(), pk = 0.5 * level * an.norm * gain;
    src.buffer = buf;
    src.playbackRate.value = pick(PITCH) * rate;
    g.gain.setValueAtTime(0, at);
    g.gain.linearRampToValueAtTime(pk, at + len * PEAK_AT);
    g.gain.linearRampToValueAtTime(0, at + len);
    let f = null;
    if (lowpass > 0) {
      f = c.createBiquadFilter();
      f.type = 'lowpass';
      f.frequency.value = lowpass;
      src.connect(f); f.connect(g);
    } else src.connect(g);
    g.connect(out);
    const w = { src, g, at };
    waiting.add(w);
    src.onended = () => {
      waiting.delete(w);
      try { g.disconnect(); if (f) f.disconnect(); } catch { /* ignore */ }
    };
    src.start(at, t0, len + 0.02);
  }

  // the context and the output when a grain may sound now, else null
  function ready() {
    const c = !stopped && audio.live() ? audio.context() : null, out = c ? audio.out() : null;
    if (!buf || !c || !out || !an.act.length) return null;
    for (const w of waiting) if (w.at < c.currentTime - 1) waiting.delete(w);   // long started, whether onended came or not
    return { c, out };
  }

  return {
    need() {
      if (stopped || buf || loading || !audio.wanted()) return loading || Promise.resolve();
      loading = Promise.resolve(audio.sample(name)).then((b) => {
        loading = null;
        if (!b || stopped) return;
        an = analysis(b);
        buf = b;
      }, () => { loading = null; });
      return loading;
    },
    feed(level, dt, { gain = 1, rate = 1, lowpass = 0 } = {}) {
      if (stopped || !(dt > 0) || !(level > 0)) { acc = 0; return 0; }
      const r = ready();
      if (!r) { acc = 0; return 0; }
      const { c, out } = r;
      acc += dt * (RATE[0] + RATE[1] * level);
      let n = 0;
      while (acc >= 1) { acc -= 1; grain(c, out, level, { gain, rate, lowpass }); n++; }
      return n;
    },
    one(level, { gain = 1, rate = 1, lowpass = 0, spread = JITTER } = {}) {
      if (!(level > 0)) return 0;
      const r = ready();
      if (!r) return 0;
      grain(r.c, r.out, level, { gain, rate, lowpass, spread });
      return 1;
    },
    reset() { acc = 0; },
    stop() {
      if (stopped) return;
      stopped = true; acc = 0;
      const c = audio.context(), now = c ? c.currentTime : Infinity;
      for (const w of waiting) {
        try {
          if (w.at > now) w.src.stop();   // not started yet: it never will (one starting exactly now counts as sounding)
          else {   // sounding: down over 20 ms, then stopped; onended lets go of the nodes
            const v = w.g.gain.value;
            w.g.gain.cancelScheduledValues(now); w.g.gain.setValueAtTime(v, now); w.g.gain.linearRampToValueAtTime(0, now + HALT);
            w.src.stop(now + HALT);
          }
        } catch { /* ignore */ }
      }
      waiting.clear();
    },
  };
}
