// The «Études» title, written by hand: an SVG over the h1 shows the real Reenie Beanie letters through a mask that the
// pen draws stroke by stroke, then a hatched shadow sweeps in under the word. It holds 4 s, the shadow goes and the
// strokes run back, and it is written again, round and round, only while the tab is open and the heading is on screen.
// All of the timing is in titleAt(t), a pure function of the time; mountPen only feeds it the clock and draws.
//
// The strokes are the letters' centre lines (the prototype's block «the Études title, written by hand»): the title in
// Reenie Beanie at 400 px, thinned to a one-pixel skeleton, traced, simplified and put in writing order — the E, its
// middle arm, the t's stem, the u, the d's bowl and stem, e, s, and only then the t's bar and the accent. The mask
// widths (26–40 of 400) leave no ink out, so the last frame is the static title exactly.

const NS = 'http://www.w3.org/2000/svg';

// [mask width, x y x y …] in the text's units: 400 = 1 em, the origin on the baseline at the left
export const STROKES = [
  [30, [124, -208, 85, -199, 70, -191, 51, -172, 40, -170, 52, -167, 50, -158, 39, -133, 34, -116, 34, -99, 28, -93, 16, -92, 28, -80, 28, -54, 33, -38, 41, -25, 56, -13, 71, -9, 91, -9, 100, -11, 113, -17, 126, -30, 127, -37]],
  [26, [34, -99, 51, -102, 105, -130, 126, -139]],
  [26, [186, -225, 187, -212, 193, -188, 198, -156, 201, -151, 201, -149, 203, -147, 204, -135, 218, -85, 223, -44]],
  [28, [300, -113, 308, -81, 315, -63, 323, -51, 329, -49, 335, -49, 340, -51, 345, -56, 349, -64, 358, -71, 361, -110, 360, -122]],
  [28, [360, -122, 361, -110, 358, -71, 363, -68, 374, -57, 382, -55, 399, -58, 413, -66]],
  [34, [521, -92, 507, -98, 493, -113, 485, -119, 475, -122, 464, -121, 458, -116, 454, -110, 450, -99, 449, -76, 452, -60, 459, -49, 468, -41, 484, -37, 505, -39, 520, -46, 527, -47, 534, -53]],
  [40, [494, -276, 498, -263, 502, -223, 507, -200, 516, -140, 522, -115, 524, -95, 522, -92, 532, -66, 534, -53, 538, -49, 540, -42]],
  [26, [623, -96, 644, -108, 652, -116, 654, -123, 652, -133, 647, -138, 635, -142, 626, -142, 620, -139, 610, -129, 601, -113, 597, -102, 594, -87, 595, -61, 598, -51, 604, -40, 616, -28, 626, -23, 635, -21, 653, -22, 669, -27, 680, -33, 688, -40]],
  [26, [799, -130, 784, -134, 763, -133, 755, -130, 749, -124, 745, -115, 746, -103, 749, -95, 758, -86, 794, -65, 797, -62, 800, -54, 798, -47, 794, -43, 784, -38, 764, -34, 740, -33, 735, -35]],
  [26, [113, -104, 167, -136, 185, -145, 198, -147, 201, -149, 201, -151, 205, -155, 213, -156, 225, -161, 263, -181]],
  [26, [120, -267, 111, -257, 86, -236, 81, -233, 75, -234]],
];

const SPEED = 1700;   // units a second
export const HATCH_V = 0.15;   // the shade sweep is heard at this much of a pen's speed (at full it drowned the tab)
export const HATCH = 0.8, HOLD = 4, GAP_ENTER = 0.25, GAP_AGAIN = 0.6, REWIND_H = 0.25;

// a polyline: its points and the length along it at each point
export function penLine(flat) {
  const p = [], L = [0];
  for (let i = 0; i < flat.length; i += 2) p.push([flat[i], flat[i + 1]]);
  for (let i = 1; i < p.length; i++) L.push(L[i - 1] + Math.hypot(p[i][0] - p[i - 1][0], p[i][1] - p[i - 1][1]));
  return { p, L, len: L[L.length - 1] };
}

// path data for the first `len` units of a line
export function partPath(l, len) {
  if (len <= 0) return '';
  const p = l.p;
  let d = `M${p[0][0]} ${p[0][1]}`, i;
  for (i = 1; i < p.length && l.L[i] <= len; i++) d += `L${p[i][0]} ${p[i][1]}`;
  if (i < p.length) {
    const k = (len - l.L[i - 1]) / (l.L[i] - l.L[i - 1]);
    d += `L${(p[i - 1][0] + k * (p[i][0] - p[i - 1][0])).toFixed(1)} ${(p[i - 1][1] + k * (p[i][1] - p[i - 1][1])).toFixed(1)}`;
  }
  return d;
}

// the point `len` units along a line
function pointAt(l, len) {
  const p = l.p;
  let i = 1;
  while (i < p.length - 1 && l.L[i] < len) i++;
  const seg = l.L[i] - l.L[i - 1], k = seg > 0 ? Math.min(1, Math.max(0, (len - l.L[i - 1]) / seg)) : 0;
  return { x: p[i - 1][0] + k * (p[i][0] - p[i - 1][0]), y: p[i - 1][1] + k * (p[i][1] - p[i - 1][1]) };
}

// the pen speeds up and slows down in each stroke; ease′ gives its speed
export const ease = (u) => 0.55 * u + 0.45 * (0.5 - 0.5 * Math.cos(Math.PI * u));
const easeV = (u) => 0.55 + 0.45 * 0.5 * Math.PI * Math.sin(Math.PI * u);

const LINES = STROKES.map((s) => penLine(s[1]));

// when each stroke starts and how long it takes: the first at 0.12 s, a lift between strokes that grows with the
// jump, and a breath before the afterthoughts (the t's bar, stroke 9)
export function timeline() {
  let T = 0.12;
  const strokes = LINES.map((l, i) => {
    if (i) {
      const a = LINES[i - 1].p[LINES[i - 1].p.length - 1], b = l.p[0];
      T += 0.06 + Math.hypot(b[0] - a[0], b[1] - a[1]) / 4000 + (i === 9 ? 0.22 : 0);
    }
    const s = { t0: T, dur: Math.max(0.1, l.len / SPEED), len: l.len };
    T += s.dur;
    return s;
  });
  return { strokes, WRITE: T };
}

// the sweep that lays the hatched shadow: a scrub left to right over the whole word (the prototype's scrub(9, 62))
function rng(seed) { return () => { seed = seed * 16807 % 2147483647; return (seed - 1) / 2147483646; }; }
function scrub(seed, step) {
  const r = rng(seed), flat = [];
  let x = -40, up = false;
  while (x < 880) { flat.push(x + (up ? 34 : 0) + (r() - 0.5) * 12, (up ? -310 : 34) + (r() - 0.5) * 30); x += step * (0.8 + r() * 0.4); up = !up; }
  return penLine(flat);
}
const SWEEP = scrub(9, 62);

const TL = timeline();
// the first hold begins here; a title that comes back on screen goes on from it, whole
export const HOLD_AT = GAP_ENTER + TL.WRITE + HATCH;

// the pen at `wt` seconds of writing: on a stroke, or lifted (null) before, between and after them
function writing(wt, tl) {
  for (let i = 0; i < tl.strokes.length; i++) {
    const s = tl.strokes[i], u = (wt - s.t0) / s.dur;
    if (u >= 0 && u < 1) return { pen: pointAt(LINES[i], ease(u) * s.len), v: s.len * easeV(u) / s.dur };
  }
  return { pen: null, v: 0 };
}

// The title at t seconds since it began: the phase, the seconds written (Infinity: the word whole, no mask), the
// shadow 0…1, the pen's tip in the text's units (null when lifted or resting) and its speed `v` in units a second.
// Enter: gap 0.25, write, shadow 0.8, hold 4. Then round and round from the hold: hold, rewind (the shadow goes in
// 0.25 s, then the strokes run back in WRITE / 2.2), gap 0.6, write, shadow.
export function titleAt(t, tl = TL) {
  const W = tl.WRITE, R = W / 2.2;
  const gap = () => ({ phase: 'gap', wt: 0, h: 0, pen: null, v: 0 });
  const write = (s) => ({ phase: 'write', wt: s, h: 0, ...writing(s, tl) });
  const hatch = (u) => ({ phase: 'hatch', wt: W, h: u, pen: pointAt(SWEEP, u * SWEEP.len), v: SPEED * HATCH_V });   // the sweep rustles softly, at a set speed, not its mask's
  if (t < GAP_ENTER) return gap();
  if (t < GAP_ENTER + W) return write(t - GAP_ENTER);
  const holdAt = GAP_ENTER + W + HATCH;
  if (t < holdAt) return hatch((t - GAP_ENTER - W) / HATCH);
  let s = (t - holdAt) % (HOLD + REWIND_H + R + GAP_AGAIN + W + HATCH);
  if (s < HOLD) return { phase: 'hold', wt: Infinity, h: 1, pen: null, v: 0 };
  s -= HOLD;
  if (s < REWIND_H) {
    const h = Math.max(0, 1 - s / REWIND_H);
    return { phase: 'rewind', wt: Infinity, h, pen: pointAt(SWEEP, h * SWEEP.len), v: SPEED * W / R };   // as fast as the strokes running back after it
  }
  s -= REWIND_H;
  if (s < R) {
    const wt = W * (1 - s / R), w = writing(wt, tl);
    return { phase: 'rewind', wt, h: 0, pen: w.pen, v: w.v * W / R };
  }
  s -= R;
  if (s < GAP_AGAIN) return gap();
  s -= GAP_AGAIN;
  if (s < W) return write(s);
  return hatch(Math.min(1, (s - W) / HATCH));
}

const FONT = '400 100px "Reenie Beanie"';

// Puts the pen on the h1's .et-pen. It writes only once Reenie Beanie is loaded and confirmed (until then, or if it
// never comes, the SVG stays hidden and the plain heading shows), not under html.boot, not on a hidden tab, not with
// the heading off screen, never with reduced motion (the word stands whole with its shadow). Stopped, the word is
// whole; back on screen it goes on from the hold, so there is no empty frame. onPen(kind, px/s, dt) gets the tip's
// speed each frame: 'rub' while it runs back, 'lead' otherwise, 0 when it is lifted or stops.
export function mountPen(h1, { doc, win, now, raf, caf, reduced = false, onPen } = {}) {
  const w = h1 && h1.querySelector && h1.querySelector('.et-w');
  const svg = w && w.querySelector('.et-pen');
  const ms = svg && svg.querySelector('.et-ms'), sw = svg && svg.querySelector('.et-sw');
  if (!ms || !sw || !doc) return { stop() {} };
  now = now || (() => win.performance.now());
  raf = raf || ((f) => win.requestAnimationFrame(f));
  caf = caf || ((i) => win.cancelAnimationFrame(i));
  const html = doc.documentElement;
  const full = LINES.map((l) => partPath(l, l.len));
  const els = STROKES.map(([width]) => {
    const e = doc.createElementNS(NS, 'path');
    e.setAttribute('stroke-width', width);
    ms.appendChild(e);
    return e;
  });
  const IO = win && win.IntersectionObserver;
  let alive = true, ok = false, seen = !IO, frame = 0, base = null, last = null, scale = 0, loud = false;
  const off = [];

  // a path's data is written only when it changes (in the hold, and for every finished stroke, it does not)
  const said = new Map();
  const put = (e, d) => { if (said.get(e) !== d) { said.set(e, d); e.setAttribute('d', d); } };
  function draw(wt, h) {
    const on = wt !== Infinity;
    svg.classList.toggle('writing', on);
    if (on) {
      TL.strokes.forEach((s, i) => {
        const u = (wt - s.t0) / s.dur;
        put(els[i], u >= 1 ? full[i] : u <= 0 ? '' : partPath(LINES[i], ease(u) * s.len));
      });
    }
    put(sw, partPath(SWEEP, Math.min(1, h) * SWEEP.len));
  }
  // waiting: before the first run (and it will write) the empty start frame, so there is no whole word to vanish; after a run, or
  // under reduced motion, the word stands whole
  function rest() {
    if (base === null && !reduced) { const r = titleAt(0); draw(r.wt, r.h); } else draw(Infinity, 1);
  }
  const tell = (kind, v, dt) => { loud = v > 0; if (onPen) onPen(kind, v, dt); };
  function frameAt(t) {
    const r = titleAt((t - base) / 1000);
    draw(r.wt, r.h);
    const dt = last === null ? 0 : (t - last) / 1000;
    last = t;
    tell(r.phase === 'rewind' ? 'rub' : 'lead', r.v * scale, dt);
  }
  // the tip's speed in px: units × font size / 400, measured again on a resize (a phone turned across 700 px)
  function measure() {
    const cs = win && win.getComputedStyle ? win.getComputedStyle(h1) : null;
    const size = cs ? parseFloat(cs.fontSize) : 0;
    scale = size > 0 ? size / 400 : 0;
  }
  const running = () => alive && ok && !reduced && !html.classList.contains('boot') && !doc.hidden && seen;
  function tick() {
    frame = 0;
    if (!running()) return;
    frameAt(now());
    frame = raf(tick);
  }
  function sync() {
    if (!alive) return;
    if (running()) {
      if (frame) return;
      measure();
      const t = now();
      base = base === null ? t : t - HOLD_AT * 1000;   // the first time from nothing, after a pause from the hold
      last = null;
      frameAt(t);
      frame = raf(tick);
    } else {
      if (frame) { caf(frame); frame = 0; }
      rest();
      if (loud) tell('lead', 0, 0);
    }
  }
  const on = (target, type, fn) => { target.addEventListener(type, fn); off.push(() => target.removeEventListener(type, fn)); };
  on(doc, 'visibilitychange', sync);
  on(doc, 'bootend', sync);
  if (win && win.addEventListener) on(win, 'resize', () => { if (frame) measure(); });
  if (IO) {
    const io = new IO((entries) => { for (const e of entries) seen = e.isIntersecting; sync(); });
    io.observe(h1);
    off.push(() => io.disconnect());
  }
  rest();
  const fonts = doc.fonts;
  if (fonts && fonts.load) {
    fonts.load(FONT).then((faces) => {
      if (!alive || !faces || !faces.length || !fonts.check(FONT)) return;
      ok = true;
      w.classList.add('ok');
      sync();
    }, () => {});
  }

  return {
    stop() {
      if (!alive) return;
      alive = false;
      if (frame) { caf(frame); frame = 0; }
      for (const f of off) f();
      off.length = 0;
      for (const e of els) e.remove();
      w.classList.remove('ok');
      svg.classList.remove('writing');
      sw.removeAttribute('d');
      if (loud) tell('lead', 0, 0);
    },
  };
}
