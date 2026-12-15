# persona — план 3: отправка формы

> **Для исполнителей-агентов:** ОБЯЗАТЕЛЬНЫЙ ПОД-НАВЫК: superpowers:subagent-driven-development (рекомендуется) или
> superpowers:executing-plans — задачу за задачей. Шаги отмечаются чекбоксами (`- [ ]`).

**Цель:** форма на Contact отправляет сообщения: Worker проверяет Turnstile и лимиты, создаёт запись в базе Notion
Inbox с вложением, автор получает письмо о новой записи; форма анонимная (поля email нет) и полностью доступна с
клавиатуры.

**Архитектура:** тот же Cloudflare Worker `worker/index.js` получает адрес `POST /form`: проверяет `Origin`, частоту
(привязка Rate Limiting), размер, поля и первые байты файла, токен Turnstile, затем загружает файл в Notion и создаёт
запись в Inbox, а в конце будит `repository_dispatch` `inbox` — GitHub Action `inbox.yml` пишет комментарий в
закрытую задачу «Inbox» (письмо от бота `github-actions` приходит автору). Страница грузит виджет Turnstile, когда
открыта Contact, и отправляет `FormData` простым запросом без своих заголовков (без предварительного запроса CORS).

**Стек:** Zola 0.23.6, Node 24 (`node --test`, `Request`/`FormData`/`File` встроенные), Cloudflare Workers (Rate
Limiting binding), Cloudflare Turnstile (`api.js?render=explicit`, `siteverify`), Notion API (`Notion-Version:
2022-06-28`: `file_uploads`, `pages`), GitHub REST API и Actions.

**Спека:** `docs/superpowers/specs/2026-11-25-persona-final-design.md` — «Contact (05) → Форма» и «Данные → Базы
Notion», «Правила сборки → Приём формы». Журнал решений — `2026-10-25-persona-design.md`, «Форма без почты» и
«Приём формы» (2026-12-07, 2026-12-15).

## Глобальные ограничения

- Весь код — JavaScript, ES-модули, без npm-зависимостей. Worker — один файл `worker/index.js` без импортов (автор
  вставляет его в панель Cloudflare), всё нужное тестам — именованные экспорты.
- Форма анонимная: ни поля email, ни IP нигде не сохраняются. Worker не пишет в `console.log` ни текст сообщения, ни
  имя файла, ни IP, ни токены — только код события и статус ответа (`form: notion 400`).
- Секреты только в Worker: `NOTION_INBOX_TOKEN`, `TURNSTILE_SECRET` (новые), `GITHUB_TOKEN`, `NOTION_WEBHOOK_SECRET`
  (из плана 2). Не секреты — в `wrangler.toml` `[vars]`: `NOTION_INBOX_DB`, `FORM_ORIGINS`. На странице —
  `config.toml` `[extra.form]`: `endpoint`, `turnstile_sitekey` (ключ сайта публичный).
- Лимиты (точные значения): сообщение 1…5 000 символов после `trim`; вложение до 5 × 1 048 576 байт; тело запроса до
  6 × 1 048 576 байт; версия пакета и Unity — до 32 символов; частота — 3 запроса за 60 с на адрес.
- Коды ответа `POST /form` (тело — JSON): 200 `{"ok":true}`; 400 `{"error":"fields"}`; 403 `{"error":"origin"}` или
  `{"error":"check"}`; 413 или 415 `{"error":"file"}`; 429 `{"error":"limit"}`; 502 `{"error":"server"}` (Notion не
  принял); 503 `{"error":"server"}` (нет секрета). У ответа на разрешённый `Origin` — `Access-Control-Allow-Origin`
  с этим адресом и `Vary: Origin`.
- Тексты страницы — дословно из спеки (раздел «Форма»), их копии — в задачах ниже.
- Сайт не публикуется (план 8).
- Коммиты: `тип: строчное предложение о получившемся состоянии`, без тела, с трейлером
  `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`.

## Свойства Inbox

Имена — константы в `worker/index.js` (`INBOX`), чтобы переименование в Notion правилось в одном месте.

| Свойство | Тип в Notion | Что пишет Worker |
|---|---|---|
| `Title` | title | первые 60 символов сообщения (пробелы схлопнуты), длиннее — обрезка по слову и `…` |
| `Type` | select: Bug / Question / Suggestion | тип с заглавной буквы |
| `Product` | select: UI Line Chart / UI Factory | название продукта |
| `Package version` | rich_text | версия у бага, иначе пусто |
| `Unity version` | rich_text | как ввёл человек, обрезано до 32 символов |
| `Message` | rich_text | сообщение кусками по 2 000 символов (лимит Notion на кусок), разрез — по символам, не по половинкам суррогатной пары |
| `Attachment` | files | загруженный файл, если был |
| `Status` | status, вариант `New` | `New` |
| `Received` | created_time | Notion ставит сам |

## Review Focus

- Файл 5 МиБ: разбор `formData()` и проверка первых байтов укладываются в лимит CPU бесплатного Worker (10 мс) —
  первая же живая отправка в задаче 8 — с файлом около 5 МиБ, при превышении работа останавливается до решения
  автора; доступность привязки Rate Limiting на бесплатном тарифе не подтверждена — код работает и без неё; `.log` Notion может не принять по расширению — Worker
  загружает его как `<имя>.txt` с `text/plain`.
- Токен Turnstile живёт 300 с и одноразовый: человек долго пишет — виджет обновляет токен сам, а после любой неудачной
  отправки страница сбрасывает виджет (`turnstile.reset`) и ждёт новый токен, пока `Send →` подписана `checking…`.
- Двойной щелчок и Enter в поле во время отправки — второй запрос не уходит; уход со страницы во время отправки — ответ
  не трогает размонтированную форму.
- Сообщение с эмодзи ровно на границе 2 000 символов — куски режутся по кодовым точкам; заголовок не обрывает эмодзи.
- Запрос не со страниц сайта (чужой `Origin` или без него) и запрос без Turnstile — 403 до любых обращений к Notion;
  отсутствующая привязка Rate Limiting не роняет приём (проверка пропускается, одна строка в лог).

---

### Задача 1: проверка полей и файла в Worker

**Files:**
- Modify: `worker/index.js`
- Test: `tests/worker-form.test.mjs`

**Interfaces:**
- Produces (экспорты `worker/index.js`):
  - `PRODUCTS = { 'ui-line-chart': 'UI Line Chart', 'ui-factory': 'UI Factory' }`;
  - `INBOX = { title: 'Title', type: 'Type', product: 'Product', version: 'Package version', unity: 'Unity version',
    message: 'Message', attachment: 'Attachment', status: 'Status' }`;
  - `LIMITS = { message: 5000, file: 5 * 1048576, body: 6 * 1048576, short: 32 }`;
  - `validateFields({ type, product, version, unity, message }) → { ok: true, data } | { ok: false }` — `data` =
    `{ type, product, version, unity, message }` после `trim`; `version` обязательна у `bug` (`/^[0-9A-Za-z.+-]{1,32}$/`)
    и обнуляется у остальных типов; `unity` обрезается до 32 символов;
  - `sniffFile(file: File) → Promise<{ ok: true, name, contentType } | { ok: false }>` — расширение (`png`, `jpg`,
    `jpeg`, `txt`, `log`, регистр не важен), размер ≤ `LIMITS.file`, первые байты: png `89 50 4E 47 0D 0A 1A 0A`,
    jpeg `FF D8 FF`, txt/log — первые 4 096 байт (`file.slice`, весь файл не читается) — строгий UTF-8 без байта
    `00`, обрезанный на границе многобайтового символа хвост не считается ошибкой (`TextDecoder` с `fatal` и
    `stream: true`); файл передаётся в Notion тем же объектом `File`, без копирования; `name` — базовое имя без путей, не длиннее 100 символов,
    у `.log` добавлено `.txt`; `contentType` — `image/png`, `image/jpeg`, `text/plain`;
  - `inboxProperties(data, uploadId?) → object` — свойства страницы Notion по таблице «Свойства Inbox».

- [ ] **Шаг 1: тесты** `tests/worker-form.test.mjs`:
  - `PRODUCTS` совпадает с ключами и названиями `data/products.toml` (прочитать файл, регулярками `key =`/`name =`);
  - `validateFields`: вопрос без версии → ok, `version: ''`; баг без версии → не ok; баг `0.9.14` → ok; тип `spam` →
    не ok; продукт `foo` → не ok; сообщение из пробелов → не ok; 5 000 символов → ok, 5 001 → не ok; `unity` из 40
    символов → обрезано до 32; версия `1.0.0;rm` → не ok;
  - `sniffFile`: `new File([PNG_BYTES], 'a.PNG')` → ok `image/png`; png-байты в `a.jpg` → не ok; `Editor.log` с текстом
    → ok, имя `Editor.log.txt`, `text/plain`; txt с байтом `00` → не ok; txt с битым UTF-8 (`FF FE 00`) → не ok;
    `a.gif` → не ok; файл `5 * 1048576 + 1` байт → не ok; имя `../../x.png` → `x.png`;
  - `inboxProperties`: заголовок `"Tooltip  flickers\n at the edge"` → `Tooltip flickers at the edge`; сообщение 4 500
    символов → три куска `rich_text` (2 000, 2 000, 500); сообщение из 1 999 латинских букв и эмодзи `😀` → куски
    1 999 и 1 символ-эмодзи (по кодовым точкам); длинное сообщение → заголовок ≤ 61 символа и кончается `…`;
    `Type.select.name` `Bug`; `Product.select.name` `UI Line Chart`; `Status.status.name` `New`; с `uploadId` →
    `Attachment.files[0]` = `{ type: 'file_upload', file_upload: { id }, name }`, без него `Attachment` нет.
- [ ] **Шаг 2:** `npm test` — новые тесты падают (экспортов нет).
- [ ] **Шаг 3:** реализовать в `worker/index.js`; обработчик `fetch` плана 2 не трогать.
- [ ] **Шаг 4:** `npm test` проходит.
- [ ] **Шаг 5:** коммит `feat: the worker checks form fields and the first bytes of an attached file`.

### Задача 2: приём формы в Worker

**Files:**
- Modify: `worker/index.js`, `worker/wrangler.toml`
- Test: `tests/worker-form.test.mjs`, `tests/worker.test.mjs` (старые тесты не должны сломаться)

**Interfaces:**
- Consumes: задача 1.
- Produces:
  - `dispatchRequest(env, type, payload?)` — при `payload` тело `{"event_type":type,"client_payload":payload}`;
  - `handleForm(request, env, ctx) → Promise<Response>`; `fetch` направляет `POST /form` и `OPTIONS /form` сюда,
    `POST /notion` — как раньше, остальное — 404;
  - `wrangler.toml`: `[vars]` `NOTION_INBOX_DB = ""` (автор вписывает в задаче 8), `FORM_ORIGINS =
    "https://sxm-sxpxxl.github.io,http://127.0.0.1:1111,http://localhost:1111"`; блок
    `[[ratelimits]]` `name = "FORM_LIMIT"`, `namespace_id = "1001"`, `simple = { limit = 3, period = 60 }`;
    `[observability] enabled = true` и `[observability.logs] invocation_logs = false` (свои строки `console.log`, в
    том числе токен проверки Notion, остаются; журнал вызовов с заголовками запроса — нет: в нём мог бы оказаться
    IP). Если автор переходит на `npx wrangler deploy`, `wrangler.toml` становится главным: таймеры, переменные и
    логи должны быть в нём все.

Порядок в `handleForm` (каждый отказ — до следующих шагов, Notion трогается только в шаге 7):
1. `Origin` не из `FORM_ORIGINS` → 403 `origin`. `OPTIONS` с разрешённым `Origin` → 204 с `Access-Control-Allow-Methods:
   POST`.
2. Нет `TURNSTILE_SECRET`, `NOTION_INBOX_TOKEN` или `NOTION_INBOX_DB` → 503 `server`.
3. `env.FORM_LIMIT?.limit({ key: CF-Connecting-IP })` → `success: false` → 429 `limit`; привязки нет → пропуск и
   `console.log('form: no rate limit binding')`.
4. `content-length` > `LIMITS.body` → 413 `file`; `formData()` бросает → 400 `fields`.
5. `validateFields` не ok → 400 `fields`; файл есть и `sniffFile` не ok → 415 `file`.
6. `POST https://challenges.cloudflare.com/turnstile/v0/siteverify` (`application/x-www-form-urlencoded`: `secret`,
   `response` = поле `token`; без `remoteip`) → `success !== true` или `hostname` не из хостов `FORM_ORIGINS` → 403
   `check`; сеть упала → 502 `server`.
7. Файл есть: `POST /v1/file_uploads` `{ filename, content_type }` → `POST /v1/file_uploads/{id}/send` (`FormData`,
   поле `file`) → `POST /v1/pages` `{ parent: { database_id }, properties: inboxProperties(data, id) }`. Любой не-2xx
   → 502 `server` и `console.log('form: notion <status>')`.
8. `ctx.waitUntil(dispatch(env, 'inbox', { type, product }))` → 200 `{"ok":true}`.

- [ ] **Шаг 1: тесты** (поддельный `fetch` отвечает по адресу: siteverify, `file_uploads`, `send`, `pages`, GitHub;
  записывает вызовы):
  - путь целиком с png: 200, вызовы по порядку siteverify → `file_uploads` → `…/send` → `pages` → dispatch; в
    `pages` `parent.database_id` из env и `Attachment` с id загрузки; dispatch с
    `{"event_type":"inbox","client_payload":{"type":"bug","product":"ui-line-chart"}}`; ответ с
    `Access-Control-Allow-Origin: https://sxm-sxpxxl.github.io`;
  - вопрос без файла: `file_uploads` не вызывается;
  - `Origin: https://evil.example` и без `Origin` → 403 `origin`, ни одного вызова `fetch`;
  - нет `TURNSTILE_SECRET` → 503; siteverify `{"success":false}` → 403 `check`, Notion не вызван; siteverify с
    `hostname: "evil.example"` → 403 `check`;
  - `FORM_LIMIT.limit` → `{ success: false }` → 429 `limit`, без вызовов `fetch`; без `FORM_LIMIT` → 200;
  - `content-length: 7000000` → 413; сообщение 5 001 символ → 400; `a.gif` → 415;
  - Notion `pages` 400 → 502 `server`, dispatch не вызван, в логе `form: notion 400` и нет текста сообщения
    (перехват `console.log`, проверка, что ни одна строка не содержит сообщение, имя файла и IP);
  - `OPTIONS /form` с разрешённым `Origin` → 204; `GET /form` → 404; старые тесты `/notion` проходят.
- [ ] **Шаг 2:** `npm test` — новые тесты падают.
- [ ] **Шаг 3:** реализовать, поправить `wrangler.toml`.
- [ ] **Шаг 4:** `npm test` проходит.
- [ ] **Шаг 5:** коммит `feat: the worker takes the contact form, checks turnstile and writes the message to the notion inbox`.

### Задача 3: письмо о новой записи

**Files:**
- Modify: `tools/data/notify.mjs` (вынести поиск задачи)
- Create: `tools/data/inbox-note.mjs`, `.github/workflows/inbox.yml`
- Test: `tests/inbox-note.test.mjs`, `tests/workflows.test.mjs`, `tests/data-changes.test.mjs` или тест `notify`, где
  он сейчас (поведение `notify.mjs` не меняется)

**Interfaces:**
- Produces:
  - `notify.mjs`: `export async function findOrCreateIssue({ fetch, env, repo, title, body }) → Promise<{ number }>` —
    самая ранняя задача с точным заголовком среди `state=all`, иначе создать; `run()` пользуется ею;
  - `inbox-note.mjs`: `export async function run({ env, fetch, log, names }) → 0` — читает `env.INBOX_TYPE` и
    `env.INBOX_PRODUCT`, проверяет по спискам (`bug|question|suggestion`, ключи из `loadNames()`), иначе
    `warning: …` и 0; комментарий в задачу `Inbox` (тело задачи при создании: `New messages from the contact form
    land in the Notion inbox. This issue only says that one arrived.`) с текстом
    `New <type> · <Product name> — open Inbox in Notion.`; ошибка API → `warning: inbox note was not posted: …`, 0;
  - `inbox.yml`: `on: repository_dispatch: types: [inbox]`, `permissions: contents: read, issues: write`,
    `timeout-minutes: 5`, `actions/checkout@v7`, `actions/setup-node@v7` (24), шаг
    `node tools/data/inbox-note.mjs` с `env: INBOX_TYPE: ${{ github.event.client_payload.type }}`,
    `INBOX_PRODUCT: ${{ github.event.client_payload.product }}`, `GITHUB_TOKEN: ${{ secrets.GITHUB_TOKEN }}`,
    `GITHUB_REPOSITORY: ${{ github.repository }}` (значения payload — только через `env`, не внутри `run:`).

- [ ] **Шаг 1: тесты:**
  - `inbox-note`: тип `bug`, продукт `ui-line-chart` → комментарий `New bug · UI Line Chart — open Inbox in Notion.`
    в задачу с заголовком `Inbox` (закрытую из `state=all`); задачи нет → создаётся с телом выше; тип
    `<script>` → предупреждение, без запросов; GitHub 500 → предупреждение и 0;
  - `notify.mjs`: прежние тесты проходят без правок;
  - `workflows`: в `inbox.yml` есть `types: [inbox]`, `issues: write`, `client_payload.type` только в блоке `env:`
    (регулярка: строка `run:` не содержит `${{`).
- [ ] **Шаг 2:** `npm test` — новые тесты падают.
- [ ] **Шаг 3:** реализовать.
- [ ] **Шаг 4:** `npm test` проходит.
- [ ] **Шаг 5:** коммит `feat: a new inbox record leaves a short comment in the inbox issue, which github emails`.

### Задача 4: тексты и проверки формы без DOM

**Files:**
- Modify: `static/js/contact/form-state.js`
- Test: `tests/contact-form.test.mjs`

**Interfaces:**
- Produces:
  - `formState(type)` без поля `note`;
  - `MAX_MESSAGE = 5000`; `NO_PERSONAL = 'No personal details, please — the form is anonymous.'`;
  - `messageError(text) → ''` | `"Write a few words here — I can't help without them."` | `"That's too long for the
    form — please email me instead."`; `canSend(s)` — `messageError(s.message) === ''` и не `blocksBug(s)`;
  - `validateFile(f)` — размер в тексте округляется вверх до десятой: 5 × 1 048 576 + 1 байт → `5.1 MB — the limit is
    5 MB…`; 2.5 MiB → `2.5 MB`; меньше 0.1 → `< 0.1 MB`;
  - `REASONS = { offline: 'no connection', check: "the check didn't pass", limit: 'too many messages — wait a minute',
    file: 'the file is too big or of the wrong type', server: 'something went wrong on my side' }`;
  - `sendError(reason) → "Couldn't send it — <REASONS[reason] ?? REASONS.server>. Try again, or email me instead."`;
  - `reasonFor(status: number | null, error?: string) → keyof REASONS` — `null` → `offline`; 403 + `check` → `check`;
    429 → `limit`; 413/415 → `file`; остальное → `server`.
- [ ] **Шаг 1: тесты** — по каждому пункту выше (точные строки); старые тесты на `note` удалить.
- [ ] **Шаг 2:** тесты падают.
- [ ] **Шаг 3:** реализовать.
- [ ] **Шаг 4:** убрать из `tests/contact.test.mjs` проверку `bug.note` (поле исчезло; остальное о странице правит
  задача 6); `npm test` проходит.
- [ ] **Шаг 5:** коммит `feat: the form copy has no email notes, limits the message and words each send failure`.

### Задача 5: настоящая отправка

**Files:**
- Modify: `static/js/contact/send.js`
- Test: `tests/contact-form.test.mjs`

**Interfaces:**
- Consumes: `reasonFor` из задачи 4; коды ответа из «Глобальных ограничений».
- Produces: `sendReport({ type, product, version, unity, message, file, token }, { endpoint, fetch = globalThis.fetch })
  → Promise<{ ok: true } | { ok: false, reason }>` — `FormData` с полями `type`, `product`, `version`, `unity`,
  `message`, `token` и `file` (только если есть); `POST` без своих заголовков, `credentials: 'omit'`; не-JSON ответ
  читается как `server`; `fetch` бросает → `offline`.
- [ ] **Шаг 1: тесты** с поддельным `fetch`: поля `FormData` (без `file`, когда файла нет; с `file`, когда есть);
  `init.headers` нет; 200 `{"ok":true}` → ok; 403 `{"error":"check"}` → `check`; 429 → `limit`; 502 → `server`;
  `fetch` бросает → `offline`; 500 с HTML → `server`.
- [ ] **Шаг 2:** тесты падают.
- [ ] **Шаг 3:** реализовать.
- [ ] **Шаг 4:** `npm test` проходит.
- [ ] **Шаг 5:** коммит `feat: the contact form sends its fields to the worker and names what went wrong`.

### Задача 6: форма на странице

**Files:**
- Create: `static/js/contact/turnstile.js`
- Modify: `templates/partials/contact-form.html`, `static/js/pages/contact.js`, `sass/_contact.scss`, `config.toml`
- Test: `tests/contact.test.mjs`, `tests/contact-form.test.mjs`

**Interfaces:**
- Consumes: задачи 4 и 5.
- Produces:
  - `config.toml`: `[extra.form]` `endpoint = "https://persona.sxm-sxpxxl.workers.dev/form"`, `turnstile_sitekey =
    "1x00000000000000000000AA"` (тестовый ключ Cloudflare; настоящий автор даёт в задаче 8);
  - форма: `<form … data-endpoint="…" data-sitekey="…">`; под сообщением `<div class="cf-note">` с `NO_PERSONAL`;
    над кнопкой `<div class="cf-ts" id="cfTs"></div>` и `<div class="cf-serr" id="cfSendErr" role="alert"></div>`;
    строка у кнопки `Want a reply? Email me at <адрес-кнопка>`; благодарность `Thanks — I'll do my best to look into
    it. If you need a reply, email me at <адрес-кнопка>.`; блока email (`cfMail`, `cfNote`, класса `mail-hint`) нет;
    `input type=file` без `hidden`, визуально скрыт классом `sr` (`sass/_shell.scss:75`), рамка фокуса — у
    `.cf-drop:focus-within`, как у остальных полей с клавиатуры (`:focus-visible` плана 2);
  - `turnstile.js`: `mountTurnstile(el, sitekey, { onToken, onReset }) → { reset(), remove() }` — грузит
    `https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit` один раз на страницу (повторный mount
    ждёт тот же промис), `turnstile.render(el, { sitekey, theme: 'dark', appearance: 'interaction-only', callback,
    'expired-callback', 'error-callback' })`; истёк или ошибка → `onReset()`; `remove()` вызывает
    `turnstile.remove(id)`.
- Поведение `contact.js`:
  - `Send →` недоступна и подписана `checking…`, пока нет токена; `sending…` — пока идёт запрос; иначе `Send →`;
  - отправка: `messageError` не пуст → прежняя инлайн-ошибка (её текст теперь из `messageError`); иначе
    `sendReport(…, { endpoint })`; ok → строка `> send … ok` и благодарность, как сейчас; не ok → `sendError(reason)` в
    `#cfSendErr`, поля и файл остаются, `turnstile.reset()`, кнопка снова `checking…` до нового токена;
  - неподходящий второй файл показывает ошибку, но уже выбранный файл остаётся (сейчас `clear()` — убрать);
  - копирование адреса работает в обеих строках (`row = address.closest('.cf-send, .cf-done')`);
  - `unmount()` снимает виджет (`remove()`); ответ, пришедший после ухода со страницы, ничего не трогает.
- [ ] **Шаг 1: тесты** сборки (`tests/contact.test.mjs`): старые проверки `or skip the form and email me at …` и
  `placeholder="you@example.com"` удалить; на `/contact/` нет `cfMail`, `you@example.com`, `Without an
  email`, `or skip the form`; есть `No personal details, please — the form is anonymous.`, `Want a reply? Email me
  at sxm.sxpxxl.dev@gmail.com`, `If you need a reply, email me at sxm.sxpxxl.dev@gmail.com.`, `id="cfTs"`,
  `id="cfSendErr"`, `data-endpoint="https://persona.sxm-sxpxxl.workers.dev/form"`, `data-sitekey="1x00000000000000000000AA"`;
  у `id="cfFile"` нет атрибута `hidden`; адрес-кнопок `.cf-mail .mail` на странице два.
- [ ] **Шаг 2:** тесты падают.
- [ ] **Шаг 3:** реализовать.
- [ ] **Шаг 4:** `npm test` проходит; `zola check` чистый.
- [ ] **Шаг 5:** проверка в браузере (`zola serve`, Contact; запрос подменить через `javascript_tool`, переопределив
  `fetch` для адреса формы): тестовый ключ даёт токен → `Send →`; ответ 429 → строка `Couldn't send it — too many
  messages — wait a minute. Try again, or email me instead.`, текст и файл на месте, кнопка снова `checking…`, затем
  `Send →`; ответ ok → `> send question · ui-line-chart ok` и благодарность; Tab доходит до `+ attach a file`, рамка
  видна, Enter открывает выбор файла; второй файл `a.gif` после `shot.png` — ошибка, `shot.png` остаётся.
- [ ] **Шаг 6:** коммит `feat: the contact form is anonymous, sends through turnstile and keeps what you typed when sending fails`.

### Задача 7: шаги автора и перенос в план 8

**Files:**
- Modify: `worker/README.md`, `docs/superpowers/plans/2026-11-25-persona-roadmap.md`
- Test: нет (документ)

**Interfaces:**
- Produces: в `worker/README.md` раздел «Форма (план 3)» по шагам задачи 8 ниже и «Как проверить форму»; в дорожной
  карте раздел «Перенесено из плана 3»: **план 8** — убрать `localhost` и `127.0.0.1` из имён виджета Turnstile и из
  `FORM_ORIGINS`; план 3 в таблице «Что делает только автор» — по задаче 8; «Входящие» в дорожной карте → Inbox. В
  README — тот же порядок «до слияния / после слияния», что в задаче 8.
- [ ] **Шаг 1:** написать оба текста.
- [ ] **Шаг 2:** коммит `docs: the worker readme walks through the form setup and the roadmap carries its launch cleanup`.

### Задача 8: живое подключение — с автором

Не отдаётся субагенту: секреты и панели вводит автор, исполнитель ведёт по шагам и проверяет.

GitHub запускает `repository_dispatch` только у workflow из ветки по умолчанию (как в плане 2), поэтому письма
проверяются после слияния; всё остальное — до него.

**До слияния:**

1. Notion: база Inbox (по таблице «Свойства Inbox») в разделе «Обратная связь», рядом с Known Issues и FAQ; отдельная
   интеграция `persona form` с правами Insert content и Update content (без Read content: по документации Notion
   загрузку файла даёт любое из двух, а свойство файлов — Update content), подключённая к одной Inbox; её токен и id
   базы.
2. Cloudflare Turnstile: виджет `persona form`, режим Managed, имена `sxm-sxpxxl.github.io`, `localhost`,
   `127.0.0.1`; ключ сайта — в `config.toml` (коммит исполнителя), секретный ключ — секрет Worker `TURNSTILE_SECRET`.
3. Worker: секреты `NOTION_INBOX_TOKEN`, `TURNSTILE_SECRET`; переменные `NOTION_INBOX_DB`, `FORM_ORIGINS`; привязка
   Rate Limiting `FORM_LIMIT` (`npx wrangler deploy` из `worker/` берёт её из `wrangler.toml`; если в панели такой
   настройки нет и wrangler недоступен — работать без неё, это предусмотрено); новый `worker/index.js`.
4. Первая живая отправка — сразу баг с png около 5 МиБ (самый тяжёлый случай для лимита CPU 10 мс). Ошибка 1102 или
   «exceeded CPU» в логах — стоп: решаем с автором (меньший лимит файла или другой путь), прежде чем идти дальше.
5. Логи: открыть запись о вызове `/form` в Observability и убедиться, что в ней нет IP (`cf-connecting-ip`,
   `x-real-ip`, `x-forwarded-for`) — в `wrangler.toml` журнал вызовов выключен (`invocation_logs = false`), в панели —
   то же самое, если Worker правится там. IP в логах есть — выключить, пока его нет.
6. Живая проверка с `zola serve` на `127.0.0.1:1111`: вопрос без файла, предложение с `.log` — записи в Inbox с
   правильными свойствами и файлами (вместе с шагом 4 — три); четвёртая отправка подряд в течение минуты → `too many
   messages — wait a minute` (если привязка есть); запрос из консоли браузера с другой страницы → 403.

**После слияния:**

7. Слияние `feature/TASK-5` в `main` (автор).
8. Ещё одна отправка → `inbox.yml` создаёт задачу `Inbox` с комментарием, приходит письмо «New … · … — open Inbox in
   Notion.»; автор закрывает и запирает задачу, как «Site updates»; следующая отправка — комментарий в закрытую
   задачу и письмо. Тестовые записи в Inbox удалить.
9. Тег `v0.3.0-alpha` на коммите слияния — по слову автора.
