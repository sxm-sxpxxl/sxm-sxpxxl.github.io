import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import { readPage, readOut, textOf, buildWith } from './helpers/site.mjs';

const ORDER = [['about', '/about/', 'About'], ['sxm', '/', 'SXM Tools'], ['etudes', '/etudes/', 'Études'], ['metta', '/metta-corpse/', 'Metta Corpse'], ['contact', '/contact/', 'Contact']];
for (const [tab, path] of ORDER) test(`header on ${path}`, () => {
  const html = readPage(path);
  const tabs = [...html.matchAll(/<a class="tab[^"]*" data-p="(\w+)" href="([^"]+)"/g)].map(m => [m[1], m[2]]);
  assert.deepEqual(tabs, ORDER.map(([t, p]) => [t, p]));
  assert.equal([...html.matchAll(/class="tab on"/g)].length, 1);
  assert.match(html, new RegExp(`class="tab on" data-p="${tab}"`));
  const header = html.match(/<header class="bar">[\s\S]*?<\/header>/)[0];
  assert.match(textOf(header), /persona\s*=\s*sxm-sxpxxl/);
  assert.match(html, /data-p="sxm"[^>]*data-st="done"|data-st="done"[^>]*data-p="sxm"/);
  assert.match(html, /id="snd"[^>]*>sound=<b class="s-on">on<\/b><b class="s-off">off<\/b>/);
});

for (const [tab, path] of ORDER) test(`aria-current="page" marks only the open tab on ${path}`, () => {
  const html = readPage(path);
  const nav = html.match(/<nav class="tabs">[\s\S]*?<\/nav>/)[0];
  const marked = [...nav.matchAll(/<a class="tab[^"]*"([^>]*)>/g)].filter((m) => /aria-current="page"/.test(m[1]));
  assert.equal(marked.length, 1);
  assert.match(marked[0][1], new RegExp(`data-p="${tab}"`));
  assert.match(marked[0][0], /class="tab on"/);
});

test('the header carries the tab effects: the boil filter, the name wrappers, the stroke and the flake canvas', () => {
  const html = readPage('/');
  const header = html.match(/<header class="bar">[\s\S]*?<\/header>/)[0];
  assert.match(header, /<filter id="tabBoil"[^>]*>\s*<feTurbulence id="tabBoilT"[^>]*>\s*<feDisplacementMap/);
  assert.match(header, /<a class="tab[^"]*" data-p="etudes"[^>]*><span class="tt">Études<\/span>/);
  assert.match(header, /<a class="tab[^"]*" data-p="metta"[^>]*><span class="tt">Metta Corpse<\/span>/);
  assert.match(header, /<svg class="t-scrib" aria-hidden="true"[^>]*><path[ />]/);
  assert.match(header, /<canvas id="tabFx" aria-hidden="true"><\/canvas>/);
  assert.match(header, /<span class="tl"><span class="t-o">SXM<\/span> Tools<\/span>/);
});

test('the tab effects styles: the colours of the moods, the boil, the tremor, no motion when reduced', () => {
  const css = readOut('main.css');
  assert.match(css, /\.tt\.boil\s*\{[^}]*filter:\s*url\(#tabBoil\)/);
  assert.match(css, /#tabFx\s*\{[^}]*pointer-events:\s*none/);
  assert.match(css, /@keyframes tabTwitch/);
  assert.match(css, /\.tab\.tw \.tl\s*\{[^}]*animation:\s*tabTwitch/);
  assert.match(css, /\.tt\.shake\s*\{[^}]*animation:\s*mcFilm/);
  assert.match(css, /#9aa0a8/i); assert.match(css, /#e2e5ea/i); assert.match(css, /#8e887f/i); assert.match(css, /#d6d1c8/i);
  assert.match(css, /78%/);
  assert.match(css, /prefers-reduced-motion:\s*reduce\)\s*\{[^}]*\.tt\.boil\s*\{\s*filter:\s*none/);
});

test('the metro line states come from the config', () => {
  const html = readPage('/');
  for (const [p, st] of [['sxm', 'done'], ['etudes', 'wip'], ['metta', 'seed']]) {
    assert.match(html, new RegExp(`<a class="tab[^"]*" data-p="${p}" href="[^"]+" data-st="${st}"`));
  }
});

test('the page sits inside the px shell, after the header', () => {
  const html = readPage('/about/');
  assert.match(html, /<div class="px" id="px">\s*<header class="bar">[\s\S]*<main id="page"[^>]*>[\s\S]*<\/main>\s*(?:<div id="bootlog"[^>]*><\/div>\s*)?<\/div>/);
});

// Zola 0.23 runs on Tera 2, which has no macros: label, badge and link_or_nothing are components (templates/components.html)
test('components: label, badge, link_or_nothing', () => {
  const tpl = `{% extends "base.html" %}{% block content %}
<div class="page on" id="p-about">{{< label nn="01" name="about" />}}{{< badge k="price" v="$19.99" accent={true} />}}{{< badge k="unity" v="6.0+" />}}
[{{< link_or_nothing url="" text="Docs ↗" class="lnk" />}}][{{< link_or_nothing url="https://x.test/a" text="Docs ↗" class="lnk" />}}][{{< link_or_nothing url="/contact/" text="Write" class="lnk" />}}]</div>{% endblock content %}`;
  const out = buildWith({ 'templates/about.html': tpl });
  const html = readFileSync(`${out}/about/index.html`, 'utf8');
  assert.match(html, /<div class="lbl"><b>01<\/b> \/ about<\/div>/);
  assert.match(html, /<span><i>price<\/i><b class="pr">\$19\.99<\/b><\/span>/);
  assert.match(html, /<span><i>unity<\/i><b>6\.0\+<\/b><\/span>/);
  assert.match(html, /\[\]\[<a class="lnk" href="https:\/\/x\.test\/a" target="_blank" rel="noopener">Docs ↗<\/a>\]\[<a class="lnk" href="\/contact\/">Write<\/a>\]/);
});

test('the shell styles carry the selection and drag rules', () => {
  const css = readOut('main.css');
  assert.match(css, /\.bar,\s*\.mnu-ov,\s*\.lbl,\s*\.neon,\s*\.lnk\s*\{[^}]*user-select:\s*none/);
  assert.match(css, /\.lnk\.mail\s*\{[^}]*user-select:\s*text/);
  assert.match(css, /\.px img\s*\{[^}]*-webkit-user-drag:\s*none/);
  assert.match(css, /\.mk-code \.k\s*\{[^}]*animation:\s*blink 1\.1s steps\(1\) infinite/);
  assert.doesNotMatch(css, /data-tsxm|data-tet|data-tmc/);
});

test('app.js is loaded as a module and installs the drag guard', () => {
  assert.match(readPage('/'), /<script type="module" src="\/js\/app\.js"><\/script>/);
  assert.match(readFileSync(new URL('../static/js/app.js', import.meta.url), 'utf8'), /installDragGuard\(document\)/);
});

test('each project tab gets its pair display face, About and Contact keep the shell font', () => {
  const css = readOut('main.css');
  assert.match(css, /\.tab\[data-p="?sxm"?]\s*\{[^}]*--hf:\s*var\(--f-sxm-d\)/);
  assert.match(css, /\.tab\[data-p="?etudes"?]\s*\{[^}]*--hf:\s*var\(--f-et-d\)/);
  assert.match(css, /\.tab\[data-p="?metta"?]\s*\{[^}]*--hf:\s*var\(--f-mc-d\)/);
  assert.match(css, /\.tproj \.tab\s*\{[^}]*font-family:\s*var\(--hf,\s*var\(--f-shell\)\)/);
  assert.doesNotMatch(css, /\.tab\[data-p="?(about|contact)"?]\s*\{[^}]*--hf/);
});

test('the big title, the mono face and the shared utilities are in the shell styles', () => {
  const css = readOut('main.css');
  assert.match(css, /h1\.big\s*\{[^}]*font-weight:\s*900[^}]*font-size:\s*104px[^}]*text-transform:\s*uppercase/);
  assert.match(css, /@media \(max-width:\s*700px\)\s*\{\s*h1\.big\s*\{\s*font-size:\s*52px/);
  assert.match(css, /\.px h1\.big\s*\{[^}]*user-select:\s*none/);
  assert.match(css, /\.mono\s*\{\s*font-family:\s*var\(--f-mono\)|\.mono\s*\{\s*font-family:\s*"JetBrains Mono"/);
  assert.match(css, /\.muted\s*\{[^}]*color/);
  assert.match(css, /\.sr\s*\{[^}]*clip/);
});

test('known issues and faq bodies are hidden only when javascript runs', () => {
  const css = readOut('main.css');
  assert.match(readPage('/'), /<script>document\.documentElement\.classList\.add\('js'\)<\/script>/);
  assert.match(css, /\.js \.ki-d:not\(\.open\)\s*\{[^}]*display:\s*none/);
  assert.doesNotMatch(css, /(^|[}\s,])\.ki-d\s*\{[^}]*display:\s*none/);
});

test('the sound preference class is set before the stylesheet, so the switch reads right from the first paint', () => {
  const html = readPage('/');
  const head = html.match(/<head>([\s\S]*?)<\/head>/)[1];
  const at = head.search(/<script>[^<]*persona-sound[^<]*<\/script>/);
  assert.ok(at >= 0 && at < head.indexOf('<link rel="stylesheet"'));
  const script = head.match(/<script>([^<]*persona-sound[^<]*)<\/script>/)[1];
  assert.match(script, /try\s*\{/);
  assert.match(script, /'off'/);
  assert.match(script, /snd-off/);
  const css = readOut('main.css');
  assert.match(css, /html\.snd-off \.snd \.s-on\s*\{[^}]*display:\s*none/);
  assert.match(css, /\.snd \.s-off\s*\{[^}]*display:\s*none/);
});

test('the inline head script run with stubs: off sets snd-off, anything else and a blocked storage do not', () => {
  const tpl = readFileSync(new URL('../templates/base.html', import.meta.url), 'utf8');
  const src = tpl.match(/<script>(try\{[^<]*persona-sound[^<]*)<\/script>/)[1];
  const run = (localStorage) => {
    const added = [];
    const document = { documentElement: { classList: { add: (c) => added.push(c) } } };
    vm.runInNewContext(src, { document, get localStorage() { return localStorage(); } });
    return added;
  };
  assert.deepEqual(run(() => ({ getItem: () => 'off' })), ['snd-off']);
  assert.deepEqual(run(() => ({ getItem: () => null })), []);
  assert.deepEqual(run(() => ({ getItem: () => 'on' })), []);
  assert.deepEqual(run(() => ({ getItem: () => { throw new Error('private'); } })), []);
  assert.deepEqual(run(() => { throw new Error('SecurityError'); }), []);
});

test('the boot class is set in the head before the stylesheet, on every load, with nothing read from storage', () => {
  const html = readPage('/');
  const head = html.match(/<head>([\s\S]*?)<\/head>/)[1];
  const at = head.search(/<script>[^<]*booting[^<]*<\/script>/);
  assert.ok(at >= 0 && at < head.indexOf('<link rel="stylesheet"'));
  const src = head.match(/<script>([^<]*booting[^<]*)<\/script>/)[1];
  assert.doesNotMatch(src, /Storage/, 'nothing is remembered between loads');
  const run = () => {
    const set = new Set(), timers = [];
    const document = { documentElement: { classList: { add: (c) => set.add(c), remove: (c) => set.delete(c), contains: (c) => set.has(c) } } };
    vm.runInNewContext(src, { document, setTimeout: (fn, ms) => timers.push([fn, ms]) });
    run.last = { set, timers };
    return [...set];
  };
  assert.deepEqual(run(), ['boot'], 'it always adds boot');
  const hist = {};
  vm.runInNewContext(src, { document: { documentElement: { classList: { add() {}, remove() {}, contains: () => false } } }, setTimeout() {}, history: hist });
  assert.equal(hist.scrollRestoration, 'manual', 'a reload does not bring the old scroll back');
  // the fail-safe: if the script never marks the page as booting within 3 s, the page is let through
  run();
  assert.equal(run.last.timers.length, 1);
  assert.equal(run.last.timers[0][1], 3000);
  run.last.timers[0][0]();
  assert.ok(!run.last.set.has('boot'));
  run();
  run.last.set.add('booting');
  run.last.timers[0][0]();
  assert.ok(run.last.set.has('boot'), 'a boot that runs is left alone');
  // a browser without modules never runs app.js, so it must not be left behind the boot screen
  assert.match(head, /<script nomodule>[^<]*classList\.remove\('boot'\)[^<]*<\/script>/);
});

test('the handle in the header is a span the boot types into, the log is in the shell, the text is in the page', () => {
  const html = readPage('/about/');
  assert.match(html, /<span class="b">=<\/span><span id="typed">sxm-sxpxxl<\/span>/);
  assert.match(html, /<\/main>\s*<div id="bootlog" aria-hidden="true"><\/div>\s*<\/div>/);
  const page = html.match(/<main id="page"[^>]*>([\s\S]*?)<\/main>/)[1];
  assert.ok(textOf(page).length > 200, 'the whole text of the tab is in #page without javascript');
  // (aria-hidden is fine: the studio photo of the portrait is decorative, its text is not hidden)
  assert.doesNotMatch(page, /(?<!aria-)\bhidden\b|display:\s*none/);
});

test('app.js starts the boot exactly once', () => {
  const src = readFileSync(new URL('../static/js/app.js', import.meta.url), 'utf8');
  assert.equal([...src.matchAll(/\brunBoot\(/g)].length, 1);
});

test('the tab transitions of the boot are scoped, so the phone menu keeps its own', () => {
  const css = readOut('main.css');
  assert.doesNotMatch(css, /(^|\})\.tab,\.snd\{transition/);
  assert.match(css, /html\.(boot|reveal) \.tab[^{]*\{[^}]*transition:[^}]*opacity \.3s/);
});

test('the background canvas is the first child of the body and fills it, so it spans the whole window; the column has no ground of its own', () => {
  const html = readPage('/about/');
  assert.match(html, /<body[^>]*>\s*<canvas id="bg" aria-hidden="true"><\/canvas>\s*<div class="grain" id="grain" aria-hidden="true"><\/div>\s*<div class="px" id="px">/);
  const css = readOut('main.css');
  assert.match(css, /(^|\})body\s*\{[^}]*position:\s*relative/);
  assert.match(css, /#bg\s*\{[^}]*position:\s*absolute[^}]*inset:\s*0/);
  assert.doesNotMatch(css.match(/(^|\})\.px\s*\{[^}]*\}/)[0], /background/);
});

test('the background canvas waits behind the boot screen and fades in with the page; the scene is not stepped meanwhile', () => {
  const css = readOut('main.css');
  assert.match(css, /html\.js\.boot #bg\s*\{[^}]*opacity:\s*0/);
  assert.match(css, /(^|\})#bg\s*\{[^}]*transition:\s*opacity \.6s/);
  assert.match(css, /prefers-reduced-motion:\s*reduce\)\s*\{[^@]*#bg\s*\{[^}]*transition:\s*none/);
  assert.match(readFileSync('static/js/app.js', 'utf8'), /hidden:\s*\(\) => document\.hidden \|\| document\.documentElement\.classList\.contains\('boot'\)/);
});

test('the boot styles hide the page only under html.js.boot and have a still variant', () => {
  const css = readOut('main.css');
  assert.match(css, /html\.js\.boot #page\s*\{[^}]*opacity:\s*0/);
  assert.match(css, /html\.js\.boot[^{]*\.tab[^{]*\{[^}]*pointer-events:\s*none/);
  assert.match(css, /html\.js\.boot #page[^{]*\{[^}]*pointer-events:\s*none/);
  assert.match(css, /html\.js\.boot \.bar::after\s*\{[^}]*opacity:\s*0/);
  assert.match(css, /#bootlog\s*\{[^}]*top:\s*190px/);
  assert.match(css, /#bootlog \.s\.wait\s*\{[^}]*animation:\s*blWait 1\.1s steps\(1/);
  assert.match(css, /\.tube\s*\{[^}]*animation:\s*tubeOn \.55s/);
  assert.match(css, /html\.reveal #page[^{]*\{[^}]*animation:\s*rise \.6s/);
  assert.match(css, /prefers-reduced-motion:\s*reduce\)\s*\{[^@]*#bootlog/);
  assert.doesNotMatch(css, /(^|\})\s*#page\s*\{[^}]*opacity:\s*0/);
});

test('the switch shows the off word under snd-off and keeps its layout', () => {
  const css = readOut('main.css');
  assert.match(css, /html\.snd-off \.snd \.s-off\s*\{[^}]*display:\s*inline\b/);
  assert.match(css, /\.snd\s*\{[^}]*display:\s*inline-flex/);
  assert.match(css, /\.snd b\s*\{[^}]*width:\s*3ch/);
});

test('the line under the header fades into the background at both ends', () => {
  const css = readOut('main.css');
  assert.match(css, /\.bar\s*\{[^}]*border-bottom:\s*1px solid (?:transparent|rgba\(0,\s*0,\s*0,\s*0\))/);
  assert.match(css, /\.bar::after\s*\{[^}]*bottom:\s*-1px[^}]*height:\s*1px[^}]*linear-gradient\(90deg,\s*(?:transparent|rgba\(0,\s*0,\s*0,\s*0\)),\s*var\(--line\) 14%,\s*var\(--line\) 86%,\s*(?:transparent|rgba\(0,\s*0,\s*0,\s*0\))\)/);
  assert.match(css, /\.bar::after\s*\{[^}]*pointer-events:\s*none/);
});

test('the head links the site icons: svg, 32 px ico and the apple touch icon', () => {
  for (const path of ['/', '/about/', '/etudes/', '/metta-corpse/', '/contact/']) {
    const head = readPage(path).match(/<head>[\s\S]*?<\/head>/)[0];
    assert.match(head, /<link rel="icon" href="\/favicon\.svg" type="image\/svg\+xml">/);
    assert.match(head, /<link rel="icon" href="\/favicon\.ico" sizes="32x32">/);
    assert.match(head, /<link rel="apple-touch-icon" href="\/apple-touch-icon\.png">/);
  }
});

test('the icon files are built with the right sizes', () => {
  const ico = readFileSync(new URL('../.test-public/favicon.ico', import.meta.url));
  assert.equal(ico.readUInt16LE(0), 0);
  assert.equal(ico.readUInt16LE(2), 1);
  assert.ok(ico.readUInt16LE(4) >= 1);
  assert.equal(ico[6] || 256, 32);
  assert.equal(ico[7] || 256, 32);
  const png = readFileSync(new URL('../.test-public/apple-touch-icon.png', import.meta.url));
  assert.equal(png.subarray(1, 4).toString(), 'PNG');
  assert.equal(png.readUInt32BE(16), 180);
  assert.equal(png.readUInt32BE(20), 180);
  assert.equal(png[25], 2, 'RGB colour type: no alpha channel');
});

test('the svg icon has no external references, fonts or text', () => {
  const svg = readOut('favicon.svg');
  assert.match(svg, /^<svg [^>]*viewBox="0 0 32 32"/);
  assert.doesNotMatch(svg, /https?:\/\/(?!www\.w3\.org\/2000\/svg)/);
  assert.doesNotMatch(svg, /<text|<tspan|font|<image|xlink:href|href=|url\(|<style|<script/i);
});

test('a tap on a phone does not flash the browser highlight: the site answers touches itself', async () => {
  const { readOut } = await import('./helpers/site.mjs');
  const css = readOut('main.css');
  const html = [...css.matchAll(/(?:^|[}\s])html\s*\{([^}]*)\}/g)].map((m) => m[1]).join(';');
  assert.match(html, /-webkit-tap-highlight-color:\s*(transparent|rgba\(0,\s*0,\s*0,\s*0\))/);
});
