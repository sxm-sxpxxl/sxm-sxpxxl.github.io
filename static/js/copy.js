// Copying, one way for the whole site: the clipboard, else the old copy command; the label then says what happened.
// Nothing here touches the DOM when the module is imported.

function execCopy(text) {
  const ta = document.createElement('textarea');
  ta.value = text;
  ta.setAttribute('readonly', '');
  ta.style.cssText = 'position:fixed;left:-9999px;top:0;opacity:0';
  document.body.appendChild(ta);
  ta.select();
  let ok = false;
  try { ok = document.execCommand('copy'); } catch { ok = false; }
  ta.remove();
  return ok;
}

export async function copyText(text, env = { clipboard: globalThis.navigator?.clipboard, legacy: execCopy }) {
  if (env.clipboard?.writeText) {
    try { await env.clipboard.writeText(text); return true; } catch { /* fall through to the old command */ }
  }
  return Boolean(env.legacy(text));
}

const timers = new WeakMap();

// says `text` on the element (green with ok), then goes back to `rest` after ms
export function copySay(el, ok, text, rest, ms = 1500) {
  el.textContent = text;
  el.classList.toggle('ok', ok);
  clearTimeout(timers.get(el));
  timers.set(el, setTimeout(() => {
    el.textContent = rest;
    el.classList.remove('ok');
  }, ms));
}
