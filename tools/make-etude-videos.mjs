// Turns the README gifs in tools/src/etudes/ into the small videos and cover frames the Études page uses:
// static/video/etudes/<slug>.mp4 (H.264, no sound, even sides) and <slug>.jpg (the first frame).
// zRLC Meter is cut to the "Calibration Process" dialog (source 792…1323 x 37…369 of 1354 x 779) so it fills a 16:10 print.
// Run: node tools/make-etude-videos.mjs
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, readdirSync, statSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const SRC = join(ROOT, 'tools', 'src', 'etudes');
const OUT = join(ROOT, 'static', 'video', 'etudes');
const FFMPEG = process.env.FFMPEG ?? 'ffmpeg';

const CROP = { 'zrlc-meter': 'crop=531:332:792:37' };
const EVEN = 'scale=trunc(iw/2)*2:trunc(ih/2)*2';

export const videoArgs = (slug, gif, mp4) => [
  '-y', '-i', gif, '-an', '-c:v', 'libx264', '-crf', '23', '-pix_fmt', 'yuv420p', '-movflags', '+faststart',
  '-vf', CROP[slug] ? `${CROP[slug]},${EVEN}` : EVEN, mp4,
];
export const posterArgs = (mp4, jpg) => ['-y', '-i', mp4, '-frames:v', '1', '-q:v', '3', jpg];

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  if (!existsSync(SRC)) { console.error(`no gifs in ${SRC}`); process.exit(1); }
  mkdirSync(OUT, { recursive: true });
  for (const f of readdirSync(SRC).filter((n) => n.endsWith('.gif'))) {
    const slug = f.slice(0, -4), mp4 = join(OUT, `${slug}.mp4`), jpg = join(OUT, `${slug}.jpg`);
    execFileSync(FFMPEG, videoArgs(slug, join(SRC, f), mp4), { stdio: 'ignore' });
    execFileSync(FFMPEG, posterArgs(mp4, jpg), { stdio: 'ignore' });
    console.log(`${slug}: ${statSync(mp4).size} B mp4, ${statSync(jpg).size} B jpg`);
  }
}
