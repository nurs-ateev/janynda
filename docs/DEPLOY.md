# Деплой JANYNDA на HTTPS-хостинг (с телефона)

Выложив сервер на бесплатный HTTPS-хостинг, вы получите постоянную ссылку вида `https://janynda-mvp.onrender.com`, чтобы:
- **Android APK** работал у всех соседей без запущенного Termux на телефоне;
- **iPhone** открывал JANYNDA в **Safari → Поделиться → «На экран Домой»** с рабочими GPS и картой.

## Вариант 1: Render.com (прямо в браузере телефона)
1. Откройте [render.com](https://render.com) на телефоне и войдите через свой **GitHub** (`nurs-ateev`).
2. Нажмите **New + → Web Service** (или **Blueprint** — в проекте уже готов файл `render.yaml`).
3. Выберите репозиторий **`nurs-ateev/janynda`**.
4. Render автоматически определит `Dockerfile`, запустит сборку и выдаст адрес `https://...onrender.com`.
   - *Примечание:* на бесплатном тарифе Render диск эфемерный (`/tmp/janynda.sqlite`), поэтому для постоянного хранения данных при росте сообщества стоит подключить платный Persistent Disk (`/var/data/janynda.sqlite`) или внешнюю БД.

## Вариант 2: Railway.app
1. Войдите на [railway.app](https://railway.app) через GitHub.
2. **New Project → Deploy from GitHub Repo** → выберите **`nurs-ateev/janynda`**.
3. Добавьте Volume (например `/data`) и переменную окружения `DB_PATH=/data/janynda.sqlite`.
4. В разделе **Settings → Networking** нажмите **Generate Domain** — получите постоянный `https://...up.railway.app`.

## Подключение к Android APK
Откройте в приложении **JANYNDA** экран входа (или **Профиль → Подключение к серверу**) и вставьте полученный `https://...` адрес — приложение сразу подключится к общему облачному серверу.
