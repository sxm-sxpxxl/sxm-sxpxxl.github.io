import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readPage, readOut, textOf } from './helpers/site.mjs';
import { formState } from '../static/js/contact/form-state.js';

test('Contact page: lead, switch, form and the email', () => {
  const html = readPage('/contact/'), t = textOf(html);
  assert.ok(t.includes('Found a bug, have a question or an idea? Write to me — one form for all of it.'));
  assert.ok(t.includes('or skip the form and email me at sxm.sxpxxl.dev@gmail.com'));
  assert.match(html, /href="mailto:sxm\.sxpxxl\.dev@gmail\.com"/);
  assert.match(html, /<select[^>]*id="cfPkg"[\s\S]*0\.9\.14[\s\S]*latest/);
  assert.match(html, /placeholder="e\.g\. 6000\.0\.84f1"/); assert.match(html, /placeholder="you@example\.com"/);
  assert.ok(t.includes('png, jpg, txt · up to 5 MB'));
});

test('Contact page: the first render says what the script says for a bug', () => {
  const html = readPage('/contact/'), t = textOf(html), bug = formState('bug');
  assert.ok(t.includes(bug.label)); assert.ok(t.includes(bug.hint)); assert.ok(t.includes(bug.note));
  assert.ok(html.includes('placeholder="The tooltip disappears when I hover the last point.&#10;&#10;1. Add a LineChart in UI Builder&#10;2. Hover the last point…"'));
  assert.ok(t.includes("Write a few words here — I can't help without them."));
  for (const s of ['type', 'Bug', 'Question', 'Suggestion', 'optional', 'Send →', 'copy', 'package version']) assert.ok(t.includes(s), s);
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

test('Contact page: the email and copy never break apart; the phone rule is a media query', () => {
  const html = readPage('/contact/');
  assert.match(html, /<span class="cf-mail"><a class="lnk mail" href="mailto:sxm\.sxpxxl\.dev@gmail\.com">[^<]*<\/a><span class="cf-copy" role="button" tabindex="0">copy<\/span><\/span>/);
  const css = readOut('main.css');
  assert.match(css, /\.cf-mail\s*\{\s*white-space:\s*nowrap/);
  assert.match(css, /max-width:\s*700px\)\s*\{[^@]*?\.cf-2\s*\{\s*grid-template-columns:\s*1fr\s*\}/);
  assert.match(css, /appearance:\s*base-select/);
  assert.doesNotMatch(css, /@container/);
});
