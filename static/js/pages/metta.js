// the metta tab: the big LoST and AB letters and the logo are placed by measured glyphs, so they hold for any font.
// mount() places them, and again once the fonts are loaded and whenever the page width changes; it puts the gloom on
// the live background and, once the boot is over, the ash on the games' text (not under reduced motion); unmount()
// removes all that.

import { gloomScene } from '../live/gloom.js';
import { mountCover } from '../metta/cover-dom.js';
import { createSweep } from '../sound/sweep.js';

let off = [];
let ctx2d = null;
let cover = null;

// the ash on the text while mounted, else null: { frame(dt), stop() } (frame(dt) drives it by hand in a hidden pane)
export const ashCover = () => cover;

// the canvas knows the ink of a glyph (the box the browser's own text layout does not give); made once, lazily
const canvas = () => ctx2d || (ctx2d = document.createElement('canvas').getContext('2d'));

// ink and font boxes of a text in the computed style cs; measured at 10x and scaled back because the canvas rounds
// glyph boxes to whole pixels
function measure(cs, text) {
  const cv = canvas();
  cv.font = `${cs.fontStyle} ${cs.fontWeight} ${parseFloat(cs.fontSize) * 10}px ${cs.fontFamily}`;
  cv.letterSpacing = `${(parseFloat(cs.letterSpacing) || 0) * 10}px`; // the canvas knows nothing of CSS tracking
  const m = cv.measureText(text);
  return {
    left: m.actualBoundingBoxLeft / 10, right: m.actualBoundingBoxRight / 10,
    ascent: m.actualBoundingBoxAscent / 10, descent: m.actualBoundingBoxDescent / 10,
    fontAscent: m.fontBoundingBoxAscent / 10, fontDescent: m.fontBoundingBoxDescent / 10,
  };
}

const firstChar = (el, cs) => {
  const c = el.textContent.trim().charAt(0);
  return cs.textTransform === 'uppercase' ? c.toUpperCase() : c;
};

// The letters of each game stand behind its card (the card runs from "concept" to the last line): vertically the ink of the
// letters is centred on the card, across their first letter's ink starts where the ink of the title's first letter starts
// (L over the L of "Light", A over the A of "Auspicious"). "then ↓" is set by CSS, 40px from the text above and 40px
// from the next card, so it is halfway. The logo's left ink (the M, x 491 of the picture's 1920) meets the lead's ink;
// on a phone --x ignores that.
export function placeLetters(root) {
  const page = root.querySelector('#p-metta') || root;
  if (!page.isConnected || !page.getClientRects().length) return; // a hidden page measures nothing
  const entries = [...page.querySelectorAll('.mc-entry')];
  for (const e of entries) for (const p of ['--jx', '--jy', '--abfs']) e.style.removeProperty(p);

  // a wide face would run the letters out of the card: they shrink to its width
  for (const e of entries) {
    const ls = getComputedStyle(e, '::before'), m = measure(ls, e.dataset.ab);
    const w = m.left + m.right, room = e.getBoundingClientRect().width * .96;
    if (w > room) e.style.setProperty('--abfs', `${(parseFloat(ls.fontSize) * room / w).toFixed(2)}px`);
  }

  for (const e of entries) {
    const ab = e.dataset.ab, ls = getComputedStyle(e, '::before'), eb = e.getBoundingClientRect(), fs = parseFloat(ls.fontSize);
    const h = e.querySelector('h3'), hs = getComputedStyle(h), hb = h.getBoundingClientRect();
    const m = measure(ls, ab);
    // where the baseline lies in the letters' own box (line-height 1: the font box is centred in it)
    const inBox = (fs - m.fontAscent - m.fontDescent) / 2 + m.fontAscent;
    const x = hb.left - eb.left - measure(hs, firstChar(h, hs)).left + measure(ls, ab.charAt(0)).left;
    const base = eb.height / 2 + (m.ascent - m.descent) / 2; // the ink centred on the card
    e.style.setProperty('--jx', `${x.toFixed(2)}px`);
    e.style.setProperty('--jy', `${(base - inBox).toFixed(2)}px`);
  }

  // the logo on the left of a computer: the M's ink meets the lead's ink
  const pic = page.querySelector('.mc-pic'), lead = page.querySelector('.lead');
  page.style.setProperty('--dx', '0px');
  if (pic && lead) {
    const ib = pic.getBoundingClientRect(), lcs = getComputedStyle(lead);
    const dx = lead.getBoundingClientRect().left - measure(lcs, firstChar(lead, lcs)).left - (ib.left + ib.width * 491 / 1920);
    page.style.setProperty('--dx', `${dx.toFixed(2)}px`);
  }
}

// `sweep` makes the voice of the wiping, `mountCover` the ash (tests hand in their own)
export function mount(root, ctx, { sweep: makeSweep = createSweep, mountCover: makeCover = mountCover } = {}) {
  const page = root.querySelector('#p-metta');
  if (!page) return;
  let frame = 0, dead = false;
  const again = () => {
    if (dead) return;
    cancelAnimationFrame(frame);
    frame = requestAnimationFrame(() => placeLetters(root));
  };
  placeLetters(root);
  // the logo shows once it is decoded: a first visit would otherwise paint it late, piece by piece (a loaded one never waits)
  const logo = page.querySelector('.mc-pic img');
  if (logo && (!logo.complete || !logo.naturalWidth)) {
    page.classList.add('mc-wait');
    const show = () => { if (!dead) page.classList.remove('mc-wait'); };
    if (typeof logo.decode === 'function') logo.decode().then(show, show);
    else if (typeof logo.addEventListener === 'function') {
      logo.addEventListener('load', show); logo.addEventListener('error', show);
      off.push(() => { logo.removeEventListener('load', show); logo.removeEventListener('error', show); });
    } else show();
  }
  let width = page.getBoundingClientRect().width;
  if (typeof ResizeObserver !== 'undefined') {
    const ro = new ResizeObserver(() => {
      const w = page.getBoundingClientRect().width;
      if (w !== width) { width = w; again(); }
    });
    ro.observe(page);
    off.push(() => ro.disconnect());
  } else {
    window.addEventListener('resize', again);
    off.push(() => window.removeEventListener('resize', again));
  }
  if (document.fonts) {
    // the faces load when first used, possibly after `ready` has settled: measure again whenever a load finishes
    document.fonts.ready.then(again);
    document.fonts.addEventListener('loadingdone', again);
    off.push(() => document.fonts.removeEventListener('loadingdone', again));
  }
  off.push(() => { dead = true; cancelAnimationFrame(frame); });
  if (ctx && ctx.live) {
    ctx.live.use(gloomScene({ pointer: ctx.live.pointer, canvas: ctx.live.canvas }));
    off.push(() => ctx.live.use(null));
  }
  // the wiping's voice: the recording is fetched while sound is on and the tab is open; at unmount the voice stops.
  // Under reduced motion there is no ash, so no voice and no download.
  const sweep = ctx && ctx.audio && !ctx.reducedMotion ? makeSweep(ctx.audio) : null;
  if (sweep) {
    sweep.need();
    const unsub = ctx.audio.subscribe((s) => { if (s && s.wanted) sweep.need(); });
    off.push(() => { unsub(); sweep.stop(); });
  }
  if (ctx && typeof ctx.afterBoot === 'function' && !ctx.reducedMotion) {
    const forget = ctx.afterBoot(() => {
      if (dead) return;
      cover = makeCover(page, {
        doc: document, win: window, raf: (fn) => requestAnimationFrame(fn), now: ctx.now || (() => performance.now()),
        coarse: !!(window.matchMedia && window.matchMedia('(hover: none) and (pointer: coarse)').matches),
        onSweep: sweep ? (speed, touched, dt) => sweep.feed(speed, touched, dt) : () => {},
      });
    });
    off.push(() => { forget(); if (cover) cover.stop(); cover = null; });
  }
}

export function unmount() {
  for (const f of off) f();
  off = [];
}
