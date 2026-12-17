// The neon of the SXM Tools logo under the pointer: the picture is cut into pieces in the browser (neon-cut.js) and
// drawn on one canvas in screen pixels. The target under the mouse (a piece, or a word of the motto) twitches with
// a crackle, then flares and burns, with the hum, while the pointer stays; it cools when the pointer leaves. A touch
// lights a target until the next touch, or until TOUCH_COOL_MS after it. A finger that stays put for HOLD_MS (within
// HOLD_SLOP px) starts a drag-light: the target under the finger is lit as it moves, the page does not scroll (touchmove
// is prevented only while the drag lasts), and the last target cools TOUCH_COOL_MS after the finger lifts. A finger that
// leaves the slop before the hold ends is a scroll, and the touched target keeps its plain cool-down. Nothing at all with reduced motion; nothing
// answers while html.boot is up.
// The ignition: at the first draw (so after the boot, every time the tab opens) every target starts unlit, as in a dip,
// and they light in steps (igniteSteps: the mark clockwise from the top, SXM, Tools, then the motto's words): the first step
// IGNITE_DELAY_MS after the draw, then one every IGNITE_GAP_MS (the motto's words IGNITE_WORD_GAP_MS apart). A step's targets start together with one crackle. Each lights
// with the plain twitch, and stays at its normal level (no flare: it is not a hover). A touch on a target still waiting
// lights it at once, and its own ignition is dropped.
// There are no timers for the look: a target's look is a function of time (neonLevel), so frames are asked for only while
// something changes, and a hidden browser tab neither piles anything up nor catches up.
// Ported from the prototype (`cut`, `layout`, `boxBlur`, `draw`, `touch`, mode `under-fire`).

import { cutLogo, hitAt, igniteSteps, neonLevel, neonMoving, AGAIN_MS, ANY_MS } from './neon-cut.js';
import { holdDrag, HOLD_MS, HOLD_SLOP } from '../hold-drag.js';

export { HOLD_MS, HOLD_SLOP };   // the hold gesture is shared (hold-drag.js)

const NEON_FILES = ['neon-crackle', 'neon-hum'];
export const IGNITE_DELAY_MS = 150;  // the first step lights this long after the first draw
export const IGNITE_GAP_MS = 60;     // and each next step this long after the previous
export const IGNITE_WORD_GAP_MS = 300;   // but the motto's words come slower: Intuitive. … Attentive. … Fast.
// the start of every step, in ms after the first draw: the first motto word follows the rest at the usual pace, each
// next one IGNITE_WORD_GAP_MS later. isWord(id) says whether a target is a motto word.
export function igniteDelays(steps, isWord) {
  let at = IGNITE_DELAY_MS, prevWord = false;
  return steps.map((ids, i) => {
    const w = ids.length > 0 && isWord(ids[0]);
    if (i) at += w && prevWord ? IGNITE_WORD_GAP_MS : IGNITE_GAP_MS;
    prevWord = w;
    return at;
  });
}
export const TOUCH_COOL_MS = 1500;   // a touched target cools by itself this long after the touch

// The cut is dear (a third of a second on a phone-class main thread), so it is made once per picture address and kept
// for the next visit to SXM Tools: address → Promise of the cut. A failure is not kept; the next mount tries again.
// An empty read (Safari sometimes hands back all-transparent pixels right after decode) is read again, and a cut with
// no pieces is a failure too: neither is kept, and the plain picture stays.
const cuts = new Map();
export const READ_TRIES = 3;
export const READ_RETRY_MS = 250;
const hasAlpha = (d) => { for (let i = 3; i < d.length; i += 4) if (d[i]) return true; return false; };
async function readFilled(img, doc, read, wait) {
  for (let n = 1; ; n++) {
    const px = await read(img, doc);
    if (px && px.data && hasAlpha(px.data)) return px;
    if (n >= READ_TRIES) throw new Error('the logo read back empty');
    await wait(READ_RETRY_MS);
  }
}
function cutOf(img, doc, read, wait) {
  const key = img.currentSrc || img.src || '';
  if (key && cuts.has(key)) return cuts.get(key);
  const p = readFilled(img, doc, read, wait).then((px) => {
    const c = cutLogo(px.data, px.width, px.height);
    if (!c || !c.pieces || !c.pieces.length) throw new Error('the logo has no pieces');
    return c;
  });
  if (key) { cuts.set(key, p); p.catch(() => { if (cuts.get(key) === p) cuts.delete(key); }); }
  return p;
}
const LAYOUTS_KEPT = 4;   // screen layouts kept with a cut (sizes: the desktop, the phone, a rotated phone…)

// the picture's pixels, once it is decoded (throws when it cannot be: broken, tainted, no 2D context)
export async function readPixels(img, doc) {
  await img.decode();
  const W = img.naturalWidth, H = img.naturalHeight;
  if (!W || !H) throw new Error('the logo has no size');
  const c = doc.createElement('canvas'); c.width = W; c.height = H;
  const g = c.getContext('2d', { willReadFrequently: true });
  if (!g) throw new Error('no 2D context');
  g.drawImage(img, 0, 0);
  return { data: g.getImageData(0, 0, W, H).data, width: W, height: H };
}

// three box blurs ≈ a gaussian; in place, edges held
export function boxBlur(m, w, h, r) {
  const t = new Float32Array(Math.max(w, h)), k = 1 / (2 * r + 1);
  for (let y = 0; y < h; y++) {
    const o = y * w; let acc = 0;
    for (let x = -r; x <= r; x++) acc += m[o + Math.min(w - 1, Math.max(0, x))];
    for (let x = 0; x < w; x++) { t[x] = acc * k; acc += m[o + Math.min(w - 1, x + r + 1)] - m[o + Math.max(0, x - r)]; }
    for (let x = 0; x < w; x++) m[o + x] = t[x];
  }
  for (let x = 0; x < w; x++) {
    let acc = 0;
    for (let y = -r; y <= r; y++) acc += m[Math.min(h - 1, Math.max(0, y)) * w + x];
    for (let y = 0; y < h; y++) { t[y] = acc * k; acc += m[Math.min(h - 1, y + r + 1) * w + x] - m[Math.max(0, y - r) * w + x]; }
    for (let y = 0; y < h; y++) m[y * w + x] = t[y];
  }
}

// The whole logo on one canvas, in screen pixels: the picture is scaled once and every screen pixel goes to the piece
// under its centre, so no two pieces share a pixel and nothing opens between them. The glow is shared out softly:
// each piece's own pixels blurred into a soft mask, a glow pixel split between the masks that reach it (a stroke's own
// pixels, alpha > 128, stay wholly its own). Each piece keeps two looks: lit, and dipped (the glow gone, the tube at
// a third of its colour). Throws when the canvas has no 2D context.
export function canvasRenderer({ crop, canvas, img, cut, doc }) {
  const g = canvas.getContext('2d');
  if (!g) throw new Error('no 2D context');
  const win = doc.defaultView || {};
  const { W, H, label: lab, pieces: pcs } = cut;
  const mk = (w, h) => { const c = doc.createElement('canvas'); c.width = w; c.height = h; return c; };
  let dev = new Map();
  return {
    // fits the canvas to the logo's box; true when it changed (a frame should follow)
    layout() {
      const r = crop.getBoundingClientRect();
      if (!r.width || !r.height) return false;
      const dpr = win.devicePixelRatio || 1, dw = Math.round(r.width * dpr), dh = Math.round(r.height * dpr);
      if (canvas.width === dw && canvas.height === dh && dev.size) return false;
      canvas.width = dw; canvas.height = dh;
      const kept = cut.layouts || (cut.layouts = new Map()), key = dw + 'x' + dh;
      if (kept.has(key)) { dev = kept.get(key); return true; }
      const og = mk(dw, dh).getContext('2d', { willReadFrequently: true });
      if (!og) throw new Error('no 2D context');
      og.imageSmoothingQuality = 'high';
      og.drawImage(img, 0, 0, dw, dh);
      const d = og.getImageData(0, 0, dw, dh).data;
      if (!hasAlpha(d)) throw new Error('the logo copy came back empty');   // not kept: the next layout copies afresh
      const dl = new Int32Array(dw * dh), sx = new Int32Array(dw);
      for (let x = 0; x < dw; x++) sx[x] = Math.min(W - 1, Math.floor((x + 0.5) * W / dw));
      for (let y = 0; y < dh; y++) {
        const row = Math.min(H - 1, Math.floor((y + 0.5) * H / dh)) * W;
        for (let x = 0; x < dw; x++) dl[y * dw + x] = lab[row + sx[x]];
      }
      const bx = new Map(pcs.map((p) => [p.k, [dw, dh, -1, -1]]));
      for (let i = 0; i < dw * dh; i++) {
        if (!d[i * 4 + 3]) continue;
        const b = bx.get(dl[i]); if (!b) continue;
        const x = i % dw, y = (i - x) / dw;
        if (x < b[0]) b[0] = x; if (y < b[1]) b[1] = y; if (x > b[2]) b[2] = x; if (y > b[3]) b[3] = y;
      }
      const rad = Math.max(2, Math.round(dw * 0.008)), pad = 3 * rad, S = new Float32Array(dw * dh), soft = new Map();
      for (const p of pcs) {
        const b = bx.get(p.k); if (b[2] < 0) continue;
        const x0 = Math.max(0, b[0] - pad), y0 = Math.max(0, b[1] - pad), x1 = Math.min(dw - 1, b[2] + pad), y1 = Math.min(dh - 1, b[3] + pad);
        const w = x1 - x0 + 1, h = y1 - y0 + 1, m = new Float32Array(w * h);
        for (let yy = 0; yy < h; yy++) for (let xx = 0; xx < w; xx++) if (dl[(y0 + yy) * dw + x0 + xx] === p.k) m[yy * w + xx] = 1;
        for (let n = 0; n < 3; n++) boxBlur(m, w, h, rad);
        for (let yy = 0; yy < h; yy++) for (let xx = 0; xx < w; xx++) S[(y0 + yy) * dw + x0 + xx] += m[yy * w + xx];
        soft.set(p.k, { x: x0, y: y0, w, h, m });
      }
      dev = new Map();
      for (const p of pcs) {
        const sf = soft.get(p.k); if (!sf) continue;
        const { w, h } = sf, cl = mk(w, h), cd = mk(w, h), gl = cl.getContext('2d'), gd = cd.getContext('2d');
        const il = gl.createImageData(w, h), id = gd.createImageData(w, h);
        for (let yy = 0; yy < h; yy++) for (let xx = 0; xx < w; xx++) {
          const s = (sf.y + yy) * dw + sf.x + xx, a = d[s * 4 + 3]; if (!a) continue;
          const share = a > 128 ? (dl[s] === p.k ? 1 : 0) : sf.m[yy * w + xx] / S[s];
          const a1 = Math.round(a * share); if (a1 <= 0) continue;
          const t = (yy * w + xx) * 4, R = d[s * 4], G = d[s * 4 + 1], B = d[s * 4 + 2];
          il.data[t] = R; il.data[t + 1] = G; il.data[t + 2] = B; il.data[t + 3] = a1;
          const a2 = Math.max(0, Math.min(255, 5 * a1 - 918));   // alpha 5a − 3.6 (on 0…1): the glow goes, the tube stays
          if (!a2) continue;
          id.data[t] = 0.35 * R + 26; id.data[t + 1] = 0.35 * G + 26; id.data[t + 2] = 0.35 * B + 26; id.data[t + 3] = a2;
        }
        gl.putImageData(il, 0, 0); gd.putImageData(id, 0, 0);
        dev.set(p.k, { x: sf.x, y: sf.y, lit: cl, dip: cd, color: p.color });
      }
      if (!dev.size) throw new Error('no piece got any pixels');
      if (kept.size >= LAYOUTS_KEPT) kept.delete(kept.keys().next().value);
      kept.set(key, dev);
      return true;
    },
    // levelOf(k) → neonLevel of the piece's target. The flare: the lit piece brighter, with a halo of its own colour
    // (~0.9 % of the logo's width), eased in over the plain one
    draw(levelOf) {
      const blur = Math.max(2, Math.round(canvas.width * 0.009));
      g.globalCompositeOperation = 'source-over'; g.globalAlpha = 1; g.filter = 'none';
      g.clearRect(0, 0, canvas.width, canvas.height);
      g.globalCompositeOperation = 'lighter';
      for (const [k, v] of dev) {
        const l = levelOf(k), im = l.glow ? v.lit : v.dip;
        if (l.glow && l.flare > 0) {
          g.globalAlpha = 1 - l.flare; g.drawImage(im, v.x, v.y);
          g.globalAlpha = l.flare; g.filter = `brightness(1.5) saturate(1.2) drop-shadow(0 0 ${blur}px ${v.color})`; g.drawImage(im, v.x, v.y);
          g.filter = 'none'; g.globalAlpha = 1;
        } else g.drawImage(im, v.x, v.y);
      }
      g.globalCompositeOperation = 'source-over';
    },
    destroy() { dev = new Map(); try { g.clearRect(0, 0, canvas.width, canvas.height); } catch { /* gone */ } },
  };
}

// opts: sound (createNeonSound's, from ctx), audio (the engine: subscribe, sample, wanted), reduced, now (ms),
// setTimeout/clearTimeout (the touch's cool-down), raf/caf, read (the pixels), wait (ms → Promise, between empty reads) and render (the canvas) for the tests, ignite (false: the logo starts lit; for the tests), idle (fn → cancel; requestIdleCallback), warn
export function mountNeon(crop, opts = {}) {
  const {
    sound = null, audio = null, reduced = false,
    now = () => performance.now(),
    raf = (fn) => requestAnimationFrame(fn), caf = (id) => cancelAnimationFrame(id),
    read = readPixels, wait = (ms) => new Promise((r) => setTimer(r, ms)), render = canvasRenderer, ignite: lightUp = true,
    setTimeout: setTimer = (fn, ms) => globalThis.setTimeout(fn, ms), clearTimeout: clearTimer = (id) => globalThis.clearTimeout(id),
    warn = (...a) => console.warn(...a),
  } = opts;
  const noop = { stop() {} };
  if (!crop || reduced) return noop;
  const doc = opts.doc || crop.ownerDocument;
  const img = crop.querySelector('img'), canvas = crop.querySelector('canvas.neo');
  if (!img || !canvas || !doc) return noop;
  // idle(fn) runs fn when the main thread is free (at most 1 s on), returns a cancel function
  const idle = opts.idle || ((fn) => {
    const w = doc.defaultView;
    if (w && typeof w.requestIdleCallback === 'function') { const id = w.requestIdleCallback(fn, { timeout: 1000 }); return () => w.cancelIdleCallback(id); }
    const id = setTimeout(fn, 50);
    return () => clearTimeout(id);
  });

  // the plain picture is the whole lit logo: with the ignition it stays hidden (.wait) until the canvas has drawn, so
  // the logo is never seen lit and then going dark; any failure takes .wait away and the picture shows
  if (lightUp) crop.classList.add('wait');
  let dead = false, cut = null, view = null, rafId = null, drawn = false, laid = false, broken = false, fetched = false;
  let cur = null, humWanted = false, lastAny = -Infinity;
  const ev = new Map(), lastTw = new Map(), off = [];
  const on = (el, type, fn, o) => { el.addEventListener(type, fn, o); off.push(() => el.removeEventListener(type, fn, o)); };
  const booting = () => !!(doc.documentElement && doc.documentElement.classList.contains('boot'));
  const say = (fn) => { try { fn(); } catch { /* sound is a nicety */ } };

  // the recordings: asked for once each time sound is on here (a failed one is not asked for again on every event)
  const fetchSound = () => {
    if (fetched || !audio || !audio.sample || (audio.wanted && !audio.wanted())) return;
    fetched = true;
    for (const n of NEON_FILES) say(() => { const p = audio.sample(n); if (p && p.catch) p.catch(() => {}); });
  };
  const hum = (want) => {
    if (want === humWanted) return;
    humWanted = want;
    if (sound) say(() => sound.hum(want));
  };

  const targetOf = new Map();   // piece k → target id
  const levelOf = (k) => neonLevel(ev.get(targetOf.get(k)), now());
  function frame() {
    rafId = null;
    if (dead || !view || !laid || broken) return;
    const t = now();
    if (!drawn) ignite(t);   // before the first draw: the targets start unlit
    view.draw(levelOf);
    if (!drawn) { drawn = true; crop.classList.add('ready'); crop.classList.remove('wait'); }   // the picture stays until the canvas has drawn
    for (const e of ev.values()) if (neonMoving(e, t)) { kick(); break; }
  }
  // every target unlit, then lit step by step (a pending ignition is an { off: true } event)
  const pending = new Map();   // target id → its step { timer, ids: the targets still waiting }
  const timers = new Set();
  function clearIgnite() { for (const tm of timers) clearTimer(tm); timers.clear(); pending.clear(); }
  function ignite(t0) {
    if (!cut || !lightUp) return;
    const steps = igniteSteps(cut), words = new Set(cut.targets.filter((t) => t.word).map((t) => t.id));
    const delays = igniteDelays(steps, (id) => words.has(id));
    steps.forEach((ids, i) => {
      const delay = delays[i], step = { ids: new Set(ids), timer: null };
      for (const id of ids) { ev.set(id, { tw: t0 + delay, off: true }); pending.set(id, step); }
      step.timer = setTimer(() => {
        timers.delete(step.timer);
        if (dead || broken) return;
        const rest = [...step.ids];
        for (const id of ids) { pending.delete(id); lastTw.set(id, t0 + delay); }
        if (rest.length && sound) say(() => sound.crackle('logo-' + rest[0]));   // one crackle for the step
      }, delay);
      timers.add(step.timer);
    });
  }
  function kick() { if (!dead && view && rafId === null) rafId = raf(frame); }
  function relayout() {
    if (dead || !view) return;
    if (broken) return;
    try { if (view.layout()) { laid = true; kick(); } } catch (e) { fail(e); }
  }
  // the canvas cannot be drawn any more: the picture comes back, one warning, and the neon keeps quiet from then on
  function fail(e) {
    broken = true; laid = false;
    clearIgnite();
    crop.classList.remove('ready', 'wait');
    hum(false);
    warn('neon: the logo could not be laid out; the plain picture stays', e);
  }

  // the pointer on target id (null: on nothing)
  function touch(id) {
    if (id === cur || dead || !view || broken) return;
    const t = now();
    if (cur != null) { const e = ev.get(cur); if (e && e.down == null) e.down = t; }
    cur = id;
    if (id == null) { hum(false); kick(); return; }
    const st = pending.get(id);   // lit now: its ignition is dropped (the step's crackle goes if nobody is left in it)
    if (st) { pending.delete(id); st.ids.delete(id); if (!st.ids.size) { clearTimer(st.timer); timers.delete(st.timer); } }
    const prev = ev.get(id);
    const e = { tw: prev && !(prev.off && prev.tw > t) ? prev.tw : null, up: t, base: prev ? neonLevel(prev, t).h : 0, down: null };
    // it breaks under the attention (not again within 0.9 s, nor within 120 ms of any other), then burns brighter
    if (t - (lastTw.has(id) ? lastTw.get(id) : -Infinity) > AGAIN_MS && t - lastAny > ANY_MS) {
      e.tw = t; lastTw.set(id, t); lastAny = t;
      if (sound) say(() => sound.crackle('logo-' + id));   // both dips' ticks, behind the shared gate
    }
    ev.set(id, e);
    hum(true);
    kick();
  }
  function targetAt(e) {
    if (!cut) return null;
    const r = crop.getBoundingClientRect();
    if (!r.width || !r.height) return null;
    const t = hitAt(cut, (e.clientX - r.left) / r.width * cut.W, (e.clientY - r.top) / r.height * cut.H);
    return t ? t.id : null;
  }
  // a finger's target cools by itself TOUCH_COOL_MS after the touch; the next touch starts the count afresh
  let coolId = null;
  const clearCool = () => { if (coolId !== null) { clearTimer(coolId); coolId = null; } };
  // the hold (hold-drag.js): a finger down and still for HOLD_MS starts a drag-light
  let fingerId;
  const hd = holdDrag(crop, {
    setTimeout: setTimer, clearTimeout: clearTimer,
    onDrag(active) {
      if (dead) return;
      if (active) clearCool();
      else if (cur != null) { clearCool(); startCool(); }   // the last target cools after the lift
    },
  });
  off.push(hd.stop);
  const startCool = () => { coolId = setTimer(() => { coolId = null; touch(null); }, TOUCH_COOL_MS); };
  const onPoint = (e) => {
    if (dead || booting()) return;
    if (e.pointerType !== 'mouse' && e.type !== 'pointerdown') {   // hover is the mouse's; a finger lights on touch
      if (e.pointerId === fingerId && hd.active) touch(targetAt(e));
      return;
    }
    const finger = e.pointerType !== 'mouse';
    if (finger) clearCool();
    const id = targetAt(e);
    touch(id);
    if (finger) {
      fingerId = e.pointerId;
      if (id != null && cur === id) startCool();
    }
  };
  on(crop, 'pointermove', onPoint);
  on(crop, 'pointerdown', onPoint);
  on(crop, 'pointerleave', (e) => { if (e.pointerType === 'mouse') touch(null); });   // a touched target cools by its own timer
  on(doc, 'visibilitychange', () => { if (doc.hidden) { clearCool(); hd.cancel(); touch(null); } });

  // a hum asked for before sound was live is forgotten by the engine: ask again once it is live (and fetch the files
  // when sound is turned on here)
  if (audio && audio.subscribe) {
    const unsub = audio.subscribe((s) => {
      if (dead) return;
      if (s && s.wanted) fetchSound(); else if (s) fetched = false;
      if (s && s.live && humWanted && sound) say(() => sound.hum(true));
    });
    off.push(unsub);
  }
  fetchSound();

  const startCut = () => cutOf(img, doc, read, wait).then((c) => {
    if (dead) return;
    const v = render({ crop, canvas, img, cut: c, doc });
    laid = v.layout();   // a throw here (a tainted canvas) leaves the plain picture
    for (const p of c.pieces) targetOf.set(p.k, p.target);
    view = v; cut = c;
    kick();
    const RO = doc.defaultView && doc.defaultView.ResizeObserver;
    if (RO) {
      const ro = new RO(relayout);
      ro.observe(crop);
      off.push(() => ro.disconnect());
    }
  }).catch((e) => { if (!dead) { view = cut = null; crop.classList.remove('wait'); warn('neon: the logo could not be cut; the plain picture stays', e); } });
  // the cut holds the main thread for a third of a second: under the boot screen it would stall the typing, so it waits
  // for the boot to end and then for an idle moment
  if (booting()) {
    let cancel = null;
    const afterBoot = () => {
      doc.removeEventListener('bootend', afterBoot);
      if (dead || cancel) return;
      cancel = idle(() => { cancel = () => {}; if (!dead) startCut(); });
    };
    on(doc, 'bootend', afterBoot);
    off.push(() => { if (cancel) cancel(); });
  } else startCut();

  return {
    stop() {
      if (dead) return;
      hum(false);   // the hum fades out in 0.6 s
      dead = true;
      clearCool(); hd.cancel(); clearIgnite();
      off.splice(0).forEach((fn) => fn());
      if (rafId !== null) { caf(rafId); rafId = null; }
      if (view) view.destroy();
      view = cut = null;
      ev.clear();
      crop.classList.remove('ready', 'wait');
    },
  };
}
