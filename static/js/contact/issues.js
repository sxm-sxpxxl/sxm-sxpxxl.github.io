// Known issues and FAQ without a DOM: anchors, deep links and counters.

// the anchor of a record: the Notion number finds it, the slug is for readability
export function anchorOf(kind, id, slug) {
  return `${kind}-${id}-${slug}`;
}

// '#ki-12-anything' -> { kind: 'ki', id: 12 }; anything that does not name a record -> null
export function parseDeepLink(hash) {
  let h = String(hash ?? '');
  try { h = decodeURIComponent(h); } catch { /* keep the raw text */ }
  const m = /^#?(ki|faq)-(\d+)(?:-|$)/.exec(h);
  return m ? { kind: m[1], id: Number(m[2]) } : null;
}

// what the lists show for one product: an empty list is one line, with no section and no table header
export function listParts({ open, fixed }, faq) {
  const openText = fixed > 0 ? 'No open issues for this product.' : 'Nothing here for this product.';
  return { openSec: open > 0, openNone: open === 0, openText, fixedSec: fixed > 0, faqTable: faq > 0, faqNone: faq === 0 };
}

// the two counters of one product: not fixed (investigating, planned, won't fix) and fixed
export function countsFor(items, product) {
  const mine = items.filter((i) => i.product === product);
  const fixed = mine.filter((i) => i.status === 'fixed').length;
  return { open: mine.length - fixed, fixed };
}
