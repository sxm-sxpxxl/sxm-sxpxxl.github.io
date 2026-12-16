// Carousel arithmetic without a DOM.

// the frame index wrapped into 0..n-1, for steps past either end
export function wrapIndex(i, n) {
  return ((i % n) + n) % n;
}

// the side a new frame comes from: an arrow has its own side, also when it wraps round; a dot lies where `to - from` points
export function sideOf(from, to, arrow) {
  return arrow === -1 || arrow === 1 ? arrow : to > from ? 1 : -1;
}

const SLIDE_MS = 320, SHIFT = 48, DECODE_MS = 300;
const EASE = 'cubic-bezier(.3,.7,.2,1)';

// how a frame changes. `dir` is the side the new frame comes from (1 right, -1 left): it drifts in 48 px and fades in,
// the old one drifts 48 px the other way and fades out. With reduced motion the frames only dissolve.
export function slidePlan(dir, reduced) {
  const options = { duration: SLIDE_MS, easing: reduced ? 'ease-out' : EASE, fill: 'both' };
  if (reduced) {
    return {
      enter: { keyframes: [{ opacity: 0 }, { opacity: 1 }], options },
      leave: { keyframes: [{ opacity: 1 }, { opacity: 0 }], options },
    };
  }
  return {
    enter: { keyframes: [{ transform: `translateX(${dir * SHIFT}px)`, opacity: 0 }, { transform: 'none', opacity: 1 }], options },
    leave: { keyframes: [{ transform: 'none', opacity: 1 }, { transform: `translateX(${-dir * SHIFT}px)`, opacity: 0 }], options },
  };
}

// the frames next to i, round the ends: they are loaded ahead
export function neighbours(i, n) {
  return [wrapIndex(i - 1, n), wrapIndex(i + 1, n)];
}

// resolves when the picture is decoded, a broken one included, or after `ms`, whichever comes first; never rejects
export function readyWithin(img, ms = DECODE_MS) {
  return new Promise((resolve) => {
    const timer = setTimeout(resolve, ms);
    const fin = () => { clearTimeout(timer); resolve(); };
    try {
      if (img && typeof img.decode === 'function') img.decode().then(fin, fin);
    } catch { fin(); }
  });
}
