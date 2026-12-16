// The project tabs of the header live in their logos' moods and now and then beckon (the spec: «Вкладки проектов в шапке»).
//   SXM Tools   neon      under the mouse it twitches like the logo's neon, with its crackle when sound is on
//   Études      graphite  the name boils like a hand-drawn frame (a noise filter re-seeded 8 times a second) and a stroke underlines it
//   Metta Corpse  ash     the name trembles and ash falls off it, on a little canvas over the header
// The lure: every 2.5-5 s a project tab that is not open and is on the screen does its thing by itself, in silence.
// Only the mouse answers (pointerType === 'mouse'). While html.boot is up, with reduced motion, or in a hidden browser tab,
// nothing moves. The pure parts (twitchAt, scribble, lureDelay, lurePick) run in `node --test`; time comes from the
// timers and the frame stamp that are passed in. `rnd(a, b)` is a number in [a, b), as the live host hands to scenes.

import { newFlake, stepFlake, drawFlake } from './live/ash.js';

// the twitch of an unlit tube: the CSS keyframes `tabTwitch` (.45 s, steps) are the same numbers
export const TWITCH_MS = 450;
const TWITCH_KEYS = [[0, 0.2], [0.13, 1], [0.31, 0.3], [0.42, 1]];
export function twitchAt(t) {
  if (!(t >= 0) || t >= TWITCH_MS) return 1;
  const k = t / TWITCH_MS;
  let level = 1;
  for (const [at, v] of TWITCH_KEYS) if (k >= at) level = v;
  return level;
}

// the stroke under a word w px wide: along it, past its end, and a short one back toward the start; a little different each time
export function scribble(w, rnd) {
  const y = rnd(2.5, 3.5), f = (v) => v.toFixed(1);
  return 'M ' + f(rnd(-2, 1)) + ' ' + f(y + rnd(-0.6, 0.6))
    + ' Q ' + f(w * 0.35) + ' ' + f(y - rnd(0.5, 1.6)) + ' ' + f(w * 0.62) + ' ' + f(y + rnd(-0.3, 0.6))
    + ' T ' + f(w + rnd(1, 4)) + ' ' + f(y - rnd(0, 1))
    + ' L ' + f(w - rnd(6, 12)) + ' ' + f(y + rnd(1.8, 2.8))
    + ' Q ' + f(w * 0.55) + ' ' + f(y + rnd(2.6, 3.6)) + ' ' + f(rnd(w * 0.25, w * 0.4)) + ' ' + f(y + rnd(2, 3));
}

export const lureDelay = (rnd) => rnd(2500, 5000);

// a tab that is not open and is on the screen (on a phone, the one in view); null when there is none
export function lurePick(tabs, open, visible, rnd) {
  const c = tabs.filter((t) => t !== open && visible(t));
  return c.length ? c[Math.min(c.length - 1, Math.floor(rnd(0, c.length)))] : null;
}

const TABS = ['sxm', 'etudes', 'metta'];
const BOIL_BEAT = 125;                       // ms: the seed changes 8 times a second
const ASH = '214,209,200';                   // #D6D1C8
const FLAKE_FADE_IN = 0.15, FLAKE_FADE_OUT = 0.7;

export function installTabsFx(doc, opts = {}) {
  const {
    audio, sound, reduced = false,
    timers = { set: (fn, ms) => setTimeout(fn, ms), clear: (id) => clearTimeout(id) },
    rnd = (a, b) => a + Math.random() * (b - a),
    raf = (fn) => requestAnimationFrame(fn), caf = (id) => cancelAnimationFrame(id),
  } = opts;
  const noop = { stop() {}, state: () => ({ flakes: 0, boiling: false }) };
  if (reduced) return noop;

  const root = doc.documentElement, view = doc.defaultView;
  const tab = Object.fromEntries(TABS.map((p) => [p, doc.querySelector(`.tab[data-p="${p}"]`)]));
  const tt = (p) => (tab[p] && tab[p].querySelector('.tt')) || null;
  const ttE = tt('etudes'), ttM = tt('metta');
  const turb = doc.getElementById('tabBoilT');
  const scrib = tab.etudes && tab.etudes.querySelector('.t-scrib'), path = scrib && scrib.querySelector('path');
  const bar = doc.querySelector('.bar');
  const canvas = doc.getElementById('tabFx');
  const g = canvas && canvas.getContext ? canvas.getContext('2d') : null;
  const dpr = Math.min(2, (view && view.devicePixelRatio) || 1);

  let dead = false;
  const off = [];
  const on = (el, type, fn) => { if (!el) return; el.addEventListener(type, fn); off.push(() => el.removeEventListener(type, fn)); };
  const booting = () => root.classList.contains('boot');
  const mouse = (fn) => (e) => { if (!dead && e.pointerType === 'mouse' && !booting()) fn(e); };

  // a tab is on the screen when the phone menu has not sent it beyond the edge, and it is not hidden or squeezed to nothing
  function shown(t) {
    if (!t || t.classList.contains('far')) return false;
    const cs = view && view.getComputedStyle ? view.getComputedStyle(t) : null;
    if (cs && (cs.opacity === '0' || cs.display === 'none')) return false;
    return t.getBoundingClientRect().width > 0;
  }

  // ---- SXM Tools: a twitch, with the crackle only under the pointer ----
  let twT = null;
  function twitch() {
    const t = tab.sxm; if (!t) return;
    t.classList.remove('tw'); void t.offsetWidth; t.classList.add('tw');   // the reflow restarts the animation
    timers.clear(twT);
    twT = timers.set(() => { twT = null; t.classList.remove('tw'); }, TWITCH_MS);
  }
  on(tab.sxm, 'pointerenter', mouse(() => {
    if (tab.sxm.classList.contains('on')) return;
    try { const p = audio && audio.sample && audio.sample('neon-crackle'); if (p && p.catch) p.catch(() => {}); } catch { /* sound is a nicety */ }
    twitch();
    if (sound) sound.crackle('tab-sxm');
  }));

  // ---- Études: the name boils, a stroke underlines it ----
  let boilT = null, beats = 0, overE = false;
  function boil(ms) {
    if (!ttE) return;
    beats = Math.max(beats, Math.ceil(ms / BOIL_BEAT));
    if (boilT !== null) return;
    ttE.classList.add('boil');
    const beat = () => {
      boilT = timers.set(() => {
        if (turb) turb.setAttribute('seed', String(Math.floor(rnd(0, 1000))));
        beats--;
        if (!overE && beats <= 0) { boilT = null; beats = 0; ttE.classList.remove('boil'); } else beat();
      }, BOIL_BEAT);
    };
    beat();
  }
  function underline() {
    if (!ttE || !scrib || !path) return;
    const w = ttE.getBoundingClientRect().width;
    if (!w) return;
    scrib.setAttribute('width', w); scrib.setAttribute('height', 8); scrib.setAttribute('viewBox', `0 0 ${w} 8`);
    path.setAttribute('d', scribble(w, rnd));
    const len = path.getTotalLength ? path.getTotalLength() : 0;
    path.style.transition = 'none'; path.style.strokeDasharray = len; path.style.strokeDashoffset = len;
    if (path.getBoundingClientRect) path.getBoundingClientRect();   // commit the start, then draw
    path.style.transition = 'stroke-dashoffset .45s cubic-bezier(.4,.1,.3,1)'; path.style.strokeDashoffset = 0;
    scrib.classList.add('on');
  }
  on(tab.etudes, 'pointerenter', mouse(() => { overE = true; boil(400); underline(); }));
  on(tab.etudes, 'pointerleave', () => { overE = false; if (scrib) scrib.classList.remove('on'); });

  // ---- Metta Corpse: the name trembles, ash falls off it ----
  let flakes = [], fw = 0, fh = 0, last = 0, running = false, gen = 0, rafId = null, overM = false, mT = null, shakeT = null;
  function size() {
    const w = bar.clientWidth || 0, h = (bar.offsetHeight || 0) + 70;
    if (w === fw && h === fh) return;
    fw = w; fh = h;
    canvas.width = Math.round(w * dpr); canvas.height = Math.round(h * dpr);
    canvas.style.width = `${w}px`; canvas.style.height = `${h}px`;
  }
  function frame(ts) {
    const dt = Math.min(0.05, last ? (ts - last) / 1000 : 0.016);   // a long gap is one short step, not a jump
    last = ts;
    size();
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    g.clearRect(0, 0, fw, fh);
    flakes = flakes.filter((f) => {
      stepFlake(f, dt, 0);
      if (f.age >= f.life || f.y > fh + 12) return false;
      drawFlake(g, f, ASH, f.a * Math.min(1, (f.life - f.age) / FLAKE_FADE_OUT, f.age / FLAKE_FADE_IN));
      return true;
    });
  }
  function startLoop() {
    const mine = ++gen;
    running = true; last = 0;
    const tick = (ts) => {
      if (mine !== gen || dead) return;
      frame(ts);
      if (flakes.length && !doc.hidden) rafId = raf(tick);
      else { running = false; if (!flakes.length) g.clearRect(0, 0, fw, fh); }
    };
    rafId = raf(tick);
  }
  function shed(n) {
    if (doc.hidden || !g || !bar || !canvas || !ttM || !shown(tab.metta)) return;
    const r = ttM.getBoundingClientRect(), b = bar.getBoundingClientRect();
    for (let i = 0; i < n; i++) {
      const f = newFlake(rnd, { x: r.left - b.left + rnd(0, r.width), y: r.top - b.top + rnd(r.height * 0.5, r.height * 0.85) });
      f.vx = rnd(-6, 6); f.vy = rnd(2, 8); f.g = 16;                       // it comes off the letters and falls
      f.vr = rnd(-3, 3); f.vf = rnd(1, 3); f.sw = 1000 / 320; f.amp = 5;   // quicker than the background ash, like the prototype's tab flakes
      f.s = rnd(1.4, 2.5); f.a = rnd(0.65, 0.95); f.life = rnd(1.6, 2.6);
      flakes.push(f);
    }
    if (!running && !doc.hidden) startLoop();
  }
  const shedBeat = () => { mT = timers.set(() => { mT = null; if (overM) { shed(3); shedBeat(); } }, 120); };
  on(tab.metta, 'pointerenter', mouse(() => {
    overM = true;
    if (ttM) ttM.classList.add('shake');
    shed(4);
    timers.clear(mT); shedBeat();
  }));
  on(tab.metta, 'pointerleave', () => {
    overM = false; timers.clear(mT); mT = null;
    if (ttM) ttM.classList.remove('shake');
  });

  // ---- the lure ----
  let lureT = null;
  const act = {
    sxm: () => twitch(),
    etudes: () => boil(900),
    metta: () => {
      if (ttM) { ttM.classList.add('shake'); timers.clear(shakeT); shakeT = timers.set(() => { shakeT = null; if (!overM) ttM.classList.remove('shake'); }, 1100); }
      shed(6);
    },
  };
  function scheduleLure() { timers.clear(lureT); lureT = timers.set(lureTick, lureDelay(rnd)); }
  function lureTick() {
    lureT = null;
    if (dead || doc.hidden) return;   // the visibility handler starts it again
    if (!booting()) {
      const open = TABS.find((p) => tab[p] && tab[p].classList.contains('on')) || null;
      const pick = lurePick(TABS.filter((p) => tab[p]), open, (p) => shown(tab[p]), rnd);
      if (pick) act[pick]();
    }
    scheduleLure();
  }

  // the pointer may still rest on a tab when the page is hidden (no pointerleave comes): the effects end there
  function rest() {
    overM = overE = false;
    timers.clear(mT); mT = null; timers.clear(boilT); boilT = null; beats = 0; timers.clear(shakeT); shakeT = null;
    if (ttM) ttM.classList.remove('shake');
    if (ttE) ttE.classList.remove('boil');
    if (scrib) scrib.classList.remove('on');
  }

  // a hidden browser tab: the lure and the flakes stand; coming back starts a fresh delay, no catching up
  const onVisibility = () => {
    if (dead) return;
    if (doc.hidden) {
      timers.clear(lureT); lureT = null;
      rest();
      gen++; running = false; if (rafId !== null && caf) caf(rafId); rafId = null;
    } else {
      scheduleLure();
      if (flakes.length) startLoop();
    }
  };
  doc.addEventListener('visibilitychange', onVisibility);
  off.push(() => doc.removeEventListener('visibilitychange', onVisibility));
  if (!doc.hidden) scheduleLure();

  return {
    stop() {
      if (dead) return;
      dead = true;
      off.forEach((fn) => fn());
      for (const id of [lureT, twT, boilT, mT, shakeT]) timers.clear(id);
      lureT = twT = boilT = mT = shakeT = null;
      gen++; running = false; if (rafId !== null && caf) caf(rafId); rafId = null;
      if (tab.sxm) tab.sxm.classList.remove('tw');
      if (ttE) ttE.classList.remove('boil');
      if (ttM) ttM.classList.remove('shake');
      if (scrib) scrib.classList.remove('on');
      flakes = [];
      if (g) g.clearRect(0, 0, fw, fh);
    },
    state: () => ({ flakes: flakes.length, boiling: boilT !== null }),
    flakesForTest: () => flakes,
  };
}
