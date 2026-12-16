// the fold of a product body: opens in 0.42 s, the one it replaces folds in 0.32 s. Pure plan plus a small runner;
// the animate function is passed in, so this runs under node --test.
const OPEN_MS = 420, CLOSE_MS = 320, STILL_MS = 250;

// keyframes and options for the body that opens and the one that folds. Heights are the bodies' border-box heights;
// the bottom padding is left to the element itself at the full-height end, and folds to 0 with the height.
export function foldPlan(prevH, nextH, reduced) {
  if (reduced) {
    return {
      open: { keyframes: [{ opacity: 0 }, { opacity: 1 }], options: { duration: STILL_MS, easing: 'ease-out' } },
      close: { keyframes: [{ opacity: 1 }, { opacity: 0 }], options: { duration: STILL_MS, easing: 'ease-in' } },
    };
  }
  return {
    open: {
      keyframes: [
        { height: '0px', paddingBottom: '0px', opacity: 0 },
        { height: `${nextH}px`, opacity: 1, offset: 0.75 },
        { height: `${nextH}px`, opacity: 1 },
      ],
      options: { duration: OPEN_MS, easing: 'cubic-bezier(.3,.7,.2,1)' },
    },
    close: {
      keyframes: [
        { height: `${prevH}px`, opacity: 1 },
        { height: `${prevH * 0.85}px`, opacity: 0, offset: 0.35 },
        { height: '0px', paddingBottom: '0px', opacity: 0 },
      ],
      options: { duration: CLOSE_MS, easing: 'cubic-bezier(.4,0,.2,1)' },
    },
  };
}

// run([{ el, keyframes, options, done }, ...]) first brings every running motion to its end (finish() plus its done()),
// then starts all of these together, so only the newest click's motions are ever running. settle() does just the first part.
export function createFolder({ animate }) {
  let running = [];
  const settle = () => {
    for (const r of running.splice(0)) {
      try { r.anim.finish(); } catch { /* already over */ }
      r.fin();
    }
  };
  const start = ({ el, keyframes, options, done }) => {
    const anim = animate(el, keyframes, options);
    let over = false;
    const fin = () => {
      if (over) return;
      over = true;
      running = running.filter((r) => r.anim !== anim);
      if (done) done();
    };
    running.push({ anim, fin });
    if (anim.finished) anim.finished.then(fin, fin);
    return anim;
  };
  const run = (motions) => { settle(); return motions.map(start); };
  const play = (el, keyframes, options, done) => run([{ el, keyframes, options, done }])[0];
  return { run, play, settle, busy: () => running.length > 0 };
}
