// The module of each tab, loaded on demand, and the context every module is mounted with.

export const PAGE_MODULES = {
  sxm: () => import('./pages/sxm.js'),
  about: () => import('./pages/about.js'),
  etudes: () => import('./pages/etudes.js'),
  metta: () => import('./pages/metta.js'),
  contact: () => import('./pages/contact.js'),
};

// audio is filled in by the sound plan
export function makeContext(win, route) {
  return {
    reducedMotion: win.matchMedia('(prefers-reduced-motion: reduce)').matches,
    audio: null,
    now: () => win.performance.now(),
    params: new URLSearchParams(route.search),
    hash: route.hash,
  };
}
