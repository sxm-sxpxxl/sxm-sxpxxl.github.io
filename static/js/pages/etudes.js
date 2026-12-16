// the etudes tab: a pencil sketches on dotted paper behind the page, the title is written by hand over and over, and
// each video plays while it is on screen.
// With reduced motion the paper stays blank, the cover stands with a "▶ gif" label and the video plays only under the
// pointer (a tap toggles it on touch screens). mount() adds, unmount() removes everything.

import { pencilScene } from '../live/pencil.js';
import { mountPen } from '../etudes/pen.js';

let off = [];

const play = (v) => { const p = v.play(); if (p && p.catch) p.catch(() => {}); };

export function mount(root, ctx) {
  const on = (el, type, fn) => {
    el.addEventListener(type, fn);
    off.push(() => el.removeEventListener(type, fn));
  };
  if (ctx.live) {
    ctx.live.use(pencilScene({ canvas: ctx.live.canvas, dpr: ctx.live.dpr }));
    off.push(() => ctx.live.use(null));
  }
  const doc = root && root.ownerDocument, h1 = root && root.querySelector && root.querySelector('h1.big');
  if (h1 && doc && doc.defaultView) {
    const pen = mountPen(h1, { doc, win: doc.defaultView, reduced: !!ctx.reducedMotion });
    off.push(() => pen.stop());
  }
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
