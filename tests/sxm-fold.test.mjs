import { test } from 'node:test';
import assert from 'node:assert/strict';
import { foldPlan, createFolder } from '../static/js/sxm/fold.js';

test('foldPlan: the opening body grows 0 -> height, content 0 -> 1, 0.42 s', () => {
  const { open } = foldPlan(300, 500, false);
  assert.equal(open.options.duration, 420);
  assert.deepEqual(open.keyframes[0], { height: '0px', paddingBottom: '0px', opacity: 0 });
  assert.equal(open.keyframes.at(-1).height, '500px');
  assert.equal(open.keyframes.at(-1).opacity, 1);
  assert.ok(open.options.easing.startsWith('cubic-bezier'));
});
test('foldPlan: the folding body fades first, then height and bottom padding go to 0, 0.32 s', () => {
  const { close } = foldPlan(300, 500, false);
  assert.equal(close.options.duration, 320);
  assert.equal(close.keyframes[0].height, '300px');
  const mid = close.keyframes[1];
  assert.equal(mid.opacity, 0); assert.ok(mid.offset > 0 && mid.offset < 1);
  assert.deepEqual(close.keyframes.at(-1), { height: '0px', paddingBottom: '0px', opacity: 0 });
});
test('foldPlan: reduced motion is opacity only, 0.25 s', () => {
  const { open, close } = foldPlan(300, 500, true);
  for (const p of [open, close]) {
    assert.equal(p.options.duration, 250);
    for (const k of p.keyframes) assert.deepEqual(Object.keys(k), ['opacity']);
  }
});

const fakeAnimate = () => {
  const made = [];
  const animate = (el, keyframes, options) => {
    const a = { el, keyframes, options, finished: new Promise(() => {}), done: false, finish() { a.done = true; } };
    made.push(a); return a;
  };
  return { animate, made };
};
test('createFolder: a click during a motion finishes it, then starts the new one', () => {
  const { animate, made } = fakeAnimate();
  const f = createFolder({ animate });
  const log = [];
  const motion = (el) => ({ el, keyframes: [], options: {}, done: () => log.push(el + ' done') });
  const [a] = f.run([motion('a')]);
  assert.equal(a, made[0], 'run returns the animations');
  assert.equal(a.done, false);
  f.run([motion('b'), motion('c')]);
  assert.equal(made[0].done, true);
  assert.deepEqual(log, ['a done']);
  assert.equal(made.filter((m) => !m.done).length, 2, 'both new motions run together');
  f.settle();
  assert.deepEqual(log, ['a done', 'b done', 'c done']);
  f.settle(); // idempotent
  assert.deepEqual(log, ['a done', 'b done', 'c done']);
});

// ---- sxm.js: products fold and give the address ----
const tick = () => new Promise((r) => setImmediate(r));
function el(extra = {}) {
  const L = {}, classes = new Set(), attrs = {};
  return {
    dataset: {}, style: {}, ...extra,
    classList: { add: (c) => classes.add(c), remove: (c) => classes.delete(c), contains: (c) => classes.has(c), toggle(c, f) { (f === undefined ? !classes.has(c) : f) ? classes.add(c) : classes.delete(c); } },
    setAttribute: (k, v) => { attrs[k] = v; }, removeAttribute: (k) => { delete attrs[k]; }, getAttribute: (k) => attrs[k],
    addEventListener: (t, fn) => (L[t] ||= []).push(fn), removeEventListener: (t, fn) => { L[t] = (L[t] || []).filter((f) => f !== fn); },
    fire: (t, e = {}) => (L[t] || []).slice().forEach((fn) => fn({ preventDefault() {}, ...e })),
    listeners: () => Object.values(L).flat().length,
  };
}
function setup({ hash = '', reducedMotion = false } = {}) {
  const anims = [], replaced = [], synced = [];
  const mk = (key, h, open) => {
    const pb = el({ scrollHeight: h, offsetHeight: 0, animate(kf, opts) { const a = { kf, opts, done: false, finish() { a.done = true; }, finished: null };
      a.finished = new Promise((r) => { a.end = r; }); anims.push({ pb, a }); return a; } });
    const ph = el();
    const p = el({ scrollIntoView() {}, querySelector: (q) => (q === '.ph' ? ph : q === '.pb' ? pb : null) });
    p.dataset.key = key; p.ph = ph; p.pb = pb; if (open) p.classList.add('open');
    return p;
  };
  const prods = [mk('one', 300, true), mk('two', 500, false), mk('three', 200, false)];
  const lb = el({ classList: { remove() {} } });
  const win = { history: { state: 's', replaceState: (...a) => replaced.push(a) }, location: { pathname: '/', search: '?x=1' } };
  const doc = { ...el(), defaultView: win, documentElement: el(), getElementById: () => null };
  const root = el({ ownerDocument: doc, closest: () => null,
    querySelector: (q) => (q === '#lb' ? lb : null), querySelectorAll: (q) => (q === '.prod' ? prods : []) });
  return { root, prods, anims, replaced, synced, ctx: { live: null, hash, reducedMotion, sync: (h) => synced.push(h) }, doc };
}
const open = (p) => p.classList.contains('open');

test('sxm: a product hash under the boot screen opens at mount without a scroll; the samepage app.js sends when the boot ends scrolls to it (smooth, or instant when reduced)', async () => {
  const { mount, unmount } = await import('../static/js/pages/sxm.js');
  for (const reducedMotion of [false, true]) {
    const t = setup({ hash: '#two', reducedMotion });
    const calls = [];
    t.prods[1].scrollIntoView = (o) => calls.push(o);
    mount(t.root, { ...t.ctx, boot: true });
    assert.deepEqual(t.prods.map(open), [false, true, false], 'it opens at once');
    assert.equal(calls.length, 0);
    let prevented = false;
    t.root.fire('samepage', { detail: { route: { hash: '#two' } }, preventDefault() { prevented = true; } });
    assert.ok(prevented, 'the module takes the hash');
    assert.deepEqual(calls, [{ behavior: reducedMotion ? 'auto' : 'smooth', block: 'start' }]);
    assert.equal(t.anims.length, 0, 'the product is open already: no fold');
    unmount();
  }
  const u = setup({ hash: '#two' }), calls = [];
  u.prods[1].scrollIntoView = (o) => calls.push(o);
  mount(u.root, u.ctx);
  assert.deepEqual(calls, [{ behavior: 'auto', block: 'start' }], 'without a boot it scrolls at once, as before');
  unmount();
});

test('sxm: a click opens exactly one product, measures at click time and animates both bodies', async () => {
  const { mount, unmount } = await import('../static/js/pages/sxm.js');
  const s = setup();
  mount(s.root, s.ctx);
  s.prods[1].ph.fire('click');
  assert.deepEqual(s.prods.map(open), [false, true, false]);
  assert.equal(s.anims.length, 2);
  const grow = s.anims.find((x) => x.pb === s.prods[1].pb).a, fold = s.anims.find((x) => x.pb === s.prods[0].pb).a;
  assert.equal(grow.opts.duration, 420); assert.equal(fold.opts.duration, 320);
  assert.equal(fold.kf[0].height, '300px'); assert.equal(grow.kf.at(-1).height, '500px');
  assert.ok(s.prods[0].classList.contains('folding'));
  // a quicker click settles the running folds and starts the next
  s.prods[2].ph.fire('click');
  assert.ok(s.anims.slice(0, 2).every((x) => x.a.done));
  assert.deepEqual(s.prods.map(open), [false, false, true]);
  assert.equal(s.prods.filter(open).length, 1);
  assert.equal(s.anims.length, 4);
  unmount();
  assert.equal(s.prods[0].classList.contains('folding'), false);
  s.prods[1].ph.fire('click'); // listeners are gone: no throw, nothing changes
  assert.deepEqual(s.prods.map(open), [false, false, true]);
});
test('sxm: reduced motion uses the opacity-only plan', async () => {
  const { mount, unmount } = await import('../static/js/pages/sxm.js');
  const s = setup({ reducedMotion: true });
  mount(s.root, s.ctx);
  s.prods[1].ph.fire('click');
  assert.ok(s.anims.every((x) => x.a.opts.duration === 250));
  unmount();
});
test('sxm: the click puts /#key into the address with replaceState; opening by hash does not animate or rewrite', async () => {
  const { mount, unmount } = await import('../static/js/pages/sxm.js');
  const s = setup();
  mount(s.root, s.ctx);
  s.prods[2].ph.fire('click');
  assert.equal(s.replaced.length, 1);
  assert.deepEqual(s.replaced[0], ['s', '', '/?x=1#three']);
  assert.deepEqual(s.synced, ['/?x=1#three']);
  unmount();
  const t = setup({ hash: '#two' });
  mount(t.root, t.ctx);
  assert.deepEqual(t.prods.map(open), [false, true, false]);
  assert.equal(t.anims.length, 0); assert.equal(t.replaced.length, 0);
  unmount();
});

test('sxm: both motions of one click run together; only the next click finishes them', async () => {
  const { mount, unmount } = await import('../static/js/pages/sxm.js');
  const s = setup();
  mount(s.root, s.ctx);
  s.prods[1].ph.fire('click');
  assert.equal(s.anims.length, 2);
  assert.ok(s.anims.every((x) => !x.a.done), 'neither motion is finished by the click that started them');
  s.prods[2].ph.fire('click');
  assert.ok(s.anims.slice(0, 2).every((x) => x.a.done));
  assert.ok(s.anims.slice(2).every((x) => !x.a.done));
  unmount();
});
test('sxm: the natural end of the motions clears folding, overflow and box-sizing', async () => {
  const { mount, unmount } = await import('../static/js/pages/sxm.js');
  const s = setup();
  mount(s.root, s.ctx);
  s.prods[1].ph.fire('click');
  assert.equal(s.prods[0].pb.style.overflow, 'hidden');
  s.anims.forEach((x) => x.a.end());
  await tick();
  assert.equal(s.prods[0].classList.contains('folding'), false);
  for (const p of s.prods.slice(0, 2)) { assert.equal(p.pb.style.overflow, ''); assert.equal(p.pb.style.boxSizing, ''); }
  unmount();
});
