import { reasonFor } from './form-state.js';

// Sends a report to the Worker; never throws: the answer is `{ ok: true }` or `{ ok: false, reason }`.
export async function sendReport({ type, product, version, unity, message, file, token }, { endpoint, fetch = globalThis.fetch } = {}) {
  // one body: a JSON line with the fields, "\n", then the file as it is; JSON.stringify never writes a raw line break
  const head = { type, product, version: version ?? '', unity: unity ?? '', message, token: token ?? '', file: file ? { name: file.name, size: file.size } : null };
  const body = new Blob([JSON.stringify(head) + '\n', ...(file ? [file] : [])]);

  let res;
  try {
    // a Blob without a type: the browser sends no Content-Type, so the request stays "simple" (no CORS preflight)
    res = await fetch(endpoint, { method: 'POST', body, credentials: 'omit' });
  } catch {
    return { ok: false, reason: reasonFor(null) };
  }

  let data = null;
  try {
    data = await res.json();
  } catch {
    // not JSON: the status alone tells what to say
  }
  if (res.status >= 200 && res.status < 300 && data?.ok === true) return { ok: true };
  return { ok: false, reason: reasonFor(res.status, data?.error) };
}
