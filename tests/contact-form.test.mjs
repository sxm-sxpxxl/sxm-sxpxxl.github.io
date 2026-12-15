import { test } from 'node:test';
import assert from 'node:assert/strict';
import { formState, validateFile, canSend, productFromQuery, doneLine, messageError, bugExtras, MAX_MESSAGE, NO_PERSONAL, REASONS, sendError, reasonFor } from '../static/js/contact/form-state.js';
import { sendReport } from '../static/js/contact/send.js';

test('form copy follows the type', () => {
  assert.deepEqual(formState('bug'), { label: 'what happened and how to reproduce it',
    placeholder: 'The tooltip disappears when I hover the last point.\n\n1. Add a LineChart in UI Builder\n2. Hover the last point…',
    hint: 'Before reporting a bug, check the known issues ↓ — it may already have a workaround.',
    bugFields: true });
  assert.equal(formState('question').label, 'your question');
  assert.equal(formState('question').placeholder, 'Can I update the chart from my own script while the game runs?');
  assert.equal(formState('question').hint, 'It may already be answered — check the FAQ ↓.');
  assert.equal(formState('question').bugFields, false);
  assert.equal(formState('suggestion').label, 'your suggestion');
  assert.equal(formState('suggestion').placeholder, 'It would be great if the chart could…');
  assert.equal(formState('suggestion').hint, ''); assert.equal(formState('suggestion').bugFields, false);
});

test('attachments: png, jpg, txt up to 5 MB, and Unity logs quietly too', () => {
  assert.deepEqual(validateFile({ name: 'shot.PNG', size: 50_000 }), { ok: true, size: '< 0.1 MB' });
  assert.deepEqual(validateFile({ name: 'log.txt', size: 2.5 * 1048576 }), { ok: true, size: '2.5 MB' });
  assert.deepEqual(validateFile({ name: 'Editor.log', size: 1.5 * 1048576 }), { ok: true, size: '1.5 MB' });
  assert.deepEqual(validateFile({ name: 'a.gif', size: 10 }), { ok: false, error: 'a.gif — only png, jpg or txt, please.' });
  assert.deepEqual(validateFile({ name: 'big.png', size: 6.2 * 1048576 }), { ok: false, error: 'big.png is 6.2 MB — the limit is 5 MB. Try a cropped screenshot or a shorter log.' });
});

test('the size in the text rounds up to a tenth of a MB', () => {
  assert.equal(validateFile({ name: 'a.png', size: 5 * 1048576 + 1 }).error, 'a.png is 5.1 MB — the limit is 5 MB. Try a cropped screenshot or a shorter log.');
  assert.equal(validateFile({ name: 'a.png', size: 5 * 1048576 }).size, '5.0 MB');
  assert.equal(validateFile({ name: 'a.png', size: 2.5 * 1048576 }).size, '2.5 MB');
  assert.equal(validateFile({ name: 'a.png', size: 1 }).size, '< 0.1 MB');
});

test('attachment edges: exactly 5 MB passes, a name without an extension fails, the type is checked first', () => {
  assert.equal(validateFile({ name: 'a.jpeg', size: 5 * 1048576 }).ok, true);
  assert.equal(validateFile({ name: 'a.png', size: 5 * 1048576 + 1 }).ok, false);
  assert.equal(validateFile({ name: 'noext', size: 1 }).ok, false);
  assert.equal(validateFile({ name: 'huge.gif', size: 9 * 1048576 }).error, 'huge.gif — only png, jpg or txt, please.');
});

test('an empty file is refused', () => {
  assert.deepEqual(validateFile({ name: 'a.png', size: 0 }), { ok: false, error: 'a.png — the file is empty.' });
  assert.equal(validateFile({ name: 'a.gif', size: 0 }).error, 'a.gif — only png, jpg or txt, please.');
});

test('a file and a Unity version go with a bug only', () => {
  const f = { name: 'a.png' };
  assert.deepEqual(bugExtras('bug', { file: f, unity: '6000' }), { file: f, unity: '6000' });
  for (const t of ['question', 'suggestion']) assert.deepEqual(bugExtras(t, { file: f, unity: '6000' }), { file: null, unity: '' });
});

test('sending needs words; the product falls back to the first', () => {
  assert.equal(canSend({ message: '  ' }), false); assert.equal(canSend({ message: 'x' }), true);
  assert.equal(productFromQuery('?product=ui-factory', ['ui-line-chart', 'ui-factory']), 'ui-factory');
  assert.equal(productFromQuery('?product=foo', ['ui-line-chart', 'ui-factory']), 'ui-line-chart');
  assert.equal(productFromQuery('', ['ui-line-chart', 'ui-factory']), 'ui-line-chart');
  assert.equal(doneLine({ type: 'bug', product: 'ui-line-chart', version: '0.9.14', attached: true }), '> send bug · ui-line-chart@0.9.14 + 1 file ok');
  assert.equal(doneLine({ type: 'question', product: 'ui-factory', version: '7.0.2', attached: false }), '> send question · ui-factory ok');
});

const fakeFetch = (respond) => {
  const calls = [];
  const fn = async (url, init) => { calls.push({ url, init }); return respond(); };
  fn.calls = calls;
  return fn;
};
const json = (status, body) => () => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
const report = { type: 'bug', product: 'ui-factory', version: '7.0.2', unity: '6000.0.1f1', message: 'It breaks', token: 'tok' };

test('sendReport posts a JSON line and a newline as one untyped Blob when there is no file', async () => {
  const f = fakeFetch(json(200, { ok: true }));
  assert.deepEqual(await sendReport(report, { endpoint: 'https://w.example/form', fetch: f }), { ok: true });
  const { url, init } = f.calls[0];
  assert.equal(url, 'https://w.example/form');
  assert.equal(init.method, 'POST');
  assert.equal(init.credentials, 'omit');
  assert.equal('headers' in init, false);
  assert.ok(init.body instanceof Blob);
  assert.equal(init.body.type, '');
  const text = await init.body.text();
  assert.ok(text.endsWith('\n'));
  assert.equal(text.indexOf('\n'), text.length - 1);
  assert.deepEqual(JSON.parse(text), { type: 'bug', product: 'ui-factory', version: '7.0.2', unity: '6000.0.1f1', message: 'It breaks', token: 'tok', file: null });
});

test('sendReport puts the file after the JSON line and declares its name and size', async () => {
  const f = fakeFetch(json(200, { ok: true }));
  const file = new File(['abc'], 'shot.png', { type: 'image/png' });
  await sendReport({ ...report, file }, { endpoint: 'e', fetch: f });
  const { body } = f.calls[0].init;
  assert.equal(body.type, '');
  const text = await body.text();
  const cut = text.indexOf('\n');
  const line = text.slice(0, cut);
  assert.deepEqual(JSON.parse(line).file, { name: 'shot.png', size: 3 });
  assert.equal(text.slice(cut + 1), 'abc');
  assert.equal(body.size, new TextEncoder().encode(line).length + 1 + 3);
});

test('sendReport names what went wrong', async () => {
  const reasonOf = async (respond) => (await sendReport(report, { endpoint: 'e', fetch: fakeFetch(respond) }));
  assert.deepEqual(await reasonOf(json(403, { error: 'check' })), { ok: false, reason: 'check' });
  assert.deepEqual(await reasonOf(json(403, { error: 'origin' })), { ok: false, reason: 'server' });
  assert.deepEqual(await reasonOf(json(429, { error: 'limit' })), { ok: false, reason: 'limit' });
  assert.deepEqual(await reasonOf(json(413, { error: 'file' })), { ok: false, reason: 'file' });
  assert.deepEqual(await reasonOf(json(502, { error: 'server' })), { ok: false, reason: 'server' });
  assert.deepEqual(await reasonOf(() => new Response('<html>oops</html>', { status: 500, headers: { 'content-type': 'text/html' } })), { ok: false, reason: 'server' });
  assert.deepEqual(await reasonOf(json(200, { ok: false })), { ok: false, reason: 'server' });
  const down = async () => { throw new TypeError('Failed to fetch'); };
  assert.deepEqual(await sendReport(report, { endpoint: 'e', fetch: down }), { ok: false, reason: 'offline' });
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

test('the form copy: no personal details, a message of 1 to 5000 characters', () => {
  assert.equal(formState('bug').note, undefined);
  assert.equal(NO_PERSONAL, 'No personal details, please — the form is anonymous.');
  assert.equal(MAX_MESSAGE, 5000);
  assert.equal(messageError(''), "Write a few words here — I can't help without them.");
  assert.equal(messageError('  \n '), "Write a few words here — I can't help without them.");
  assert.equal(messageError('x'), '');
  assert.equal(messageError('x'.repeat(5000)), '');
  assert.equal(messageError(` ${'x'.repeat(5000)} `), '');
  assert.equal(messageError('x'.repeat(5001)), "That's too long for the form — please email me instead.");
  assert.equal(canSend({ message: 'x'.repeat(5001), type: 'question' }), false);
  assert.equal(canSend({ message: 'x'.repeat(5000), type: 'question' }), true);
});

test('each send failure has its own words', () => {
  assert.deepEqual(REASONS, { offline: 'no connection', check: "the check didn't pass", limit: 'too many messages — wait a minute',
    file: 'the file is too big or of the wrong type', server: 'something went wrong on my side' });
  assert.equal(sendError('offline'), "Couldn't send it — no connection. Try again, or email me instead.");
  assert.equal(sendError('limit'), "Couldn't send it — too many messages — wait a minute. Try again, or email me instead.");
  assert.equal(sendError('nonsense'), "Couldn't send it — something went wrong on my side. Try again, or email me instead.");
  assert.equal(reasonFor(null), 'offline');
  assert.equal(reasonFor(403, 'check'), 'check');
  assert.equal(reasonFor(403, 'origin'), 'server');
  assert.equal(reasonFor(403), 'server');
  assert.equal(reasonFor(429, 'limit'), 'limit');
  assert.equal(reasonFor(413, 'file'), 'file');
  assert.equal(reasonFor(415), 'file');
  for (const st of [400, 500, 502, 503]) assert.equal(reasonFor(st, 'server'), 'server');
});

test('turnstile: renders once the script is there, resets and removes by id, ignores callbacks after remove', async () => {
  const { mountTurnstile } = await import('../static/js/contact/turnstile.js');
  const calls = [];
  const win = { turnstile: { render: (el, o) => { calls.push(['render', o]); return 'w1'; }, reset: (id) => calls.push(['reset', id]), remove: (id) => calls.push(['remove', id]) } };
  const seen = [];
  const w = mountTurnstile({}, 'key', { onToken: (t) => seen.push(t), onReset: () => seen.push('reset') }, win);
  await w.ready;
  const opts = calls[0][1];
  assert.equal(opts.sitekey, 'key'); assert.equal(opts.theme, 'dark'); assert.equal(opts.appearance, 'interaction-only');
  opts.callback('t1'); opts['expired-callback'](); opts['error-callback']();
  assert.deepEqual(seen, ['t1', 'reset', 'reset']);
  w.reset(); w.remove(); opts.callback('late');
  assert.deepEqual(calls.slice(1), [['reset', 'w1'], ['remove', 'w1']]);
  assert.equal(seen.length, 3);
});

test('turnstile: a script that cannot load calls onFail, unless the form is already gone', async () => {
  const { mountTurnstile } = await import('../static/js/contact/turnstile.js');
  const failing = () => ({ document: { head: { append(s) { queueMicrotask(() => s.onerror()); } }, createElement: () => ({}) } });
  let failed = 0;
  const a = mountTurnstile({}, 'key', { onToken() {}, onReset() {}, onFail: () => failed++ }, failing());
  await a.ready;
  assert.equal(failed, 1);
  const b = mountTurnstile({}, 'key', { onToken() {}, onReset() {}, onFail: () => failed++ }, failing());
  b.remove();
  await b.ready;
  assert.equal(failed, 1);
});
