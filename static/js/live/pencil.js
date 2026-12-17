// The Etudes background: a pencil sketches figures on dotted paper, an eraser rubs at old ones, and when the sheet is
// full a soft sweep wipes it clean. The model (figure, advancePencil, ...) is pure and takes time and randomness as
// arguments; pencilScene draws its strokes onto an off-screen sheet as tall as the page and lays it over the dots.
// New figures come where the reader is looking: the scene hands the model the band of the page in the window.

export const DOT = 24;          // px between the dots of the paper
export const LEAD = '226,229,236';
export const INK = '238,240,245';
export const SHEET_MAX_PX = 8e6; // the sheet's pixels at most, as the host's canvas (MAX_AREA)
const SHEET_MAX_SIDE = 8192;    // and its backing store no taller than this
const SHEET_BUCKET = 512;       // the sheet's height goes up in steps of this many CSS px, as the host's canvas
const HATCH_LINE = 0.05;        // s a hatching line takes
const DISC = 0.45;              // s a disc of a stack takes
const PIECE = 9;                // px, at most, of a piece of a disc's outline
const EDGE = 80;                // px of the sweep's soft edge
export const GUTTER_MIN = 90;   // px: a side gutter narrower than this holds no figure (the narrowest stack is 90 wide)
const GUTTER_GAP = 24;          // px kept clear between a figure and the page's column
const TAU = Math.PI * 2;

// the figure for a number in [0, 1)
export function pickKind(r) {
  if (r < 0.22) return 'curve';
  if (r < 0.38) return 'circle';
  if (r < 0.56) return 'scribble';
  if (r < 0.82) return 'hatch';
  return 'stack';
}

const jitter = (rnd, a) => rnd(-a / 2, a / 2);

// a polyline drawn evenly over `dur` seconds: segment i at i * dur / segments
function path(pts, dur) {
  const n = pts.length - 1, segs = [];
  for (let i = 0; i < n; i++) segs.push({ x1: pts[i][0], y1: pts[i][1], x2: pts[i + 1][0], y2: pts[i + 1][1], at: i * dur / n, k: 1 });
  return { segs, end: dur };
}

function bezierPts(a, b, c, d, n) {
  const out = [];
  for (let i = 0; i <= n; i++) {
    const u = i / n, m = 1 - u;
    out.push([m * m * m * a[0] + 3 * m * m * u * b[0] + 3 * m * u * u * c[0] + u * u * u * d[0],
      m * m * m * a[1] + 3 * m * m * u * b[1] + 3 * m * u * u * c[1] + u * u * u * d[1]]);
  }
  return out;
}

// Liang-Barsky: the part of a-b inside the box, or null
export function clip(a, b, x0, y0, x1, y1) {
  let t0 = 0, t1 = 1;
  const dx = b[0] - a[0], dy = b[1] - a[1], pp = [-dx, dx, -dy, dy], qq = [a[0] - x0, x1 - a[0], a[1] - y0, y1 - a[1]];
  for (let i = 0; i < 4; i++) {
    if (pp[i] === 0) { if (qq[i] < 0) return null; continue; }
    const r = qq[i] / pp[i];
    if (pp[i] < 0) { if (r > t1) return null; if (r > t0) t0 = r; } else { if (r < t0) return null; if (r < t1) t1 = r; }
  }
  return [[a[0] + t0 * dx, a[1] + t0 * dy], [a[0] + t1 * dx, a[1] + t1 * dy]];
}

// a figure at (x, y): its segments, each with the second from the figure's start when it is drawn, and its length;
// hatching is marked `hatch` (each of its lines is heard as a tick, not as a rustle)
export function figure(kind, x, y, rnd) {
  if (kind === 'curve') {
    const pts = bezierPts([x, y], [x + rnd(-220, 220), y + rnd(-130, 130)], [x + rnd(-220, 220), y + rnd(-130, 130)],
      [x + rnd(-280, 280), y + rnd(-70, 70)], 60);
    return path(pts, rnd(2.5, 4));
  }
  if (kind === 'circle') {
    const r = rnd(22, 70), pts = [];
    for (let i = 0; i <= 64; i++) {
      const a = -1.57 + i / 64 * 6.6;
      pts.push([x + Math.cos(a) * (r + jitter(rnd, 3)), y + Math.sin(a) * (r + jitter(rnd, 3))]);
    }
    return path(pts, rnd(2, 3));
  }
  if (kind === 'scribble') {   // a tight looping zig-zag
    const pts = [];
    let cx = x, cy = y, ang = rnd(0, 6.28);
    for (let j = 0; j < 90; j++) {
      ang += rnd(-0.9, 0.9);
      cx += Math.cos(ang) * 6 + Math.sin(j * 0.9) * 4;
      cy += Math.sin(ang) * 6 + Math.cos(j * 1.1) * 4;
      pts.push([cx, cy]);
    }
    return path(pts, rnd(1.6, 2.6));
  }
  if (kind === 'hatch') {      // hatching in a box, sometimes cross-hatching
    const w = rnd(60, 150), h = rnd(40, 110), ang = rnd(-1.1, -0.4), gap = rnd(5, 8), segs = [];
    const hatch = (an) => {
      const dx = Math.cos(an), dy = Math.sin(an), nx = -dy, ny = dx;
      for (let o = -w - h; o < w + h; o += gap) {
        const cx = x + nx * o, cy = y + ny * o;
        const c = clip([cx - dx * (w + h), cy - dy * (w + h)], [cx + dx * (w + h), cy + dy * (w + h)], x - w / 2, y - h / 2, x + w / 2, y + h / 2);
        if (c) segs.push({ x1: c[0][0], y1: c[0][1], x2: c[1][0], y2: c[1][1], at: segs.length * HATCH_LINE, k: 0.8 });
      }
    };
    hatch(ang);
    if (rnd(0, 1) < 0.4) hatch(ang + 1.3);
    return { segs, end: segs.length * HATCH_LINE, hatch: true };
  }
  // a stack of 3..5 discs, narrower going up; the pen goes round each disc from its top left corner in DISC seconds,
  // in short, slightly shaky pieces
  const n = Math.min(5, 3 + Math.floor(rnd(0, 3))), w0 = rnd(90, 150), segs = [];
  for (let q = 0; q < n; q++) {
    const ww = w0 * (1 - q / (n + 1)), x0 = x - ww / 2, y0 = y - q * 16, x1 = x0 + ww, y1 = y0 + 12;
    const corners = [[x0, y0], [x1, y0], [x1, y1], [x0, y1], [x0, y0]], pts = [[x0, y0]];
    for (let c = 0; c < 4; c++) {
      const [ax, ay] = corners[c], [bx, by] = corners[c + 1], k = Math.ceil(Math.hypot(bx - ax, by - ay) / PIECE);
      for (let i = 1; i <= k; i++) {
        const u = i / k, edge = i === k;   // the corners stay put, so the ring closes
        pts.push([ax + (bx - ax) * u + (edge ? 0 : jitter(rnd, 1)), ay + (by - ay) * u + (edge ? 0 : jitter(rnd, 1))]);
      }
    }
    for (const s of path(pts, DISC).segs) segs.push({ ...s, at: s.at + q * DISC });
  }
  return { segs, end: n * DISC };
}

const CEILING_GAP = 16;
const limitOf = (rnd) => Math.round(rnd(14, 18));

export function pencilModel(W, H, rnd) {
  return { W, H, strokes: [], spawn: 0.3, marks: [], eraser: null, nextErase: rnd(6, 9), fadeT: 0, count: 0, limit: limitOf(rnd), wipe: null };
}

// a stroke in progress: the figure, its age, how many segments are out, how long the pen spends on each, and how far
// up and down it reaches
function startStroke(f) {
  let top = Infinity, bottom = -Infinity;
  for (const s of f.segs) { top = Math.min(top, s.y1, s.y2); bottom = Math.max(bottom, s.y1, s.y2); }
  const spans = f.segs.map((s, i) => {
    let j = i + 1;
    while (j < f.segs.length && f.segs[j].at === s.at) j++;
    return (j < f.segs.length ? f.segs[j].at : f.end) - s.at;
  });
  return { ...f, spans, top, bottom, lens: f.segs.map((s) => Math.hypot(s.x2 - s.x1, s.y2 - s.y1)), age: 0, i: 0 };
}

// how far the pen has gone along a stroke at `age`: a segment is drawn over the time until the next one
function drawn(s, age) {
  let d = 0;
  for (let i = 0; i < s.segs.length; i++) {
    const u = (age - s.segs[i].at) / s.spans[i];
    if (u <= 0) break;
    d += s.lens[i] * Math.min(1, u);
  }
  return d;
}

const rubAt = (e, t) => {
  const u = t / e.dur;
  return { x: e.x0 + Math.sin(u * TAU * 3) * 55 + (u - 0.5) * 40, y: e.y0 + Math.cos(u * TAU * 2) * 18 };
};

// a figure anywhere across the page, 80 px from its sides, at a height in [lo, hi)
function anywhere(W, lo, hi, rnd) {
  const x = rnd(80, W - 80), y = rnd(lo, hi);
  return { f: figure(pickKind(rnd(0, 1)), x, y, rnd), x, y };
}

// the gutter a figure goes into, [from, to] in page px, picked by width; null when neither holds one
function gutterOf(W, avoid, rnd) {
  const l = [80, avoid.left - GUTTER_GAP], r = [avoid.right + GUTTER_GAP, W - 80];
  const wl = l[1] - l[0] >= GUTTER_MIN ? l[1] - l[0] : 0, wr = r[1] - r[0] >= GUTTER_MIN ? r[1] - r[0] : 0;
  if (!(wl + wr > 0)) return null;
  return rnd(0, wl + wr) < wl ? l : r;
}

// a figure at height y that lies whole in the gutter g: drawn about x = 0, made smaller around its place if it is
// wider than the gutter, and moved to a random spot in it; its mark is the middle of its width
function inGutter(g, y, rnd) {
  const f = figure(pickKind(rnd(0, 1)), 0, y, rnd);
  let x0 = Infinity, x1 = -Infinity;
  for (const s of f.segs) { x0 = Math.min(x0, s.x1, s.x2); x1 = Math.max(x1, s.x1, s.x2); }
  const k = Math.min(1, (g[1] - g[0]) / Math.max(1e-9, x1 - x0));
  const dx = rnd(g[0] - x0 * k, g[1] - x1 * k);
  f.segs = f.segs.map((s) => ({ ...s, x1: dx + s.x1 * k, x2: dx + s.x2 * k, y1: y + (s.y1 - y) * k, y2: y + (s.y2 - y) * k }));
  return { f, x: dx + (x0 + x1) / 2 * k, y };
}

// One step of `dt` seconds. Returns the segments to draw on the sheet now, where the eraser rubs, how far the sweep
// has got, whether the sheet fades, the speeds of the pen (px/s drawn) and of the eraser or the sweep, and `ticks`, the
// hatching lines that start now (each is heard on its own; hatching adds nothing to the pen's speed).
// `band` ({ top, bottom }, page px) is the part of the page in the window: new figures come in it, the eraser prefers
// places in it, and only what is in it is heard (the sweep spans the page and is always heard). With no band figures
// come near the top of the page and everything is heard.
// `avoid` ({ left, right }, page px) is the page's column: figures then come whole into the gutters beside it (made
// smaller to fit if need be), the wider gutter the likelier; when neither gutter holds a figure they come anywhere.
// `ceiling` (page px, or none) is the bottom of the header: a new figure lies wholly 16 px below it (one that would
// reach higher is moved down by the overshoot); figures already drawn stay where they are.
export function advancePencil(m, dt, rnd, band, avoid, ceiling) {
  const out = { segs: [], rub: null, wipe: null, fade: false, lead: 0, rubSpeed: 0, ticks: 0 };
  const inView = (top, bottom) => !band || (bottom >= band.top && top <= band.bottom);
  m.spawn -= dt;
  // once the sheet holds enough figures, a soft sweep wipes it clean and drawing starts over
  if (!m.wipe && m.count >= m.limit && !m.strokes.length) { m.wipe = { x: -EDGE, speed: m.W / 2.2 }; m.eraser = null; }
  if (m.wipe) {
    m.wipe.x += m.wipe.speed * dt;
    out.wipe = { x: m.wipe.x };
    out.rubSpeed = m.wipe.speed;
    if (m.wipe.x - EDGE > m.W) {
      m.wipe = null; m.count = 0; m.marks = []; m.limit = limitOf(rnd); m.spawn = 1.2; m.nextErase = rnd(6, 9);
    }
  } else if (m.count < m.limit && m.spawn <= 0 && m.strokes.length < 3) {
    let lo = 90, hi = Math.min(m.H, 1100) - 80;
    if (band && Math.min(band.bottom, m.H - 80) > Math.max(band.top, 90)) { lo = Math.max(band.top, 90); hi = Math.min(band.bottom, m.H - 80); }
    const side = avoid && gutterOf(m.W, avoid, rnd);
    const placed = side ? inGutter(side, rnd(lo, hi), rnd) : anywhere(m.W, lo, hi, rnd);
    let { f, y } = placed;
    const x = placed.x;
    if (ceiling != null) {
      let top = Infinity;
      for (const s of f.segs) top = Math.min(top, s.y1, s.y2);
      const d = ceiling + CEILING_GAP - top;
      if (d > 0) { f.segs = f.segs.map((s) => ({ ...s, y1: s.y1 + d, y2: s.y2 + d })); y += d; }
    }
    m.strokes.push(startStroke(f));
    m.marks.push([x, y]);
    if (m.marks.length > 12) m.marks.shift();
    m.count++;
    m.spawn = rnd(0.8, 1.8);
  }
  let pen = 0;
  m.strokes = m.strokes.filter((s) => {
    const before = drawn(s, s.age), heard = inView(s.top, s.bottom);
    s.age += dt;
    if (heard && !s.hatch) pen += drawn(s, s.age) - before;
    for (; s.i < s.segs.length && s.segs[s.i].at <= s.age; s.i++) {
      out.segs.push(s.segs[s.i]);
      if (heard && s.hatch) out.ticks++;
    }
    return s.age < s.end;
  });
  if (dt > 0) out.lead = pen / dt;
  // the eraser rubs back and forth over an earlier place, never one of the last two, one in view if there is one
  m.nextErase -= dt;
  if (!m.wipe && !m.eraser && m.nextErase <= 0 && m.marks.length > 3) {
    const old = m.marks.slice(0, -2), seen = band ? old.filter(([, y]) => y >= band.top && y <= band.bottom) : [];
    const pool = seen.length ? seen : old;
    const [x0, y0] = pool[Math.min(pool.length - 1, Math.floor(rnd(0, pool.length)))];
    m.eraser = { x0, y0, t: 0, dur: rnd(1.8, 2.8), ang: rnd(-0.5, 0.5) };
    m.nextErase = rnd(7, 11);
  }
  if (m.eraser) {
    const e = m.eraser, a = rubAt(e, e.t);
    e.t += dt;
    const b = rubAt(e, e.t);
    out.rub = { x: b.x, y: b.y, ang: e.ang };
    if (dt > 0 && inView(b.y, b.y)) out.rubSpeed = Math.hypot(b.x - a.x, b.y - a.y) / dt;
    if (e.t >= e.dur) m.eraser = null;
  }
  // a very slow fade, so the sheet never fills up
  m.fadeT += dt;
  if (m.fadeT > 1) { m.fadeT = 0; out.fade = true; }
  return out;
}

// a pencil line: a firm pass and a faint wider one, both a little shaky
function pencilSeg(pg, s, rnd) {
  pg.lineCap = 'round';
  pg.strokeStyle = `rgba(${LEAD},${rnd(0.10, 0.2) * s.k})`;
  pg.lineWidth = rnd(0.8, 1.4);
  pg.beginPath(); pg.moveTo(s.x1 + jitter(rnd, 0.8), s.y1 + jitter(rnd, 0.8)); pg.lineTo(s.x2 + jitter(rnd, 0.8), s.y2 + jitter(rnd, 0.8)); pg.stroke();
  pg.strokeStyle = `rgba(${LEAD},${rnd(0.04, 0.08) * s.k})`;
  pg.lineWidth = 0.6;
  pg.beginPath(); pg.moveTo(s.x1 + jitter(rnd, 2), s.y1 + jitter(rnd, 2)); pg.lineTo(s.x2 + jitter(rnd, 2), s.y2 + jitter(rnd, 2)); pg.stroke();
}

// the 24 px tile of the paper: one dot in its corner, laid over the page as a pattern
export function dotTile(canvas) {
  const x = canvas.getContext('2d');
  x.fillStyle = `rgba(${INK},.07)`;
  x.fillRect(0, 0, 1.2, 1.2);
  return canvas;
}

// `canvas(w, h)` makes an off-screen canvas (ctx.live.canvas); `onPen(kind, speed, dt)` hears the pen ('lead') and the
// eraser or the sweep ('rub') on every step, and onPen('tick', 1, dt) each hatching line as it starts; `view()` gives the part of the page in the window, { top, bottom } in the
// canvas's CSS px; `avoid()` the page's column, { left, right } in the same px, kept free of figures where the gutters
// beside it hold them; `ceiling()` the bottom of the header in the same px (or null), kept free of new figures. The sheet is made on the first step, not in init: init runs at mount, under the boot screen too,
// and the host takes no steps until the boot is over.
// The host inits only on a new width; a taller or shorter page reaches the scene through draw(g, W, H), and the sheet
// is made again (with its drawing laid on) when the page's height crosses a 512 px step.
// `rnd(a, b)` is a number in [a, b), as the host hands to init (a [0, 1) generator gives an all but empty sheet).
export function pencilScene({ canvas, dpr = 1, onPen, rnd, view, avoid, ceiling }) {
  let tile = null, pat = null, patG = null, r = rnd, m = null, sheet = null, sg = null, sw = 0, sh = 0, rub = null, pageH = 0, sk = 0;

  const makeSheet = () => {
    const old = sheet, ow = sw, oh = sh, ok = sk;
    sw = m.W; sh = Math.ceil(m.H / SHEET_BUCKET) * SHEET_BUCKET;
    const scale = Math.min(dpr, SHEET_MAX_SIDE / sh, Math.sqrt(SHEET_MAX_PX / (sw * sh)));
    sheet = canvas(Math.max(1, Math.floor(sw * scale)), Math.max(1, Math.floor(sh * scale)));
    sg = sheet.getContext('2d');
    sk = scale;
    if (old && scale === ok) {
      // the same store scale: the old sheet goes over pixel for pixel, no resampling
      sg.setTransform(1, 0, 0, 1, 0, 0);
      sg.drawImage(old, 0, 0);
    }
    sg.setTransform(scale, 0, 0, scale, 0, 0);
    if (old) {
      if (scale !== ok) sg.drawImage(old, 0, 0, ow, oh);
      old.width = old.height = 0;   // let the old backing store go now, not at the next GC
    }
  };
  const out = (fill, x, y, w, h) => {
    sg.save();
    sg.globalCompositeOperation = 'destination-out';
    sg.fillStyle = fill;
    sg.fillRect(x, y, w, h);
    sg.restore();
  };

  return {
    init(W, H, hostRnd) {
      if (!r) r = hostRnd;
      if (!tile) tile = dotTile(canvas(DOT, DOT));
      m = pencilModel(W, H, r);   // a new width: a new, clean sheet on the next step
      pageH = H;
      if (sheet) sheet.width = sheet.height = 0;   // let the old backing store go now, not at the next GC
      sheet = sg = null; rub = null;
    },
    step(dt) {
      m.H = pageH;
      if (!sheet || Math.ceil(pageH / SHEET_BUCKET) * SHEET_BUCKET !== sh) makeSheet();
      const s = advancePencil(m, dt, r, view ? view() : undefined, avoid ? avoid() : undefined, ceiling ? ceiling() : undefined);
      if (s.wipe) {
        if (s.wipe.x - EDGE > sw) sg.clearRect(0, 0, sw, sh);
        else {
          out('rgba(0,0,0,1)', 0, 0, Math.max(0, s.wipe.x - EDGE), sh);
          const lg = sg.createLinearGradient(s.wipe.x - EDGE, 0, s.wipe.x, 0);
          lg.addColorStop(0, 'rgba(0,0,0,.35)');
          lg.addColorStop(1, 'rgba(0,0,0,0)');
          out(lg, s.wipe.x - EDGE, 0, EDGE, sh);
        }
      }
      for (const seg of s.segs) pencilSeg(sg, seg, r);
      rub = s.rub;
      if (rub) {
        const rg = sg.createRadialGradient(rub.x, rub.y, 0, rub.x, rub.y, 26);
        rg.addColorStop(0, 'rgba(0,0,0,.5)');
        rg.addColorStop(1, 'rgba(0,0,0,0)');
        out(rg, rub.x - 26, rub.y - 26, 52, 52);
      }
      if (s.fade) out('rgba(0,0,0,.012)', 0, 0, sw, sh);
      if (onPen) {
        onPen('lead', s.lead, dt); onPen('rub', s.rubSpeed, dt);
        for (let i = 0; i < s.ticks; i++) onPen('tick', 1, dt);
      }
    },
    draw(g, W, H, view) {
      // the dotted paper, the drawing, the eraser itself: the paper and the drawing only in the band of the page in view
      pageH = H;
      const top = Math.max(0, view ? view.top : 0), bottom = Math.min(H, view ? view.bottom : H);
      if (patG !== g) { pat = g.createPattern(tile, 'repeat'); patG = g; }
      g.fillStyle = pat;
      const y0 = Math.max(DOT, top);
      if (bottom > y0) g.fillRect(DOT, y0, W - DOT, bottom - y0);
      if (sheet) {
        // whole rows of the sheet's store, laid at the CSS height they stand for (the store's scale is not the page's)
        const ky = sheet.height / sh, s0 = Math.floor(top * ky), s1 = Math.min(sheet.height, Math.ceil(bottom * ky));
        if (s1 > s0) g.drawImage(sheet, 0, s0, sheet.width, s1 - s0, 0, s0 / ky, sw, (s1 - s0) / ky);
      }
      if (rub) {
        g.save();
        // the outline is 60 x 24 around its centre: kept whole on the canvas
        g.translate(Math.max(30, Math.min(W - 30, rub.x)), Math.max(12, Math.min(H - 12, rub.y)));
        g.rotate(rub.ang);
        g.strokeStyle = `rgba(${INK},.28)`;
        g.lineWidth = 1;
        g.beginPath();
        if (g.roundRect) g.roundRect(-30, -12, 60, 24, 5); else g.rect(-30, -12, 60, 24);
        g.stroke();
        g.beginPath(); g.moveTo(-6, -12); g.lineTo(-6, 12); g.stroke();
        g.restore();
      }
    },
  };
}
