# CU Hack

[Сайт](https://cu.cushki.online) · [API](https://cu.cushki.online/api/docs) · [SHA сайта](https://cu.cushki.online/version.txt) · [Состояние API](https://cu.cushki.online/api/health)

## Разработка

Два терминала из корня проекта. На сервере Python 3.12 и Node 20.20. Локально подойдут `uv` и Node 22.12+ с npm.

```sh
cd backend
uv run --locked uvicorn main:app --reload
```

```sh
cd frontend
npm ci
npm run dev
```

Открой адрес Vite. В Vue вызывай относительные `/api/...`: локально их проксирует Vite на `127.0.0.1:8000`, на сервере — nginx. Новые маршруты FastAPI также начинай с `/api/`.

Перед пушем для затронутой части: `uv run --locked pytest -q` в `backend` или `npm run build` в `frontend` (включает проверку типов). Зависимости меняй через `uv add` или `npm install`, коммить соответствующий lock-файл. Секреты API на сервере — `/etc/cu-hack/api.env`, данные приложения — `/var/lib/cu-api`, вне релизов.

## Публикация

Пуш в `main` автоматически попадает на VPS. GitHub Actions не используются. Сравни `git rev-parse HEAD` с `/version.txt`. У `/api/health` свой SHA: фронтенд не перезапускает Python.

- `cu-deploy.timer` запускает проверку через 3 с после завершения предыдущей. Через 30 минут без релизов опрос Git замедляется примерно до раза в 20 с. Один процесс берёт последнюю вершину `main`, без очереди промежуточных версий.
- Изменился `frontend/` — быстрая сборка Vite без `vue-tsc`. Зависимости переустанавливаются при изменении манифеста или lock-файла. Изменился `backend/` — отдельное окружение, pytest, рестарт и проверка SHA. Изменения `deploy/` администратор применяет вручную: они не исполняются с правами root при пуше.
- При ошибке сборки остаётся предыдущий сайт. При провале проверки нового API скрипт возвращает предыдущий релиз. Повтор неудачного SHA через 2 минуты; новый коммит не ждёт. Для отката уже опубликованной правки — `git revert <sha>` и push.
- На VPS: `journalctl -u cu-deploy -g 'Building|Live|failed|error' -n 25`, полный лог `journalctl -u cu-deploy -n 100`, API `journalctl -u cu-api -n 50`. Текущая и предыдущая версии — `/srv/cu-hack/current` и `/srv/cu-hack/previous`.
