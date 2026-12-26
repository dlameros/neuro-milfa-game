export type PlayerId = '1' | '2' | '3';

export type AiMode = 'groq' | 'demo';

export type Emotion = 'neutral' | 'blush' | 'smug' | 'angry';

export type BattlePhase = 'action' | 'thinking' | 'dodge' | 'gameover';

export type WavePattern = 'hearts' | 'needles' | 'storm' | 'bubbles';

export type ActId = 'compliment' | 'self_irony' | 'tease_rival' | 'deep_gaze';

export type ItemId = 'champagne' | 'poem' | 'poker_face';

export interface PlayerState {
  id: PlayerId;
  name: string;
  sympathy: number;
  connected: boolean;
  lastDelta: number | null;
  hp: number;
  maxHp: number;
  tp: number;
  items: Record<ItemId, number>;
  buffPoem: boolean;
  buffShield: boolean;
  buffCalm: boolean;
  waveHitsTaken: number;
  waveGrazes: number;
  knockedOutInWave: boolean;
}

export interface ActiveWave {
  id: string;
  pattern: WavePattern;
  emotion: Emotion;
  title: string;
  seed: number;
  startedAt: number;
  durationMs: number;
  intensity: 1 | 2 | 3;
  calmModifier: boolean;
  attackerPlayerId: PlayerId;
}

export interface LastPlayerLine {
  id: string;
  playerId: PlayerId;
  playerName: string;
  text: string;
  durationMs: number;
  timestamp: number;
}

export interface LastBubble {
  id: string;
  text: string;
  thought: string;
  targetPlayerId: PlayerId;
  targetPlayerName: string;
  delta: number;
  crit: boolean;
  emotion: Emotion;
  durationMs: number;
  timestamp: number;
}

export type ChatMessage =
  | {
      id: string;
      kind: 'player';
      playerId: PlayerId;
      playerName: string;
      text: string;
      timestamp: number;
    }
  | {
      id: string;
      kind: 'reply';
      targetPlayerId: PlayerId;
      targetPlayerName: string;
      text: string;
      sympathyDelta: number;
      emotion: Emotion;
      timestamp: number;
    }
  | {
      id: string;
      kind: 'thought';
      targetPlayerId: PlayerId;
      targetPlayerName: string;
      text: string;
      sympathyDelta: number;
      timestamp: number;
    }
  | {
      id: string;
      kind: 'system';
      text: string;
      timestamp: number;
    };

export interface GameState {
  players: Record<PlayerId, PlayerState>;
  messages: ChatMessage[];
  winnerId: PlayerId | null;
  isThinking: boolean;
  thinkingForPlayerId: PlayerId | null;
  aiMode: AiMode;
  aiModel: string;
  roundCount: number;
  phase: BattlePhase;
  emotion: Emotion;
  activeWave: ActiveWave | null;
  lastPlayerLine: LastPlayerLine | null;
  lastBubble: LastBubble | null;
  bannerText: string | null;
}

export interface HeartPos {
  x: number;
  y: number;
  hp: number;
}

export const PLAYER_ACCENTS: Record<
  PlayerId,
  { badge: string; border: string; bubble: string; text: string; dot: string; heartHex: string }
> = {
  '1': {
    badge: 'bg-sky-500/15 text-sky-200 border-sky-400/35',
    border: 'border-sky-400/60',
    bubble: 'bg-sky-500/15 border-sky-400/35',
    text: 'text-sky-300',
    dot: 'bg-sky-400',
    heartHex: '#38bdf8',
  },
  '2': {
    badge: 'bg-emerald-500/15 text-emerald-200 border-emerald-400/35',
    border: 'border-emerald-400/60',
    bubble: 'bg-emerald-500/15 border-emerald-400/35',
    text: 'text-emerald-300',
    dot: 'bg-emerald-400',
    heartHex: '#34d399',
  },
  '3': {
    badge: 'bg-fuchsia-500/15 text-fuchsia-200 border-fuchsia-400/35',
    border: 'border-fuchsia-400/60',
    bubble: 'bg-fuchsia-500/15 border-fuchsia-400/35',
    text: 'text-fuchsia-300',
    dot: 'bg-fuchsia-400',
    heartHex: '#e879f9',
  },
};

export const ACT_DEFS: Array<{ id: ActId; name: string; desc: string; tpCost: number }> = [
  { id: 'compliment', name: 'Комплимент', desc: '+6…+9 симп.', tpCost: 0 },
  { id: 'self_irony', name: 'Самоирония', desc: '+5…+8 и мягче волна', tpCost: 0 },
  { id: 'tease_rival', name: 'Подкол', desc: '−5 лидеру, +5 тебе', tpCost: 25 },
  { id: 'deep_gaze', name: 'Взгляд', desc: 'Крит +14 симп.!', tpCost: 50 },
];

export const ITEM_DEFS: Array<{ id: ItemId; name: string; desc: string; icon: string }> = [
  { id: 'champagne', name: 'Игристое', desc: '+40 HP и +4 симп.', icon: '🥂' },
  { id: 'poem', name: 'Стихи', desc: 'След. ПИКАП +6', icon: '💌' },
  { id: 'poker_face', name: 'Покерфейс', desc: 'Щит −50% урона', icon: '🕶️' },
];
