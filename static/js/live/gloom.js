// The Metta Corpse background: fog that breathes, ash that falls and is stirred by the pointer, a dark vignette.
// The model (plain data) and its step take time and `rnd` as arguments, so tests can fix both.

import { newFlake, stepFlake, stirFlake, drawFlake } from './ash.js';
import { GRAIN, grainTile, drawGrain } from './paper.js';

export const GRAIN_ALPHA = 0.03;
const FOG = '158,152,144', ASH = '176,169,159', PACE = 12, MAX_SPEED = 1500;
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

export const flakeCount = (W, H) => clamp(Math.round(W * H / 14000), 50, 160);

// six patches of fog and the flakes spread over the whole page
export function gloomModel(W, H, rnd) {
  const fog = [];
  for (let i = 0; i < 6; i++) fog.push({ x: rnd(0, W), y: rnd(0, Math.min(H, 900)), r: rnd(260, 520), vx: rnd(-6, 6), vy: rnd(-3, 3) });
  const flakes = [];
  for (let i = flakeCount(W, H); i > 0; i--) flakes.push(newFlake(rnd, { x: rnd(0, W), y: rnd(0, H) }));
  return { W, H, fog, flakes, breath: 0, mv: { x: 0, y: 0 }, prev: null };
}

// One step of dt seconds at time t; `pointer` is { x, y } in page coordinates, or null. Returns m.
export function advanceGloom(m, dt, t, pointer, rnd) {
  const { W, H } = m;
  m.breath = 0.5 - 0.5 * Math.cos(2 * Math.PI * t / PACE);
  if (dt > 0) {   // the pointer's velocity: the change of place over the step
    m.mv = pointer && m.prev
      ? { x: clamp((pointer.x - m.prev.x) / dt, -MAX_SPEED, MAX_SPEED), y: clamp((pointer.y - m.prev.y) / dt, -MAX_SPEED, MAX_SPEED) }
      : { x: 0, y: 0 };
    m.prev = pointer ? { x: pointer.x, y: pointer.y } : null;
  }
  for (const f of m.fog) {
    f.x += f.vx * dt; f.y += f.vy * dt;
    if (f.x < -300 || f.x > W + 300) f.vx *= -1;
    if (f.y < -200 || f.y > H + 200) f.vy *= -1;
  }
  m.flakes.forEach((f, i) => {
    if (pointer) stirFlake(f, pointer, m.mv, dt);
    stepFlake(f, dt, 0);
    if (f.y > H + 12 || f.x < -40 || f.x > W + 40) m.flakes[i] = newFlake(rnd, { x: rnd(0, W), y: -12 });
  });
  return m;
}

function drawFlakes(g, m, near) {
  for (const f of m.flakes) if ((f.z > 0.6) === near) drawFlake(g, f, ASH, f.a);
}

// `pointer()` is the mouse (null without one); `canvas(w, h)` makes an off-screen canvas (ctx.live.canvas)
export function gloomScene({ pointer, canvas }) {
  let m = null, r = null, tile = null;
  return {
    init(W, H, hostRnd) { r = hostRnd; m = gloomModel(W, H, r); },
    resize(W, H) { if (m) { m.W = W; m.H = H; } },   // a taller or shorter page: the flakes fall to the new bottom
    step(dt, t) { if (m) advanceGloom(m, dt, t, pointer ? pointer() : null, r); },
    draw(g, W, H) {
      if (!m) return;
      for (const f of m.fog) {
        const grad = g.createRadialGradient(f.x, f.y, 0, f.x, f.y, f.r);
        grad.addColorStop(0, `rgba(${FOG},${0.035 + 0.03 * m.breath})`);
        grad.addColorStop(1, `rgba(${FOG},0)`);
        g.fillStyle = grad;
        g.fillRect(f.x - f.r, f.y - f.r, f.r * 2, f.r * 2);
      }
      drawFlakes(g, m, false);
      const v = g.createRadialGradient(W / 2, 320, 120, W / 2, 360, Math.max(W, H) * (0.7 - 0.08 * m.breath));
      v.addColorStop(0, 'rgba(0,0,0,0)');
      v.addColorStop(1, 'rgba(0,0,0,.6)');
      g.fillStyle = v;
      g.fillRect(0, 0, W, H);
      drawFlakes(g, m, true);
      if (!tile) tile = grainTile(canvas(GRAIN, GRAIN), r);
      drawGrain(g, tile, W, H, GRAIN_ALPHA);
    },
  };
}
