import { readFileSync, appendFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';

// reads the repo's own simple toml: [table], [[array of tables]] and key = "value" lines
export function parseSimpleToml(text) {
  const out = {};
  let cur = out;
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.trim();
    if (!line || line.startsWith('#')) continue;
    let m = line.match(/^\[\[([\w.-]+)\]\]$/);
    if (m) { cur = {}; (out[m[1]] ||= []).push(cur); continue; }
    m = line.match(/^\[([\w.-]+)\]$/);
    if (m) { cur = out[m[1]] = {}; continue; }
    m = line.match(/^([\w-]+)\s*=\s*"((?:[^"\\]|\\.)*)"/);
    if (m) cur[m[1]] = m[2];
  }
  return out;
}

export function collectLinks({ products = [], live = {}, etudes = {}, credits = {} }) {
  const out = [];
  const add = (url, where) => { if (url) out.push({ url, where }); };
  for (const p of products) {
    for (const k of ['docs_url', 'github_url', 'openupm_url']) add(p[k], `${p.key} ${k}`);
  }
  for (const [key, p] of Object.entries(live.products || {})) add(p.asset_store_url, `${key} asset_store_url`);
  for (const e of etudes.earlier || []) add(e.repo, `etude ${e.slug} repo`);
  for (const k of ['linkedin', 'github']) add((credits.me || {})[k], `author ${k}`);
  return out;
}

const opts = (method) => ({ method, redirect: 'follow', headers: { 'User-Agent': 'persona-links' } });

async function status(url, method, f) {
  let code;
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      code = (await f(url, opts(method))).status;
      if (code < 500 || code > 599) return code;
    } catch {
      code = null;
    }
  }
  return code; // null = network error, or 5xx after the retry
}

export async function checkLink(url, { fetch: f = fetch } = {}) {
  let code = await status(url, 'HEAD', f);
  if (code === 405) code = await status(url, 'GET', f);
  if (code === null || (code >= 500 && code <= 599) || code === 404 || code === 410) return 'broken';
  return code < 400 ? 'ok' : 'unknown'; // 401, 403, 429 and odd codes such as 999 stay unknown
}

async function main() {
  const read = (p) => readFileSync(p, 'utf8');
  const links = collectLinks({
    products: parseSimpleToml(read('data/products.toml')).product || [],
    live: JSON.parse(read('data/live.json')),
    etudes: parseSimpleToml(read('data/etudes.toml')),
    credits: parseSimpleToml(read('data/credits.toml')),
  });
  const rows = [];
  for (const l of links) rows.push({ ...l, verdict: await checkLink(l.url) });
  for (const r of rows) console.log(`${r.verdict}\t${r.where}\t${r.url}`);
  const summary = ['| link | where | result |', '| --- | --- | --- |',
    ...rows.map((r) => `| ${r.url} | ${r.where} | ${r.verdict} |`)].join('\n') + '\n';
  if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, summary);
  if (rows.some((r) => r.verdict === 'broken')) process.exit(1);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) await main();
