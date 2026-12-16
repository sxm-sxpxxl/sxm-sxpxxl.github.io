// The breathing paper: one fixed layer over the living background and under the page, on every tab. A 180 px tile of
// black and white specks with random alpha, laid as its background at a faint opacity; three times a second the tile
// jumps to a random offset, so the paper seems to breathe. The shuffle waits on a hidden tab and under the boot screen
// (the grain itself shows: it is the paper); under reduced motion the paper stays still. Time and randomness come in
// from outside, so it runs in node tests.

export const GRAIN_TILE = 180;
export const GRAIN_OPACITY = 0.03;
export const GRAIN_FPS = 3;

const defaultRnd = (a, b) => a + Math.random() * (b - a);

// fills `canvas` (GRAIN_TILE x GRAIN_TILE): each pixel black or white, with an alpha of 0-255
export function noiseTile(canvas, rnd = defaultRnd) {
  canvas.width = canvas.height = GRAIN_TILE;
  const x = canvas.getContext('2d'), d = x.createImageData(GRAIN_TILE, GRAIN_TILE);
  for (let i = 0; i < d.data.length; i += 4) {
    const v = rnd(0, 1) < 0.5 ? 0 : 255;
    d.data[i] = d.data[i + 1] = d.data[i + 2] = v;
    d.data[i + 3] = Math.floor(rnd(0, 256));
  }
  x.putImageData(d, 0, 0);
  return canvas;
}

// the shell's own pause: a hidden browser tab, or the boot screen still up
export const pausedOf = (doc) => () => !!doc.hidden || doc.documentElement.classList.contains('boot');

// moves `el`'s background to a random whole-pixel offset GRAIN_FPS times a second. Returns { stop }.
export function breathe(el, { raf, now, paused = () => false, reduced = false, rnd = defaultRnd }) {
  const shuffle = () => {
    const at = () => Math.min(GRAIN_TILE - 1, Math.floor(rnd(0, GRAIN_TILE)));
    el.style.backgroundPosition = `${at()}px ${at()}px`;
  };
  shuffle();   // one place to start from; under reduced motion it stays there
  let dead = false, last = null;
  const tick = () => {
    if (dead) return;
    if (!paused()) {
      const n = now();
      if (last === null || n - last >= 1000 / GRAIN_FPS) {
        if (last !== null) shuffle();
        last = n;
      }
    }
    raf(tick);
  };
  if (!reduced) raf(tick);
  return { stop() { dead = true; } };
}

// the layer right after #bg in the shell: the tile is made once and handed over as a data URL
export function mountBreath(doc, { raf, now, reduced = false, rnd = defaultRnd }) {
  const el = doc.getElementById('grain');
  if (!el) return { stop() {} };
  const tile = noiseTile(doc.createElement('canvas'), rnd);
  el.style.backgroundImage = `url(${tile.toDataURL()})`;
  el.style.opacity = String(GRAIN_OPACITY);
  return breathe(el, { raf, now, paused: pausedOf(doc), reduced, rnd });
}
