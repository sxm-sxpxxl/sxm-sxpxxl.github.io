// Joins Notion and GitHub into the three data files. No file or network access of its own:
// readers come in as `notion` and `github`, results go out as strings.
import { createHash } from 'node:crypto';
import { releases, parseTag, unityLabel, cmpVersion } from './versions.mjs';
import { kiRecord, faqRecord, productLive } from './records.mjs';
import { blocksToHtml } from './blocks.mjs';

const IMAGE_DIR = '/img/notion';
const json = (value) => `${JSON.stringify(value, null, 2)}\n`;
const byId = (a, b) => a.id - b.id;

// Names of the source values that are still empty (the author fills them in tools/data/sources.json).
export function missingSources(sources, products) {
  const out = [];
  for (const name of ['known_issues', 'faq', 'products']) {
    if (!sources?.notion?.[name]) out.push(`notion.${name}`);
  }
  for (const { key } of products) {
    for (const name of ['repo', 'package_json']) {
      if (!sources?.packages?.[key]?.[name]) out.push(`packages.${key}.${name}`);
    }
  }
  return out;
}

// Signed urls change on every request, but the file path in them changes only when the picture is replaced.
function pictureKey(images) {
  return images
    .map(({ blockId, url, file, edited }) => {
      let source = url;
      try {
        const u = new URL(url);
        source = `${u.origin}${u.pathname}`;
      } catch { /* keep the raw url */ }
      return { blockId, file, source, edited: edited ?? '' };
    })
    .sort((a, b) => (a.file < b.file ? -1 : a.file > b.file ? 1 : 0));
}

export async function buildData({ notion, github, sources, products }) {
  const warnings = [];
  const images = [];

  const releasesByProduct = {};
  const tagOf = {};
  const newestTag = {};
  for (const { key } of products) {
    const repo = sources.packages?.[key]?.repo;
    const tags = repo ? await github.tags(repo) : [];
    const versions = releases(tags);
    releasesByProduct[key] = versions;
    tagOf[key] = {};
    // newest tag of any kind (a pre-release stands in for the unity label while nothing is released) and the tag of each release
    let newest = null;
    for (const t of tags) {
      const p = parseTag(t);
      if (!p) continue;
      if (p.plain && !(p.version in tagOf[key])) tagOf[key][p.version] = t;
      if (!newest || cmpVersion(p.version, newest.version) > 0 || (p.version === newest.version && p.plain && !newest.plain)) newest = { ...p, tag: t };
    }
    newestTag[key] = newest?.tag ?? '';
    if (!newest) warnings.push(`${key}: no release tags found`);
  }

  // Products first: Known issues and FAQ point at these pages through their Product relation.
  const rows = {};
  const pageKeys = {};
  for (const page of await notion.queryAll(sources.notion.products)) {
    const row = productLive(page, warnings);
    pageKeys[String(page.id ?? '').replace(/-/g, '').toLowerCase()] = row.key;
    if (products.some((p) => p.key === row.key)) rows[row.key] = row;
    else warnings.push(`products database: unknown key "${row.key}", skipped`);
  }

  const items = [];
  for (const page of await notion.queryAll(sources.notion.known_issues)) {
    const { record, warnings: w } = kiRecord(page, products, releasesByProduct, pageKeys);
    warnings.push(...w);
    if (!record) continue;
    const body = blocksToHtml(await notion.blocksAll(page.id), { imageDir: IMAGE_DIR });
    warnings.push(...body.warnings.map((x) => `KI-${record.id}: ${x}`));
    images.push(...body.images);
    items.push({ ...record, body_html: body.html });
  }
  items.sort(byId);

  const faq = [];
  for (const page of await notion.queryAll(sources.notion.faq)) {
    const { record, warnings: w } = faqRecord(page, products, pageKeys);
    warnings.push(...w);
    if (!record) continue;
    const body = blocksToHtml(await notion.blocksAll(page.id), { imageDir: IMAGE_DIR });
    warnings.push(...body.warnings.map((x) => `FAQ-${record.id}: ${x}`));
    images.push(...body.images);
    faq.push({ ...record, answer_html: body.html });
  }
  faq.sort(byId);

  const live = {};
  for (const { key } of products) {
    const versions = releasesByProduct[key];
    const version = versions[0] ?? '';
    let unity = '';
    const tag = version ? tagOf[key][version] : newestTag[key];
    if (tag) {
      const text = await github.file(sources.packages[key].repo, sources.packages[key].package_json, tag);
      try {
        unity = unityLabel(JSON.parse(text).unity);
        if (!unity) warnings.push(`${key}: no unity version in package.json at ${tag}`);
      } catch {
        warnings.push(`${key}: package.json at ${tag} is not valid JSON`);
      }
    }
    const row = rows[key];
    if (!row) warnings.push(`${key}: no row in the products database, price and Asset Store link left empty`);
    live[key] = { version, versions, unity, price: row?.price ?? '', asset_store_url: row?.asset_store_url ?? '' };
  }

  const files = {
    'known-issues.json': json({ items }),
    'faq.json': json({ items: faq }),
    'live.json': json({ products: live }),
  };
  const hash = createHash('sha256')
    .update(JSON.stringify([files['known-issues.json'], files['faq.json'], files['live.json'],
      pictureKey(images)]))
    .digest('hex');
  return { files, images, warnings, hash };
}
