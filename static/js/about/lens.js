// The magnifier over the About portrait: a copy of the page, 1.7 times larger, in a circle with a handle. The mouse
// moves it over the photo (hover shows, leave hides). On a phone a finger on the photo scrolls the page as anywhere else;
// held still for HOLD_MS (hold-drag.js) it puts the lens under the finger and drags it, and the page does not scroll
// while the drag lasts. When the finger lifts (or the page takes it) the lens starts to fade at once; a new hold
// on the photo during the fade cancels it. Every hide is a fade of LENS_FADE_MS (the .fade class, an opacity
// transition in the stylesheet), after which the .on class goes and the lens leaves the layout; under reduced motion
// it goes at once. Showing is instant.
// The copy is built lazily, on the first hover or hold, never at mount (the boot screen may still be up).
// mountLens(root, { doc, win, raf, setTimeout, clearTimeout, reduced }) → { stop() }; stop() clears every timer and listener.
import { holdDrag } from '../hold-drag.js';

export const LENS_FADE_MS = 250;   // a hide fades the lens out over this long (the transition in _about.scss)
export const LENS = { R: 95, S: 1.7 };

// where the lens, its contents and its handle go for the point (x, y), counted from the top left of #page
export function lensPlace(x, y) {
  const { R, S } = LENS;
  return {
    left: x - R,
    top: y - R,
    inner: `translate(${R - x * S}px,${R - y * S}px) scale(${S})`,
    handle: { left: x + R * 0.68, top: y + R * 0.68 - 6 },
  };
}

// a deep copy of #page for the lens: without the lens itself (each copy would nest the one before), without ids,
// inert and hidden from screen readers, laid out at the page's own width
export function lensCopy(page) {
  const c = page.cloneNode(true);
  for (const n of c.querySelectorAll('.lens, .lens-handle')) n.remove();
  c.removeAttribute('id');
  for (const n of c.querySelectorAll('[id]')) n.removeAttribute('id');
  // the circle shows the photo the page does not (about/photos.js keeps them opposite from then on)
  for (const p of c.querySelectorAll('.portrait')) p.classList.toggle('ph-b');
  c.setAttribute('inert', '');
  c.setAttribute('aria-hidden', 'true');
  c.style.width = `${page.offsetWidth}px`;
  c.style.maxWidth = 'none';
  return c;
}

// `raf` is the animation frame the lens does its work in (the window's by default; with none it works at once)
export function mountLens(root, {
  doc, win, raf = win && win.requestAnimationFrame ? (fn) => win.requestAnimationFrame(fn) : (fn) => fn(),
  setTimeout: setTimer = (fn, ms) => globalThis.setTimeout(fn, ms), clearTimeout: clearTimer = (id) => globalThis.clearTimeout(id),
  reduced = !!(win && win.matchMedia && win.matchMedia('(prefers-reduced-motion: reduce)').matches),
}) {
  const portrait = root && root.querySelector && root.querySelector('.portrait');
  if (!portrait) return { stop() {} };
  const html = doc.documentElement;
  const booting = () => html.classList.contains('boot');
  let lens = null, inner = null, handle = null, copyW = -1, stale = true, shown = false;
  let frameGen = 0, queued = false;   // a pointer move only notes the point and asks for one frame
  let point = null;   // { x, y } on the screen, and whose it is: 'mouse' or 'touch'
  let kind = null, finger = null;   // finger: the pointerId of the touch that drives the lens
  let down = false;   // a finger is on the photo and has not lifted
  let fadeId = null;   // the timer that ends a fade: the lens leaves the layout
  const cancelFade = () => {
    if (fadeId !== null) { clearTimer(fadeId); fadeId = null; }
    if (lens) { lens.classList.remove('fade'); handle.classList.remove('fade'); }
  };

  const over = (x, y) => {
    const r = portrait.getBoundingClientRect();
    return x >= r.left && x <= r.right && y >= r.top && y <= r.bottom;
  };
  function hide() {
    shown = false;
    frameGen++; queued = false;   // a move still waiting for its frame must not show the lens again
    if (!lens || !lens.classList.contains('on') || fadeId !== null) return;   // nothing on the screen, or already fading
    if (reduced) { lens.classList.remove('on'); handle.classList.remove('on'); return; }
    lens.classList.add('fade'); handle.classList.add('fade');
    fadeId = setTimer(() => {
      fadeId = null;
      if (lens) { lens.classList.remove('on', 'fade'); handle.classList.remove('on', 'fade'); }
    }, LENS_FADE_MS);
  }
  function build() {
    if (!lens) {
      lens = doc.createElement('div'); lens.className = 'lens';
      lens.style.left = '0px'; lens.style.top = '0px';   // it moves by transform alone
      inner = doc.createElement('div'); inner.className = 'lens-in';
      handle = doc.createElement('div'); handle.className = 'lens-handle';
      handle.style.left = '0px'; handle.style.top = '0px';
      lens.appendChild(inner);
      root.appendChild(handle);
      root.appendChild(lens);
    }
    // the copy is laid out at the width it was built at, and shows the <details> as they were: build it again
    if (stale || copyW !== root.offsetWidth) {
      copyW = root.offsetWidth;
      inner.replaceChildren();   // the old copy is not cloned into the new one
      inner.replaceChildren(lensCopy(root));
      stale = false;
    }
  }
  // show the lens at the screen point, or hide it when the point is off the photo
  function show(x, y) {
    if (!over(x, y)) { hide(); return; }
    build();
    const r = root.getBoundingClientRect();
    const p = lensPlace(x - r.left, y - r.top);
    lens.style.transform = `translate3d(${p.left}px,${p.top}px,0)`;
    inner.style.transform = p.inner;
    handle.style.transform = `translate3d(${p.handle.left}px,${p.handle.top}px,0) rotate(45deg)`;
    cancelFade();   // a show during a fade: opaque at once, and no timer left to take it away
    lens.classList.add('on'); handle.classList.add('on');
    shown = true;
  }

  // one update per frame, whatever the pointer does in between: the rects are read, then the styles written
  const update = () => {
    if (queued) return;
    queued = true;
    const mine = frameGen;
    raf(() => {
      if (mine !== frameGen || !queued) return;
      queued = false;
      if (point) show(point.x, point.y);
    });
  };

  const onMove = (e) => {
    if (booting() || e.pointerType === 'touch') return;
    kind = 'mouse'; point = { x: e.clientX, y: e.clientY };
    update();
  };
  // the page scrolls under a still mouse: what is under the cursor changed
  const onScroll = () => {
    if (booting() || kind !== 'mouse' || !point) return;
    update();
  };
  const onLeave = (e) => {
    if (e.pointerType === 'touch' || kind !== 'mouse') return;
    point = null; hide();
  };
  // the finger is noted from the moment it goes down; the lens comes only when the hold succeeds
  const onTouchDown = (e) => {
    if (booting() || e.pointerType !== 'touch') return;
    kind = 'touch'; finger = e.pointerId; down = true; point = { x: e.clientX, y: e.clientY };
  };
  const onTouchEnd = (e) => { if (e.pointerType === 'touch' && e.pointerId === finger) down = false; };
  const onTouchMove = (e) => {
    if (booting() || e.pointerType !== 'touch' || kind !== 'touch' || e.pointerId !== finger) return;
    point = { x: e.clientX, y: e.clientY };
    if (hd.active) update();
  };
  const hd = holdDrag(portrait, {
    setTimeout: setTimer, clearTimeout: clearTimer,
    accept: (e) => !booting() && e.pointerType === 'touch',
    onDrag(active) {
      if (active) {
        cancelFade();
        update();
        // a pointer that is not active (a synthetic event) cannot be captured: the lens shows anyway
        try { if (portrait.setPointerCapture && finger !== null) portrait.setPointerCapture(finger); } catch { /* not capturable */ }
      } else if (shown || queued) hide();
    },
  });
  // a touch outside the photo hides the lens; the scroll it starts goes on (no preventDefault)
  const onDocDown = (e) => {
    if (booting() || e.pointerType !== 'touch' || over(e.clientX, e.clientY)) return;
    hd.cancel();
    hide();
  };
  // the phone's long-press menu (save the picture...) must not come while the lens is up, a finger is held or dragged
  // (it may be past the photo's edge), or on the photo itself; a mouse keeps its right-click menu
  const onContextMenu = (e) => {
    if (kind !== 'touch') return;
    if (shown || down || hd.active || (e.target && portrait.contains(e.target))) e.preventDefault();
  };
  // the window resized or the phone turned: the photo moved from under a parked lens
  const onResize = () => { if (kind === 'touch') hide(); };
  // a group of the credits opened or closed: the copy is out of date. A <details> inside the copy is not the page
  const onToggle = (e) => {
    if (booting() || (lens && e.target && lens.contains(e.target))) return;
    stale = true;
    if (shown) build();   // on the screen now: a fresh copy in the same place
  };

  const on = [
    [win, 'pointermove', onMove],
    [win, 'scroll', onScroll],
    [win, 'resize', onResize],
    [html, 'pointerleave', onLeave],
    [portrait, 'pointerdown', onTouchDown],
    [portrait, 'pointermove', onTouchMove],
    [portrait, 'pointerup', onTouchEnd],
    [portrait, 'pointercancel', onTouchEnd],
    [doc, 'pointerdown', onDocDown],
    [doc, 'contextmenu', onContextMenu],
    [root, 'toggle', onToggle, true],
  ];
  for (const [t, type, fn, capture] of on) t.addEventListener(type, fn, capture ? true : { passive: type !== 'contextmenu' });

  return {
    stop() {
      for (const [t, type, fn, capture] of on) t.removeEventListener(type, fn, capture ? true : undefined);
      on.length = 0;
      hd.stop(); cancelFade();
      frameGen++; queued = false;
      if (lens) { lens.remove(); handle.remove(); }
      lens = inner = handle = null; point = null; shown = false; down = false;
    },
  };
}
