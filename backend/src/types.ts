export type PlayerId = '1' | '2' | '3';

export type AiMode = 'groq' | 'demo';

export type Emotion = 'neutral' | 'blush' | 'smug' | 'angry';

export type BattlePhase = 'lobby' | 'action' | 'thinking' | 'dodge' | 'gameover';

export type WavePattern =
  | 'love_letters'
  | 'kiss_marks'
  | 'cupid_arrows'
  | 'heartbeat_wave'
  | 'champagne_rain'
  | 'eyelash_sweep'
  | 'red_flags'
  | 'ring_spiral'
  | 'gaze_beams';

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
  isErrorFallback?: boolean;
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
  roomCode: string;
  players: Record<PlayerId, PlayerState>;
  messages: ChatMessage[];
  winnerId: PlayerId | null;
  isThinking: boolean;
  thinkingForPlayerId: PlayerId | null;
  aiMode: AiMode;
  aiModel: string;
  roundCount: number;
  phase: BattlePhase;
  activeTurnPlayerId: PlayerId | null;
  emotion: Emotion;
  activeWave: ActiveWave | null;
  lastPlayerLine: LastPlayerLine | null;
  lastBubble: LastBubble | null;
  bannerText: string | null;
}

export interface NeuroMilfaResponse {
  publicReply: string;
  exclusiveThought: string;
  sympathyDelta: number;
  emotion: Emotion;
  isErrorFallback?: boolean;
  errorMessage?: string;
}

export interface HeartPos {
  x: number;
  y: number;
  hp: number;
}
