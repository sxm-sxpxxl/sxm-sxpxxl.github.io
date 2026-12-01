// Wakes the site build: Notion webhook notifications and two cron timers become a GitHub repository_dispatch.

export const eventForCron = (cron) => ({ '0 4 * * *': 'timer', '0 5 * * 1': 'links' })[cron] ?? null;

export const shouldRebuild = (event) => typeof event?.type === 'string' && event.type.startsWith('page.');

const hex = (buf) => [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('');

export async function verifySignature(body, header, secret) {
  if (typeof header !== 'string' || !header.startsWith('sha256=')) return false;
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const want = hex(await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(body)));
  const got = header.slice(7);
  if (got.length !== want.length) return false;
  let diff = 0;
  for (let i = 0; i < want.length; i++) diff |= want.charCodeAt(i) ^ got.charCodeAt(i);
  return diff === 0;
}

export function dispatchRequest(env, type) {
  return {
    url: `https://api.github.com/repos/${env.SITE_REPO}/dispatches`,
    init: {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${env.GITHUB_TOKEN}`,
        Accept: 'application/vnd.github+json',
        'X-GitHub-Api-Version': '2022-11-28',
        'User-Agent': 'persona-worker',
      },
      body: JSON.stringify({ event_type: type }),
    },
  };
}

async function dispatch(env, type) {
  const { url, init } = dispatchRequest(env, type);
  try {
    const res = await fetch(url, init);
    if (!res.ok) console.log(`dispatch ${type} failed: ${res.status}`);
  } catch (e) {
    console.log(`dispatch ${type} failed: ${e?.message ?? e}`);
  }
}

const parse = (text) => { try { return JSON.parse(text); } catch { return null; } };

export default {
  async fetch(request, env, ctx) {
    const url = new URL(request.url);
    if (request.method !== 'POST' || url.pathname !== '/notion') return new Response('not found', { status: 404 });
    const limit = 1024 * 1024;
    if (Number(request.headers.get('content-length')) > limit) return new Response('too large', { status: 413 });
    const body = await request.text();
    if (new TextEncoder().encode(body).length > limit) return new Response('too large', { status: 413 });
    const event = parse(body);
    if (event && typeof event.verification_token === 'string' && !('type' in event)) {
      console.log('notion verification token: ' + event.verification_token);
      return new Response('ok');
    }
    if (!env.NOTION_WEBHOOK_SECRET) return new Response('webhook secret is not set', { status: 503 });
    if (!(await verifySignature(body, request.headers.get('X-Notion-Signature'), env.NOTION_WEBHOOK_SECRET))) {
      return new Response('bad signature', { status: 401 });
    }
    if (shouldRebuild(event)) ctx.waitUntil(dispatch(env, 'notion'));
    return new Response('ok');
  },

  async scheduled(controller, env, ctx) {
    const type = eventForCron(controller.cron);
    if (type) ctx.waitUntil(dispatch(env, type));
  },
};
