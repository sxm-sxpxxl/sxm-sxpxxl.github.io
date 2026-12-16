// The module of each tab, loaded on demand, and the context every module is mounted with.

export const PAGE_MODULES = {
  sxm: () => import('./pages/sxm.js'),
  about: () => import('./pages/about.js'),
  etudes: () => import('./pages/etudes.js'),
  metta: () => import('./pages/metta.js'),
  contact: () => import('./pages/contact.js'),
};

// neonSound: the one createNeonSound of app.js, so the crackle's pace gate is shared by the header tab and the logo
export function makeContext(win, route, audio = null, live = null, neonSound = null) {
  return {
    reducedMotion: win.matchMedia('(prefers-reduced-motion: reduce)').matches,
    audio,
    live,
    neonSound,
    now: () => win.performance.now(),
    params: new URLSearchParams(route.search),
    hash: route.hash,
    // mounted under the boot screen: the page is pinned to the top, so the module opens what the hash names and leaves
    // the scroll to landAfterBoot
    boot: !!(win.document && win.document.documentElement.classList.contains('boot')),
    // runs fn once the boot screen is gone (at once without one); returns a function that forgets it
    afterBoot: (fn) => afterBoot(win.document, fn),
  };
}

// fn() now if the boot screen is not up, else when it ends ('bootend'), once. Returns a function that forgets it.
export function afterBoot(doc, fn) {
  if (!doc.documentElement.classList.contains('boot')) { fn(); return () => {}; }
  const go = () => { doc.removeEventListener('bootend', go); fn(); };
  doc.addEventListener('bootend', go);
  return () => doc.removeEventListener('bootend', go);
}

// A full load with a hash, mounted under the boot screen: when the boot ends, the hash is handled as if it were a
// same-page navigation. The 'samepage' event goes to the page (a module that takes the hash cancels it); otherwise
// scroll(hash) goes to the element with that id. Nothing without a hash or a boot, or once still() turns false (the
// visitor has gone elsewhere). Returns a function that forgets it.
export function landAfterBoot({ doc, page, route, scroll, still = () => true }) {
  if (!route.hash || route.hash.length < 2 || !doc.documentElement.classList.contains('boot')) return () => {};
  const land = () => {
    doc.removeEventListener('bootend', land);
    if (!still()) return;
    if (page.dispatchEvent(new CustomEvent('samepage', { cancelable: true, detail: { route } }))) scroll(route.hash);
  };
  doc.addEventListener('bootend', land);
  return () => doc.removeEventListener('bootend', land);
}

// Mounts one module at a time. The loader may resolve in any order; only the latest show() mounts, and release()
// (or a newer show) cancels one still loading, so exactly one module is mounted and it belongs to the last address.
export function createMounter({ load, root, context }) {
  let mounted = null;
  let ticket = 0;
  const release = () => {
    ticket++;
    if (mounted) { const m = mounted; mounted = null; m.unmount(); }
  };
  return {
    release,
    async show(route) {
      release();
      const mine = ticket;
      const mod = await load(route.tab);
      if (mine !== ticket) return;
      mounted = mod;
      mod.mount(root, context(route));
    },
  };
}
