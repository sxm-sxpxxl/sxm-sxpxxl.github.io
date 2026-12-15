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

export function dispatchRequest(env, type, payload) {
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
      body: JSON.stringify(payload ? { event_type: type, client_payload: payload } : { event_type: type }),
    },
  };
}

async function dispatch(env, type, payload) {
  const { url, init } = dispatchRequest(env, type, payload);
  try {
    const res = await fetch(url, init);
    if (!res.ok) console.log(`dispatch ${type} failed: ${res.status}`);
  } catch (e) {
    console.log(`dispatch ${type} failed: ${e?.message ?? e}`);
  }
}

// --- contact form: field and file checks, Notion Inbox properties ---

export const PRODUCTS = { 'ui-line-chart': 'UI Line Chart', 'ui-factory': 'UI Factory' };

// Notion property names of the Inbox database; rename them here only.
export const INBOX = {
  title: 'Title', type: 'Type', product: 'Product', version: 'Package version', unity: 'Unity version',
  message: 'Message', attachment: 'Attachment', status: 'Status',
};

export const LIMITS = { message: 5000, file: 5 * 1048576, body: 6 * 1048576, short: 32 };

const TYPES = ['bug', 'question', 'suggestion'];
const VERSION = /^[0-9A-Za-z.+-]{1,32}$/;

export function validateFields({ type, product, version, unity, message }) {
  // multipart turns every \n into \r\n; the page counts \n, so the Worker does too
  const text = (v) => (typeof v === 'string' ? v.replace(/\r\n?/g, '\n').trim() : '');
  const msg = text(message);
  if (!TYPES.includes(type) || !Object.hasOwn(PRODUCTS, product)) return { ok: false };
  if (msg.length < 1 || msg.length > LIMITS.message) return { ok: false };
  const ver = type === 'bug' ? text(version) : '';
  if (type === 'bug' && !VERSION.test(ver)) return { ok: false };
  return { ok: true, data: { type, product, version: ver, unity: text(unity).slice(0, LIMITS.short), message: msg } };
}

const FILE_TYPES = { png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', txt: 'text/plain', log: 'text/plain' };
const PNG_MAGIC = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
const JPEG_MAGIC = [0xff, 0xd8, 0xff];
const startsWith = (bytes, magic) => magic.every((b, i) => bytes[i] === b);

function isPlainText(bytes) {
  if (bytes.includes(0)) return false;
  try {
    // stream: true lets a multibyte character cut at the end of the slice pass
    new TextDecoder('utf-8', { fatal: true }).decode(bytes, { stream: true });
    return true;
  } catch {
    return false;
  }
}

function noteName(file, ext) {
  const base = file.name.split(/[\\/]/).pop();
  const stem = base.slice(0, base.length - ext.length - 1);
  const suffix = ext === 'log' ? '.log.txt' : `.${ext}`;
  return stem.slice(0, 100 - suffix.length) + (ext === 'log' ? suffix : base.slice(stem.length));
}

export async function sniffFile(file) {
  const ext = file.name.split('.').pop().toLowerCase();
  if (!file.name.includes('.') || !Object.hasOwn(FILE_TYPES, ext) || file.size > LIMITS.file) return { ok: false };
  const head = new Uint8Array(await file.slice(0, 4096).arrayBuffer());
  const good = ext === 'png' ? startsWith(head, PNG_MAGIC)
    : ext === 'jpg' || ext === 'jpeg' ? startsWith(head, JPEG_MAGIC)
    : isPlainText(head);
  if (!good) return { ok: false };
  return { ok: true, name: noteName(file, ext), contentType: FILE_TYPES[ext] };
}

const richText = (content) => ({ rich_text: content ? [{ text: { content } }] : [] });

// Chunks of at most 2000 UTF-16 units (Notion's limit), never splitting a surrogate pair.
function chunkMessage(message) {
  const out = [];
  for (let i = 0; i < message.length;) {
    let end = Math.min(i + 2000, message.length);
    const last = message.charCodeAt(end - 1);
    if (end < message.length && last >= 0xd800 && last <= 0xdbff) end--;
    out.push(message.slice(i, end));
    i = end;
  }
  return out;
}

function makeTitle(message) {
  const flat = message.replace(/\s+/g, ' ').trim();
  const chars = [...flat];
  if (chars.length <= 60) return flat;
  const cut = chars.slice(0, 60).join('');
  const space = cut.lastIndexOf(' ');
  return (space > 0 ? cut.slice(0, space) : cut).trimEnd() + '…';
}

const cap = (s) => s.charAt(0).toUpperCase() + s.slice(1);

export function inboxProperties(data, uploadId, fileName) {
  const props = {
    [INBOX.title]: { title: [{ text: { content: makeTitle(data.message) } }] },
    [INBOX.type]: { select: { name: cap(data.type) } },
    [INBOX.product]: { select: { name: PRODUCTS[data.product] } },
    [INBOX.version]: richText(data.version),
    [INBOX.unity]: richText(data.unity),
    [INBOX.message]: { rich_text: chunkMessage(data.message).map((content) => ({ text: { content } })) },
    [INBOX.status]: { status: { name: 'New' } },
  };
  if (uploadId) props[INBOX.attachment] = { files: [{ type: 'file_upload', file_upload: { id: uploadId }, name: fileName }] };
  return props;
}

// --- POST /form ---

const origins = (env) => String(env.FORM_ORIGINS ?? '').split(',').map((o) => o.trim()).filter(Boolean);

function reply(status, body, origin) {
  const headers = { 'Content-Type': 'application/json' };
  if (origin) {
    headers['Access-Control-Allow-Origin'] = origin;
    headers.Vary = 'Origin';
  }
  return new Response(body === null ? null : JSON.stringify(body), { status, headers });
}

const notionHeaders = (env, json = true) => ({
  Authorization: `Bearer ${env.NOTION_INBOX_TOKEN}`,
  'Notion-Version': '2022-06-28',
  ...(json ? { 'Content-Type': 'application/json' } : {}),
});

class NotionError extends Error {}

async function notion(env, path, init) {
  const res = await fetch(`https://api.notion.com/v1/${path}`, init);
  if (!res.ok) {
    console.log(`form: notion ${res.status}`);
    throw new NotionError();
  }
  return res.json();
}

export async function handleForm(request, env, ctx) {
  const origin = request.headers.get('Origin');
  const allowed = origins(env);
  if (!origin || !allowed.includes(origin)) return reply(403, { error: 'origin' });
  const out = (status, body) => reply(status, body, origin);
  if (request.method === 'OPTIONS') {
    const res = reply(204, null, origin);
    res.headers.set('Access-Control-Allow-Methods', 'POST');
    return res;
  }
  if (!env.TURNSTILE_SECRET || !env.NOTION_INBOX_TOKEN || !env.NOTION_INBOX_DB) return out(503, { error: 'server' });

  if (env.FORM_LIMIT) {
    let success = true;
    try {
      ({ success } = await env.FORM_LIMIT.limit({ key: request.headers.get('CF-Connecting-IP') ?? '' }));
    } catch {
      console.log('form: rate limit failed');
    }
    if (!success) return out(429, { error: 'limit' });
  } else {
    console.log('form: no rate limit binding');
  }

  // browsers always send the length with a FormData body: no length, or a bad one, is refused before the body is read
  const length = Number(request.headers.get('content-length'));
  if (!Number.isInteger(length) || length <= 0 || length > LIMITS.body) return out(413, { error: 'file' });
  let form;
  try {
    form = await request.formData();
  } catch {
    return out(400, { error: 'fields' });
  }
  const field = (name) => form.get(name);
  const checked = validateFields({
    type: field('type'), product: field('product'), version: field('version'), unity: field('unity'), message: field('message'),
  });
  if (!checked.ok) return out(400, { error: 'fields' });
  const raw = field('file');
  const file = raw instanceof File && raw.size > 0 ? raw : null;
  let sniffed = null;
  if (file) {
    sniffed = await sniffFile(file);
    if (!sniffed.ok) return out(415, { error: 'file' });
  }

  const token = field('token');
  let verdict;
  try {
    const res = await fetch('https://challenges.cloudflare.com/turnstile/v0/siteverify', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({ secret: env.TURNSTILE_SECRET, response: typeof token === 'string' ? token : '' }).toString(),
    });
    verdict = await res.json();
  } catch {
    console.log('form: siteverify failed');
    return out(502, { error: 'server' });
  }
  const hosts = allowed.map((o) => { try { return new URL(o).hostname; } catch { return null; } });
  if (verdict?.success !== true || !hosts.includes(verdict.hostname)) return out(403, { error: 'check' });

  const { data } = checked;
  try {
    let uploadId;
    if (file) {
      const created = await notion(env, 'file_uploads', {
        method: 'POST', headers: notionHeaders(env), body: JSON.stringify({ filename: sniffed.name, content_type: sniffed.contentType }),
      });
      uploadId = created.id;
      const body = new FormData();
      body.set('file', new File([file], sniffed.name, { type: sniffed.contentType }));
      await notion(env, `file_uploads/${uploadId}/send`, { method: 'POST', headers: notionHeaders(env, false), body });
    }
    await notion(env, 'pages', {
      method: 'POST',
      headers: notionHeaders(env),
      body: JSON.stringify({ parent: { database_id: env.NOTION_INBOX_DB }, properties: inboxProperties(data, uploadId, sniffed?.name) }),
    });
  } catch (e) {
    if (!(e instanceof NotionError)) console.log('form: notion request failed');
    return out(502, { error: 'server' });
  }
  ctx.waitUntil(dispatch(env, 'inbox', { type: data.type, product: data.product }));
  return out(200, { ok: true });
}

const parse = (text) => { try { return JSON.parse(text); } catch { return null; } };

export default {
  async fetch(request, env, ctx) {
    const url = new URL(request.url);
    if (url.pathname === '/form' && (request.method === 'POST' || request.method === 'OPTIONS')) return handleForm(request, env, ctx);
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
