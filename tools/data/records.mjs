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
    case 'url': return prop.url ?? '';
    case 'date': return prop.date?.start ?? '';
    case 'unique_id': return prop.unique_id?.number == null ? '' : String(prop.unique_id.number);
    default: return '';
  }
}

export function productKeyOf(value, products) {
  const v = String(value ?? '').trim().toLowerCase();
  if (!v) return null;
  const p = products.find((x) => x.key.toLowerCase() === v || x.name.toLowerCase() === v);
  return p ? p.key : null;
}

const idOf = (prop) => (prop?.unique_id?.number == null ? null : prop.unique_id.number);

export function kiRecord(page, products, releasesByProduct) {
  const p = page.properties || {}, N = PROPS.ki;
  const title = plainText(p[N.title]).trim();
  const id = idOf(p[N.id]);
  if (id == null) return { record: null, warnings: [`known issue "${title}" has no ID, skipped`] };
  const tag = `KI-${id}`;
  const product = productKeyOf(plainText(p[N.product]), products);
  if (!product) return { record: null, warnings: [`${tag}: unknown product "${plainText(p[N.product])}", skipped`] };
  const statusName = plainText(p[N.status]).trim();
  const status = STATUSES[statusName.toLowerCase()];
  if (!status) return { record: null, warnings: [`${tag}: unknown status "${statusName}", skipped`] };
  const warnings = [];
  const v = kiVersions({ status, first: plainText(p[N.first]), fix: plainText(p[N.fix]) }, releasesByProduct[product] || []);
  for (const w of v.warnings) warnings.push(`${tag}: ${w}`);
  let reported = plainText(p[N.reported]).slice(0, 10);
  if (!reported) { reported = '—'; warnings.push(`${tag}: no reported date`); }
  return { record: { id, slug: slugOf(title), product, title, line: plainText(p[N.workaround]).trim(),
    status: v.status, version: v.version, affects: v.affects, reported, fix: v.fix }, warnings };
}

export function faqRecord(page, products) {
  const p = page.properties || {}, N = PROPS.faq;
  const question = plainText(p[N.question]).trim();
  const id = idOf(p[N.id]);
  if (id == null) return { record: null, warnings: [`FAQ "${question}" has no ID, skipped`] };
  const product = productKeyOf(plainText(p[N.product]), products);
  if (!product) return { record: null, warnings: [`FAQ-${id}: unknown product "${plainText(p[N.product])}", skipped`] };
  return { record: { id, slug: slugOf(question), product, question }, warnings: [] };
}

export function productLive(page) {
  const p = page.properties || {}, N = PROPS.product;
  return { key: plainText(p[N.key]).trim(), price: plainText(p[N.price]).trim(), asset_store_url: plainText(p[N.store]).trim() };
}
