// Low-level readers for Notion and GitHub: retries, pagination and one error type.
export class SourceError extends Error {
  constructor(message, { source, status = null } = {}) {
    super(message);
    this.name = 'SourceError';
    this.source = source;
    this.status = status;
  }
}

const defaultSleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const PAUSES = [1000, 2000, 4000];

async function body(res, read, source) {
  try {
    return await res[read]();
  } catch (err) {
    throw new SourceError(`${source}: unreadable response body (${err.message})`, { source, status: res.status });
  }
}

// A short part of the error body (the API's own `message`), never headers.
async function errorDetail(res) {
  try {
    const text = await res.text();
    let msg = text;
    try {
      const m = JSON.parse(text)?.message;
      if (typeof m === 'string') msg = m;
    } catch { /* not JSON, use the text */ }
    msg = msg.replace(/\s+/g, ' ').trim().slice(0, 200);
    return msg ? `: ${msg}` : '';
  } catch {
    return '';
  }
}

export async function request(url, init = {}, { fetch = globalThis.fetch, sleep = defaultSleep, source } = {}) {
  for (let attempt = 0; ; attempt++) {
    let res;
    try {
      res = await fetch(url, init);
    } catch (err) {
      throw new SourceError(`${source}: request failed (${err.message})`, { source, status: null });
    }
    if (res.ok) return res;
    const retryable = res.status === 429 || res.status >= 500;
    if (!retryable || attempt >= PAUSES.length) {
      throw new SourceError(`${source}: ${res.status} for ${url}${await errorDetail(res)}`, { source, status: res.status });
    }
    const after = Number(res.headers.get('Retry-After'));
    await sleep(after > 0 ? after * 1000 : PAUSES[attempt]);
  }
}

export function notion({ token, fetch, sleep }) {
  const headers = { Authorization: `Bearer ${token}`, 'Notion-Version': '2022-06-28', 'Content-Type': 'application/json' };
  const call = (url, init) => request(url, { ...init, headers }, { fetch, sleep, source: 'notion' }).then((r) => body(r, 'json', 'notion'));
  const LIST = new Set(['numbered_list_item', 'bulleted_list_item']);

  async function queryAll(databaseId) {
    const out = [];
    let cursor;
    do {
      const body = { page_size: 100, ...(cursor ? { start_cursor: cursor } : {}) };
      const page = await call(`https://api.notion.com/v1/databases/${databaseId}/query`, { method: 'POST', body: JSON.stringify(body) });
      out.push(...page.results);
      cursor = page.has_more ? page.next_cursor : undefined;
    } while (cursor);
    return out;
  }

  async function blocksAll(blockId) {
    const out = [];
    let cursor;
    do {
      const q = `page_size=100${cursor ? `&start_cursor=${encodeURIComponent(cursor)}` : ''}`;
      const page = await call(`https://api.notion.com/v1/blocks/${blockId}/children?${q}`, { method: 'GET' });
      out.push(...page.results);
      cursor = page.has_more ? page.next_cursor : undefined;
    } while (cursor);
    for (const block of out) {
      if (LIST.has(block.type) && block.has_children) block.children = await blocksAll(block.id);
    }
    return out;
  }

  return { queryAll, blocksAll };
}

export function github({ token, fetch, sleep }) {
  const headers = { Authorization: `Bearer ${token}`, 'X-GitHub-Api-Version': '2022-11-28', 'User-Agent': 'persona-data' };
  const call = (url, extra = {}) => request(url, { headers: { ...headers, ...extra } }, { fetch, sleep, source: 'github' });

  async function tags(repo) {
    const out = [];
    let url = `https://api.github.com/repos/${repo}/tags?per_page=100`;
    while (url) {
      const res = await call(url, { Accept: 'application/vnd.github+json' });
      out.push(...(await body(res, 'json', 'github')).map((t) => t.name));
      url = /<([^>]+)>;\s*rel="next"/.exec(res.headers.get('Link') ?? '')?.[1];
    }
    return out;
  }

  async function file(repo, path, ref) {
    const res = await call(`https://api.github.com/repos/${repo}/contents/${path}?ref=${encodeURIComponent(ref)}`, { Accept: 'application/vnd.github.raw+json' });
    return body(res, 'text', 'github');
  }

  return { tags, file };
}
