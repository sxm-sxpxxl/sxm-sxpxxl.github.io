// The About background: a soft light that follows the mouse, or wanders on its own, over a still grain.

import { GRAIN, grainTile, drawGrain } from './paper.js';

export const GRAIN_ALPHA = 0.03;
const RADIUS = 520;
const IDLE = 3;   // seconds without the mouse moving before the lamp goes back to wandering

// where the lamp is heading: the mouse, or without one (or after IDLE seconds of it standing still) the path
export function lampTarget(t, W, p) {
  if (p && p.idle <= IDLE) return { x: p.x, y: p.y };
  return { x: W * (0.5 + 0.25 * Math.sin(t * 0.11)), y: 300 + 80 * Math.sin(t * 0.15) };
}

// `f` moves towards `target`: 98% of the way in a second, whatever the frame rate
export function followStep(f, target, dt) {
  const k = 1 - Math.pow(0.02, dt);
  f.x += (target.x - f.x) * k;
  f.y += (target.y - f.y) * k;
}

// `pointer()` is the mouse (null without one); `canvas(w, h)` makes an off-screen canvas (ctx.live.canvas)
export function lampScene({ pointer, canvas, rnd }) {
  let tile = null, r = rnd, W = 0, stepped = false;
  const f = { x: 0, y: 0 };
  return {
    init(w, h, hostRnd) {
      if (!r) r = hostRnd;
      W = w;
      if (!stepped) Object.assign(f, lampTarget(0, w, null));   // until it has moved the light stands at (W/2, 300), after a resize too
    },
    step(dt, time) {
      stepped = true;
      followStep(f, lampTarget(time, W, pointer ? pointer() : null), dt);
    },
    draw(g, w, h, view) {
      const top = view ? view.top : 0, bottom = view ? view.bottom : h;
      const grad = g.createRadialGradient(f.x, f.y, 0, f.x, f.y, RADIUS);
      grad.addColorStop(0, 'rgba(238,240,245,.07)');
      grad.addColorStop(1, 'rgba(238,240,245,0)');
      g.fillStyle = grad;
      g.fillRect(0, top, w, bottom - top);
      if (!tile) tile = grainTile(canvas(GRAIN, GRAIN), r);
      drawGrain(g, tile, w, h, GRAIN_ALPHA, { top, bottom });
    },
  };
}
