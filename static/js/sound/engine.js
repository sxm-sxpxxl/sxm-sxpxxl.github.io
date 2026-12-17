// The sound engine: one object per page, everything is a Web Audio buffer (no <audio> elements).
// It never touches the DOM or `window`: the context, file loading, storage and timers are handed in, so the
// transitions, the 10 s give-up, the hold and the "wall" run in `node --test` on a fake AudioContext.
//
// A theme is   source (loop) -> low-pass -> gain -> master -> destination.
// Compressed bytes of every theme stay in memory; only a theme that sounds (or is heard through the wall) keeps its
// decoded AudioBuffer, it is let go once the theme has faded out and nobody wants it.

import { seamLoop, rmsOf } from './neon-sound.js';

export const THEME_OF = { sxm: 'sxm', etudes: 'etudes', metta: 'metta', about: 'base', contact: 'base' };

const PREF = 'persona-sound';

// 'off' is off; anything else, a missing storage and a storage that throws (private mode) are on
export function readPref(storage) {
  try { return storage.getItem(PREF) !== 'off'; } catch { return true; }
}
const MASTER = 0.9, MASTER_IN = 0.8, MASTER_OUT = 0.6;
const HUSH_OUT = 0.4;   // the site's browser tab is hidden: the master goes to 0 this fast (the themes keep playing, unheard)
const FADE = 1.6, GIVE_UP_MS = 10000;
const WALL_GAIN = 0.35, DUCK = 0.45, MUFFLE = 700, OPEN = 20000, WALL_IN = 0.5, DUCK_IN = 0.4, WALL_OUT = 0.6;
const TAIL = 0.03;

// `visibility` (optional): { hidden(), subscribe(fn) } of the browser tab; while it is hidden the master is at 0
export function createSound({ createContext, fetchBytes, storage, timers, files, visibility }) {
  let on = readPref(storage);
  let hushed = !!(visibility && visibility.hidden());

  let ctx = null, master = null, bus = null, live = false, held = false, noContext = false;
  let curName = null;            // the theme of the tab the visitor is on (remembered before any gesture)
  let cur = null;                // the player that is (becoming) the playing theme
  let active = [];               // players that entered through play(); the old ones leave when the new one sounds
  const wall = { P: null };      // the player heard from behind a wall
  const loops = new Set();       // the running loops: toggle() off lets them go like the themes
  const loopBufs = {};           // name + stretch -> promise of { buffer, rms } (built once)
  const players = {}, samples = {}, ctxWaiters = [], listeners = new Set();
  const themeNames = Object.keys((files && files.theme) || {});

  const emit = () => { for (const fn of [...listeners]) { try { fn({ wanted: on, live }); } catch (e) { console.warn('sound subscriber', e); } } };
  const warn = (what, e) => console.warn('sound:', what, e && e.message ? e.message : e);

  // ---- parameters ----
  function ramp(param, to, dur) {   // from wherever it is now; the value is read before the old schedule is cancelled
    const n = ctx.currentTime, v = param.value;
    param.cancelScheduledValues(n); param.setValueAtTime(v, n); param.linearRampToValueAtTime(to, n + dur);
  }
  function muffle(P, muffled, dur) {
    if (!P.lp) return;
    const f = P.lp.frequency, n = ctx.currentTime, v = f.value;
    f.cancelScheduledValues(n); f.setValueAtTime(v, n); f.exponentialRampToValueAtTime(muffled ? MUFFLE : OPEN, n + dur);
  }
  const vol = (P, to, dur) => { if (P.g) ramp(P.g.gain, to, dur); };

  // ---- bytes and buffers ----
  function load(url) {   // a failure is not cached; the caller decides who hears about it
    return new Promise((resolve) => resolve(fetchBytes(url)));
  }
  function decode(bytes) {   // decodeAudioData takes the buffer away: it gets a copy; promise form or callback form
    return new Promise((resolve, reject) => {
      let r;
      try { r = ctx.decodeAudioData(bytes.slice(0), resolve, reject); } catch (e) { reject(e); return; }
      if (r && typeof r.then === 'function') r.then(resolve, reject);
    });
  }
  function player(name) {
    if (!files.theme[name]) return null;
    return (players[name] ||= { name, want: false, raw: null, buffer: null, decoding: null, src: null, g: null, lp: null,
      leaving: false, stopT: null, swapT: null, offset: 0, started: 0, dur: 0, warned: false });
  }
  function fetchRaw(P) {
    if (!P.raw) P.raw = load(files.theme[P.name]).catch((e) => { P.raw = null; throw e; });
    return P.raw;
  }
  function decoded(P) {
    if (P.buffer) return Promise.resolve(P.buffer);
    if (!P.decoding) {
      P.decoding = fetchRaw(P).then(decode).then(
        (b) => { P.decoding = null; P.buffer = b; return b; },
        (e) => { P.decoding = null; throw e; });
    }
    return P.decoding;
  }
  // a theme's AudioBuffer is let go when it does not sound, is not wanted and is not behind the wall
  function release(P) { if (!P.want && !P.src && wall.P !== P) P.buffer = null; }
  function prefetch(name) {
    if (!on) return;
    const P = player(name);
    if (P) fetchRaw(P).catch(() => {});   // the real attempt (and its warning) comes when the theme is wanted
  }

  // ---- one theme's voice ----
  function startBuf(P, buffer, muffled) {
    const n = ctx.currentTime, offset = buffer.duration ? P.offset % buffer.duration : 0;
    const g = ctx.createGain(), lp = ctx.createBiquadFilter(), src = ctx.createBufferSource();
    lp.type = 'lowpass'; lp.frequency.value = muffled ? MUFFLE : OPEN; g.gain.value = 0;
    src.buffer = buffer; src.loop = true;
    src.connect(lp); lp.connect(g); g.connect(master);
    src.start(0, offset);
    P.started = n - offset; P.dur = buffer.duration; P.src = src; P.g = g; P.lp = lp; P.leaving = false;
  }
  function revive(P) {   // still fading out: it never stopped, so it just goes back up from where it is
    if (P.leaving) { timers.clear(P.stopT); P.stopT = null; P.leaving = false; }
  }
  function finish(P) {
    P.stopT = null;
    const src = P.src, g = P.g;
    P.src = null; P.g = null; P.lp = null; P.leaving = false;
    if (src) { try { src.stop(); } catch { /* already stopped */ } try { src.disconnect(); } catch { /* ignore */ } }
    if (g) { try { g.disconnect(); } catch { /* ignore */ } }
    release(P);
  }
  function leave(P, dur = FADE) {
    P.want = false;
    if (!P.src) { release(P); return; }
    if (!P.leaving) P.offset = ((ctx.currentTime - P.started) % P.dur + P.dur) % P.dur;
    ramp(P.g.gain, 0, dur);
    timers.clear(P.stopT);
    P.leaving = true;
    P.stopT = timers.set(() => finish(P), Math.round(dur * 1000));
  }
  // while the wall is up the playing voices stay ducked, so a theme that comes in now settles at the ducked level
  function settle(P) { muffle(P, false, FADE); vol(P, wall.P ? DUCK : 1, FADE); }
  const audible = () => active.filter((Q) => Q.src && !Q.leaving);
  function enter(P) {   // resolves once the theme really sounds
    if (P.src) { revive(P); settle(P); return Promise.resolve(); }
    return decoded(P).then((buffer) => {
      if (!P.want || !live) { release(P); return; }
      if (!P.src) startBuf(P, buffer, false); else revive(P);
      settle(P);
    });
  }

  // ---- the playing theme ----
  function play(name) {
    const P = player(name);
    if (!P) return;
    if (wall.P === P) wall.P = null; else endPreview();   // a click on the tab opens the wall
    if (cur === P) return;
    if (cur && !cur.src) { cur.want = false; timers.clear(cur.swapT); cur.swapT = null; }   // never got to sound: called off
    cur = P; P.want = true; P.warned = false;
    if (!active.includes(P)) active.push(P);
    let done = false;
    const swap = () => {   // the new one sounds (or the 10 s are up): the others let go
      if (done) return;
      done = true; timers.clear(P.swapT); P.swapT = null;
      if (!live) return;
      if (cur !== P) { if (!P.want) leave(P); return; }
      active = active.filter((Q) => { if (Q !== P) { leave(Q); return false; } return true; });
    };
    timers.clear(P.swapT);
    P.swapT = timers.set(() => {
      if (P.want && !P.src && !P.warned) { P.warned = true; warn('theme ' + P.name + ' did not sound in 10 s'); }
      swap();
    }, GIVE_UP_MS);
    // a theme that cannot load or decode only warns: the old one is let go by the 10 s timer, the site stays silent
    enter(P).then(swap, (e) => { if (P.want && !P.warned) { P.warned = true; warn('theme ' + P.name, e); } });
  }
  function stopAll() {
    wall.P = null;
    for (const P of Object.values(players)) { timers.clear(P.swapT); P.swapT = null; leave(P, MASTER_OUT); }
    active = []; cur = null;
  }

  // ---- the wall ----
  function preview(name) {
    if (!on || !live || held || !name) return;
    const P = player(name);
    if (!P || P === cur || wall.P === P || active.includes(P)) return;   // still sounding (an old theme while the new one decodes): leave it be
    endPreview();
    wall.P = P;
    audible().forEach((Q) => vol(Q, DUCK, DUCK_IN));
    decoded(P).then((buffer) => {
      if (wall.P !== P) { release(P); return; }
      if (!P.src) startBuf(P, buffer, true); else { revive(P); }
      muffle(P, true, 0.05);
      vol(P, WALL_GAIN, WALL_IN);
    }).catch((e) => { if (!P.warned) { P.warned = true; warn('theme ' + P.name, e); } });
  }
  function endPreview() {
    const P = wall.P; wall.P = null;
    if (!P) return;
    if (P !== cur) leave(P, WALL_OUT);
    audible().forEach((Q) => vol(Q, 1, WALL_OUT));
  }

  // ---- the context ----
  function start() {   // inside a gesture
    if (!on || noContext) return;
    if (live) {   // the browser may have suspended or interrupted the context since (a phone call, a background tab)
      if (ctx && ctx.state !== 'running') { try { Promise.resolve(ctx.resume()).catch(() => {}); } catch { /* ignore */ } }
      return;
    }
    if (!ctx) {
      try { ctx = createContext(); } catch (e) {
        ctx = null; noContext = true; warn('no audio context', e);   // once: a browser without one will not grow one
        for (const r of ctxWaiters.splice(0)) r(null);
        return;
      }
      master = ctx.createGain(); master.gain.value = 0; master.connect(ctx.destination);
      // for the sounds that must not wait for the master's fade-in (the boot's): 1, but it hushes with the tab too
      bus = ctx.createGain(); bus.gain.value = hushed ? 0 : 1; bus.connect(ctx.destination);
      for (const r of ctxWaiters.splice(0)) r(ctx);
    }
    let p;
    try { p = Promise.resolve(ctx.resume()); } catch { return; }
    p.then(() => {
      if (!on || live || ctx.state !== 'running') return;   // not allowed yet: the next gesture tries again
      live = true;
      ramp(master.gain, hushed ? 0 : MASTER, MASTER_IN);   // a tab that is hidden by now stays quiet until it is seen
      emit();
      if (!held && curName) play(curName);
      themeNames.forEach(prefetch);
      ['ui-tab', 'ui-click'].forEach((n) => audio.sample(n));   // warm, so the first click is heard
    }).catch(() => {});
  }

  // the tab hides: the master fades to 0; it is seen again: back up, if sound is still live. The stored choice, the
  // sources and the themes' places stay as they are
  function hush(b) {
    b = !!b;
    if (b === hushed) return;
    hushed = b;
    if (!ctx) return;
    const dur = hushed ? HUSH_OUT : MASTER_IN;
    ramp(bus.gain, hushed ? 0 : 1, dur);   // the boot's sounds can come before the engine is live, so it follows from the context on
    if (!live) return;
    ramp(master.gain, hushed ? 0 : MASTER, dur);
  }
  if (visibility) visibility.subscribe(() => hush(visibility.hidden()));

  const audio = {
    wanted: () => on,
    live: () => live,
    subscribe(fn) { listeners.add(fn); return () => listeners.delete(fn); },
    gesture: start,
    toggle() {
      on = !on;
      try { storage.setItem(PREF, on ? 'on' : 'off'); } catch { /* private mode: it lasts for this visit */ }
      if (on) {
        if (curName) prefetch(curName);
        emit();
        start();
      } else {
        // everything fades with the master for 0.6 s, then the sources are stopped
        for (const r of ctxWaiters.splice(0)) r(null);   // a sample still waiting for a context gives up: null
        if (ctx) ramp(master.gain, 0, MASTER_OUT);
        stopAll();
        for (const h of [...loops]) h.stop(MASTER_OUT);
        live = false;
        emit();
      }
    },
    theme(name) {
      if (!files.theme[name]) return;
      curName = name;
      if (on && live && !held) play(name); else prefetch(name);
    },
    prefetch,
    preview,
    endPreview,
    hold(b) {
      held = !!b;
      if (!held && on && live && curName && (!cur || cur.name !== curName)) play(curName);
    },
    hush,
    context: () => ctx,
    out: () => master,

    // A seamless loop made of a stretch of a recording, through the master. null unless sound is live (so nothing is
    // fetched while off); the handle comes at once, the loop starts when the buffer is ready. stop(fade) fades it out.
    loop(name, { from, to, overlap, rms, fadeIn = 0.38 } = {}) {
      if (!on || !live) return null;
      const h = { stopped: false, src: null, g: null };
      const release = () => {
        loops.delete(h);
        const { src, g } = h; h.src = h.g = null;
        if (src) { try { src.stop(); } catch { /* already stopped */ } try { src.disconnect(); } catch { /* ignore */ } }
        if (g) { try { g.disconnect(); } catch { /* ignore */ } }
      };
      h.stop = (fade = 0.6) => {
        if (h.stopped) return;
        h.stopped = true;
        if (!h.src) { loops.delete(h); return; }
        ramp(h.g.gain, 0, fade);
        timers.set(release, Math.round(fade * 1000));
      };
      loops.add(h);
      const key = [name, from, to, overlap].join('|');
      const built = loopBufs[key] || (loopBufs[key] = audio.sample(name).then((b) => {
        if (!b) return null;
        const chans = [];
        for (let c = 0; c < b.numberOfChannels; c++) chans.push(b.getChannelData(c));
        const data = seamLoop(chans, b.sampleRate, { from, to, overlap });
        const buffer = ctx.createBuffer(data.length, data[0].length, b.sampleRate);
        data.forEach((d, c) => buffer.getChannelData(c).set(d));
        return { buffer, rms: rmsOf(data) };
      }).catch((e) => { warn('loop ' + name, e); return null; }));
      built.then((r) => {
        if (!r) delete loopBufs[key];   // sound went off or the file failed: a later call tries afresh
        if (!r || h.stopped || !live) { h.stopped = true; loops.delete(h); return; }
        const g = ctx.createGain(), src = ctx.createBufferSource();
        g.gain.value = 0; src.buffer = r.buffer; src.loop = true;
        src.connect(g); g.connect(master);
        src.start(0);
        h.src = src; h.g = g;
        ramp(g.gain, r.rms ? rms / r.rms : 0, fadeIn);
      });
      return h;
    },

    // Short recordings: downloaded and decoded once. Before the first gesture there is no context to decode with,
    // so the bytes are fetched and the decode waits for the first live gesture (or resolves null if sound is turned off first). Resolves null when sound is off, the name is
    // unknown or the file fails (one warning).
    sample(name) {
      const url = files.sample && files.sample[name];
      if (!on || !url) return Promise.resolve(null);
      let S = samples[name];
      if (S && !S.failed) return S.promise;   // a failed one may be tried again by an explicit call
      S = samples[name] = { buffer: null, failed: false };
      S.promise = (async () => {
        try {
          const bytes = await load(url);
          const c = ctx || await new Promise((r) => ctxWaiters.push(r));
          if (!c) { if (samples[name] === S) delete samples[name]; return null; }
          S.buffer = await decode(bytes);
          return S.buffer;
        } catch (e) {
          warn('sample ' + name, e);
          S.failed = true;   // play() does not try again by itself; an explicit sample() may
          return null;
        }
      })();
      return S.promise;
    },
    // One-off play of a recording, `at` seconds from now. A recording that is not decoded yet is loaded for next time
    // but this play is dropped: a click that arrives late is worse than none. Returns the source, or null.
    play(name, { gain = 1, rate = 1, at = 0, offset = 0, dur, direct = false } = {}) {
      if (!live) return null;
      const S = samples[name];
      if (!S || !S.buffer) { if (!S) audio.sample(name); return null; }
      const t0 = ctx.currentTime + at;
      const src = ctx.createBufferSource(), g = ctx.createGain();
      src.buffer = S.buffer; src.playbackRate.value = rate;
      src.connect(g); g.connect(direct ? bus : master);
      if (dur === undefined) {
        g.gain.value = gain;
        src.start(t0, offset);
      } else {
        g.gain.setValueAtTime(gain, t0);
        g.gain.setValueAtTime(gain, t0 + Math.max(0, dur - TAIL));   // holds, then goes to 0 over the last 30 ms
        g.gain.linearRampToValueAtTime(0, t0 + dur);
        src.start(t0, offset);
        src.stop(t0 + dur);
      }
      src.onended = () => { try { g.disconnect(); } catch { /* ignore */ } };
      return src;
    },
  };
  return audio;
}
