import { test } from 'node:test';
import assert from 'node:assert/strict';
import { formState, validateFile, canSend, productFromQuery, doneLine } from '../static/js/contact/form-state.js';
import { sendReport } from '../static/js/contact/send.js';

test('form copy follows the type', () => {
  assert.deepEqual(formState('bug'), { label: 'what happened and how to reproduce it',
    placeholder: 'The tooltip disappears when I hover the last point.\n\n1. Add a LineChart in UI Builder\n2. Hover the last point…',
    hint: 'Before reporting a bug, check the known issues ↓ — it may already have a workaround.',
    note: "Without an email I can't ask you for details.", bugFields: true });
  assert.equal(formState('question').label, 'your question');
  assert.equal(formState('question').placeholder, 'Can I update the chart from my own script while the game runs?');
  assert.equal(formState('question').hint, 'It may already be answered — check the FAQ ↓.');
  assert.equal(formState('question').note, 'Without an email I can only answer in the FAQ.');
  assert.equal(formState('question').bugFields, false);
  assert.equal(formState('suggestion').label, 'your suggestion');
  assert.equal(formState('suggestion').placeholder, 'It would be great if the chart could…');
  assert.equal(formState('suggestion').hint, ''); assert.equal(formState('suggestion').bugFields, false);
  assert.equal(formState('suggestion').note, "Without an email you'll only see it in the changelog.");
});

test('attachments: png, jpg, txt up to 5 MB, and Unity logs quietly too', () => {
  assert.deepEqual(validateFile({ name: 'shot.PNG', size: 50_000 }), { ok: true, size: '< 0.1 MB' });
  assert.deepEqual(validateFile({ name: 'log.txt', size: 2.5 * 1048576 }), { ok: true, size: '2.5 MB' });
  assert.deepEqual(validateFile({ name: 'Editor.log', size: 1.5 * 1048576 }), { ok: true, size: '1.5 MB' });
  assert.deepEqual(validateFile({ name: 'a.gif', size: 10 }), { ok: false, error: 'a.gif — only png, jpg or txt, please.' });
  assert.deepEqual(validateFile({ name: 'big.png', size: 6.2 * 1048576 }), { ok: false, error: 'big.png is 6.2 MB — the limit is 5 MB. Try a cropped screenshot or a shorter log.' });
});

test('attachment edges: exactly 5 MB passes, a name without an extension fails, the type is checked first', () => {
  assert.equal(validateFile({ name: 'a.jpeg', size: 5 * 1048576 }).ok, true);
  assert.equal(validateFile({ name: 'a.png', size: 5 * 1048576 + 1 }).ok, false);
  assert.equal(validateFile({ name: 'noext', size: 1 }).ok, false);
  assert.equal(validateFile({ name: 'huge.gif', size: 9 * 1048576 }).error, 'huge.gif — only png, jpg or txt, please.');
});

test('sending needs words; the product falls back to the first', () => {
  assert.equal(canSend({ message: '  ' }), false); assert.equal(canSend({ message: 'x' }), true);
  assert.equal(productFromQuery('?product=ui-factory', ['ui-line-chart', 'ui-factory']), 'ui-factory');
  assert.equal(productFromQuery('?product=foo', ['ui-line-chart', 'ui-factory']), 'ui-line-chart');
  assert.equal(productFromQuery('', ['ui-line-chart', 'ui-factory']), 'ui-line-chart');
  assert.equal(doneLine({ type: 'bug', product: 'ui-line-chart', version: '0.9.14', attached: true }), '> send bug · ui-line-chart@0.9.14 + 1 file ok');
  assert.equal(doneLine({ type: 'question', product: 'ui-factory', version: '7.0.2', attached: false }), '> send question · ui-factory ok');
});

test('the stub send resolves after a short wait', async () => {
  const t = Date.now();
  await sendReport({});
  assert.ok(Date.now() - t >= 250);
});

test('a product without releases: Bug cannot be sent, the hint says why, other types are untouched', async () => {
  const { NOT_RELEASED, hintFor } = await import('../static/js/contact/form-state.js');
  assert.equal(NOT_RELEASED, 'not released yet');
  const chart = { name: 'UI Line Chart', versions: [] }, factory = { name: 'UI Factory', versions: ['7.0.2'] };
  assert.equal(canSend({ message: 'x', type: 'bug', versions: [] }), false);
  assert.equal(canSend({ message: 'x', type: 'question', versions: [] }), true);
  assert.equal(canSend({ message: 'x', type: 'suggestion', versions: [] }), true);
  assert.equal(canSend({ message: 'x', type: 'bug', versions: ['7.0.2'] }), true);
  assert.equal(canSend({ message: ' ', type: 'question', versions: [] }), false);
  assert.equal(hintFor('bug', chart), "UI Line Chart isn't released yet — bug reports open with its first release. Questions and suggestions are welcome.");
  assert.equal(hintFor('bug', factory), formState('bug').hint);
  assert.equal(hintFor('question', chart), formState('question').hint);
  assert.equal(hintFor('suggestion', chart), '');
});
