// The edge glow of the Contact field you write in («блик + дыхание», picked by the author on the stand, R-T10g):
// a 1.5 px ring on the field's border with two glints running round it (a conic gradient, one at full strength, one at
// 0.55), over a base ring that breathes, and a soft halo whose blur and alpha breathe with it. Colour rgba(255,244,228,a).
//
// Only the fields given (the message, the package version, the Unity version) light up, when they take the focus; the
// product/type chips do not. One glow per field: moving to another field, the old glow fades out where it is and the
// new one fades in on its own field, so nothing travels. The last field chosen stays lit when the focus goes elsewhere.
// The ring and halo are two layers in the body, set on the field's box (page coordinates) on every frame drawn, so
// they follow a resized textarea, the bug-only block showing or hiding, and the scroll. The field's corner radius is
// read once and again only after a resize of the window.
//
// No glow under the boot screen, on a hidden tab, for a field that isn't rendered, or once the form is sent. The frame
// loop runs only while a glow is visible (or on its way in): an idle page asks for no frames, and neither does a lit
// field scrolled out of sight (an IntersectionObserver tells when it comes back; without one, a scroll or resize looks
// again; with one, a scroll asks nothing: the layers sit in page coordinates). Whoever changes what can be lit (the
// boot ends, the type or product changes, the form comes back, the letter starts or ends its flight) calls wake(); a
// focus, a visible tab, a field coming into view, a resize of the window, of a field or of the page wake it on their
// own. Under reduced motion the ring holds still at its mean and only fades in and out; once the fade has settled the
// loop stops, and those wakes put the still ring back on its field.
// Time, frames and the DOM come in from outside, so it runs in node tests.

export const GLOW = 0.55;        // brightness
export const GLOW_SPEED = 0.18;  // turns a second of the glints; the breath runs at 1.6 times that
export const GLOW_FADE = 0.3;    // seconds to fade in or out (the time constant is a third of it)

const SEEN = 0.003;              // below this the layers are taken off the screen
const SETTLED = 0.002;           // under reduced motion a fade this close to its end is over
const MARGIN = 24;               // px round the field still counted as in view (the halo reaches past the border)

export const glowColor = (a) => `rgba(255,244,228,${a.toFixed(3)})`;

// one frame of the look: G = GLOW x the field's level, ang the glints' angle (deg), breath 0..1
export function glowFrame({ G, ang, breath, reduced }) {
  const C = glowColor;
  if (reduced) return { ring: C(G * 0.3), halo: `0 0 15px ${C(G * 0.14)}` };
  return {
    ring: `conic-gradient(from ${ang.toFixed(2)}deg, ${C(0)} 0deg, ${C(G)} 38deg, ${C(0)} 80deg, ${C(0)} 180deg, ${C(G * 0.55)} 218deg, ${C(0)} 260deg), ${C(G * (0.12 + 0.25 * breath))}`,
    halo: `0 0 ${(10 + 10 * breath).toFixed(2)}px ${C(G * (0.06 + 0.16 * breath))}`,
  };
}

// root: where focusin is heard; fields: the elements that may glow; sent(): the form is sent (the glow fades out);
// off(): nothing may glow right now, the sent letter is flying off as an envelope (the glow is gone at once).
// IO, RO: the IntersectionObserver and ResizeObserver to use (the window's by default; without them a rect check and
// the window's scroll and resize do). Returns { pick(field), wake(), level(field), stop() }.
export function mountGlow({ root, fields, doc, win, raf, caf, now, reduced = false, sent = () => false, off: gone = () => false,
  IO = win.IntersectionObserver, RO = win.ResizeObserver }) {
  const glows = [];
  let target = null, id = null, last = null, ang = 0, phase = 0, dead = false;
  // a field the observer has reported on is in view or not by its word (`seen`); until then, by its rect
  const io = IO ? new IO((entries) => {
    let back = false;
    for (const e of entries) {
      const g = glows.find((x) => x.f === e.target);
      if (!g) continue;
      if (e.isIntersecting && g.seen !== true) back = true;
      g.seen = e.isIntersecting;
    }
    if (back) wake();
  }, { rootMargin: `${MARGIN}px` }) : null;
  const ro = RO ? new RO(() => wake()) : null;   // a field or the page resized (a line shown above a field moves it)
  if (ro) ro.observe(root);

  const glowOf = (f) => {
    let g = glows.find((x) => x.f === f);
    if (g) return g;
    const ring = doc.createElement('div'), halo = doc.createElement('div');
    ring.className = 'cf-glow';
    halo.className = 'cf-glow-halo';
    ring.style.display = halo.style.display = 'none';
    doc.body.append(halo, ring);
    g = { f, ring, halo, a: 0, seen: null, rad: null };
    glows.push(g);
    if (io) io.observe(f);
    if (ro) ro.observe(f);
    return g;
  };
  const hide = (g) => { g.ring.style.display = g.halo.style.display = 'none'; };
  const paused = () => !!doc.hidden || doc.documentElement.classList.contains('boot') || !!gone();
  const shown = (f) => f.isConnected && f.getClientRects().length > 0;
  const inView = (g, r) => {
    if (g.seen !== null) return g.seen;
    const vw = win.innerWidth ?? Infinity, vh = win.innerHeight ?? Infinity;
    return r.top + r.height >= -MARGIN && r.top <= vh + MARGIN && r.left + r.width >= -MARGIN && r.left <= vw + MARGIN;
  };

  const frame = () => {
    id = null;
    if (dead) return;
    const t = now(), dt = last === null ? 0 : Math.min(0.1, (t - last) / 1000);
    last = t;
    const k = 1 - Math.exp(-dt / Math.max(0.02, GLOW_FADE / 3));
    if (!reduced) {
      ang = (ang + 360 * GLOW_SPEED * dt) % 360;
      phase += dt * Math.PI * 2 * GLOW_SPEED * 1.6;
    }
    const breath = 0.5 + 0.5 * Math.sin(phase);
    const off = paused(), can = !off && !sent();
    let busy = false;
    for (const g of glows) {
      if (off || !shown(g.f)) { g.a = 0; hide(g); continue; }
      const goal = can && g.f === target ? 1 : 0;
      if (!goal && g.a === 0) { hide(g); continue; }
      const r = g.seen === null ? g.f.getBoundingClientRect() : null;
      // out of sight: no frames for it; a glow on its way out is simply out, the lit one waits as it is
      if (!inView(g, r)) { if (!goal) { g.a = 0; hide(g); } continue; }
      g.a += (goal - g.a) * k;
      if (reduced && Math.abs(goal - g.a) < SETTLED) g.a = goal;
      const G = GLOW * g.a;
      if (G <= SEEN) { if (!goal) g.a = 0; else busy = true; hide(g); continue; }
      if (!reduced || g.a !== goal) busy = true;   // reduced motion: a settled ring is still, so no more frames
      const box = r || g.f.getBoundingClientRect();
      const rad = g.rad ??= win.getComputedStyle(g.f).borderRadius || '4px';
      for (const el of [g.ring, g.halo]) {
        el.style.left = `${box.left + win.scrollX - 1}px`;
        el.style.top = `${box.top + win.scrollY - 1}px`;
        el.style.width = `${box.width + 2}px`;
        el.style.height = `${box.height + 2}px`;
        el.style.borderRadius = rad;
        el.style.display = 'block';
      }
      const look = glowFrame({ G, ang, breath, reduced });
      g.ring.style.background = look.ring;
      g.halo.style.boxShadow = look.halo;
    }
    if (busy) id = raf(frame);
    else last = null;   // idle: the next wake starts the clock afresh
  };

  const wake = () => {
    if (dead || id !== null) return;
    id = raf(frame);
  };
  const pick = (f) => {
    if (dead || !fields.includes(f)) return;
    target = f;
    glowOf(f);
    wake();
  };
  const onFocus = (e) => {
    const f = fields.find((x) => x === e.target || (x.contains && x.contains(e.target)));
    if (f) pick(f);
  };
  const onVisible = () => { if (!doc.hidden) wake(); };
  const onResize = () => { for (const g of glows) g.rad = null; wake(); };
  root.addEventListener('focusin', onFocus);
  doc.addEventListener('visibilitychange', onVisible);
  if (win.addEventListener) {
    if (!io) win.addEventListener('scroll', wake, { passive: true });
    win.addEventListener('resize', onResize);
  }

  return {
    pick,
    wake,
    level: (f) => glows.find((x) => x.f === f)?.a ?? 0,
    stop() {
      dead = true;
      if (id !== null) caf(id);
      id = null;
      root.removeEventListener('focusin', onFocus);
      doc.removeEventListener('visibilitychange', onVisible);
      if (win.removeEventListener) {
        if (!io) win.removeEventListener('scroll', wake, { passive: true });
        win.removeEventListener('resize', onResize);
      }
      if (io) io.disconnect();
      if (ro) ro.disconnect();
      for (const g of glows) { g.ring.remove(); g.halo.remove(); }
      glows.length = 0;
    },
  };
}
