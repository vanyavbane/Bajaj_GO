# AGENTS.md — Инструкции для ИИ-агентов (Bajaj_GO)

Компактный контракт для **OpenCode**, **Claude Code**, **Antigravity**, **Codex**, **Cursor** и других систем (включая модели с малым контекстным окном).

## 1. Единственный источник истины
- **Реализация:** только исходный код в `js/` и `packages/design/`.
- **Архитектура и договорённости:** начинай с [`docs/README.md`](docs/README.md), затем читай нужный раздел в [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md), [`docs/ECONOMY.md`](docs/ECONOMY.md), [`docs/GRAPHICS.md`](docs/GRAPHICS.md), [`docs/STYLE.md`](docs/STYLE.md), [`docs/MEMORY.md`](docs/MEMORY.md).
- **КАРАНТИН — `GLOSSARY/` НЕ СПЕЦИФИКАЦИЯ:** папка [`GLOSSARY/`](GLOSSARY/README.md) (поток Qwen 3.5, паспорт в [`GLOSSARY/MANIFEST.md`](GLOSSARY/MANIFEST.md)) содержит выдуманные механики, цены и транспорт.
  - **НЕ читай** `GLOSSARY/unverified/` для понимания кода.
  - **НЕ ссылайся** на `GLOSSARY/` из `js/`, `css/`, `scripts/` или `docs/`.
  - Открывай [`GLOSSARY/GEMS_AND_IDEAS.md`](GLOSSARY/GEMS_AND_IDEAS.md) только если пользователь явно просит пасхалки, мемы или идеи.

## 2. Ветвление без дрифта и атрибуция
- **Никаких долгоживущих AI-веток.** Перед новой задачей обновись от `main` (`git pull --rebase origin main`) и создай короткую ветку (`feat/...`, `fix/...`) под одну конкретную задачу.
- Держи скоуп узким (2–5 связанных файлов на задачу). Не переписывай соседние подсистемы без запроса.
- **Обязательная атрибуция модели:** добавляй в сообщение коммита строку:
  `Co-Authored-By: <Model Name> <noreply@...>` (например `Qwen 3.5`, `Claude Opus 5.6`, `Gemini / Antigravity`).
- **Не оставляй мусор в репозитории:** запрещено коммитить временные `test-*.html`, дубли конфигов (`vite.config.ts` — рабочий конфиг один: `vite.config.js`), новые глоссарии и отчёты самопроверки.

## 3. Жёсткие правила кода (проверяются автоматически)
- Весь новый код в `js/` — только TypeScript (`.ts`, лимит `.js` файлов = `0`).
- **Стили (`css/*.css`):** никаких сырых `#hex`-цветов и магических `border-radius` — используй токены из `packages/design/design.css` (`var(--bf-*)`, `var(--ds-radius*)`).
- **Хранилище:** прямой `localStorage` запрещён вне `js/storage.ts`.
- **Случайность:** `Math.random()` запрещён вне `js/engine/random.ts` (используй `runRandom()` для геймплея, `fxRandom()` для эффектов — иначе ломается детерминизм по seed).
- **Локализация (9 языков):** каждый ключ в `js/i18n/ru.ts` обязан использоваться в коде/HTML и быть переведён во всех 8 файлах `js/i18n/locales/*.ts` с совпадающими `{параметрами}`.
- **Иконки:** офлайн-сборка без CDN; используй только иконки, зарегистрированные в `packages/design/icons.ts`.

## 4. Обязательная проверка перед коммитом
1. `npm run format` — форматирование Biome.
2. `npm run check` — **обязательно зелёный** (9 гейтов: `typecheck`, `lint`, `format:check`, `design`, `api`, `i18n`, `knip`, `test`, `build`).
3. Для заметных правок геймплея/UI — `npm run smoke`; для дорог/развязок — `npm run deep`.
4. После заметных изменений добавь короткую запись в `docs/MEMORY.md` (что сделано и чем проверено).
