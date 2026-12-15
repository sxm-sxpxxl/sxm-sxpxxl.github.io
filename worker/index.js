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

const FILE_LIMIT = 5 * 1048576;
const HEAD_LIMIT = 65536;
export const LIMITS = { message: 5000, file: FILE_LIMIT, head: HEAD_LIMIT, body: FILE_LIMIT + HEAD_LIMIT, short: 32 };

const TYPES = ['bug', 'question', 'suggestion'];
const VERSION = /^[0-9A-Za-z.+-]{1,32}$/;

export function validateFields({ type, product, version, unity, message }) {
  // the page counts a line break as one character; a pasted \r\n is normalised to \n so it counts the same here
  const text = (v) => (typeof v === 'string' ? v.replace(/\r\n?/g, '\n').trim() : '');
  const msg = text(message);
  if (typeof type !== 'string' || typeof product !== 'string') return { ok: false };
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
  // cut by code points so a surrogate pair is never split; the result stays within 100 UTF-16 units
  let cut = '';
  for (const ch of stem) {
    if (cut.length + ch.length > 100 - suffix.length) break;
    cut += ch;
  }
  return cut + (ext === 'log' ? suffix : base.slice(stem.length));
}

const SNIFF = 4096;

// Reads the request body from `reader` until the head line and the first bytes of the file are in memory.
// The body is `JSON head`, "\n", then the file; `length` is the declared content-length.
export async function readHead(reader, length) {
  const parts = [];
  let total = 0;
  let nl = -1;
  let need = Infinity;
  try {
    while (total < need) {
      const { done, value } = await reader.read();
      if (done) return { ok: false };
      if (nl < 0) {
        // only the new chunk is scanned, and only inside the first LIMITS.head bytes
        const room = LIMITS.head - total;
        const at = value.subarray(0, Math.max(0, room)).indexOf(0x0a);
        if (at >= 0) {
          nl = total + at;
          need = nl + 1 + Math.min(SNIFF, Math.max(0, length - (nl + 1)));
        } else if (total + value.byteLength >= LIMITS.head) {
          return { ok: false };
        }
      }
      parts.push(value);
      total += value.byteLength;
    }
    const fileSize = length - (nl + 1);
    if (fileSize < 0) return { ok: false };
    const buf = new Uint8Array(total);
    let at = 0;
    for (const part of parts) { buf.set(part, at); at += part.byteLength; }
    const head = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(buf.subarray(0, nl)));
    if (head === null || typeof head !== 'object' || Array.isArray(head)) return { ok: false };
    return { ok: true, head, fileSize, buffered: buf.subarray(nl + 1) };
  } catch {
    return { ok: false };
  }
}

export function checkFile(meta, fileSize, head4k) {
  if (meta === null) return fileSize === 0 ? { ok: true, file: null } : { ok: false, status: 400 };
  if (typeof meta !== 'object' || Array.isArray(meta) || typeof meta.name !== 'string' || meta.size !== fileSize || fileSize === 0) {
    return { ok: false, status: 400 };
  }
  const ext = meta.name.split('.').pop().toLowerCase();
  if (!meta.name.includes('.') || !Object.hasOwn(FILE_TYPES, ext) || fileSize > LIMITS.file) return { ok: false, status: 415 };
  const good = ext === 'png' ? startsWith(head4k, PNG_MAGIC)
    : ext === 'jpg' || ext === 'jpeg' ? startsWith(head4k, JPEG_MAGIC)
    : isPlainText(head4k);
  if (!good) return { ok: false, status: 415 };
  return { ok: true, file: { name: noteName(meta, ext), contentType: FILE_TYPES[ext] } };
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

const quoteName = (name) => name.replace(/"/g, '%22').replace(/\r/g, '%0D').replace(/\n/g, '%0A');

// Sends the file to Notion as multipart without holding it in memory: our prefix, the bytes already read, the rest of the request, our suffix.
async function streamFile(env, uploadId, { reader, request, buffered, fileSize, sniffed }) {
  const boundary = `----persona${crypto.randomUUID().replaceAll('-', '')}`;
  const enc = new TextEncoder();
  const prefix = enc.encode(`--${boundary}\r\nContent-Disposition: form-data; name="file"; filename="${quoteName(sniffed.name)}"\r\nContent-Type: ${sniffed.contentType}\r\n\r\n`);
  const suffix = enc.encode(`\r\n--${boundary}--\r\n`);
  const { readable, writable } = new globalThis.FixedLengthStream(prefix.byteLength + fileSize + suffix.byteLength);
  const pump = (async () => {
    let w = writable.getWriter();
    await w.write(prefix);
    if (buffered.byteLength) await w.write(buffered);
    w.releaseLock();
    reader.releaseLock();
    await request.body.pipeTo(writable, { preventClose: true });
    w = writable.getWriter();
    await w.write(suffix);
    await w.close();
  })();
  pump.catch(() => {}); // seen below; this only keeps an early failure from being reported as unhandled
  const headers = { ...notionHeaders(env, false), 'Content-Type': `multipart/form-data; boundary=${boundary}` };
  await notion(env, `file_uploads/${uploadId}/send`, { method: 'POST', headers, body: readable });
  await pump;
}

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
  // backstop: whatever slips through must still end in a JSON answer with CORS, not in Cloudflare's 1101 page
  try {
    return await processForm(request, env, ctx, out, allowed);
  } catch {
    console.log('form: failed');
    return out(502, { error: 'server' });
  }
}

async function processForm(request, env, ctx, out, allowed) {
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

  // browsers always send the length with a Blob body: no length, or a bad one, is refused before the body is read
  const length = Number(request.headers.get('content-length'));
  if (!Number.isInteger(length) || length <= 0 || length > LIMITS.body) return out(413, { error: 'file' });
  // the body is never collected: only the head line and the first bytes of the file are read, the rest is piped on
  if (!request.body) return out(400, { error: 'fields' });
  const reader = request.body.getReader();
  const got = await readHead(reader, length);
  if (!got.ok) return out(400, { error: 'fields' });
  const { head, fileSize, buffered } = got;
  const checked = validateFields(head);
  if (!checked.ok) return out(400, { error: 'fields' });
  const fileCheck = checkFile(head.file, fileSize, buffered.subarray(0, SNIFF));
  if (!fileCheck.ok) return out(fileCheck.status, { error: fileCheck.status === 400 ? 'fields' : 'file' });
  const sniffed = fileCheck.file;

  const token = head.token;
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
    if (sniffed) {
      const created = await notion(env, 'file_uploads', {
        method: 'POST', headers: notionHeaders(env), body: JSON.stringify({ filename: sniffed.name, content_type: sniffed.contentType }),
      });
      uploadId = created.id;
      await streamFile(env, uploadId, { reader, request, buffered, fileSize, sniffed });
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
