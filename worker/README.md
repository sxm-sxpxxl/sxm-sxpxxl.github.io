# Worker сайта

Cloudflare Worker принимает уведомления Notion и два таймера (каждый день в 04:00 UTC и по понедельникам в 05:00 UTC)
и отправляет в репозиторий сайта `repository_dispatch`: `notion`, `timer`, `links`. Тег пакета будит сборку отдельным
шагом `notify-site.yml` в репозитории пакета.

## Шаги

1. Заведи аккаунт на cloudflare.com (бесплатного тарифа хватает).
2. Задеплой Worker одним из способов:
   - в панели: Workers & Pages → Create → Worker, вставь содержимое `worker/index.js`, затем в Settings → Triggers
     добавь cron `0 4 * * *` и `0 5 * * 1`, а в Settings → Variables добавь `SITE_REPO` =
     `sxm-sxpxxl/sxm-sxpxxl.github.io`;
   - или из папки `worker/` командой `npx wrangler deploy` (всё берётся из `wrangler.toml`).
3. Создай fine-grained токен GitHub: только репозиторий сайта, право Contents: read and write (для
   `repository_dispatch` нужно именно оно). В Worker → Settings → Variables and Secrets добавь секрет `GITHUB_TOKEN`
   с этим токеном (или `npx wrangler secret put GITHUB_TOKEN`).
4. В Notion: Settings → Connections → интеграция сайта → вкладка Webhooks → Create a subscription, адрес
   `https://<имя-воркера>.<аккаунт>.workers.dev/notion`, события страниц (page.*).
5. Notion сразу присылает одноразовый токен проверки. Его нет в интерфейсе Cloudflare в виде настройки: открой
   Worker → Logs (Observability → Live logs) и найди строку `notion verification token: …`. Вставь токен в Notion
   (Verify) и сохрани его же в Worker как секрет `NOTION_WEBHOOK_SECRET` (`npx wrangler secret put
   NOTION_WEBHOOK_SECRET`). Пока секрета нет, Worker отвечает 503 на все уведомления, кроме этого рукопожатия.
6. В каждом репозитории пакета положи `worker/notify-site.yml` в `.github/workflows/notify-site.yml` и добавь секрет
   `SITE_DISPATCH_TOKEN` (токен из шага 3 подойдёт; либо отдельный с теми же правами).

## Как проверить

- Поправь цену в Notion: в Actions репозитория сайта появится запуск `site` по событию `notion`. Две правки подряд:
  первый запуск отменяется вторым.
- Запушь проверочный тег в репозиторий пакета: появится запуск по событию `package-tag`. Если токен неверный, шаг
  `notify-site` упадёт с ошибкой, а не пройдёт молча.
- Таймеры видны в Worker → Settings → Triggers; сработавший запуск виден в Actions как `timer` или `links`.
- Ответ на запрос без подписи (`curl -X POST <worker>/notion -d '{}'`) должен быть 401.
