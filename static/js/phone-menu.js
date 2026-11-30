// The three-tab circle menu of phones and narrow screens (up to 880 px): the previous tab pinned to the left edge, the
// next one to the right edge, the current one midway between them, the rest waiting beyond the edges. A change of tab
// "scrolls" the strip (a transform, 0.4 s in the stylesheet); under reduced motion it switches at once.
// Above 880 px nothing here acts: the five-tab header stays as the stylesheet draws it.
import { TABS } from './router.js';

// the circle closes: about's previous tab is contact
export function neighbours(order, cur) {
  const i = order.indexOf(cur), n = order.length;
  return { prev: order[(i - 1 + n) % n], cur, next: order[(i + 1) % n] };
}

// x of the three visible tabs in a strip of the given width; the gaps on both sides of the current tab are equal,
// so the metro links in them are of one length
export function stripLayout(w, strip) {
  return { prevX: 0, curX: w.prev + (strip - w.prev - w.next - w.cur) / 2, nextX: strip - w.next };
}

const FAR_GAP = 24;
const QUERY = '(max-width: 880px)';

export function installPhoneMenu(nav, { tab, reducedMotion }) {
  const win = nav.ownerDocument.defaultView;
  const tabs = [...nav.querySelectorAll('a.tab')];
  const media = win.matchMedia(QUERY);
  const side = new Map(); // tab -> side it waited on last time, to jump instead of flying across the strip
  let current = tab, dead = false;

  function clear() {
    for (const t of tabs) {
      t.style.transform = t.style.transition = '';
      t.style.removeProperty('--link');
      t.classList.remove('far');
      t.removeAttribute('inert');
    }
    side.clear();
  }

  function place(instant) {
    if (!media.matches) { clear(); return; }
    const W = nav.clientWidth, n = tabs.length, half = Math.floor(n / 2);
    const names = tabs.map((t) => t.dataset.p);
    const { prev, next } = neighbours(names, current);
    const cur = names.indexOf(current);
    const slot = tabs.map((t, i) => {
      const d = (((i - cur) % n) + n + half) % n - half;
      return { d, w: t.offsetWidth };
    });
    const w = { prev: slot[names.indexOf(prev)].w, cur: slot[cur].w, next: slot[names.indexOf(next)].w };
    const x = stripLayout(w, W);
    tabs.forEach((t, i) => {
      const { d, w: tw } = slot[i];
      slot[i].x = d === 0 ? x.curX : d === -1 ? x.prevX : d === 1 ? x.nextX : d < 0 ? -tw - FAR_GAP : W + FAR_GAP;
      const was = side.get(t);
      const jump = instant || reducedMotion || (was !== undefined && Math.abs(was) > 1 && Math.abs(d) > 1 && (was < 0) !== (d < 0));
      t.style.transition = jump ? 'none' : '';
      // offsetLeft ignores transforms and is measured from the header, hence the strip's own offset
      t.style.transform = `translateX(${slot[i].x - (t.offsetLeft - nav.offsetLeft)}px)`;
      t.classList.toggle('far', Math.abs(d) > 1);
      if (Math.abs(d) > 1) t.setAttribute('inert', ''); else t.removeAttribute('inert');
      side.set(t, d);
    });
    // the metro link of a project reaches the next project tab while both are in view, and shrinks to nothing otherwise
    tabs.forEach((t, i) => {
      const a = slot[i], b = slot[i + 1];
      const joined = b && t.parentElement.classList.contains('tproj') && tabs[i + 1].parentElement === t.parentElement
        && Math.abs(a.d) <= 1 && Math.abs(b.d) <= 1 && b.d === a.d + 1;
      t.style.setProperty('--link', `${joined ? Math.max(0, b.x - (a.x + a.w) - 14) : 0}px`);
    });
  }

  const instant = () => { if (!dead) place(true); };
  media.addEventListener('change', instant);
  const observer = typeof win.ResizeObserver === 'function' ? new win.ResizeObserver(instant) : null;
  observer?.observe(nav);
  win.document.fonts?.ready.then(instant);
  place(true);

  return {
    update(next) {
      if (!TABS.includes(next) || next === current) return;
      current = next;
      place(false);
    },
    destroy() {
      dead = true;
      media.removeEventListener('change', instant);
      observer?.disconnect();
      clear();
    },
  };
}
