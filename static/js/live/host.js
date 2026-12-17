// The living background: one canvas behind the page and the scene drawn on it, ~30 frames a second.
// A scene is { init(W, H, rnd), step(dt, t), draw(g, W, H) }; one with `still: true` has no step and is drawn after init and after each resize. Time, frames and the page size all come from outside,
// so the loop runs in node tests. No canvas or no 2D context gives an inert host.

export const FRAME_MS = 1000 / 30;
export const MAX_DT = 0.1;   // after a hidden spell the scene advances by this much, not by the whole gap
const MAX_SIDE = 8192;       // a very tall page lowers the pixel ratio instead of asking for a huge canvas
export const MAX_AREA = 8e6; // nor more pixels than this in all (the canvas is the window wide and the page tall)
// the pixel ratio the soft backgrounds are drawn at: a phone measured at ~8-30 frames a second at its own 2.6-3x and
// ~60 at 1x (the grain, the lamp light and the pencil look the same), so a touch screen draws at 1x; a desktop at up to 2x
export const backgroundDpr = (ratio, touch) => Math.min(touch ? 1 : 2, ratio || 1);
export const BUCKET = 512;   // the backing store's height goes up in steps of this many CSS px, so a fold does not
                             // reallocate it on every tick; the drawing is stretched onto the CSS box exactly
export const SETTLE_MS = 150; // a still scene (or reduced motion) repaints once the page height has not changed for this long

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

export const VIEW_MARGIN = 200;  // px of the page above and below the window that a scene still draws

// `view` gives the window's band of the page, { top, bottom } in the canvas's CSS px (by default from the canvas's place
// and the window's height); `win` is told of scrolling, which under reduced motion repaints the scene (there is no loop then).
export function createLiveHost({ canvas, raf, now, setTimeout: setT = (fn, ms) => globalThis.setTimeout(fn, ms), clearTimeout: clearT = (id) => globalThis.clearTimeout(id), dpr = 1, reduced = false, hidden = () => false, size, rnd = defaultRnd, view, win }) {
  const g = canvas && canvas.getContext ? canvas.getContext('2d') : null;
  if (!g) return { use() {}, resize: () => false, stop() {} };

  let scene = null, ready = false, gen = 0, last = null, t = 0, W = 0, H = 0, warned = false;
  const measure = size || (() => canvas.getBoundingClientRect());
  const viewOf = view || (() => {
    const top = -measure().top, h = typeof globalThis.innerHeight === 'number' ? globalThis.innerHeight : H;
    return { top, bottom: top + h };
  });
  // the window's band plus the margin, cut to the page
  const band = () => {
    const v = viewOf();
    return { top: Math.max(0, v.top - VIEW_MARGIN), bottom: Math.min(H, v.bottom + VIEW_MARGIN) };
  };
  // the backing store: assigned only when it changes, since every assignment clears and reallocates it
  const store = (w, h) => {
    let changed = false;
    if (canvas.width !== w) { canvas.width = w; changed = true; }
    if (canvas.height !== h) { canvas.height = h; changed = true; }
    return changed;
  };

  // refits the canvas to the container; returns null when nothing changed, else { wide, stored } (did the width change, did the backing store change, which clears it)
  const fit = (force) => {
    const r = measure();
    const w = r.width, h = r.height;
    if (!(w > 0 && h > 0)) return null;
    const wide = force || Math.abs(w - W) >= 1;
    if (!force && !wide && Math.abs(h - H) < 1) return null;
    W = w; H = h;
    const hb = Math.ceil(H / BUCKET) * BUCKET;   // the scale follows the bucket too, or the width would change on every tick
    const scale = Math.min(dpr, MAX_SIDE / Math.max(W, hb), Math.sqrt(MAX_AREA / (W * hb)));
    const stored = store(Math.max(1, Math.round(W * scale)), Math.max(1, Math.round(hb * scale)));
    return { wide, stored };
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
    g.setTransform(canvas.width / W, 0, 0, canvas.height / H, 0, 0);   // the store onto the page's W x H, whatever its bucket
    g.clearRect(0, 0, W, H);
    scene.draw(g, W, H, band());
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
    if (reduced || scene.still) paint(); else loop(gen);   // a still scene is drawn now and when the page changes, no more
  };
  // a repaint after the page height stopped changing (a fold animates it on every frame); a newer resize, use() or stop() drops it
  let settleId = null;
  const unsettle = () => { if (settleId !== null) { clearT(settleId); settleId = null; } };
  const settle = () => {
    unsettle();
    const mine = gen;
    settleId = setT(() => {
      settleId = null;
      if (mine !== gen || !scene || !ready) return;
      paint();
    }, SETTLE_MS);
  };
  const clear = () => {
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.clearRect(0, 0, canvas.width, canvas.height);
  };
  // no scene: no pixels at all (the next scene refits from nothing)
  const empty = () => { W = H = 0; store(0, 0); };

  // under reduced motion nothing repaints on its own: a scroll asks for one repaint at the next frame, however many scrolls
  let scrollGen = -1;
  const onScroll = () => {
    if (!reduced || !scene || !ready || scene.still || scrollGen === gen) return;
    const mine = scrollGen = gen;
    raf(() => {
      scrollGen = -1;
      if (mine !== gen || !scene || !ready) return;
      paint();
    });
  };
  if (win && reduced) win.addEventListener('scroll', onScroll, { passive: true });

  return {
    use(next) {
      gen++; unsettle();
      scene = next || null;
      ready = false;
      clear();
      if (scene) begin(); else empty();
    },
    resize() {
      if (!scene) { empty(); return false; }
      if (!ready) { begin(); return ready; }
      const f = fit(false);
      if (!f) return false;
      // a taller or shorter page keeps the scene's data; only a new width starts it over
      if (f.wide) { if (!guard(() => scene.init(W, H, rnd))) return true; }
      else if (scene.resize && !guard(() => scene.resize(W, H))) return true;
      // a new width or a reallocated store has cleared the canvas: drawn in this very call, so it never shows empty.
      // Otherwise only the height moved: the loop paints it at the next frame, a still scene waits for the page to settle
      if (f.wide || f.stored) { unsettle(); paint(); }
      else if (reduced || scene.still || !scene.step) settle();
      return true;
    },
    stop() { gen++; unsettle(); scene = null; ready = false; },
  };
}
