// the unfolding of a known issue or FAQ record: its .ki-fold (border-box, clipped while it moves) grows from nothing to
// its height with 8 px over and 22 px under the body, the content showing by .75; folding runs back, the content gone by
// .35. With reduced motion only the content fades. Pure plan; contact.js runs it through createFolder (sxm/fold.js).
const OPEN_MS = 320, CLOSE_MS = 240, STILL_MS = 250;

// h: the scrollHeight of the open .ki-fold, measured at the click
export function recordFold(h, reduced) {
  if (reduced) {
    return {
      open: { keyframes: [{ opacity: 0 }, { opacity: 1 }], options: { duration: STILL_MS, easing: 'ease-out' } },
      close: { keyframes: [{ opacity: 1 }, { opacity: 0 }], options: { duration: STILL_MS, easing: 'ease-in' } },
    };
  }
  const shut = { height: '0px', paddingTop: '0px', paddingBottom: '0px', opacity: 0 };
  const full = { height: `${h}px`, paddingTop: '8px', paddingBottom: '22px', opacity: 1 };
  return {
    open: {
      keyframes: [{ ...shut }, { opacity: 1, offset: 0.75 }, { ...full }],
      options: { duration: OPEN_MS, easing: 'cubic-bezier(.3,.7,.2,1)' },
    },
    close: {
      keyframes: [{ ...full }, { opacity: 0, offset: 0.35 }, { ...shut }],
      options: { duration: CLOSE_MS, easing: 'cubic-bezier(.4,0,.2,1)' },
    },
  };
}

// the title row's cells, in the same run and timing as the fold: open, the row gives up its bottom line and 7 px of its
// padding; folding gives them back. They start (or end) at 12 px, not 13: the body row's own 1 px line is there from the
// first frame to the last, so row + body add up to the closed row exactly and the list below never jumps.
// Reduced motion: null, the padding changes at once with the classes.
export function rowFold(reduced) {
  if (reduced) return null;
  const shut = { paddingBottom: '12px', borderBottomColor: 'var(--line)' };
  const full = { paddingBottom: '6px', borderBottomColor: 'transparent' };
  const { open, close } = recordFold(0, false);
  return {
    open: { keyframes: [{ ...shut }, { ...full }], options: { ...open.options } },
    close: { keyframes: [{ ...full }, { ...shut }], options: { ...close.options } },
  };
}
