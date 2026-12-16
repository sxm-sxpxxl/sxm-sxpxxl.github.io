// The sent letter (R-T10g, chosen by the author on the stand 2026-12-16): once the Worker has said ok, the product row
// and the form fold into a paper envelope that flies off up and to the right, then the thanks fade in.
//
//   fold    440 ms   a sheet with clones of both (ids, frames and scripts stripped) over their union box shrinks to
//                    230×146 at its centre and turns to paper; the clones fade out in 300 ms; the originals are hidden
//   seal             the envelope (an SVG in a fixed layer that clips it, so no scrollbar ever shows): the box in
//                    120 ms, the flap drawn in 300 ms after 60, the side folds in 260 ms after 220
//   hold    620 ms
//   fly     900 ms   up to (0.55·width, −0.7·height), turning −14° and shrinking to 0.6 as it fades
//   land             the layers go, the product row leaves the flow, land() shows the thanks, which fade in 450 ms
//
// Reduced motion: no fold and no flight, the form and the product row fade out in 200 ms, the thanks in 250. Under
// the boot screen it lands at once. The send has already gone through, so whatever fails here, the thanks still come.
// cancel() (the page is left) takes every layer away, shows the originals again, and nothing more happens.
// The DOM, animate() and the timer come from outside, so it runs in node tests.

export const ENV_W = 230, ENV_H = 146;
export const FOLD = { duration: 440, easing: 'cubic-bezier(.5,0,.2,1)' };
export const HOLD = 620;
export const FLY = { duration: 900, easing: 'cubic-bezier(.55,0,.35,1)' };
const PAPER = { fill: '#e9e3d6', stroke: 'rgba(52,46,38,.6)', shadow: '0 6px 18px rgba(0,0,0,.45)' };
const SVG = 'http://www.w3.org/2000/svg';
const SILENT = { fold() {}, flap() {}, fly() {} };
const FADE_IN = [{ opacity: 0 }, { opacity: 1 }], FADE_OUT = [{ opacity: 1 }, { opacity: 0 }];

// prod, form: the product row and the form; done: the thanks block; land(): shows it (adds cf-sent);
// dress(clone): a last touch on each clone (the send button's label); sound: { fold, flap, fly }.
// Returns { finished: a promise of true (landed) or false (cancelled), cancel() }.
export function sendOff({ doc, win, prod, form, done, land, animate, wait, sound = SILENT, reduced = false, dress = () => {} }) {
  const parts = [prod, form].filter(Boolean);
  const layers = [], running = [];
  let dead = false, stopped, hidden = false;
  const stop = new Promise((r) => { stopped = r; });
  const step = (p) => Promise.race([Promise.resolve(p).catch(() => {}), stop]);
  const run = (el, kf, o) => {
    const a = animate(el, kf, o);
    if (a) running.push(a);
    return a;
  };
  const ended = (a) => step(a && a.finished);
  const show = () => { if (hidden) for (const el of parts) el.style.visibility = ''; hidden = false; };
  const clear = () => {
    for (const l of layers.splice(0)) { try { l.remove(); } catch { /* ignore */ } }
    for (const a of running.splice(0)) { try { a.cancel(); } catch { /* ignore */ } }
    show();
  };
  let landed = false;
  const finish = () => {
    if (landed) return true;
    landed = true;
    for (const l of layers.splice(0)) { try { l.remove(); } catch { /* ignore */ } }
    if (prod) prod.style.display = 'none';   // it went into the letter too: no gap where it was
    try { land(); } finally {
      clear();
      try {
        animate(done, reduced ? FADE_IN : [{ opacity: 0, transform: 'translateY(6px)' }, { opacity: 1, transform: 'none' }],
          reduced ? { duration: 250, easing: 'ease-out' } : { duration: 450, easing: 'ease-out' });
      } catch { /* the thanks are there, only without the fade */ }
    }
    return true;
  };

  function sheetOf() {
    const sx = win.scrollX || 0, sy = win.scrollY || 0;
    const rs = parts.map((el) => el.getBoundingClientRect());
    const L = Math.min(...rs.map((r) => r.left)), T = Math.min(...rs.map((r) => r.top));
    const W = Math.max(1, Math.max(...rs.map((r) => r.right)) - L), H = Math.max(1, Math.max(...rs.map((r) => r.bottom)) - T);
    const sheet = doc.createElement('div');
    sheet.setAttribute('aria-hidden', 'true');
    sheet.inert = true;
    sheet.style.cssText = `position:absolute;left:${L + sx}px;top:${T + sy}px;width:${W}px;height:${H}px;pointer-events:none;z-index:5;` +
      'transform-origin:50% 50%;border:1px solid transparent;border-radius:4px;box-sizing:border-box';
    const clones = parts.map((el, i) => {
      const c = el.cloneNode(true);
      c.removeAttribute('id');
      for (const n of [...c.querySelectorAll('[id]')]) n.removeAttribute('id');
      for (const n of [...c.querySelectorAll('iframe, script')]) n.remove();
      const from = [...el.querySelectorAll('select')], to = [...c.querySelectorAll('select')];
      to.forEach((s, k) => { if (from[k]) s.value = from[k].value; });
      c.style.cssText = `position:absolute;margin:0;left:${rs[i].left - L}px;top:${rs[i].top - T}px;width:${rs[i].width}px`;
      dress(c);
      return c;
    });
    sheet.append(...clones);
    return { sheet, clones, W, H, cx: L + W / 2, cy: T + H / 2 };
  }

  function envelopeAt(cx, cy) {
    const make = (tag, attrs) => {
      const n = doc.createElementNS(SVG, tag);
      for (const [k, v] of Object.entries(attrs)) n.setAttribute(k, String(v));
      return n;
    };
    const line = { fill: 'none', stroke: PAPER.stroke, 'stroke-width': 1 };
    const svg = make('svg', { width: ENV_W, height: ENV_H, 'aria-hidden': 'true' });
    svg.style.cssText = `position:absolute;margin:0;left:${cx - ENV_W / 2}px;top:${cy - ENV_H / 2}px;overflow:visible;` +
      'filter:drop-shadow(0 6px 12px rgba(0,0,0,.45))';
    const box = make('rect', { x: 0.5, y: 0.5, width: ENV_W - 1, height: ENV_H - 1, rx: 3, fill: PAPER.fill, stroke: PAPER.stroke, 'stroke-width': 1, opacity: 0 });
    const flap = make('path', { d: `M1 1 L${ENV_W / 2} ${ENV_H * 0.56} L${ENV_W - 1} 1`, ...line, pathLength: 1, 'stroke-dasharray': 1, 'stroke-dashoffset': 1 });
    const sides = make('path', { d: `M1 ${ENV_H - 1} L${ENV_W * 0.4} ${ENV_H * 0.48} M${ENV_W - 1} ${ENV_H - 1} L${ENV_W * 0.6} ${ENV_H * 0.48}`, ...line, opacity: 0 });
    svg.append(box, flap, sides);
    const sky = doc.createElement('div');
    sky.setAttribute('aria-hidden', 'true');
    sky.style.cssText = 'position:fixed;inset:0;overflow:hidden;pointer-events:none;z-index:6';
    sky.append(svg);
    return { sky, svg, box, flap, sides };
  }

  async function play() {
    if (doc.documentElement.classList.contains('boot')) return finish();
    if (reduced) {
      sound.fold();   // one soft paper burst; no whoosh
      const outs = parts.map((el) => run(el, FADE_OUT, { duration: 200, easing: 'ease-in', fill: 'forwards' }));
      await Promise.all(outs.map(ended));
      return dead ? false : finish();
    }
    const { sheet, clones, W, H, cx, cy } = sheetOf();
    doc.body.append(sheet);
    layers.push(sheet);
    for (const el of parts) el.style.visibility = 'hidden';
    hidden = true;
    sound.fold();
    const fold = run(sheet, [
      { transform: 'none', borderColor: 'transparent', background: 'rgba(0,0,0,0)', boxShadow: 'none' },
      { transform: `scale(${ENV_W / W}, ${ENV_H / H})`, borderColor: PAPER.stroke, background: PAPER.fill, boxShadow: PAPER.shadow },
    ], { ...FOLD, fill: 'forwards' });
    for (const c of clones) run(c, FADE_OUT, { duration: 300, easing: 'ease-in', fill: 'forwards' });
    const env = envelopeAt(cx, cy);   // viewport coordinates: the layer is fixed
    doc.body.append(env.sky);
    layers.push(env.sky);
    await ended(fold);
    if (dead) return false;
    sheet.remove();
    run(env.box, FADE_IN, { duration: 120, fill: 'forwards' });
    sound.flap();
    run(env.flap, [{ strokeDashoffset: 1 }, { strokeDashoffset: 0 }], { duration: 300, delay: 60, easing: 'ease-out', fill: 'forwards' });
    run(env.sides, [{ opacity: 0 }, { opacity: 0.55 }], { duration: 260, delay: 220, fill: 'forwards' });
    await step(wait(HOLD));
    if (dead) return false;
    sound.fly();
    const fly = run(env.svg, [
      { transform: 'translate(0px, 0px) rotate(0deg)', opacity: 1 },
      { transform: 'translate(0px, 8px) rotate(2deg)', opacity: 1, offset: 0.15 },
      { transform: `translate(${win.innerWidth * 0.55}px, ${-win.innerHeight * 0.7}px) rotate(-14deg) scale(.6)`, opacity: 0 },
    ], { ...FLY, fill: 'forwards' });
    await ended(fly);
    return dead ? false : finish();
  }

  const finished = play().catch(() => (dead ? false : finish()));
  return {
    finished,
    cancel() {
      if (dead || landed) return;
      dead = true;
      stopped();
      clear();
    },
  };
}

// «write another one»: the product row comes back into the flow, and it and the form fade in
export function comeBack({ prod, form, animate }) {
  if (prod) prod.style.display = '';
  for (const el of [prod, form]) {
    if (!el) continue;
    try { animate(el, FADE_IN, { duration: 350, easing: 'ease-out' }); } catch { /* shown, only without the fade */ }
  }
}
