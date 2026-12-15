import { reasonFor } from './form-state.js';

// Sends a report to the Worker; never throws: the answer is `{ ok: true }` or `{ ok: false, reason }`.
export async function sendReport({ type, product, version, unity, message, file, token }, { endpoint, fetch = globalThis.fetch } = {}) {
  const body = new FormData();
  for (const [name, value] of Object.entries({ type, product, version, unity, message, token })) body.append(name, value ?? '');
  if (file) body.append('file', file);

  let res;
  try {
    // no headers of our own: the browser sets the multipart boundary, and the request stays "simple" (no CORS preflight)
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
