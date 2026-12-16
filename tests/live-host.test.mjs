import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createLiveHost } from '../static/js/live/host.js';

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
  const host = createLiveHost({
    canvas, dpr: 1, now: () => clock, size: () => ({ ...box }),
    raf: (fn) => { rafCalls++; queue.push(fn); return queue.length; },
    ...opts,
  });
  const frame = (ms) => { clock = ms; const q = queue.splice(0); q.forEach((fn) => fn(ms)); };
  return { host, scene, log, frame, box, canvas, g, rafCount: () => rafCalls, setClock: (v) => { clock = v; } };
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
  assert.equal(s.log.init.length, 2);
  assert.equal(s.canvas.height, 900);
});

test('reduced motion: one draw after init and one after each resize, no frames', () => {
  const s = setup({ reduced: true });
  s.host.use(s.scene);
  assert.equal(s.log.draw.length, 1);
  assert.equal(s.rafCount(), 0);
  s.box.height = 500;
  s.host.resize();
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
