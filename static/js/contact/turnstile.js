// The Cloudflare Turnstile widget for the contact form. The script loads once per page, and only when the form is
// mounted; `win` is the window to load into (tests pass a fake one).
const SRC = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit';
let loading = null;

export function loadTurnstile(win = window) {
  if (win.turnstile) return Promise.resolve(win.turnstile);
  if (!loading) {
    loading = new Promise((resolve, reject) => {
      const s = win.document.createElement('script');
      s.src = SRC;
      s.async = true;
      s.onload = () => (win.turnstile ? resolve(win.turnstile) : reject(new Error('turnstile')));
      s.onerror = () => reject(new Error('turnstile'));
      win.document.head.append(s);
    }).catch((e) => { loading = null; throw e; }); // a failed load can be tried again on the next mount
  }
  return loading;
}

// onToken(token): a fresh token; onReset(): the token is gone (expired, or the check failed), wait for a new one;
// onFail(): the script could not be loaded (blocked or offline), no token will come
export function mountTurnstile(el, sitekey, { onToken, onReset, onFail }, win = window) {
  let id = null, gone = false;
  const ready = loadTurnstile(win).then((ts) => {
    if (gone) return;
    id = ts.render(el, {
      sitekey, theme: 'dark', appearance: 'interaction-only',
      callback: (token) => { if (!gone) onToken(token); },
      'expired-callback': () => { if (!gone) onReset(); },
      'error-callback': () => { if (!gone) onReset(); },
    });
  }).catch(() => { if (!gone) onFail?.(); });
  return {
    reset() {
      if (id !== null) win.turnstile.reset(id);
    },
    remove() {
      gone = true;
      if (id !== null) { win.turnstile.remove(id); id = null; }
    },
    ready,
  };
}
