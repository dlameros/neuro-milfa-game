import 'dotenv/config';
import express from 'express';
import http from 'http';
import cors from 'cors';
import { Server } from 'socket.io';
import { GameSession, PLAYER_IDS, clamp, isPlayerId } from './session';
import { generateNeuroMilfaResponse, getAiConfig } from './ai/neuroMilfa';
import { ActId, Emotion, HeartPos, ItemId, PlayerId } from './types';

const PORT = Number(process.env.PORT) || 3001;
const MAX_MESSAGE_LENGTH = 500;
const MIN_MESSAGE_INTERVAL_MS = 600;
const MIN_HIT_INTERVAL_MS = 450;
const MIN_GRAZE_INTERVAL_MS = 160;

const rawCors = process.env.CORS_ORIGIN?.trim();
const allowedOrigins = rawCors
  ? rawCors.split(',').map((origin) => origin.trim()).filter(Boolean)
  : ['http://localhost:5173', 'http://127.0.0.1:5173'];

const corsOriginOption = allowedOrigins.includes('*') ? true : allowedOrigins;

const aiConfig = getAiConfig();
const session = new GameSession(aiConfig.mode, aiConfig.model);

const app = express();
app.use(cors({ origin: corsOriginOption }));
app.use(express.json());

app.get('/health', (_req, res) => {
  res.json({
    status: 'ok',
    aiMode: aiConfig.mode,
    aiModel: aiConfig.model,
    playersOnline: session.getOnlineCount(),
    phase: session.getPhase(),
    emotion: session.getState().emotion,
    winnerId: session.getWinnerId(),
  });
});

const server = http.createServer(app);
const io = new Server(server, {
  pingInterval: 10000,
  pingTimeout: 10000,
  cors: {
    origin: corsOriginOption,
    methods: ['GET', 'POST'],
  },
});

let processingQueue: Promise<void> = Promise.resolve();
let waveTimer: NodeJS.Timeout | null = null;
let cancelActiveDelay: (() => void) | null = null;
let activeTurnAbort: AbortController | null = null;
const lastMessageAt = new Map<string, number>();
const lastHitAt = new Map<PlayerId, number>();
const lastGrazeAt = new Map<PlayerId, number>();
const heartPositions: Partial<Record<PlayerId, HeartPos>> = {};

function broadcastState(): void {
  io.emit('state:sync', session.getState());
}

function clearWaveTimer(): void {
  if (waveTimer) {
    clearTimeout(waveTimer);
    waveTimer = null;
  }
}

function clearReadingTimer(): void {
  if (cancelActiveDelay) {
    const cancel = cancelActiveDelay;
    cancelActiveDelay = null;
    cancel();
  }
}

function clearActiveDelay(): void {
  if (activeTurnAbort) {
    activeTurnAbort.abort();
    activeTurnAbort = null;
  }
  clearReadingTimer();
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

function sleepForReading(ms: number, epoch: number): Promise<boolean> {
  if (session.getEpoch() !== epoch || session.getWinnerId() !== null) {
    return Promise.resolve(false);
  }
  clearReadingTimer();
  return new Promise((resolve) => {
    const timer = setTimeout(() => {
      if (cancelActiveDelay === cancel) cancelActiveDelay = null;
      resolve(session.getEpoch() === epoch && session.getWinnerId() === null);
    }, ms);
    const cancel = () => {
      clearTimeout(timer);
      resolve(false);
    };
    cancelActiveDelay = cancel;
  });
}

function triggerWave(attackerPlayerId: PlayerId, emotion: Emotion): void {
  clearWaveTimer();
  const epoch = session.getEpoch();
  const wave = session.startWave(attackerPlayerId, emotion);
  lastHitAt.clear();
  lastGrazeAt.clear();
  broadcastState();

  waveTimer = setTimeout(() => {
    waveTimer = null;
    if (session.getEpoch() !== epoch) return;
    if (session.endWave(wave.id)) {
      broadcastState();
    }
  }, wave.durationMs + 200);
}

function enqueueTurn(
  playerId: PlayerId,
  runner: (epoch: number) => Promise<void>,
): void {
  const scheduledEpoch = session.getEpoch();
  processingQueue = processingQueue
    .then(async () => {
      if (session.getEpoch() !== scheduledEpoch || session.getWinnerId() !== null) return;
      if (session.getPhase() !== 'action') return;
      await runner(scheduledEpoch);
    })
    .catch((err) => {
      console.error('[Server] Turn processing error:', err);
      if (session.getEpoch() === scheduledEpoch) {
        clearActiveDelay();
        session.setThinking(null);
        broadcastState();
      }
      io.emit('error:notice', { message: 'Внутренняя ошибка при обработке хода.' });
    });
}

function handlePickup(playerId: PlayerId, text: string, critRequested: boolean): void {
  enqueueTurn(playerId, async (epoch) => {
    const historyBeforeMessage = session.getRecentHistory();
    const playersSnapshot = session.getState().players;
    const poemBonus = session.consumePoemBuff(playerId) ? 6 : 0;
    const critBonus = critRequested ? 4 : 0;

    session.addPlayerMessage(playerId, text);
    const playerLine = session.setLastPlayerLine(playerId, text);
    session.setThinking(playerId);
    session.setBanner(
      critRequested
        ? `КРИТ ПОДАЧИ! ${poemBonus ? '+4 крит и +6 стихи' : '+4 к симпатии'}`
        : poemBonus
          ? 'БОНУС «СТИХИ»! (+6)'
          : null,
    );
    broadcastState();

    const controller = new AbortController();
    activeTurnAbort = controller;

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
      sleepForReading(playerLine.durationMs, epoch),
      aiPromise,
    ]);
    if (activeTurnAbort === controller) activeTurnAbort = null;

    if (!keepGoing || controller.signal.aborted || session.getEpoch() !== epoch || session.getWinnerId() !== null) {
      return;
    }

    if (aiResult.isErrorFallback && aiResult.errorMessage) {
      session.setThinking(null);
      session.setBanner(null);
      session.applyAiOutcome(
        playerId,
        aiResult.publicReply,
        aiResult.exclusiveThought,
        aiResult.sympathyDelta,
        aiResult.emotion,
        { bonusDelta: poemBonus + critBonus, crit: critRequested || poemBonus > 0 },
      );
      broadcastState();
      io.emit('error:notice', { message: aiResult.errorMessage });
      return;
    }

    session.setReadingReply();
    const outcome = session.applyAiOutcome(
      playerId,
      aiResult.publicReply,
      aiResult.exclusiveThought,
      aiResult.sympathyDelta,
      aiResult.emotion,
      { bonusDelta: poemBonus + critBonus, crit: critRequested || poemBonus > 0 },
    );
    broadcastState();

    if (outcome.won) return;

    const replyMs = session.getState().lastBubble?.durationMs ?? 2600;
    const stillActive = await sleepForReading(replyMs, epoch);
    if (!stillActive || session.getEpoch() !== epoch || session.getWinnerId() !== null) return;

    triggerWave(playerId, aiResult.emotion);
  });
}

function isActId(v: unknown): v is ActId {
  return v === 'compliment' || v === 'self_irony' || v === 'tease_rival' || v === 'deep_gaze';
}

function isItemId(v: unknown): v is ItemId {
  return v === 'champagne' || v === 'poem' || v === 'poker_face';
}

function handleAct(playerId: PlayerId, actId: ActId, socketId: string): void {
  enqueueTurn(playerId, async (epoch) => {
    const player = session.getPlayer(playerId);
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
      session.addPlayerMessage(playerId, `[ПРИЁМ: Комплимент] ${playerActionText}`);
    } else if (actId === 'self_irony') {
      delta = 5 + Math.floor(Math.random() * 4);
      emotion = 'neutral';
      session.setCalmBuff(playerId, true);
      playerActionText = 'Изящно пошутил над собой и разрядил обстановку.';
      reply = `Хаха, ${player.name}, мужчина с самоиронией — редкость! Ладно, ударю чуть нежнее.`;
      thought = `Улыбнуло. Пожалуй, ослаблю следующую атаку.`;
      banner = `САМОИРОНИЯ! Атака ослаблена (+${delta})`;
      session.addPlayerMessage(playerId, `[ПРИЁМ: Самоирония] ${playerActionText}`);
    } else if (actId === 'tease_rival') {
      if (!session.spendTp(playerId, 25)) {
        io.to(socketId).emit('error:notice', { message: 'Нужно 25 TP для приёма «Подколоть соперника»! Грейзи пули!' });
        return;
      }
      const rivals = PLAYER_IDS.filter((id) => id !== playerId).map((id) => session.getPlayer(id));
      const target = rivals.reduce((best, r) => (r.sympathy > best.sympathy ? r : best));
      session.adjustSympathy(target.id, -5);
      delta = 5;
      emotion = 'smug';
      playerActionText = `Изящно уколол ${target.name} на глазах у всех.`;
      reply = `Ой, как коварно, ${player.name}! ${target.name} чуть побледнел — мне нравится эта драма!`;
      thought = `Интриги, скандалы… ${target.name} теряет позиции (−5), а я с интересом смотрю.`;
      banner = `${player.name} подколол ${target.name}! (−5 сопернику, +5 себе)`;
      session.addPlayerMessage(playerId, `[ПРИЁМ: Подколоть] ${playerActionText}`);
    } else if (actId === 'deep_gaze') {
      if (!session.spendTp(playerId, 50)) {
        io.to(socketId).emit('error:notice', { message: 'Нужно 50 TP для приёма «Взгляд в глаза»! Грейзи пули!' });
        return;
      }
      delta = 14;
      emotion = 'blush';
      playerActionText = 'Уверенно поймал её взгляд и улыбнулся.';
      reply = `П-постой, ${player.name}… не смотри так прямо! У меня же процессор перегреется!`;
      thought = `Чёрт… этот взгляд бьёт прямо в ядро. Держись, НЕЙРО.МИЛФА!`;
      banner = `КРИТИЧЕСКИЙ ВЗГЛЯД! ${player.name} (+14)`;
      session.addPlayerMessage(playerId, `[ПРИЁМ: Взгляд в глаза] ${playerActionText}`);
    }

    const playerLine = session.setLastPlayerLine(playerId, playerActionText);
    session.setThinking(playerId);
    session.setBanner(banner);
    broadcastState();

    const showReply = await sleepForReading(playerLine.durationMs, epoch);
    if (!showReply || session.getEpoch() !== epoch || session.getWinnerId() !== null) return;

    session.setReadingReply();
    const outcome = session.applyAiOutcome(playerId, reply, thought, delta, emotion, { skipClampBase: true, crit: actId === 'deep_gaze' });
    broadcastState();
    if (outcome.won) return;

    const replyMs = session.getState().lastBubble?.durationMs ?? 2600;
    const stillActive = await sleepForReading(replyMs, epoch);
    if (!stillActive || session.getEpoch() !== epoch || session.getWinnerId() !== null) return;

    triggerWave(playerId, emotion);
  });
}

function handleItem(playerId: PlayerId, itemId: ItemId, socketId: string): void {
  if (session.getWinnerId() !== null || session.getPhase() !== 'action') return;
  const player = session.getPlayer(playerId);
  if (!session.useItem(playerId, itemId)) {
    io.to(socketId).emit('error:notice', { message: 'Этот предмет уже израсходован!' });
    return;
  }

  if (itemId === 'champagne') {
    session.addSystemMessage(`${player.name} поднял бокал игристого (+40 HP, +4 симпатии)!`);
    session.adjustSympathy(playerId, 4);
    session.setBanner(`${player.name}: +40 HP и +4 симпатии!`);
  } else if (itemId === 'poem') {
    session.addSystemMessage(`${player.name} достал стихи из кармана (следующий ПИКАП +6)!`);
    session.setBanner(`${player.name} усилил следующий ПИКАП (+6)!`);
  } else if (itemId === 'poker_face') {
    session.addSystemMessage(`${player.name} включил «Невозмутимость» (щит 50% на следующую волну)!`);
    session.setBanner(`${player.name} активировал щит!`);
  }
  broadcastState();
}

function handleKiss(playerId: PlayerId): void {
  enqueueTurn(playerId, async (epoch) => {
    const player = session.getPlayer(playerId);
    const isSuccess = player.sympathy >= 85 && player.hp >= 50;
    const actionText = isSuccess
      ? 'Рискнул шагнуть ближе и попросил поцелуй…'
      : 'Попытался выпросить поцелуй!';

    session.addPlayerMessage(playerId, `[ПОЦЕЛУЙ] ${actionText}`);
    const playerLine = session.setLastPlayerLine(playerId, actionText);
    session.setThinking(playerId);
    broadcastState();

    const showReply = await sleepForReading(playerLine.durationMs, epoch);
    if (!showReply || session.getEpoch() !== epoch || session.getWinnerId() !== null) return;

    if (isSuccess) {
      session.setReadingReply();
      session.setBanner(`${player.name} ПОКОРИЛ НЕЙРО.МИЛФУ! 💋`);
      const needed = 100 - player.sympathy;
      session.applyAiOutcome(
        playerId,
        `Ты… ты невозможный, ${player.name}. Ладно, подходи ближе — ты его заслужил.`,
        `Сердце колотится на 200%. Всё, я сдаюсь — этот вечер твой!`,
        needed,
        'blush',
        { skipClampBase: true, crit: true },
      );
      broadcastState();
      return;
    }

    const penalty = player.sympathy >= 85 ? -6 : -5;
    const reason =
      player.sympathy >= 85
        ? `Смело, ${player.name}, но ты едва стоишь на ногах! Сначала восстанови дух (HP ≥ 50)!`
        : `Ой, ${player.name}, торопишься! Для поцелуя нужно хотя бы +85 симпатии! Получай залп!`;
    session.setReadingReply();
    session.setBanner(player.sympathy >= 85 ? 'НУЖНО HP ≥ 50!' : 'РАНО ДЛЯ ПОЦЕЛУЯ! (нужно +85)');
    session.applyAiOutcome(
      playerId,
      reason,
      `Какой самоуверенный… надо слегка остудить его пыл!`,
      penalty,
      'angry',
      { skipClampBase: true },
    );
    broadcastState();

    const replyMs = session.getState().lastBubble?.durationMs ?? 2600;
    const stillActive = await sleepForReading(replyMs, epoch);
    if (!stillActive || session.getEpoch() !== epoch || session.getWinnerId() !== null) return;

    triggerWave(playerId, 'angry');
  });
}

io.on('connection', (socket) => {
  const queryPlayer = socket.handshake.query.player;
  if (isPlayerId(queryPlayer)) {
    session.registerConnection(socket.id, queryPlayer);
    broadcastState();
  } else {
    socket.emit('state:sync', session.getState());
  }

  socket.on('player:join', (payload: { playerId?: unknown }) => {
    if (!isPlayerId(payload?.playerId)) {
      socket.emit('error:notice', { message: 'Неверный игрок. Используйте ?player=1, 2 или 3.' });
      return;
    }
    session.registerConnection(socket.id, payload.playerId);
    broadcastState();
  });

  socket.on('message:send', (payload: { text?: unknown; crit?: unknown }) => {
    const playerId = session.getPlayerIdForSocket(socket.id);
    if (!playerId) {
      socket.emit('error:notice', { message: 'Сначала выберите игрока (?player=1/2/3).' });
      return;
    }
    if (session.getWinnerId() !== null) {
      socket.emit('error:notice', { message: 'Бой завершён! Нажмите «Сыграть ещё».' });
      return;
    }
    if (session.getPhase() === 'dodge' || session.getPhase() === 'thinking') {
      socket.emit('error:notice', { message: 'Сначала дождись конца текущей волны!' });
      return;
    }

    const now = Date.now();
    const prevTime = lastMessageAt.get(socket.id) ?? 0;
    if (now - prevTime < MIN_MESSAGE_INTERVAL_MS) return;

    const text = typeof payload?.text === 'string' ? payload.text.trim() : '';
    if (!text) return;
    if (text.length > MAX_MESSAGE_LENGTH) {
      socket.emit('error:notice', { message: `Максимум ${MAX_MESSAGE_LENGTH} символов.` });
      return;
    }

    lastMessageAt.set(socket.id, now);
    handlePickup(playerId, text, payload?.crit === true);
  });

  socket.on('battle:act', (payload: { actId?: unknown }) => {
    const playerId = session.getPlayerIdForSocket(socket.id);
    if (!playerId || !isActId(payload?.actId)) return;
    if (session.getWinnerId() !== null || session.getPhase() !== 'action') return;
    handleAct(playerId, payload.actId, socket.id);
  });

  socket.on('battle:item', (payload: { itemId?: unknown }) => {
    const playerId = session.getPlayerIdForSocket(socket.id);
    if (!playerId || !isItemId(payload?.itemId)) return;
    handleItem(playerId, payload.itemId, socket.id);
  });

  socket.on('battle:kiss', () => {
    const playerId = session.getPlayerIdForSocket(socket.id);
    if (!playerId || session.getWinnerId() !== null || session.getPhase() !== 'action') return;
    handleKiss(playerId);
  });

  socket.on('wave:move', (payload: { x?: unknown; y?: unknown }) => {
    const playerId = session.getPlayerIdForSocket(socket.id);
    if (!playerId || session.getPhase() !== 'dodge') return;
    const x = typeof payload?.x === 'number' ? clamp(payload.x, 0, 1) : 0.5;
    const y = typeof payload?.y === 'number' ? clamp(payload.y, 0, 1) : 0.5;
    heartPositions[playerId] = { x, y, hp: session.getPlayer(playerId).hp };
    io.volatile.emit('hearts:sync', heartPositions);
  });

  socket.on('wave:graze', () => {
    const playerId = session.getPlayerIdForSocket(socket.id);
    if (!playerId || session.getPhase() !== 'dodge') return;
    const now = Date.now();
    if (now - (lastGrazeAt.get(playerId) ?? 0) < MIN_GRAZE_INTERVAL_MS) return;
    lastGrazeAt.set(playerId, now);
    if (session.registerGraze(playerId)) {
      broadcastState();
    }
  });

  socket.on('wave:hit', (payload: { damage?: unknown }) => {
    const playerId = session.getPlayerIdForSocket(socket.id);
    if (!playerId || session.getPhase() !== 'dodge') return;
    const now = Date.now();
    if (now - (lastHitAt.get(playerId) ?? 0) < MIN_HIT_INTERVAL_MS) return;
    lastHitAt.set(playerId, now);
    const dmg = typeof payload?.damage === 'number' ? payload.damage : 14;
    if (session.registerHit(playerId, dmg)) {
      broadcastState();
    }
  });

  socket.on('game:reset', () => {
    clearActiveDelay();
    clearWaveTimer();
    lastHitAt.clear();
    lastGrazeAt.clear();
    delete heartPositions['1'];
    delete heartPositions['2'];
    delete heartPositions['3'];
    session.reset();
    broadcastState();
  });

  socket.on('disconnect', () => {
    lastMessageAt.delete(socket.id);
    const removed = session.removeConnection(socket.id);
    if (removed) {
      delete heartPositions[removed];
      broadcastState();
    }
  });
});

server.listen(PORT, () => {
  console.log(
    `[neuro-milfa-backend] listening on http://localhost:${PORT} (mode: ${aiConfig.mode}, model: ${aiConfig.model})`,
  );
});
