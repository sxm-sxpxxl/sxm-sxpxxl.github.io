import { readFileSync, mkdtempSync, mkdirSync, writeFileSync, cpSync, existsSync, rmSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const OUT = join(ROOT, '.test-public');
const SOURCES = ['config.toml', 'content', 'data', 'templates', 'sass', 'static'];

export const readOut = (rel) => readFileSync(join(OUT, rel), 'utf8');

export const readPage = (path) => readOut(join(path, 'index.html'));

const ENTITIES = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" };

export function textOf(html) {
  return html
    .replace(/<[^>]*>/g, ' ')
    .replace(/&(?:#x([0-9a-f]+)|#(\d+)|(amp|lt|gt|quot|apos));/gi, (_, hex, dec, name) =>
      name ? ENTITIES[name.toLowerCase()] : String.fromCodePoint(hex ? parseInt(hex, 16) : Number(dec)))
    .replace(/\s+/g, ' ')
    .trim();
}

// every temporary copy of the site is removed when the test process ends
const temps = [];
process.on('exit', () => { for (const dir of temps) rmSync(dir, { recursive: true, force: true }); });

export function buildWith(patch) {
  const tmp = mkdtempSync(join(tmpdir(), 'persona-'));
  temps.push(tmp);
  for (const name of SOURCES) {
    if (existsSync(join(ROOT, name))) cpSync(join(ROOT, name), join(tmp, name), { recursive: true });
  }
  for (const [rel, content] of Object.entries(patch)) {
    const file = join(tmp, rel);
    mkdirSync(dirname(file), { recursive: true });
    writeFileSync(file, content);
  }
  const out = join(tmp, 'out');
  execFileSync(process.env.ZOLA ?? 'zola', ['build', '--output-dir', out, '--force'], { cwd: tmp, stdio: 'pipe' });
  return out;
}
