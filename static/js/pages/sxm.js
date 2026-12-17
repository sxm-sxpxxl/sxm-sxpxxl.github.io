// the sxm tab: products open one at a time, each carousel flips through its frames, a click on a frame shows it full screen.
// Every listener is added through on() and removed by unmount().
import { wrapIndex, sideOf, slidePlan, neighbours, readyWithin } from '../carousel.js';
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
  const box = root.ownerDocument.body; // the stage the canvas fills
  const row = root.querySelector('.prods')?.closest('.row');
  if (ctx.live && box) {
    const limit = () => (row && row.isConnected ? row.getBoundingClientRect().top - box.getBoundingClientRect().top - 8 : null);
    // the lines stay under the header: its bottom edge in the canvas's coordinates
    const ceiling = () => {
      const bar = root.ownerDocument.querySelector && root.ownerDocument.querySelector('.bar');
      return bar && bar.isConnected !== false ? bar.getBoundingClientRect().bottom - box.getBoundingClientRect().top : null;
    };
    ctx.live.use(chartScene({ limit, ceiling, pointer: ctx.live.pointer }));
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
  const doc = root.ownerDocument;
  // a pinch-zoomed page moves by finger: no swipe then (no visualViewport: as before)
  const zoomed = () => { const vv = doc.defaultView && doc.defaultView.visualViewport; return !!vv && vv.scale > 1; };
  const Img = doc.defaultView && doc.defaultView.Image;
  const asked = new Set(), keep = [];
  const preload = (src) => {
    if (!Img || asked.has(src)) return;
    asked.add(src);
    const im = new Img();
    im.src = src;
    keep.push(im);
  };
  // the two frames next to the one shown in the open product: loaded before the first click
  const readyNeighbours = (prod) => {
    const gal = prod.querySelector && prod.querySelector('.gal');
    if (!gal || !gal.dataset.frames) return;
    const frames = gal.dataset.frames.split(' ');
    for (const n of neighbours(Number(gal.dataset.i) || 0, frames.length)) preload(frames[n]);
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
    readyNeighbours(prod);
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
  // /#ui-factory: that product, open, and in view unless `land` is false. Any other hash does nothing (false).
  const openKey = (hash, smooth, land = true) => {
    let key = '';
    try { key = decodeURIComponent((hash || '').slice(1)); } catch { return false; }
    const prod = prods.find((p) => p.dataset.key === key);
    if (!prod) return false;
    openProd(prod, smooth);
    if (land) prod.scrollIntoView({ behavior: smooth && !ctx.reducedMotion ? 'smooth' : 'auto', block: 'start' });
    return true;
  };
  on(root, 'samepage', (e) => { if (openKey(e.detail.route.hash, true)) e.preventDefault(); });
  // under the boot screen the product opens now and is scrolled to when the boot ends (app.js sends 'samepage' then)
  openKey(ctx.hash, false, !ctx.boot);
  const shown = prods.find((p) => p.classList.contains('open'));
  if (shown) readyNeighbours(shown);
  for (const p of prods) {
    const ph = p.querySelector('.ph');
    on(ph, 'click', () => pick(p));
    on(ph, 'keydown', (e) => {
      if (p.classList.contains('open') || (e.key !== 'Enter' && e.key !== ' ')) return;
      e.preventDefault();
      ph.click(); // through the click listener: once, with the click sound
      // the header the keys opened keeps the focus (the mouse leaves it alone); it is plain text now, so only a script can focus it
      ph.setAttribute('tabindex', '-1');
      ph.focus({ preventScroll: true });
    });
  }

  // ---- the carousel: the new frame drifts in while the old one drifts out; the next click finishes a running change ----
  // the carousel's own state for frame k: index, dots, the neighbours ahead, and the spoken label
  const mark = (gal, k, say) => {
    const frames = gal.dataset.frames.split(' ');
    gal.dataset.i = String(k);
    gal.querySelectorAll('.dot').forEach((d, j) => {
      d.classList.toggle('on', j === k);
      if (j === k) d.setAttribute('aria-current', 'true'); else d.removeAttribute('aria-current');
    });
    for (const n of neighbours(k, frames.length)) preload(frames[n]);
    const live = gal.querySelector('.live');
    if (say && live) live.textContent = `Frame ${k + 1} of ${frames.length}`;
  };
  const states = new Map(); // gal -> { settle() }: ends the change in progress, waiting or running
  const show = (gal, i, arrow) => {
    const st = states.get(gal);
    if (st && st.settle) st.settle();
    const frames = gal.dataset.frames.split(' ');
    const from = Number(gal.dataset.i), k = wrapIndex(i, frames.length);
    if (k === from) return;
    mark(gal, k, true);
    const view = gal.querySelector('.view');
    const cur = view.querySelector('img');
    // a hidden browser tab does not play the change: it would only pile up
    if (doc.hidden || typeof cur.animate !== 'function') { cur.src = frames[k]; return; }
    const nx = cur.cloneNode(false);
    nx.src = frames[k];
    nx.classList.add('in'); // over the old frame, invisible until it moves
    nx.style.opacity = '0';
    view.appendChild(nx);
    const plan = slidePlan(sideOf(from, k, arrow), ctx.reducedMotion);
    let over = false, running = false, anims = [];
    const done = () => {
      if (over) return;
      over = true;
      if (states.get(gal) === state) state.settle = null;
      cur.remove();
      nx.classList.remove('in');
      nx.style.opacity = '';
      for (const a of anims) if (typeof a.cancel === 'function') a.cancel(); // the held end state goes with the old frame
    };
    const folder = createFolder({ animate: (el, kf, opts) => el.animate(kf, opts) });
    const state = { settle: () => { if (running) folder.settle(); done(); } };
    states.set(gal, state);
    readyWithin(nx, 300).then(() => {
      if (over) return; // a quicker click, or unmount, got there first
      running = true;
      nx.style.opacity = '';
      anims = folder.run([
        { el: nx, keyframes: plan.enter.keyframes, options: plan.enter.options, done },
        { el: cur, keyframes: plan.leave.keyframes, options: plan.leave.options },
      ]);
    });
  };

  // ---- the full screen frame: the page under it does not scroll; it pages through the frames of its product ----
  let zoomFrom = null, zoomGal = null, lbTok = 0, lbAnim = null;
  const lbArrows = () => (lb.querySelectorAll ? [...lb.querySelectorAll('.lb-arr')] : []);
  // keys and swipes click the real arrow: the page runs once, through the click listener, and sounds like the mouse
  const clickLbArrow = (d) => {
    const arrow = lbArrows().find((a) => a.classList.contains(d < 0 ? 'l' : 'r'));
    if (arrow && !arrow.hidden) arrow.click();
  };
  const closeZoom = (back) => {
    const was = zoomFrom;
    zoomFrom = zoomGal = null;
    lbTok++;
    if (lbAnim && lbAnim.cancel) lbAnim.cancel();
    lbAnim = null;
    lb.classList.remove('on');
    if (doc.documentElement) doc.documentElement.classList.remove('lb-open');
    if (back === true && was && was.focus) was.focus();
  };
  // shows frame k in the full screen frame: a quick fade once decoded (at most 0.3 s), none under reduced motion
  const lbShow = (gal, k, fade) => {
    const frames = gal.dataset.frames.split(' ');
    const img = lb.querySelector('img');
    const tok = ++lbTok;
    if (lbAnim && lbAnim.cancel) lbAnim.cancel();
    lbAnim = null;
    img.src = frames[k];
    const box = lb.querySelector('.lb-dots');
    if (box) [...box.children].forEach((d, j) => {
      d.classList.toggle('on', j === k);
      if (j === k) d.setAttribute('aria-current', 'true'); else d.removeAttribute('aria-current');
    });
    if (!fade || ctx.reducedMotion || typeof img.animate !== 'function') { img.style.opacity = ''; return; }
    img.style.opacity = '0';
    readyWithin(img, 300).then(() => {
      if (tok !== lbTok) return; // paged again, closed, or unmounted
      img.style.opacity = '';
      lbAnim = img.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 200, easing: 'ease-out' });
    });
  };
  const page = (d) => {
    if (zoomGal) pageTo(wrapIndex(Number(zoomGal.dataset.i) + d, zoomGal.dataset.frames.split(' ').length));
  };
  const pageTo = (k) => {
    const gal = zoomGal;
    if (!gal || k === Number(gal.dataset.i)) return;
    const st = states.get(gal);
    if (st && st.settle) st.settle(); // the carousel behind follows at once, with no slide
    const frames = gal.dataset.frames.split(' ');
    if (frames.length < 2) return;
    mark(gal, k, false);
    const cur = gal.querySelector('.view').querySelector('img');
    if (cur) cur.src = frames[k];
    lbShow(gal, k, true);
    const live = lb.querySelector('.lb-live');
    if (live) live.textContent = `Frame ${k + 1} of ${frames.length}`;
  };
  const openZoom = (gal, from) => {
    const frames = gal.dataset.frames.split(' ');
    zoomFrom = from;
    zoomGal = gal;
    // the dots under the image, built for this product; none for a single frame
    const box = lb.querySelector('.lb-dots');
    if (box) {
      box.replaceChildren(...(frames.length < 2 ? [] : frames.map((_, j) => {
        const d = doc.createElement('button');
        d.setAttribute('type', 'button');
        d.classList.add('lb-dot');
        d.dataset.k = String(j);
        d.setAttribute('aria-label', `Frame ${j + 1} of ${frames.length}`);
        return d;
      })));
    }
    lbShow(gal, Number(gal.dataset.i), false);
    for (const a of lbArrows()) a.hidden = frames.length < 2;
    lb.classList.add('on');
    if (doc.documentElement) doc.documentElement.classList.add('lb-open');
    if (lb.focus) lb.focus();
  };
  for (const gal of root.querySelectorAll('.gal')) {
    const shot = gal.querySelector('.shot');
    const view = gal.querySelector('.view');
    const at = () => Number(gal.dataset.i);
    off.push(() => { const st = states.get(gal); if (st && st.settle) st.settle(); });
    for (const arrow of gal.querySelectorAll('.arr')) {
      const d = arrow.classList.contains('l') ? -1 : 1;
      on(arrow, 'click', () => show(gal, at() + d, d));
    }
    gal.querySelectorAll('.dot').forEach((dot, j) => on(dot, 'click', () => show(gal, j)));
    on(view, 'click', () => openZoom(gal, view));
    let x0 = null;
    on(shot, 'touchstart', (e) => { x0 = e.touches.length > 1 || zoomed() ? null : e.touches[0].clientX; }, { passive: true });
    on(shot, 'touchend', (e) => {
      if (x0 === null || zoomed()) { x0 = null; return; }
      const dx = e.changedTouches[0].clientX - x0;
      x0 = null;
      if (Math.abs(dx) > SWIPE) { // the matching arrow is clicked: the same sound, and no click on the frame, so no full screen
        const arrow = [...gal.querySelectorAll('.arr')].find((a) => a.classList.contains(dx < 0 ? 'r' : 'l'));
        if (arrow) arrow.click();
        e.preventDefault();
      }
    });
  }
  on(lb, 'click', (e) => {
    const hit = (q) => e.target && e.target.closest && e.target.closest(q);
    const arrow = hit('.lb-arr'), dot = hit('.lb-dot');
    if (arrow) page(arrow.classList.contains('l') ? -1 : 1);
    else if (dot) pageTo(Number(dot.dataset.k));
    else closeZoom(true);
  });
  let lx0 = null;
  // one finger swipes; a second finger makes it a pinch (the browser zooms), which is not a swipe
  on(lb, 'touchstart', (e) => { lx0 = e.touches.length > 1 || zoomed() ? null : e.touches[0].clientX; }, { passive: true });
  on(lb, 'touchend', (e) => {
    if (lx0 === null || zoomed()) { lx0 = null; return; }
    const dx = e.changedTouches[0].clientX - lx0;
    lx0 = null;
    if (Math.abs(dx) > SWIPE) { clickLbArrow(dx < 0 ? 1 : -1); e.preventDefault(); }
  });
  on(doc, 'keydown', (e) => {
    if (!zoomFrom) return;
    if (e.key === 'Escape') closeZoom(true);
    else if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
      e.preventDefault();
      if (!e.repeat) clickLbArrow(e.key === 'ArrowLeft' ? -1 : 1); // a held key pages once, it does not rattle
    } else if (e.key === 'Tab') { // the dialog holds the focus: Tab cycles through its buttons
      e.preventDefault();
      const box = lb.querySelector('.lb-dots');
      const btns = [...lbArrows().filter((a) => !a.hidden), ...(box ? box.children : [])];
      if (!btns.length) { if (lb.focus) lb.focus(); return; } // one frame: no buttons, the dialog itself keeps it
      const at = btns.indexOf(doc.activeElement);
      const next = at < 0 ? (e.shiftKey ? btns.length - 1 : 0) : (at + (e.shiftKey ? -1 : 1) + btns.length) % btns.length;
      btns[next].focus();
    }
  });
  off.push(() => closeZoom(false));
}

export function unmount() {
  for (const f of off) f();
  off = [];
}
