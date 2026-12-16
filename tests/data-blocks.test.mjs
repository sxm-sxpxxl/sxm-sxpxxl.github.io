import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { blocksToHtml } from '../tools/data/blocks.mjs';

const rt = (text, ann = {}, href = null) => ({ plain_text: text, href, annotations: ann });
const block = (type, rich, extra = {}) => ({ id: 'b-' + Math.random(), type, has_children: false, [type]: { rich_text: rich, ...extra } });
const p = (...rich) => block('paragraph', rich);
const opts = { imageDir: '/img/notion' };

test('body of sample record 1 is reproduced exactly', () => {
  const sample = JSON.parse(readFileSync(new URL('../data/known-issues.json', import.meta.url), 'utf8')).items[0].body_html;
  const { html, images, warnings } = blocksToHtml([
    p(rt('When the pointer is within a few pixels of the plot edge, the point tooltip switches sides every frame and appears to flicker.')),
    block('heading_3', [rt('Workaround')]),
    block('numbered_list_item', [rt('Select the chart in UI Builder and open '), rt('Point Tooltip', { bold: true }), rt('.')]),
    block('numbered_list_item', [rt('Set '), rt('Offset', { bold: true }), rt(' to 4 px or more.')]),
  ], opts);
  assert.equal(html, sample);
  assert.deepEqual(images, []);
  assert.deepEqual(warnings, []);
});

test('sample record 2: inline code and a code block keep text and newlines', () => {
  const sample = JSON.parse(readFileSync(new URL('../data/known-issues.json', import.meta.url), 'utf8')).items[1].body_html;
  const { html } = blocksToHtml([
    p(rt('A CSV dataset whose header row is wrapped in quotes is read as data, so the first point becomes '), rt('NaN', { code: true }), rt('.')),
    block('heading_3', [rt('Workaround')]),
    block('code', [rt('x,y        ← instead of  "x","y"\n0,6\n2,5')], { language: 'plain text' }),
  ], opts);
  assert.equal(html, sample);
});

test('text is escaped and no script tag appears', () => {
  const { html } = blocksToHtml([p(rt('<script>alert(1)</script> & "q"'))], opts);
  assert.equal(html, '<p>&lt;script&gt;alert(1)&lt;/script&gt; &amp; "q"</p>');
  assert.ok(!html.includes('<script'));
});

test('javascript: link becomes plain text with a warning, https link stays', () => {
  const bad = blocksToHtml([p(rt('click', {}, 'javascript:alert(1)'))], opts);
  assert.equal(bad.html, '<p>click</p>');
  assert.equal(bad.warnings.length, 1);
  assert.match(bad.warnings[0], /javascript/);
  const ok = blocksToHtml([p(rt('site', {}, 'https://example.com/a?x=1&y="2"'))], opts);
  assert.equal(ok.html, '<p><a href="https://example.com/a?x=1&amp;y=&quot;2&quot;" target="_blank" rel="noopener">site</a></p>');
  assert.equal(blocksToHtml([p(rt('h', {}, 'http://example.com/'))], opts).html, '<p><a href="http://example.com/" target="_blank" rel="noopener">h</a></p>');
  assert.deepEqual(ok.warnings, []);
  assert.equal(blocksToHtml([p(rt('m', {}, 'mailto:a@b.c'))], opts).html, '<p><a href="mailto:a@b.c">m</a></p>');
});

test('toggle and callout are skipped with a warning naming the type', () => {
  const { html, warnings } = blocksToHtml([block('toggle', [rt('t')]), block('callout', [rt('c')]), p(rt('kept'))], opts);
  assert.equal(html, '<p>kept</p>');
  assert.equal(warnings.length, 2);
  assert.match(warnings[0], /toggle/);
  assert.match(warnings[1], /callout/);
});

test('empty paragraph is skipped silently', () => {
  const { html, warnings } = blocksToHtml([p(), p(rt('a'))], opts);
  assert.equal(html, '<p>a</p>');
  assert.deepEqual(warnings, []);
});

test('bulleted items group into one ul, children become a nested list', () => {
  const parent = block('bulleted_list_item', [rt('one')]);
  parent.has_children = true;
  parent.children = [block('numbered_list_item', [rt('inner')])];
  const { html } = blocksToHtml([parent, block('bulleted_list_item', [rt('two', { italic: true })]), p(rt('after'))], opts);
  assert.equal(html, '<ul><li>one<ol><li>inner</li></ol></li><li><i>two</i></li></ul><p>after</p>');
});

test('image: file named by block id, same html for different urls', () => {
  const mk = (url) => ({ id: 'a1b2c3d4-0000-4000-8000-123456789abc', type: 'image', has_children: false,
    image: { type: 'file', file: { url }, caption: [rt('A "chart"')] } });
  const one = blocksToHtml([mk('https://s3.example.com/x/pic.PNG?X-Amz-Signature=aaa')], opts);
  const two = blocksToHtml([mk('https://s3.example.com/y/pic.PNG?X-Amz-Signature=bbb')], opts);
  assert.equal(one.images[0].file, 'a1b2c3d4000040008000123456789abc.png');
  assert.equal(one.images[0].blockId, 'a1b2c3d4-0000-4000-8000-123456789abc');
  assert.equal(one.images[0].url, 'https://s3.example.com/x/pic.PNG?X-Amz-Signature=aaa');
  assert.equal(one.html, '<img src="/img/notion/a1b2c3d4000040008000123456789abc.png" alt="A &quot;chart&quot;">');
  assert.equal(one.html, two.html);
});

test('external image without extension falls back to png, no caption gives empty alt', () => {
  const { html, images } = blocksToHtml([{ id: 'ff-ee', type: 'image', has_children: false,
    image: { type: 'external', external: { url: 'https://example.com/img' }, caption: [] } }], opts);
  assert.equal(images[0].file, 'ffee.png');
  assert.equal(html, '<img src="/img/notion/ffee.png" alt="">');
});

const img = (id, url) => ({ id, type: 'image', has_children: false, image: { type: 'file', file: { url }, caption: [] } });

test('image extension is whitelisted, anything else becomes png', () => {
  const ext = (url) => blocksToHtml([img('aa-bb', url)], opts).images[0].file;
  assert.equal(ext('https://s3.example.com/x.html?X-Amz=1'), 'aabb.png');
  assert.equal(ext('https://s3.example.com/a.png/.html'), 'aabb.png');
  assert.equal(ext('https://s3.example.com/a.svg'), 'aabb.png');
  assert.equal(ext('https://s3.example.com/a.js'), 'aabb.png');
  assert.equal(ext('https://s3.example.com/a.JPG'), 'aabb.jpg');
  assert.equal(ext('https://s3.example.com/a.webp'), 'aabb.webp');
});

test('image with a bad or missing block id is skipped with a warning', () => {
  for (const id of ['../../x', undefined]) {
    const r = blocksToHtml([img(id, 'https://example.com/a.png')], opts);
    assert.equal(r.html, '');
    assert.deepEqual(r.images, []);
    assert.equal(r.warnings.length, 1);
  }
});

test('image without a url is skipped with a warning', () => {
  const r = blocksToHtml([img('aa-bb', '')], opts);
  assert.equal(r.html, '');
  assert.deepEqual(r.images, []);
  assert.equal(r.warnings.length, 1);
});

test('children that were not fetched for a non-list block give a warning', () => {
  const nested = p(rt('outer'));
  nested.has_children = true;
  const h = block('heading_2', [rt('Toggle')]);
  h.has_children = true;
  const { html, warnings } = blocksToHtml([nested, h], opts);
  assert.equal(html, '<p>outer</p><h4>Toggle</h4>');
  assert.deepEqual(warnings, ['content nested under paragraph is not shown', 'content nested under heading_2 is not shown']);
});
