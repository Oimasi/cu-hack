# Метраж · CU Hack

По плану квартиры, списку мебели и пожеланиям жильца «Метраж» рассчитывает два варианта: без ремонта и с изменением ненесущих перегородок. Отчёт показывает, какие пожелания удалось выполнить.

[Условие (PDF)](docs/02-Метраж.pdf) · [Кейс и критерии](docs/CASE.md) · [Контракт API](docs/CONTRACTS.md) · [Результаты для 6 квартир](results.json)

## Сдача до 16:15

Сдать ссылку на открытый репозиторий GitHub с этой инструкцией и `results.json` в корне, а также ссылку на презентацию. Приложение можно показать локально; видео и продакшен-деплой необязательны.

## Локальный запуск API

Нужен `uv`. Из корня репозитория:

```sh
cd backend
uv run --locked uvicorn main:app --reload
```

Открой [документацию API](http://127.0.0.1:8000/api/docs) или проверь [состояние](http://127.0.0.1:8000/api/health). Для примера отправь объект `apartments[0]` из [demo.json](docs/Metrazh_Start_Data/demo.json) без обёртки в `POST /api/solve`: ответ содержит `result` и `reports` для сравнения `base` и `remodel`.

Расчёт JSON, проверка и экспорт работают без ИИ. Для описаний, фото, уточнений и команд задай в окружении сервера `METRAZH_PROVIDER=openai` и `OPENAI_API_KEY` проекта (Responses API, `gpt-6.3-astra`, `low`). По умолчанию используется `dslab` с `DSLAB_API_KEY` и необязательной `DSLAB_MODEL`. Автоматического перехода между провайдерами нет. `.env` автоматически не загружается.

Для локального шлюза CLIProxyAPI: `METRAZH_PROVIDER=cliproxy`, `CLIPROXY_API_KEY` — ключ самого шлюза на `127.0.0.1:18317`. Авторизация Codex выполняется отдельно в шлюзе. Модель — `gpt-6.3-astra`, уровень рассуждений `low`.

## Экспорт для жюри

Сервер, ИИ и база данных не нужны. Из `backend/`:

```sh
uv run --locked python export_results.py ../docs/Metrazh_Start_Data/batch.json ../results.json
```

На выходе — `results.json` в корне: `{"results":[...]}` с одной записью на каждую из 6 квартир, без отчётов и ручных правок.

## Фронтенд (опционально)

Во втором терминале из корня репозитория (локально Node 22.12+ с npm):

```sh
cd frontend
npm ci
npm run dev
```

Открой адрес Vite. Относительные запросы `/api/...` локально проксирует Vite на `127.0.0.1:8000`, на сервере — nginx. Новые маршруты API также начинай с `/api/`.

## Для команды

[Git и рабочие копии](CONTRIBUTING.md) · [Правила агентов](AGENTS.md). Для нового клона без своих хуков: `git config --local core.hooksPath .githooks`.

Перед пушем для затронутой части: `uv run --locked pytest -q` в `backend` или `npm run build` в `frontend` (включает проверку типов). Зависимости меняй через `uv add` или `npm install`, коммить соответствующий lock-файл. Секреты API на сервере — `/etc/cu-hack/api.env`, данные приложения — `/var/lib/cu-api`, вне релизов.

## PostgreSQL (опционально)

На VPS подготовлена пустая `cu_hack`. Сервис `cu-api` получает `DATABASE_URL=postgresql:///cu_hack` из `/etc/cu-hack/api.env`. Подключение локальное через Unix-сокет от системного пользователя `cuapi`, без пароля. Проверка на VPS: `sudo -u cuapi psql -d cu_hack -c 'SELECT current_user, current_database()'`.

Приложение и тесты запускаются без БД. Локально при необходимости задай `DATABASE_URL` для своей тестовой базы, не используй серверные данные. Откат приложения не откатывает БД.

## Публикация (опционально)

[Сайт](https://cu.cushki.online) · [API](https://cu.cushki.online/api/docs) · [SHA сайта](https://cu.cushki.online/version.txt) · [Состояние API](https://cu.cushki.online/api/health). На сервере Python 3.12 и Node 20.20.

Пуш в `main` автоматически попадает на VPS. GitHub Actions не используются. Сравни `git rev-parse HEAD` с `/version.txt`. У `/api/health` свой SHA: фронтенд не перезапускает Python.

- `cu-deploy.timer` запускает проверку через 3 с после завершения предыдущей. Через 30 минут без релизов опрос Git замедляется примерно до раза в 20 с. Один процесс берёт последнюю вершину `main`, без очереди промежуточных версий.
- Изменился `frontend/` — быстрая сборка Vite без `vue-tsc`. Изменился `backend/` — pytest, рестарт и проверка SHA. Зависимости обеих частей кешируются по манифесту и lock-файлу. Изменения `deploy/` администратор применяет вручную: они не исполняются с правами root при пуше.
- При ошибке сборки остаётся предыдущий сайт. При провале проверки нового API скрипт возвращает предыдущий релиз. Повтор неудачного SHA через 2 минуты; новый коммит не ждёт. Для отката уже опубликованной правки — `git revert <sha>` и push.
- На VPS: `journalctl -u cu-deploy -g 'Building|Live|failed|error' -n 25`, полный лог `journalctl -u cu-deploy -n 100`, API `journalctl -u cu-api -n 50`. Текущая и предыдущая версии — `/srv/cu-hack/current` и `/srv/cu-hack/previous`.
