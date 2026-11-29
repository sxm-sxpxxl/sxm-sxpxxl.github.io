// Tab routing without a DOM: addresses to tabs, and the "last navigation wins" rule.
// The browser side (fetch, history, focus, scrolling) is wired in app.js.

export const TABS = ['about', 'sxm', 'etudes', 'metta', 'contact'];
export const TAB_PATH = { about: '/about/', sxm: '/', etudes: '/etudes/', metta: '/metta-corpse/', contact: '/contact/' };

// null for anything that is not a page of this site (other origins, files, unknown paths)
export function routeOf(href, origin) {
  let url;
  try { url = new URL(href, origin); } catch { return null; }
  if (url.origin !== origin) return null;
  const path = url.pathname.endsWith('/') ? url.pathname : url.pathname + '/';
  const tab = TABS.find((t) => TAB_PATH[t] === path);
  return tab ? { tab, path, search: url.search, hash: url.hash } : null;
}

// go() resolves true when it rendered the page and false when another navigation overtook it
export function createRouter({ origin, fetchPage, render }) {
  let current = null;
  return {
    async go(href, { push = true } = {}) {
      const route = routeOf(href, origin);
      if (!route) throw new Error(`not a page of this site: ${href}`);
      if (current) current.abort();
      const mine = (current = new AbortController());
      let page;
      try {
        page = await fetchPage(route.path + route.search, mine.signal);
      } catch (err) {
        if (mine.signal.aborted) return false;
        throw err;
      }
      if (mine.signal.aborted) return false;
      current = null;
      render(page, route, { push });
      return true;
    },
  };
}
