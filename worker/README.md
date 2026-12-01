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
