# Пикап НЕЙРО.МИЛФЫ

Веб-игра для троих: совместный (но конкурентный) пикап ИИ-персонажа НЕЙРО.МИЛФЫ.

- Каждый игрок пишет сообщение
- НЕЙРО.МИЛФА отвечает всем + делится своими мыслями о каждом (видно всем)
- Цель: первым поднять шкалу симпатии до +100 → получить поцелуй

## Стек
- Frontend: React 18 + Vite + TypeScript + Tailwind CSS + Socket.IO Client  
- Backend: Node.js 20 + Express + Socket.IO Server  
- AI: Groq (Llama 3.3 70B — `llama-3.3-70b-versatile`)  
- Хостинг: Vercel (фронт), Render (бэк)

## Локальный запуск

### 1. Backend
```bash
cd backend
npm install
# опционально: скопируйте .env.example в .env и укажите GROQ_API_KEY
# без ключа бэкенд работает в режиме Demo AI (локальные ответы)
npm run dev
```
Сервер поднимется на `http://localhost:3001` (health-check: `GET /health`).

### 2. Frontend
```bash
cd frontend
npm install
npm run dev
```
Откройте `http://localhost:5173` или сразу три вкладки:
- `http://localhost:5173/?player=1`
- `http://localhost:5173/?player=2`
- `http://localhost:5173/?player=3`

## Деплой
- **Backend (Render):** Root Directory `backend`, Build Command `npm install && npm run build`, Start Command `npm start`. Переменные: `GROQ_API_KEY`, `GROQ_MODEL`, `CORS_ORIGIN` (URL фронта на Vercel).
- **Frontend (Vercel):** Root Directory `frontend`, Build Command `npm run build`, Output Directory `dist`. Переменная: `VITE_BACKEND_URL` (URL бэкенда на Render).
