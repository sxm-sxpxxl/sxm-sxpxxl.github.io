import { installDragGuard } from './behaviour.js';
import { createRouter, routeOf, isOpenTabClick, safeHash } from './router.js';
export { safeHash };
import { installPhoneMenu } from './phone-menu.js';
import { PAGE_MODULES, makeContext, createMounter, landAfterBoot } from './pages.js';
import { createSound, THEME_OF } from './sound/engine.js';
import { installSfx } from './sound/sfx.js';
import { runBoot } from './boot.js';
import { soundFiles, installSound, safeStorage } from './sound/wire.js';
import { createLiveHost, watchSize, backgroundDpr } from './live/host.js';
import { mountBreath } from './live/breath.js';
import { trackPointer } from './live/chart.js';
import { createNeonSound } from './sound/neon-sound.js';
import { installTabsFx } from './tabs-fx.js';
import { warmMettaLogo } from './warm.js';

installDragGuard(document);
// the paper of every tab breathes, under the boot screen too; it stays still only on a hidden tab and under reduced motion
mountBreath(document, { raf: (fn) => requestAnimationFrame(fn), now: () => performance.now(), reduced: matchMedia('(prefers-reduced-motion: reduce)').matches });

const audio = createSound({
  createContext: () => new (window.AudioContext || window.webkitAudioContext)(),
  fetchBytes: (u) => fetch(u).then((r) => { if (!r.ok) throw new Error(`${u}: ${r.status}`); return r.arrayBuffer(); }),
  storage: safeStorage(window),
  timers: { set: (fn, ms) => setTimeout(fn, ms), clear: (id) => clearTimeout(id) },
  files: soundFiles(),
  // the site's tab hidden: the sound goes quiet, and comes back when it is seen (if it is still on)
  visibility: { hidden: () => document.hidden, subscribe: (fn) => document.addEventListener('visibilitychange', fn) },
});
if (document.documentElement.classList.contains('boot')) {
  runBoot(document, audio, { reduced: matchMedia('(prefers-reduced-motion: reduce)').matches });
}
installSound(document, audio);
installSfx(document, audio, { touch: matchMedia('(hover: none) and (pointer: coarse)').matches });
audio.theme(THEME_OF[document.body.dataset.tab]); // before a gesture this only fetches the bytes (and only if sound is on)

// the neon's crackle (behind its pace gate) and hum: one for the header tabs and the logo of SXM Tools (through the page context)
const neonSound = createNeonSound(audio);
// the project tabs of the header: neon, graphite and ash under the mouse, and a lure now and then
installTabsFx(document, {
  audio, sound: neonSound,
  reduced: matchMedia('(prefers-reduced-motion: reduce)').matches,
  timers: { set: (fn, ms) => setTimeout(fn, ms), clear: (id) => clearTimeout(id) },
  raf: (fn) => requestAnimationFrame(fn), caf: (id) => cancelAnimationFrame(id),
});

const origin = location.origin;
const page = document.getElementById('page');
const modules = {};
const load = async (tab) => (modules[tab] ??= await PAGE_MODULES[tab]());
const phoneMenu = installPhoneMenu(document.querySelector('.tabs'), { tab: document.body.dataset.tab, reducedMotion: matchMedia('(prefers-reduced-motion: reduce)').matches });
// the living background: one canvas behind the page; the tab module that wants a scene hands it over in mount() and takes it back in unmount()
const stage = document.body; // the canvas fills the body: the whole window wide, the whole page tall
const dpr = backgroundDpr(window.devicePixelRatio, matchMedia('(hover: none) and (pointer: coarse)').matches);
const liveHost = createLiveHost({
  canvas: document.getElementById('bg'),
  raf: (fn) => requestAnimationFrame(fn),
  now: () => performance.now(),
  dpr,
  reduced: matchMedia('(prefers-reduced-motion: reduce)').matches,
  hidden: () => document.hidden || document.documentElement.classList.contains('boot'), // the chart starts fresh when the boot ends
  size: () => stage.getBoundingClientRect(),
  win: window, // under reduced motion a scroll repaints the part of the page in view
});
watchSize(liveHost, { container: stage, ResizeObserver: window.ResizeObserver, win: window, fonts: document.fonts }); // the page grows or shrinks: refit and redraw in that frame
const mouse = trackPointer(window, () => performance.now(), () => stage.getBoundingClientRect());
// canvas(w, h): an off-screen canvas for a scene's paper and grain
const live = { use: liveHost.use, pointer: mouse.pointer, canvas: (w, h) => Object.assign(document.createElement('canvas'), { width: w, height: h }), dpr };
const mounter = createMounter({ load, root: page, context: (route) => ({ ...makeContext(window, route, audio, live, neonSound), sync: (href) => router.sync(href) }) });

async function fetchPage(path, signal) {
  const res = await fetch(path, { signal });
  if (!res.ok) throw new Error(`${path}: ${res.status}`);
  const doc = new DOMParser().parseFromString(await res.text(), 'text/html');
  const tab = doc.body.dataset.tab;
  await load(tab); // warm, so the module mounts right after the swap
  return { tab, title: doc.title, html: doc.getElementById('page').innerHTML };
}

function scrollToHash(hash) {
  const id = safeHash(hash);
  const el = id && document.getElementById(id);
  if (el) el.scrollIntoView(); else window.scrollTo(0, 0);
}

let swaps = 0;   // pages swapped in since the load
function render(next, route, { push }) {
  swaps++;
  mounter.release();
  page.innerHTML = next.html;
  document.title = next.title;
  document.body.dataset.tab = next.tab;
  for (const a of document.querySelectorAll('.tab')) {
    const open = a.dataset.p === next.tab;
    a.classList.toggle('on', open);
    if (open) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current');
  }
  phoneMenu.update(next.tab);
  audio.theme(THEME_OF[next.tab]);
  if (push) history.pushState(null, '', route.path + route.search + route.hash);
  page.classList.remove('enter');
  void page.offsetWidth; // restart the fade
  page.classList.add('enter');
  page.focus({ preventScroll: true });
  scrollToHash(route.hash);
  liveHost.resize(); // the new page has its own height, scene or not
  mounter.show(route).then(() => liveHost.resize()); // and the module may change it once mounted
}

function onSamePage(route, { push }) {
  if (push) history.pushState(null, '', route.path + route.search + route.hash);
  // a tab module may take the hash itself (contact opens a record): it cancels the event
  if (page.dispatchEvent(new CustomEvent('samepage', { cancelable: true, detail: { route } }))) scrollToHash(route.hash);
}

const router = createRouter({ origin, fetchPage, render, onSamePage, current: location.href });
// if the page cannot be fetched, a plain navigation still gets there
const go = (href, opts) => router.go(href, opts).catch(() => location.assign(href));

document.addEventListener('click', (e) => {
  if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
  const a = e.target.closest('a[href]');
  if (!a || a.target === '_blank' || a.hasAttribute('download') || !routeOf(a.href, origin)) return;
  e.preventDefault();
  if (a.matches('a.tab[data-p]') && isOpenTabClick(a.dataset.p, document.body.dataset.tab, a.href, origin)) return;
  go(a.href);
});
addEventListener('popstate', () => go(location.href, { push: false }));

const first = routeOf(location.href, origin);
if (first) {
  mounter.show(first).then(() => {
    liveHost.resize();
    // under the boot screen the page stays at the top; its hash (a product, a record, #cfMsg, any id) is reached after
    landAfterBoot({ doc: document, page, route: first, scroll: scrollToHash, still: () => swaps === 0 });
  });
}

// once the site is up, the browser fetches the Metta logo while it idles, so that tab shows it at once
warmMettaLogo({ win: window, doc: document });
