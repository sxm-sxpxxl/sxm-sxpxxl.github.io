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
  };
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
