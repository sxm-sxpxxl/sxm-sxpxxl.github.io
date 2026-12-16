import { test } from 'node:test';
import assert from 'node:assert/strict';
import { recordFold, rowFold } from '../static/js/contact/unfold.js';
import { mountedContact } from './helpers/fake-contact.mjs';

const tick = () => new Promise((r) => setTimeout(r, 0));
const animates = (s) => s.log.filter(([k]) => k === 'animate').map(([, a]) => a);
const cellMotions = (s) => s.log.filter(([k]) => k === 'cell').map(([, a]) => a);

test('recordFold: a record opens 0 -> its height with 8 px over and 22 px under, content in by .75, 0.32 s', () => {
  const { open } = recordFold(180, false);
  assert.deepEqual(open.keyframes, [
    { height: '0px', paddingTop: '0px', paddingBottom: '0px', opacity: 0 },
    { opacity: 1, offset: 0.75 },
    { height: '180px', paddingTop: '8px', paddingBottom: '22px', opacity: 1 },
  ]);
  assert.deepEqual(open.options, { duration: 320, easing: 'cubic-bezier(.3,.7,.2,1)' });
});

test('recordFold: a record folds back, content out by .35, 0.24 s', () => {
  const { close } = recordFold(180, false);
  assert.deepEqual(close.keyframes, [
    { height: '180px', paddingTop: '8px', paddingBottom: '22px', opacity: 1 },
    { opacity: 0, offset: 0.35 },
    { height: '0px', paddingTop: '0px', paddingBottom: '0px', opacity: 0 },
  ]);
  assert.deepEqual(close.options, { duration: 240, easing: 'cubic-bezier(.4,0,.2,1)' });
});

test('recordFold: reduced motion is opacity only, 0.25 s', () => {
  const { open, close } = recordFold(180, true);
  assert.deepEqual(open.keyframes, [{ opacity: 0 }, { opacity: 1 }]);
  assert.deepEqual(close.keyframes, [{ opacity: 1 }, { opacity: 0 }]);
  assert.equal(open.options.duration, 250); assert.equal(close.options.duration, 250);
});

test('rowFold: the title row gives up its padding (12 -> 6 px, the body\'s own 1 px line comes at once) and its line with the fold', () => {
  const { open, close } = rowFold(false);
  assert.deepEqual(open.keyframes, [{ paddingBottom: '12px', borderBottomColor: 'var(--line)' }, { paddingBottom: '6px', borderBottomColor: 'transparent' }]);
  assert.deepEqual(open.options, recordFold(1, false).open.options);
  assert.deepEqual(close.keyframes, [{ paddingBottom: '6px', borderBottomColor: 'transparent' }, { paddingBottom: '12px', borderBottomColor: 'var(--line)' }]);
  assert.deepEqual(close.options, recordFold(1, false).close.options);
  assert.equal(rowFold(true), null, 'reduced motion: the padding changes at once');
});

test('contact: a click opens the record and unfolds its body by the plan, measured at the click', async () => {
  const s = await mountedContact();
  const { row, body, fold } = s.first;
  try {
    row.click();
    assert.ok(row.classList.contains('open') && body.classList.contains('open'));
    assert.equal(row.getAttribute('aria-expanded'), 'true');
    const [a] = animates(s);
    assert.equal(a.el, fold);
    assert.deepEqual(a.keyframes, recordFold(180, false).open.keyframes);
    assert.deepEqual(a.options, recordFold(180, false).open.options);
    assert.equal(fold.style.overflow, 'hidden', 'clipped while it moves');
    // the title row's cells move with the fold, in the same run
    const cm = cellMotions(s);
    assert.deepEqual(cm.map((m) => m.el), s.first.cells);
    for (const m of cm) { assert.deepEqual(m.keyframes, rowFold(false).open.keyframes); assert.deepEqual(m.options, rowFold(false).open.options); }
    a.end();
    await tick();
    assert.equal(fold.style.overflow, '', 'unclipped at the end');
    assert.ok(row.classList.contains('open'));
  } finally { s.unmount(); }
});

test('contact: a second click mid-open finishes the opening first, then folds; .folding stays until the fold ends', async () => {
  const s = await mountedContact();
  const { row, body } = s.first;
  try {
    row.click();
    row.click();
    assert.deepEqual(s.log.map(([k]) => k).filter((k) => k === 'animate' || k === 'finish'), ['animate', 'finish', 'animate'], 'finish before the new motion');
    const kinds = s.log.map(([k]) => k);
    assert.ok(kinds.lastIndexOf('cell-finish') < kinds.lastIndexOf('cell') && kinds.filter((k) => k === 'cell-finish').length === 2, 'the row\'s motions end too');
    for (const m of cellMotions(s).slice(2)) assert.deepEqual(m.keyframes, rowFold(false).close.keyframes);
    const [, b] = animates(s);
    assert.deepEqual(b.keyframes, recordFold(180, false).close.keyframes);
    assert.ok(!row.classList.contains('open') && !body.classList.contains('open'), '.open leaves at once');
    assert.equal(row.getAttribute('aria-expanded'), 'false');
    assert.ok(row.classList.contains('folding') && body.classList.contains('folding'));
    await tick();
    assert.ok(row.classList.contains('folding') && body.classList.contains('folding'), 'until the end');
    b.end();
    await tick();
    assert.ok(!row.classList.contains('folding') && !body.classList.contains('folding'));
    // and a third click while folding: the fold ends, the record opens again, nothing half open
    row.click();
    row.click();
    assert.ok(!row.classList.contains('open') && row.classList.contains('folding'));
    row.click();
    assert.ok(row.classList.contains('open') && body.classList.contains('open'));
    assert.ok(!row.classList.contains('folding') && !body.classList.contains('folding'));
  } finally { s.unmount(); }
});

test('contact: Enter on a record clicks it once', async () => {
  const s = await mountedContact();
  const { row } = s.first;
  let clicks = 0;
  const click = row.click;
  row.click = () => { clicks++; click(); };
  try {
    row.fire('keydown', { key: 'Enter', target: row });
    assert.equal(clicks, 1);
    assert.equal(animates(s).length, 1);
    assert.ok(row.classList.contains('open'));
  } finally { s.unmount(); }
});

test('contact: a record link opens at once, without motion: at mount, under the boot screen and through samepage', async () => {
  for (const boot of [false, true]) {
    const s = await mountedContact({ hash: '#ki-3-chart-flickers-on-resize', boot });
    try {
      assert.ok(s.row.classList.contains('open') && s.body.classList.contains('open'));
      assert.equal(animates(s).length, 0);
    } finally { s.unmount(); }
  }
  const s = await mountedContact();
  try {
    s.first.row.click(); // a motion of its own is running when the link comes
    const ev = { detail: { route: { hash: '#ki-3-chart-flickers-on-resize' } }, defaultPrevented: false, preventDefault() { ev.defaultPrevented = true; } };
    s.root.fire('samepage', ev);
    assert.ok(ev.defaultPrevented);
    assert.ok(s.row.classList.contains('open') && s.body.classList.contains('open'));
    assert.equal(animates(s).length, 1, 'no motion for the link');
    assert.equal(animates(s)[0].finishes, 1, 'the running one is brought to its end');
  } finally { s.unmount(); }
});

test('contact: a product switch mid-fold finishes the motion, nothing half open', async () => {
  const s = await mountedContact();
  const { row, body } = s.first;
  try {
    row.click();
    row.click(); // folding now
    s.prodSpans[1].fire('click');
    const [, b] = animates(s);
    assert.equal(b.finishes, 1);
    assert.ok(!row.classList.contains('folding') && !body.classList.contains('folding'));
    assert.equal(s.page.dataset.product, 'ui-factory');
  } finally { s.unmount(); }
});

test('contact: a product switch mid-unfold finishes the opening; the record stays open, nothing clipped', async () => {
  const s = await mountedContact();
  const { row, body, fold } = s.first;
  try {
    row.click();
    s.prodSpans[1].fire('click');
    const [a] = animates(s);
    assert.equal(a.finishes, 1);
    assert.equal(cellMotions(s).length, 2);
    for (const m of cellMotions(s)) assert.equal(m.finishes, 1);
    assert.ok(row.classList.contains('open') && body.classList.contains('open'));
    assert.ok(!row.classList.contains('folding') && !body.classList.contains('folding'));
    assert.equal(fold.style.overflow, '');
  } finally { s.unmount(); }
});

test('contact: unmount mid-fold leaves no .folding and no motion running', async () => {
  const s = await mountedContact();
  const { row, body, fold } = s.first;
  row.click();
  row.click();
  const [, b] = animates(s);
  s.unmount();
  assert.equal(b.finishes, 1);
  assert.ok(!row.classList.contains('folding') && !body.classList.contains('folding'));
  assert.equal(fold.style.overflow, '');
});

test('contact: with reduced motion a record only fades in and out', async () => {
  const s = await mountedContact({ reducedMotion: true });
  const { row } = s.first;
  try {
    row.click();
    row.click();
    const [a, b] = animates(s);
    assert.deepEqual(a.keyframes, [{ opacity: 0 }, { opacity: 1 }]);
    assert.deepEqual(b.keyframes, [{ opacity: 1 }, { opacity: 0 }]);
    assert.equal(a.options.duration, 250);
    assert.equal(cellMotions(s).length, 0, 'the row padding changes at once');
  } finally { s.unmount(); }
});
