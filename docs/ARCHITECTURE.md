# Архитектура

## Общая схема
[Игрок1] [Игрок2] [Игрок3]
\ | /
\ | /
\ | /
→ [Socket.IO Client] ←
|
↓
[Express + Socket.IO Server]
|
↓
[Groq API (Llama 3)]
## Компоненты

### Backend
- `server.ts`: запуск Express + Socket.IO
- `session.ts`: управление состоянием игры
- `ai/neuroMilfa.ts`: вызов ИИ, парсинг ответа

### Frontend
- `App.tsx`: основной компонент
- `components/ChatDisplay.tsx`: отображение чата
- `components/SympathyBars.tsx`: три шкалы
- `hooks/useSocket.ts`: подключение к серверу

## Принципы
- Бэкенд — источник истины
- Фронтенд — "глупый" клиент
- Все данные синхронизируются через WebSocket