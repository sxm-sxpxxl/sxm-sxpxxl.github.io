// What the Contact form says and checks, without a DOM.

const TYPES = {
  bug: {
    label: 'what happened and how to reproduce it',
    placeholder: 'The tooltip disappears when I hover the last point.\n\n1. Add a LineChart in UI Builder\n2. Hover the last point…',
    hint: 'Before reporting a bug, check the known issues ↓ — it may already have a workaround.',
    bugFields: true,
  },
  question: {
    label: 'your question',
    placeholder: 'Can I update the chart from my own script while the game runs?',
    hint: 'It may already be answered — check the FAQ ↓.',
    bugFields: false,
  },
  suggestion: {
    label: 'your suggestion',
    placeholder: 'It would be great if the chart could…',
    hint: '',
    bugFields: false,
  },
};

export const NOT_RELEASED = 'not released yet';
export const MAX_BYTES = 5 * 1048576;
export const MAX_MESSAGE = 5000;
export const NO_PERSONAL = 'No personal details, please — the form is anonymous.';
// .log is accepted quietly (Unity's Editor.log and Player.log); it is not named in the caption or the error
const EXTENSIONS = ['png', 'jpg', 'jpeg', 'txt', 'log'];

export function formState(type) {
  return { ...TYPES[type] };
}

export function validateFile(f) {
  const dot = f.name.lastIndexOf('.');
  const ext = dot < 0 ? '' : f.name.slice(dot + 1).toLowerCase();
  if (!EXTENSIONS.includes(ext)) return { ok: false, error: `${f.name} — only png, jpg or txt, please.` };
  // rounded up to a tenth of a MB, so a file over the limit never reads as exactly 5.0 MB
  const mb = Math.ceil(f.size / 1048576 * 10) / 10;
  if (f.size === 0) return { ok: false, error: `${f.name} — the file is empty.` };
  if (f.size > MAX_BYTES) return { ok: false, error: `${f.name} is ${mb.toFixed(1)} MB — the limit is 5 MB. Try a cropped screenshot or a shorter log.` };
  return { ok: true, size: `${f.size / 1048576 < 0.1 ? '< 0.1' : mb.toFixed(1)} MB` };
}

// the file and the Unity version belong to a bug only: another type sends neither
export const bugExtras = (type, { file, unity }) => (type === 'bug' ? { file, unity } : { file: null, unity: '' });

// a bug report needs a release to name: while the product has none (`versions: []`), only Question and Suggestion can be sent
export const blocksBug = (s) => s.type === 'bug' && Array.isArray(s.versions) && s.versions.length === 0;

export function messageError(text) {
  const n = text.trim().length;
  if (n === 0) return "Write a few words here — I can't help without them.";
  if (n > MAX_MESSAGE) return "That's too long for the form — please email me instead.";
  return '';
}

export function canSend(s) {
  return messageError(s.message) === '' && !blocksBug(s);
}

export const REASONS = {
  offline: 'no connection',
  check: "the check didn't pass",
  limit: 'too many messages — wait a minute',
  file: 'the file is too big or of the wrong type',
  server: 'something went wrong on my side',
};

export const sendError = (reason) => `Couldn't send it — ${REASONS[reason] ?? REASONS.server}. Try again, or email me instead.`;

// what the Worker's answer means for the person: `status` is null when the request never got an answer
export function reasonFor(status, error) {
  if (status === null) return 'offline';
  if (status === 403 && error === 'check') return 'check';
  if (status === 429) return 'limit';
  if (status === 413 || status === 415) return 'file';
  return 'server';
}

// the line under the type switch: the type's own hint, or for a bug on a product without releases the reason it is closed
export function hintFor(type, product) {
  if (blocksBug({ type, versions: product.versions })) {
    return `${product.name} isn't released yet — bug reports open with its first release. Questions and suggestions are welcome.`;
  }
  return formState(type).hint;
}

export function productFromQuery(search, keys) {
  const p = new URLSearchParams(search).get('product');
  return keys.includes(p) ? p : keys[0];
}

// `> send bug · ui-line-chart@0.9.14 + 1 file ok`; the version is only for a bug
export function doneLine(s) {
  const version = s.type === 'bug' ? `@${s.version}` : '';
  return `> send ${s.type} · ${s.product}${version}${s.attached ? ' + 1 file' : ''} ok`;
}
