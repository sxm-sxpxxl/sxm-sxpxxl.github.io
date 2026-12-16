// A stand-in recording and a stub engine for the grain voices (grains.js, rustle.js), so they are built and tested
// before the real recording is chosen.

import { fakeContext } from './fake-audio.mjs';

export const seeded = (seed = 7) => { let s = seed; return () => { s = (s * 16807) % 2147483647; return (s - 1) / 2147483646; }; };

// quiet noise, loud only at 1.0–1.5 s and 3.0–3.2 s; 3.3 s long, so the last nine 20 ms frames fall inside the
// second loud stretch; one channel at 8 kHz
export const LOUD = [[1.0, 1.5], [3.0, 3.2]];
export function standIn({ duration = 3.3, sampleRate = 8000, seed = 3 } = {}) {
  const r = seeded(seed), length = Math.round(duration * sampleRate), d = new Float32Array(length);
  for (let i = 0; i < length; i++) {
    const t = i / sampleRate, loud = LOUD.some(([a, b]) => t >= a && t < b);
    d[i] = (r() * 2 - 1) * (loud ? 0.5 : 0.02);
  }
  return { duration, sampleRate, length, numberOfChannels: 1, getChannelData: () => d };
}
export const inLoud = (t) => LOUD.some(([a, b]) => t >= a - 1e-9 && t < b + 1e-9);

// the engine's face toward a voice. `on` (wanted) and `isLive` are switched by hand; sample() hands out `buffer`, or
// null while sound is off, like the engine; `asked` lists the names asked for; emit() tells the subscribers.
export function stubAudio({ wanted = true, live = true, buffer = standIn() } = {}) {
  const c = fakeContext(), master = c.createGain();
  const a = {
    c, master, on: wanted, isLive: live, buffer, asked: [], subs: new Set(),
    wanted: () => a.on,
    live: () => a.isLive,
    context: () => c,   // like the engine after the first gesture: the context stays when sound goes off
    out: () => master,
    sample(name) { a.asked.push(name); return Promise.resolve(a.on ? a.buffer : null); },
    subscribe(fn) { a.subs.add(fn); return () => a.subs.delete(fn); },
    emit() { for (const fn of [...a.subs]) fn({ wanted: a.on, live: a.isLive }); },
  };
  return a;
}

export const settle = () => new Promise((r) => setImmediate(r));
