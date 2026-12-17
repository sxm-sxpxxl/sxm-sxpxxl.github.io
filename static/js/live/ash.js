// Ash flakes: grey polygons that fall, turn and flip. Shared by the header tab of Metta Corpse and (plan 7) its background.
// `rnd(a, b)` is a number in [a, b) (the same shape the live host hands to scenes), so tests can fix it. Plain data in,
// plain data out: nothing here touches the DOM.

// A flake at `at` = { x, y }: 5-7 corners, its own size, fall speed, sway, spin and flip.
export function newFlake(rnd, at) {
  const z = 0.25 + 0.75 * Math.pow(rnd(0, 1), 1.7), n = 5 + Math.floor(rnd(0, 3)), pts = [];
  for (let i = 0; i < n; i++) {
    const an = (i + rnd(-0.3, 0.3)) / n * Math.PI * 2, rr = rnd(0.5, 1);
    pts.push(Math.cos(an) * rr, Math.sin(an) * rr * rnd(0.5, 0.85));
  }
  return {
    x: at.x, y: at.y, z, s: rnd(1.6, 3.2) * (0.6 + z), vy: (4 + 10 * z) * rnd(0.85, 1.15),
    sw: rnd(0.25, 0.7), ph: rnd(0, 6.28), rot: rnd(0, 6.28), vr: rnd(-1.4, 1.4), fl: rnd(0, 6.28), vf: rnd(0.7, 2.2),
    pts, a: rnd(0.28, 0.48) * (0.55 + 0.6 * z), ex: 0, ey: 0, age: 0,
  };
}

// One step of dt seconds. The sway is sin(age * sw + ph) * amp (amp 7 unless the flake sets its own). `wind` is a sideways push in px/s. A flake may also carry `vx` (sideways speed) and `g`
// (gravity in px/s²) for one that was thrown; ex/ey are an outside push (a stirring pointer) that dies down by itself.
export function stepFlake(f, dt, wind = 0) {
  f.age += dt;
  const damp = Math.exp(-1.5 * dt);
  f.ex *= damp; f.ey *= damp;
  if (f.g) f.vy += f.g * dt;
  f.y += (f.vy + f.ey) * dt;
  f.x += (Math.sin(f.age * f.sw + f.ph) * (f.amp || 7) + (f.vx || 0) + f.ex + wind) * dt;
  f.rot += f.vr * dt;
  f.fl += f.vf * dt;
}

// `rgb` is "r,g,b"; the flip squeezes it to a sliver and back
export function drawFlake(g, f, rgb, alpha) {
  const sq = Math.abs(Math.cos(f.fl)) * 0.8 + 0.2;
  g.save();
  g.translate(f.x, f.y); g.rotate(f.rot); g.scale(f.s, f.s * sq);
  g.fillStyle = `rgba(${rgb},${alpha})`;
  g.beginPath();
  g.moveTo(f.pts[0], f.pts[1]);
  for (let i = 2; i < f.pts.length; i += 2) g.lineTo(f.pts[i], f.pts[i + 1]);
  g.closePath(); g.fill();
  g.restore();
}

export const STIR_RADIUS = 180;

// The pointer moves the air: a flake within STIR_RADIUS of `p` = { x, y } is carried along with the pointer's velocity
// `v` = { x, y } (px/s), parted from it, and spun. Call it before stepFlake; the push dies down there.
export function stirFlake(f, p, v, dt) {
  const dx = f.x - p.x, dy = f.y - p.y, d = Math.sqrt(dx * dx + dy * dy);
  if (d >= STIR_RADIUS) return;
  const k = (1 - d / STIR_RADIUS) ** 2, q = Math.min(1, 5 * dt) * k;
  f.ex += (v.x * 0.4 - f.ex) * q + dx / (d + 1) * 50 * k * dt;
  f.ey += (v.y * 0.4 - f.ey) * q + dy / (d + 1) * 50 * k * dt;
  f.vr = Math.max(-7, Math.min(7, f.vr + v.x * 0.004 * k));
}
