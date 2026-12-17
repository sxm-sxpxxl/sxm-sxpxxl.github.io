// Tab routing without a DOM: addresses to tabs, and the "last navigation wins" rule.
// The browser side (fetch, history, focus, scrolling) is wired in app.js.

export const TABS = ['about', 'sxm', 'etudes', 'metta', 'contact'];
export const TAB_PATH = { about: '/about/', sxm: '/', etudes: '/etudes/', metta: '/metta-corpse/', contact: '/contact/' };

// the id a hash names, decoded; null for no id, or for a bad percent sequence (which would throw)
export function safeHash(hash) {
  if (!hash || hash.length < 2) return null;
  try { return decodeURIComponent(hash.slice(1)); } catch { return null; }
}

// null for anything that is not a page of this site (other origins, files, unknown paths)
export function routeOf(href, origin) {
  let url;
  try { url = new URL(href, origin); } catch { return null; }
  if (url.origin !== origin) return null;
  const path = url.pathname.endsWith('/') ? url.pathname : url.pathname + '/';
  const tab = TABS.find((t) => TAB_PATH[t] === path);
  return tab ? { tab, path, search: url.search, hash: url.hash } : null;
}

// a click on the header tab of the tab that is open, with no hash, does nothing at all (not even a refetch: the open
// page may hold what the visitor typed, and its address may have been changed in place)
export function isOpenTabClick(tab, openTab, href, origin) {
  const route = routeOf(href, origin);
  return !!route && route.tab === tab && tab === openTab && !route.hash;
}

// go() resolves true when it rendered the page or handled the address in place, and false when another navigation
// overtook it. `current` is the address the page was loaded with. A change of the hash alone (same tab, path and search)
// never fetches: onSamePage(route, { push }) does the history entry (push: the hash really changed) and the scrolling.
export function createRouter({ origin, fetchPage, render, onSamePage = () => {}, current: start = null }) {
  let pending = null;
  let here = start && routeOf(start, origin);
  return {
    // a page changed its own address with replaceState: the router's current address follows
    sync(href) { const route = routeOf(href, origin); if (route) here = route; },
    async go(href, { push = true } = {}) {
      const route = routeOf(href, origin);
      if (!route) throw new Error(`not a page of this site: ${href}`);
      if (here && route.path === here.path && route.search === here.search) {
        if (pending) pending.abort();
        pending = null;
        const changed = route.hash !== here.hash;
        here = route;
        // a click on the open tab without a hash is silent
        if (!push || route.hash) onSamePage(route, { push: push && changed });
        return true;
      }
      if (pending) pending.abort();
      const mine = (pending = new AbortController());
      let page;
      try {
        page = await fetchPage(route.path + route.search, mine.signal);
      } catch (err) {
        if (mine.signal.aborted) return false;
        throw err;
      }
      if (mine.signal.aborted) return false;
      pending = null;
      here = route;
      render(page, route, { push });
      return true;
    },
  };
}
