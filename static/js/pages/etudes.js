// the etudes tab: a pencil sketches on dotted paper behind the page, the title is written by hand over and over, and
// each video plays while it is on screen.
// With reduced motion the paper stays blank, the cover stands with a "▶ gif" label and the video plays only under the
// pointer (a tap toggles it on touch screens). mount() adds, unmount() removes everything.

import { pencilScene } from '../live/pencil.js';
import { mountPen } from '../etudes/pen.js';
import { createRustle } from '../sound/rustle.js';

let off = [];

const play = (v) => { const p = v.play(); if (p && p.catch) p.catch(() => {}); };

// `rustle` makes the pencil's voices (tests hand in their own)
export function mount(root, ctx, { rustle: makeRustle = createRustle } = {}) {
  const on = (el, type, fn) => {
    el.addEventListener(type, fn);
    off.push(() => el.removeEventListener(type, fn));
  };
  // the rustle: the recording is fetched while sound is on and the tab is open; at unmount the voices stop after the
  // pens, so a pen's last word (speed 0) still reaches them. With reduced motion no pen moves: no rustle, no download.
  const rustle = ctx.audio && !ctx.reducedMotion ? makeRustle(ctx.audio) : null;
  let unsub = null;
  if (rustle) {
    rustle.need();
    unsub = ctx.audio.subscribe((s) => { if (s && s.wanted) rustle.need(); });
  }
  const voice = (source) => (rustle ? (kind, speed, dt) => rustle.pen(source, kind, speed, dt) : undefined);
  const doc = root && root.ownerDocument, h1 = root && root.querySelector && root.querySelector('h1.big');
  if (ctx.live) {
    // the part of the page in the window, in the background canvas's px: new figures come where the reader is
    const bg = doc && doc.getElementById && doc.getElementById('bg'), win = doc && doc.defaultView;
    const view = bg && win ? () => { const top = -bg.getBoundingClientRect().top; return { top, bottom: top + win.innerHeight }; } : undefined;
    // and the page's column (#page, from the section labels to the cards): the pencil draws beside it where there is room
    const avoid = bg && root.getBoundingClientRect ? () => {
      const b = bg.getBoundingClientRect(), r = root.getBoundingClientRect();
      return { left: r.left - b.left, right: r.right - b.left };
    } : undefined;
    // new figures stay under the header: its bottom edge in the canvas's coordinates
    const ceiling = bg ? () => {
      const bar = doc.querySelector && doc.querySelector('.bar');
      return bar && bar.isConnected !== false ? bar.getBoundingClientRect().bottom - bg.getBoundingClientRect().top : null;
    } : undefined;
    ctx.live.use(pencilScene({ canvas: ctx.live.canvas, dpr: ctx.live.dpr, onPen: voice('bg'), view, avoid, ceiling }));
    off.push(() => ctx.live.use(null));
  }
  if (h1 && doc && doc.defaultView) {
    const pen = mountPen(h1, { doc, win: doc.defaultView, reduced: !!ctx.reducedMotion, onPen: voice('title') });
    off.push(() => pen.stop());
  }
  if (rustle) off.push(() => { unsub(); rustle.stop(); });
  const videos = [...root.querySelectorAll('.et-shot video')];

  if (!ctx.reducedMotion) {
    if (typeof IntersectionObserver === 'undefined') return;
    const io = new IntersectionObserver((entries) => {
      for (const e of entries) { if (e.isIntersecting) play(e.target); else e.target.pause(); }
    });
    for (const v of videos) io.observe(v);
    off.push(() => io.disconnect());
  } else {
    for (const v of videos) {
      const shot = v.closest('.et-shot');
      const show = () => shot.classList.remove('gif-still');
      const hide = () => { v.pause(); v.currentTime = 0; shot.classList.add('gif-still'); };
      shot.classList.add('gif-still');
      off.push(() => shot.classList.remove('gif-still'));
      on(shot, 'pointerenter', (e) => { if (e.pointerType === 'mouse') { show(); play(v); } });
      on(shot, 'pointerleave', (e) => { if (e.pointerType === 'mouse') hide(); });
      on(shot, 'click', (e) => {
        if (e.pointerType === 'mouse') return;
        if (v.paused) { show(); play(v); } else hide();
      });
    }
  }
  off.push(() => { for (const v of videos) v.pause(); });
}

export function unmount() {
  for (const f of off) f();
  off = [];
}
