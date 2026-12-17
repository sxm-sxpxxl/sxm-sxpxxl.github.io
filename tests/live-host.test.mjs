import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createLiveHost, SETTLE_MS } from '../static/js/live/host.js';

const fakeCtx = () => {
  const calls = [];
  return { calls, setTransform: (...a) => calls.push(['setTransform', ...a]), clearRect: (...a) => calls.push(['clearRect', ...a]) };
};
const setup = (opts = {}) => {
  const g = fakeCtx();
  const canvas = { width: 0, height: 0, getContext: () => g };
  const box = { width: 400, height: 300 };
  const queue = [];
  let clock = 0, rafCalls = 0;
  const log = { init: [], step: [], draw: [] };
  const scene = {
    init: (W, H, rnd) => log.init.push([W, H, typeof rnd]),
    step: (dt, t) => log.step.push([dt, t]),
    draw: (ctx, W, H) => log.draw.push([W, H]),
  };
  const timers = []; let tclock = 0, tid = 0;
  const host = createLiveHost({
    canvas, dpr: 1, now: () => clock, size: () => ({ ...box }),
    raf: (fn) => { rafCalls++; queue.push(fn); return queue.length; },
    setTimeout: (fn, ms) => { timers.push({ id: ++tid, at: tclock + ms, fn }); return tid; },
    clearTimeout: (id) => { const i = timers.findIndex((x) => x.id === id); if (i >= 0) timers.splice(i, 1); },
    ...opts,
  });
  const wait = (ms) => {
    const end = tclock + ms;
    for (;;) {
      const next = timers.filter((x) => x.at <= end).sort((a, b) => a.at - b.at)[0];
      if (!next) break;
      timers.splice(timers.indexOf(next), 1); tclock = next.at; next.fn();
    }
    tclock = end;
  };
  const frame = (ms) => { clock = ms; const q = queue.splice(0); q.forEach((fn) => fn(ms)); };
  return { host, scene, log, frame, wait, box, canvas, g, rafCount: () => rafCalls, setClock: (v) => { clock = v; } };
};

test('frames come no more often than every 1/30 s', () => {
  const s = setup();
  s.host.use(s.scene);
  s.frame(0); s.frame(10); s.frame(40);
  assert.equal(s.log.draw.length, 2);
  assert.equal(s.log.init.length, 1);
  assert.deepEqual(s.log.init[0], [400, 300, 'function']);
});

test('the step is capped at 0.1 s after a long hidden spell, and a hidden page draws nothing', () => {
  let hide = false;
  const s = setup({ hidden: () => hide });
  s.host.use(s.scene);
  s.frame(0);
  hide = true;
  s.frame(1000); s.frame(3000);
  assert.equal(s.log.draw.length, 1);
  hide = false;
  s.frame(5000);
  assert.equal(s.log.draw.length, 2);
  assert.equal(s.log.step.at(-1)[0], 0.1);
});

test('a new height redraws in the same call; the same size does nothing', () => {
  const s = setup();
  s.host.use(s.scene);
  s.frame(0);
  const n = s.log.draw.length;
  assert.equal(s.host.resize(), false);
  assert.equal(s.log.draw.length, n);
  s.box.height = 900;
  assert.equal(s.host.resize(), true);
  assert.equal(s.log.draw.length, n + 1);
  assert.deepEqual(s.log.draw.at(-1), [400, 900]);
  assert.equal(s.log.init.length, 1, 'the data stays');
  assert.equal(s.canvas.height, 1024, 'the store is a bucket tall');
});

test('reduced motion: one draw after init and one after each resize, no frames', () => {
  const s = setup({ reduced: true });
  s.host.use(s.scene);
  assert.equal(s.log.draw.length, 1);
  assert.equal(s.rafCount(), 0);
  s.box.height = 500;
  s.host.resize();
  assert.equal(s.log.draw.length, 1, 'inside the bucket the repaint waits for the page to settle');
  s.wait(SETTLE_MS);
  assert.equal(s.log.draw.length, 2);
  assert.equal(s.log.step.length, 0);
  assert.equal(s.rafCount(), 0);
});

test('use(null) and stop() end the loop', () => {
  const s = setup();
  s.host.use(s.scene);
  s.frame(0);
  s.host.use(null);
  const n = s.rafCount(), d = s.log.draw.length;
  s.frame(100); s.frame(200);
  assert.equal(s.rafCount(), n);
  assert.equal(s.log.draw.length, d);
  s.host.use(s.scene);
  s.frame(300);
  s.host.stop();
  const n2 = s.rafCount();
  s.frame(400); s.frame(500);
  assert.equal(s.rafCount(), n2);
});

test('switching scenes drops the old one', () => {
  const s = setup();
  const other = { init() {}, step() { other.n = (other.n || 0) + 1; }, draw() {} };
  s.host.use(s.scene);
  s.frame(0);
  s.host.use(other);
  s.frame(100);
  assert.equal(other.n, 1);
  assert.equal(s.log.step.length, 1);
});

test('no canvas or no 2d context: an inert host that never throws', () => {
  for (const canvas of [null, { getContext: () => null }]) {
    const h = createLiveHost({ canvas, raf: () => { throw new Error('raf'); }, now: () => 0 });
    h.use({ init() {}, step() {}, draw() {} });
    h.resize(); h.use(null); h.stop();
  }
});

test('the canvas pixel size is the CSS width and the height bucket times dpr, drawn onto the CSS size exactly', () => {
  const s = setup({ dpr: 2 });
  s.host.use(s.scene);
  s.frame(0);
  assert.equal(s.canvas.width, 800);
  assert.equal(s.canvas.height, 1024, '300 px is in the first 512 px bucket');
  assert.deepEqual(s.g.calls.filter((c) => c[0] === 'setTransform').at(-1), ['setTransform', 2, 0, 0, 1024 / 300, 0, 0]);
  s.box.width = 401.2; s.box.height = 1699;
  s.host.resize();
  assert.equal(s.canvas.width, Math.round(401.2 * 2));
  assert.equal(s.canvas.height, 4096);
  assert.deepEqual(s.g.calls.filter((c) => c[0] === 'setTransform').at(-1), ['setTransform', s.canvas.width / 401.2, 0, 0, 4096 / 1699, 0, 0]);
});

// a canvas that counts the assignments to its size: each one clears and reallocates the store
const countingCanvas = (g) => {
  const c = { sets: 0, w: 0, h: 0, getContext: () => g };
  Object.defineProperty(c, 'width', { get: () => c.w, set: (v) => { c.sets++; c.w = v; } });
  Object.defineProperty(c, 'height', { get: () => c.h, set: (v) => { c.sets++; c.h = v; } });
  return c;
};

test('a fold changes the page height on every tick: the store is reallocated only when it crosses a 512 px bucket', () => {
  const g = fakeCtx(), canvas = countingCanvas(g), box = { width: 1920, height: 3000 }, draws = [];
  const host = createLiveHost({ canvas, dpr: 2, now: () => 0, raf: () => 0, size: () => ({ ...box }) });
  host.use({ init() {}, step() {}, draw: (ctx, W, H) => draws.push(H) });
  draws.length = 0;
  const w0 = canvas.width, sets0 = canvas.sets;
  for (let h = 3001; h <= 3060; h++) { box.height = h; host.resize(); }
  assert.equal(canvas.sets, sets0, 'no reallocation inside the bucket (3072), with the area cap at work');
  assert.equal(canvas.width, w0);
  assert.equal(draws.length, 0, 'an animated scene is drawn by the loop, not by the resize');
  box.height = 3100; host.resize();
  assert.ok(canvas.sets > sets0, 'the next bucket reallocates');
  assert.equal(draws.length, 1, 'and is drawn in that same call');
  assert.equal(draws.at(-1), 3100);
});

test('the store is capped at 8e6 pixels (and 8192 px a side) on a big page', () => {
  const s = setup({ dpr: 2 });
  s.box.width = 2560; s.box.height = 6000;
  s.host.use(s.scene);
  assert.ok(s.canvas.width * s.canvas.height <= 8e6 * 1.001, `${s.canvas.width} x ${s.canvas.height}`);
  assert.ok(s.canvas.width < 2560 * 2, 'the pixel ratio went down');
  s.box.width = 400; s.box.height = 40000;
  s.host.resize();
  assert.ok(s.canvas.height <= 8192);
});

test('with no scene the canvas has no pixels at all, whatever the page does; a scene fits it again', () => {
  const s = setup();
  s.host.use(s.scene);
  assert.ok(s.canvas.width > 0);
  s.host.use(null);
  assert.equal(s.canvas.width, 0); assert.equal(s.canvas.height, 0);
  s.box.height = 1699;
  assert.equal(s.host.resize(), false);
  assert.equal(s.canvas.width, 0); assert.equal(s.canvas.height, 0);
  s.host.use(s.scene);
  assert.equal(s.canvas.width, 400); assert.equal(s.canvas.height, 2048);
});

test('a height-only change keeps the scene data (no init); a width change starts it over', () => {
  const s = setup();
  s.host.use(s.scene);
  s.frame(0);
  s.box.height = 900;
  s.host.resize();
  assert.equal(s.log.init.length, 1);
  assert.deepEqual(s.log.draw.at(-1), [400, 900]);
  s.box.width = 500;
  s.host.resize();
  assert.equal(s.log.init.length, 2);
});


test('a scene that throws is dropped with one warning and the loop stops', () => {
  const warns = [];
  const orig = console.warn;
  console.warn = (...a) => warns.push(a);
  try {
    for (const where of ['init', 'step', 'draw']) {
      warns.length = 0;
      const s = setup();
      let at = -1, store = null;   // the number of context calls and the store's size when the scene threw
      const bad = { init() {}, step() {}, draw() {}, [where]() { at = s.g.calls.length; store = [s.canvas.width, s.canvas.height]; throw new Error('boom'); } };
      assert.doesNotThrow(() => { s.host.use(bad); s.frame(0); s.frame(100); s.host.resize(); });
      const n = s.rafCount();
      s.frame(200); s.frame(300);
      assert.equal(s.rafCount(), n, where);
      assert.ok(at >= 0, where + ': it threw');
      const full = s.g.calls.slice(at).filter((c) => c[0] === 'clearRect' && c[3] === store[0] && c[4] === store[1]);
      assert.equal(full.length, 1, where + ': after the throw the whole store is cleared, once');
      assert.equal(warns.length, 1, where);
    }
  } finally { console.warn = orig; }
});

test('watchSize refits and redraws the scene through the observer, window events and fonts', async () => {
  const { watchSize } = await import('../static/js/live/host.js');
  const s = setup();
  s.host.use(s.scene);
  let cb = null, disconnected = false;
  class FakeRO { constructor(fn) { cb = fn; } observe() {} disconnect() { disconnected = true; } }
  const ev = {};
  const win = { addEventListener: (t, f) => { ev[t] = f; }, removeEventListener: (t) => { delete ev[t]; } };
  let fontsDone; const fonts = { ready: new Promise((r) => { fontsDone = r; }) };
  const stop = watchSize(s.host, { container: {}, ResizeObserver: FakeRO, win, fonts });
  const drawn = () => s.log.draw.at(-1)[1];
  s.box.height = 1699.39; cb();
  assert.equal(drawn(), 1699.39); assert.equal(s.canvas.height, 2048);
  const n = s.log.draw.length;
  s.box.height = 1631; cb();
  s.box.height = 1700; ev.load();
  s.box.height = 1650; ev.resize();
  assert.equal(s.log.draw.length, n, 'inside the bucket the loop draws, not the resize');
  s.frame(0);
  assert.equal(drawn(), 1650, 'the loop draws the latest size');
  s.box.height = 2600; fontsDone(); await fonts.ready;
  assert.equal(drawn(), 2600); assert.equal(s.canvas.height, 3072);
  stop();
  assert.ok(disconnected && !ev.load && !ev.resize);
  const bare = watchSize(s.host, { container: null, ResizeObserver: undefined, win: null, fonts: null });
  bare();
});

test('a still scene: one draw after use and one after each resize, no frames, no step', () => {
  const s = setup();
  const still = { ...s.scene, still: true };
  s.host.use(still);
  assert.equal(s.log.draw.length, 1);
  assert.equal(s.rafCount(), 0);
  s.frame(100); s.frame(200);
  assert.equal(s.log.step.length, 0);
  s.box.height = 900;
  s.host.resize();
  assert.equal(s.log.draw.length, 2);
  assert.deepEqual(s.log.draw.at(-1), [400, 900]);
  assert.equal(s.log.init.length, 1);
  s.box.width = 500;
  s.host.resize();
  assert.equal(s.log.init.length, 2, 'a new width starts it over');
  assert.equal(s.log.draw.length, 3);
  assert.equal(s.rafCount(), 0);
  assert.equal(s.log.step.length, 0);
});

// --- the visible band and the scene's height (plan 8, task 4) ---
const fakeWin = () => {
  const on = {};
  return {
    on,
    addEventListener: (type, fn) => { (on[type] ||= []).push(fn); },
    removeEventListener: (type, fn) => { on[type] = (on[type] || []).filter((f) => f !== fn); },
    fire: (type) => (on[type] || []).slice().forEach((fn) => fn()),
  };
};

test('draw gets the view: the window plus 200 px each side, cut to the page', () => {
  const views = [];
  const scene = { init() {}, step() {}, draw: (g, W, H, view) => views.push(view) };
  const box = { width: 400, height: 3000, top: 0 };
  const s = setup({ size: () => ({ ...box }), view: undefined });
  const saved = globalThis.innerHeight;
  globalThis.innerHeight = 800;
  try {
    s.host.use(scene);
    s.frame(0);
    assert.deepEqual(views.at(-1), { top: 0, bottom: 1000 }, 'at the top the band is cut at 0');
    box.top = -1000;   // scrolled 1000 px down
    s.host.resize(); box.width = 401; s.host.resize();   // any repaint
    assert.deepEqual(views.at(-1), { top: 800, bottom: 2000 });
    box.top = -2900; box.height = 3000;
    box.width = 400; s.host.resize();
    assert.deepEqual(views.at(-1), { top: 2700, bottom: 3000 }, 'cut at the page bottom');
  } finally { globalThis.innerHeight = saved; }
});

test('the view option replaces the default measure, and is padded and cut the same way', () => {
  const views = [];
  const scene = { init() {}, step() {}, draw: (g, W, H, view) => views.push(view) };
  const s = setup({ view: () => ({ top: 100, bottom: 250 }) });   // the page is 300 tall
  s.host.use(scene);
  s.frame(0);
  assert.deepEqual(views.at(-1), { top: 0, bottom: 300 });
});

test('reduced motion: scrolling repaints once per frame, with no step', () => {
  const win = fakeWin();
  const views = [];
  let top = 0;
  const s = setup({ reduced: true, win, view: () => ({ top, bottom: top + 500 }) });
  s.scene.draw = (g, W, H, view) => { s.log.draw.push([W, H]); views.push(view); };
  s.host.use(s.scene);
  assert.equal(s.log.draw.length, 1);
  top = 1000;
  win.fire('scroll'); win.fire('scroll'); win.fire('scroll');
  assert.equal(s.log.draw.length, 1, 'nothing at once: the repaint waits for the frame');
  assert.equal(s.rafCount(), 1, 'one frame asked for, however many scrolls');
  s.frame(50);
  assert.equal(s.log.draw.length, 2);
  assert.equal(views.at(-1).top, 800);
  assert.equal(s.log.step.length, 0);
  assert.equal(s.rafCount(), 1, 'no loop goes on');
  win.fire('scroll');
  s.frame(100);
  assert.equal(s.log.draw.length, 3);
});

test('without reduced motion a scroll adds nothing to the loop', () => {
  const win = fakeWin();
  const s = setup({ win });
  s.host.use(s.scene);
  s.frame(0);
  const n = s.rafCount();
  win.fire('scroll');
  assert.equal(s.rafCount(), n);
  assert.equal(s.log.draw.length, 1);
});

test('a scroll after stop() or use(null) paints nothing', () => {
  const win = fakeWin();
  const s = setup({ reduced: true, win });
  s.host.use(s.scene);
  win.fire('scroll');
  s.host.stop();
  s.frame(50);
  assert.equal(s.log.draw.length, 1);
});

test('a taller page reaches the scene as resize(W, H); a new width starts it over instead', () => {
  const calls = [];
  const scene = { init: (W, H) => calls.push(['init', W, H]), resize: (W, H) => calls.push(['resize', W, H]), step() {}, draw() {} };
  const s = setup();
  s.host.use(scene);
  s.frame(0);
  s.box.height = 900;
  s.host.resize();
  assert.deepEqual(calls, [['init', 400, 300], ['resize', 400, 900]]);
  s.box.width = 500;
  s.host.resize();
  assert.deepEqual(calls.at(-1), ['init', 500, 900]);
  assert.equal(calls.length, 3);
});

// --- a growing page repaints its background once it settles (plan 8, task 9) ---
test('an animated scene: a height-only resize paints nothing until the next frame', () => {
  const s = setup();
  s.host.use(s.scene);
  s.frame(0);
  const n = s.log.draw.length;
  s.box.height = 350; assert.equal(s.host.resize(), true);
  s.box.height = 400; s.host.resize();
  assert.equal(s.log.draw.length, n, 'no paint from the resize');
  s.frame(100);
  assert.equal(s.log.draw.length, n + 1);
  assert.deepEqual(s.log.draw.at(-1), [400, 400]);
});

test('a still scene: five height changes 20 ms apart paint nothing, then once 150 ms after the last', () => {
  const s = setup();
  s.host.use({ ...s.scene, still: true });
  const n = s.log.draw.length;
  for (let i = 1; i <= 5; i++) { s.box.height = 300 + i * 20; s.host.resize(); s.wait(20); }
  assert.equal(s.log.draw.length, n);
  s.wait(SETTLE_MS - 20 - 1);
  assert.equal(s.log.draw.length, n, 'not yet');
  s.wait(1);
  assert.equal(s.log.draw.length, n + 1);
  assert.deepEqual(s.log.draw.at(-1), [400, 400]);
  s.wait(1000);
  assert.equal(s.log.draw.length, n + 1, 'only once');
});

test('a width change paints at once, even on a still scene', () => {
  const s = setup();
  s.host.use({ ...s.scene, still: true });
  const n = s.log.draw.length;
  s.box.width = 500; s.host.resize();
  assert.equal(s.log.draw.length, n + 1);
  assert.equal(s.log.init.length, 2);
});

test('a height change that crosses a bucket paints at once, so a cleared canvas never shows', () => {
  const s = setup();
  s.host.use({ ...s.scene, still: true });
  const n = s.log.draw.length;
  s.box.height = 600; s.host.resize();   // 300 is in the 512 bucket, 600 in the 1024 one
  assert.equal(s.log.draw.length, n + 1);
  assert.equal(s.canvas.height, 1024);
  s.wait(1000);
  assert.equal(s.log.draw.length, n + 1, 'no second paint is left pending');
});

test('stop() or use() before the settle means no paint', () => {
  for (const end of [(h) => h.stop(), (h) => h.use(null)]) {
    const s = setup();
    s.host.use({ ...s.scene, still: true });
    const n = s.log.draw.length;
    s.box.height = 400; s.host.resize();
    end(s.host);
    s.wait(1000);
    assert.equal(s.log.draw.length, n);
  }
});

test('backgroundDpr: a touch screen draws the soft backgrounds at 1x, a desktop at up to 2x', async () => {
  const { backgroundDpr } = await import('../static/js/live/host.js');
  assert.equal(backgroundDpr(3, true), 1);
  assert.equal(backgroundDpr(2.625, true), 1);
  assert.equal(backgroundDpr(0.75, true), 0.75);
  assert.equal(backgroundDpr(3, false), 2);
  assert.equal(backgroundDpr(1.25, false), 1.25);
  assert.equal(backgroundDpr(undefined, false), 1);
});
