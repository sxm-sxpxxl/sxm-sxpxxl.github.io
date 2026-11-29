import { installDragGuard } from './behaviour.js';
import { createRouter, routeOf } from './router.js';
import { PAGE_MODULES, makeContext } from './pages.js';

installDragGuard(document);

const origin = location.origin;
const page = document.getElementById('page');
const modules = {}; // loaded before render, so mounting is synchronous
let mounted = null;

const load = async (tab) => (modules[tab] ??= await PAGE_MODULES[tab]());

function mountTab(route) {
  mounted = modules[route.tab];
  mounted.mount(page, makeContext(window, route));
}

async function fetchPage(path, signal) {
  const res = await fetch(path, { signal });
  if (!res.ok) throw new Error(`${path}: ${res.status}`);
  const doc = new DOMParser().parseFromString(await res.text(), 'text/html');
  const tab = doc.body.dataset.tab;
  await load(tab);
  return { tab, title: doc.title, html: doc.getElementById('page').innerHTML };
}

function scrollToHash(hash) {
  const el = hash.length > 1 && document.getElementById(decodeURIComponent(hash.slice(1)));
  if (el) el.scrollIntoView(); else window.scrollTo(0, 0);
}

function render(next, route, { push }) {
  if (mounted) mounted.unmount();
  page.innerHTML = next.html;
  document.title = next.title;
  document.body.dataset.tab = next.tab;
  for (const a of document.querySelectorAll('.tab')) a.classList.toggle('on', a.dataset.p === next.tab);
  if (push) history.pushState(null, '', route.path + route.search + route.hash);
  page.classList.remove('enter');
  void page.offsetWidth; // restart the fade
  page.classList.add('enter');
  page.focus({ preventScroll: true });
  scrollToHash(route.hash);
  mountTab(route);
}

function onSamePage(route, { push }) {
  if (push) history.pushState(null, '', route.path + route.search + route.hash);
  scrollToHash(route.hash);
}

const router = createRouter({ origin, fetchPage, render, onSamePage, current: location.href });
// if the page cannot be fetched, a plain navigation still gets there
const go = (href, opts) => router.go(href, opts).catch(() => location.assign(href));

document.addEventListener('click', (e) => {
  if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
  const a = e.target.closest('a[href]');
  if (!a || a.target === '_blank' || a.hasAttribute('download') || !routeOf(a.href, origin)) return;
  e.preventDefault();
  go(a.href);
});
addEventListener('popstate', () => go(location.href, { push: false }));

const first = routeOf(location.href, origin);
if (first) load(first.tab).then(() => mountTab(first));
