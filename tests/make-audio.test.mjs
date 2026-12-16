import { test } from 'node:test';
import assert from 'node:assert/strict';
import { loopGraph, themeArgs, LOOPS, SAMPLES, THEME_FILES } from '../tools/make-audio.mjs';

test('a loop lays its last overlap seconds over its first, equal-power', () => {
  const g = loopGraph({ from: 2, to: 62, overlap: 3, gainDb: -1.5 });
  assert.match(g, /atrim=start=2:end=62/);
  assert.match(g, /afade=t=in:d=3:curve=qsin/);
  assert.match(g, /afade=t=out:st=57:d=3:curve=qsin/); // 62 - 2 - 3
  assert.match(g, /volume=-1\.5dB/);
  assert.match(g, /amix=inputs=2:normalize=0/);
});

test('a padded loop ends in silence instead of an overlap', () => {
  const g = loopGraph({ from: 0, to: 185.45, overlap: 0.3, pad: 1, gainDb: 0 });
  assert.match(g, /afade=t=out:st=185\.15:d=0\.3/);
  assert.match(g, /apad=pad_dur=1\[out\]$/);
  assert.doesNotMatch(g, /amix/);
});

test('the theme args take audio only, resample to 48 kHz and encode Opus 80k into WebM', () => {
  const a = themeArgs('in.mp3', 'out.webm', LOOPS.sxm);
  for (const x of ['-map', '-ar', '48000', '-c:a', 'libopus', '-b:a', '80k', 'out.webm']) assert.ok(a.includes(x), x);
  assert.ok(a.includes('[out]'), 'maps the loop graph output');
});

test('every loop is longer than twice its overlap and names a source', () => {
  for (const [name, l] of Object.entries(LOOPS)) {
    assert.ok(l.src, name);
    assert.ok(l.to - l.from > 2 * l.overlap, name);
  }
});

test('the files on the site are the ones the plan names', () => {
  assert.deepEqual(Object.values(THEME_FILES).sort(), ['theme-base.webm', 'theme-etudes.webm', 'theme-metta.webm', 'theme-sxm.webm']);
  assert.deepEqual(Object.keys(SAMPLES).sort(), ['ash-brush.mp3', 'neon-crackle.mp3', 'neon-hum.mp3', 'ui-click.mp3', 'ui-tab.mp3']);
});
