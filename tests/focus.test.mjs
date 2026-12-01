import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readOut } from './helpers/site.mjs';

// every `selectors { body }` of the built stylesheet, media queries flattened
const rules = (css) => [...css.matchAll(/([^{}]+)\{([^{}]*)\}/g)].map(([, sel, body]) => ({ sel: sel.trim(), body }));

test('keyboard focus looks like hover: the row, the tabs and every control share the hover rule', () => {
  const all = rules(readOut('main.css'));
  const pair = (part) => all.find((r) => r.sel.includes(part) && /:hover/.test(r.sel) && /:focus-visible/.test(r.sel));
  for (const part of ['.tab', '.neon', '.lnk', '.cf-seg span', '.snd', '.ki-sec summary', '.ki-anchor', '.ki-r', '.cr-more'])
    assert.ok(pair(part), `${part}: no rule holds both :hover and :focus-visible`);
});

test('no element draws a solid frame on keyboard focus', () => {
  const all = rules(readOut('main.css'));
  for (const r of all.filter((x) => /:focus-visible/.test(x.sel) && x.sel !== ':focus-visible'))
    assert.doesNotMatch(r.body, /outline:\s*[^;]*solid/, `${r.sel} still draws a frame`);
  assert.ok(!all.some((r) => /^\.ki-r:focus-visible$/.test(r.sel) && /outline:\s*[^;]*solid/.test(r.body)));
});

test('the safety net frames what no rule styles, and the specific rules switch the outline off', () => {
  const all = rules(readOut('main.css'));
  const net = all.find((r) => r.sel === ':focus-visible');
  assert.ok(net, 'no plain :focus-visible rule');
  assert.match(net.body, /outline:\s*1px solid color-mix\(in srgb,\s*var\(--ink\) 35%,\s*(?:transparent|rgba\(0,\s*0,\s*0,\s*0\))\)/);
  assert.match(net.body, /outline-offset:\s*3px/);
  const at = (r) => all.indexOf(r);
  for (const part of ['.tab:focus-visible', '.neon', '.lnk:focus-visible', '.cf-seg span', '.snd:focus-visible', '.ki-r:focus-visible', '.ki-anchor:focus-visible']) {
    const r = all.find((x) => x.sel.includes(part) && /:focus-visible/.test(x.sel) && /outline:\s*none/.test(x.body));
    assert.ok(r, `${part}: no outline: none on focus`);
    assert.ok(at(r) > at(net), `${part}: the safety net comes after it`);
  }
  assert.ok(all.some((r) => r.sel.includes('[tabindex="-1"]:focus-visible') && /outline:\s*none/.test(r.body)), 'script-focused containers stay without a ring');
});

test('a disabled button gets no focus glow', () => {
  const all = rules(readOut('main.css'));
  const glow = all.find((r) => r.sel.includes('.neon') && /:focus-visible/.test(r.sel) && /box-shadow/.test(r.body));
  assert.ok(glow && /:not\(:disabled\)/.test(glow.sel));
});
