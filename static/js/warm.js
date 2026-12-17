// the same strings as the <img> of templates/metta.html (a test keeps them equal), so the browser picks the file it will show
export const LOGO = {
  srcset: '/img/metta/mc-logo-h-1280.webp 1280w, /img/metta/mc-logo-h.webp 2560w',
  sizes: '105vw',
  src: '/img/metta/mc-logo-h.webp',
};

// The Metta logo is fetched into the cache, so it is ready when the tab opens: at once under the boot screen (the visitor
// is reading the log, the network is free, normal priority), otherwise once the browser idles (low priority).
// Not on a data saver, and not when Metta is the page already open.
export function warmMettaLogo({ win, doc }) {
  if (win.navigator?.connection?.saveData) return;
  if (doc.body?.dataset?.tab === 'metta') return;
  const go = (low) => {
    const img = new win.Image();
    img.decoding = 'async';
    if (low) img.fetchPriority = 'low';   // a browser without it just keeps the property
    img.sizes = LOGO.sizes;   // before srcset, so the choice is made for the right width
    img.srcset = LOGO.srcset;
    img.src = LOGO.src;
  };
  if (doc.documentElement?.classList?.contains('boot')) return go(false);
  const idle = () => go(true);
  if (typeof win.requestIdleCallback === 'function') win.requestIdleCallback(idle, { timeout: 4000 });
  else win.setTimeout(idle, 2000);
}
