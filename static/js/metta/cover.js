// The ash on the Metta Corpse games' text, as a model without DOM (the driver is cover-dom.js). Over each game lies
// a pile: its big letters (LoST, AB) where the old CSS letters stood, and a fine dust over the title and lines,
// thicker in the middle, in uneven patches, thinning out past the text. A hand pushes grains off; 10 s after their
// last push they settle back over ~3 s. How much ash lies on each 6 px cell masks the text drawn under it; a game
// whose text is wiped opens. Coordinates are in the ash canvas's box. `rnd(a, b)` is a number in [a, b).
//
// Cache marks for the driver (it drains them each frame): a grain leaving home adds its home box `s + 2` to `m.out`
// and grows `m.dirty` (the merged box, or null) to cover it; a grain back home is pushed to `m.in`; `m.stale` is set
// on any leaving and tells the driver to redraw the cache whole once nothing moves (then it sets it false).

const PAD = 26, C = 6, LS = 4, OPEN_AT = 0.85, MAXV = 900;
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const lieFl = (lie) => Math.acos(Math.min(1, (lie - 0.2) / 0.8));

// a flake of the pile: lying still at home, tumbling when swept
function pileGrain(rnd, X, Y, s, a, b, cell, wt) {
  const n = 5 + Math.floor(rnd(0, 3)), pts = [];
  for (let i = 0; i < n; i++) {
    const an = (i + rnd(-0.3, 0.3)) / n * 6.283, rr = rnd(0.5, 1);
    pts.push(Math.cos(an) * rr, Math.sin(an) * rr * rnd(0.55, 0.9));
  }
  const lie = rnd(0.55, 1), rot = rnd(0, 6.28);
  return { b, cell, wt, hx: X, hy: Y, x: X, y: Y, vx: 0, vy: 0, t: 99, home: true, w: rnd(0.55, 1.45), ph: rnd(0, 6.28),
    a, s, pts, rot0: rot, rot, vr: rnd(-3, 3), lie, fl: lieFl(lie), vf: rnd(1, 3) };
}

// layout: [{ x, y, w, h, letter: { text, x, y, size, font, ls }, runs: [{ s, x, y, font, size, color, ls }] }]
// raster.letter(letter) → { w, h, alpha, ox, oy }: one alpha byte per pixel, row by row; (ox, oy) is where letter.x,
//   letter.y stands on it.
// raster.text(field) → { w, h, alpha, scale }: the alpha of the field's runs, `scale` canvas pixels per CSS pixel;
//   field = { x, y, w, h, runs } (the block's box, the text ± 26).
export function buildCover(layout, { rnd, raster }) {
  const frags = [], blocks = [];
  layout.forEach((bl, bi) => {
    const w = Math.ceil(bl.w + 2 * PAD), h = Math.ceil(bl.h + 2 * PAD), ox = bl.x - PAD, oy = bl.y - PAD;
    const gw = Math.ceil(w / C), gh = Math.ceil(h / C), wsum = new Float32Array(gw * gh);
    const add = (X, Y, sz, a, wt) => {
      const gx = Math.floor((X - ox) / C), gy = Math.floor((Y - oy) / C);
      const cell = gx >= 0 && gy >= 0 && gx < gw && gy < gh ? gy * gw + gx : -1;
      if (cell >= 0) wsum[cell] += wt;
      frags.push(pileGrain(rnd, X, Y, sz, a, bi, cell, wt));
    };
    // the big letters, where the old CSS letters stood: a grain on each 4 px cell with ink
    const l = bl.letter, lr = raster.letter(l);
    for (let cy = 0; cy < lr.h; cy += LS) for (let cx = 0; cx < lr.w; cx += LS) {
      let sum = 0;
      for (let yy = cy; yy < Math.min(lr.h, cy + LS); yy++) for (let xx = cx; xx < Math.min(lr.w, cx + LS); xx++) sum += lr.alpha[yy * lr.w + xx];
      const cov = sum / (LS * LS * 255);
      if (cov < 0.3) continue;
      add(l.x + cx - lr.ox + LS / 2 + rnd(-1, 1), l.y + cy - lr.oy + LS / 2 + rnd(-1, 1), rnd(1.8, 2.8),
        0.5 * Math.min(1, cov) * rnd(0.5, 1.15), 1);
    }
    // the dust over the title and lines
    const s1 = rnd(0, 6.28), s2 = rnd(0, 6.28), s3 = rnd(0, 6.28);
    for (let yy = 0; yy < h; yy += 4) for (let xx = 0; xx < w; xx += 4) {
      const ex = Math.max(PAD - xx, 0, xx - (w - PAD)), ey = Math.max(PAD - yy, 0, yy - (h - PAD));
      const fall = Math.max(0, 1 - Math.sqrt(ex * ex + ey * ey) / PAD);
      const u = xx / w * 2 - 1, v = yy / h * 2 - 1, mid = Math.max(0, 1 - u * u) * Math.max(0, 1 - v * v);
      const patch = clamp(0.5 + 0.5 * Math.sin(xx * 0.045 + s1) * Math.sin(yy * 0.07 + s2) + 0.25 * Math.sin((xx + yy) * 0.11 + s3), 0, 1);
      if (rnd(0, 1) < fall * fall * (0.38 + 0.3 * mid) * (0.55 + 0.7 * patch)) {
        add(ox + xx + rnd(0, 4), oy + yy + rnd(0, 4), rnd(1, 1.8), rnd(0.1, 0.24), 0.6);
      }
    }
    // the cells holding the text's ink, by line (the title is one line, like each line under it)
    const field = { x: ox, y: oy, w, h, runs: bl.runs }, tr = raster.text(field), ink = new Uint8Array(gw * gh);
    for (let iy = 0; iy < tr.h; iy += 2) for (let ix = 0; ix < tr.w; ix += 2) if (tr.alpha[iy * tr.w + ix] > 60) {
      const gx = Math.floor(ix / tr.scale / C), gy = Math.floor(iy / tr.scale / C);
      if (gx < gw && gy < gh) ink[gy * gw + gx] = 1;
    }
    const lines = bl.runs.map(r => ({ y0: r.y - oy, y1: r.y - oy + r.size * 1.3, c: [] }));
    for (let c = 0; c < gw * gh; c++) if (ink[c]) {
      const cy = (Math.floor(c / gw) + 0.5) * C, line = lines.find(li => cy >= li.y0 && cy < li.y1);
      if (line) line.c.push(c);
    }
    blocks.push({ x: ox, y: oy, w, h, gw, gh, wsum, cov: new Float32Array(gw * gh), val: new Float32Array(gw * gh),
      lines: lines.filter(li => li.c.length), reveal: 0, open: false });
  });
  return { frags, blocks, dirty: null, out: [], in: [], stale: false };
}

function cacheOut(m, f) {
  const r = f.s + 2, box = { x0: f.hx - r, y0: f.hy - r, x1: f.hx + r, y1: f.hy + r }, d = m.dirty;
  m.out.push(box);
  m.dirty = d ? { x0: Math.min(d.x0, box.x0), y0: Math.min(d.y0, box.y0), x1: Math.max(d.x1, box.x1), y1: Math.max(d.y1, box.y1) }
    : { ...box };
  m.stale = true;
}

// one grain's flight: drifting and slowing, 10 s after its last push pulled home, settling there
function fly(m, f, dt, T) {
  f.t += dt;
  let s2 = f.t > 10 ? Math.min(1, (f.t - 10) / 3) : 0;
  s2 *= s2;
  const dmp = Math.exp(-1.2 * dt);
  f.vx *= dmp; f.vy *= dmp;
  f.vx += Math.sin(T * 1.3 + f.ph) * 10 * (1 - s2) * dt; f.vy += 5 * (1 - s2) * dt;
  f.rot += f.vr * (1 - s2) * dt; f.fl += f.vf * (1 - s2) * dt;
  if (s2 > 0) {
    f.vx += (f.hx - f.x) * 6 * s2 * dt; f.vy += (f.hy - f.y) * 6 * s2 * dt;
    const e2 = Math.exp(-3 * s2 * dt);
    f.vx *= e2; f.vy *= e2;
    if (s2 >= 1 && Math.abs(f.hx - f.x) + Math.abs(f.hy - f.y) < 0.4 && Math.abs(f.vx) + Math.abs(f.vy) < 3) {
      f.x = f.hx; f.y = f.hy; f.vx = f.vy = 0; f.home = true; f.rot = f.rot0; f.fl = lieFl(f.lie);
      m.in.push(f);
    }
  }
  const v = Math.sqrt(f.vx * f.vx + f.vy * f.vy);
  if (v > MAXV) { f.vx *= MAXV / v; f.vy *= MAXV / v; }
  f.x += f.vx * dt; f.y += f.vy * dt;
}

// brush = { x, y, vx, vy, touch } (a pressed mouse or a finger) or null. T is the running time in seconds.
// → { touched: home grains the hand moved this step, moving: the grains off home, opened: [block], closed: [block] }.
// An opened block asks the caller to let the hand go (the prototype's BRUSH.down = false).
export function stepCover(m, dt, T, brush) {
  const R = brush && brush.touch ? 70 : 80, q = Math.min(1, dt * 8), moving = [], opened = [], closed = [];
  const sp = brush ? Math.sqrt(brush.vx * brush.vx + brush.vy * brush.vy) : 0;
  const back = m.blocks.map(() => false);
  let touched = 0;
  for (const B of m.blocks) B.cov.fill(0);
  for (const f of m.frags) {
    if (dt > 0) {
      if (brush) {
        const dx = f.x - brush.x, dy = f.y - brush.y, d2 = dx * dx + dy * dy;
        if (d2 < R * R) {
          const d = Math.sqrt(d2) + 0.01, push = 170 + sp * 0.12;
          let k = 1 - d / R;
          k *= k * f.w;
          if (f.home) touched++;
          f.vx += (brush.vx * 0.5 + dx / d * push) * k * q; f.vy += (brush.vy * 0.5 + dy / d * push) * k * q; f.t = 0;
          if (f.home) { f.home = false; cacheOut(m, f); }
        }
      }
      if (!f.home) fly(m, f, dt, T);
    }
    if (!f.home) { moving.push(f); if (f.t > 10) back[f.b] = true; }
    if (f.cell >= 0) {
      const off = f.home ? 0 : Math.abs(f.x - f.hx) + Math.abs(f.y - f.hy);
      m.blocks[f.b].cov[f.cell] += f.wt * clamp(1 - (off - 1) / 10, 0, 1);
    }
  }
  m.blocks.forEach((B, bi) => {
    for (let i = 0; i < B.gw * B.gh; i++) B.val[i] = B.wsum[i] > 0 ? B.cov[i] / B.wsum[i] : -1;
    // how far the text is wiped, each line counting the same
    let rs = 0, rn = 0;
    for (const l of B.lines) {
      let cs = 0, cn = 0;
      for (const j of l.c) if (B.val[j] >= 0) { cs += 1 - Math.min(1, B.val[j]); cn++; }
      if (cn) { rs += cs / cn; rn++; }
    }
    B.reveal = rn ? rs / rn : 0;
    if (B.open ? back[bi] : !back[bi] && B.reveal >= OPEN_AT) {
      B.open = !B.open;
      if (B.open) {
        for (const f of m.frags) if (f.b === bi && !f.home) f.t = Math.min(f.t, 0);
        opened.push(bi);
      } else closed.push(bi);
    }
  });
  return { touched, moving, opened, closed };
}

// A breath on one game, for the keyboard: every grain of block `bi` leaves home as if a fast hand swept it (t = 0,
// 300-600 px/s away from the block's centre, the angle spread by ±0.6 rad). The next stepCover opens the game once
// the ash has gone, by the usual rule. `rnd(a, b)` is a number in [a, b).
export function blowCover(m, bi, rnd) {
  const B = m.blocks[bi], cx = B.x + B.w / 2, cy = B.y + B.h / 2;
  for (const f of m.frags) {
    if (f.b !== bi) continue;
    const an = Math.atan2(f.y - cy, f.x - cx) + rnd(-0.6, 0.6), sp = rnd(300, 600);
    f.vx = Math.cos(an) * sp; f.vy = Math.sin(an) * sp; f.t = 0;
    if (f.home) { f.home = false; cacheOut(m, f); }
  }
}

// the mask's alpha, gw × gh: 1 − keep·val; a cell without weights takes its weighted neighbours' mean (none: 0)
export function maskAlpha(B, keep) {
  const { gw, gh, val } = B, out = new Uint8ClampedArray(gw * gh);
  for (let y = 0; y < gh; y++) for (let x = 0; x < gw; x++) {
    const i = y * gw + x;
    let c = val[i];
    if (c < 0) {
      let sm = 0, n = 0;
      for (let yy = Math.max(0, y - 1); yy <= Math.min(gh - 1, y + 1); yy++) {
        for (let xx = Math.max(0, x - 1); xx <= Math.min(gw - 1, x + 1); xx++) {
          const vv = val[yy * gw + xx];
          if (vv >= 0) { sm += vv; n++; }
        }
      }
      c = n ? sm / n : 0;
    }
    out[i] = Math.round(255 * (1 - keep * c));
  }
  return out;
}

// the layout only moved: each block and its grains (swept ones too) go along by deltas[block] = [dx, dy]. The cache
// marks are dropped: the driver redraws the cache whole after a shift
export function shiftCover(m, deltas) {
  m.blocks.forEach((B, i) => { B.x += deltas[i][0]; B.y += deltas[i][1]; });
  for (const f of m.frags) {
    const [dx, dy] = deltas[f.b];
    f.hx += dx; f.hy += dy; f.x += dx; f.y += dy;
  }
  m.out = []; m.in = []; m.dirty = null; m.stale = false;
}

// layouts are compared with a tolerance: scrolling at a fractional screen scale moves measured boxes by fractions
export function nearly(a, b, tol = 1.5) {
  if (typeof a === 'number' && typeof b === 'number') return Math.abs(a - b) < tol;
  if (Array.isArray(a)) return Array.isArray(b) && a.length === b.length && a.every((v, i) => nearly(v, b[i], tol));
  if (a && typeof a === 'object') {
    if (!b || typeof b !== 'object') return false;
    const ka = Object.keys(a);
    return ka.length === Object.keys(b).length && ka.every(k => nearly(a[k], b[k], tol));
  }
  return a === b;
}

// every x and y made relative to the block's own
function rel(l) {
  const walk = (v) => {
    if (Array.isArray(v)) return v.map(walk);
    if (!v || typeof v !== 'object') return v;
    const o = {};
    for (const k of Object.keys(v)) o[k] = k === 'x' ? v.x - l.x : k === 'y' ? v.y - l.y : walk(v[k]);
    return o;
  };
  return walk(l);
}

// the same layout, only moved: every box the same size and in the same place relative to its block
export function onlyMoved(a, b) {
  return a.length === b.length && a.every((l, i) => nearly(rel(l), rel(b[i])));
}
