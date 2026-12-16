// The living background: one canvas behind the page and the scene drawn on it, ~30 frames a second.
// A scene is { init(W, H, rnd), step(dt, t), draw(g, W, H) }. Time, frames and the page size all come from outside,
// so the loop runs in node tests. No canvas or no 2D context gives an inert host.

export const FRAME_MS = 1000 / 30;
export const MAX_DT = 0.1;   // after a hidden spell the scene advances by this much, not by the whole gap
const MAX_SIDE = 8192;       // a very tall page lowers the pixel ratio instead of asking for a huge canvas

const defaultRnd = (a, b) => a + Math.random() * (b - a);

export function createLiveHost({ canvas, raf, now, dpr = 1, reduced = false, hidden = () => false, size, rnd = defaultRnd }) {
  const g = canvas && canvas.getContext ? canvas.getContext('2d') : null;
  if (!g) return { use() {}, resize: () => false, stop() {} };

  let scene = null, ready = false, gen = 0, last = null, t = 0, W = 0, H = 0, scale = 1;
  const measure = size || (() => canvas.getBoundingClientRect());

  const fit = (force) => {
    const r = measure();
    const w = r.width, h = r.height;
    if (!(w > 0 && h > 0)) return false;
    if (!force && Math.abs(w - W) < 1 && Math.abs(h - H) < 1) return false;
    W = w; H = h;
    scale = Math.min(dpr, MAX_SIDE / Math.max(W, H));
    canvas.width = Math.round(W * scale);
    canvas.height = Math.round(H * scale);
    return true;
  };
  const paint = () => {
    g.setTransform(scale, 0, 0, scale, 0, 0);
    g.clearRect(0, 0, W, H);
    scene.draw(g, W, H);
  };
  const loop = (mine) => {
    raf(() => {
      if (mine !== gen) return;
      if (hidden()) { loop(mine); return; }
      const n = now();
      if (last !== null && n - last < FRAME_MS) { loop(mine); return; }
      const dt = last === null ? 0 : Math.min(MAX_DT, (n - last) / 1000);
      last = n; t += dt;
      scene.step(dt, t);
      paint();
      loop(mine);
    });
  };
  const begin = () => {
    ready = false;
    if (!fit(true)) return;   // the page has no size yet: resize() starts it
    scene.init(W, H, rnd);
    ready = true;
    t = 0; last = null;
    if (reduced) paint(); else loop(gen);
  };
  const clear = () => {
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.clearRect(0, 0, canvas.width, canvas.height);
  };

  return {
    use(next) {
      gen++;
      scene = next || null;
      ready = false;
      clear();
      if (scene) begin();
    },
    resize() {
      if (!scene) return false;
      if (!ready) { begin(); return ready; }
      if (!fit(false)) return false;
      scene.init(W, H, rnd);
      paint();   // the new size is drawn in this very call, not at the next frame
      return true;
    },
    stop() { gen++; scene = null; ready = false; },
  };
}
