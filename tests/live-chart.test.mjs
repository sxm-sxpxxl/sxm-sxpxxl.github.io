import { test } from 'node:test';
import assert from 'node:assert/strict';
import { runSpeed, TRIP, RUN, chartModel, advance, snap, crossLabel, autoTarget, isAuto, ptX, sy, chartScene, trackPointer, FLY, PALETTE, TOP_FADE, layout } from '../static/js/live/chart.js';

const mid = (a, b) => (a + b) / 2;
const W = 1000, LIM = 600;
const fakeCtx = () => {
  const calls = [];
  const g = new Proxy({ calls }, {
    get(t, k) {
      if (k in t) return t[k];
      if (k === 'measureText') return (s) => ({ width: String(s).length * 7 });
      if (k === 'createLinearGradient') return () => ({ addColorStop() {} });
      return (...a) => { calls.push([k, ...a]); };
    },
    set(t, k, v) { t[k] = v; return true; },
  });
  return g;
};

test('the points sit on a 30 px grid and scroll 15 px/s', () => {
  const m = chartModel(W, LIM, mid);
  assert.equal(m.step, 30);
  assert.equal(m.series.length, 4);
  assert.deepEqual(m.series.map((s) => s.c), ['or', 'cy', 'pu', 'pk']);
  const x = (i) => ptX(m, m.series[0], i);
  assert.equal(x(1) - x(0), 30);
  const x0 = x(3);
  advance(m, 1, mid);
  assert.equal(x0 - x(3), 15);
});

test('a point that left on the left becomes a runner on a grid row below the chart', () => {
  const m = chartModel(W, LIM, mid, 1500);
  const n = m.series[0].ys.length;
  advance(m, 0.1, mid);
  assert.equal(m.runners.length, 0);
  m.off = 29;
  advance(m, 0.1, mid);
  assert.equal(m.runners.length, 4);
  assert.equal(m.series[0].ys.length, n - 1);
  assert.ok(m.series.every((s) => s.dep));
  assert.ok(m.runners.every((r) => r.x < 400 && !r.done && r.y % 80 === 0 && r.y >= LIM + 120));
});

test('the runner arrives from the right and joins the line only after it has landed', () => {
  const m = chartModel(200, LIM, mid, 1500);
  m.off = 29;
  advance(m, 0.1, mid);
  const s = m.series[0];
  const r = m.runners.find((q) => q.s === s);
  assert.ok(r && !r.done && !s.arr);
  let t = 0;
  while (!r.done && t < 5) { advance(m, 0.05, mid); t += 0.05; }
  assert.ok(r.done, 'the runner reached the right edge');
  assert.equal(s.ys.at(-1), r.val, 'the runner carries the value that rejoins');
  assert.ok(s.arr, 'the landing flight starts');
  const last = s.ys.length - 1;
  assert.ok(ptX(m, s, last) > last * 30 - m.off + m.m, 'still flying in');
  for (let a = 0; a < 20 && s.arr; a++) advance(m, 0.05, mid);
  assert.equal(s.arr, null);
  assert.ok(Math.abs(ptX(m, s, last) - (last * 30 - m.off + m.m)) < 1e-9);
  assert.equal(FLY, 0.38);
});

test('snap takes the nearest point of any line; with no mouse, of the first one', () => {
  const m = chartModel(W, LIM, mid);
  m.series.forEach((s) => s.ys.fill(0));
  const x = ptX(m, m.series[0], 10);
  const y2 = sy(m.series[2], 0);
  const hit = snap(m, x + 2, y2 + 3, false);
  assert.equal(hit.s, m.series[2]);
  assert.equal(hit.x, x);
  assert.equal(hit.y, y2);
  const auto = snap(m, x + 2, y2, true);
  assert.equal(auto.s, m.series[0]);
});

test('autoTarget follows the slow drift', () => {
  for (const t of [0, 10, 33.3]) assert.equal(autoTarget(t, 800).x, 800 * (0.55 + 0.3 * Math.sin(0.12 * t)));
});

test('no mouse for 3 s, no mouse at all, or a mouse below the chart: auto', () => {
  assert.equal(isAuto({ x: 1, y: 1, idle: 2.9 }, 500), false);
  assert.equal(isAuto({ x: 1, y: 1, idle: 3.1 }, 500), true);
  assert.equal(isAuto(null, 500), true);
  assert.equal(isAuto({ x: 1, y: 600, idle: 0 }, 500), true);
});

test('crossLabel: x/W*24 and (1-y/lim)*30, never negative, two decimals', () => {
  assert.deepEqual(crossLabel(500, 150, 1000, 600), { vx: '12.00', vy: '22.50' });
  assert.deepEqual(crossLabel(-20, 900, 1000, 600), { vx: '0.00', vy: '0.00' });
  assert.deepEqual(crossLabel(100, 0, 1000, 0), { vx: '2.40', vy: '30.00' });
});

test('trackPointer: mouse only, idle time and container-relative coordinates', () => {
  const handlers = {};
  const target = { addEventListener: (t, f) => { handlers[t] = f; }, removeEventListener: (t) => { delete handlers[t]; } };
  let clock = 0;
  const tr = trackPointer(target, () => clock, () => ({ left: 10, top: 20 }));
  assert.equal(tr.pointer(), null);
  handlers.pointermove({ pointerType: 'touch', clientX: 50, clientY: 60 });
  assert.equal(tr.pointer(), null);
  clock = 1000;
  handlers.pointermove({ pointerType: 'mouse', clientX: 50, clientY: 60 });
  clock = 3500;
  assert.deepEqual(tr.pointer(), { x: 40, y: 40, idle: 2.5 });
  tr.stop();
  assert.equal(handlers.pointermove, undefined);
});

test('the scene draws without a step and tolerates a missing limit', () => {
  const g = fakeCtx();
  const scene = chartScene({ limit: () => 500, pointer: () => null, palette: PALETTE.dark });
  scene.init(W, 900, mid);
  scene.draw(g, W, 900);
  assert.ok(g.calls.some((c) => c[0] === 'fillText'));
  const s2 = chartScene({ limit: () => null, pointer: () => null });
  s2.init(W, 900, mid);
  s2.step(0.05, 0.05);
  s2.draw(g, W, 900);
});

test('the scene fades the lines at the limit and draws the grid over the whole page', () => {
  const g = fakeCtx();
  const scene = chartScene({ limit: () => 500, pointer: () => null });
  scene.init(W, 900, mid);
  scene.step(0.033, 0.033);
  scene.draw(g, W, 900);
  const names = g.calls.map((c) => c[0]);
  assert.ok(names.indexOf('clip') < names.indexOf('fillRect'));
  const moves = g.calls.filter((c) => c[0] === 'lineTo' && c[1] === 80.5 && c[2] === 900);
  assert.equal(moves.length, 1);
});

test('a runner trip takes the same time at every width, and at 1100 px the speed is the old one', () => {
  assert.equal(runSpeed(1100), RUN);
  assert.equal(TRIP, 3.5);
  for (const w of [375, 1100, 2000]) {
    const m = chartModel(w, 300, mid, 900);
    m.off = 29;
    advance(m, 0.1, mid);
    const r = m.runners[0], s = r.s;
    let t = 0.1;   // the first step already moved it
    while (!r.done && t < 10) { advance(m, 0.01, mid); t += 0.01; }
    assert.ok(Math.abs(t - TRIP) < 0.05, w + ': ' + t);
    assert.ok(Math.abs(runSpeed(w) * TRIP - (w + 20)) < 1e-9);
  }
});

test('runners in flight per series stay within the same bound at every width', () => {
  for (const w of [375, 1100, 2000]) {
    const m = chartModel(w, 300, mid, 900);
    let worst = 0;
    for (let i = 0; i < 2400; i++) {   // 40 s
      advance(m, 1 / 60, mid);
      const per = m.runners.filter((r) => r.s === m.series[0] && !r.done).length;
      worst = Math.max(worst, per);
    }
    assert.ok(worst <= 2, w + ': ' + worst);
  }
});

test('snap never picks a point that is still flying in', () => {
  const m = chartModel(200, LIM, mid, 1500);
  const s = m.series[0];
  s.ys[s.ys.length - 1] = 0;
  s.arr = { t: 0 };
  const lastX = (s.ys.length - 1) * 30 - m.off + m.m;
  const hit = snap(m, lastX, sy(s, 0), false);
  assert.ok(hit.x < lastX);
  s.arr = null;
  assert.equal(snap(m, lastX, sy(s, 0), true).x, lastX);
});

test('the crosshair tags stay inside the canvas', () => {
  const g = fakeCtx();
  const scene = chartScene({ limit: () => 500, pointer: () => ({ x: 995, y: 2, idle: 0 }), palette: PALETTE.dark });
  scene.init(W, 900, mid);
  for (let i = 0; i < 80; i++) scene.step(0.05, 0.05 * i);
  scene.draw(g, W, 900);
  const tags = g.calls.filter((c) => c[0] === 'fillRect' && c[4] === 21);
  assert.equal(tags.length, 2);
  for (const [, x, y, w] of tags) { assert.ok(x >= 0 && x + w <= W, `x ${x}+${w}`); assert.ok(y >= 0, `y ${y}`); }
});

test('the fade erases 0..lim with destination-out, and the grid is drawn after it', () => {
  const ops = [];
  const g = new Proxy({}, {
    get(t, k) {
      if (k === 'measureText') return (s) => ({ width: String(s).length * 7 });
      if (k === 'createLinearGradient') return (...a) => { ops.push(['gradient', ...a]); return { addColorStop() {} }; };
      if (k in t) return t[k];
      return (...a) => { ops.push([k, ...a, t.globalCompositeOperation]); };
    },
    set(t, k, v) { t[k] = v; if (k === 'globalCompositeOperation') ops.push(['op', v]); return true; },
  });
  const scene = chartScene({ limit: () => 500, pointer: () => null });
  scene.init(W, 900, mid);
  scene.draw(g, W, 900);
  const erase = ops.findIndex((o) => o[0] === 'op' && o[1] === 'destination-out');
  assert.ok(erase > 0);
  assert.deepEqual(ops[erase + 1].slice(0, 5), ['gradient', 0, 390, 0, 500]);
  const fade = ops.findIndex((o, i) => i > erase && o[0] === 'fillRect');
  assert.deepEqual(ops[fade].slice(1, 5), [0, 390, W, 110]);
  const back = ops.findIndex((o, i) => i > erase && o[0] === 'op' && o[1] !== 'destination-out');
  const grid = ops.findIndex((o, i) => o[0] === 'lineTo' && o[1] === 80.5 && o[2] === 900);
  assert.ok(back < 0 || grid > fade);
  assert.ok(grid > fade, 'the grid comes after the fade');
});

test('sxm mount hands the chart scene to ctx.live and unmount takes it back', async () => {
  const { mount, unmount } = await import('../static/js/pages/sxm.js');
  const rect = (top) => ({ getBoundingClientRect: () => ({ top }), isConnected: true });
  const row = rect(700), box = rect(100);
  const lb = { addEventListener() {}, removeEventListener() {}, classList: { remove() {} } };
  const doc = { body: box, addEventListener() {}, removeEventListener() {} };
  const root = {
    ownerDocument: doc, addEventListener() {}, removeEventListener() {},
    querySelector: (q) => (q === '.prods' ? { closest: () => row } : q === '#lb' ? lb : null),
    querySelectorAll: () => [],
  };
  const used = [];
  const live = { use: (s) => used.push(s), pointer: () => null };
  const bar = { getBoundingClientRect: () => ({ top: 0, bottom: 162 }) };
  doc.querySelector = (q) => (q === '.bar' ? bar : null);
  mount(root, { live, hash: '', reducedMotion: true });
  assert.equal(used.length, 1);
  assert.equal(typeof used[0].init, 'function');
  used[0].init(1000, 1500, mid);
  const grads = [];
  const g = new Proxy({}, { get: (t, k) => (k === 'measureText' ? () => ({ width: 10 }) : k === 'createLinearGradient' ? (...a) => { grads.push(a); return { addColorStop() {} }; } : k in t ? t[k] : () => {}), set: (t, k, v) => { t[k] = v; return true; } });
  used[0].draw(g, 1000, 1500);
  assert.ok(grads.some((a) => a[1] === 592 - 110 && a[3] === 592), 'the limit is row top - body top - 8');
  assert.ok(grads.some((a) => a[1] === 62 && a[3] === 62 + TOP_FADE), 'the ceiling is the .bar bottom - body top');
  unmount();
  assert.equal(used.length, 2);
  assert.equal(used[1], null);
});

const spyCtx = () => {
  const ops = [];
  const g = new Proxy({}, {
    get(t, k) {
      if (k === 'measureText') return (s) => ({ width: String(s).length * 7 });
      if (k === 'createLinearGradient') return (...a) => { ops.push(['gradient', ...a]); return { addColorStop() {} }; };
      if (k in t) return t[k];
      return (...a) => { ops.push([k, ...a]); };
    },
    set(t, k, v) { t[k] = v; return true; },
  });
  return { g, ops };
};

test('layout: the lines start 70 px under the ceiling and end 140 px above the limit', () => {
  const m = chartModel(W, 700, mid, 900, 110);
  assert.equal(m.series[0].base, 180);
  assert.equal(m.series[3].base, 560);
  for (const c of [0, 49, undefined]) {
    const o = chartModel(W, 700, mid, 900, c);
    assert.deepEqual(o.series.map((s) => s.base), [120, 120 + 440 / 3, 120 + 880 / 3, 560]);
  }
  const tight = chartModel(W, 300, mid, 900, 200);   // no room: gap stays 20 from the first base
  assert.deepEqual(tight.series.map((s) => s.base), [270, 290, 310, 330]);
});

test('the lines are clipped at the ceiling and fade in over TOP_FADE below it', () => {
  assert.equal(TOP_FADE, 40);
  const { g, ops } = spyCtx();
  const scene = chartScene({ limit: () => 600, ceiling: () => 110, pointer: () => null });
  scene.init(W, 900, mid);
  scene.draw(g, W, 900);
  const rect = ops.find((o) => o[0] === 'rect');
  assert.deepEqual(rect.slice(1, 3), [0, 110], 'the clip starts at the ceiling');
  assert.equal(rect[2] + rect[4], 110 + (600 - 110));
  assert.ok(ops.some((o) => o[0] === 'gradient' && o[2] === 110 && o[4] === 150));
  const f = ops.find((o) => o[0] === 'fillRect' && o[2] === 110);
  assert.deepEqual(f.slice(1, 5), [0, 110, W, TOP_FADE]);
});

test('a ceiling below the limit and a missing one draw as before', () => {
  const a = spyCtx(), b = spyCtx();
  const s1 = chartScene({ limit: () => 500, pointer: () => null });
  const s2 = chartScene({ limit: () => 500, ceiling: () => null, pointer: () => null });
  for (const [s, c] of [[s1, a], [s2, b]]) { s.init(W, 900, mid); s.draw(c.g, W, 900); }
  assert.deepEqual(a.ops, b.ops);
  assert.deepEqual(a.ops.find((o) => o[0] === 'rect'), ['rect', 0, 0, W, 500]);
  assert.ok(!a.ops.some((o) => o[0] === 'gradient' && o[4] === 40));
});
