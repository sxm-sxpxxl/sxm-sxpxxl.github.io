// the metta tab: the big LoST and AB letters and the logo are placed by measured glyphs, so they hold for any font.
// mount() places them, and again once the fonts are loaded and whenever the page width changes; unmount() removes all that.

let off = [];
let ctx2d = null;

// the canvas knows the ink of a glyph (the box the browser's own text layout does not give); made once, lazily
const canvas = () => ctx2d || (ctx2d = document.createElement('canvas').getContext('2d'));

// ink and font boxes of a text in the computed style cs; measured at 10x and scaled back because the canvas rounds
// glyph boxes to whole pixels
function measure(cs, text) {
  const cv = canvas();
  cv.font = `${cs.fontStyle} ${cs.fontWeight} ${parseFloat(cs.fontSize) * 10}px ${cs.fontFamily}`;
  cv.letterSpacing = `${(parseFloat(cs.letterSpacing) || 0) * 10}px`; // the canvas knows nothing of CSS tracking
  const m = cv.measureText(text);
  return {
    left: m.actualBoundingBoxLeft / 10, right: m.actualBoundingBoxRight / 10,
    ascent: m.actualBoundingBoxAscent / 10, descent: m.actualBoundingBoxDescent / 10,
    fontAscent: m.fontBoundingBoxAscent / 10, fontDescent: m.fontBoundingBoxDescent / 10,
  };
}

const firstChar = (el, cs) => {
  const c = el.textContent.trim().charAt(0);
  return cs.textTransform === 'uppercase' ? c.toUpperCase() : c;
};

// The ink of each game's first letter stands on the ink of its title's first letter (L over the L of "Light", A over the A of
// "Auspicious"); the bottom of the letters' ink lies where the ink of the title's first letter ends (the title line; a
// hand-drawn face has its letters off the baseline by a share of their size, so the baseline alone would leave them high); "then ↓" stands halfway between the last line
// of the game above and the top of the next game's letters, 32px from each (its 4px of padding and 28px of margin).
// The logo's left ink (the M, x 491 of the picture's 1920) meets the lead's ink; on a phone --x ignores that.
export function placeLetters(root) {
  const page = root.querySelector('#p-metta') || root;
  if (!page.isConnected || !page.getClientRects().length) return; // a hidden page measures nothing
  const entries = [...page.querySelectorAll('.mc-entry')];
  for (const e of entries) for (const p of ['--jx', '--jy', '--abfs']) e.style.removeProperty(p);
  for (const e of entries) e.style.marginTop = '';

  // a wide face would run the letters out of the card: they shrink to its width (the card's own box, before shifting)
  for (const e of entries) {
    const ls = getComputedStyle(e, '::before'), m = measure(ls, e.dataset.ab);
    const w = m.left + m.right, room = e.getBoundingClientRect().width * .96;
    if (w > room) e.style.setProperty('--abfs', `${(parseFloat(ls.fontSize) * room / w).toFixed(2)}px`);
  }

  const tops = new Map();
  for (const e of entries) {
    const h = e.querySelector('h3'), hs = getComputedStyle(h), ls = getComputedStyle(e, '::before');
    const eb = e.getBoundingClientRect(), hb = h.getBoundingClientRect();
    const t = measure(hs, firstChar(h, hs));
    // the title's first baseline: the line box is centred on its font box
    const base = hb.top - eb.top + (parseFloat(hs.lineHeight) - t.fontAscent - t.fontDescent) / 2 + t.fontAscent;
    const first = measure(ls, e.dataset.ab.charAt(0)), fs = parseFloat(ls.fontSize);
    // the baseline the letters need for their ink to end where the title's ink ends
    const lettersBase = base + t.descent - first.descent;
    // their own baseline lies inBox below their box's top
    const inBox = (fs - first.fontAscent - first.fontDescent) / 2 + first.fontAscent;
    e.style.setProperty('--jx', (hb.left - eb.left - t.left + first.left).toFixed(2) + 'px');
    e.style.setProperty('--jy', (lettersBase - inBox).toFixed(2) + 'px');
    tops.set(e, lettersBase - measure(ls, e.dataset.ab).ascent); // the top of the letters, from the top of the entry
  }

  // "then ↓" halfway: the letters of every following game start 28px below the link's box (32px below its text)
  entries.forEach((e, i) => {
    const link = i > 0 && e.previousElementSibling;
    if (!link || !link.classList.contains('mc-link')) return;
    const want = link.getBoundingClientRect().bottom + 28 - tops.get(e);
    const shift = want - e.getBoundingClientRect().top;
    if (Math.abs(shift) > .05) e.style.marginTop = `${(parseFloat(getComputedStyle(e).marginTop) + shift).toFixed(2)}px`;
  });

  // the logo on the left of a computer: the M's ink meets the lead's ink
  const pic = page.querySelector('.mc-pic'), lead = page.querySelector('.lead');
  page.style.setProperty('--dx', '0px');
  if (pic && lead) {
    const ib = pic.getBoundingClientRect(), lcs = getComputedStyle(lead);
    const dx = lead.getBoundingClientRect().left - measure(lcs, firstChar(lead, lcs)).left - (ib.left + ib.width * 491 / 1920);
    page.style.setProperty('--dx', `${dx.toFixed(2)}px`);
  }
}

export function mount(root, ctx) {
  const page = root.querySelector('#p-metta');
  if (!page) return;
  let frame = 0, dead = false;
  const again = () => {
    if (dead) return;
    cancelAnimationFrame(frame);
    frame = requestAnimationFrame(() => placeLetters(root));
  };
  placeLetters(root);
  let width = page.getBoundingClientRect().width;
  if (typeof ResizeObserver !== 'undefined') {
    const ro = new ResizeObserver(() => {
      const w = page.getBoundingClientRect().width;
      if (w !== width) { width = w; again(); }
    });
    ro.observe(page);
    off.push(() => ro.disconnect());
  } else {
    window.addEventListener('resize', again);
    off.push(() => window.removeEventListener('resize', again));
  }
  if (document.fonts) {
    // the faces load when first used, possibly after `ready` has settled: measure again whenever a load finishes
    document.fonts.ready.then(again);
    document.fonts.addEventListener('loadingdone', again);
    off.push(() => document.fonts.removeEventListener('loadingdone', again));
  }
  off.push(() => { dead = true; cancelAnimationFrame(frame); });
}

export function unmount() {
  for (const f of off) f();
  off = [];
}
