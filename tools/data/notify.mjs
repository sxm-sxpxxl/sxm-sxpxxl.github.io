import { readFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { diffData, commentBody } from './changes.mjs';
import { parseSimpleToml } from './check-links.mjs';

const TITLE = 'Site updates';
const API = 'https://api.github.com';

// reads one directory of data files; null when it holds no data yet
export function loadData(dir) {
  const read = (n) => (existsSync(join(dir, n)) ? JSON.parse(readFileSync(join(dir, n), 'utf8')) : null);
  const ki = read('known-issues.json');
  if (!ki) return null;
  return { ki, faq: read('faq.json') || { items: [] }, live: read('live.json') || { products: {} } };
}

export function loadNames(file = 'data/products.toml') {
  if (!existsSync(file)) return {};
  const list = parseSimpleToml(readFileSync(file, 'utf8')).product || [];
  return Object.fromEntries(list.map((p) => [p.key, p.name]));
}

export async function api(fetch, env, path, method = 'GET', body) {
  const res = await fetch(`${API}${path}`, {
    method,
    headers: {
      Authorization: `Bearer ${env.GITHUB_TOKEN}`,
      Accept: 'application/vnd.github+json',
      'X-GitHub-Api-Version': '2022-11-28',
      ...(body ? { 'Content-Type': 'application/json' } : {}),
    },
    body: body ? JSON.stringify(body) : undefined,
  });
  if (!res.ok) throw new Error(`${method} ${path} answered ${res.status}`);
  return res.json();
}

// the journal issue may be closed and locked; the oldest one with the exact title wins
export async function findOrCreateIssue({ fetch: f = fetch, env, repo, title, body }) {
  const issues = await api(f, env, `/repos/${repo}/issues?state=all&sort=created&direction=asc&per_page=100`);
  const found = issues.filter((i) => !i.pull_request && i.title === title).sort((a, b) => a.number - b.number)[0];
  if (found) return found;
  return api(f, env, `/repos/${repo}/issues`, 'POST', { title, body });
}

export async function run({ prev, next, env = process.env, fetch: f = fetch, load = loadData, log = console.log, names } = {}) {
  try {
    const event = env.GITHUB_EVENT_NAME === 'repository_dispatch' ? env.EVENT_ACTION : env.GITHUB_EVENT_NAME;
    const lines = diffData(load(prev), load(next), { names: names || loadNames() });
    if (!lines.length && event !== 'push' && event !== 'workflow_dispatch') {
      log('notify: no data changes, no comment');
      return 0;
    }
    const repo = env.GITHUB_REPOSITORY;
    const issue = await findOrCreateIssue({
      fetch: f, env, repo, title: TITLE, body: 'Notes about every site rebuild that changed something.',
    });
    await api(f, env, `/repos/${repo}/issues/${issue.number}/comments`, 'POST',
      { body: commentBody({ lines, event, sha: env.GITHUB_SHA || '', runUrl: env.RUN_URL }) });
    log(`notify: commented on #${issue.number}`);
  } catch (e) {
    log(`warning: rebuild note was not posted: ${e.message}`);
  }
  return 0;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const arg = (n) => process.argv[process.argv.indexOf(n) + 1];
  process.exit(await run({ prev: arg('--prev'), next: arg('--next') }));
}
