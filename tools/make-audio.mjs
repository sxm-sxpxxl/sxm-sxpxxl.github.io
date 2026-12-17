// Makes the site's sound files in static/audio/ from the author's sources (see the plan-4 table «Файлы звука»):
// the three themes become seamless loops (Opus 80 kbit/s, 48 kHz, in WebM), their loudness matched to the Metta Corpse
// theme (RMS −22.85 dBFS); the Metta Corpse loop is repacked into WebM without re-encoding; the five Freesound previews
// are copied byte for byte (the spec's tick and slice times were measured on them).
// A loop is the stretch from..to of its source; its last `overlap` seconds are laid over its first (equal-power, qsin),
// so the end runs on into the start.
// The pencil rustle (plan 6) is re-encoded, not copied: the code finds its grains by loudness, so the file is cut from..to,
// mono, 44.1 kHz, MP3 128k, with 10 ms fades on the edges. `--rustle` makes only that file.
// Run: node tools/make-audio.mjs [--rustle]   (env: FFMPEG — the ffmpeg binary, AUDIO_SRC — the sources' folder)
import { execFileSync, spawnSync } from 'node:child_process';
import { copyFileSync, existsSync, mkdirSync, statSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const OUT = join(ROOT, 'static', 'audio');
const SRC = process.env.AUDIO_SRC ?? 'D:\\media-pool\\persona-audio';
const FFMPEG = process.env.FFMPEG ?? 'ffmpeg';

export const TARGET_RMS = -22.85;

// seconds in the source; gainDb brings the loop to TARGET_RMS; pad (s) — instead of an overlap, the stretch ends in
// silence and starts again from its first note (a breath before the piece repeats; the author asked for it on Études)
export const LOOPS = {
  sxm: { src: 'theme-sxm-limit-70.mp3', from: 20, to: 284.8606, overlap: 3, gainDb: -3.37 },
  etudes: { src: 'theme-etudes-gymnopedie-no-1.mp3', from: 0, to: 185.45, overlap: 0.3, pad: 1, gainDb: 0 },
  base: { src: 'theme-base-up-in-the-sky.ogg', from: 80, to: 194.4412, overlap: 1.5, gainDb: -11.76 },
};

export const THEME_FILES = { sxm: 'theme-sxm.webm', etudes: 'theme-etudes.webm', base: 'theme-base.webm', metta: 'theme-metta.webm' };
const METTA_SRC = join(ROOT, 'docs', 'prototype', 'files', 'metta-theme-loop.opus');

export const SAMPLES = {
  'ui-tab.mp3': 'ui-tab-metronome-tap-54407.mp3',
  'ui-click.mp3': 'ui-click-hover-tick-871921.mp3',
  'neon-crackle.mp3': 'neon-crackle-trp-574100.mp3',
  'neon-hum.mp3': 'neon-hum-samwd-457438.mp3',
  'ash-brush.mp3': 'ash-brush-rocks-328937.mp3',
};

// Freesound preview `pencil-rustle-rylandbrooks-387926.mp3`, 15.06 s; the whole recording, so no `to`
export const RUSTLE = { src: 'pencil-rustle-rylandbrooks-387926.mp3', from: 0 };
export const RUSTLE_FILE = 'pencil-rustle.mp3';

const n = (x) => +x.toFixed(4);

export function loopGraph({ from, to, overlap, gainDb, pad = 0 }) {
  const o = n(overlap), tail = n(to - from - overlap);
  if (pad > 0) {   // the last `overlap` seconds fade out (the last chord's ring), then `pad` seconds of silence
    return `[0:a:0]atrim=start=${n(from)}:end=${n(to)},asetpts=PTS-STARTPTS,volume=${gainDb}dB,`
      + `afade=t=out:st=${tail}:d=${o}:curve=qsin,apad=pad_dur=${n(pad)}[out]`;
  }
  return [
    `[0:a:0]atrim=start=${n(from)}:end=${n(to)},asetpts=PTS-STARTPTS,volume=${gainDb}dB,asplit=3[a][b][c]`,
    `[a]atrim=end=${o},asetpts=PTS-STARTPTS,afade=t=in:d=${o}:curve=qsin[h]`,
    `[b]atrim=start=${tail},afade=t=out:st=${tail}:d=${o}:curve=qsin,asetpts=PTS-STARTPTS[t]`,
    '[h][t]amix=inputs=2:normalize=0[x]',
    `[c]atrim=start=${o}:end=${tail},asetpts=PTS-STARTPTS[m]`,
    '[x][m]concat=n=2:v=0:a=1[out]',
  ].join(';');
}

export const themeArgs = (src, out, loop) => [
  '-y', '-hide_banner', '-loglevel', 'error', '-i', src,
  '-filter_complex', loopGraph(loop), '-map', '[out]',
  '-ar', '48000', '-ac', '2', '-c:a', 'libopus', '-b:a', '80k', '-vbr', 'on', out,
];

const EDGE_FADE = 0.01, MAX_TRIM = 30;

// `to` is optional: without it the file is cut from `from` to its end, and the end fade is made by reversing
export function trimArgs(src, out, { from, to }) {
  const whole = to === undefined;
  if (!whole && (!(to > from) || to - from > MAX_TRIM)) throw new Error(`a trimmed sound is 0..${MAX_TRIM} s, got ${from}..${to}`);
  const af = whole
    ? `afade=t=in:d=${EDGE_FADE},areverse,afade=t=in:d=${EDGE_FADE},areverse`
    : `afade=t=in:d=${EDGE_FADE},afade=t=out:st=${n(to - from - EDGE_FADE)}:d=${EDGE_FADE}`;
  return ['-y', '-hide_banner', '-loglevel', 'error', '-ss', String(from), ...(whole ? [] : ['-to', String(to)]), '-i', src,
    '-af', af, '-ac', '1', '-ar', '44100', '-c:a', 'libmp3lame', '-b:a', '128k', out];
}

export const repackArgs = (src, out) => ['-y', '-hide_banner', '-loglevel', 'error', '-i', src, '-map', '0:a:0', '-c:a', 'copy', out];

// RMS level (dBFS) and duration (s) of a file, from ffmpeg's astats on stderr
export function probe(file) {
  const r = spawnSync(FFMPEG, ['-hide_banner', '-nostats', '-i', file, '-af', 'astats=measure_overall=RMS_level:measure_perchannel=none', '-f', 'null', '-'], { encoding: 'utf8' });
  const rms = Number(/RMS level dB:\s*(-?[\d.]+)/.exec(r.stderr)?.[1]);
  const t = /time=(\d+):(\d+):([\d.]+)/g, all = [...r.stderr.matchAll(t)].pop();
  const dur = all ? +all[1] * 3600 + +all[2] * 60 + +all[3] : NaN;
  return { rms, dur };
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  if (!existsSync(SRC)) { console.error(`no sources in ${SRC}`); process.exit(1); }
  mkdirSync(OUT, { recursive: true });
  const rustle = () => {
    execFileSync(FFMPEG, trimArgs(join(SRC, RUSTLE.src), join(OUT, RUSTLE_FILE), RUSTLE), { stdio: 'inherit' });
    const { rms, dur } = probe(join(OUT, RUSTLE_FILE));
    console.log(`${RUSTLE_FILE}: ${dur.toFixed(2)} s, RMS ${rms.toFixed(2)} dB, ${statSync(join(OUT, RUSTLE_FILE)).size} B`);
  };
  if (process.argv.includes('--rustle')) { rustle(); process.exit(0); }
  for (const [name, loop] of Object.entries(LOOPS)) execFileSync(FFMPEG, themeArgs(join(SRC, loop.src), join(OUT, THEME_FILES[name]), loop), { stdio: 'inherit' });
  execFileSync(FFMPEG, repackArgs(METTA_SRC, join(OUT, THEME_FILES.metta)), { stdio: 'inherit' });
  for (const [to, from] of Object.entries(SAMPLES)) copyFileSync(join(SRC, from), join(OUT, to));
  for (const f of Object.values(THEME_FILES)) {
    const { rms, dur } = probe(join(OUT, f));
    console.log(`${f}: ${dur.toFixed(2)} s, RMS ${rms.toFixed(2)} dB, ${statSync(join(OUT, f)).size} B`);
  }
  for (const f of Object.keys(SAMPLES)) console.log(`${f}: ${statSync(join(OUT, f)).size} B`);
  rustle();
}
