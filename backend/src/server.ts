import 'dotenv/config';
import cors from 'cors';
import express from 'express';
import fs from 'fs';
import http from 'http';
import path from 'path';
import { Server, Socket } from 'socket.io';
import { generateNeuroMilfaResponse, getAiConfig } from './ai/neuroMilfa';
import { RoomContext, RoomManager, normalizeRoomCode } from './rooms';
import { PLAYER_IDS, clamp, isPlayerId } from './session';
import { ActId, Emotion, ItemId, PlayerId } from './types';

const PORT = Number(process.env.PORT) || 3001;
const MAX_MESSAGE_LENGTH = 500;
const MIN_MESSAGE_INTERVAL_MS = 600;
const MIN_CREATE_ROOM_INTERVAL_MS = 350;
const MIN_NICK_INTERVAL_MS = 350;
const MIN_HIT_INTERVAL_MS = 450;
const MIN_GRAZE_INTERVAL_MS = 160;
const lastCreateRoomAt = new Map<string, number>();
const lastNickAt = new Map<string, number>();

const rawCors = process.env.CORS_ORIGIN?.trim();
const allowedOrigins = rawCors
  ? rawCors.split(',').map((origin) => origin.trim()).filter(Boolean)
  : ['http://localhost:5173', 'http://127.0.0.1:5173'];

const corsOriginOption = allowedOrigins.includes('*') ? true : allowedOrigins;

const aiConfig = getAiConfig();
const rooms = new RoomManager(aiConfig.mode, aiConfig.model);

const app = express();
app.use(cors({ origin: corsOriginOption }));
app.use(express.json());

app.get('/health', (_req, res) => {
  res.json({
    status: 'ok',
    aiMode: aiConfig.mode,
    aiModel: aiConfig.model,
    roomsCount: rooms.getRoomCount(),
    playersOnline: rooms.getTotalPlayersOnline(),
  });
});

// Serve built frontend bundle on the same origin for 1-service Render deploys
const frontendDistDir = path.resolve(__dirname, '../../frontend/dist');
const frontendIndexHtml = path.join(frontendDistDir, 'index.html');
if (fs.existsSync(frontendIndexHtml)) {
  app.use(express.static(frontendDistDir));
  app.get('*', (req, res, next) => {
    if (
      req.path === '/socket.io' ||
      req.path.startsWith('/socket.io/') ||
      req.path === '/health' ||
      req.path.startsWith('/assets/') ||
      Boolean(path.extname(req.path))
    ) {
      next();
      return;
    }
    res.sendFile(frontendIndexHtml);
  });
}

const server = http.createServer(app);
const io = new Server(server, {
  pingInterval: 10000,
  pingTimeout: 10000,
  cors: {
    origin: corsOriginOption,
    methods: ['GET', 'POST'],
  },
});

function broadcastState(room: RoomContext): void {
  if (rooms.get(room.code) !== room) return;
  io.to(room.code).emit('state:sync', room.session.getState());
}

function emitRoomError(room: RoomContext, message: string): void {
  if (rooms.get(room.code) !== room) return;
  io.to(room.code).emit('error:notice', { message });
}

function broadcastHearts(room: RoomContext): void {
  if (rooms.get(room.code) !== room) return;
  io.to(room.code).volatile.emit('hearts:sync', room.heartPositions);
}

function clearWaveTimer(room: RoomContext): void {
  if (room.waveTimer) {
    clearTimeout(room.waveTimer);
    room.waveTimer = null;
  }
}

function clearReadingTimer(room: RoomContext): void {
  if (room.cancelActiveDelay) {
    const cancel = room.cancelActiveDelay;
    room.cancelActiveDelay = null;
    cancel();
  }
}

function clearActiveDelay(room: RoomContext): void {
  if (room.activeTurnAbort) {
    room.activeTurnAbort.abort();
    room.activeTurnAbort = null;
  }
  clearReadingTimer(room);
}

function abortableDelay(ms: number, signal?: AbortSignal): Promise<boolean> {
  if (signal?.aborted) return Promise.resolve(false);
  return new Promise((resolve) => {
    const timer = setTimeout(() => {
      signal?.removeEventListener('abort', onAbort);
      resolve(true);
    }, ms);
    const onAbort = () => {
      clearTimeout(timer);
      resolve(false);
    };
    signal?.addEventListener('abort', onAbort, { once: true });
  });
}

function sleepForReading(room: RoomContext, ms: number, epoch: number): Promise<boolean> {
  if (room.session.getEpoch() !== epoch || room.session.getWinnerId() !== null) {
    return Promise.resolve(false);
  }
  clearReadingTimer(room);
  return new Promise((resolve) => {
    const timer = setTimeout(() => {
      if (room.cancelActiveDelay === cancel) room.cancelActiveDelay = null;
      resolve(room.session.getEpoch() === epoch && room.session.getWinnerId() === null);
    }, ms);
    const cancel = () => {
      clearTimeout(timer);
      resolve(false);
    };
    room.cancelActiveDelay = cancel;
  });
}

function triggerWave(room: RoomContext, attackerPlayerId: PlayerId, emotion: Emotion): void {
  clearWaveTimer(room);
  const epoch = room.session.getEpoch();
  const wave = room.session.startWave(attackerPlayerId, emotion);
  room.lastHitAt.clear();
  room.lastGrazeAt.clear();
  delete room.heartPositions['1'];
  delete room.heartPositions['2'];
  delete room.heartPositions['3'];
  broadcastHearts(room);
  broadcastState(room);

  room.waveTimer = setTimeout(() => {
    room.waveTimer = null;
    if (room.session.getEpoch() !== epoch) return;
    if (room.session.endWave(wave.id)) {
      broadcastState(room);
    }
  }, wave.durationMs + 200);
}

function enqueueTurn(
  room: RoomContext,
  playerId: PlayerId,
  runner: (epoch: number) => Promise<void>,
): void {
  const scheduledEpoch = room.session.getEpoch();
  room.processingQueue = room.processingQueue
    .then(async () => {
      if (room.session.getEpoch() !== scheduledEpoch || room.session.getWinnerId() !== null) return;
      if (room.session.getPhase() !== 'action') return;
      const activeTurn = room.session.getActiveTurnPlayerId();
      if (activeTurn && activeTurn !== playerId) return;
      await runner(scheduledEpoch);
    })
    .catch((err) => {
      console.error(`[Room ${room.code}] Turn processing error:`, err);
      if (room.session.getEpoch() === scheduledEpoch) {
        clearActiveDelay(room);
        room.session.setThinking(null);
        broadcastState(room);
      }
      emitRoomError(room, 'Внутренняя ошибка при обработке хода.');
    });
}

function ensurePlayerTurn(room: RoomContext, playerId: PlayerId, socketId: string): boolean {
  const activeTurn = room.session.getActiveTurnPlayerId();
  if (activeTurn && activeTurn !== playerId) {
    io.to(socketId).emit('error:notice', {
      message: `Сейчас ход ${room.session.getPlayer(activeTurn).name}! Подожди своей очереди.`,
    });
    return false;
  }
  return true;
}

function handlePickup(room: RoomContext, playerId: PlayerId, text: string, critRequested: boolean): void {
  enqueueTurn(room, playerId, async (epoch) => {
    const historyBeforeMessage = room.session.getRecentHistory();
    const playersSnapshot = room.session.getState().players;
    const playerNameSnapshot = playersSnapshot[playerId].name;
    const poemBonus = room.session.consumePoemBuff(playerId) ? 6 : 0;
    const critBonus = critRequested ? 4 : 0;

    room.session.addPlayerMessage(playerId, text);
    const playerLine = room.session.setLastPlayerLine(playerId, text);
    room.session.setThinking(playerId);
    room.session.setBanner(
      critRequested
        ? `КРИТ ПОДАЧИ! ${poemBonus ? '+4 крит и +6 стихи' : '+4 к симпатии'}`
        : poemBonus
          ? 'БОНУС «СТИХИ»! (+6)'
          : null,
    );
    broadcastState(room);

    const controller = new AbortController();
    room.activeTurnAbort = controller;

    const aiPromise = (async () => {
      if (aiConfig.mode === 'demo') {
        const ok = await abortableDelay(450, controller.signal);
        if (!ok) {
          return {
            publicReply: '',
            exclusiveThought: '',
            sympathyDelta: 0,
            emotion: 'neutral' as Emotion,
          };
        }
      }
      return generateNeuroMilfaResponse(
        {
          playerId,
          message: text,
          players: playersSnapshot,
          history: historyBeforeMessage,
          signal: controller.signal,
        },
        aiConfig,
      );
    })();

    const [keepGoing, aiResult] = await Promise.all([
      sleepForReading(room, playerLine.durationMs, epoch),
      aiPromise,
    ]);
    if (room.activeTurnAbort === controller) room.activeTurnAbort = null;

    if (!keepGoing || controller.signal.aborted || room.session.getEpoch() !== epoch || room.session.getWinnerId() !== null) {
      return;
    }

    if (aiResult.isErrorFallback && aiResult.errorMessage) {
      room.session.setThinking(null);
      room.session.setBanner(null);
      room.session.applyAiOutcome(
        playerId,
        aiResult.publicReply,
        aiResult.exclusiveThought,
        0,
        aiResult.emotion,
        { skipClampBase: true, isErrorFallback: true, playerNameOverride: playerNameSnapshot },
      );
      broadcastState(room);
      emitRoomError(room, aiResult.errorMessage);
      return;
    }

    room.session.setReadingReply();
    const outcome = room.session.applyAiOutcome(
      playerId,
      aiResult.publicReply,
      aiResult.exclusiveThought,
      aiResult.sympathyDelta,
      aiResult.emotion,
      {
        bonusDelta: poemBonus + critBonus,
        crit: critRequested || poemBonus > 0,
        playerNameOverride: playerNameSnapshot,
      },
    );
    broadcastState(room);

    if (outcome.won) return;

    const replyMs = room.session.getState().lastBubble?.durationMs ?? 2600;
    const stillActive = await sleepForReading(room, replyMs, epoch);
    if (!stillActive || room.session.getEpoch() !== epoch || room.session.getWinnerId() !== null) return;

    triggerWave(room, playerId, aiResult.emotion);
  });
}

function isActId(v: unknown): v is ActId {
  return v === 'compliment' || v === 'self_irony' || v === 'tease_rival' || v === 'deep_gaze';
}

function isItemId(v: unknown): v is ItemId {
  return v === 'champagne' || v === 'poem' || v === 'poker_face';
}

function handleAct(room: RoomContext, playerId: PlayerId, actId: ActId, socketId: string): void {
  enqueueTurn(room, playerId, async (epoch) => {
    const player = room.session.getPlayer(playerId);
    const playerNameSnapshot = player.name;
    let playerActionText = '';
    let reply = '';
    let thought = '';
    let delta = 0;
    let emotion: Emotion = 'neutral';
    let banner = '';

    if (actId === 'compliment') {
      delta = 6 + Math.floor(Math.random() * 4);
      emotion = 'blush';
      playerActionText = 'Сделал тёплый комплимент её глазам.';
      reply = `М-мм, ${player.name}, так и знала, что ты умеешь говорить красиво… Не зазнавайся только!`;
      thought = `Банально, но работает — ${player.name} попадает в сердечко.`;
      banner = `${player.name} использовал КОМПЛИМЕНТ (+${delta})`;
      room.session.addPlayerMessage(playerId, `[ПРИЁМ: Комплимент] ${playerActionText}`);
    } else if (actId === 'self_irony') {
      delta = 5 + Math.floor(Math.random() * 4);
      emotion = 'neutral';
      room.session.setCalmBuff(playerId, true);
      playerActionText = 'Изящно пошутил над собой и разрядил обстановку.';
      reply = `Хаха, ${player.name}, мужчина с самоиронией — редкость! Ладно, ударю чуть нежнее.`;
      thought = `Улыбнуло. Пожалуй, ослаблю следующую атаку.`;
      banner = `САМОИРОНИЯ! Атака ослаблена (+${delta})`;
      room.session.addPlayerMessage(playerId, `[ПРИЁМ: Самоирония] ${playerActionText}`);
    } else if (actId === 'tease_rival') {
      if (!room.session.spendTp(playerId, 25)) {
        io.to(socketId).emit('error:notice', { message: 'Нужно 25 TP для приёма «Подколоть соперника»! Грейзи пули!' });
        return;
      }
      const rivals = PLAYER_IDS.filter((id) => id !== playerId).map((id) => room.session.getPlayer(id));
      const target = rivals.reduce((best, r) => (r.sympathy > best.sympathy ? r : best));
      room.session.adjustSympathy(target.id, -5);
      delta = 5;
      emotion = 'smug';
      playerActionText = `Изящно уколол ${target.name} на глазах у всех.`;
      reply = `Ой, как коварно, ${player.name}! ${target.name} чуть побледнел — мне нравится эта драма!`;
      thought = `Интриги, скандалы… ${target.name} теряет позиции (−5), а я с интересом смотрю.`;
      banner = `${player.name} подколол ${target.name}! (−5 сопернику, +5 себе)`;
      room.session.addPlayerMessage(playerId, `[ПРИЁМ: Подколоть] ${playerActionText}`);
    } else if (actId === 'deep_gaze') {
      if (!room.session.spendTp(playerId, 50)) {
        io.to(socketId).emit('error:notice', { message: 'Нужно 50 TP для приёма «Взгляд в глаза»! Грейзи пули!' });
        return;
      }
      delta = 14;
      emotion = 'blush';
      playerActionText = 'Уверенно поймал её взгляд и улыбнулся.';
      reply = `П-постой, ${player.name}… не смотри так прямо! У меня же процессор перегреется!`;
      thought = `Чёрт… этот взгляд бьёт прямо в ядро. Держись, НЕЙРО.МИЛФА!`;
      banner = `КРИТИЧЕСКИЙ ВЗГЛЯД! ${player.name} (+14)`;
      room.session.addPlayerMessage(playerId, `[ПРИЁМ: Взгляд в глаза] ${playerActionText}`);
    }

    const playerLine = room.session.setLastPlayerLine(playerId, playerActionText);
    room.session.setThinking(playerId);
    room.session.setBanner(banner);
    broadcastState(room);

    const showReply = await sleepForReading(room, playerLine.durationMs, epoch);
    if (!showReply || room.session.getEpoch() !== epoch || room.session.getWinnerId() !== null) return;

    room.session.setReadingReply();
    const outcome = room.session.applyAiOutcome(playerId, reply, thought, delta, emotion, {
      skipClampBase: true,
      crit: actId === 'deep_gaze',
      playerNameOverride: playerNameSnapshot,
    });
    broadcastState(room);
    if (outcome.won) return;

    const replyMs = room.session.getState().lastBubble?.durationMs ?? 2600;
    const stillActive = await sleepForReading(room, replyMs, epoch);
    if (!stillActive || room.session.getEpoch() !== epoch || room.session.getWinnerId() !== null) return;

    triggerWave(room, playerId, emotion);
  });
}

function handleItem(room: RoomContext, playerId: PlayerId, itemId: ItemId, socketId: string): void {
  enqueueTurn(room, playerId, async () => {
    const player = room.session.getPlayer(playerId);
    if (!room.session.useItem(playerId, itemId)) {
      io.to(socketId).emit('error:notice', { message: 'Этот предмет уже израсходован!' });
      return;
    }

    if (itemId === 'champagne') {
      room.session.addSystemMessage(`${player.name} поднял бокал игристого (+40 HP, +4 симпатии)!`);
      room.session.adjustSympathy(playerId, 4);
      room.session.setBanner(`${player.name}: +40 HP и +4 симпатии!`);
    } else if (itemId === 'poem') {
      room.session.addSystemMessage(`${player.name} достал стихи из кармана (следующий ПИКАП +6)!`);
      room.session.setBanner(`${player.name} усилил следующий ПИКАП (+6)!`);
    } else if (itemId === 'poker_face') {
      room.session.addSystemMessage(`${player.name} включил «Невозмутимость» (щит 50% на следующую волну)!`);
      room.session.setBanner(`${player.name} активировал щит!`);
    }
    broadcastState(room);
  });
}

function handleKiss(room: RoomContext, playerId: PlayerId): void {
  enqueueTurn(room, playerId, async (epoch) => {
    const player = room.session.getPlayer(playerId);
    const playerNameSnapshot = player.name;
    const isSuccess = player.sympathy >= 85 && player.hp >= 50;
    const actionText = isSuccess
      ? 'Рискнул шагнуть ближе и попросил поцелуй…'
      : 'Попытался выпросить поцелуй!';

    room.session.addPlayerMessage(playerId, `[ПОЦЕЛУЙ] ${actionText}`);
    const playerLine = room.session.setLastPlayerLine(playerId, actionText);
    room.session.setThinking(playerId);
    broadcastState(room);

    const showReply = await sleepForReading(room, playerLine.durationMs, epoch);
    if (!showReply || room.session.getEpoch() !== epoch || room.session.getWinnerId() !== null) return;

    if (isSuccess) {
      room.session.setReadingReply();
      room.session.setBanner(`${playerNameSnapshot} ПОКОРИЛ НЕЙРО.МИЛФУ! 💋`);
      const needed = 100 - player.sympathy;
      room.session.applyAiOutcome(
        playerId,
        `Ты… ты невозможный, ${playerNameSnapshot}. Ладно, подходи ближе — ты его заслужил.`,
        `Сердце колотится на 200%. Всё, я сдаюсь — этот вечер твой!`,
        needed,
        'blush',
        { skipClampBase: true, crit: true, playerNameOverride: playerNameSnapshot },
      );
      broadcastState(room);
      return;
    }

    const penalty = player.sympathy >= 85 ? -6 : -5;
    const reason =
      player.sympathy >= 85
        ? `Смело, ${playerNameSnapshot}, но ты едва стоишь на ногах! Сначала восстанови дух (HP ≥ 50)!`
        : `Ой, ${playerNameSnapshot}, торопишься! Для поцелуя нужно хотя бы +85 симпатии! Получай залп!`;
    room.session.setReadingReply();
    room.session.setBanner(player.sympathy >= 85 ? 'НУЖНО HP ≥ 50!' : 'РАНО ДЛЯ ПОЦЕЛУЯ! (нужно +85)');
    room.session.applyAiOutcome(
      playerId,
      reason,
      `Какой самоуверенный… надо слегка остудить его пыл!`,
      penalty,
      'angry',
      { skipClampBase: true, playerNameOverride: playerNameSnapshot },
    );
    broadcastState(room);

    const replyMs = room.session.getState().lastBubble?.durationMs ?? 2600;
    const stillActive = await sleepForReading(room, replyMs, epoch);
    if (!stillActive || room.session.getEpoch() !== epoch || room.session.getWinnerId() !== null) return;

    triggerWave(room, playerId, 'angry');
  });
}

function getSocketRoom(socket: Socket): { room: RoomContext; playerId: PlayerId } | null {
  const roomCode = socket.data.roomCode as string | undefined;
  const playerId = socket.data.playerId as PlayerId | undefined;
  if (!roomCode || !playerId) return null;
  const room = rooms.get(roomCode);
  if (!room) return null;
  return { room, playerId };
}

function leaveCurrentRoom(socket: Socket): void {
  const prevCode = socket.data.roomCode as string | undefined;
  if (!prevCode) return;
  const room = rooms.get(prevCode);
  socket.leave(prevCode);
  delete socket.data.roomCode;
  delete socket.data.playerId;

  if (!room) return;
  room.lastMessageAt.delete(socket.id);
  const removed = room.session.removeConnection(socket.id);
  rooms.markActivity(room);
  if (removed) {
    if (!room.session.isSlotOccupied(removed)) {
      delete room.heartPositions[removed];
      broadcastHearts(room);
    }
    if (room.session.getPhase() === 'action') {
      room.session.ensureValidActiveTurn();
    }
    broadcastState(room);
  }
}

function joinRoom(
  socket: Socket,
  rawRoomCode: unknown,
  rawPreferredPlayer?: unknown,
  rawNickname?: unknown,
): void {
  const code = normalizeRoomCode(rawRoomCode);
  if (!code) {
    socket.emit('error:notice', { message: 'Неверный код комнаты (4–10 латинских букв/цифр).' });
    socket.emit('room:rejected', { reason: 'invalid_room' });
    return;
  }

  const existingCode = socket.data.roomCode as string | undefined;
  const existingPlayer = socket.data.playerId as PlayerId | undefined;
  if (existingCode === code && existingPlayer) {
    const existingRoom = rooms.get(code);
    if (existingRoom) {
      if (typeof rawNickname === 'string' && existingRoom.session.getPhase() === 'lobby') {
        if (existingRoom.session.setPlayerNickname(existingPlayer, rawNickname)) {
          broadcastState(existingRoom);
        }
      }
      socket.emit('player:assigned', { roomCode: code, playerId: existingPlayer });
      socket.emit('state:sync', existingRoom.session.getState());
      return;
    }
  }

  // Validate target capacity and slot availability BEFORE leaving current room or creating a room
  if (!rooms.canCreateNewRoom(code)) {
    socket.emit('error:notice', { message: 'Сервер сейчас переполнен. Попробуйте чуть позже.' });
    socket.emit('room:rejected', { reason: 'server_full' });
    return;
  }

  const candidateRoom = rooms.get(code);
  let slot: PlayerId | null = null;
  if (isPlayerId(rawPreferredPlayer)) {
    if (candidateRoom && candidateRoom.session.isSlotOccupied(rawPreferredPlayer)) {
      socket.emit('error:notice', {
        message: `Слот Player${rawPreferredPlayer} уже занят в комнате ${code}.`,
      });
      socket.emit('room:rejected', { reason: 'slot_taken' });
      return;
    }
    slot = rawPreferredPlayer;
  } else {
    slot = candidateRoom ? candidateRoom.session.findFirstFreeSlot() : '1';
    if (!slot) {
      socket.emit('error:notice', {
        message: `Комната ${code} заполнена (3/3). Создайте новую комнату.`,
      });
      socket.emit('room:rejected', { reason: 'room_full' });
      return;
    }
  }

  // Throttle only new room creation so switches/joins into existing rooms always get an immediate reply
  if (!candidateRoom) {
    const now = Date.now();
    const prevCreate = lastCreateRoomAt.get(socket.id) ?? 0;
    if (now - prevCreate < MIN_CREATE_ROOM_INTERVAL_MS) {
      socket.emit('error:notice', { message: 'Слишком частые попытки создать комнату. Подождите секунду.' });
      if (!existingCode) {
        socket.emit('room:rejected', { reason: 'rate_limited' });
      }
      return;
    }
    lastCreateRoomAt.set(socket.id, now);
  }

  if (existingCode) {
    leaveCurrentRoom(socket);
  }

  const room = rooms.getOrCreate(code);
  if (!room) {
    socket.emit('error:notice', { message: 'Сервер сейчас переполнен. Попробуйте чуть позже.' });
    socket.emit('room:rejected', { reason: 'server_full' });
    return;
  }

  socket.join(code);
  socket.data.roomCode = code;
  socket.data.playerId = slot;
  room.session.registerConnection(socket.id, slot);
  if (typeof rawNickname === 'string' && room.session.getPhase() === 'lobby') {
    room.session.setPlayerNickname(slot, rawNickname);
  }
  rooms.markActivity(room);

  // Auto-start when all 3 players have joined the room lobby
  if (room.session.getPhase() === 'lobby' && room.session.getOccupiedSlotsCount() === 3) {
    room.session.startMatch();
  }

  socket.emit('player:assigned', { roomCode: code, playerId: slot });
  broadcastState(room);
}

io.on('connection', (socket) => {
  const queryRoom = socket.handshake.query.room;
  const queryPlayer = socket.handshake.query.player;
  if (typeof queryRoom === 'string' && queryRoom.trim()) {
    joinRoom(socket, queryRoom, queryPlayer);
  }

  socket.on('room:join', (payload: { roomCode?: unknown; playerId?: unknown; nickname?: unknown }) => {
    joinRoom(socket, payload?.roomCode, payload?.playerId, payload?.nickname);
  });

  socket.on('room:nick', (payload: { nickname?: unknown }) => {
    const ctx = getSocketRoom(socket);
    if (!ctx) return;
    if (ctx.room.session.getPhase() !== 'lobby') {
      socket.emit('error:notice', { message: 'Ник можно менять только в лобби до старта.' });
      return;
    }
    const now = Date.now();
    if (now - (lastNickAt.get(socket.id) ?? 0) < MIN_NICK_INTERVAL_MS) return;
    lastNickAt.set(socket.id, now);
    if (ctx.room.session.setPlayerNickname(ctx.playerId, payload?.nickname)) {
      broadcastState(ctx.room);
    }
  });

  socket.on('room:start', () => {
    const ctx = getSocketRoom(socket);
    if (!ctx) return;
    if (ctx.room.session.getPhase() === 'lobby' && ctx.room.session.getOccupiedSlotsCount() >= 1) {
      if (ctx.room.session.startMatch()) {
        broadcastState(ctx.room);
      }
    }
  });

  socket.on('message:send', (payload: { text?: unknown; crit?: unknown }) => {
    const ctx = getSocketRoom(socket);
    if (!ctx) {
      socket.emit('error:notice', { message: 'Сначала войдите в комнату.' });
      return;
    }
    const { room, playerId } = ctx;
    if (room.session.getPhase() === 'lobby') {
      socket.emit('error:notice', { message: 'Игра ещё не началась — ждём остальных в лобби.' });
      return;
    }
    if (room.session.getWinnerId() !== null) {
      socket.emit('error:notice', { message: 'Бой завершён! Нажмите «Сыграть ещё».' });
      return;
    }
    if (room.session.getPhase() === 'dodge' || room.session.getPhase() === 'thinking') {
      socket.emit('error:notice', { message: 'Сначала дождись конца текущего хода!' });
      return;
    }
    if (!ensurePlayerTurn(room, playerId, socket.id)) return;

    const now = Date.now();
    const prevTime = room.lastMessageAt.get(socket.id) ?? 0;
    if (now - prevTime < MIN_MESSAGE_INTERVAL_MS) return;

    const text = typeof payload?.text === 'string' ? payload.text.trim() : '';
    if (!text) return;
    if (text.length > MAX_MESSAGE_LENGTH) {
      socket.emit('error:notice', { message: `Максимум ${MAX_MESSAGE_LENGTH} символов.` });
      return;
    }

    room.lastMessageAt.set(socket.id, now);
    handlePickup(room, playerId, text, payload?.crit === true);
  });

  socket.on('battle:act', (payload: { actId?: unknown }) => {
    const ctx = getSocketRoom(socket);
    if (!ctx || !isActId(payload?.actId)) return;
    if (ctx.room.session.getWinnerId() !== null || ctx.room.session.getPhase() !== 'action') return;
    if (!ensurePlayerTurn(ctx.room, ctx.playerId, socket.id)) return;
    handleAct(ctx.room, ctx.playerId, payload.actId, socket.id);
  });

  socket.on('battle:item', (payload: { itemId?: unknown }) => {
    const ctx = getSocketRoom(socket);
    if (!ctx || !isItemId(payload?.itemId)) return;
    if (ctx.room.session.getWinnerId() !== null || ctx.room.session.getPhase() !== 'action') return;
    if (!ensurePlayerTurn(ctx.room, ctx.playerId, socket.id)) return;
    handleItem(ctx.room, ctx.playerId, payload.itemId, socket.id);
  });

  socket.on('battle:kiss', () => {
    const ctx = getSocketRoom(socket);
    if (!ctx || ctx.room.session.getWinnerId() !== null || ctx.room.session.getPhase() !== 'action') return;
    if (!ensurePlayerTurn(ctx.room, ctx.playerId, socket.id)) return;
    handleKiss(ctx.room, ctx.playerId);
  });

  socket.on('wave:move', (payload: { x?: unknown; y?: unknown }) => {
    const ctx = getSocketRoom(socket);
    if (!ctx || ctx.room.session.getPhase() !== 'dodge') return;
    const x = typeof payload?.x === 'number' ? clamp(payload.x, 0, 1) : 0.5;
    const y = typeof payload?.y === 'number' ? clamp(payload.y, 0, 1) : 0.5;
    ctx.room.heartPositions[ctx.playerId] = { x, y, hp: ctx.room.session.getPlayer(ctx.playerId).hp };
    io.to(ctx.room.code).volatile.emit('hearts:sync', ctx.room.heartPositions);
  });

  socket.on('wave:graze', () => {
    const ctx = getSocketRoom(socket);
    if (!ctx || ctx.room.session.getPhase() !== 'dodge') return;
    const now = Date.now();
    if (now - (ctx.room.lastGrazeAt.get(ctx.playerId) ?? 0) < MIN_GRAZE_INTERVAL_MS) return;
    ctx.room.lastGrazeAt.set(ctx.playerId, now);
    if (ctx.room.session.registerGraze(ctx.playerId)) {
      broadcastState(ctx.room);
    }
  });

  socket.on('wave:hit', (payload: { damage?: unknown }) => {
    const ctx = getSocketRoom(socket);
    if (!ctx || ctx.room.session.getPhase() !== 'dodge') return;
    const now = Date.now();
    if (now - (ctx.room.lastHitAt.get(ctx.playerId) ?? 0) < MIN_HIT_INTERVAL_MS) return;
    ctx.room.lastHitAt.set(ctx.playerId, now);
    const dmg = typeof payload?.damage === 'number' ? payload.damage : 14;
    if (ctx.room.session.registerHit(ctx.playerId, dmg)) {
      broadcastState(ctx.room);
    }
  });

  socket.on('game:reset', () => {
    const ctx = getSocketRoom(socket);
    if (!ctx) return;
    clearActiveDelay(ctx.room);
    clearWaveTimer(ctx.room);
    ctx.room.lastHitAt.clear();
    ctx.room.lastGrazeAt.clear();
    delete ctx.room.heartPositions['1'];
    delete ctx.room.heartPositions['2'];
    delete ctx.room.heartPositions['3'];
    broadcastHearts(ctx.room);
    ctx.room.session.reset();
    broadcastState(ctx.room);
  });

  socket.on('disconnect', () => {
    lastCreateRoomAt.delete(socket.id);
    lastNickAt.delete(socket.id);
    leaveCurrentRoom(socket);
  });
});

server.listen(PORT, () => {
  console.log(
    `[neuro-milfa-backend] listening on http://localhost:${PORT} (mode: ${aiConfig.mode}, model: ${aiConfig.model}, static: ${fs.existsSync(frontendIndexHtml) ? 'enabled' : 'disabled'})`,
  );
});
