// The boot screen of the first visit: the handle is typed in the header, a terminal log runs, the visitor's click or key
// logs in (and wakes the audio), the tabs light up with the neon's crackle, the tab's theme comes in and the page rises.
//
// The schedule is made of pure functions that return events `{ at, kind, ... }` (`at` in ms from the start of the phase);
// runBoot is the thin executor that plays them on timers. Event kinds:
//   type {text}              the header's handle shows `text`
//   line {key}               a new log line
//   add {line, text}         text appended to the value of a line
//   status {line, text, cls} the status of a line (cls: ok | hint | wait)
//   play {name, gain, rate, direct}   a recording      crackle {direct}   two sparks of the neon
//   tube {target}            a tab (its data-p) or `snd` lights up
//   release                  the tab's theme may come in      gate   the phase before the login ends
//   reveal {open}            the log goes, the page rises on tab `open`
import { crackle as sparks } from './sound/sfx.js';

const BOOTED = 'persona-boot';
export const HANDLE = 'sxm-sxpxxl';
export const OPEN_PATH = { about: '/about', sxm: '/sxm-tools', etudes: '/études', metta: '/metta-corpse', contact: '/contact' };
const NEON = ['sxm', 'etudes', 'metta'];       // these tabs light with the crackle, the others with a low tick
const SAMPLES = ['ui-click', 'ui-tab', 'neon-crackle'];
const READY_MS = 700;                           // the wait for the audio to wake after the login

const between = (rnd, a, b) => a + rnd() * (b - a);

export const shouldBoot = ({ booted, js = true }) => !!js && !booted;

const tick = (at, name, gain, rate) => ({ at, kind: 'play', name, gain, ...(rate === undefined ? {} : { rate }), direct: true });
const status = (at, line, text, cls) => ({ at, kind: 'status', line, text, ...(cls ? { cls } : {}) });
const SESSION = (at) => [
  { at, kind: 'line', key: 'session' },
  { at, kind: 'add', line: 'session', text: `connecting as ${HANDLE}` },
];

// from the start of the page to the login prompt (nothing can sound yet: no gesture)
export function beforeLogin(rnd = Math.random, { prompt = true } = {}) {
  const ev = [];
  let at = 500;
  for (let i = 1; i <= HANDLE.length; i++) { ev.push({ at, kind: 'type', text: HANDLE.slice(0, i) }); at += between(rnd, 60, 130); }
  at += 250;                                    // "Enter"
  ev.push(...SESSION(at), status(at, 'session', ' …'));
  ev.push(status(at += 450, 'session', ' ok', 'ok'));
  at += 200;
  if (prompt) ev.push({ at, kind: 'line', key: 'login' }, status(at, 'login', 'click or press any key', 'wait'));
  ev.push({ at, kind: 'gate' });
  return ev;
}

// from the login on; `heard` is whether the audio is awake (nothing is played otherwise)
export function afterLogin({ heard, wanted, tabs, open = 'sxm', rnd = Math.random }) {
  heard = !!heard && !!wanted;
  const ev = [], snd = (...e) => { if (heard) ev.push(...e); };
  let at = 0;
  if (wanted) {                                 // whoever turned the sound off was not asked to log in: no "password"
    for (let i = 0; i < 8; i++) {
      at += between(rnd, 55, 95);
      ev.push({ at, kind: 'add', line: 'login', text: '•' });
      snd(tick(at, 'ui-click', 0.22, between(rnd, 0.92, 1.08)));
    }
    at += 200;
    ev.push(status(at, 'login', ' ok', 'ok'));
    snd(tick(at, 'ui-tab', 0.3));
  }

  ev.push({ at: at += 120, kind: 'line', key: 'tabs' });
  tabs.forEach((t, k) => {                      // the tabs light one by one, the log lists them
    at += 110;
    ev.push({ at, kind: 'tube', target: t.p }, { at, kind: 'add', line: 'tabs', text: (k ? ' · ' : '') + t.name });
    if (NEON.includes(t.p)) snd({ at, kind: 'crackle', direct: true });
    else snd(tick(at, 'ui-click', 0.16, between(rnd, 0.84, 0.94)));
  });
  ev.push(status(at += 60, 'tabs', ' ok', 'ok'));
  snd(tick(at, 'ui-tab', 0.26));

  at += 160;
  ev.push({ at, kind: 'tube', target: 'snd' }, { at, kind: 'line', key: 'sound' }, { at, kind: 'add', line: 'sound', text: wanted ? 'on' : 'off' });
  if (heard) ev.push(status(at, 'sound', '  ok', 'ok'), tick(at, 'ui-click', 0.2, 1.15));
  else ev.push(status(at, 'sound', wanted ? '  plays from your first click · sound=on turns it off' : '  click sound=off to turn it on', 'hint'));

  ev.push({ at: at += 260, kind: 'line', key: 'open' }, { at, kind: 'add', line: 'open', text: OPEN_PATH[open] }, status(at, 'open', ' …'),
    { at, kind: 'release' });                   // the theme comes in right here
  ev.push(status(at += 300, 'open', ' ok', 'ok'));
  snd(tick(at, 'ui-tab', 0.3));
  ev.push({ at: at += 250, kind: 'reveal', open });
  return ev;
}

// "reduce motion": everything stands at once
export function stillBoot({ heard, wanted = true, open = 'sxm' }) {
  const before = [{ at: 0, kind: 'type', text: HANDLE }, ...SESSION(0), status(0, 'session', ' ok', 'ok')];
  if (wanted) before.push({ at: 0, kind: 'line', key: 'login' }, status(0, 'login', 'click or press any key', 'hint'));
  const after = [{ at: 0, kind: 'add', line: 'login', text: '••••••••' }, status(0, 'login', '  ok', 'ok')];
  if (heard && wanted) after.push(tick(0, 'ui-tab', 0.3));
  after.push({ at: 0, kind: 'release' }, { at: 0, kind: 'reveal', open });
  return { before, after };
}

export function sessionStorageOf(win) {
  try { return win.sessionStorage || null; } catch { return null; }
}
const realTimers = { set: (fn, ms) => setTimeout(fn, ms), clear: (id) => clearTimeout(id) };

export function runBoot(doc, audio, { reduced = false, timers = realTimers, rnd = Math.random, storage = null, crackle = sparks } = {}) {
  const root = doc.documentElement;
  let booted = false;
  try { booted = !!(storage && storage.getItem(BOOTED)); } catch { /* private mode: it shows */ }
  if (!shouldBoot({ booted, js: true })) { root.classList.remove('boot'); return; }
  root.classList.add('booting');                // tells the head's fail-safe that the script is running

  const typed = doc.getElementById('typed'), log = doc.getElementById('bootlog'), sndEl = doc.getElementById('snd');
  const tabEls = [...doc.querySelectorAll('.bar .tab[data-p]')];
  const tabs = tabEls.map((el) => ({ p: el.dataset.p, name: el.textContent.trim().toLowerCase().replace(/\s+/g, '-') }));
  const open = doc.body.dataset.tab;
  const wanted0 = audio.wanted();

  const handles = new Set();
  const later = (fn, ms) => { const id = timers.set(() => { handles.delete(id); fn(); }, Math.round(ms)); handles.add(id); };
  const lines = {};
  let phase = 'before', logged = false, done = false, cancelWait = null;

  const lit = (target) => (target === 'snd' ? sndEl : tabEls.find((el) => el.dataset.p === target));
  function apply(e) {
    switch (e.kind) {
      case 'type': typed.textContent = e.text; break;
      case 'line': {
        const row = doc.createElement('div'), k = doc.createElement('span'), v = doc.createElement('span'), s = doc.createElement('span');
        row.className = 'bl'; k.className = 'k'; v.className = 'v'; s.className = 's';
        k.textContent = e.key;
        row.appendChild(k); row.appendChild(v); row.appendChild(s); log.appendChild(row);
        lines[e.key] = { v, s };
        break;
      }
      case 'add': if (lines[e.line]) lines[e.line].v.textContent += e.text; break;
      case 'status': if (lines[e.line]) { lines[e.line].s.textContent = e.text; lines[e.line].s.className = 's ' + (e.cls || ''); } break;
      case 'play': audio.play(e.name, { gain: e.gain, rate: e.rate, direct: e.direct }); break;   // dropped unless the audio is awake
      case 'crackle': crackle(audio, rnd, { direct: e.direct }); break;
      case 'tube': { const el = lit(e.target); if (el) el.classList.add('tube'); break; }
      case 'release': audio.hold(false); break;
      case 'gate': gate(); break;
      case 'reveal': finish({ reveal: true, open: e.open }); break;
    }
  }
  const run = (events) => events.forEach((e) => later(() => apply(e), e.at));

  function finish({ reveal, open: tab }) {
    if (done) return;
    done = true;
    handles.forEach((id) => timers.clear(id)); handles.clear();
    if (cancelWait) cancelWait();
    doc.removeEventListener('keydown', onInput, true); doc.removeEventListener('click', onInput, true);
    audio.hold(false);
    typed.textContent = HANDLE;
    try { if (storage) storage.setItem(BOOTED, '1'); } catch { /* private mode: the boot may show again */ }
    const clear = () => { log.replaceChildren(); [...tabEls, sndEl].forEach((el) => el && el.classList.remove('tube')); };
    root.classList.remove('boot', 'booting');
    if (!reveal) { clear(); return; }
    root.classList.add('reveal');
    const el = lit(tab);
    if (el) { el.classList.remove('tube'); void el.offsetWidth; el.classList.add('tube'); }   // lights up once more, the flicker restarts
    timers.set(clear, 700);                     // the log has faded by then
    timers.set(() => root.classList.remove('reveal'), 1500);   // so that a later page swap does not rise again
  }

  // resolves (with whether sound is awake) once the audio wakes and the recordings are ready, or after 700 ms
  function whenReady(cb) {
    let over = false, sampling = false, unsub = null, t = null;
    const stop = () => { over = true; timers.clear(t); if (unsub) unsub(); cancelWait = null; };
    const fin = () => { if (over) return; stop(); cb(audio.live()); };
    cancelWait = stop;
    const check = () => {
      if (over) return;
      if (!audio.wanted()) { fin(); return; }   // turned off meanwhile: nothing to wait for
      if (audio.live() && !sampling) { sampling = true; Promise.all(SAMPLES.map((n) => audio.sample(n))).then(fin, fin); }
    };
    t = timers.set(fin, READY_MS);
    unsub = audio.subscribe(check);
    check();
  }

  function enter() {
    if (phase === 'after') return;
    phase = 'after';
    const login = lines.login;
    if (login) { login.s.textContent = ''; login.s.className = 's'; }
    whenReady((heard) => {
      if (done) return;
      const wanted = audio.wanted();
      if (reduced) { stillBoot({ heard, wanted, open }).after.forEach(apply); return; }
      run(afterLogin({ heard, wanted, tabs, open, rnd }));
    });
  }
  function gate() {
    if (logged || !lines.login) enter(); else phase = 'prompt';
  }

  // the login: the capture phase at the document, so that nothing under the click (the tabs, the router, the click sound)
  // sees it; gesture() is called first and synchronously, a browser lets the audio wake only inside the visitor's event
  function onInput(e) {
    if (done) return;
    if (e.type === 'keydown') {
      if (e.repeat) return;                                  // a held key is not a second press
      if (/^F\d+$/.test(e.key)) return;                      // F5, F11 and the like are the browser's
      if (e.key === 'Escape' && phase !== 'after') return;   // Escape cannot wake the audio, so it does not log in
      if ((e.ctrlKey || e.metaKey || e.altKey) && !['Control', 'Meta', 'Alt'].includes(e.key)) return;   // a shortcut is not a login
    }
    audio.gesture();
    e.stopPropagation();
    if (e.preventDefault) e.preventDefault();
    if (phase === 'after') { finish({ reveal: false }); return; }
    logged = true;
    if (phase === 'prompt') enter();
  }

  if (reduced && !wanted0) { finish({ reveal: false }); return; }   // nothing to unlock: straight in
  if (wanted0) { audio.hold(true); SAMPLES.forEach((n) => audio.sample(n)); }
  doc.addEventListener('keydown', onInput, true);
  doc.addEventListener('click', onInput, true);
  if (reduced) { stillBoot({ heard: false, wanted: true, open }).before.forEach(apply); phase = 'prompt'; return; }
  typed.textContent = '';                       // only javascript empties the handle: without it the text stays
  run(beforeLogin(rnd, { prompt: wanted0 }));
}
