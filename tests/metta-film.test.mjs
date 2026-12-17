import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { readOut } from './helpers/site.mjs';
import { FILM, FILM_MS, filmAt, filmShift } from '../static/js/metta/film.js';

const near = (a, b) => assert.ok(a.length === b.length && a.every((v, i) => Math.abs(v - b[i]) < 1e-9), `${a} != ${b}`);

test('filmAt follows the mcFilm frames, a step every 99 ms, the last one held 110 ms', () => {
  assert.equal(FILM_MS, 1100);
  assert.equal(FILM.length, 11);
  near(filmAt(0), [0, 0]); near(filmAt(1150), [0, 0]);
  near(filmAt(150), [0.6, -0.4]); near(filmAt(1250), [0.6, -0.4]);
  near(filmAt(980), [0.5, 0.4]);
  near(filmAt(1000), [-0.2, -0.3]); near(filmAt(1099), [-0.2, -0.3]);
  near(filmAt(150, 2), [1.2, -0.8]);
  for (let ms = 0; ms < 2200; ms += 7) for (const v of filmAt(ms)) assert.ok(Math.abs(v) <= 0.7 + 1e-9);
});

test('FILM equals the keyframes of mcFilm in sass/_shell.scss', () => {
  const scss = readFileSync(new URL('../sass/_shell.scss', import.meta.url), 'utf8');
  const block = scss.match(/@keyframes mcFilm[\s\S]*?\} \}/)[0];
  const frames = [...block.matchAll(/(\d+)%\s*\{\s*transform:\s*translate\(([^;]*)\);\s*\}/g)].map(m => {
    const n = [...m[2].matchAll(/var\(--sh\)\s*\*\s*(-?[\d.]+)/g)].map(x => Number(x[1]));
    return { pct: Number(m[1]), xy: n.length ? n : [0, 0] };
  });
  assert.equal(frames.length, 11);
  assert.deepEqual(frames.map(f => f.pct), [0, 9, 18, 27, 36, 45, 54, 63, 72, 81, 90]);
  assert.deepEqual(FILM, frames.map(f => f.xy));
});

test('filmShift reads the mcFilm animation of the element', () => {
  const anim = (animationName, currentTime) => ({ animationName, currentTime });
  near(filmShift({ getAnimations: () => [anim('other', 0), anim('mcFilm', 250)] }), filmAt(250));
  near(filmShift({ getAnimations: () => [anim('mcFilm', 1250)] }), [0.6, -0.4]);
  near(filmShift({ getAnimations: () => [] }), [0, 0]);
  near(filmShift({ getAnimations: () => [anim('other', 250)] }), [0, 0]);
  near(filmShift({}), [0, 0]);
  near(filmShift(null), [0, 0]);
});

test('filmShift gives no shift for a clock that is not a finite number', () => {
  for (const t of [Infinity, -Infinity, NaN, null, undefined, { value: 3 }]) {
    near(filmShift({ getAnimations: () => [{ animationName: 'mcFilm', currentTime: t }] }), [0, 0]);
  }
});

test('the built CSS shakes the logo and stops under reduced motion', () => {
  const css = readOut('main.css').replace(/\s+/g, ' ');
  assert.match(css, /#p-metta\s*\{[^}]*--sh:\s*1px/);
  assert.match(css, /#p-metta \.mc-pic\s*\{[^}]*animation:\s*mcFilm 1\.1s steps\(1,\s*end\) infinite/);
  assert.match(css, /@media \(prefers-reduced-motion:\s*reduce\)\s*\{[^@]*#p-metta \.mc-pic\s*\{[^}]*animation:\s*none/);
  assert.doesNotMatch(readFileSync(new URL('../sass/_metta.scss', import.meta.url), 'utf8'), /film tremor too/);
});
