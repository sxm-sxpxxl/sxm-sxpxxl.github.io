// Notion blocks -> whitelisted HTML (p h4 ol ul li b i code pre a img). The site prints it with `| safe`,
// so everything here is escaped and every tag comes from this file, never from Notion.

const text = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const attr = (s) => text(s).replace(/"/g, '&quot;');
const SAFE_SCHEMES = new Set(['http:', 'https:', 'mailto:']);
// an outside page opens in a new tab, like every outside link on the site; mailto is not a page
const NEW_TAB = ' target="_blank" rel="noopener"';
const isWeb = (href) => /^https?:/i.test(href);

const safeHref = (href) => {
  try {
    const url = new URL(href);
    return SAFE_SCHEMES.has(url.protocol) ? href : null;
  } catch {
    return null;
  }
};

export function blocksToHtml(blocks, { imageDir = '/img/notion' } = {}) {
  const images = [];
  const warnings = [];

  const inline = (rich = []) => rich.map((r) => {
    let out = text(r.plain_text ?? '');
    const a = r.annotations ?? {};
    if (a.code) out = `<code>${out}</code>`;
    if (a.bold) out = `<b>${out}</b>`;
    if (a.italic) out = `<i>${out}</i>`;
    if (r.href) {
      const href = safeHref(r.href);
      if (href) out = `<a href="${attr(href)}"${isWeb(href) ? NEW_TAB : ''}>${out}</a>`;
      else warnings.push(`link dropped, scheme not allowed: ${r.href}`);
    }
    return out;
  }).join('');

  const IMAGE_EXT = new Set(['png', 'jpg', 'jpeg', 'gif', 'webp', 'avif']);

  const image = (b) => {
    const img = b.image ?? {};
    const url = (img.type === 'external' ? img.external?.url : img.file?.url) ?? '';
    if (typeof b.id !== 'string' || !/^[0-9a-f-]+$/i.test(b.id)) {
      warnings.push(`image skipped, bad block id: ${b.id}`);
      return '';
    }
    if (!url) {
      warnings.push(`image skipped, no url: ${b.id}`);
      return '';
    }
    let ext = 'png';
    try {
      const m = /\.([a-z0-9]{1,5})$/i.exec(new URL(url).pathname);
      if (m && IMAGE_EXT.has(m[1].toLowerCase())) ext = m[1].toLowerCase();
    } catch { /* keep png */ }
    const file = `${b.id.replace(/-/g, '')}.${ext}`;
    images.push({ blockId: b.id, url, file, edited: b.last_edited_time ?? '' });
    const alt = (img.caption ?? []).map((r) => r.plain_text ?? '').join('');
    return `<img src="${attr(`${imageDir}/${file}`)}" alt="${attr(alt)}">`;
  };

  const LIST = { numbered_list_item: 'ol', bulleted_list_item: 'ul' };

  const render = (list) => {
    let out = '';
    for (let i = 0; i < list.length; i++) {
      const b = list[i];
      const tag = LIST[b.type];
      if (tag) {
        let items = '';
        while (i < list.length && list[i].type === b.type) {
          const it = list[i];
          items += `<li>${inline(it[it.type]?.rich_text)}${render(it.children ?? [])}</li>`;
          i++;
        }
        i--;
        out += `<${tag}>${items}</${tag}>`;
        continue;
      }
      if (b.has_children && !b.children) warnings.push(`content nested under ${b.type} is not shown`);
      switch (b.type) {
        case 'paragraph': {
          const inner = inline(b.paragraph?.rich_text);
          if (inner) out += `<p>${inner}</p>`;
          out += render(b.children ?? []);
          break;
        }
        case 'heading_1':
        case 'heading_2':
        case 'heading_3':
          out += `<h4>${inline(b[b.type]?.rich_text)}</h4>`;
          break;
        case 'code':
          out += `<pre>${text((b.code?.rich_text ?? []).map((r) => r.plain_text ?? '').join(''))}</pre>`;
          break;
        case 'image':
          out += image(b);
          break;
        default:
          warnings.push(`block skipped, type not supported: ${b.type}`);
      }
    }
    return out;
  };

  return { html: render(blocks ?? []), images, warnings };
}
