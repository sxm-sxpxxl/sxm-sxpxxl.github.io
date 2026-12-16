import { test } from 'node:test';
import assert from 'node:assert/strict';
import { shouldBoot, beforeLogin, afterLogin, stillBoot, OPEN_PATH, runBoot } from '../static/js/boot.js';
import { fakeTimers } from './helpers/fake-audio.mjs';

const TABS = [['about', 'about'], ['sxm', 'sxm-tools'], ['etudes', 'études'], ['metta', 'metta-corpse'], ['contact', 'contact']]
  .map(([p, name]) => ({ p, name }));
const lo = () => 0, hi = () => 1, mid = () => 0.5;

// what a list of events writes into the log: the lines as `key  value status`
function render(events) {
  const lines = [], by = {};
  for (const e of events) {
    if (e.kind === 'line') { by[e.key] = { key: e.key, v: '', s: '', cls: '' }; lines.push(by[e.key]); }
    else if (e.kind === 'add' && by[e.line]) by[e.line].v += e.text;
    else if (e.kind === 'status' && by[e.line]) { by[e.line].s = e.text; by[e.line].cls = e.cls || ''; }
  }
  return lines;
}
const text = (l) => `${l.key}  ${l.v}${l.s}`.trimEnd();
const kinds = (ev, kind) => ev.filter((e) => e.kind === kind);
const sorted = (ev) => ev.every((e, i) => i === 0 || e.at >= ev[i - 1].at);

test('shouldBoot: once per visit, and only with javascript', () => {
  assert.equal(shouldBoot({ booted: false, js: true }), true);
  assert.equal(shouldBoot({ booted: true, js: true }), false);
  assert.equal(shouldBoot({ booted: false, js: false }), false);
});

test('beforeLogin: the handle is typed from 500 ms, 60-130 ms a letter, then the session line and the login prompt', () => {
  for (const [rnd, step] of [[lo, 60], [hi, 130]]) {
    const ev = beforeLogin(rnd);
    assert.ok(sorted(ev));
    const typed = kinds(ev, 'type');
    assert.equal(typed.length, 'sxm-sxpxxl'.length);
    assert.equal(typed[0].at, 500);
    assert.equal(typed[0].text, 's');
    assert.equal(typed.at(-1).text, 'sxm-sxpxxl');
    typed.forEach((e, i) => { if (i) assert.ok(Math.abs(e.at - typed[i - 1].at - step) < 1e-9); });
    const session = ev.find((e) => e.kind === 'line' && e.key === 'session');
    assert.equal(session.at, typed.at(-1).at + step + 250);
    const ok = ev.find((e) => e.kind === 'status' && e.line === 'session' && e.cls === 'ok');
    assert.equal(ok.at - session.at, 450);
    assert.equal(ok.text, ' ok');
    const [s, l] = render(ev);
    assert.equal(text(s), 'session  connecting as sxm-sxpxxl ok');
    assert.equal(l.key, 'login');
    assert.equal(l.s, 'click or press any key');
    assert.equal(l.cls, 'wait');
    assert.equal(kinds(ev, 'play').length + kinds(ev, 'crackle').length, 0, 'silent: nothing can play before a gesture');
  }
});

test('beforeLogin without the prompt (sound off) has no login line', () => {
  const ev = beforeLogin(mid, { prompt: false });
  assert.deepEqual(render(ev).map((l) => l.key), ['session']);
  assert.equal(kinds(ev, 'gate').length, 1);
});

test('afterLogin, heard: eight dots with key ticks, ok with the tab sound', () => {
  for (const [rnd, gap, rate] of [[lo, 55, 0.92], [hi, 95, 1.08]]) {
    const ev = afterLogin({ heard: true, wanted: true, tabs: TABS, open: 'sxm', rnd });
    assert.ok(sorted(ev));
    const dots = ev.filter((e) => e.kind === 'add' && e.line === 'login');
    assert.equal(dots.length, 8);
    assert.ok(dots.every((e) => e.text === '•'));
    dots.forEach((e, i) => assert.ok(Math.abs(e.at - (i ? dots[i - 1].at : 0) - gap) < 1e-9));
    const clicks = ev.filter((e) => e.kind === 'play' && e.name === 'ui-click' && e.gain === 0.22);
    assert.equal(clicks.length, 8);
    clicks.forEach((c, i) => { assert.equal(c.at, dots[i].at); assert.ok(Math.abs(c.rate - rate) < 1e-9); });
    const ok = ev.find((e) => e.kind === 'status' && e.line === 'login' && e.cls === 'ok');
    assert.equal(ok.text, ' ok');
    assert.ok(ok.at > dots.at(-1).at);
    assert.ok(ev.some((e) => e.kind === 'play' && e.name === 'ui-tab' && e.gain === 0.3 && e.at === ok.at));
  }
});

test('afterLogin, heard: the tabs line, the sound line, open and the reveal', () => {
  const ev = afterLogin({ heard: true, wanted: true, tabs: TABS, open: 'sxm', rnd: mid });
  const lines = render([...beforeLogin(mid), ...ev]).slice(1);
  assert.equal(text(lines[0]), 'login  •••••••• ok');
  assert.equal(text(lines[1]), 'tabs  about · sxm-tools · études · metta-corpse · contact ok');
  assert.equal(text(lines[2]), 'sound  on  ok');
  assert.equal(text(lines[3]), 'open  /sxm-tools ok');
  assert.equal(lines.length, 4);
  // tabs: 110 ms apart, in the order of the header, each lit
  const tubes = kinds(ev, 'tube').filter((e) => e.target !== 'snd');
  assert.deepEqual(tubes.map((e) => e.target), ['about', 'sxm', 'etudes', 'metta', 'contact']);
  tubes.forEach((e, i) => { if (i) assert.ok(Math.abs(e.at - tubes[i - 1].at - 110) < 1e-9); });
  // the neon tabs crackle, the plain ones tick low
  const at = (t) => tubes.find((e) => e.target === t).at;
  for (const t of ['sxm', 'etudes', 'metta']) assert.ok(ev.some((e) => e.kind === 'crackle' && e.at === at(t) && e.direct === true), t);
  assert.equal(kinds(ev, 'crackle').length, 3);
  for (const t of ['about', 'contact']) assert.ok(ev.some((e) => e.kind === 'play' && e.name === 'ui-click' && e.gain === 0.16 && e.at === at(t)), t);
  const tabsOk = ev.find((e) => e.kind === 'status' && e.line === 'tabs');
  assert.ok(ev.some((e) => e.kind === 'play' && e.name === 'ui-tab' && e.gain === 0.26 && e.at === tabsOk.at));
  // the sound line
  const sndOk = ev.find((e) => e.kind === 'status' && e.line === 'sound');
  assert.ok(ev.some((e) => e.kind === 'play' && e.name === 'ui-click' && e.gain === 0.2 && e.rate === 1.15 && e.at === sndOk.at));
  assert.ok(ev.some((e) => e.kind === 'tube' && e.target === 'snd'));
  // open: the theme comes in on the line, the tab sound on its ok, then the reveal
  const open = ev.find((e) => e.kind === 'line' && e.key === 'open');
  const rel = ev.find((e) => e.kind === 'release');
  assert.equal(rel.at, open.at);
  const openOk = ev.find((e) => e.kind === 'status' && e.line === 'open' && e.cls === 'ok');
  assert.ok(openOk.at > rel.at);
  assert.ok(ev.some((e) => e.kind === 'play' && e.name === 'ui-tab' && e.gain === 0.3 && e.at === openOk.at));
  const reveal = ev.at(-1);
  assert.equal(reveal.kind, 'reveal');
  assert.ok(reveal.at > openOk.at);
  // every sound goes straight to the output
  assert.ok(kinds(ev, 'play').every((e) => e.direct === true));
  // the pitch range of the plain tabs' ticks
  for (const [rnd, r] of [[lo, 0.84], [hi, 0.94]]) {
    const t = afterLogin({ heard: true, wanted: true, tabs: TABS, open: 'sxm', rnd }).find((e) => e.kind === 'play' && e.gain === 0.16);
    assert.ok(Math.abs(t.rate - r) < 1e-9);
  }
});

test('afterLogin with a direct link opens that tab', () => {
  const ev = afterLogin({ heard: true, wanted: true, tabs: TABS, open: 'metta', rnd: mid });
  assert.equal(text(render(ev).find((l) => l.key === 'open')), 'open  /metta-corpse ok');
  assert.equal(ev.at(-1).open, 'metta');
  assert.deepEqual(OPEN_PATH, { about: '/about', sxm: '/sxm-tools', etudes: '/études', metta: '/metta-corpse', contact: '/contact' });
});

test('afterLogin with sound off: no sounds, the sound line says how to turn it on', () => {
  const ev = afterLogin({ heard: false, wanted: false, tabs: TABS, open: 'sxm', rnd: mid });
  assert.equal(kinds(ev, 'play').length + kinds(ev, 'crackle').length, 0);
  assert.ok(!ev.some((e) => e.line === 'login'), 'no password for someone who was not asked');
  assert.equal(ev[0].kind, 'line', 'no waiting');
  const s = render(ev).find((l) => l.key === 'sound');
  assert.equal(s.v, 'off');
  assert.equal(s.s, '  click sound=off to turn it on');
  assert.equal(s.cls, 'hint');
  assert.equal(ev.at(-1).kind, 'reveal');
});

test('afterLogin when sound is wanted but was not heard: silent, the hint says it plays from the first click', () => {
  const ev = afterLogin({ heard: false, wanted: true, tabs: TABS, open: 'sxm', rnd: mid });
  assert.equal(kinds(ev, 'play').length + kinds(ev, 'crackle').length, 0);
  const s = render(ev).find((l) => l.key === 'sound');
  assert.equal(s.v, 'on');
  assert.equal(s.s, '  plays from your first click · sound=on turns it off');
  assert.equal(s.cls, 'hint');
  assert.equal(kinds(ev, 'release').length, 1, 'the theme is let go all the same');
});

test('stillBoot: everything stands at once; after the login the dots come whole, one tab sound, the page opens', () => {
  const { before, after } = stillBoot({ heard: true, wanted: true, tabs: TABS, open: 'sxm' });
  assert.ok(before.every((e) => e.at === 0) && after.every((e) => e.at === 0));
  assert.equal(before.find((e) => e.kind === 'type').text, 'sxm-sxpxxl');
  const [s, l] = render(before);
  assert.equal(text(s), 'session  connecting as sxm-sxpxxl ok');
  assert.equal(l.s, 'click or press any key');
  assert.equal(l.cls, 'hint');
  const dots = render([...before, ...after])[1];
  assert.equal(dots.v, '••••••••');
  assert.equal(dots.s, '  ok');
  const plays = kinds(after, 'play');
  assert.equal(plays.length, 1);
  assert.equal(plays[0].name, 'ui-tab');
  assert.equal(plays[0].direct, true);
  assert.equal(after.at(-1).kind, 'reveal');
  assert.equal(kinds(after, 'release').length, 1);
  assert.equal(kinds(after, 'crackle').length, 0);
});

test('stillBoot, not heard: no tab sound', () => {
  const { after } = stillBoot({ heard: false, wanted: true, tabs: TABS, open: 'etudes' });
  assert.equal(kinds(after, 'play').length, 0);
  assert.equal(after.at(-1).open, 'etudes');
});

// ---- runBoot on fake timers and a fake document ----
function el(tag = 'div') {
  const classes = new Set();
  const e = {
    tag, children: [], className: '', textContent: '', dataset: {},
    classList: { add: (...c) => c.forEach((x) => classes.add(x)), remove: (...c) => c.forEach((x) => classes.delete(x)), contains: (c) => classes.has(c), toggle: (c, f) => (f ? classes.add(c) : classes.delete(c)) },
    appendChild(c) { e.children.push(c); return c; },
    replaceChildren() { e.children = []; },
    has: (c) => classes.has(c),
  };
  return e;
}
function fakeDoc({ tab = 'sxm' } = {}) {
  const root = el('html'), typed = el('span'), bootlog = el('div'), snd = el('button');
  root.classList.add('js', 'boot'); typed.textContent = 'sxm-sxpxxl';
  const tabs = TABS.map(({ p, name }) => {
    const t = el('a'); t.dataset.p = p;
    t.textContent = name === 'sxm-tools' ? 'SXM Tools' : name === 'metta-corpse' ? 'Metta Corpse' : name[0].toUpperCase() + name.slice(1);
    return t;
  });
  const L = {};
  const doc = {
    documentElement: root, body: { dataset: { tab } }, L, tabs, typed, bootlog, snd,
    getElementById: (id) => ({ typed, bootlog, snd }[id] || null),
    querySelectorAll: () => tabs,
    createElement: (t) => el(t),
    addEventListener(t, fn) { (L[t] ||= []).push(fn); },
    removeEventListener(t, fn) { L[t] = (L[t] || []).filter((f) => f !== fn); },
    fire(t, e = {}) {
      const ev = { type: t, stopped: false, prevented: false, stopPropagation() { ev.stopped = true; }, preventDefault() { ev.prevented = true; }, ...e };
      (L[t] || []).slice().forEach((fn) => fn(ev));
      return ev;
    },
    lines: () => bootlog.children.map((d) => d.children.map((s) => s.textContent).join(' ')),
  };
  return doc;
}
function fakeAudio({ wanted = true, allow = true } = {}) {
  const a = {
    w: wanted, isLive: false, allow, subs: new Set(), plays: [], holds: [], samples: [], gestures: 0,
    wanted: () => a.w, live: () => a.isLive,
    subscribe(fn) { a.subs.add(fn); return () => a.subs.delete(fn); },
    emit() { for (const fn of [...a.subs]) fn({ wanted: a.w, live: a.isLive }); },
    gesture() { a.gestures++; if (a.w && a.allow && !a.isLive) { a.isLive = true; a.emit(); } },
    toggle() { a.w = !a.w; if (!a.w) a.isLive = false; a.emit(); },
    hold(b) { a.holds.push(b); },
    sample(n) { a.samples.push(n); return Promise.resolve(a.w ? {} : null); },
    play(name, o = {}) { if (!a.isLive) return null; a.plays.push({ name, ...o }); return {}; },
  };
  return a;
}
const flush = () => new Promise((r) => setImmediate(r));
function boot({ wanted = true, allow = true, reduced = false, tab = 'sxm', throwing = false } = {}) {
  const doc = fakeDoc({ tab }), audio = fakeAudio({ wanted, allow }), timers = fakeTimers();
  const stored = {};
  const storage = throwing
    ? { getItem() { throw new Error('private'); }, setItem() { throw new Error('private'); } }
    : { getItem: (k) => stored[k] ?? null, setItem: (k, v) => { stored[k] = v; } };
  const crackles = [];
  runBoot(doc, audio, { reduced, timers, rnd: mid, storage, crackle: (a, r, o) => { if (a.live()) crackles.push(o); } });
  return { doc, audio, timers, stored, crackles };
}
const PROMPT_BY = 3000;   // with a mid rnd the typing ends near 1.3 s and the prompt is up by 2.2 s
const squeeze = (lines) => lines.map((l) => l.replace(/\s+/g, ' '));

test('runBoot: holds the theme and warms the three recordings from the start; the page stays hidden under html.boot', () => {
  const { doc, audio } = boot();
  assert.deepEqual(audio.holds, [true]);
  assert.deepEqual([...audio.samples].sort(), ['neon-crackle', 'ui-click', 'ui-tab']);
  assert.ok(doc.documentElement.has('boot'));
});

test('runBoot with sound off: nothing is held or warmed, no prompt, the page opens without a click', async () => {
  const { doc, audio, timers, stored } = boot({ wanted: false });
  assert.deepEqual(audio.holds, []);
  assert.deepEqual(audio.samples, []);
  timers.run(2500);
  assert.ok(!doc.lines().some((l) => l.includes('click or press any key')));
  timers.run(1900); await flush();
  assert.ok(!doc.documentElement.has('boot'));
  assert.ok(doc.documentElement.has('reveal'));
  assert.equal(stored['persona-boot'], '1');
  assert.equal(audio.plays.length, 0);
});

test('runBoot: it waits for the login as long as it takes, the log shows the prompt', () => {
  const { doc, timers } = boot();
  timers.run(600000);
  assert.ok(doc.documentElement.has('boot'));
  assert.equal(doc.typed.textContent, 'sxm-sxpxxl');
  assert.deepEqual(squeeze(doc.lines()), ['session connecting as sxm-sxpxxl ok', 'login click or press any key']);
});

test('runBoot: Escape before the login does nothing; another key or a click is the login and wakes the audio in the handler', async () => {
  for (const kind of ['key', 'click']) {
    const { doc, audio, timers } = boot();
    timers.run(PROMPT_BY);
    const esc = doc.fire('keydown', { key: 'Escape' });
    assert.equal(audio.gestures, 0);
    assert.equal(esc.stopped, false);
    timers.run(500);
    assert.equal(doc.lines().length, 2);
    const ev = kind === 'key' ? doc.fire('keydown', { key: 'a' }) : doc.fire('click', {});
    assert.equal(audio.gestures, 1, 'gesture() runs synchronously in the handler');
    assert.ok(ev.stopped, 'the login click does not reach the tabs, the router or the click sound');
    await flush(); timers.run(60000);
    assert.ok(!doc.documentElement.has('boot'));
    assert.ok(audio.plays.length > 10);
    assert.ok(audio.plays.every((p) => p.direct === true));
    assert.equal(audio.holds.at(-1), false);
  }
});

test('runBoot: a key pressed while the handle is typed logs in once the prompt is reached', async () => {
  const { doc, audio, timers } = boot();
  timers.run(900);
  assert.ok(doc.typed.textContent.length < 'sxm-sxpxxl'.length);
  doc.fire('keydown', { key: 'x' });
  assert.equal(audio.gestures, 1);
  timers.run(PROMPT_BY); await flush(); timers.run(60000);
  assert.ok(!doc.documentElement.has('boot'));
  assert.ok(audio.plays.length > 10);
});

test('runBoot: heard, the log runs through to the open line, the theme is released and the page revealed', async () => {
  const { doc, audio, timers, stored, crackles } = boot({ tab: 'contact' });
  timers.run(PROMPT_BY);
  doc.fire('click', {});
  await flush();
  timers.run(1200);   // the tabs line is in progress or done
  assert.ok(doc.lines().some((l) => l.startsWith('tabs')));
  timers.run(1500);
  assert.ok(doc.documentElement.has('reveal'));
  assert.ok(!doc.documentElement.has('boot'));
  timers.run(60000);
  assert.equal(stored['persona-boot'], '1');
  assert.equal(crackles.length, 3);
  assert.ok(crackles.every((o) => o.direct === true));
  assert.equal(audio.holds.at(-1), false);
  assert.equal(doc.lines().length, 0, 'the log is cleared once it has faded');
  assert.ok(!doc.documentElement.has('reveal'), 'the reveal class is not left on for later page swaps');
});

test('runBoot: a direct link to another tab ends on it', async () => {
  const { doc, timers } = boot({ tab: 'metta' });
  timers.run(PROMPT_BY);
  doc.fire('click', {});
  await flush();
  timers.run(2100);
  assert.ok(squeeze(doc.lines()).some((l) => l === 'open /metta-corpse …' || l === 'open /metta-corpse ok'));
});

test('runBoot: after the login a click or a key skips the rest, the page is open at once', async () => {
  for (const kind of ['key', 'click']) {
    const { doc, audio, timers, stored } = boot();
    timers.run(PROMPT_BY);
    doc.fire('click', {});
    await flush();
    timers.run(300);   // part-way through the dots
    assert.ok(doc.documentElement.has('boot'));
    const n = audio.plays.length;
    const ev = kind === 'key' ? doc.fire('keydown', { key: 'Escape' }) : doc.fire('click', {});
    assert.ok(ev.stopped);
    assert.ok(!doc.documentElement.has('boot'));
    assert.equal(stored['persona-boot'], '1');
    assert.equal(audio.holds.at(-1), false);
    assert.equal(doc.typed.textContent, 'sxm-sxpxxl');
    assert.equal(doc.lines().length, 0);
    assert.equal(timers.pending, 0, 'no timer is left to play anything later');
    timers.run(60000);
    assert.equal(audio.plays.length, n);
    assert.equal((doc.L.click || []).length + (doc.L.keydown || []).length, 0, 'the listeners are gone');
  }
});

test('runBoot: the context does not wake in 700 ms, the login passes silently and the page opens', async () => {
  const { doc, audio, timers } = boot({ allow: false });
  timers.run(PROMPT_BY);
  doc.fire('keydown', { key: 'Shift' });
  assert.equal(audio.gestures, 1);
  timers.run(699); await flush();
  assert.ok(doc.documentElement.has('boot'));
  assert.ok(!doc.lines().some((l) => l.startsWith('login') && l.includes('•')), 'still waiting');
  timers.run(1); await flush(); timers.run(100);
  assert.ok(doc.lines().some((l) => l.startsWith('login') && l.includes('•')), 'the dots start');
  timers.run(60000);
  assert.ok(!doc.documentElement.has('boot'));
  assert.equal(audio.plays.length, 0);
  assert.equal(audio.holds.at(-1), false);
});

test('runBoot: sound switched off in the middle of the boot: not one more sound, and no theme is let in later', async () => {
  const { doc, audio, timers, crackles } = boot();
  timers.run(PROMPT_BY);
  doc.fire('click', {});
  await flush();
  timers.run(600);
  const n = audio.plays.length;
  assert.ok(n > 0);
  assert.equal(crackles.length, 0);
  audio.toggle();
  timers.run(60000);
  assert.equal(audio.plays.length, n);
  assert.equal(crackles.length, 0, 'the neon tabs did not crackle after the switch-off');
  assert.ok(!doc.documentElement.has('boot'));
  assert.equal(audio.holds.at(-1), false);
});

test('runBoot: sound switched off at the prompt: the login passes silently', async () => {
  const { doc, audio, timers } = boot();
  timers.run(PROMPT_BY);
  audio.toggle();
  doc.fire('click', {});
  await flush();
  timers.run(60000);
  assert.ok(!doc.documentElement.has('boot'));
  assert.equal(audio.plays.length, 0);
});

test('runBoot: storage that throws does not stop the boot', async () => {
  const { doc, timers } = boot({ throwing: true });
  timers.run(PROMPT_BY);
  assert.ok(doc.documentElement.has('boot'));
  doc.fire('click', {});
  await flush();
  timers.run(60000);
  assert.ok(!doc.documentElement.has('boot'));
});

test('runBoot already done this visit: html.boot is lifted and nothing runs', () => {
  const doc = fakeDoc(), audio = fakeAudio(), timers = fakeTimers();
  runBoot(doc, audio, { timers, rnd: mid, storage: { getItem: () => '1', setItem() {} } });
  assert.ok(!doc.documentElement.has('boot'));
  assert.deepEqual(audio.holds, []);
  assert.equal(timers.pending, 0);
  assert.equal((doc.L.click || []).length, 0);
});

test('runBoot, reduced motion: the still log stands at once, a click shows the dots whole and opens the page', async () => {
  const { doc, audio, timers, stored } = boot({ reduced: true });
  assert.equal(doc.typed.textContent, 'sxm-sxpxxl');
  assert.deepEqual(squeeze(doc.lines()), ['session connecting as sxm-sxpxxl ok', 'login click or press any key']);
  assert.equal(timers.pending, 0, 'nothing animates');
  doc.fire('click', {});
  await flush();
  timers.run(60000);
  assert.ok(!doc.documentElement.has('boot'));
  assert.equal(stored['persona-boot'], '1');
  assert.deepEqual(audio.plays.map((p) => p.name), ['ui-tab']);
  assert.equal(audio.holds.at(-1), false);
});

test('runBoot, reduced motion with sound off: straight in', () => {
  const { doc, audio, stored } = boot({ reduced: true, wanted: false });
  assert.ok(!doc.documentElement.has('boot'));
  assert.equal(stored['persona-boot'], '1');
  assert.equal(audio.plays.length, 0);
});

test('runBoot: the handle starts empty (only javascript clears it), typed from 500 ms; the page is marked as booting', () => {
  const { doc, timers } = boot();
  assert.equal(doc.typed.textContent, '');
  assert.ok(doc.documentElement.has('booting'));
  timers.run(499); assert.equal(doc.typed.textContent, '');
  timers.run(1); assert.equal(doc.typed.textContent, 's');
});

test('runBoot: booting is lifted when the boot finishes', async () => {
  const { doc, timers } = boot();
  timers.run(PROMPT_BY);
  doc.fire('click', {});
  await flush();
  timers.run(60000);
  assert.ok(!doc.documentElement.has('booting'));
});

test('runBoot: a held key (auto-repeat) is not a login and does not skip', async () => {
  const { doc, audio, timers } = boot();
  timers.run(PROMPT_BY);
  const r = doc.fire('keydown', { key: 'a', repeat: true });
  assert.equal(audio.gestures, 0);
  assert.equal(r.stopped, false);
  doc.fire('keydown', { key: 'a' });
  await flush();
  timers.run(300);
  doc.fire('keydown', { key: 'a', repeat: true });
  assert.ok(doc.documentElement.has('boot'), 'the repeat did not skip the rest');
});

test('runBoot: function keys pass untouched (F5, F11)', () => {
  const { doc, audio, timers } = boot();
  timers.run(PROMPT_BY);
  for (const key of ['F5', 'F11', 'F12']) {
    const e = doc.fire('keydown', { key });
    assert.equal(e.stopped, false); assert.equal(e.prevented, false);
  }
  assert.equal(audio.gestures, 0);
});

test('the open tab lights again at the reveal: the tube class is restarted with a reflow', async () => {
  const { doc, timers } = boot();
  const sxm = doc.tabs.find((t) => t.dataset.p === 'sxm');
  let reflows = 0;
  Object.defineProperty(sxm, 'offsetWidth', { get() { reflows++; return 0; } });
  timers.run(PROMPT_BY);
  doc.fire('click', {});
  await flush();
  timers.run(2600);
  assert.ok(reflows >= 1);
  assert.ok(sxm.has('tube'));
});
