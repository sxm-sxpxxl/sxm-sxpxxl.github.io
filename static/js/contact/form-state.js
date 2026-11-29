// What the Contact form says and checks, without a DOM.

const TYPES = {
  bug: {
    label: 'what happened and how to reproduce it',
    placeholder: 'The tooltip disappears when I hover the last point.\n\n1. Add a LineChart in UI Builder\n2. Hover the last point…',
    hint: 'Before reporting a bug, check the known issues ↓ — it may already have a workaround.',
    note: "Without an email I can't ask you for details.",
    bugFields: true,
  },
  question: {
    label: 'your question',
    placeholder: 'Can I update the chart from my own script while the game runs?',
    hint: 'It may already be answered — check the FAQ ↓.',
    note: 'Without an email I can only answer in the FAQ.',
    bugFields: false,
  },
  suggestion: {
    label: 'your suggestion',
    placeholder: 'It would be great if the chart could…',
    hint: '',
    note: "Without an email you'll only see it in the changelog.",
    bugFields: false,
  },
};

export const MAX_BYTES = 5 * 1048576;
// .log is accepted quietly (Unity's Editor.log and Player.log); it is not named in the caption or the error
const EXTENSIONS = ['png', 'jpg', 'jpeg', 'txt', 'log'];

export function formState(type) {
  return { ...TYPES[type] };
}

export function validateFile(f) {
  const dot = f.name.lastIndexOf('.');
  const ext = dot < 0 ? '' : f.name.slice(dot + 1).toLowerCase();
  if (!EXTENSIONS.includes(ext)) return { ok: false, error: `${f.name} — only png, jpg or txt, please.` };
  const mb = f.size / 1048576;
  if (f.size > MAX_BYTES) return { ok: false, error: `${f.name} is ${mb.toFixed(1)} MB — the limit is 5 MB. Try a cropped screenshot or a shorter log.` };
  return { ok: true, size: `${mb < 0.1 ? '< 0.1' : mb.toFixed(1)} MB` };
}

export function canSend(s) {
  return s.message.trim().length > 0;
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
