# Worker сайта

Cloudflare Worker принимает уведомления Notion и два таймера (каждый день в 04:00 UTC и по воскресеньям в 05:00 UTC: в cron Cloudflare день недели 1 — воскресенье)
и отправляет в репозиторий сайта `repository_dispatch`: `notion`, `timer`, `links`. Тег пакета будит сборку отдельным
шагом `notify-site.yml` в репозитории пакета.

## Шаги

Названия кнопок и разделов в панелях Cloudflare, Notion и GitHub приблизительные: интерфейсы меняются.

0. До слияния ветки `feature/TASK-4` в `main`: добавь в репозиторий сайта секреты `NOTION_TOKEN` и `GH_DATA_TOKEN`
   (секреты репозитория не зависят от ветки), заполни `tools/data/sources.json` (исполнитель закоммитит его в ветку) и
   запусти локально `node tools/data/build-data.mjs --out .data-live --img .data-live/img` со своими токенами. Затем
   слей ветку: пуш в `main` станет первым настоящим запуском `site.yml`. Без секретов и без заполненного
   `sources.json` этот запуск упадёт (`NOTION_TOKEN is not set`) и `main` покраснеет. GitHub запускает
   `repository_dispatch` и показывает кнопку Run workflow только для workflow из ветки по умолчанию, поэтому шаги
   1-7 ниже делай уже после слияния.
1. Заведи аккаунт на cloudflare.com (бесплатного тарифа хватает).
2. Задеплой Worker одним из способов:
   - в панели: Workers & Pages → Create → Worker, вставь содержимое `worker/index.js`, затем в Settings → Triggers
     добавь cron `0 4 * * *` и `0 5 * * 1`, а в Settings → Variables добавь `SITE_REPO` =
     `sxm-sxpxxl/sxm-sxpxxl.github.io`;
   - или из папки `worker/` командой `npx wrangler deploy` (всё берётся из `wrangler.toml`).
3. Создай fine-grained токен GitHub: только репозиторий сайта, право Contents: read and write (для
   `repository_dispatch` нужно именно оно), срок жизни запиши себе. В Worker → Settings → Variables and Secrets
   добавь секрет `GITHUB_TOKEN` с этим токеном (или `npx wrangler secret put GITHUB_TOKEN`).
4. Открой в Cloudflare живые логи Worker (Observability → Live logs): они показывают только запросы, пришедшие, пока
   они открыты.
5. В Notion: notion.so/my-integrations → интеграция сайта → Webhooks → Create a subscription, адрес
   `https://<имя-воркера>.<аккаунт>.workers.dev/notion`, события страниц (page.*).
6. Notion сразу присылает одноразовый токен проверки; в живых логах найди строку `notion verification token: …`.
   Если пропустил, запроси проверку заново (resend verification) в настройках подписки. Вставь токен в Notion
   (Verify) и сохрани его же в Worker как секрет `NOTION_WEBHOOK_SECRET` (`npx wrangler secret put
   NOTION_WEBHOOK_SECRET`). Пока секрета нет, Worker отвечает 503 на все уведомления, кроме этого рукопожатия.
7. В каждом репозитории пакета положи `worker/notify-site.yml` в `.github/workflows/notify-site.yml` и добавь секрет
   `SITE_DISPATCH_TOKEN`. Токен для него создай отдельный, не тот, что у Worker: fine-grained, только репозиторий
   сайта, Contents: read and write, со сроком жизни, который ты запишешь. Когда токен истечёт, это видно по упавшему
   запуску `notify-site` в репозитории пакета (у Worker: по строке `dispatch … failed: 401` в логах).

## Как проверить

Проверки работают только после слияния `feature/TASK-4` в `main` (см. шаг 0).

- Поправь цену в Notion: в Actions репозитория сайта появится запуск `site` по событию `notion`. Две правки подряд:
  первый запуск отменяется вторым.
- Запушь проверочный тег в репозиторий пакета: появится запуск по событию `package-tag`. Если токен неверный, шаг
  `notify-site` упадёт с ошибкой, а не пройдёт молча.
- Если сборка что-то изменила, в задаче «Site updates» репозитория сайта появится комментарий (придёт на почту); холостой
  запуск комментария не оставляет. На почту он приходит, только если автор следит за репозиторием сайта с включёнными
  почтовыми уведомлениями (для своего репозитория так по умолчанию; иначе — Subscribe в самой задаче).
- Таймеры видны в Worker → Settings → Triggers; сработавший запуск виден в Actions как `timer` или `links`.
- Ответ на запрос без подписи (`curl -X POST <worker>/notion -d '{}'`) должен быть 401.

## Форма (план 3)

Тот же Worker принимает `POST /form` с формы на Contact: проверяет `Origin`, частоту, размер и поля, токен Turnstile,
загружает файл в Notion, создаёт запись в базе Inbox и будит `repository_dispatch` `inbox` — `inbox.yml` в репозитории
сайта пишет комментарий в закрытую задачу «Inbox», и на почту приходит письмо. Форма анонимная: поля email нет, IP
нигде не сохраняется. Название и порядок кнопок в панелях приблизительные, как и выше.

GitHub запускает `repository_dispatch` только у workflow из ветки по умолчанию, поэтому письма проверяются после
слияния `feature/TASK-5` в `main`, а всё остальное делается до него. Реальные значения секретов не пиши ни в файлы,
ни в чат: они вводятся только в панелях и в `wrangler secret put`.

### До слияния

1. В Notion создай базу Inbox в разделе «Обратная связь», рядом с Known Issues и FAQ. Свойства (имена важны, Worker
   пишет в них по имени):

   | Свойство | Тип в Notion |
   |---|---|
   | `Title` | title |
   | `Type` | select: Bug / Question / Suggestion |
   | `Product` | select: UI Line Chart / UI Factory |
   | `Package version` | rich text |
   | `Unity version` | rich text |
   | `Message` | rich text |
   | `Attachment` | files & media |
   | `Status` | status, вариант `New` |
   | `Received` | created time |

   Заведи отдельную интеграцию `persona form` (notion.so/my-integrations) с правами Insert content и Update content, без
   Read content (по документации Notion загрузку файла даёт любое из двух, а свойство файлов — Update content) и
   подключи её только к Inbox (меню `…` → Connections). Тебе понадобятся токен интеграции и id базы (длинная часть
   адреса базы до `?v=`).
2. В Cloudflare открой Turnstile и создай виджет `persona form`: режим Managed, имена (hostnames) `sxm-sxpxxl.github.io`,
   `localhost`, `127.0.0.1` (после запуска сайта оставь только `sxm-sxpxxl.github.io`). Ключ сайта (публичный) отдай исполнителю: он заменит в `config.toml` секции `[extra.form]`
   тестовый `turnstile_sitekey = "1x00000000000000000000AA"` и закоммитит. Секретный ключ пойдёт в Worker (шаг 3).
3. В Worker заведи:
   - секреты `NOTION_INBOX_TOKEN` (токен интеграции `persona form`) и `TURNSTILE_SECRET` (секретный ключ Turnstile):
     Settings → Variables and Secrets или `npx wrangler secret put NOTION_INBOX_TOKEN` и `npx wrangler secret put
     TURNSTILE_SECRET` из папки `worker/`;
   - переменные `NOTION_INBOX_DB` (id базы Inbox) и `FORM_ORIGINS` (адреса страниц через запятую; в
     `wrangler.toml` — только `https://sxm-sxpxxl.github.io`; для проверки с `zola serve` временно допиши
     `http://127.0.0.1:1111` в панели и добавь `127.0.0.1` в виджет Turnstile, потом убери оба);
   - привязку Rate Limiting `FORM_LIMIT` (3 запроса за 60 с на адрес): `npx wrangler deploy` из `worker/` берёт её из
     `wrangler.toml`. Если такой настройки в панели нет, а wrangler недоступен, работай без неё: Worker это переживает,
     проверка пропускается, и в лог уходит одна строка;
   - новый `worker/index.js` (вставь в панель или выполни `npx wrangler deploy`).

   Осторожно: `npx wrangler deploy` по умолчанию заменяет переменные из панели значениями из `wrangler.toml`. В
   репозитории `NOTION_INBOX_DB` пуст, а `FORM_ORIGINS` задан по умолчанию, поэтому после деплоя пустой id даст 503 на
   каждую отправку без видимой причины. Либо перед деплоем впиши настоящий id в `NOTION_INBOX_DB` в локальной,
   незакоммиченной правке `worker/wrangler.toml` (id не секрет, но в репозитории он остаётся пустым, не коммить его),
   либо после каждого деплоя заново проверяй переменные `NOTION_INBOX_DB` и `FORM_ORIGINS` в панели. Секреты деплой не
   трогает.

   После задачи 9 плана 3 Worker принимает отправку потоком (заголовок и файл одним телом): вставь код `worker/index.js`
   заново. Больше ничего не меняется: секреты, переменные и привязка те же.

   Секреты `GITHUB_TOKEN` и `NOTION_WEBHOOK_SECRET` остаются из шагов выше. Если `NOTION_INBOX_DB` или секрета нет,
   Worker отвечает форме 503.
4. Первая живая отправка: сразу баг с png около 5 МиБ, самый тяжёлый случай для лимита CPU бесплатного Worker (10 мс).
   Ошибка 1102 или «exceeded CPU» в логах означает остановку: дальше не иди, реши вместе с исполнителем (меньший лимит
   файла или другой путь). Журнал вызовов выключен, и удачная отправка ничего не пишет в лог, поэтому CPU смотри
   в Metrics → CPU time (P99) через несколько минут после отправки: должно быть меньше 10 мс.
5. Логи: в Observability открой запись о вызове `/form` и убедись, что в ней нет IP (`cf-connecting-ip`, `x-real-ip`,
   `x-forwarded-for`). В `wrangler.toml` журнал вызовов выключен (`invocation_logs = false`); если правишь Worker в
   панели, выключи то же самое там. Если IP в логах есть, выключай журнал, пока его нет. Сам Worker пишет в лог только
   код события и статус (например, `form: notion 400`), без текста сообщения и имени файла.
6. Живая проверка с `zola serve` на `127.0.0.1:1111`: вопрос без файла, предложение без файла и баг с `.log` (файл
   бывает только у бага; вместе с шагом 4 — четыре записи в Inbox с правильными свойствами и файлами). Отправки 2–4
   делай кнопкой `write another one`, а не перезагрузкой страницы. Ещё: один маленький `.log` (меньше 1,5 КиБ); файл
   с русским именем и пробелом (например, `скрин 1.png`); текстовый файл 3–4 МиБ, переименованный в `.png`, должен
   дать «the file is too big or of the wrong type» (если страница пишет «no connection» — стоп, сообщи исполнителю);
   четвёртая отправка подряд в течение минуты с большим файлом показывает `too many messages — wait a minute` (если
   привязка есть); запрос из консоли браузера с другой страницы даёт 403.

### После слияния

7. Слей `feature/TASK-5` в `main`.
8. Отправь ещё одно сообщение: `inbox.yml` создаст задачу `Inbox` с комментарием «New … · … — open Inbox in Notion.».
   Задачу создаёт бот `github-actions`, поэтому GitHub не считает тебя участником: нажми справа **Subscribe**, иначе
   писем не будет. Закрой и запри задачу, как «Site updates»; следующая отправка оставит комментарий в закрытой задаче,
   и придёт письмо. Чтобы фильтр Gmail ставил метку на все письма репозитория сайта, а не только на «Site updates»,
   оставь в нём одно условие `list:(sxm-sxpxxl.github.io.sxm-sxpxxl.github.com)`, без темы. Тестовые записи в Inbox
   удали.
9. Тег `v0.3.0-alpha` на `main` ставится по твоему слову.

## Как проверить форму

Коды ответа `POST /form` (тело — JSON), по ним видно, что пошло не так:

| Код | Тело | Когда |
|---|---|---|
| 200 | `{"ok":true}` | запись создана |
| 400 | `{"error":"fields"}` | поля не прошли проверку (сообщение 1…5 000 символов, версии до 32) |
| 403 | `{"error":"origin"}` или `{"error":"check"}` | чужой `Origin` или его нет; Turnstile не пройден или имя сайта в его ответе не из `FORM_ORIGINS` |
| 413, 415 | `{"error":"file"}` | файл больше 5 МиБ или не того вида |
| 429 | `{"error":"limit"}` | больше 3 запросов за 60 с с одного адреса |
| 502 | `{"error":"server"}` | Notion не принял запись или не ответил Turnstile (siteverify) |
| 503 | `{"error":"server"}` | не задан секрет или `NOTION_INBOX_DB` |

- Отправь с `zola serve` вопрос без файла: в Inbox появится запись со `Status` `New`, а в `Message` весь текст.
- Баг с `.log`: Notion может не принять это расширение, поэтому Worker загружает файл как `<имя>.txt` с
  `text/plain`; проверь, что он лежит в `Attachment`.
- Четвёртая отправка за минуту: страница пишет `too many messages — wait a minute`.
- Запрос из консоли другой страницы (`fetch('<worker>/form', {method: 'POST', body: new Blob(['{}\n'])})`) возвращает 403.
- После слияния: комментарий в задаче `Inbox` репозитория сайта и письмо. Письмо приходит, только если ты следишь за
  репозиторием сайта с включёнными почтовыми уведомлениями или подписан на саму задачу (Subscribe, шаг 8).
