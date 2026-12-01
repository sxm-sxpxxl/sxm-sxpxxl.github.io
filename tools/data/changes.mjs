// compares two builds of the data by meaning and words them for a human

const STATUS = { investigating: 'Investigating', planned: 'Planned', fixed: 'Fixed', wontfix: "Won't fix" };
const status = (s) => STATUS[s] || s;

// a zero-width joiner stops @name from pinging and owner/repo#N from cross-referencing
const safe = (t) => String(t).replace(/@/g, '@\u200d').replace(/#/g, '\u200d#');

const byId = (list) => new Map((list || []).map((r) => [r.id, r]));

function kiLines(prev, next, name) {
  const out = [];
  const a = byId(prev?.items), b = byId(next?.items);
  for (const [id, r] of b) {
    if (!a.has(id)) out.push(`KI-${id} added: “${safe(r.title)}” (${name(r.product)}, ${status(r.status)})`);
  }
  for (const [id, r] of a) {
    if (!b.has(id)) { out.push(`KI-${id} removed: “${safe(r.title)}”`); continue; }
    const n = b.get(id);
    const q = `KI-${id}`;
    if (r.title !== n.title) out.push(`${q}: title “${safe(r.title)}” → “${safe(n.title)}”`);
    if (r.product !== n.product) out.push(`${q}: product ${name(r.product)} → ${name(n.product)}`);
    if (r.status !== n.status) out.push(`${q}: status ${status(r.status)} → ${status(n.status)}`);
    for (const [key, label] of [['fix', 'fix'], ['version', 'version'], ['affects', 'affects'], ['line', 'line'], ['reported', 'reported']]) {
      if (r[key] !== n[key]) out.push(`${q}: ${label} ${safe(r[key])} → ${safe(n[key])}`);
    }
    if (r.body_html !== n.body_html) out.push(`${q}: text changed`);
  }
  return out;
}

function faqLines(prev, next) {
  const out = [];
  const a = byId(prev?.items), b = byId(next?.items);
  for (const [id, r] of b) if (!a.has(id)) out.push(`FAQ ${id} added: “${safe(r.question)}”`);
  for (const [id, r] of a) {
    if (!b.has(id)) { out.push(`FAQ ${id} removed: “${safe(r.question)}”`); continue; }
    const n = b.get(id);
    if (r.question !== n.question) out.push(`FAQ ${id}: question “${safe(r.question)}” → “${safe(n.question)}”`);
    if (r.answer_html !== n.answer_html) out.push(`FAQ ${id}: answer changed`);
  }
  return out;
}

function productLines(prev, next, name) {
  const out = [];
  const a = prev?.products || {}, b = next?.products || {};
  for (const key of Object.keys(b)) {
    const o = a[key], n = b[key];
    if (!o) continue;
    const p = name(key);
    if (o.version !== n.version) out.push(`${p} version ${o.version} → ${n.version}`);
    else if (JSON.stringify(o.versions) !== JSON.stringify(n.versions)) {
      const grew = (n.versions || []).some((v) => !(o.versions || []).includes(v));
      out.push(`${p} versions list ${grew ? 'grew' : 'changed'}`);
    }
    if (o.unity !== n.unity) out.push(`${p} Unity ${o.unity} → ${n.unity}`);
    if (o.price !== n.price) out.push(`${p} price ${o.price} → ${n.price}`);
    if (o.asset_store_url !== n.asset_store_url) {
      if (!o.asset_store_url) out.push(`${p} Asset Store link added: ${n.asset_store_url}`);
      else if (!n.asset_store_url) out.push(`${p} Asset Store link removed`);
      else out.push(`${p} Asset Store link changed: ${o.asset_store_url} → ${n.asset_store_url}`);
    }
  }
  return out;
}

// prev / next: { ki, faq, live } as parsed from data/*.json; prev null = first run
export function diffData(prev, next, { names = {} } = {}) {
  if (!prev) return ['first build with live data'];
  const name = (key) => names[key] || key;
  return [
    ...kiLines(prev.ki, next.ki, name),
    ...faqLines(prev.faq, next.faq),
    ...productLines(prev.live, next.live, name),
  ];
}

const REASON = {
  notion: 'Notion edit',
  'package-tag': 'new package tag',
  timer: 'daily check',
  workflow_dispatch: 'button',
};

export const MAX_COMMENT = 60000; // GitHub allows 65,536 characters

export function commentBody({ lines, event, sha = '', runUrl }) {
  const reason = event === 'push' ? `code change (${sha.slice(0, 7)})` : REASON[event] || event;
  const all = lines.length ? lines.map((l) => `- ${l}`) : ['- no data changes'];
  const head = `**Site rebuilt** — ${reason}`;
  const tail = `Run: ${runUrl}`;
  const room = MAX_COMMENT - head.length - tail.length - 100; // 100 = blank lines and the «more changes» line
  const list = [];
  let used = 0;
  for (const l of all) {
    if (used + l.length + 1 > room) break;
    list.push(l);
    used += l.length + 1;
  }
  if (list.length < all.length) list.push(`- …and ${all.length - list.length} more changes`);
  return [head, '', ...list, '', tail, ''].join('\n');
}
