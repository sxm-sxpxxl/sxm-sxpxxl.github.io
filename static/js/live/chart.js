// The SXM Tools background: four live lines that scroll left, a snapping crosshair, a dashed grid over the whole tab.
// A point that leaves on the left comes back as a runner along a grid row below the chart and lands on the right edge.
// The model (chartModel, advance, snap, ...) is pure and takes time and randomness as arguments; chartScene draws it.

export const STEP = 30;      // px between points
export const SCROLL = 15;    // px/s
export const FLY = 0.38;     // s a point takes to fly off the left edge or in from the right one
export const RUN = 320;      // px/s of a runner on the prototype's 1100 px stage
export const REF_W = 1100;
// a runner's trip across the stage takes the same time on any width (3.5 s, as in the prototype), so a point that
// left on the left rejoins on the right at the same rhythm: about two points of a series are in flight at once
export const TRIP = (REF_W + 20) / RUN;
export const runSpeed = (W) => (W + 20) / TRIP;
export const FADE = 110;     // px over which the lines fade before the products
export const TOP_FADE = 40;  // px over which the lines fade in below the header
export const GRID = 80;
export const COLS = ['or', 'cy', 'pu', 'pk'];
export const PALETTE = {
  dark: { ink: '238,240,245', or: '251,125,34', cy: '40,213,228', pu: '173,114,242', pk: '242,107,183', gold: '243,209,75',
    grid: .045, line: .17, dot: .24, tag: 'rgba(19,20,23,.8)' },
};

export const sy = (s, v) => s.base + v * 2.4;

// where each line sits vertically: spread over the chart area, from 70 px under the header (m.ceiling) to 140 px above the limit
export function layout(m) {
  const first = Math.max(120, (m.ceiling || 0) + 70);
  const gap = Math.max(60, m.lim - 140 - first) / 3;
  m.series.forEach((s, k) => { s.base = first + k * gap; });
}

export function chartModel(W, lim, rnd, H = lim, ceiling = 0) {
  const n = Math.max(2, Math.ceil((W - 2 * STEP) / STEP) + 1);
  const m = { W, H, lim, ceiling, step: STEP, m: 2 * STEP, off: 0, runners: [], follow: { x: W * 0.6, y: 300 }, best: null, aimed: false };
  m.series = COLS.map((c) => {
    let v = 0;
    const ys = [];
    for (let i = 0; i < n; i++) { v = v * 0.92 + rnd(-14, 14); ys.push(v); }
    return { c, base: 0, v, ys, arr: null, dep: null };
  });
  layout(m);
  return m;
}

function sendRunner(m, s, val, rnd) {
  const r0 = Math.ceil((m.lim + 120) / GRID), r1 = Math.floor((m.H - 20) / GRID);
  const row = (r1 > r0 ? Math.floor(rnd(r0, r1 + 1)) : r0) * GRID;
  m.runners.push({ s, val, x: -10, y: row, done: false });
}

function moveRunners(m, dt) {
  m.runners = m.runners.filter((r) => {
    r.x += runSpeed(m.W) * dt;
    if (!r.done && r.x > m.W + 10) { r.done = true; r.s.ys.push(r.val); r.s.arr = { t: 0 }; }
    return r.x - 110 < m.W;
  });
}

export function advance(m, dt, rnd) {
  m.off += dt * SCROLL;
  // the leftmost point leaves while still on screen and flies off on its own
  while (m.off >= STEP) {
    m.off -= STEP;
    for (const s of m.series) {
      s.dep = { x0: m.m - STEP, y: sy(s, s.ys[0]), t: 0 };
      s.v = s.v * 0.92 + rnd(-14, 14);
      s.ys.shift();
      sendRunner(m, s, s.v, rnd);
    }
  }
  moveRunners(m, dt);
  layout(m);
  for (const s of m.series) {
    if (s.arr) { s.arr.t += dt; if (s.arr.t >= FLY) s.arr = null; }
    if (s.dep) { s.dep.t += dt; if (s.dep.t >= FLY) s.dep = null; }
  }
}

export function ptX(m, s, i) {
  let x = i * m.step - m.off + m.m;
  if (s.arr && i === s.ys.length - 1) {   // arriving: flies in from beyond the right edge, slowing down
    const k = Math.min(1, s.arr.t / FLY), e = 1 - Math.pow(1 - k, 3);
    x = (m.W + 40) + (x - (m.W + 40)) * e;
  }
  return x;
}

// the nearest point of any line to the target (without a mouse: of the first line only)
export function snap(m, tx, ty, auto) {
  let best = null, bd = Infinity;
  const first = m.series[0];
  for (const s of m.series) {
    const n = s.ys.length - (s.arr ? 1 : 0);   // a point still flying in is not a target yet
    let i = Math.round((tx + m.off - m.m) / m.step);
    i = Math.max(0, Math.min(n - 1, i));
    for (let k = i - 1; k <= i + 1; k++) {
      if (k < 0 || k >= n) continue;
      const x = k * m.step - m.off + m.m, y = sy(s, s.ys[k]);
      const d = (x - tx) * (x - tx) + (auto && s !== first ? 1e9 : (y - ty) * (y - ty));
      if (d < bd) { bd = d; best = { x, y, s }; }
    }
  }
  return best;
}

export const autoTarget = (t, W) => ({ x: W * (0.55 + 0.3 * Math.sin(t * 0.12)) });

// auto: no mouse, no mouse move for 3 s, or the mouse is below the chart
export const isAuto = (p, lim) => !p || !(p.idle <= 3) || p.y > lim;

export function crossLabel(x, y, W, lim) {
  return {
    vx: Math.max(0, x / W * 24).toFixed(2),
    vy: Math.max(0, (1 - y / Math.max(lim, 1)) * 30).toFixed(2),
  };
}

// the mouse over the window (touch does not move the crosshair). pointer() → { x, y, idle } relative to the page
// container, idle in seconds, or null when there is no mouse
export function trackPointer(target, now, origin = () => ({ left: 0, top: 0 })) {
  let at = null;
  const move = (e) => { if (e.pointerType === 'mouse') at = { cx: e.clientX, cy: e.clientY, t: now() }; };
  const out = (e) => { if (e.pointerType === 'mouse' && !e.relatedTarget) at = null; };
  target.addEventListener('pointermove', move);
  target.addEventListener('pointerout', out);
  return {
    pointer() {
      if (!at) return null;
      const o = origin();
      return { x: at.cx - o.left, y: at.cy - o.top, idle: (now() - at.t) / 1000 };
    },
    stop() { target.removeEventListener('pointermove', move); target.removeEventListener('pointerout', out); },
  };
}

export function chartScene({ limit, ceiling, pointer, palette = PALETTE.dark }) {
  let m = null, rnd = null;
  const limitFor = (H) => { const v = limit ? limit() : null; return Number.isFinite(v) ? Math.max(0, Math.min(H, v)) : H; };

  const ceilingFor = (lim) => { const v = ceiling ? ceiling() : null; return Number.isFinite(v) ? Math.max(0, Math.min(lim, v)) : 0; };

  function aim(t, dt) {
    const p = pointer ? pointer() : null;
    const auto = isAuto(p, m.lim);
    const tx = auto ? autoTarget(t, m.W).x : p.x, ty = auto ? sy(m.series[0], 0) : p.y;
    const best = snap(m, tx, ty, auto);
    m.best = best;
    if (!best) return;
    if (dt === null) { m.follow.x = best.x; m.follow.y = best.y; return; }   // a still frame: no easing to wait for
    const k = 1 - Math.pow(0.0005, dt);
    m.follow.x += (best.x - m.follow.x) * k;
    m.follow.y += (best.y - m.follow.y) * k;
  }

  function flyer(g, c, x, y, tail) {   // a moving point with a fading tail to its right
    const gr = g.createLinearGradient(x, y, x + tail, y);
    gr.addColorStop(0, `rgba(${palette[c]},.6)`); gr.addColorStop(1, `rgba(${palette[c]},0)`);
    g.strokeStyle = gr; g.lineWidth = 1.6; g.beginPath(); g.moveTo(x, y); g.lineTo(x + tail, y); g.stroke();
    g.fillStyle = `rgba(${palette[c]},.75)`; g.beginPath(); g.arc(x, y, 2.4, 0, 6.283); g.fill();
  }
  function tag(g, text, x, y) {
    const w = g.measureText(text).width + 12;
    x = Math.max(0, Math.min(m.W - w, x)); y = Math.max(0, Math.min(m.H - 21, y));   // inside the canvas
    g.fillStyle = palette.tag; g.fillRect(x, y, w, 21);
    g.fillStyle = `rgba(${palette.gold},.95)`; g.fillText(text, x + 6, y + 15);
  }
  function lines(g) {
    const p = palette;
    for (const s of m.series) {
      // the line only connects points that are in place: an arriving point joins once it has landed,
      // a departing point is unhooked at once and flies off on its own
      const n = s.ys.length - (s.arr ? 1 : 0);
      g.beginPath();
      for (let i = 0; i < n; i++) { const x = ptX(m, s, i), y = sy(s, s.ys[i]); if (i) g.lineTo(x, y); else g.moveTo(x, y); }
      g.strokeStyle = `rgba(${p[s.c]},${p.line})`; g.lineWidth = 1.6; g.stroke();
      g.fillStyle = `rgba(${p[s.c]},${p.dot})`;
      for (let j = 0; j < n; j++) { g.beginPath(); g.arc(ptX(m, s, j), sy(s, s.ys[j]), 2.2, 0, 6.283); g.fill(); }
      if (s.arr) {   // flying in from the right: the tail shrinks as it slows down
        const li = s.ys.length - 1;
        flyer(g, s.c, ptX(m, s, li), sy(s, s.ys[li]), 70 * (1 - Math.min(1, s.arr.t / FLY)));
      }
      if (s.dep) {   // flying off to the left: the tail grows as it speeds up
        const kd = s.dep.t / FLY;
        flyer(g, s.c, s.dep.x0 - (s.dep.x0 + 60) * kd * kd, s.dep.y, 20 + 60 * kd);
      }
    }
    const best = m.best;
    if (!best) return;
    const f = m.follow, lim = m.lim;
    g.save(); g.setLineDash([4, 5]); g.lineWidth = 1; g.strokeStyle = `rgba(${p.gold},.55)`;
    g.beginPath(); g.moveTo(0, f.y); g.lineTo(f.x, f.y); g.stroke();
    g.beginPath(); g.moveTo(f.x, f.y); g.lineTo(f.x, lim); g.stroke();
    g.restore();
    g.lineWidth = 2; g.strokeStyle = `rgba(${p.gold},.9)`; g.beginPath(); g.arc(f.x, f.y, 8, 0, 6.283); g.stroke();
    g.fillStyle = `rgba(${p[best.s.c]},.9)`; g.beginPath(); g.arc(f.x, f.y, 3, 0, 6.283); g.fill();
    const { vx, vy } = crossLabel(f.x, f.y, m.W, lim);
    g.font = '500 13px "JetBrains Mono", monospace';
    tag(g, `( ${vx}, ${vy} )`, f.x + 14, f.y - 26);
    tag(g, vy, 6, f.y - 11);
  }

  return {
    init(W, H, r) {
      rnd = r;
      const lim = limitFor(H);
      m = chartModel(W, lim, r, H, ceilingFor(lim));
    },
    step(dt, t) {
      m.lim = limitFor(m.H); m.ceiling = ceilingFor(m.lim);
      advance(m, dt, rnd);
      aim(t, dt);
      m.aimed = true;
    },
    draw(g, W, H) {
      const p = palette;
      m.W = W; m.H = H; m.lim = limitFor(H); m.ceiling = ceilingFor(m.lim);
      layout(m);
      if (!m.aimed) aim(0, null);   // reduced motion: one still frame, the crosshair already on its point
      const lim = m.lim, top = m.ceiling;
      // 1. lines and the crosshair live above the products and fade out towards them
      g.save(); g.beginPath(); g.rect(0, top, W, lim - top); g.clip();
      lines(g);
      g.restore();
      g.save(); g.globalCompositeOperation = 'destination-out';
      const fade = g.createLinearGradient(0, lim - FADE, 0, lim);
      fade.addColorStop(0, 'rgba(0,0,0,0)'); fade.addColorStop(1, 'rgba(0,0,0,1)');
      g.fillStyle = fade; g.fillRect(0, lim - FADE, W, FADE); g.restore();
      if (top > 0) {   // under the header the lines come in softly: nothing above it (the clip), a fade below it
        g.save(); g.globalCompositeOperation = 'destination-out';
        const rise = g.createLinearGradient(0, top, 0, top + TOP_FADE);
        rise.addColorStop(0, 'rgba(0,0,0,1)'); rise.addColorStop(1, 'rgba(0,0,0,0)');
        g.fillStyle = rise; g.fillRect(0, top, W, TOP_FADE); g.restore();
      }
      // 2. one grid across the whole page
      g.save(); g.setLineDash([3, 6]); g.lineWidth = 1; g.strokeStyle = `rgba(${p.ink},${p.grid})`;
      for (let x = GRID; x < W; x += GRID) { g.beginPath(); g.moveTo(x + .5, 0); g.lineTo(x + .5, H); g.stroke(); }
      for (let y = GRID; y < H; y += GRID) { g.beginPath(); g.moveTo(0, y + .5); g.lineTo(W, y + .5); g.stroke(); }
      g.restore();
      // 3. runners hurry along the grid below the chart
      if (H > lim + 40) {
        for (const r of m.runners) {
          const x1 = r.x - 110, x2 = r.x, y = r.y + .5, c = p[r.s.c];
          const gr = g.createLinearGradient(x1, y, x2, y);
          gr.addColorStop(0, `rgba(${c},0)`); gr.addColorStop(1, `rgba(${c},.6)`);
          g.strokeStyle = gr; g.lineWidth = 1.6; g.beginPath(); g.moveTo(x1, y); g.lineTo(x2, y); g.stroke();
          if (!r.done) { g.fillStyle = `rgba(${c},.95)`; g.beginPath(); g.arc(x2, y, 2.4, 0, 6.283); g.fill(); }
        }
      }
    },
  };
}
