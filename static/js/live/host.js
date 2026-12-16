// The living background: one canvas behind the page and the scene drawn on it, ~30 frames a second.
// A scene is { init(W, H, rnd), step(dt, t), draw(g, W, H) }. Time, frames and the page size all come from outside,
// so the loop runs in node tests. No canvas or no 2D context gives an inert host.

export const FRAME_MS = 1000 / 30;
export const MAX_DT = 0.1;   // after a hidden spell the scene advances by this much, not by the whole gap
const MAX_SIDE = 8192;       // a very tall page lowers the pixel ratio instead of asking for a huge canvas

const defaultRnd = (a, b) => a + Math.random() * (b - a);

// Keeps the canvas on the page's size. A ResizeObserver on the container is not enough on its own (it may not fire in
// a background pane, or before late fonts and images settle), so the window's resize and load and the fonts promise
// refit as well. Returns a stop function.
export function watchSize(host, { container, ResizeObserver: RO, win, fonts }) {
  const run = () => host.resize();
  let ro = null;
  if (container && typeof RO === 'function') { ro = new RO(run); ro.observe(container); }
  if (win) { win.addEventListener('resize', run); win.addEventListener('load', run); }
  if (fonts && fonts.ready && fonts.ready.then) fonts.ready.then(run, () => {});
  return () => {
    if (ro) ro.disconnect();
    if (win) { win.removeEventListener('resize', run); win.removeEventListener('load', run); }
  };
}

export function createLiveHost({ canvas, raf, now, dpr = 1, reduced = false, hidden = () => false, size, rnd = defaultRnd }) {
  const g = canvas && canvas.getContext ? canvas.getContext('2d') : null;
  if (!g) return { use() {}, resize: () => false, stop() {} };

  let scene = null, ready = false, gen = 0, last = null, t = 0, W = 0, H = 0, scale = 1, warned = false;
  const measure = size || (() => canvas.getBoundingClientRect());

  // refits the canvas to the container; returns null when nothing changed, else { wide } (did the width change)
  const fit = (force) => {
    const r = measure();
    const w = r.width, h = r.height;
    if (!(w > 0 && h > 0)) return null;
    const wide = force || Math.abs(w - W) >= 1;
    if (!force && !wide && Math.abs(h - H) < 1) return null;
    W = w; H = h;
    scale = Math.min(dpr, MAX_SIDE / Math.max(W, H));
    canvas.width = Math.round(W * scale);
    canvas.height = Math.round(H * scale);
    return { wide };
  };
  // a scene that throws must not take the page with it: warn once, drop it, stop the loop
  const guard = (fn) => {
    try { fn(); return true; } catch (e) {
      if (!warned) { warned = true; console.warn('live background stopped:', e); }
      gen++; scene = null; ready = false;
      clear();   // no half-drawn frame stays on the canvas
      return false;
    }
  };
  const paint = () => guard(() => {
    g.setTransform(scale, 0, 0, scale, 0, 0);
    g.clearRect(0, 0, W, H);
    scene.draw(g, W, H);
  });
  const loop = (mine) => {
    raf(() => {
      if (mine !== gen) return;
      if (hidden()) { loop(mine); return; }
      const n = now();
      if (last !== null && n - last < FRAME_MS) { loop(mine); return; }
      const dt = last === null ? 0 : Math.min(MAX_DT, (n - last) / 1000);
      last = n; t += dt;
      if (!guard(() => scene.step(dt, t)) || !paint()) return;
      loop(mine);
    });
  };
  const begin = () => {
    ready = false;
    if (!fit(true)) return;   // the page has no size yet: resize() starts it
    if (!guard(() => scene.init(W, H, rnd))) return;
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
      if (!scene) return !!fit(false);   // no scene: the empty canvas still follows the page
      if (!ready) { begin(); return ready; }
      const f = fit(false);
      if (!f) return false;
      // a taller or shorter page keeps the scene's data; only a new width starts it over
      if (f.wide && !guard(() => scene.init(W, H, rnd))) return true;
      paint();   // the new size is drawn in this very call, not at the next frame
      return true;
    },
    stop() { gen++; scene = null; ready = false; },
  };
}
