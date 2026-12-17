// The neon of the SXM Tools logo, its pure parts (they run in `node --test`):
//   cutLogo   the picture cut into pieces: every connected stroke of one colour (alpha > CORE) is a piece — the mark's
//             hooks and pins, each letter; a dot or a full stop (smaller than SMALL px) joins the letter just under it,
//             else the nearest one; every other pixel, the glow, goes to the nearest stroke. The motto's letters are
//             grouped into words.
//   hitAt     the target under a point of the picture: a motto word, else the piece whose stroke is within HIT px or
//             whose stroke box holds the point (an o's counter, the middle of the M)
//   neonLevel how a target looks at a moment: the twitch (dip, light, dip, light in 0.3 s), then the flare rising
//             (brightness ×1.5, saturation ×1.2), and the cooling (0.6 s) once the pointer leaves; an event with `off` is a
//             target not yet lit (the ignition when the tab opens): dipped until its `tw`, then the plain twitch, no flare
// Ported from the prototype (docs/prototype/index.html, `#p-sxm[data-neon="under-fire"]`).

export const CORE = 128;   // stroke alpha
export const SMALL = 60;   // the biggest dot, px (an i's stem in the motto is ~100)
export const HIT = 24;     // how far (picture px) from a stroke the pointer still touches it

// where a piece's stroke sits on this picture: the motto under the line, the mark on the left, SXM over Tools
const MOTTO_Y = 0.7827, MARK_X = 0.4995, SXM_Y = 0.3977;

export function cutLogo(px, W, H) {
  const N = W * H;
  const L = new Int32Array(N).fill(-1), D = new Uint16Array(N).fill(65535), cls = new Int8Array(N), st = new Int32Array(N);
  for (let i = 0; i < N; i++) if (px[i * 4 + 3] > CORE) cls[i] = px[i * 4] > px[i * 4 + 2] ? 1 : 2;   // 1 orange, 2 teal
  const comps = [];
  for (let i = 0; i < N; i++) {
    if (!cls[i] || L[i] >= 0) continue;
    const c = { k: comps.length, cls: cls[i], area: 0, x0: W, y0: H, x1: 0, y1: 0, r: 0, g: 0, b: 0 };
    let sp = 0;
    st[sp++] = i; L[i] = c.k;
    while (sp) {
      const p = st[--sp], x = p % W, y = (p - x) / W;
      c.area++;
      if (x < c.x0) c.x0 = x; if (x > c.x1) c.x1 = x; if (y < c.y0) c.y0 = y; if (y > c.y1) c.y1 = y;
      c.r += px[p * 4]; c.g += px[p * 4 + 1]; c.b += px[p * 4 + 2];
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
        const nx = x + dx, ny = y + dy;
        if (nx < 0 || ny < 0 || nx >= W || ny >= H) continue;
        const q = ny * W + nx;
        if (cls[q] === c.cls && L[q] < 0) { L[q] = c.k; st[sp++] = q; }
      }
    }
    comps.push(c);
  }
  const big = comps.filter((c) => c.area >= SMALL), to = comps.map((c) => c.k), dots = [];
  for (const c of comps) {
    if (c.area >= SMALL) continue;
    const mx = (c.x0 + c.x1) / 2;
    let best = null, bd = Infinity;
    for (const b of big) {
      if (b.cls !== c.cls) continue;
      const gx = Math.max(0, b.x0 - c.x1, c.x0 - b.x1), gy = Math.max(0, b.y0 - c.y1, c.y0 - b.y1);
      // an i's dot: the stroke just under it; a full stop: the nearest (not a far stroke that merely spans its column)
      const d = mx >= b.x0 && mx <= b.x1 && gy < 40 ? gy : 1000 + Math.hypot(gx, gy);
      if (d < bd) { bd = d; best = b; }
    }
    if (best) to[c.k] = best.k;
    dots.push({ box: [c.x0, c.y0, c.x1, c.y1], to: to[c.k] });
  }
  // each piece's stroke box, its dots included: inside it the pointer is on the piece
  const sbox = {};
  for (const c of comps) {
    const k = to[c.k], b = sbox[k] || (sbox[k] = [W, H, -1, -1]);
    b[0] = Math.min(b[0], c.x0); b[1] = Math.min(b[1], c.y0); b[2] = Math.max(b[2], c.x1); b[3] = Math.max(b[3], c.y1);
  }
  // the glow: every pixel goes to the nearest stroke (8 neighbours, so the distance is in steps)
  let qh = 0, qt = 0;
  for (let i = 0; i < N; i++) if (L[i] >= 0) { L[i] = to[L[i]]; D[i] = 0; st[qt++] = i; }
  while (qh < qt) {
    const p = st[qh++], d1 = D[p] + 1, x = p % W, y = (p - x) / W;
    for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
      const nx = x + dx, ny = y + dy;
      if (nx < 0 || ny < 0 || nx >= W || ny >= H) continue;
      const q = ny * W + nx;
      if (D[q] === 65535) { D[q] = d1; L[q] = L[p]; st[qt++] = q; }
    }
  }
  const pieces = big.map((b) => {
    const mx = (b.x0 + b.x1) / 2 / W, my = (b.y0 + b.y1) / 2 / H;
    const tube = my > MOTTO_Y ? 'motto' : mx < MARK_X ? 'mark' : my < SXM_Y ? 'sxm' : 'tools';
    const rgb = [b.r, b.g, b.b].map((v) => Math.round(v / b.area));
    return { k: b.k, tube, box: sbox[b.k], stroke: [b.x0, b.y0, b.x1, b.y1], color: `rgb(${rgb.join(',')})` };
  });
  // the motto lights by word: its letters, left to right, split where the gap to the next one is clearly wider than
  // between letters (a space)
  const mot = pieces.filter((p) => p.tube === 'motto').sort((a, b) => a.box[0] - b.box[0]);
  const gaps = [];
  for (let j = 1; j < mot.length; j++) gaps.push(mot[j].box[0] - mot[j - 1].box[2]);
  const med = gaps.slice().sort((a, b) => a - b)[gaps.length >> 1] || 0;
  let wi = 0;
  mot.forEach((p, j) => { if (j && gaps[j - 1] > Math.max(2.5 * med, med + 12)) wi++; p.word = wi; });
  const byId = new Map();
  for (const p of pieces) {
    const id = p.word != null ? 'w' + p.word : String(p.k);
    let t = byId.get(id);
    if (!t) byId.set(id, (t = { id, word: p.word != null, ks: [], box: [W, H, -1, -1] }));
    t.ks.push(p.k); p.target = id;
    t.box[0] = Math.min(t.box[0], p.box[0]); t.box[1] = Math.min(t.box[1], p.box[1]);
    t.box[2] = Math.max(t.box[2], p.box[2]); t.box[3] = Math.max(t.box[3], p.box[3]);
  }
  return { W, H, label: L, dist: D, pieces, targets: [...byId.values()], dots };
}

// the target under the picture point (x, y), or null
export function hitAt(cut, x, y) {
  if (!cut) return null;
  const { W, H, label, dist } = cut;
  x = Math.floor(x); y = Math.floor(y);
  if (!(x >= 0 && y >= 0 && x < W && y < H)) return null;
  for (const t of cut.targets) {   // a word: anywhere in its box (a little taller, and half as much wider, so the spaces stay empty)
    const b = t.box;
    if (t.word && x >= b[0] - HIT / 2 && x <= b[2] + HIT / 2 && y >= b[1] - HIT && y <= b[3] + HIT) return t;
  }
  const i = y * W + x, k = label[i];
  const p = cut.pieces.find((pc) => pc.k === k);
  if (!p) return null;
  const b = p.box;
  if (dist[i] > HIT && !(x >= b[0] && x <= b[2] && y >= b[1] && y <= b[3])) return null;
  return cut.targets.find((t) => t.id === p.target) || null;
}

// ---- the timing ----
export const TWITCH_MS = 300;                 // dip, light, dip, light
export const TWITCH_DIPS = [[0, 60], [141, 189]];
export const RISE_MS = 380;                   // the flare, once the twitch is over (~0.4 s)
export const COOL_MS = 600;
export const AGAIN_MS = 900;                  // the same target twitches again no sooner
export const ANY_MS = 120;                    // and no twitch closer than this to any other
export const DIP_LIGHT = 1 / 3;
export const FLARE_BRIGHT_ADD = 0.5, FLARE_SAT_ADD = 0.2;   // at full flare: brightness ×1.5, saturation ×1.2

// ev: { tw: when its last twitch began, up: when the pointer came, base: the heat it had then, down: when the pointer
// left } (ms; null for never). The heat h rises 0 → 1 in RISE_MS once the pointer is on it and its twitch is over,
// and falls 1 → 0 in COOL_MS after the pointer leaves; the flare is h eased out.
function heat(ev, now) {
  if (!ev || ev.up == null) return 0;
  const base = ev.base || 0;
  const start = ev.tw != null && ev.tw + TWITCH_MS > ev.up ? ev.tw + TWITCH_MS : ev.up;
  const rise = (t) => (t < start ? base : Math.min(1, base + (t - start) / RISE_MS));
  if (ev.down != null && now >= ev.down) return Math.max(0, rise(ev.down) - (now - ev.down) / COOL_MS);
  return rise(now);
}

export function neonLevel(ev, now) {
  if (ev && ev.off && ev.tw != null && now < ev.tw) return { light: DIP_LIGHT, glow: 0, flare: 0, bright: 1, sat: 1, h: 0 };
  const t = ev && ev.tw != null ? now - ev.tw : -1;
  const dip = t >= 0 && t < TWITCH_MS && TWITCH_DIPS.some(([a, b]) => t >= a && t < b);
  const h = heat(ev, now), flare = h * (2 - h);
  return {
    light: dip ? DIP_LIGHT : 1, glow: dip ? 0 : 1, flare,
    bright: 1 + FLARE_BRIGHT_ADD * flare, sat: 1 + FLARE_SAT_ADD * flare, h,
  };
}

// whether the target still changes after `now` (a frame is wanted)
export function neonMoving(ev, now) {
  if (!ev) return false;
  if (ev.off && ev.tw != null && now < ev.tw) return true;
  if (ev.tw != null && now - ev.tw < TWITCH_MS) return true;
  const h = heat(ev, now);
  return ev.down != null && now >= ev.down ? h > 0 : ev.up != null && h < 1;
}

// the order the logo lights up in: steps of target ids. The mark's targets one by one, clockwise from the top (by the angle
// of a box centre round the centre of the whole mark; y points down, so a growing angle is clockwise), then all of SXM,
// all of Tools, and the motto's words one by one, left to right.
const IGNITE_LEAD = 20;   // degrees: the count starts a little before 12 o'clock, so a top pin a hair to the left is first
export function igniteSteps(cut) {
  const tubeOf = new Map();
  for (const p of cut.pieces) if (!tubeOf.has(p.target)) tubeOf.set(p.target, p.tube);
  const of = (tube) => cut.targets.filter((t) => tubeOf.get(t.id) === tube);
  const mark = of('mark'), steps = [];
  if (mark.length) {
    const x0 = Math.min(...mark.map((t) => t.box[0])), x1 = Math.max(...mark.map((t) => t.box[2]));
    const y0 = Math.min(...mark.map((t) => t.box[1])), y1 = Math.max(...mark.map((t) => t.box[3]));
    const cx = (x0 + x1) / 2, cy = (y0 + y1) / 2;
    const ang = (t) => (Math.atan2((t.box[1] + t.box[3]) / 2 - cy, (t.box[0] + t.box[2]) / 2 - cx) * 180 / Math.PI + 90 + IGNITE_LEAD + 360) % 360;
    for (const t of mark.slice().sort((a, b) => ang(a) - ang(b))) steps.push([t.id]);
  }
  for (const tube of ['sxm', 'tools']) { const g = of(tube); if (g.length) steps.push(g.map((t) => t.id)); }
  for (const t of of('motto').sort((a, b) => a.box[0] - b.box[0])) steps.push([t.id]);
  return steps;
}
