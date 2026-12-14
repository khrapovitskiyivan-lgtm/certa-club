<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

## Начало работы и преемственность Certa

Прочитай ../PROJECT_CONTEXT.md: этот web является отдельным Git-корнем, поэтому родительский AGENTS.md может не загружаться. Для кода используй существующие компоненты и контракты; для интерфейса и любых материалов, включая презентации, используй docs/ui-ux.md, src/app/layout.tsx, src/app/globals.css и готовые активы ../brand/. Общий шаблон презентации не отменяет стиль Certa. Сначала назови файлы, которые берёшь за основу; не вводи новый стиль без согласованной причины.

## Безопасное окружение

npm run dev допустим только с проверенным локальным окружением: Next.js читает .env-файлы автоматически. Без DATABASE_URL хранилище файловое, но перед запуском отдельно исключить боевые ключи и указать изолированные локальные данные. PG_TEST_URL допустим только для отдельной тестовой БД; быстрый прогон её не использует.

## Приёмка результата

Команда из этой папки: `python tools/codex_check.py`.
Это ограниченный прогон существующих тестов, не полная приёмка.
Состав команд: `python tools/codex_check.py --list`. Зависимости автоматически не устанавливаются, .env проверяющим скриптом не читается. Отсутствующая зависимость и упавший тест означают невыполненную проверку.

Вход, приглашения, статусы лота, допустимые переходы и права участников. Для изменений хранилища отдельно выполнить store-file/store-pg тесты в изолированных данных; проверить интерфейс по docs/ui-ux.md.
