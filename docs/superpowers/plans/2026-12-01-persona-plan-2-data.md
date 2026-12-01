# persona — план 2: данные

> **Для исполнителей-агентов:** ОБЯЗАТЕЛЬНЫЙ ПОД-НАВЫК: superpowers:subagent-driven-development (рекомендуется) или
> superpowers:executing-plans — задачу за задачей. Шаги отмечаются чекбоксами (`- [ ]`).

**Цель:** данные сайта — Known issues, FAQ, версии пакетов, минимальная Unity, цена и ссылка Asset Store — собираются
сами из Notion и GitHub; сборку запускают правка в Notion, тег пакета, таймер и кнопка; сайт пока не публикуется.

**Архитектура:** скрипт `tools/data/build-data.mjs` (Node 24, встроенный `fetch`) читает Notion и GitHub и пишет
файлы данных в схеме плана 1 в указанную папку; в репозитории остаются файлы-образцы, на которых идут тесты. Живые
поля продуктов вынесены из `data/products.toml` в `data/live.json`. GitHub Action `site.yml` собирает данные и сайт,
сравнивает данные с прошлой удачной сборкой через кэш Actions и при совпадении останавливается. Cloudflare Worker
`worker/index.js` принимает уведомления Notion и по таймеру будит сборку через `repository_dispatch`.

**Стек:** Zola 0.23.6, Node 24 (`node --test`, `fetch`, `crypto.subtle`), GitHub Actions (`actions/cache`), Notion API
(`Notion-Version: 2022-06-28`), GitHub REST API (`X-GitHub-Api-Version: 2022-11-28`), Cloudflare Workers (cron
triggers).

**Спека:** `docs/superpowers/specs/2026-11-25-persona-final-design.md`, раздел «Данные» (решения 2026-12-01 о запуске
и сбоях — там же). Журнал решений — `2026-10-25-persona-design.md`, раздел «Данные: откуда берутся…».

## Глобальные ограничения

- Весь код — JavaScript, ES-модули, без npm-зависимостей (Worker тоже — один модуль без сборщика).
- Файлы-образцы в `data/` не меняются скриптом в репозитории: `build-data.mjs` пишет только в папку из обязательного
  `--out`; в CI это рабочая копия Action, которая никуда не коммитится. Тесты (`npm test`) идут на образцах.
- Сайт не публикуется: `site.yml` заканчивается сборкой Zola. Публикация — план 8.
- Секреты только в секретах GitHub и Worker, никогда в репозитории: `NOTION_TOKEN`, `GH_DATA_TOKEN` (GitHub
  Actions сайта); `GITHUB_TOKEN`, `NOTION_WEBHOOK_SECRET` (Worker); `SITE_DISPATCH_TOKEN` (репозитории пакетов).
- Сбой источника (нет ответа, не-2xx после повторов, 401) — выход с кодом 1 до сборки Zola. Несоответствия данных —
  предупреждения: строки `warning: …` в stdout и список в `$GITHUB_STEP_SUMMARY`, код выхода 0. Пустой ответ — норма.
- Повторы: на 429 и 5xx — до 3 повторов, пауза из `Retry-After` или 1 с, 2 с, 4 с.
- Весь текст из Notion экранируется; HTML собирается только из белого списка: `p`, `h4`, `ol`, `ul`, `li`, `b`, `i`,
  `code`, `pre`, `a href` (только `http:`, `https:`, `mailto:`), `img src alt`. Остальные блоки — пропуск и
  предупреждение.
- Схема файлов данных — как в плане 1 (поля `data/known-issues.json`, `data/faq.json` не меняются).
- Тире в диапазоне версий — « – » (U+2013 с пробелами), как в образцах.
- Коммиты: `тип: строчное предложение о получившемся состоянии`, без тела, с трейлером
  `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`.

## Предварительно (делает или даёт автор)

- К задаче 6: id трёх баз Notion (Known issues, FAQ, продукты); для каждого пакета — репозиторий `owner/name` и путь к
  `package.json` в нём (у UI Line Chart, по памяти, `Packages/com.sxm-tools.ui-line-chart/package.json` — проверить).
- К задаче 9: интеграция Notion, подключённая к трём базам (не к странице проекта и не к «Входящим»); свойства баз по
  разделу «Свойства Notion» ниже; секреты; аккаунт Cloudflare; токены GitHub — по `worker/README.md`.

## Свойства Notion

Имена — константы в `tools/data/records.mjs`, чтобы переименование в Notion правилось в одном месте.

| База | Свойство | Тип | Куда |
|---|---|---|---|
| Known issues | `Title` | title | `title`, `slug` |
| | `ID` | unique_id, префикс `KI` | `id` |
| | `Product` | relation на Products (или select: имя или ключ) | `product` (ключ) |
| | `Status` | select: Investigating / Planned / Fixed / Won't fix | `status` (через правила версий) |
| | `Workaround` | rich_text | `line` |
| | `First affected version`, `Fix version` | rich_text или select | правила версий |
| | `Reported` | date | `reported` (`YYYY-MM-DD`, пусто → `—` и предупреждение) |
| | тело страницы | блоки | `body_html` |
| FAQ | `Question` | title | `question`, `slug` |
| | `ID` | unique_id, префикс `FAQ` | `id` |
| | `Product` | relation на Products (или select: имя или ключ) | `product` (ключ) |
| | тело страницы | блоки | `answer_html` |
| Продукты | `Key` | title | ключ (`ui-line-chart`, `ui-factory`) |
| | `Price` | number (в Notion — доллары): 19.99 → `$19.99`, 20 → `$20`, 0 или пусто → `free`; или текст как есть | `price` (отрицательное число — пусто и предупреждение) |
| | `Asset Store URL` | url | `asset_store_url` (пусто — «coming soon») |

`Note` в Known issues — внутренняя заметка, на сайт не идёт. Запись без `ID`, с неизвестным продуктом или статусом —
пропуск и предупреждение.

## Review Focus

- Notion отвечает 429 при частых запросах — скрипт ждёт `Retry-After` и повторяет, а не роняет сборку.
- Больше 100 записей или блоков, вложенные пункты списков — пагинация по `next_cursor` и дети `has_children` у
  пунктов списка не теряются.
- Ссылки на картинки Notion живут час и меняются при каждом запросе — картинка скачивается в том же запуске, имя файла
  и данные зависят от id блока, а не от ссылки, иначе «nothing changed» не сработает никогда.
- Несколько уведомлений подряд — `concurrency` с `cancel-in-progress`; уведомление без подписи или с чужой — 401.
- Текст Notion с `<`, `&`, кавычками и ссылкой `javascript:` — экранируется, ссылка выбрасывается.

---

### Задача 1: живые поля продуктов — в `data/live.json`

**Files:**
- Create: `data/live.json`
- Modify: `data/products.toml` (убрать `version`, `versions`, `unity`, `price`, `asset_store_url`),
  `templates/components.html` (компонент `product`), `templates/sxm.html`, `templates/contact.html`,
  `templates/partials/contact-form.html`
- Test: `tests/live.test.mjs`

**Interfaces:**
- Produces: `data/live.json` = `{ "products": { "<key>": { "version": str, "versions": [str], "unity": str,
  "price": str, "asset_store_url": str } } }` — значения образцов перенесены из `products.toml` один в один.
  Шаблоны читают его `load_data(path="data/live.json")` и берут поля по `live.products[p.key]` (компоненту продукта
  передаётся вторым аргументом `l`).

- [ ] **Шаг 1: тест.** `tests/live.test.mjs`:
  - `products.toml` не содержит ключей `version`, `versions`, `unity`, `price`, `asset_store_url` (регулярка по
    строкам `^\s*(version|versions|unity|price|asset_store_url)\s*=`).
  - `buildWith({ 'data/live.json': <образец, где у ui-line-chart version "0.9.99", versions ["0.9.99","0.9.14"],
    unity "6.3+", price "$24.99", asset_store_url "https://assetstore.unity.com/packages/x"> })`: на `/` есть
    `0.9.99`, `6.3+`, `$24.99`, кнопка `Asset Store →` с этим адресом, нет `coming soon` у UI Line Chart; на
    `/contact/` в `#cfPkg` первый `<option>` — `0.9.99` с `latest`, в `#contact-data` versions `["0.9.99","0.9.14"]`.
- [ ] **Шаг 2:** `npm test` — новый тест падает (поля ещё в `products.toml`).
- [ ] **Шаг 3:** перенести поля, поправить шаблоны. Если Tera 2 не берёт `live.products[p.key]`, искать продукт
  циклом `{% for k, v in live.products %}{% if k == p.key %}…` — сначала проверить на одном шаблоне.
- [ ] **Шаг 4:** `npm test` — все тесты плана 1 и новый проходят (вывод образцов не изменился).
- [ ] **Шаг 5:** коммит `feat: live product fields live in data/live.json and the templates read them from there`.

### Задача 2: чтение Notion и GitHub

**Files:**
- Create: `tools/data/sources.mjs`
- Test: `tests/data-sources.test.mjs`

**Interfaces:**
- Produces:
  - `class SourceError extends Error` (`source: 'notion' | 'github'`, `status: number | null`);
  - `request(url, init, { fetch, sleep, source }) → Promise<Response>` — повторы по ограничениям; после них не-2xx или
    сетевая ошибка → `SourceError`;
  - `notion({ token, fetch, sleep })` → `{ queryAll(databaseId) → Promise<page[]>, blocksAll(blockId) →
    Promise<block[]> }` (обходит `next_cursor`, у блоков с `has_children` в пунктах списков кладёт детей в
    `block.children`);
  - `github({ token, fetch, sleep })` → `{ tags(repo) → Promise<string[]>, file(repo, path, ref) → Promise<string> }`
    (`tags` — все страницы `per_page=100`; `file` — `Accept: application/vnd.github.raw+json`).

- [ ] **Шаг 1: тесты** с поддельным `fetch` (массив ответов по очереди) и `sleep`, записывающим паузы:
  - 429 с `Retry-After: 2`, затем 200 → результат, паузы `[2000]`;
  - 500 ×4 → `SourceError` с `status 500`, паузы `[1000, 2000, 4000]`;
  - 401 → `SourceError` сразу, без повторов; `fetch` бросает → `SourceError` со `status null`;
  - `queryAll`: два ответа `has_more: true, next_cursor: "c2"` и `has_more: false` → страницы обоих, второй запрос с
    `start_cursor: "c2"`; заголовки `Authorization: Bearer t`, `Notion-Version: 2022-06-28`;
  - `blocksAll`: пункт списка с `has_children: true` → его дети в `children`;
  - `tags`: две страницы (заголовок `Link` с `rel="next"`) → имена обеих.
- [ ] **Шаг 2:** тесты падают (модуля нет).
- [ ] **Шаг 3:** реализовать.
- [ ] **Шаг 4:** `npm test` проходит.
- [ ] **Шаг 5:** коммит `feat: the data tools read notion and github with retries and a clear source error`.

### Задача 3: версии

**Files:**
- Create: `tools/data/versions.mjs`
- Test: `tests/data-versions.test.mjs`

**Interfaces:**
- Produces:
  - `releases(tagNames: string[]) → string[]` — только теги `x.y.z` без суффикса (с `v` или без), без префикса, по убыванию semver; теги с суффиксом пре-релиза (`-alpha`, `-beta`, `-rc.1`) релизами не считаются, остальные («latest», «1.0») пропускаются; `parseTag` по-прежнему разбирает и суффиксные теги (`plain`); без релизов — `[]`;
  - `unityLabel(unity: string) → string` — `"6000.0"` → `"6.0+"`, `"6000.3"` → `"6.3+"`, `"2022.3"` → `"2022.3+"`;
    пусто → `""`;
  - `kiVersions({ status, first, fix }, releases) → { status, version, affects, fix, warnings: string[] }`
    (`status` на входе и выходе: `investigating | planned | fixed | wontfix`).

- [ ] **Шаг 1: тесты** (`R = ['0.9.14','0.9.13','0.9.12','0.9.11','0.9.10']`, `F = ['7.0.2','7.0.1','7.0.0']`):
  - `releases(['v0.9.10','0.9.14','latest','1.0.0-preview','0.9.9'])` → `['0.9.14','0.9.10','0.9.9']`; только суффиксные теги (`v0.9.15-beta`, `v0.8.5-alpha`) → `[]`;
  - без релизов (`[]`): `version '—'`, `affects 'all versions'`, `fix 'planned for 1.0.0'` и без предупреждения «уже вышла»;
  - investigating, first `0.9.12` → `{ version: '0.9.14', affects: '0.9.12 – 0.9.14', fix: '—' }`;
  - planned, first `0.9.10`, fix `0.9.15` → `affects '0.9.10 – 0.9.14'`, `fix 'planned for 0.9.15'`;
  - planned, fix `0.9.13` (уже вышла) → то же оформление и одно предупреждение;
  - wontfix без first → `{ version: '—', affects: 'all versions', fix: 'not planned' }`;
  - fixed, first `7.0.0`, fix `7.0.2` на `F` → `{ status: 'fixed', version: '7.0.1', affects: '7.0.0 – 7.0.1',
    fix: 'in 7.0.2' }`;
  - fixed, fix `0.9.15` (тега нет) на `R` → `status 'planned'`, `fix 'planned for 0.9.15'`, `affects` до `0.9.14`;
  - fixed без fix → `status 'fixed'`, `fix '—'`, предупреждение;
  - first равна последнему тегу → `affects '0.9.14'` (без диапазона);
  - `unityLabel` — три значения выше и пустое.
- [ ] **Шаг 2:** тесты падают.
- [ ] **Шаг 3:** реализовать.
- [ ] **Шаг 4:** `npm test` проходит.
- [ ] **Шаг 5:** коммит `feat: known issue versions, package releases and the unity label are worked out from tags`.

### Задача 4: записи из Notion

**Files:**
- Create: `tools/data/records.mjs`
- Test: `tests/data-records.test.mjs` (страницы Notion — объекты-фикстуры в самом тесте, в форме ответа API)

**Interfaces:**
- Consumes: `kiVersions`, `releases` (задача 3).
- Produces:
  - `PROPS` — имена свойств из таблицы «Свойства Notion»;
  - `slugOf(text) → string` — нижний регистр, буквы и цифры латиницы, остальное `-`, без `-` по краям и подряд;
    `"Can I use UI Factory in a commercial project?"` → `"can-i-use-ui-factory-in-a-commercial-project"`;
  - `plainText(prop) → string` — для title, rich_text, select, url, date (`start`), unique_id (`number`);
  - `productKeyOf(value, products: {key, name}[]) → string | null` — совпадение с ключом или именем;
  - `kiRecord(page, products, releasesByProduct, pageKeys) → { record, warnings }` — поля как в `data/known-issues.json` без
    `body_html` (его добавляет задача 6); `record = null` при пропуске;
  - `faqRecord(page, products, pageKeys) → { record, warnings }` — без `answer_html`;
  - `productLive(page) → { key, price, asset_store_url }`.

- [ ] **Шаг 1: тесты:**
  - `slugOf` — пример выше и `"Tooltip flickers at the chart edge"` → `"tooltip-flickers-at-the-chart-edge"`;
  - страница KI с `ID {prefix:'KI', number:1}`, `Product` select `UI Line Chart`, `Status` `Investigating`,
    `Workaround`, `First affected version` `0.9.12`, `Reported` `2026-10-12` → ровно первая запись образца
    `data/known-issues.json` без `body_html`;
  - статус `Won't fix` → `wontfix`; неизвестный продукт → `record null` и предупреждение с номером записи;
  - без `ID` → `null` и предупреждение; без `Reported` → `reported '—'` и предупреждение;
  - FAQ-страница → первая запись образца `data/faq.json` без `answer_html`;
  - `productLive` → `{ key: 'ui-line-chart', price: '$19.99', asset_store_url: '' }` при пустом url.
- [ ] **Шаг 2:** тесты падают.
- [ ] **Шаг 3:** реализовать.
- [ ] **Шаг 4:** `npm test` проходит.
- [ ] **Шаг 5:** коммит `feat: notion pages become known issue, faq and product records`.

### Задача 5: тела страниц в чистый HTML

**Files:**
- Create: `tools/data/blocks.mjs`
- Test: `tests/data-blocks.test.mjs`

**Interfaces:**
- Produces: `blocksToHtml(blocks, { imageDir: '/img/notion' }) → { html, images: [{ blockId, url, file }], warnings }`.
  `file` — `<id блока без дефисов>.<расширение из пути url, иначе png>`; `src` в HTML — `/img/notion/<file>`.
  Соответствие: paragraph → `<p>`; heading_1/2/3 → `<h4>`; подряд идущие numbered_list_item → один `<ol>`,
  bulleted_list_item → `<ul>`, дети пункта — вложенный список; code → `<pre>` (текст как есть, экранированный);
  image (file или external) → `<img src alt>` (alt — подпись или пусто); rich_text: bold → `<b>`, italic → `<i>`,
  code → `<code>`, `href` с разрешённой схемой → `<a href>`; пустой paragraph — пропуск без предупреждения.

- [ ] **Шаг 1: тесты:**
  - блоки тела записи 1 образца (paragraph, heading_3 «Workaround», два numbered_list_item с bold) → ровно её
    `body_html`;
  - code-блок с `x,y        ← instead of  "x","y"\n0,6` → `<pre>` с `&quot;` (или кавычками как в образце — сверить
    с тем, что пишет Tera) и переводом строки;
  - текст `<script>alert(1)</script> & "q"` → экранирован, тегов `script` нет;
  - ссылка `javascript:alert(1)` → текст без `<a>`, предупреждение; `https://…` → `<a href>`;
  - `toggle` или `callout` → пропуск и предупреждение с типом блока;
  - image file-блок с id `a1b2-…` и url `https://s3…/pic.PNG?X-Amz…` → `images[0].file` `a1b2….png`, в HTML
    `/img/notion/a1b2….png`; два запуска с разными url дают одинаковый HTML.
- [ ] **Шаг 2:** тесты падают.
- [ ] **Шаг 3:** реализовать (экранирование `& < > " '`).
- [ ] **Шаг 4:** `npm test` проходит.
- [ ] **Шаг 5:** коммит `feat: notion page bodies become whitelisted html with their pictures kept by block id`.

### Задача 6: сборка данных целиком

**Files:**
- Create: `tools/data/build.mjs` (без ввода-вывода), `tools/data/build-data.mjs` (CLI), `tools/data/sources.json`
- Modify: `.gitignore` (`/.data-live/` — для пробных локальных запусков)
- Test: `tests/data-build.test.mjs`

**Interfaces:**
- Consumes: задачи 2–5.
- Produces:
  - `tools/data/sources.json` = `{ "notion": { "known_issues": id, "faq": id, "products": id }, "packages": {
    "<key>": { "repo": "owner/name", "package_json": "path" } } }` (значения даёт автор);
  - `buildData({ notion, github, sources, products }) → Promise<{ files: { 'known-issues.json', 'faq.json',
    'live.json' }, images, warnings, hash }>` — `files` — строки JSON с отступом 2 и `\n` в конце; записи по `id`;
    `hash` — sha256 (hex) от трёх файлов и списка `images` (без `url`);
  - CLI: `node tools/data/build-data.mjs --out <dir> --img <dir>`; токены из `NOTION_TOKEN`, `GH_DATA_TOKEN`; без
    `--out` или токена — сообщение и код 2; `SourceError` — сообщение `<source> failed: <status>` и код 1; иначе
    пишет файлы и картинки, печатает предупреждения, дописывает `$GITHUB_STEP_SUMMARY` и `hash=<hash>` в
    `$GITHUB_OUTPUT`, если они заданы.

- [ ] **Шаг 1: тесты** `buildData` с поддельными `notion` и `github` (фикстуры из задач 4–5):
  - на фикстурах, повторяющих образцы, `files['known-issues.json']` и `faq.json` равны образцам из `data/` (после
    `JSON.parse`), `live.json` — образцу задачи 1;
  - тот же вход с другими временными url картинок → тот же `hash`; изменённая цена → другой `hash`;
  - `notion.queryAll` бросает `SourceError` → `buildData` отклоняется им же;
  - пустая база FAQ → `faq.json` `{ "items": [] }`, без предупреждений;
  - CLI без `--out` → код 2 (запуск `node` дочерним процессом).
- [ ] **Шаг 2:** тесты падают.
- [ ] **Шаг 3:** реализовать; картинки качать через тот же `request` (задача 2), в CLI, после `buildData`.
- [ ] **Шаг 4:** `npm test` проходит.
- [ ] **Шаг 5:** коммит `feat: one command builds every data file from notion and github into a given folder`.

### Задача 7: GitHub Action сборки и проверка ссылок

**Files:**
- Create: `.github/workflows/site.yml`, `.github/workflows/links.yml`, `tools/data/check-links.mjs`
- Test: `tests/data-links.test.mjs`, `tests/workflows.test.mjs`

**Interfaces:**
- Produces:
  - `site.yml`: `on: push: branches: [main]`, `workflow_dispatch` и `repository_dispatch: types: [notion,
    package-tag, timer]` (пуш в `main` — это слияние задачи: проверка нового кода на настоящих данных; ветки задач
    проверяет только `ci.yml`; в плане 8 к этому запуску добавится публикация);
    `concurrency: { group: site-data, cancel-in-progress: true }`; `permissions: contents: read`; шаги: checkout,
    Zola 0.23.6 и Node 24 как в `ci.yml`, `build-data.mjs --out data --img static/img/notion` с секретами
    `NOTION_TOKEN`, `GH_DATA_TOKEN`; `actions/cache/restore@v4` с ключом
    `site-last-${{ github.run_id }}` (такого нет) и `restore-keys: site-last-` (берёт последнюю сохранённую метку);
    метка `.site-last` хранит `<github.sha> <hash>`; если она равна текущей и событие не `workflow_dispatch` —
    строка `nothing changed` в сводку и остальные шаги пропускаются; иначе `zola build`, затем запись текущей метки и
    `actions/cache/save@v4` с ключом `site-last-${{ github.run_id }}`;
  - `links.yml`: `workflow_dispatch` и `repository_dispatch: types: [links]`; запускает `check-links.mjs`;
  - `collectLinks({ products, live, etudes, credits }) → [{ url, where }]` — непустые `docs_url`, `github_url`,
    `openupm_url`, `asset_store_url`, `repo` этюдов, ссылки автора;
  - `checkLink(url, { fetch }) → Promise<'ok' | 'broken' | 'unknown'>` — HEAD, при 405 — GET; < 400 → ok; 404, 410,
    5xx после повтора, сетевая ошибка → broken; 401, 403, 429 → unknown;
  - CLI: таблица в сводку; хоть одна `broken` → код 1 (GitHub пришлёт письмо).

- [ ] **Шаг 1: тесты:**
  - `collectLinks` на образцах плюс один `repo` этюда → только непустые адреса, у каждого `where`;
  - `checkLink`: 200 → ok; HEAD 405, GET 200 → ok; 404 → broken; 403 → unknown; `fetch` бросает → broken;
  - `tests/workflows.test.mjs` читает yml как текст: в `site.yml` есть `cancel-in-progress: true`, все три типа
    `repository_dispatch`, `restore-keys: site-last-`, нет `lookup-only`, `workflow_dispatch`, `push` только с `branches: [main]`, нет
    `pages`/`deploy`; в `links.yml` тип `links`;
    в обоих `permissions:` с `contents: read`.
- [ ] **Шаг 2:** тесты падают.
- [ ] **Шаг 3:** реализовать.
- [ ] **Шаг 4:** `npm test` проходит.
- [ ] **Шаг 5:** коммит `feat: github actions build the data and the site on dispatch, skip unchanged data and check links`.

### Задача 8: Cloudflare Worker

**Files:**
- Create: `worker/index.js`, `worker/wrangler.toml`, `worker/README.md`, `worker/notify-site.yml` (образец шага для
  репозиториев пакетов)
- Test: `tests/worker.test.mjs`

**Interfaces:**
- Produces (`worker/index.js`):
  - `default { fetch(request, env, ctx), scheduled(controller, env, ctx) }`;
  - `eventForCron(cron) → 'timer' | 'links' | null` — `"0 4 * * *"` → timer, `"0 5 * * 1"` → links;
  - `verifySignature(body: string, header: string | null, secret: string) → Promise<boolean>` — заголовок
    `X-Notion-Signature: sha256=<hex HMAC-SHA256(body, secret)>`, сравнение без раннего выхода;
  - `shouldRebuild(event) → boolean` — `type` начинается с `page.`;
  - `dispatchRequest(env, type) → { url, init }` — `POST https://api.github.com/repos/${env.SITE_REPO}/dispatches`,
    заголовки `Authorization: Bearer ${env.GITHUB_TOKEN}`, `Accept: application/vnd.github+json`,
    `X-GitHub-Api-Version: 2022-11-28`, `User-Agent: persona-worker`, тело `{"event_type": type}`.
  - `fetch`: только `POST /notion`, иначе 404. Тело с `verification_token` и без `type` — рукопожатие Notion:
    `console.log('notion verification token: ' + token)`, ответ 200. Иначе без `NOTION_WEBHOOK_SECRET` — 503;
    неверная подпись — 401; верная — 200 сразу, `dispatch('notion')` через `ctx.waitUntil`, если `shouldRebuild`.
  - `scheduled`: `ctx.waitUntil(dispatch(eventForCron(controller.cron)))`, при `null` — ничего.
- `wrangler.toml`: `name = "persona"`, `main = "index.js"`, `compatibility_date = "2026-11-01"`,
  `[triggers] crons = ["0 4 * * *", "0 5 * * 1"]`, `[vars] SITE_REPO = "sxm-sxpxxl/sxm-sxpxxl.github.io"`.
- `notify-site.yml`: на `push: tags: ['*']` — `curl` на `/dispatches` с `event_type: package-tag` и секретом
  `SITE_DISPATCH_TOKEN`.
- `README.md`: шаги автора из задачи 9, по-русски.

- [ ] **Шаг 1: тесты** (Node 24: `crypto.subtle` есть; ожидаемая подпись — через `node:crypto` `createHmac`):
  - `verifySignature` — верная, чужая, без заголовка, без `sha256=`;
  - `eventForCron` — два таймера и чужая строка;
  - `shouldRebuild` — `page.properties_updated` true, `database.created` false;
  - `dispatchRequest` — адрес, заголовки, тело;
  - `fetch`: рукопожатие → 200 и строка в `console.log`; `GET /notion` → 404; без секрета → 503; плохая подпись →
    401; верная с `page.content_updated` → 200 и один вызов подменённого глобального `fetch` с телом
    `{"event_type":"notion"}` (промисы из `ctx.waitUntil` собираются и ждутся в тесте);
  - `scheduled` с `"0 5 * * 1"` → один вызов с `links`.
- [ ] **Шаг 2:** тесты падают.
- [ ] **Шаг 3:** реализовать.
- [ ] **Шаг 4:** `npm test` проходит.
- [ ] **Шаг 5:** коммит `feat: a cloudflare worker wakes the site build on notion edits and on its timers`.

### Задача 9: подключение и проверка с настоящими данными

Делают автор и исполнитель вместе; секреты и токены вводит только автор.

- [ ] **Шаг 1 (автор, до слияния):** свойства баз по таблице «Свойства Notion»; интеграция Notion подключена к трём
  базам; `tools/data/sources.json` заполнен id баз и репозиториями пакетов (исполнитель коммитит его в ветку, id не
  секрет). Теги в репозиториях пакетов должны быть вида `vX.Y.Z` или `X.Y.Z`.
- [ ] **Шаг 2 (автор, до слияния):** fine-grained токен GitHub на чтение содержимого репозиториев пакетов → секрет
  `GH_DATA_TOKEN` репозитория сайта; токен интеграции Notion → `NOTION_TOKEN`. Секреты репозитория не зависят от
  ветки, поэтому слияние для них не нужно.
- [ ] **Шаг 3 (до слияния):** локальный запуск с токенами автора: `build-data.mjs --out .data-live --img
  .data-live/img` (токены в окружении, файлы-образцы в `data/` не трогать). Предупреждения читаем вместе с автором и
  правим базы или код, пока они не станут понятными. Просмотр сайта с этими данными: файлы и картинки кладутся во
  временную копию сайта, как делает `buildWith`, и она открывается через `zola serve`; проверить Known issues, FAQ,
  плашки версий и цены, список версий в форме.
- [ ] **Шаг 4:** итоговое ревью ветки, слияние автором (с разрешения автора); пуш в `main` — первый настоящий запуск
  `site.yml`: данные собраны, Zola собрала, в сводке предупреждения понятны автору. Повторный запуск по
  `repository_dispatch` или таймеру с теми же данными и тем же коммитом — `nothing changed`; запуск кнопкой
  собирает всегда.
- [ ] **Шаг 5 (автор, после слияния):** Cloudflare — Worker из `worker/` (через панель или `npx wrangler deploy` с
  разрешения автора на скачивание), секрет `GITHUB_TOKEN` — fine-grained токен на репозиторий сайта с правом
  Contents: write; подписка на уведомления в настройках интеграции Notion на адрес `…/notion`, токен проверки из
  логов Worker → в Notion и в секрет `NOTION_WEBHOOK_SECRET`.
- [ ] **Шаг 6:** правка цены в Notion → в Actions появляется запуск `notion` и доходит до сборки; две правки подряд
  → первый запуск отменён вторым; правка и её откат → вторая сборка идёт (метка последней сборки, а не «собирали
  когда-то»).
- [ ] **Шаг 7 (автор):** `notify-site.yml` в репозитории пакетов с секретом `SITE_DISPATCH_TOKEN`; проверочный тег
  (по выбору автора) → запуск `package-tag`.
- [ ] **Шаг 8:** тег `v0.2.0-alpha`.
