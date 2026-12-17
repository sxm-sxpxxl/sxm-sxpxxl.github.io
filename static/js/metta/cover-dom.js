// The ash on the Metta Corpse games' text, on the page (the model is cover.js). A canvas over the whole #p-metta draws
// each closed game's text under the ash that still lies on it, then the ash: what lies still from a cached canvas, the
// swept grains one by one, both trembling with the logo (filmShift). A pressed mouse or a finger on a closed game is the
// hand; a wiped game opens (.open: the page's own text shows and can be selected) until its ash starts back.
// Time, frames, the layout and the rasters come from outside, so all of it runs in node tests; domLayout and
// canvasRaster are the browser's own measure and raster.

import { buildCover, stepCover, blowCover, maskAlpha, shiftCover, nearly, onlyMoved } from './cover.js';
import { filmShift } from './film.js';
import { afterBoot } from '../pages.js';
import { holdDrag } from '../hold-drag.js';
import { FRAME_MS, MAX_DT, MAX_AREA } from '../live/host.js';

const ASHC = 'rgb(206,199,189)', MAX_V = 1500, CHECK_S = 0.5;
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const defaultRnd = (a, b) => a + Math.random() * (b - a);

// the canvas's backing store: whole device pixels, a pixel ratio of at most 2, and no more than MAX_AREA in all
export function storeSize(w, h, dpr) {
  const s = Math.min(2, dpr || 1, Math.sqrt(MAX_AREA / (w * h)));
  const width = Math.max(1, Math.floor(w * s)), height = Math.max(1, Math.floor(h * s));
  return { width, height, scale: width / w };
}

// one flake of the pile, its polygon in units of its size
function drawPile(c, f, x, y, rot, sc) {
  c.save(); c.translate(x, y); c.rotate(rot); c.scale(f.s, f.s * sc);
  c.beginPath(); c.moveTo(f.pts[0], f.pts[1]);
  for (let i = 2; i < f.pts.length; i += 2) c.lineTo(f.pts[i], f.pts[i + 1]);
  c.closePath(); c.fill(); c.restore();
}

// The games' text as the model's layout, in the coordinates of `box` (the ash canvas's client rect): each game's text
// box, its big letters where the ::before stands, and its lines (runs), each line of each text node in the font and
// colour of its parent, found by the client rects of its characters. Measured with the page's text in its own colours:
// ash-cover is off for this moment and back on in the same task, so nothing is painted in between. `ei` is the index of
// the entry; no element goes into the layout (it is compared by value).
export function domLayout(page, box) {
  const doc = page.ownerDocument, win = doc.defaultView, out = [], had = page.classList.contains('ash-cover');
  const fontOf = (cs) => `${cs.fontStyle} ${cs.fontWeight} ${cs.fontSize} ${cs.fontFamily}`;
  if (had) page.classList.remove('ash-cover');
  try {
    [...page.querySelectorAll('.mc-entry')].forEach((e, ei) => {
      const els = [...e.querySelectorAll('h3, p')], runs = [];
      let L = 1e9, T = 1e9, R = -1e9, B = -1e9;
      for (const el of els) {
        const r = el.getBoundingClientRect();
        if (!r.width) continue;
        L = Math.min(L, r.left); T = Math.min(T, r.top); R = Math.max(R, r.right); B = Math.max(B, r.bottom);
      }
      if (R <= L) return;
      const rg = doc.createRange();
      for (const el of els) {
        const tw = doc.createTreeWalker(el, 4 /* NodeFilter.SHOW_TEXT */);
        for (let n = tw.nextNode(); n; n = tw.nextNode()) {
          const str = n.textContent;
          if (!str.trim()) continue;
          const pcs = win.getComputedStyle(n.parentElement), font = fontOf(pcs);
          let cur = null;
          for (let i = 0; i < str.length; i++) {
            rg.setStart(n, i); rg.setEnd(n, i + 1);
            const rs = rg.getClientRects();
            if (!rs.length) continue;
            const r = rs[0];
            if (!cur || Math.abs(r.top - cur.top) > 2) {
              if (cur) runs.push(cur);
              cur = { s: '', top: r.top, x: r.left - box.left, y: r.top - box.top, font, size: parseFloat(pcs.fontSize),
                color: pcs.color, ls: pcs.letterSpacing };
            }
            cur.s += str[i];
          }
          if (cur) runs.push(cur);
        }
      }
      const er = e.getBoundingClientRect(), cs = win.getComputedStyle(e, '::before');
      out.push({ ei, x: L - box.left, y: T - box.top, w: R - L, h: B - T,
        letter: { text: e.dataset.ab, x: er.left - box.left + parseFloat(cs.left), y: er.top - box.top + parseFloat(cs.top),
          size: parseFloat(cs.fontSize), font: fontOf(cs), ls: cs.letterSpacing },
        runs: runs.map(({ top, ...r }) => r) });
    });
  } finally {
    if (had) page.classList.add('ash-cover');
  }
  return out;
}

// The rasters the model asks for. letter(): the big letters at 1 raster px per CSS px, (10, 10) standing for letter.x,
// letter.y. text(): the field's lines at `scale` canvas px per CSS px, drawn from a whole canvas pixel (x0, y0) so that
// the drawn text falls on the same device pixels as the page's own; the canvas is kept for drawing every frame.
export function canvasRaster({ doc, scale }) {
  const ls = (v) => (!v || v === 'normal' ? '0px' : v);
  const alphaOf = (d) => { const a = new Uint8Array(d.length / 4); for (let i = 0; i < a.length; i++) a[i] = d[i * 4 + 3]; return a; };
  return {
    letter(l) {
      const c = doc.createElement('canvas'), x = c.getContext('2d', { willReadFrequently: true });
      x.font = l.font;
      const mt = x.measureText(l.text), asc = mt.fontBoundingBoxAscent, desc = mt.fontBoundingBoxDescent;
      const w = Math.ceil(mt.width) + 40, h = Math.ceil(Math.max(l.size, asc + desc)) + 20;
      c.width = w; c.height = h;
      x.font = l.font; x.letterSpacing = ls(l.ls); x.textBaseline = 'alphabetic'; x.fillStyle = '#fff';
      x.fillText(l.text, 10, 10 + (l.size - (asc + desc)) / 2 + asc);
      return { w, h, alpha: alphaOf(x.getImageData(0, 0, w, h).data), ox: 10, oy: 10 };
    },
    text(f) {
      const x0 = Math.floor(f.x * scale) / scale, y0 = Math.floor(f.y * scale) / scale;
      const w = Math.max(1, Math.ceil((f.x + f.w - x0) * scale)), h = Math.max(1, Math.ceil((f.y + f.h - y0) * scale));
      const c = doc.createElement('canvas');
      c.width = w; c.height = h;
      const x = c.getContext('2d', { willReadFrequently: true });
      x.setTransform(scale, 0, 0, scale, 0, 0);
      for (const r of f.runs) {
        x.font = r.font; x.fillStyle = r.color; x.letterSpacing = ls(r.ls); x.textBaseline = 'alphabetic';
        x.fillText(r.s, r.x - x0, r.y - y0 + x.measureText(r.s).fontBoundingBoxAscent);
      }
      return { w, h, alpha: alphaOf(x.getImageData(0, 0, w, h).data), scale, canvas: c, x0, y0 };
    },
  };
}

// A closed game is also opened from the keyboard: it takes focus (tabindex 0, only while the ash is on), and Enter or
// space blow its ash away through the model (blowCover), with no sweep sound: it is not a hand.
// mountCover(page, opts) → { stop(), frame(dt) }. onSweep(speed, touched, dt) is called on every frame with a hand,
// and onSweep(0, 0, 0) when the hand is let go, a game opens, or on stop(). Nothing is measured before the boot ends.
export function mountCover(page, { doc, win, raf, now, coarse = false, onSweep = () => {}, layout = domLayout,
  raster = canvasRaster, rnd = defaultRnd,
  setTimeout: setTimer = (fn, ms) => globalThis.setTimeout(fn, ms), clearTimeout: clearTimer = (id) => globalThis.clearTimeout(id),
  step = stepCover /* test-only: stands in for the model's step */ }) {
  const keep = coarse ? 0.88 : 0.95;
  const list = page.querySelector('.mc-list'), pic = page.querySelector('.mc-pic');
  const entries = () => [...page.querySelectorAll('.mc-entry')];
  const booting = () => doc.documentElement.classList.contains('boot');
  const offs = [];
  const on = (t, type, fn) => { t.addEventListener(type, fn); offs.push(() => t.removeEventListener(type, fn)); };
  let dead = false, gen = 0, last = null, T = 0, next = 0, visible = true, resting = false, warned = false, io = null;
  let cv = null, g = null, cache = null, cc = null, W = 0, H = 0, dpr = 0, sx = 1, sy = 1;
  let m = null, lay = null, els = [], art = [], hand = null;
  let redraw = true, wasMoving = false, lastShift = [NaN, NaN];
  let rest = false;   // every grain home and no hand at the last step: the model is not stepped until something wakes it
  const askCheck = () => { next = 0; };   // the next frame checks the layout

  // ---- the canvas and the cache ----
  const fit = () => {
    const r = page.getBoundingClientRect(), w = Math.floor(r.width), h = Math.floor(r.height), d = win.devicePixelRatio || 1;
    if (!(w > 0 && h > 0) || (w === W && h === H && d === dpr)) return false;
    W = w; H = h; dpr = d;
    const s = storeSize(W, H, dpr);
    cv.style.width = `${W}px`; cv.style.height = `${H}px`;
    if (cv.width !== s.width) cv.width = s.width;
    if (cv.height !== s.height) cv.height = s.height;
    sx = s.width / W; sy = s.height / H;
    cache = doc.createElement('canvas'); cache.width = s.width; cache.height = s.height;
    cc = cache.getContext('2d');
    return true;
  };
  const cacheAll = () => {
    cc.setTransform(1, 0, 0, 1, 0, 0); cc.clearRect(0, 0, cache.width, cache.height);
    cc.setTransform(sx, 0, 0, sy, 0, 0); cc.fillStyle = ASHC;
    for (const f of m.frags) if (f.home) { cc.globalAlpha = f.a; drawPile(cc, f, f.hx, f.hy, f.rot0, f.lie); }
    cc.globalAlpha = 1;
    m.stale = false; m.in.length = 0; m.out.length = 0; m.dirty = null;
  };
  // a box some grains left: cleared to whole store pixels, the grains still lying in it drawn again
  const cacheFix = (d) => {
    const X0 = Math.floor(d.x0 * sx), Y0 = Math.floor(d.y0 * sy), X1 = Math.ceil(d.x1 * sx), Y1 = Math.ceil(d.y1 * sy);
    cc.save(); cc.setTransform(1, 0, 0, 1, 0, 0);
    cc.beginPath(); cc.rect(X0, Y0, X1 - X0, Y1 - Y0); cc.clip(); cc.clearRect(X0, Y0, X1 - X0, Y1 - Y0);
    cc.setTransform(sx, 0, 0, sy, 0, 0); cc.fillStyle = ASHC;
    const x0 = X0 / sx, y0 = Y0 / sy, x1 = X1 / sx, y1 = Y1 / sy;
    for (const f of m.frags) {
      if (!f.home || f.hx + f.s < x0 || f.hx - f.s > x1 || f.hy + f.s < y0 || f.hy - f.s > y1) continue;
      cc.globalAlpha = f.a; drawPile(cc, f, f.hx, f.hy, f.rot0, f.lie);
    }
    cc.restore();
  };
  const cacheIn = (f) => { cc.fillStyle = ASHC; cc.globalAlpha = f.a; drawPile(cc, f, f.hx, f.hy, f.rot0, f.lie); cc.globalAlpha = 1; };

  // the drawing aids of a block: its text canvas (from the raster), a canvas to mask it in and the mask (gw x gh)
  const artOf = (t, B) => {
    if (!t || !t.canvas) return null;
    const tmp = doc.createElement('canvas'), mask = doc.createElement('canvas');
    tmp.width = t.canvas.width; tmp.height = t.canvas.height; mask.width = B.gw; mask.height = B.gh;
    const mctx = mask.getContext('2d');
    return { text: t.canvas, x0: t.x0, y0: t.y0, sc: t.scale, tmp, tctx: tmp.getContext('2d'), mask, mctx, img: mctx.createImageData(B.gw, B.gh) };
  };
  // the text of every block drawn again where the block now stands (after a shift or a new pixel ratio)
  const retext = () => {
    const R = raster({ doc, scale: sx });
    art = m.blocks.map((B, i) => artOf(R.text({ x: B.x, y: B.y, w: B.w, h: B.h, runs: lay[i].runs }), B));
  };

  // ---- the layout, checked twice a second ----
  const check = () => {
    next = T + CHECK_S;
    const resized = fit();
    if (!W) return;
    const L = layout(page, cv.getBoundingClientRect());
    const fontsIn = L.length > 0 && (!doc.fonts || L.every(l => doc.fonts.check(l.letter.font) && l.runs.every(r => doc.fonts.check(r.font))));
    if (fontsIn && !(lay && nearly(L, lay))) {
      if (m && lay && onlyMoved(L, lay)) {   // only moved: the ash goes along, swept grains and all
        shiftCover(m, L.map((l, i) => [l.x - lay[i].x, l.y - lay[i].y]));
        lay = L; retext();
      } else {
        const R = raster({ doc, scale: sx }), texts = [];
        m = buildCover(L, { rnd, raster: { letter: (l) => R.letter(l), text: (f) => { const t = R.text(f); texts.push(t); return t; } } });
        lay = L; art = m.blocks.map((B, i) => artOf(texts[i], B));
        for (const e of entries()) if (e.classList.contains('open')) { e.classList.remove('open'); dropSelection(e); }
      }
      const all = entries();
      els = L.map((l, i) => all[l.ei ?? i]);
      page.classList.add('ash-cover');
      for (const e of all) e.setAttribute('tabindex', '0');
      cacheAll(); redraw = true; rest = false;
    } else if (resized && m) { retext(); cacheAll(); redraw = true; }
  };

  // ---- the hand ----
  const at = (e) => { const r = cv.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; };
  const closedEntry = (e) => {
    const en = e.target && typeof e.target.closest === 'function' ? e.target.closest('.mc-entry') : null;
    return m && page.classList.contains('ash-cover') && en && !en.classList.contains('open') ? en : null;
  };
  const press = (e) => {
    if (!closedEntry(e)) return;
    if (e.pointerType === 'mouse' && e.button !== 0) return;   // only the main button wipes
    const [x, y] = at(e);
    hand = { x, y, px: x, py: y, touch: e.pointerType === 'touch', fresh: true };
    rest = false;
  };
  // a mouse whose main button is up (its pointerup swallowed by a context menu or a lost focus) lets the hand go:
  // hovering wipes nothing
  const moveTo = (e) => {
    if (!hand) return;
    if (e.pointerType === 'mouse' && !(e.buttons & 1)) { letGo(); return; }
    [hand.x, hand.y] = at(e);
  };
  const letGo = () => { if (!hand) return; hand = null; onSweep(0, 0, 0); };
  // ---- the keyboard ----
  // the ash is blown off the focused closed game; the model must step again, and a hand still down is let go first
  const wake = () => { rest = false; };
  const blow = (en) => {
    const bi = els.indexOf(en);
    if (bi < 0 || en.classList.contains('open')) return false;
    letGo();
    blowCover(m, bi, rnd);
    wake();
    return true;
  };
  const onKey = (e) => {
    if ((e.key !== 'Enter' && e.key !== ' ') || e.ctrlKey || e.altKey || e.metaKey) return;
    const en = closedEntry(e);
    if (!en) return;
    if (e.key === ' ') e.preventDefault();   // the page does not scroll
    if (!e.repeat) blow(en);
  };
  // a selection in the entry, or one reaching into it from outside, is let go
  const dropSelection = (e) => {
    const sel = typeof win.getSelection === 'function' ? win.getSelection() : null;
    if (!sel || !sel.rangeCount) return;
    const inside = typeof sel.containsNode === 'function' ? sel.containsNode(e, true) || e.contains(sel.anchorNode) : e.contains(sel.anchorNode);
    if (inside) sel.removeAllRanges();
  };

  // ---- one frame ----
  const draw = (moving, sh) => {
    g.setTransform(sx, 0, 0, sy, 0, 0);
    g.clearRect(0, 0, W, H);
    // the text, as much as the ash lets through (an open game: the page's own text shows)
    m.blocks.forEach((B, bi) => {
      const a = art[bi];
      if (B.open || !a) return;
      const al = maskAlpha(B, keep);
      for (let i = 0; i < al.length; i++) a.img.data[i * 4 + 3] = al[i];
      a.mctx.putImageData(a.img, 0, 0);
      const tp = a.tctx;
      tp.globalCompositeOperation = 'copy'; tp.drawImage(a.text, 0, 0);
      tp.globalCompositeOperation = 'destination-in'; tp.imageSmoothingEnabled = true;
      tp.drawImage(a.mask, (B.x - a.x0) * a.sc, (B.y - a.y0) * a.sc, B.w * a.sc, B.h * a.sc);
      tp.globalCompositeOperation = 'source-over';
      g.drawImage(a.tmp, a.x0, a.y0, a.tmp.width / a.sc, a.tmp.height / a.sc);
    });
    // the ash over it, trembling with the logo: what lies still from the cache, the moving grains one by one
    g.drawImage(cache, sh[0], sh[1], W, H);
    g.fillStyle = ASHC;
    for (const f of moving) {
      const off = Math.min(1, (Math.abs(f.x - f.hx) + Math.abs(f.y - f.hy)) / 80);
      g.globalAlpha = f.a * (1 - 0.35 * off);
      drawPile(g, f, f.x + sh[0], f.y + sh[1], f.rot, Math.abs(Math.cos(f.fl)) * 0.8 + 0.2);
    }
    g.globalAlpha = 1;
  };

  const frame = (dt) => {
    if (dead || !cv || booting()) return;
    T += dt;
    if (T >= next) check();
    if (!m) return;
    let brush = null;
    if (hand) {   // the hand's velocity: its move since the last frame over the step; none in the frame of the press
      const fresh = hand.fresh || !(dt > 0);
      const vx = fresh ? 0 : clamp((hand.x - hand.px) / dt, -MAX_V, MAX_V), vy = fresh ? 0 : clamp((hand.y - hand.py) / dt, -MAX_V, MAX_V);
      hand.fresh = false; hand.px = hand.x; hand.py = hand.y;
      brush = { x: hand.x, y: hand.y, vx, vy, touch: hand.touch };
    }
    const st = rest ? { touched: 0, moving: [], opened: [], closed: [] } : step(m, dt, T, brush);
    if (brush) onSweep(Math.sqrt(brush.vx * brush.vx + brush.vy * brush.vy), st.touched, dt);
    for (const bi of st.opened) {
      if (els[bi]) els[bi].classList.add('open');
      hand = null; onSweep(0, 0, 0);
    }
    for (const bi of st.closed) if (els[bi]) { els[bi].classList.remove('open'); dropSelection(els[bi]); }
    if (st.opened.length || st.closed.length) redraw = true;
    // the cache: grains back home drawn in first, then the boxes grains left cleared and redrawn (the other order
    // would draw a grain back home twice), and all of it clean once nothing moves
    for (const f of m.in) cacheIn(f);
    m.in.length = 0;
    if (m.dirty) cacheFix(m.dirty);
    m.dirty = null; m.out.length = 0;
    if (!st.moving.length && m.stale) cacheAll();
    if (!hand && !st.moving.length) rest = true;
    // an empty frame (no hand, nothing flying or just landed, the same film shift) is not drawn again
    const sh = filmShift(pic);
    const need = redraw || brush || st.moving.length > 0 || wasMoving || sh[0] !== lastShift[0] || sh[1] !== lastShift[1];
    wasMoving = st.moving.length > 0;
    if (!need) return;
    redraw = false; lastShift = sh;
    draw(st.moving, sh);
  };

  // a measure or a frame that throws stops the ash and leaves the page's text plain, not the page broken
  const safe = (fn) => {
    try { fn(); return true; } catch (e) {
      if (!warned) { warned = true; console.warn('metta ash stopped:', e); }
      gen++; m = null;
      page.classList.remove('ash-cover');
      for (const x of entries()) { x.classList.remove('open'); x.removeAttribute('tabindex'); }
      if (g) { g.setTransform(1, 0, 0, 1, 0, 0); g.clearRect(0, 0, cv.width, cv.height); }
      return false;
    }
  };
  // ~30 frames a second; none on a hidden tab or under the boot screen (checked each frame), and with the list off
  // screen the loop rests, asking for no frames at all, until the observer sees it again; a step of at most MAX_DT
  // after a pause
  const loop = (mine) => raf(() => {
    if (mine !== gen) return;
    if (!visible) { resting = true; return; }
    if (doc.hidden || booting()) { loop(mine); return; }
    const n = now();
    if (last !== null && n - last < FRAME_MS) { loop(mine); return; }
    const dt = last === null ? 0 : Math.min(MAX_DT, (n - last) / 1000);
    last = n;
    if (safe(() => frame(dt))) loop(mine);
  });

  const start = () => {
    if (dead) return;
    cv = doc.createElement('canvas');
    cv.classList.add('mc-ash');
    cv.setAttribute('aria-hidden', 'true');
    g = cv.getContext('2d');
    if (!g) { cv = null; return; }   // no 2D context: the text stays as it is
    page.appendChild(cv);
    const area = list || page;
    // the hand is followed over the whole window: a wipe may run past the list and back
    // a finger held 300 ms on a closed game (within 10 px) drags: the page stops scrolling and the hand wipes in any
    // direction (a quick vertical swipe still scrolls, by touch-action: pan-y). The hold ends with the finger, letting go.
    const hd = holdDrag(area, { setTimeout: setTimer, clearTimeout: clearTimer, accept: closedEntry, onDrag: (on) => { if (!on) letGo(); } });
    offs.push(hd.stop);
    on(area, 'pointerdown', press); on(win, 'pointermove', moveTo);
    on(area, 'keydown', onKey);
    on(win, 'resize', askCheck);
    on(win, 'pointerup', letGo); on(win, 'pointercancel', letGo); on(win, 'blur', letGo);
    if (list && typeof win.IntersectionObserver === 'function') {
      io = new win.IntersectionObserver((es) => {
        if (!es.length) return;
        visible = es[es.length - 1].isIntersecting;
        if (visible) askCheck();
        if (visible && resting && !dead) { resting = false; loop(gen); }
      });
      io.observe(list);
    }
    if (safe(check)) loop(gen);   // the first build at once, even with the list off screen
  };
  const forget = afterBoot(doc, start);

  return {
    frame,
    stop() {
      if (dead) return;
      dead = true; gen++;
      forget();
      for (const f of offs) f();
      offs.length = 0;
      if (io) io.disconnect();
      if (cv) cv.remove();
      page.classList.remove('ash-cover');
      for (const e of entries()) { e.classList.remove('open'); e.removeAttribute('tabindex'); }
      hand = null;
      onSweep(0, 0, 0);
    },
  };
}
