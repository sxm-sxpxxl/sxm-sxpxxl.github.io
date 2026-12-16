// the contact tab: the product switch for the whole page, the form (sent to the Worker, guarded by Turnstile) and the email copy.
// Every listener is added through on() and removed by unmount().
//
// Known issues and FAQ follow the product through the page element #p-contact:
//   page.dataset.product        the key of the product shown now (set before the first listener runs)
//   'productchange' event       bubbles from #p-contact on every switch; event.detail = { product: key, name }
// A link to a record (#ki-3-… / #faq-2-…) picks its product, opens it and scrolls to it, on mount and, when the router
// only changes the hash on the open page, through the 'samepage' event app.js dispatches on #page (preventDefault = handled).
import { formState, validateFile, canSend, messageError, sendError, blocksBug, bugExtras, hintFor, NOT_RELEASED, productFromQuery, doneLine } from '../contact/form-state.js';
import { sendReport } from '../contact/send.js';
import { mountTurnstile } from '../contact/turnstile.js';
import { copyText, copySay } from '../copy.js';
import { parseDeepLink, countsFor, listParts } from '../contact/issues.js';
import { quietScene } from '../live/quiet.js';
import { createFolder } from '../sxm/fold.js';
import { recordFold, rowFold } from '../contact/unfold.js';
import { mountGlow } from '../contact/glow.js';
import { sendOff, comeBack } from '../contact/envelope.js';
import { createEnvelopeSound } from '../sound/envelope-sound.js';

// the words of a type's hint that are a link, and the section each one scrolls to
const HINT_LINKS = [['known issues ↓', '#ki'], ['FAQ ↓', '#faq']];
const ADDRESS_FALLBACK = () => (matchMedia('(hover: none) and (pointer: coarse)').matches ? 'selected'
  : /Mac|iPhone|iPad/.test(navigator.platform) ? 'press ⌘C' : 'press Ctrl+C');

let off = [];

// the third argument is for tests: the motions, the timer and the envelope's sound
export function mount(root, ctx, {
  animate = (el, keyframes, options) => el.animate(keyframes, options),
  wait = (ms) => new Promise((r) => setTimeout(r, ms)),
  envelopeSound = createEnvelopeSound,
} = {}) {
  const on = (el, type, fn, opts) => {
    el.addEventListener(type, fn, opts);
    off.push(() => el.removeEventListener(type, fn, opts));
  };
  // a segment button: a click, or Enter / Space on it, which clicks it: the action runs once, and the click sound is heard
  const press = (el, fn) => {
    on(el, 'click', fn);
    on(el, 'keydown', (e) => {
      if (e.key !== 'Enter' && e.key !== ' ') return;
      e.preventDefault();
      el.click();
    });
  };
  // the background is quiet: a still grain and darker edges
  if (ctx.live) {
    ctx.live.use(quietScene({ canvas: ctx.live.canvas }));
    off.push(() => ctx.live.use(null));
  }
  const $ = (id) => root.querySelector(`#${id}`);
  const page = root.querySelector('#p-contact');
  const cf = $('cf'), wrap = $('cfWrap'), msg = $('cfMsg'), unity = $('cfUnity');
  // the package version is a <select>, or the text «not released yet» for a product without releases; one of them is in the page
  const pkgNow = $('cfPkg');
  const pkg = pkgNow.tagName === 'SELECT' ? pkgNow : document.createElement('select');
  const noRelease = pkgNow.tagName === 'SELECT' ? document.createElement('span') : pkgNow;
  pkg.id = 'cfPkg';
  noRelease.className = 'cf-nov';
  noRelease.textContent = NOT_RELEASED;
  const hint = $('cfHint'), err = $('cfErr'), sendErr = $('cfSendErr');
  const products = JSON.parse($('contact-data').textContent);
  const rich = typeof CSS !== 'undefined' && CSS.supports('appearance', 'base-select');
  let alive = true;
  off.push(() => { alive = false; });
  // the sent letter folds into an envelope and flies off (envelope.js), with its sound (the recording is asked for
  // once you write, so it is in by the time you send); leaving the page mid-flight takes it all away
  const prodRow = root.querySelector('.cf-pick');
  const paper = ctx.audio ? envelopeSound(ctx.audio) : null;
  let flight = null;
  off.push(() => { if (flight) flight.cancel(); flight = null; if (paper) paper.stop(); });
  // the field you write in glows at its edge (see glow.js); the chips don't
  const glow = mountGlow({
    root, fields: [msg, pkg, unity], doc: document, win: window, reduced: ctx.reducedMotion,
    sent: () => wrap.classList.contains('cf-sent'), off: () => !!flight,
    raf: (fn) => requestAnimationFrame(fn), caf: (h) => cancelAnimationFrame(h), now: ctx.now,
  });
  off.push(() => glow.stop());
  // the cursor goes to the message field, so you can type at once; not on a touch screen, where it would pop the keyboard
  const touch = matchMedia('(pointer: coarse)').matches || matchMedia('(hover: none)').matches;
  const toMessage = () => {
    if (touch || wrap.classList.contains('cf-sent') || !msg.getClientRects().length) return;
    msg.focus({ preventScroll: true });
    glow.pick(msg);
  };

  // ---------- product: for the whole page ----------
  const prodSpans = [...root.querySelectorAll('#cfProd [data-p]')];
  const keys = products.map((p) => p.key);
  let product = productFromQuery(`?${ctx.params}`, keys);

  // the latest version comes first, is preselected and carries a "latest" tag (" · latest" in the system list; where the
  // select can be customized, a <button><selectedcontent> shows the picked option in the closed field, tag and all)
  const fillVersions = () => {
    const { versions } = products.find((p) => p.key === product);
    const shown = versions.length ? pkg : noRelease, other = versions.length ? noRelease : pkg;
    if (!shown.isConnected) { other.replaceWith(shown); shown.id = 'cfPkg'; other.removeAttribute('id'); }
    const label = shown.closest('.cf-f').querySelector('label');
    if (versions.length) label.htmlFor = 'cfPkg'; else label.removeAttribute('for'); // a label next to plain text has nothing to point at
    if (!versions.length) return;
    const list = versions.map((v, k) => {
      const o = document.createElement('option');
      o.value = v;
      o.append(v);
      if (!k) {
        const tag = document.createElement('span'), dot = document.createElement('i');
        tag.className = 'cf-tag';
        dot.textContent = ' · ';
        tag.append(dot, 'latest');
        o.append(tag);
      }
      return o;
    });
    if (rich) {
      const b = document.createElement('button');
      b.type = 'button';
      b.append(document.createElement('selectedcontent'));
      list.unshift(b);
    }
    pkg.replaceChildren(...list);
    if (list.length) pkg.value = pkg.querySelector('option').value;
  };
  const showProduct = () => {
    for (const s of prodSpans) s.classList.toggle('on', s.dataset.p === product);
    page.dataset.product = product;
  };
  const announce = () => page.dispatchEvent(new CustomEvent('productchange', {
    bubbles: true, detail: { product, name: products.find((p) => p.key === product).name },
  }));
  showProduct();
  if (product !== keys[0]) fillVersions();
  let refreshType = () => {}; // set below, once the type switch exists: the hint and Send depend on the product too
  const switchTo = (key) => {
    if (key === product) return;
    product = key;
    showProduct();
    fillVersions();
    refreshType();
    const url = new URL(location.href);
    url.searchParams.set('product', product);
    history.replaceState(history.state, '', url); // same page, same tab; the router only needs to know the new address
    if (ctx.sync) ctx.sync(url.href);
    announce();
    glow.wake(); // the package select may have come back
  };
  // a chip picked: the product (or type) changes and the cursor goes to the message
  for (const s of prodSpans) press(s, () => { switchTo(s.dataset.p); toMessage(); });

  // ---------- type ----------
  const typeSpans = [...root.querySelectorAll('#cfType [data-t]')];
  const type = () => typeSpans.find((s) => s.classList.contains('on')).dataset.t;
  const sendBtn = $('cfSend');
  let sending = false;
  let token = null; // the Turnstile token: one send per token, a new one after every try
  const current = () => products.find((p) => p.key === product);
  // a bug on a product without releases cannot be sent; no token yet: «checking…»; the request is on its way: «sending…»
  const refreshSend = () => {
    sendBtn.disabled = sending || !token || blocksBug({ type: type(), versions: current().versions });
    sendBtn.textContent = sending ? 'sending…' : token ? 'Send →' : 'checking…';
  };
  const renderHint = (text) => {
    hint.replaceChildren();
    hint.classList.toggle('off', !text);
    const link = HINT_LINKS.find(([phrase]) => text.includes(phrase));
    if (!link) { hint.append(text); return; }
    const [phrase, target] = link, at = text.indexOf(phrase);
    const a = document.createElement('a');
    a.href = target;
    a.textContent = phrase;
    hint.append(text.slice(0, at), a, text.slice(at + phrase.length));
  };
  const applyType = (t) => {
    const s = formState(t);
    for (const x of typeSpans) x.classList.toggle('on', x.dataset.t === t);
    $('cfBug').classList.toggle('off', !s.bugFields);
    $('cfMsgL').textContent = s.label;
    msg.placeholder = s.placeholder;
    renderHint(hintFor(t, current()));
    refreshSend();
    glow.wake(); // the bug-only fields have shown or hidden
  };
  refreshType = () => applyType(type());
  if (blocksBug({ type: type(), versions: current().versions })) refreshType();
  for (const s of typeSpans) press(s, () => { applyType(s.dataset.t); toMessage(); });
  // the hint's link scrolls smoothly to its section (the sections are on this page; if one is missing the link is left alone)
  on(hint, 'click', (e) => {
    const a = e.target.closest('a[href^="#"]');
    const target = a && root.querySelector(a.getAttribute('href'));
    if (!target) return;
    e.preventDefault();
    target.scrollIntoView({ behavior: ctx.reducedMotion ? 'auto' : 'smooth', block: 'center' });
  });

  // ---------- fields ----------
  const filled = (el, yes) => el.closest('.cf-f').classList.toggle('filled', yes);
  for (const el of cf.querySelectorAll('.opt input:not([type=file]), .opt textarea')) {
    on(el, 'input', () => filled(el, !!el.value.trim()));
  }
  on(msg, 'input', () => {
    if (!messageError(msg.value)) cf.classList.remove('bad');
    if (paper) paper.need();
  });

  // ---------- attachment: click or drop ----------
  const drop = $('cfDrop'), file = $('cfFile'), ferr = $('cfFileErr'), finfo = $('cfFileI'), fname = drop.querySelector('.t');
  const INFO = finfo.textContent, NAME = fname.textContent;
  let attached = null;
  const clear = () => {
    attached = null;
    file.value = '';
    drop.classList.remove('has');
    filled(drop, false);
    fname.textContent = NAME;
    finfo.textContent = INFO;
  };
  const attach = (f) => {
    const r = validateFile(f);
    ferr.classList.toggle('on', !r.ok);
    if (!r.ok) { ferr.textContent = r.error; return; } // the file chosen before stays
    attached = f;
    drop.classList.add('has');
    filled(drop, true);
    fname.textContent = f.name;
    finfo.textContent = r.size;
  };
  on(file, 'change', () => { if (file.files[0]) attach(file.files[0]); });
  on($('cfFileX'), 'click', (e) => {
    e.preventDefault(); // the label would open the file dialog
    e.stopPropagation();
    ferr.classList.remove('on');
    clear();
  });
  on(drop, 'dragover', (e) => { e.preventDefault(); drop.classList.add('over'); });
  on(drop, 'dragleave', () => drop.classList.remove('over'));
  on(drop, 'drop', (e) => {
    e.preventDefault();
    drop.classList.remove('over');
    if (e.dataTransfer.files[0]) attach(e.dataTransfer.files[0]);
  });

  // ---------- Turnstile: the token comes on its own and expires; the widget hides itself unless it needs the person ----------
  const ts = mountTurnstile($('cfTs'), cf.dataset.sitekey, {
    onToken: (t) => { token = t; refreshSend(); },
    onReset: () => { token = null; refreshSend(); },
    onFail: () => { if (alive) sendErr.textContent = sendError('offline'); }, // the check cannot load: Send would wait for ever
  });
  off.push(() => ts.remove());
  refreshSend();

  // ---------- send ----------
  on(cf, 'submit', async (e) => {
    e.preventDefault();
    if (sending || flight || !token) return;
    const t = type();
    if (blocksBug({ type: t, versions: current().versions })) return;
    const bad = messageError(msg.value);
    if (bad) { err.textContent = bad; cf.classList.add('bad'); msg.focus(); return; }
    const extras = bugExtras(t, { file: attached, unity: unity.value.trim() }); // a file and a Unity version go with a bug only
    const s = { type: t, product, version: current().versions.length ? pkg.value : '', attached: !!extras.file };
    sending = true;
    if (paper) paper.need();
    sendErr.textContent = '';
    refreshSend();
    const used = token;
    const r = await sendReport({ ...s, message: msg.value.trim(), unity: extras.unity, file: extras.file, token: used },
      { endpoint: cf.dataset.endpoint });
    if (!alive) return; // left the page while sending: the form is gone, leave it alone
    sending = false;
    token = null; // spent, whatever the answer
    if (!r.ok) {
      sendErr.textContent = sendError(r.reason);
      ts.reset(); // a new token comes; Send stays on «checking…» until then
      refreshSend();
      return;
    }
    refreshSend();
    const [, cmd, rest] = doneLine(s).match(/^(> send)(.*) ok$/);
    const line = $('cfDoneLine'), m = document.createElement('span'), ok = document.createElement('span');
    m.className = 'm';
    m.textContent = cmd;
    ok.className = 'ok';
    ok.textContent = 'ok';
    line.replaceChildren(m, `${rest} `, ok);
    const done = $('cfDone');
    // the letter flies off; then the thanks, which take the focus
    flight = sendOff({
      doc: document, win: window, prod: prodRow, form: cf, done, animate, wait, sound: paper || undefined, reduced: ctx.reducedMotion,
      dress: (c) => {   // the clone of the form shows the button as it was pressed, and no Turnstile box
        const b = c.querySelector('[type=submit]'), box = c.querySelector('.cf-ts');
        if (b) b.textContent = 'Send →';
        if (box) box.replaceChildren();
      },
      land: () => wrap.classList.add('cf-sent'),
    });
    glow.wake(); // the glow goes out at once
    const landed = await flight.finished;
    if (!landed || !alive) return;
    flight = null;
    done.tabIndex = -1;
    done.focus({ preventScroll: true });
    glow.wake();
  });

  // ---------- write another one: the form comes back empty, the product, type and versions stay ----------
  on($('cfAgain'), 'click', () => {
    wrap.classList.remove('cf-sent');
    comeBack({ prod: prodRow, form: cf, animate }); // the product row went with the letter
    msg.value = '';
    err.textContent = '';
    cf.classList.remove('bad');
    clear();
    ferr.classList.remove('on');
    sendErr.textContent = '';
    token = null; // the widget may have refreshed an expired token while the thanks screen was up
    ts.reset(); // a new token comes; Send stays on «checking…» until then
    refreshSend();
    // the cursor goes back to the message, without a scroll; on a touch screen the form itself takes the focus (the
    // button that had it is gone, and a field would pop the keyboard)
    if (touch) { cf.tabIndex = -1; cf.focus({ preventScroll: true }); } else toMessage();
    glow.wake();
  });

  // ---------- the email: a click (or Enter) on the address copies it instead of opening a mail app ----------
  for (const address of root.querySelectorAll('.cf-mail .mail')) {
    const said = address.nextElementSibling, row = address.closest('.cf-send, .cf-done');
    // what copying says goes right after the address; where the row has no room for it there, under the address
    const say = (ok, text) => {
      copySay(said, ok, text, '');
      said.classList.remove('under');
      if (said.getBoundingClientRect().right > row.getBoundingClientRect().right) said.classList.add('under');
    };
    address.setAttribute('role', 'button');
    address.title = 'Copy the address';
    press(address, async (e) => {
      e?.preventDefault(); // not the mailto link: that is only for a page without the script
      if (await copyText(address.textContent)) { say(true, 'copied ✓'); return; }
      const r = document.createRange(); // nothing was copied: select the address, so Ctrl+C does it
      r.selectNodeContents(address);
      const sel = getSelection();
      sel.removeAllRanges();
      sel.addRange(r);
      say(false, ADDRESS_FALLBACK());
    });
  }

  // ---------- known issues and FAQ: only the product shown, a row is a button, "#" copies the link ----------
  // links inside a record body (HTML from Notion) open in a new tab
  for (const a of root.querySelectorAll('.ki-body a[href^="http"]')) { a.target = '_blank'; a.rel = 'noopener noreferrer'; }
  const rows = [...root.querySelectorAll('#ki .ki-r, #faq .ki-r')];
  const kiItems = [...root.querySelectorAll('#ki .ki-r')].map((r) => ({ product: r.dataset.prod, status: r.querySelector('.st').classList[1] }));
  const openSec = root.querySelector('.ki-unfixed'), fixedSec = root.querySelector('#kiFixedSec'), faqTable = root.querySelector('#faqList'); // absent when the whole list is empty
  // the records' unfolding: one motion at a time (see setOpen)
  const folder = createFolder({ animate: (el, kf, opts) => el.animate(kf, opts) });
  off.push(() => folder.settle());
  const showRecords = ({ product: key, name }) => {
    folder.settle(); // a record mid-fold ends where it was going before its product hides or shows
    for (const r of rows) r.classList.toggle('hide', r.dataset.prod !== key);
    for (const b of root.querySelectorAll('.cur-prod')) b.textContent = name;
    const { open, fixed } = countsFor(kiItems, key);
    if (openSec) openSec.querySelector('summary').textContent = `not fixed (${open})`;
    if (fixedSec) fixedSec.querySelector('summary').textContent = `fixed (${fixed})`;
    const faq = rows.filter((r) => r.dataset.prod === key && r.closest('#faq')).length;
    const show = listParts({ open, fixed }, faq);
    if (openSec) openSec.hidden = !show.openSec;
    $('kiNone').hidden = !show.openNone;
    if (fixedSec) fixedSec.hidden = !show.fixedSec;
    if (faqTable) faqTable.hidden = !show.faqTable;
    $('faqNone').hidden = !show.faqNone;
  };
  on(page, 'productchange', (e) => showRecords(e.detail));
  showRecords({ product, name: products.find((p) => p.key === product).name });

  // a record unfolds: its .ki-fold grows (or folds) clipped, border-box. `.open` goes at once on a fold, so the sign and
  // the top of the branch leave in .15 s; the row and the body keep `.folding` until the fold ends
  // (the body stays on screen; the row's padding is moved by the script). Every click first
  // brings the running motion to its end, so no record is ever left half open
  const setOpen = (r, yes, animated) => {
    folder.settle();
    const d = r.nextElementSibling, fold = d.querySelector('.ki-fold');
    r.classList.toggle('open', yes);
    d.classList.toggle('open', yes);
    r.setAttribute('aria-expanded', String(yes));
    if (!animated || !fold || typeof fold.animate !== 'function') return;
    if (!yes) { r.classList.add('folding'); d.classList.add('folding'); }
    const plan = recordFold(fold.scrollHeight, ctx.reducedMotion)[yes ? 'open' : 'close'];
    fold.style.overflow = 'hidden';
    const motions = [{ el: fold, keyframes: plan.keyframes, options: plan.options, done: () => {
      fold.style.overflow = '';
      r.classList.remove('folding');
      d.classList.remove('folding');
    } }];
    // the title row's padding and line move with the fold, so the list below glides instead of jumping
    const row = rowFold(ctx.reducedMotion);
    if (row) {
      const step = row[yes ? 'open' : 'close'];
      for (const td of r.cells || []) if (typeof td.animate === 'function') motions.push({ el: td, keyframes: step.keyframes, options: step.options });
    }
    folder.run(motions);
  };
  for (const r of rows) {
    const a = document.createElement('a');
    a.className = 'ki-anchor';
    a.textContent = '#';
    a.href = `/contact/?product=${r.dataset.prod}#${r.id}`;
    a.title = r.closest('#faq') ? 'Copy link to this answer' : 'Copy link to this issue';
    r.firstElementChild.firstChild.after(a);
    on(a, 'click', async (e) => {
      e.preventDefault(); // not a navigation: the link is for copying
      e.stopPropagation();
      const ok = await copyText(location.origin + a.getAttribute('href'));
      copySay(a, ok, ok ? '# link copied ✓' : "# couldn't copy", '#');
    });
    on(r, 'click', () => setOpen(r, !r.classList.contains('open'), true));
    on(r, 'keydown', (e) => {
      if (e.target !== r || (e.key !== 'Enter' && e.key !== ' ')) return;
      e.preventDefault();
      r.click(); // through the click listener: once, with the click sound
    });
  }

  // a link to a record: its product, open, and in view unless `land` is false. Unknown records and other hashes do nothing (false).
  const openRecord = (hash, smooth, land = true) => {
    const d = parseDeepLink(hash);
    const row = d && rows.find((r) => r.id.split('-', 2).join('-') === `${d.kind}-${d.id}`);
    if (!row) return false;
    switchTo(row.dataset.prod);
    const sec = row.closest('details');
    if (sec) sec.open = true;
    setOpen(row, true, false); // a link lands on the open record: no motion
    if (land) row.scrollIntoView({ behavior: smooth && !ctx.reducedMotion ? 'smooth' : 'auto', block: 'start' });
    return true;
  };
  // "Write to me": the message field takes the focus and the form scrolls to the middle of the screen
  const writeToMe = (hash, smooth, land = true) => {
    if (hash !== '#cfMsg') return false;
    msg.focus({ preventScroll: true });
    if (land) cf.scrollIntoView({ behavior: smooth && !ctx.reducedMotion ? 'smooth' : 'auto', block: 'center' });
    return true;
  };
  on(root, 'samepage', (e) => {
    const hash = e.detail.route.hash;
    if (writeToMe(hash, true) || openRecord(hash, true)) e.preventDefault();
  });
  // under the boot screen the page is pinned to the top: the record opens now, the scroll comes when the boot ends
  // (app.js sends 'samepage' then)
  if (!writeToMe(ctx.hash, true, !ctx.boot)) openRecord(ctx.hash, false, !ctx.boot);
  // the tab opens with the cursor in the message field, without a scroll; a link to a record keeps the focus off it, as
  // before. Under the boot screen that waits for its end, and so does the glow. On arrival through the router this runs
  // after app.js has focused #page
  const record = !!parseDeepLink(ctx.hash);
  if (ctx.afterBoot) off.push(ctx.afterBoot(() => { glow.wake(); if (!record) toMessage(); }));
}

export function unmount() {
  for (const f of off) f();
  off = [];
}
