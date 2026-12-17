import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readPage, readOut, textOf } from './helpers/site.mjs';
import { formState } from '../static/js/contact/form-state.js';

test('Contact page: lead, switch, form and the email', () => {
  const html = readPage('/contact/'), t = textOf(html);
  assert.ok(t.includes('Found a bug, have a question or an idea? Write to me — one form for all of it.'));
  assert.match(html, /href="mailto:sxm\.sxpxxl\.dev@gmail\.com"/);
  assert.match(html, /<select[^>]*id="cfPkg"[\s\S]*0\.9\.14[\s\S]*latest/);
  assert.match(html, /placeholder="e\.g\. 6000\.0\.84f1"/); 
  assert.ok(t.includes('png, jpg, txt · up to 5 MB'));
});

test('Contact page: the form is anonymous and sends through the Worker', () => {
  const html = readPage('/contact/'), t = textOf(html).replace(/ \./g, '.'); // tags read as spaces
  for (const s of ['cfMail', 'you@example.com', 'Without an email', 'or skip the form']) assert.ok(!html.includes(s), s);
  for (const s of ['No personal details, please — the form is anonymous.', 'Want a reply? Email me at sxm.sxpxxl.dev@gmail.com', 'If you need a reply, email me at sxm.sxpxxl.dev@gmail.com.']) assert.ok(t.includes(s), s);
  for (const s of ['id="cfTs"', 'id="cfSendErr"', 'data-endpoint="https://persona.sxm-sxpxxl.workers.dev/form"', 'data-sitekey="0x4AAAAAAGxMm69k4QjuJBsB"']) assert.ok(html.includes(s), s);
  assert.doesNotMatch(html.match(/<input[^>]*id="cfFile"[^>]*>/)[0], /\shidden/);
  assert.equal((html.match(/class="lnk mail"/g) || []).length, 2);
  assert.equal((html.match(/class="cf-mail"/g) || []).length, 2);
});

test('Contact page: the first render says what the script says for a bug', () => {
  const html = readPage('/contact/'), t = textOf(html), bug = formState('bug');
  assert.ok(t.includes(bug.label)); assert.ok(t.includes(bug.hint));
  assert.ok(html.includes('placeholder="The tooltip disappears when I hover the last point.&#10;&#10;1. Add a LineChart in UI Builder&#10;2. Hover the last point…"'));
  assert.ok(t.includes("Write a few words here — I can't help without them."));
  for (const s of ['type', 'Bug', 'Question', 'Suggestion', 'optional', 'Send →', 'package version']) assert.ok(t.includes(s), s);
});

test('Contact page: the switch, the data for the script and the attachment limits', () => {
  const html = readPage('/contact/');
  assert.match(html, /<span[^>]*data-p="ui-line-chart"[^>]*>UI Line Chart<\/span>/);
  assert.match(html, /<span[^>]*data-p="ui-factory"[^>]*>UI Factory<\/span>/);
  const data = JSON.parse(html.match(/<script type="application\/json" id="contact-data">([\s\S]*?)<\/script>/)[1]);
  assert.deepEqual(data.map((p) => p.key), ['ui-line-chart', 'ui-factory']);
  assert.equal(data[1].name, 'UI Factory'); assert.deepEqual(data[0].versions.slice(0, 2), ['0.9.14', '0.9.13']);
  assert.match(html, /accept="\.png,\.jpg,\.jpeg,\.txt,\.log"/);
  assert.ok(!textOf(html).includes('.log'));
  assert.match(html, /href="#ki"/);
  assert.doesNotMatch(html, /data-dd=|data-keys=/);
});

test('Contact page: the address copies itself, no «copy» after it; it and what copying says never break apart', () => {
  const html = readPage('/contact/');
  // without a script the address stays a mailto link; the script makes a click copy it and say so in .cf-said
  assert.match(html, /<span class="cf-mail"><a class="lnk mail" href="mailto:sxm\.sxpxxl\.dev@gmail\.com">sxm\.sxpxxl\.dev@gmail\.com<\/a><span class="cf-said" aria-live="polite"><\/span><\/span>/);
  assert.doesNotMatch(html, /cf-copy|>copy</);
  const css = readOut('main.css');
  assert.match(css, /\.cf-mail\s*\{\s*white-space:\s*nowrap/);
  // «copied ✓» / «press Ctrl+C» takes no room in the line (it sits over it, right after the address), so the line
  // neither jumps under Send when it shows nor wraps earlier than with the address alone; where the form's row has no
  // room for it on the right, the script puts it under the address, flush with its right end (.under)
  const said = css.match(/\.cf-said\s*\{([^}]*)\}/)?.[1] ?? '';
  for (const p of [/font:\s*500 12\.5px var\(--f-mono\)/, /position:\s*absolute/, /left:\s*100%/, /margin-left:\s*12px/, /white-space:\s*nowrap/]) assert.match(said, p);
  assert.match(css, /\.cf-mail\s*\{[^}]*position:\s*relative/);
  const under = css.match(/\.cf-said\.under\s*\{([^}]*)\}/)?.[1] ?? '';
  for (const p of [/left:\s*auto/, /right:\s*0/, /top:\s*100%/, /margin-left:\s*0/]) assert.match(under, p);
  assert.match(css, /\.cf-said\.ok\s*\{[^}]*color:\s*var\(--ok\)/);
  assert.doesNotMatch(css, /\.cf-copy/);
  assert.match(css, /max-width:\s*700px\)\s*\{[^@]*?\.cf-2\s*\{\s*grid-template-columns:\s*1fr\s*\}/);
  assert.match(css, /appearance:\s*base-select/);
  assert.doesNotMatch(css, /@container/);
});

test('known issues and FAQ are all in the page, with anchors and statuses', () => {
  const html = readPage('/contact/'), t = textOf(html);
  assert.match(html, /id="ki-1-tooltip-flickers-at-the-chart-edge"/); assert.match(html, /id="faq-1-/);
  assert.ok(t.includes('Check here first — your problem may already have a workaround. Click an issue for details.'));
  assert.ok(t.includes('Click one for the answer.'));
  assert.match(html, /class="st investigating">Investigating/); assert.match(html, /class="st wontfix">Won(?:'|&#39;)t fix/);
  assert.ok(t.includes('affects') && t.includes('0.9.12 – 0.9.14') && t.includes('planned for 0.9.15'));
  assert.ok(t.includes('Nothing here for this product.') && t.includes('No questions for this product yet.'));
});

test('known issues and FAQ: sections, sample records and the phone rules', () => {
  const html = readPage('/contact/'), t = textOf(html);
  assert.match(html, /id="ki"/); assert.match(html, /id="faq"/);
  assert.match(html, /id="ki-3-no-support-for-unity-2021"[^>]*data-prod="ui-factory"|data-prod="ui-factory"[^>]*id="ki-3-no-support-for-unity-2021"/);
  assert.equal((html.match(/class="ki-r[ "]/g) || []).length, 8);
  assert.ok(t.includes('not fixed (3)') && t.includes('fixed (1)'));
  assert.match(html, /Known issues in <b class="cur-prod">UI Line Chart<\/b>\. Check here first/);
  assert.match(html, /Questions people ask most about <b class="cur-prod">UI Line Chart<\/b>\. Click one/);
  const css = readOut('main.css');
  assert.doesNotMatch(css, /@container/);
  assert.match(css, /\.st\.investigating/); assert.match(css, /\.st\.wontfix/);
  assert.match(css, /@media[^{]*max-width:\s*700px[^{]*\{[\s\S]*\.ki-body pre/);
});

test('known issues and FAQ: an open record is one piece, with a branch growing from its minus', () => {
  const css = readOut('main.css');
  const rule = (sel) => css.match(new RegExp(`${sel}\\s*\\{([^}]*)\\}`))?.[1] ?? '';
  // no line between the title and what opened under it, only after the record
  // the script moves the title's padding and line with the fold, so nothing pins 6 px while it folds
  const title = rule(String.raw`\.ki-r\.open td`);
  assert.match(title, /border-bottom-color:\s*(?:transparent|rgba\(0,\s*0,\s*0,\s*0\))/); assert.match(title, /padding-bottom:\s*6px/);
  assert.doesNotMatch(css, /\.folding[^{}]*td\s*\{[^}]*padding-bottom:\s*6px/);
  // the paddings live on the fold, which moves; the cell has none
  assert.match(rule(String.raw`\.ki \.ki-d\s*>\s*td`), /padding:\s*0/);
  assert.match(rule(String.raw`\.ki-fold`), /padding:\s*4px 10px 22px 26px/);
  assert.match(rule(String.raw`\.ki-fold`), /box-sizing:\s*border-box/);
  assert.match(rule(String.raw`\.ki-d:is\(\.open,\s*\.folding\) \.ki-fold`), /padding-top:\s*8px/);
  // the branch: 1 px of #4f5159 at the middle of the sign. Its top grows from 25 px down over the row border with the
  // minus; its bottom is the fold's, down to 22 px above the record's end, and grows with the body
  const top = rule(String.raw`\.ki-r td:first-child::after`), below = rule(String.raw`\.ki-d:is\(\.open,\s*\.folding\) \.ki-fold::before`);
  for (const p of [/left:\s*11\.5px/, /top:\s*25px/, /bottom:\s*-1px/, /width:\s*1px/, /background:\s*#4f5159/, /transform:\s*scaleY\(0\)/, /transform-origin:\s*(?:top|50% 0|center top)/, /transition:[^;]*transform \.15s/]) assert.match(top, p);
  assert.match(rule(String.raw`\.ki-r\.open td:first-child::after`), /transform:\s*scaleY\(1\)|transform:\s*none/);
  assert.match(rule(String.raw`\.ki-r td:first-child`), /position:\s*relative/);
  for (const p of [/left:\s*11\.5px/, /top:\s*0/, /bottom:\s*22px/, /width:\s*1px/, /background:\s*#4f5159/]) assert.match(below, p);
  assert.match(rule(String.raw`\.ki-fold`), /position:\s*relative/);
  // the sign is drawn, not typed: a 7 × 1 and a 1 × 7 bar of currentColor; open, the top half of the upright leaves
  const sign = rule(String.raw`\.ki-r td:first-child::before`);
  assert.match(sign, /content:\s*(?:""|'')/);
  assert.doesNotMatch(css, /\.ki-r[^{}]*::before\s*\{[^}]*content:\s*["'](?:\+|−|\\2212)["']/);
  assert.match(sign, /currentcolor/i);
  assert.match(sign, /7px 1px/); assert.match(sign, /1px 7px/);
  assert.match(sign, /transition:\s*color \.15s[^;]*background-size \.15s/);
  assert.match(rule(String.raw`\.ki-r\.open td:first-child::before`), /1px 4px/);
  // with reduced motion the sign changes at once and the top of the branch fades with the body (.25 s)
  assert.match(css, /prefers-reduced-motion:\s*reduce\)\s*\{\s*\.ki-r td:first-child::before\s*\{\s*transition:\s*color \.15s\s*;?\s*\}\s*\.ki-r td:first-child::after\s*\{\s*transform:\s*scaleY\(1\)\s*;\s*opacity:\s*0\s*;\s*transition:\s*opacity \.25s\s*,\s*background-color \.15s\s*;?\s*\}\s*\.ki-r\.open td:first-child::after\s*\{\s*opacity:\s*1\s*;?\s*\}/);
  // a folding body is still on screen, and that rule comes after the one that hides closed bodies
  const hide = css.search(/\.js \.ki-d:not\(\.open\)\s*\{/), folding = css.search(/\.js \.ki-d\.folding\s*\{[^}]*display:\s*table-row/);
  assert.ok(hide >= 0 && folding > hide, '.js .ki-d.folding after .js .ki-d:not(.open)');
  assert.ok(css.search(/\.ki-r\.hide\s*,\s*\.ki-r\.hide\s*\+\s*\.ki-d\s*\{/) > folding, 'a hidden product still wins');
  // it lights up with the minus, in the same .15 s, when the title is hovered or focused, never from the open part
  assert.match(rule(String.raw`\.ki-r td:first-child::before`), /transition:\s*color \.15s/);
  // a long title wraps under itself, not under the sign, so the branch never runs through its words (a hanging indent)
  const cell = rule(String.raw`\.ki-r td:first-child`);
  assert.match(cell, /padding-left:\s*26px/); assert.match(cell, /text-indent:\s*-18px/);
  assert.match(rule(String.raw`\.ki-r td small`), /text-indent:\s*0/);
  assert.match(rule(String.raw`\.ki-r td:first-child::before`), /text-indent:\s*0/); // the sign itself stays in its 18 px
  assert.match(css, /\.ki-r\.open:hover td:first-child::after\s*,\s*\.ki-r\.open:hover\s*\+\s*\.ki-d \.ki-fold::before\s*,\s*\.ki-r\.open:focus-visible td:first-child::after\s*,\s*\.ki-r\.open:focus-visible\s*\+\s*\.ki-d \.ki-fold::before\s*\{[^}]*background:\s*var\(--ink\)/);
  assert.match(rule(String.raw`\.ki-d:is\(\.open,\s*\.folding\) \.ki-fold::before`), /transition:\s*background \.15s/);
  // the record's body is wrapped in the fold that moves
  const html = readPage('/contact/');
  assert.equal((html.match(/<tr class="ki-d"><td[^>]*><div class="ki-fold"><div class="ki-body">/g) || []).length, 8);
  assert.doesNotMatch(css, /\.ki-d[^{},]*:hover/);
});

test('a send button that cannot send looks inactive', () => {
  const css = readOut('main.css');
  const rule = (re) => (css.match(re) || [''])[0];
  const dis = rule(/\.neon:disabled[^{]*\{[^}]*\}/);
  assert.match(dis, /cursor:\s*default/);
  assert.match(dis, /var\(--mute\)/);
  assert.doesNotMatch(dis, /box-shadow:\s*0 0/);
  assert.match(css, /\.neon:hover:not\(:disabled\)|\.neon:not\(:disabled\):hover/);
  assert.doesNotMatch(css, /(^|[}\s,])\.neon:hover\s*[,{]/);
});

test('links in known issue bodies look like the site links', () => {
  const css = readOut('main.css');
  const m = css.match(/\.ki-body a\s*\{[^}]*\}/);
  assert.ok(m, '.ki-body a rule');
  assert.match(m[0], /border-bottom:\s*1px solid var\(--uline\)/);
  assert.match(m[0], /text-decoration:\s*none/);
  assert.match(css, /\.ki-body a:hover(?:,\.ki-body a:focus-visible)?\s*\{[^}]*border-(bottom-)?color:\s*var\(--ink\)/);
});

test('collapsed known issue sections stand together like one list', () => {
  const css = readOut('main.css');
  assert.match(css, /\.ki-unfixed\{[^}]*margin:0 0 20px/);
  assert.match(css, /\.ki-unfixed:not\(\[open\]\)\{[^}]*margin-bottom:4px/);
});

test('empty known issues and faq lists are one line: no not-fixed section, no table header', async () => {
  const { buildWith } = await import('./helpers/site.mjs');
  const { readFileSync } = await import('node:fs');
  const { join } = await import('node:path');
  const out = buildWith({ 'data/known-issues.json': '{ "items": [] }', 'data/faq.json': '{ "items": [] }' });
  const html = readFileSync(join(out, 'contact', 'index.html'), 'utf8');
  assert.doesNotMatch(html, /not fixed \(/);
  assert.doesNotMatch(html, /<th>(Issue|Question)<\/th>/);
  assert.match(html, /<div class="muted ki-none" id="kiNone">Nothing here for this product\.<\/div>/);
  assert.match(html, /<div class="muted ki-none" id="faqNone">No questions for this product yet\.<\/div>/);
});

test('with records the lines are hidden and the sections and headers stay', () => {
  const html = readPage('/contact');
  assert.match(html, /<div class="muted ki-none" id="kiNone" hidden>/);
  assert.match(html, /not fixed \(\d+\)/);
  assert.match(html, /<th>Question<\/th>/);
});

test('the empty-list line looks like the section summaries', () => {
  const css = readOut('main.css');
  assert.match(css, /\.ki-none\{[^}]*font:400 12\.5px var\(--f-mono\)[^}]*color:var\(--mute\)[^}]*padding:10px 8px[^}]*margin:6px -8px 0/);
  assert.match(css, /\.ki-none::before\{[^}]*content:"— "/);
  assert.match(css, /\.ki-none[^{]*\{[^}]*user-select:none/);
});

test('only fixed records: no empty line at all, the fixed section stays', async () => {
  const { buildWith } = await import('./helpers/site.mjs');
  const { readFileSync } = await import('node:fs');
  const { join } = await import('node:path');
  const item = { id: 1, slug: 'a', product: 'ui-line-chart', title: 'A', line: 'l', version: '1.0', status: 'fixed', body_html: '<p>x</p>', affects: 'all versions', reported: '2026-01-01', fix: 'in 1.0' };
  const out = buildWith({ 'data/known-issues.json': JSON.stringify({ items: [item] }) });
  const html = readFileSync(join(out, 'contact', 'index.html'), 'utf8');
  assert.doesNotMatch(html, /No open issues/);
  assert.match(html, /<div class="muted ki-none" id="kiNone" hidden>Nothing here for this product\.<\/div>/);
  assert.match(html, /fixed \(1\)/);
  assert.doesNotMatch(html, /not fixed \(/);
});

test('an open known issues section indents its table and grows a branch from its sign', () => {
  const css = readOut('main.css');
  assert.match(css, /\.ki-sec\[open\] table\.ki\{[^}]*margin-left:10px[^}]*width:calc\(100% - 10px\)/);
  assert.match(css, /\.ki-sec\[open\]\{[^}]*position:relative/);
  assert.match(css, /\.ki-sec\[open\]::after\{[^}]*left:3\.3px[^}]*top:20\.2px[^}]*bottom:0[^}]*width:1px[^}]*background:#4f5159/);
  assert.match(css, /\.ki-sec\[open\]:has\(> ?summary:hover\)::after,\.ki-sec\[open\]:has\(> ?summary:focus-visible\)::after\{[^}]*background:var\(--ink\)/);
});

test('Contact page: after sending, the done block offers to write another message', () => {
  const html = readPage('/contact/');
  const done = html.match(/<div class="cf-done" id="cfDone">([\s\S]*?)<\/div>\s*<\/div>/)[1];
  assert.match(done, /<\/p>\s*<button class="lnk cf-again" id="cfAgain" type="button">write another one<\/button>/);
});
