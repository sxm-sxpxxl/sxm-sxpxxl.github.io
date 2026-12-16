// The Contact background: a soft dark vignette and a still grain, drawn once (and again when the page changes size).

import { GRAIN, grainTile, drawGrain } from './paper.js';

export const GRAIN_ALPHA = 0.035;
const EDGE = 0.35;   // how dark the far edge of the vignette is (black at this opacity); the stop below spells it out

export function vignette(W, H) {
  return { x0: W / 2, y0: 320, r0: 120, x1: W / 2, y1: 360, r1: Math.max(W, H) * 0.75, edge: EDGE };
}

// `canvas(w, h)` makes an off-screen canvas (ctx.live.canvas); the grain tile is made on the first frame, once per scene
export function quietScene({ canvas, rnd }) {
  let tile = null, r = rnd;
  return {
    still: true,
    init(W, H, hostRnd) { if (!r) r = hostRnd; },
    draw(g, W, H) {
      const v = vignette(W, H);
      const grad = g.createRadialGradient(v.x0, v.y0, v.r0, v.x1, v.y1, v.r1);
      grad.addColorStop(0, 'rgba(0,0,0,0)');
      grad.addColorStop(1, 'rgba(0,0,0,.35)');
      g.fillStyle = grad;
      g.fillRect(0, 0, W, H);
      if (!tile) tile = grainTile(canvas(GRAIN, GRAIN), r);
      drawGrain(g, tile, W, H, GRAIN_ALPHA);
    },
  };
}
