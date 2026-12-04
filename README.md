# 🎮 Game Hub

Game Hub — это игровая платформа с модульной монорепозиторной архитектурой, объединяющая Spring Boot бэкенд и фронтенд-игры на TypeScript/Vite с изоляцией общих ресурсов через единую библиотеку `shared-frontend`.

---

## 🚀 Возможности

- 🔐 **Сессионный контроль доступа:** Защита игровых маршрутов через Spring Security и `HttpSession`
- 🎮 **Главная страница:** Выбор доступных игр и навигация
- ♟ **[Chess Game](./chess-backend/README.md):** Полноценный шахматный модуль
- ⚫ **[Checkers Game](./checkers-backend/README.md):** Русские шашки: обязательное взятие, летающие дамки, игра с ботом и по приглашению
- ❌ **[XO (крестики-нолики 10×10, 5 в ряд)](./xo-backend/README.md):** Бэкенд на Node.js + React, бот на alpha-beta с поиском по шаблонам, игра по приглашению
- 🃏 **Blackjack:** Блэкджек (в планах)
- 📜 **История партий:** Сайдбар статистики и логов
- 🏆 **Рейтинг игроков:** Таблица лидеров
- 🔄 **Real-time синхронизация:** Состояние партий через WebSocket
- ⚡ **Virtual HTML:** Генерация HTML и единая обвязка Vite 8
- 🐳 **Docker:** Оптимизированный мультистейдж деплой

---

## 🔒 Безопасность и Доступ (Spring Security)

Доступ к играм регулируется на уровне HTTP-сессий с помощью пользовательской логики авторизации в `SpringSecurityConfig`:

- **Публичные маршруты (`permitAll`):** Главная страница (`/`, `/index.html`).
- **Редирект при отказе:** Если пользователь пытается зайти на `/chess/**`, `/checkers/**` или `/xo/**` без разрешения или с истёкшей сессией, `AccessDeniedHandler` автоматически перенаправляет его на главную страницу `/`.

---

## 🏗 Архитектура

- `api-gateway`: Единая точка входа для всех запросов.
- **Backend-сервисы (`chess-backend`, `checkers-backend`):** Игровая логика на Spring Boot. Каждая игра слушает свой WebSocket (`/chess/ws`, `/checkers/ws`) по одинаковому протоколу.
- **XO (`xo-backend`):** Node.js-сервер (`ws`), который Gradle собирает, а Spring запускает как дочерний процесс при старте и проксирует на него `/xo/ws` (один внешний порт, защита сессией Spring Security).
- **Frontend-модули (`chess-frontend`, `checkers-frontend`, `xo-frontend`):** Интерфейсы игр на TypeScript/Vite.
- `shared-frontend`: Общая библиотека для всех фронтенд-модулей (`file:../shared-frontend`). 

---

## 📦 Модули проекта

- `shared-frontend` — Базовый UI-каркас, сокеты, типы и плагины Vite.
- `chess-backend` — Игровая логика шахмат на Spring Boot + Spring Security.
- `chess-frontend` — Фронтенд шахмат (зависит от `shared-frontend`).
- `checkers-backend` — Игровая логика шашек на Java 21 + Lombok + Spring Boot (правила, бот Alpha-Beta, WebSocket).
- `checkers-frontend` — Фронтенд шашек (зависит от `shared-frontend`).
- `xo-backend` — Игровая логика крестиков-ноликов 10×10 на Node.js + TypeScript (WebSocket, бот alpha-beta + шаблоны).
- `xo-frontend` — Фронтенд крестиков-ноликов на React (зависит от `shared-frontend`).
- `main-frontend` — Главная страница: логин и выбор игры.
- `api-gateway` — Единая точка входа.

---

## ⚙️ Локальный запуск

### Автоматическая сборка и запуск через Gradle

Gradle автоматически отслеживает изменения исходников через `fileTree`, устанавливает NPM-зависимости и собирает `shared-frontend` перед сборкой игр.

```bash
./gradlew bootRun
```

*Доступ по адресу:* `http://localhost:8080/`.

`bootRun` сам собирает `xo-backend` (`npmXoBackendBuild`) и передаёт Spring путь к `node`; Spring запускает Node-процесс на `localhost:3001` и останавливает его вместе с собой. Настройки — `app.xo.*` в `application.yml` (`XO_HOST`, `XO_PORT`, `XO_SECURE` для `wss`, `XO_NODE_COMMAND`, `XO_AUTOSTART=false` — запускать Node-бэкенд вручную или использовать удалённый).

---

## 🐳 Docker Deployment

Мультистейдж Dockerfile собирает `shared-frontend`, транслирует бандлы в игры и запечатывает статичный дистрибутив в Spring Boot JAR.

**Сборка образа:**
```bash
docker build -t game-hub .
```

**Запуск контейнера:**
```bash
docker run --rm -p 8080:8080 -e PORT=8080 game-hub
```

*Приложение доступно по адресу:* `http://localhost:8080/` (игры: `/chess/`, `/checkers/`, `/xo/`)

---

## ☁️ Render.com

Деплой — Web Service с рантаймом Docker (`Dockerfile`), Health Check Path `/`. Всё, что отличается от локального запуска, задаётся переменными окружения:

| Переменная | Локально | На Render | Назначение |
|:--|:--|:--|:--|
| `PORT` | `8080` | задаёт Render (`10000`) | порт Spring |
| `SESSION_COOKIE_SECURE` | `false` | `true` | cookie сессии только по HTTPS |
| `WS_ALLOWED_ORIGINS` | пусто | пусто (same-origin) | разрешённые Origin для WebSocket |
| `XO_AUTOSTART` | `true` | `true` | Spring запускает Node-бэкенд XO в том же контейнере |
| `XO_HOST` / `XO_PORT` | `127.0.0.1` / `3001` | те же (внутри контейнера) | адрес Node-бэкенда; не равный `PORT` |
| `XO_SECURE` | `false` | `false` | `wss` до бэкенда; внутри контейнера не нужен |
| `XO_NODE_COMMAND` | `node` (Gradle подставляет путь из nvm) | `node` | команда запуска Node |
| `XO_BOT_MAX_DEPTH`, `XO_BOT_TIME_LIMIT_MS` | `8`, `700` | `8`, `400–700` | сила бота XO; на слабом CPU время лучше уменьшить |

Если XO вынесен в отдельный Private Service: `XO_AUTOSTART=false`, `XO_HOST=<внутреннее имя сервиса>`, `XO_PORT=<его порт>`.

---

## 🧩 Текущий статус

| Модуль                 | Статус | Технологии                        |
|:-----------------------| :--- |:----------------------------------|
| **shared-frontend**    | ✅ Готов | TypeScript, Vite 8, EventBus      |
| **chess-frontend**     | ✅ Готов | TypeScript, Shared Infrastructure |
| **chess-backend**      | ✅ Готов | Kotlin, Spring Boot, WebSockets   |
| **checkers-frontend**  | ✅ Готов | TypeScript, Shared Infrastructure |
| **checkers-backend**   | ✅ Готов | Java 21, Lombok, Spring Boot, WebSockets |
| **xo-frontend**        | ✅ Готов | TypeScript, React, Shared Infrastructure |
| **xo-backend**         | ✅ Готов | Node.js, TypeScript, ws           |
| **blackjack-frontend** | ⏳ Планируется | TypeScript, Shared Infrastructure |
| **blackjack-backend**  | ⏳ Планируется | Go                                |


---

## 👨‍💻 Автор

**Andrej Krilovs**