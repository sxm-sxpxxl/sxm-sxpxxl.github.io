// A fake document for the boot screen: elements with a classList, the header tabs, the log and the switch.

export const TABS = [['about', 'about'], ['sxm', 'sxm-tools'], ['etudes', 'études'], ['metta', 'metta-corpse'], ['contact', 'contact']]
  .map(([p, name]) => ({ p, name }));
function el(tag = 'div') {
  const classes = new Set();
  const e = {
    tag, children: [], className: '', textContent: '', dataset: {},
    classList: { add: (...c) => c.forEach((x) => classes.add(x)), remove: (...c) => c.forEach((x) => classes.delete(x)), contains: (c) => classes.has(c), toggle: (c, f) => (f ? classes.add(c) : classes.delete(c)) },
    appendChild(c) { e.children.push(c); return c; },
    replaceChildren() { e.children = []; },
    has: (c) => classes.has(c),
  };
  return e;
}
export function fakeDoc({ tab = 'sxm' } = {}) {
  const root = el('html'), typed = el('span'), bootlog = el('div'), snd = el('button');
  root.classList.add('js', 'boot'); typed.textContent = 'sxm-sxpxxl';
  const tabs = TABS.map(({ p, name }) => {
    const t = el('a'); t.dataset.p = p;
    t.textContent = name === 'sxm-tools' ? 'SXM Tools' : name === 'metta-corpse' ? 'Metta Corpse' : name[0].toUpperCase() + name.slice(1);
    return t;
  });
  const L = {};
  const doc = {
    documentElement: root, body: { dataset: { tab } }, L, tabs, typed, bootlog, snd,
    getElementById: (id) => ({ typed, bootlog, snd }[id] || null),
    querySelectorAll: () => tabs,
    createElement: (t) => el(t),
    addEventListener(t, fn) { (L[t] ||= []).push(fn); },
    removeEventListener(t, fn) { L[t] = (L[t] || []).filter((f) => f !== fn); },
    dispatchEvent(ev) { return doc.fire(ev.type, ev); },
    fire(t, e = {}) {
      const ev = { type: t, stopped: false, prevented: false, stopPropagation() { ev.stopped = true; }, preventDefault() { ev.prevented = true; }, ...e };
      (L[t] || []).slice().forEach((fn) => fn(ev));
      return ev;
    },
    lines: () => bootlog.children.map((d) => d.children.map((s) => s.textContent).join(' ')),
  };
  return doc;
}
