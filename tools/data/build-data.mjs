// CLI: node tools/data/build-data.mjs --out <dir> --img <dir> [--sources <file>]
// Exit codes: 0 done, 1 a source failed (Notion or GitHub), 2 bad usage, missing token or empty source value.
import { readFileSync, appendFileSync, mkdirSync, writeFileSync } from 'node:fs';
import { resolve, relative, isAbsolute, sep } from 'node:path';
import { pathToFileURL, fileURLToPath } from 'node:url';
import { SourceError, request, notion as notionReader, github as githubReader } from './sources.mjs';
import { buildData, missingSources } from './build.mjs';

const root = new URL('../../', import.meta.url);

// Reads the key/name pairs of [[product]] tables; everything else in the file is ignored.
export function parseProducts(toml) {
  const out = [];
  let current = null;
  for (const raw of toml.split(/\r?\n/)) {
    const line = raw.trim();
    if (line === '[[product]]') { current = {}; out.push(current); continue; }
    if (line.startsWith('[')) { current = null; continue; }
    const m = /^(key|name)\s*=\s*"((?:[^"\\]|\\.)*)"/.exec(line);
    if (m && current) current[m[1]] = m[2].replace(/\\(.)/g, '$1');
  }
  return out.filter((p) => p.key && p.name);
}

// Downloads every picture into `dir`, https only, never outside `dir`. Returns warnings.
export async function downloadImages(images, dir, { fetch, sleep } = {}) {
  const warnings = [];
  const base = resolve(dir);
  mkdirSync(base, { recursive: true });
  const seen = new Set();
  for (const { blockId, url, file } of images) {
    if (seen.has(file)) continue;
    seen.add(file);
    let parsed;
    try { parsed = new URL(url); } catch { parsed = null; }
    if (parsed?.protocol !== 'https:') {
      warnings.push(`image ${blockId} skipped, url is not https`);
      continue;
    }
    const target = resolve(base, file);
    const rel = relative(base, target);
    if (!rel || rel.startsWith('..') || isAbsolute(rel) || rel.includes(sep)) {
      warnings.push(`image ${blockId} skipped, file name leaves the image folder: ${file}`);
      continue;
    }
    const res = await request(url, {}, { fetch, sleep, source: 'notion' });
    writeFileSync(target, Buffer.from(await res.arrayBuffer()));
  }
  return warnings;
}

function args(argv) {
  const out = {};
  for (let i = 0; i < argv.length; i++) {
    if (['--out', '--img', '--sources'].includes(argv[i])) out[argv[i].slice(2)] = argv[++i];
  }
  return out;
}

async function main() {
  const { out, img, sources: sourcesPath } = args(process.argv.slice(2));
  if (!out || !img) {
    console.error('usage: node tools/data/build-data.mjs --out <dir> --img <dir>');
    return 2;
  }
  if (process.env.CI !== 'true' && resolve(out) === fileURLToPath(new URL('data', root))) {
    console.error('refusing --out data outside CI: it would overwrite the committed samples (use --out .data-live)');
    return 2;
  }
  const { NOTION_TOKEN, GH_DATA_TOKEN } = process.env;
  for (const [name, value] of [['NOTION_TOKEN', NOTION_TOKEN], ['GH_DATA_TOKEN', GH_DATA_TOKEN]]) {
    if (!value) { console.error(`${name} is not set`); return 2; }
  }
  const sourcesFile = sourcesPath ? resolve(sourcesPath) : fileURLToPath(new URL('tools/data/sources.json', root));
  let sources;
  try {
    sources = JSON.parse(readFileSync(sourcesFile, 'utf8'));
  } catch (err) {
    console.error(`cannot read sources file ${sourcesFile}: ${err.message}`);
    return 2;
  }
  const products = parseProducts(readFileSync(new URL('data/products.toml', root), 'utf8'));
  const empty = missingSources(sources, products);
  if (empty.length) {
    console.error(`sources file has empty values: ${empty.join(', ')}`);
    return 2;
  }
  try {
    const result = await buildData({
      notion: notionReader({ token: NOTION_TOKEN }),
      github: githubReader({ token: GH_DATA_TOKEN }),
      sources, products,
    });
    const warnings = [...result.warnings, ...(await downloadImages(result.images, img))];
    mkdirSync(out, { recursive: true });
    for (const [name, text] of Object.entries(result.files)) writeFileSync(resolve(out, name), text);
    for (const w of warnings) console.log(`warning: ${w}`);
    if (process.env.GITHUB_STEP_SUMMARY) {
      const list = warnings.length ? warnings.map((w) => `- ${w}`).join('\n') : 'No data warnings.';
      appendFileSync(process.env.GITHUB_STEP_SUMMARY, `### Data warnings\n\n${list}\n`);
    }
    if (process.env.GITHUB_OUTPUT) appendFileSync(process.env.GITHUB_OUTPUT, `hash=${result.hash}\n`);
    return 0;
  } catch (err) {
    if (err instanceof SourceError) {
      console.error(`${err.source} failed: ${err.status ?? 'no response'}`);
      console.error(err.message);
      return 1;
    }
    throw err;
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  process.exitCode = await main();
}
