import {
  ActiveWave,
  AiMode,
  BattlePhase,
  ChatMessage,
  Emotion,
  GameState,
  ItemId,
  LastBubble,
  LastPlayerLine,
  PlayerId,
  PlayerState,
  WavePattern,
} from './types';
import { randomUUID } from 'crypto';

export const PLAYER_IDS: PlayerId[] = ['1', '2', '3'];
export const SYMPATHY_MIN = -100;
export const SYMPATHY_MAX = 100;
export const DELTA_MIN = -10;
export const DELTA_MAX = 15;
export const HP_MAX = 100;
export const TP_MAX = 100;
export const INITIAL_TP = 25;
export const WAVE_DURATION_MS = 6200;
const MAX_MESSAGES = 120;

export function isPlayerId(value: unknown): value is PlayerId {
  return value === '1' || value === '2' || value === '3';
}

export function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

export function computeReadingDurationMs(text: string): number {
  return Math.round(clamp(1400 + text.length * 48, 1800, 5200));
}

export function isEmotion(value: unknown): value is Emotion {
  return value === 'neutral' || value === 'blush' || value === 'smug' || value === 'angry';
}

export function deriveEmotion(delta: number): Emotion {
  if (delta >= 9) return 'blush';
  if (delta <= -4) return 'angry';
  if (delta >= 4) return 'smug';
  return 'neutral';
}

const WAVE_TITLES: Record<WavePattern, string> = {
  love_letters: 'ЛЮБОВНЫЕ ПИСЬМА',
  kiss_marks: 'СЛЕДЫ ПОМАДЫ',
  cupid_arrows: 'СТРЕЛЫ АМУРА',
  heartbeat_wave: 'ПУЛЬС СЕРДЦА',
  champagne_rain: 'БРЫЗГИ ИГРИСТОГО',
  eyelash_sweep: 'РОКОВОЙ ВЗГЛЯД',
  red_flags: 'КРАСНЫЕ ФЛАЖКИ',
  ring_spiral: 'КОЛЬЦА ОЧАРОВАНИЯ',
  gaze_beams: 'ПРОЖИГАЕТ ВЗГЛЯДОМ',
};

const EMOTION_PATTERNS: Record<Emotion, readonly WavePattern[]> = {
  blush: ['love_letters', 'kiss_marks', 'heartbeat_wave', 'ring_spiral'],
  smug: ['cupid_arrows', 'eyelash_sweep', 'red_flags', 'love_letters'],
  angry: ['gaze_beams', 'red_flags', 'cupid_arrows', 'eyelash_sweep'],
  neutral: ['champagne_rain', 'heartbeat_wave', 'ring_spiral', 'kiss_marks'],
};

export function patternForEmotion(
  emotion: Emotion,
  excludePattern?: WavePattern | null,
): { pattern: WavePattern; title: string } {
  const pool = EMOTION_PATTERNS[emotion] ?? EMOTION_PATTERNS.neutral;
  const candidates =
    excludePattern && pool.length >= 2 ? pool.filter((p) => p !== excludePattern) : pool;
  const pattern = candidates[Math.floor(Math.random() * candidates.length)] ?? pool[0];
  return { pattern, title: WAVE_TITLES[pattern] };
}

function createPlayer(id: PlayerId, connected: boolean): PlayerState {
  return {
    id,
    name: `Player${id}`,
    sympathy: 0,
    connected,
    lastDelta: null,
    hp: HP_MAX,
    maxHp: HP_MAX,
    tp: INITIAL_TP,
    items: {
      champagne: 1,
      poem: 1,
      poker_face: 1,
    },
    buffPoem: false,
    buffShield: false,
    buffCalm: false,
    waveHitsTaken: 0,
    waveGrazes: 0,
    knockedOutInWave: false,
  };
}

function createInitialPlayers(connectedCounts: Record<PlayerId, number>): Record<PlayerId, PlayerState> {
  return {
    '1': createPlayer('1', connectedCounts['1'] > 0),
    '2': createPlayer('2', connectedCounts['2'] > 0),
    '3': createPlayer('3', connectedCounts['3'] > 0),
  };
}

function createWelcomeMessage(): ChatMessage {
  return {
    id: randomUUID(),
    kind: 'system',
    text: 'Встреча началась! Выбирай ПИКАП, ПРИЁМ, ПРЕДМЕТ или ПОЦЕЛУЙ. Уклоняйся от атак сердцем (WASD / стрелки / мышь) — грейз даёт TP!',
    timestamp: Date.now(),
  };
}

export class GameSession {
  private players: Record<PlayerId, PlayerState>;
  private messages: ChatMessage[];
  private winnerId: PlayerId | null = null;
  private isThinking = false;
  private thinkingForPlayerId: PlayerId | null = null;
  private roundCount = 0;
  private epoch = 0;
  private phase: BattlePhase = 'lobby';
  private emotion: Emotion = 'neutral';
  private activeWave: ActiveWave | null = null;
  private lastWavePattern: WavePattern | null = null;
  private lastPlayerLine: LastPlayerLine | null = null;
  private lastBubble: LastBubble | null = null;
  private bannerText: string | null = null;
  private readonly socketMap = new Map<string, PlayerId>();
  private readonly connectedCounts: Record<PlayerId, number> = { '1': 0, '2': 0, '3': 0 };

  constructor(
    private readonly aiMode: AiMode,
    private readonly aiModel: string,
    private readonly roomCode = 'MAIN',
  ) {
    this.players = createInitialPlayers(this.connectedCounts);
    this.messages = [createWelcomeMessage()];
  }

  getState(): GameState {
    return {
      roomCode: this.roomCode,
      players: {
        '1': { ...this.players['1'], items: { ...this.players['1'].items } },
        '2': { ...this.players['2'], items: { ...this.players['2'].items } },
        '3': { ...this.players['3'], items: { ...this.players['3'].items } },
      },
      messages: this.messages.slice(),
      winnerId: this.winnerId,
      isThinking: this.isThinking,
      thinkingForPlayerId: this.thinkingForPlayerId,
      aiMode: this.aiMode,
      aiModel: this.aiModel,
      roundCount: this.roundCount,
      phase: this.phase,
      emotion: this.emotion,
      activeWave: this.activeWave ? { ...this.activeWave } : null,
      lastPlayerLine: this.lastPlayerLine ? { ...this.lastPlayerLine } : null,
      lastBubble: this.lastBubble ? { ...this.lastBubble } : null,
      bannerText: this.bannerText,
    };
  }

  getWinnerId(): PlayerId | null {
    return this.winnerId;
  }

  getPhase(): BattlePhase {
    return this.phase;
  }

  getActiveWave(): ActiveWave | null {
    return this.activeWave;
  }

  getEpoch(): number {
    return this.epoch;
  }

  getOnlineCount(): number {
    return this.socketMap.size;
  }

  getOccupiedSlotsCount(): number {
    return PLAYER_IDS.filter((id) => this.connectedCounts[id] > 0).length;
  }

  isSlotOccupied(playerId: PlayerId): boolean {
    return this.connectedCounts[playerId] > 0;
  }

  findFirstFreeSlot(): PlayerId | null {
    for (const id of PLAYER_IDS) {
      if (this.connectedCounts[id] === 0) return id;
    }
    return null;
  }

  startMatch(): boolean {
    if (this.phase !== 'lobby') return false;
    this.phase = 'action';
    this.emotion = 'neutral';
    this.bannerText = 'Все в сборе! Выбери действие.';
    this.addSystemMessage('Бой начался! Покажите, кто завоюет поцелуй.');
    return true;
  }

  getPlayerIdForSocket(socketId: string): PlayerId | undefined {
    return this.socketMap.get(socketId);
  }

  getPlayer(playerId: PlayerId): PlayerState {
    return this.players[playerId];
  }

  registerConnection(socketId: string, playerId: PlayerId): void {
    const previous = this.socketMap.get(socketId);
    if (previous === playerId) return;

    if (previous) {
      this.connectedCounts[previous] = Math.max(0, this.connectedCounts[previous] - 1);
      this.players[previous].connected = this.connectedCounts[previous] > 0;
    }

    this.socketMap.set(socketId, playerId);
    this.connectedCounts[playerId] += 1;
    this.players[playerId].connected = true;
  }

  removeConnection(socketId: string): PlayerId | null {
    const playerId = this.socketMap.get(socketId);
    if (!playerId) return null;

    this.socketMap.delete(socketId);
    this.connectedCounts[playerId] = Math.max(0, this.connectedCounts[playerId] - 1);
    this.players[playerId].connected = this.connectedCounts[playerId] > 0;
    return playerId;
  }

  addSystemMessage(text: string): void {
    this.pushMessage({
      id: randomUUID(),
      kind: 'system',
      text,
      timestamp: Date.now(),
    });
  }

  setBanner(text: string | null): void {
    this.bannerText = text;
  }

  addPlayerMessage(playerId: PlayerId, text: string): ChatMessage {
    const message: ChatMessage = {
      id: randomUUID(),
      kind: 'player',
      playerId,
      playerName: this.players[playerId].name,
      text,
      timestamp: Date.now(),
    };
    this.pushMessage(message);
    this.roundCount += 1;
    return message;
  }

  setThinking(playerId: PlayerId | null): void {
    this.isThinking = playerId !== null;
    this.thinkingForPlayerId = playerId;
    if (playerId !== null && this.winnerId === null) {
      this.phase = 'thinking';
    } else if (this.winnerId === null && this.activeWave === null) {
      this.phase = 'action';
    }
  }

  setReadingReply(): void {
    this.isThinking = false;
    this.thinkingForPlayerId = null;
    if (this.winnerId === null && this.activeWave === null) {
      this.phase = 'thinking';
    }
  }

  setLastPlayerLine(playerId: PlayerId, text: string): LastPlayerLine {
    const line: LastPlayerLine = {
      id: randomUUID(),
      playerId,
      playerName: this.players[playerId].name,
      text,
      durationMs: computeReadingDurationMs(text),
      timestamp: Date.now(),
    };
    this.lastPlayerLine = line;
    return line;
  }

  consumePoemBuff(playerId: PlayerId): boolean {
    const p = this.players[playerId];
    if (p.buffPoem) {
      p.buffPoem = false;
      return true;
    }
    return false;
  }

  spendTp(playerId: PlayerId, cost: number): boolean {
    const p = this.players[playerId];
    if (p.tp < cost) return false;
    p.tp -= cost;
    return true;
  }

  useItem(playerId: PlayerId, itemId: ItemId): boolean {
    const p = this.players[playerId];
    if (p.items[itemId] <= 0) return false;
    p.items[itemId] -= 1;
    if (itemId === 'champagne') {
      p.hp = clamp(p.hp + 40, 0, HP_MAX);
    } else if (itemId === 'poem') {
      p.buffPoem = true;
    } else if (itemId === 'poker_face') {
      p.buffShield = true;
    }
    return true;
  }

  setCalmBuff(playerId: PlayerId, enabled: boolean): void {
    this.players[playerId].buffCalm = enabled;
  }

  adjustSympathy(playerId: PlayerId, rawDelta: number): { delta: number; newSympathy: number; won: boolean } {
    const player = this.players[playerId];
    const delta = Math.round(rawDelta);
    player.sympathy = clamp(player.sympathy + delta, SYMPATHY_MIN, SYMPATHY_MAX);
    player.lastDelta = delta;

    let won = false;
    if (this.winnerId === null && player.sympathy >= SYMPATHY_MAX) {
      this.winnerId = playerId;
      this.phase = 'gameover';
      this.activeWave = null;
      this.emotion = 'blush';
      won = true;
      this.pushMessage({
        id: randomUUID(),
        kind: 'system',
        text: `ПОБЕДА! ${player.name} покорил НЕЙРО.МИЛФУ (+${player.sympathy}) и получает поцелуй!`,
        timestamp: Date.now() + 2,
      });
    }
    return { delta, newSympathy: player.sympathy, won };
  }

  applyAiOutcome(
    playerId: PlayerId,
    publicReply: string,
    exclusiveThought: string,
    rawDelta: number,
    emotion: Emotion,
    options?: { bonusDelta?: number; crit?: boolean; skipClampBase?: boolean; isErrorFallback?: boolean },
  ): { delta: number; newSympathy: number; won: boolean } {
    const baseDelta = options?.skipClampBase
      ? Math.round(rawDelta)
      : Math.round(clamp(rawDelta, DELTA_MIN, DELTA_MAX));
    const bonus = Math.round(options?.bonusDelta ?? 0);
    const totalDelta = baseDelta + bonus;

    const player = this.players[playerId];
    player.sympathy = clamp(player.sympathy + totalDelta, SYMPATHY_MIN, SYMPATHY_MAX);
    player.lastDelta = totalDelta;
    this.emotion = emotion;

    const now = Date.now();
    this.pushMessage({
      id: randomUUID(),
      kind: 'reply',
      targetPlayerId: playerId,
      targetPlayerName: player.name,
      text: publicReply,
      sympathyDelta: totalDelta,
      emotion,
      timestamp: now,
    });
    this.pushMessage({
      id: randomUUID(),
      kind: 'thought',
      targetPlayerId: playerId,
      targetPlayerName: player.name,
      text: exclusiveThought,
      sympathyDelta: totalDelta,
      timestamp: now + 1,
    });

    this.lastBubble = {
      id: randomUUID(),
      text: publicReply,
      thought: exclusiveThought,
      targetPlayerId: playerId,
      targetPlayerName: player.name,
      delta: totalDelta,
      crit: Boolean(options?.crit),
      emotion,
      durationMs: computeReadingDurationMs(publicReply),
      timestamp: now,
      isErrorFallback: options?.isErrorFallback,
    };

    let won = false;
    if (this.winnerId === null && player.sympathy >= SYMPATHY_MAX) {
      this.winnerId = playerId;
      this.phase = 'gameover';
      this.activeWave = null;
      this.emotion = 'blush';
      won = true;
      this.pushMessage({
        id: randomUUID(),
        kind: 'system',
        text: `ПОБЕДА! ${player.name} набрал +${player.sympathy} и получает поцелуй от НЕЙРО.МИЛФЫ!`,
        timestamp: now + 2,
      });
    }

    return { delta: totalDelta, newSympathy: player.sympathy, won };
  }

  startWave(attackerPlayerId: PlayerId, emotion: Emotion): ActiveWave {
    const { pattern, title } = patternForEmotion(emotion, this.lastWavePattern);
    this.lastWavePattern = pattern;
    const maxSympathy = Math.max(...PLAYER_IDS.map((id) => this.players[id].sympathy));
    const intensity: 1 | 2 | 3 = maxSympathy >= 65 || emotion === 'angry' ? 3 : maxSympathy >= 30 ? 2 : 1;
    const calmModifier = PLAYER_IDS.some((id) => this.players[id].buffCalm);

    for (const id of PLAYER_IDS) {
      this.players[id].waveHitsTaken = 0;
      this.players[id].waveGrazes = 0;
      this.players[id].knockedOutInWave = false;
      this.players[id].buffCalm = false;
    }

    const wave: ActiveWave = {
      id: randomUUID(),
      pattern,
      emotion,
      title,
      seed: Math.floor(Math.random() * 1_000_000) + 1,
      startedAt: Date.now(),
      durationMs: WAVE_DURATION_MS,
      intensity,
      calmModifier,
      attackerPlayerId,
    };
    this.activeWave = wave;
    this.phase = 'dodge';
    return wave;
  }

  registerGraze(playerId: PlayerId): boolean {
    if (this.phase !== 'dodge' || !this.activeWave) return false;
    const p = this.players[playerId];
    if (p.knockedOutInWave || p.waveGrazes >= 10) return false;
    p.waveGrazes += 1;
    p.tp = clamp(p.tp + 4, 0, TP_MAX);
    return true;
  }

  registerHit(playerId: PlayerId, rawDamage: number): { knockedOut: boolean; damage: number } | null {
    if (this.phase !== 'dodge' || !this.activeWave) return null;
    const p = this.players[playerId];
    if (p.knockedOutInWave) return null;

    let damage = Math.round(clamp(rawDamage, 8, 22));
    if (p.buffShield) {
      damage = Math.max(4, Math.round(damage * 0.5));
    }

    p.waveHitsTaken += 1;
    p.hp = clamp(p.hp - damage, 0, HP_MAX);

    if (p.hp <= 0) {
      p.knockedOutInWave = true;
      p.sympathy = clamp(p.sympathy - 8, SYMPATHY_MIN, SYMPATHY_MAX);
      p.lastDelta = -8;
      this.pushMessage({
        id: randomUUID(),
        kind: 'system',
        text: `${p.name} смущён до предела! Сердце разбилось (−8 симпатии, восстановится до 50 HP).`,
        timestamp: Date.now(),
      });
      return { knockedOut: true, damage };
    }

    return { knockedOut: false, damage };
  }

  endWave(waveId: string): boolean {
    if (!this.activeWave || this.activeWave.id !== waveId) return false;

    const cleanDodgers: string[] = [];
    for (const id of PLAYER_IDS) {
      const p = this.players[id];
      p.buffShield = false;
      if (p.knockedOutInWave) {
        p.hp = 50;
        p.knockedOutInWave = false;
      } else if (p.connected && p.waveHitsTaken === 0 && this.winnerId === null) {
        p.sympathy = clamp(p.sympathy + 5, SYMPATHY_MIN, SYMPATHY_MAX);
        p.lastDelta = 5;
        cleanDodgers.push(p.name);
        if (p.sympathy >= SYMPATHY_MAX) {
          this.winnerId = id;
          this.phase = 'gameover';
          this.emotion = 'blush';
          this.pushMessage({
            id: randomUUID(),
            kind: 'system',
            text: `ПОБЕДА! ${p.name} идеально уклонился, набрал +${p.sympathy} и получает поцелуй!`,
            timestamp: Date.now(),
          });
        }
      }
    }

    this.activeWave = null;
    if (this.winnerId === null) {
      this.phase = 'action';
      if (cleanDodgers.length > 0) {
        this.bannerText = `БЕЗ ЦАРАПИН! ${cleanDodgers.join(', ')} (+5)`;
      } else {
        this.bannerText = 'Твой ход! Выбери действие.';
      }
    }
    return true;
  }

  reset(): void {
    this.players = createInitialPlayers(this.connectedCounts);
    this.messages = [
      createWelcomeMessage(),
      {
        id: randomUUID(),
        kind: 'system',
        text: 'Новый бой! Шкалы, HP и предметы сброшены.',
        timestamp: Date.now() + 1,
      },
    ];
    this.winnerId = null;
    this.isThinking = false;
    this.thinkingForPlayerId = null;
    this.roundCount = 0;
    this.phase = this.phase === 'lobby' ? 'lobby' : 'action';
    this.emotion = 'neutral';
    this.activeWave = null;
    this.lastWavePattern = null;
    this.lastPlayerLine = null;
    this.lastBubble = null;
    this.bannerText = 'Новый раунд! Покажи свой шарм.';
    this.epoch += 1;
  }

  getRecentHistory(limit = 14): ChatMessage[] {
    return this.messages.slice(-limit);
  }

  private pushMessage(msg: ChatMessage): void {
    this.messages.push(msg);
    if (this.messages.length > MAX_MESSAGES) {
      this.messages.splice(0, this.messages.length - MAX_MESSAGES);
    }
  }
}
