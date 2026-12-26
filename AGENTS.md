# Пикап НЕЙРО.МИЛФЫ

## Стек и структура
- Стек: React 18 + Vite 5 + TypeScript + Tailwind CSS 3 + Socket.IO Client (`frontend/`) / Node.js ≥20 + Express 4 + Socket.IO 4 + TypeScript (`backend/`) / Groq API (`llama-3.3-70b-versatile`) с локальным fallback `demo`.
- Точки входа:
  - Клиент: `frontend/src/main.tsx`, `frontend/src/App.tsx`, `frontend/src/hooks/useSocket.ts`
  - Боёвка и медиа: `frontend/src/components/{ActionMenu,NeuroAvatar,PartyHud,ChatDisplay}.tsx`, `frontend/src/game/{BulletArena,TimingBar,sound}.ts(x)`, `frontend/public/character/*.jpg`
  - Сервер: `backend/src/server.ts`, `backend/src/session.ts`, `backend/src/ai/neuroMilfa.ts`
  - Контракты: `backend/src/types.ts`, `frontend/src/types.ts` (синхронизировать вручную при изменении протокола)
- Не читать целиком в контекст: `node_modules/`, `backend/node_modules/`, `frontend/node_modules/`, `backend/dist/`, `frontend/dist/`, `frontend/public/character/*.jpg`.

## Команды (проверенные)
- Установка: `npm install` отдельно в `backend/` и `frontend/` (корневого `package.json` нет)
- Запуск локально:
  - Backend: `cd backend && npm run dev` (`http://localhost:3001`, health-check `GET /health`)
  - Frontend: `cd frontend && npm run dev` (`http://localhost:5173`, проксирует `/socket.io` и `/health` на `:3001`)
- Typecheck: `npm run typecheck` в `backend/` и `frontend/`
- Сборка: `npm run build` в `backend/` (`tsc`) и `frontend/` (`tsc -b && vite build`)
- Тесты / линт: отсутствуют (нет `test`, `eslint`, `prettier`)
- Продакшен: `cd backend && npm start` (`node dist/server.js`), Render (backend) / Vercel (frontend) — деплой только по явному запросу.

## Правила проекта
- Бэкенд — единственный источник истины (`GameSession`); все клиенты синхронизируются через `state:sync` (а позиции сердец в волне — через `hearts:sync`).
- Сохранять обратную совместимость `message:send` и `game:reset`; использовать `epoch` в `GameSession`, чтобы ответы из предыдущего раунда не залетали после сброса.
- Личные ошибки валидации действий отправлять инициатору, не широковещательно.
- Без `GROQ_API_KEY` бэкенд честно работает в режиме `demo` (`Demo AI` бейдж в UI). Секреты и `.env` не коммитить.
- При вёрстке экрана боя учитывать высоту `1280×800`, чтобы `BulletArena` не перекрывала диалог и `PartyHud`.
- `frontend/src/components/SympathyBars.tsx` сейчас не используется (остаток MVP) — не трогать без запроса.

## Проверка результата
- `npm run build` и `npm run typecheck` в затронутой части (`backend/` и/или `frontend/`).
- Для правок боёвки/UI: живая проверка `http://localhost:5173/?player=1` (и при мультиплеере `?player=2`/`?player=3`) через `/browser` или Chrome DevTools: отсутствие ошибок консоли/404 и корректная геометрия сцены на `1280×800`.
- Для правок сокетов/сессии: короткий ad-hoc E2E-скрипт через `socket.io-client` (без сохранения мусора в репо) + финальный `game:reset`.
