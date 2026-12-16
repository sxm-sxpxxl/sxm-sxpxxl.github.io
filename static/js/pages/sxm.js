// the sxm tab: products open one at a time, each carousel flips through its frames, a click on a frame shows it full screen.
// Every listener is added through on() and removed by unmount().
import { wrapIndex } from '../carousel.js';
import { chartScene } from '../live/chart.js';
import { mountNeon } from '../sxm/neon.js';
import { foldPlan, createFolder } from '../sxm/fold.js';

const SWIPE = 40; // px

let off = [];

export function mount(root, ctx) {
  const on = (el, type, fn, opts) => {
    el.addEventListener(type, fn, opts);
    off.push(() => el.removeEventListener(type, fn, opts));
  };
  // the chart plays behind the page, above the products row (8 px clear of it); the host clears it when this tab unmounts
  const box = root.closest('.px') || root.ownerDocument.getElementById('px');
  const row = root.querySelector('.prods')?.closest('.row');
  if (ctx.live && box) {
    const limit = () => (row && row.isConnected ? row.getBoundingClientRect().top - box.getBoundingClientRect().top - 8 : null);
    ctx.live.use(chartScene({ limit, pointer: ctx.live.pointer }));
    off.push(() => ctx.live.use(null));
  }
  // the logo is a neon sign: its pieces twitch and flare under the pointer, with the crackle and hum of ctx.neonSound
  const neon = mountNeon(root.querySelector('.logo-crop'), {
    sound: ctx.neonSound, audio: ctx.audio, reduced: ctx.reducedMotion, now: ctx.now,
  });
  off.push(() => neon.stop());
  const prods = [...root.querySelectorAll('.prod')];
  const lb = root.querySelector('#lb');

  // a closed product's header is a button, the open one is plain text
  const sync = () => {
    for (const p of prods) {
      const ph = p.querySelector('.ph');
      const open = p.classList.contains('open');
      if (open) for (const a of ['role', 'aria-expanded', 'tabindex']) ph.removeAttribute(a);
      else { ph.setAttribute('role', 'button'); ph.setAttribute('aria-expanded', 'false'); ph.setAttribute('tabindex', '0'); }
    }
  };
  const folder = createFolder({ animate: (el, kf, opts) => el.animate(kf, opts) });
  off.push(() => folder.settle());
  // the bodies fold clipped, border-box, so the height in the keyframes is the whole body; `folding` keeps the old body on screen
  const clip = (pb) => { pb.style.overflow = 'hidden'; pb.style.boxSizing = 'border-box'; };
  const unclip = (pb, p) => () => { pb.style.overflow = ''; pb.style.boxSizing = ''; p.classList.remove('folding'); };
  const openProd = (prod, animated) => {
    if (prod.classList.contains('open')) return;
    folder.settle(); // a motion still running ends where it was going; the heights below are measured from that
    const prev = prods.find((p) => p.classList.contains('open'));
    const pbPrev = prev && prev.querySelector('.pb'), pbNext = prod.querySelector('.pb');
    const prevH = pbPrev ? pbPrev.scrollHeight : 0;
    for (const p of prods) p.classList.toggle('open', p === prod);
    sync();
    if (!animated || !pbNext || typeof pbNext.animate !== 'function') return;
    const plan = foldPlan(prevH, pbNext.scrollHeight, ctx.reducedMotion);
    const motions = [];
    clip(pbNext);
    motions.push({ el: pbNext, keyframes: plan.open.keyframes, options: plan.open.options, done: unclip(pbNext, prod) });
    if (pbPrev && prevH) {
      prev.classList.add('folding');
      clip(pbPrev);
      motions.push({ el: pbPrev, keyframes: plan.close.keyframes, options: plan.close.options, done: unclip(pbPrev, prev) });
    }
    folder.run(motions); // both start together; the settle() above already ended the earlier ones
  };
  // the product that was clicked is in the address; the router is not involved: same page, same tab
  const pick = (prod) => {
    if (prod.classList.contains('open')) return;
    openProd(prod, true);
    const win = root.ownerDocument.defaultView;
    if (win && win.history && win.location) {
      const href = `${win.location.pathname}${win.location.search}#${encodeURIComponent(prod.dataset.key)}`;
      win.history.replaceState(win.history.state, '', href);
      if (ctx.sync) ctx.sync(href); // the router's idea of the current address follows
    }
  };
  sync();
  // /#ui-factory: that product, open, in view. Any other hash does nothing (false).
  const openKey = (hash, smooth) => {
    let key = '';
    try { key = decodeURIComponent((hash || '').slice(1)); } catch { return false; }
    const prod = prods.find((p) => p.dataset.key === key);
    if (!prod) return false;
    openProd(prod, smooth);
    prod.scrollIntoView({ behavior: smooth && !ctx.reducedMotion ? 'smooth' : 'auto', block: 'start' });
    return true;
  };
  on(root, 'samepage', (e) => { if (openKey(e.detail.route.hash, true)) e.preventDefault(); });
  openKey(ctx.hash, false);
  for (const p of prods) {
    const ph = p.querySelector('.ph');
    on(ph, 'click', () => pick(p));
    on(ph, 'keydown', (e) => {
      if (p.classList.contains('open') || (e.key !== 'Enter' && e.key !== ' ')) return;
      e.preventDefault();
      pick(p);
    });
  }

  const show = (gal, i) => {
    const frames = gal.dataset.frames.split(' ');
    const k = wrapIndex(i, frames.length);
    gal.dataset.i = k;
    gal.querySelector('.shot img').src = frames[k];
    gal.querySelectorAll('.dot').forEach((d, j) => d.classList.toggle('on', j === k));
  };
  const closeZoom = () => lb.classList.remove('on');
  for (const gal of root.querySelectorAll('.gal')) {
    const shot = gal.querySelector('.shot');
    const at = () => Number(gal.dataset.i);
    on(gal, 'click', (e) => {
      const arrow = e.target.closest('.arr');
      const dot = e.target.closest('.dot');
      if (arrow) show(gal, at() + (arrow.classList.contains('l') ? -1 : 1));
      else if (dot) show(gal, [...gal.querySelectorAll('.dot')].indexOf(dot));
      else if (e.target.closest('.shot')) {
        lb.querySelector('img').src = shot.querySelector('img').src;
        lb.classList.add('on');
      }
    });
    let x0 = null;
    on(shot, 'touchstart', (e) => { x0 = e.touches[0].clientX; }, { passive: true });
    on(shot, 'touchend', (e) => {
      if (x0 === null) return;
      const dx = e.changedTouches[0].clientX - x0;
      x0 = null;
      if (Math.abs(dx) > SWIPE) { show(gal, at() + (dx < 0 ? 1 : -1)); e.preventDefault(); } // no click, so no full screen
    });
  }
  on(lb, 'click', closeZoom);
  on(root.ownerDocument, 'keydown', (e) => { if (e.key === 'Escape') closeZoom(); });
  off.push(closeZoom);
}

export function unmount() {
  for (const f of off) f();
  off = [];
}
