import { test } from 'node:test';
import assert from 'node:assert/strict';
import { cutLogo, hitAt, neonLevel, CORE, SMALL, HIT } from '../static/js/sxm/neon-cut.js';
import { readPng } from './helpers/png.mjs';

// a synthetic picture: W x H, transparent; fill() paints a rectangle of one colour and alpha
function picture(W, H) {
  const data = new Uint8ClampedArray(W * H * 4);
  const fill = (x0, y0, x1, y1, [r, g, b], a = 255) => {
    for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) { const i = (y * W + x) * 4; data[i] = r; data[i + 1] = g; data[i + 2] = b; data[i + 3] = a; }
  };
  return { W, H, data, fill };
}
const ORANGE = [251, 125, 34], TEAL = [40, 213, 228];

// two orange letters (bars) side by side, a teal stroke under them, a dot over the first letter
function scene() {
  const p = picture(300, 200);
  p.fill(40, 40, 60, 100, ORANGE);       // letter A
  p.fill(140, 40, 160, 100, ORANGE);     // letter B
  p.fill(20, 150, 280, 160, TEAL);       // the stroke
  p.fill(48, 25, 52, 29, ORANGE);        // a dot (25 px) over A, 11 px above it
  p.fill(61, 70, 90, 70, ORANGE, 60);    // glow to the right of A: nearer A for 14 px, then nearer B
  return p;
}

test('the constants of the prototype', () => {
  assert.equal(CORE, 128); assert.equal(SMALL, 60); assert.equal(HIT, 24);
});

test('cutLogo: two orange letters and a teal stroke are three pieces', () => {
  const p = scene(), cut = cutLogo(p.data, p.W, p.H);
  assert.equal(cut.pieces.length, 3);
  const at = (x, y) => cut.label[y * p.W + x];
  const ks = new Set([at(50, 60), at(150, 60), at(100, 155)]);
  assert.equal(ks.size, 3, 'each stroke is its own piece');
  for (const pc of cut.pieces) assert.ok(['mark', 'sxm', 'tools', 'motto'].includes(pc.tube));
  const a = cut.pieces.find((pc) => pc.k === at(50, 60));
  assert.ok(a.color.startsWith('rgb(251,125,34'));
});

test('cutLogo: a dot smaller than SMALL joins the stroke under it, and its box with it', () => {
  const p = scene(), cut = cutLogo(p.data, p.W, p.H);
  const at = (x, y) => cut.label[y * p.W + x];
  assert.equal(at(50, 27), at(50, 60));
  const a = cut.pieces.find((pc) => pc.k === at(50, 60));
  assert.deepEqual(a.box, [40, 25, 60, 100]);
});

test('cutLogo: the glow goes to the nearest stroke', () => {
  const p = scene(), cut = cutLogo(p.data, p.W, p.H);
  const at = (x, y) => cut.label[y * p.W + x];
  assert.equal(at(70, 70), at(50, 60));
  assert.equal(at(130, 70), at(150, 60));
  assert.equal(cut.dist[70 * p.W + 70], 10);
});

test('hitAt: 20 px from a stroke is the piece, 30 px is nothing; between the parts, nothing', () => {
  const p = scene(), cut = cutLogo(p.data, p.W, p.H);
  const stroke = cut.label[155 * p.W + 100];
  assert.equal(hitAt(cut, 100, 180).ks[0], stroke);      // 20 px under the stroke
  assert.equal(hitAt(cut, 100, 190 - 0), null);          // 30 px under it
  assert.equal(hitAt(cut, 100, 70), null);               // between the letters and over the stroke: empty
  assert.equal(hitAt(cut, -1, 10), null);
  assert.equal(hitAt(cut, 50, 60).ks[0], cut.label[60 * p.W + 50]);
});

// ---- the real logo ----
const png = readPng('static/img/sxm/sxm-logo.png');
const real = cutLogo(png.data, png.width, png.height);
const tube = (t) => real.pieces.filter((p) => p.tube === t);

test('the real logo: 8 pieces of the mark, 3 letters of SXM, 5 of Tools', () => {
  assert.equal(png.width, 1074); assert.equal(png.height, 706);
  assert.equal(tube('mark').length, 8);
  assert.equal(tube('sxm').length, 3);
  assert.equal(tube('tools').length, 5);
});

test('the real logo: the motto is three words, each with its full stop', () => {
  const words = real.targets.filter((t) => t.word).sort((a, b) => a.box[0] - b.box[0]);
  assert.equal(words.length, 3);
  assert.deepEqual(words.map((t) => t.ks.length), [9, 9, 4], 'I-n-t-u-i-t-i-v-e, A-t-t-e-n-t-i-v-e, F-a-s-t');
  // Intuitive. Attentive. Fast. — the first two about as wide, the last one much narrower
  const w = words.map((t) => t.box[2] - t.box[0]);
  assert.ok(w[2] < w[0] * 0.6 && w[2] < w[1] * 0.6, `widths ${w}`);
  const mottoDots = real.dots.filter((d) => tube('motto').some((p) => p.k === d.to));
  for (const t of words) {
    const letters = Math.max(...real.pieces.filter((p) => t.ks.includes(p.k)).map((p) => p.stroke[2]));
    const stop = mottoDots.find((d) => t.ks.includes(d.to) && d.box[0] > letters - 2 && d.box[1] > (t.box[1] + t.box[3]) / 2);
    assert.ok(stop, `word ${t.id} ends with a full stop`);
    assert.ok(stop.box[2] <= t.box[2], 'the stop is inside the word box');
  }
  // the other targets are single pieces
  assert.equal(real.targets.filter((t) => !t.word).length, 16);
});

test('hitAt on the real logo: the middle of the O of Tools is that letter', () => {
  const tools = tube('tools').sort((a, b) => a.box[0] - b.box[0]);
  const o = tools[1];   // T o o l s
  const x = Math.round((o.box[0] + o.box[2]) / 2), y = Math.round((o.box[1] + o.box[3]) / 2);
  assert.ok(png.data[(y * png.width + x) * 4 + 3] <= CORE, 'the counter of the O is not stroke');
  const t = hitAt(real, x, y);
  assert.ok(t); assert.deepEqual(t.ks, [o.k]);
});

// ---- the timing of one target ----
test('neonLevel: the twitch dips at 0 and 141 ms to a third of the light, no glow', () => {
  const ev = { tw: 1000, up: 1000, base: 0, down: null };
  for (const t of [1000, 1030, 1141, 1170]) {
    const l = neonLevel(ev, t);
    assert.ok(Math.abs(l.light - 1 / 3) < 1e-9, `dip at ${t}`); assert.equal(l.glow, 0);
  }
  for (const t of [1060, 1100, 1189, 1250]) { const l = neonLevel(ev, t); assert.equal(l.light, 1); assert.equal(l.glow, 1); }
  assert.equal(neonLevel(ev, 1299).flare, 0, 'the flare waits for the twitch');
});

test('neonLevel: after 0.7 s the target burns at brightness 1.5, saturation 1.2', () => {
  const ev = { tw: 0, up: 0, base: 0, down: null };
  const mid = neonLevel(ev, 500);
  assert.ok(mid.flare > 0 && mid.flare < 1);
  const l = neonLevel(ev, 700);
  assert.equal(l.flare, 1); assert.equal(l.bright, 1.5); assert.equal(l.sat, 1.2);
  assert.equal(l.light, 1); assert.equal(l.glow, 1);
});

test('neonLevel: 0.6 s after the pointer leaves it is as before', () => {
  const ev = { tw: 0, up: 0, base: 0, down: 2000 };
  assert.equal(neonLevel(ev, 2000).flare, 1);
  assert.ok(neonLevel(ev, 2300).flare > 0);
  const l = neonLevel(ev, 2600);
  assert.deepEqual([l.light, l.glow, l.flare, l.bright, l.sat], [1, 1, 0, 1, 1]);
  assert.deepEqual(neonLevel(null, 0), neonLevel({ tw: null, up: null, base: 0, down: null }, 0));
});

test('neonLevel: back before it cooled, it rises from where it was, with no twitch', () => {
  const ev = { tw: 0, up: 0, base: 0, down: 1000 };
  const h = neonLevel(ev, 1300).h;
  const again = { tw: 0, up: 1300, base: h, down: null };
  assert.equal(neonLevel(again, 1300).h, h);
  assert.ok(neonLevel(again, 1350).h > h);
  assert.equal(neonLevel(again, 1300 + 380).flare, 1);
});
