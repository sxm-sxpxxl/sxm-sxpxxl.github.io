// Notion pages (API 2022-06-28) become Known issues, FAQ and product records.
import { kiVersions } from './versions.mjs';

export const PROPS = {
  ki: { title: 'Title', id: 'ID', product: 'Product', status: 'Status', workaround: 'Workaround',
    first: 'First affected version', fix: 'Fix version', reported: 'Reported' },
  faq: { question: 'Question', id: 'ID', product: 'Product' },
  product: { key: 'Key', price: 'Price', store: 'Asset Store URL' },
};

const STATUSES = { investigating: 'investigating', planned: 'planned', fixed: 'fixed', "won't fix": 'wontfix' };

export function slugOf(text) {
  return String(text ?? '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
}

export function plainText(prop) {
  if (!prop) return '';
  const join = (a) => (a || []).map((x) => x.plain_text ?? '').join('');
  switch (prop.type) {
    case 'title': return join(prop.title);
    case 'rich_text': return join(prop.rich_text);
    case 'select': return prop.select?.name ?? '';
    case 'status': return prop.status?.name ?? '';
    case 'number': return prop.number == null ? '' : String(prop.number);
    case 'url': return prop.url ?? '';
    case 'date': return prop.date?.start ?? '';
    case 'unique_id': return prop.unique_id?.number == null ? '' : String(prop.unique_id.number);
    default: return '';
  }
}

const READABLE = new Set(['relation', 'title', 'rich_text', 'select', 'status', 'number', 'url', 'date', 'unique_id']);

// One warning per property that is absent on the page or has a type plainText cannot read.
function checkProps(properties, names, label) {
  const warnings = [];
  for (const name of Object.values(names)) {
    const prop = properties[name];
    if (!prop) warnings.push(`${label}: property "${name}" is missing`);
    else if (!READABLE.has(prop.type)) warnings.push(`${label}: property "${name}" has type "${prop.type}", which is not supported`);
  }
  return warnings;
}

export function productKeyOf(value, products) {
  const v = String(value ?? '').trim().toLowerCase();
  if (!v) return null;
  const p = products.find((x) => x.key.toLowerCase() === v || x.name.toLowerCase() === v);
  return p ? p.key : null;
}

const bare = (id) => String(id ?? '').replace(/-/g, '').toLowerCase();

// Product is a relation to the Products database (preferred) or still a select/text.
// pageKeys maps a Products page id (no dashes, lowercase) to its Key.
function resolveProduct(prop, products, pageKeys) {
  if (prop?.type !== 'relation') {
    const raw = plainText(prop);
    const key = productKeyOf(raw, products);
    return key ? { key } : { error: `unknown product "${raw}"` };
  }
  const pages = prop.relation || [];
  if (prop.has_more) return { error: 'product relation is cut off (has_more)' };
  if (pages.length === 0) return { error: 'no product' };
  if (pages.length > 1) return { error: 'more than one product' };
  const raw = pageKeys[bare(pages[0].id)];
  if (raw === undefined) return { error: 'the related product is not in the products database' };
  const key = productKeyOf(raw, products);
  return key ? { key } : { error: `unknown product "${raw}"` };
}

const idOf = (prop) => (prop?.unique_id?.number == null ? null : prop.unique_id.number);

export function kiRecord(page, products, releasesByProduct, pageKeys = {}) {
  const p = page.properties || {}, N = PROPS.ki;
  const title = plainText(p[N.title]).trim();
  const id = idOf(p[N.id]);
  const tag = id == null ? `known issue "${title}"` : `KI-${id}`;
  const warnings = checkProps(p, N, tag);
  const skip = (msg) => ({ record: null, warnings: [...warnings, `${tag}: ${msg}, skipped`] });
  if (id == null) return { record: null, warnings: [...warnings, `known issue "${title}" has no ID, skipped`] };
  if (!title) return skip('empty title');
  const resolved = resolveProduct(p[N.product], products, pageKeys);
  if (resolved.error) return skip(resolved.error);
  const product = resolved.key;
  const statusName = plainText(p[N.status]).trim();
  const status = STATUSES[statusName.toLowerCase().replace(/[‘’]/g, "'")];
  if (!status) return skip(`unknown status "${statusName}"`);
  const v = kiVersions({ status, first: plainText(p[N.first]), fix: plainText(p[N.fix]) }, releasesByProduct[product] || []);
  for (const w of v.warnings) warnings.push(`${tag}: ${w}`);
  let reported = plainText(p[N.reported]).slice(0, 10);
  if (!reported) { reported = '—'; warnings.push(`${tag}: no reported date`); }
  return { record: { id, slug: slugOf(title), product, title, line: plainText(p[N.workaround]).trim(),
    status: v.status, version: v.version, affects: v.affects, reported, fix: v.fix }, warnings };
}

export function faqRecord(page, products, pageKeys = {}) {
  const p = page.properties || {}, N = PROPS.faq;
  const question = plainText(p[N.question]).trim();
  const id = idOf(p[N.id]);
  const tag = id == null ? `FAQ "${question}"` : `FAQ-${id}`;
  const warnings = checkProps(p, N, tag);
  const skip = (msg) => ({ record: null, warnings: [...warnings, `${tag}: ${msg}, skipped`] });
  if (id == null) return { record: null, warnings: [...warnings, `FAQ "${question}" has no ID, skipped`] };
  if (!question) return skip('empty question');
  const resolved = resolveProduct(p[N.product], products, pageKeys);
  if (resolved.error) return skip(resolved.error);
  const product = resolved.key;
  return { record: { id, slug: slugOf(question), product, question }, warnings };
}

// A number Price (Notion shows it in dollars) becomes "$19.99", "$20" or "free"; a text Price stays as typed.
function priceOf(prop, name, warnings) {
  if (prop?.type !== 'number') return plainText(prop).trim();
  const n = prop.number;
  if (n == null) { warnings.push(`${name}: price is empty, shown as free`); return 'free'; }
  if (n === 0) return 'free';
  if (n < 0) { warnings.push(`${name}: negative price, left empty`); return ''; }
  const out = '$' + (Number.isInteger(n) ? String(n) : n.toFixed(2));
  if (Math.abs(n * 100 - Math.round(n * 100)) > 1e-6) warnings.push(`${name}: price ${n} rounded to ${out}`);
  return out;
}

export function productLive(page, warnings = []) {
  const p = page.properties || {}, N = PROPS.product;
  const key = plainText(p[N.key]).trim(), name = `product "${key}"`;
  warnings.push(...checkProps(p, N, name));
  return { key, price: priceOf(p[N.price], name, warnings), asset_store_url: plainText(p[N.store]).trim() };
}
