import { GameSession } from './session';
import { AiMode, HeartPos, PlayerId } from './types';

export const MAX_ROOMS = 200;
export const ROOM_IDLE_TTL_MS = 15 * 60 * 1000;
const ROOM_CODE_REGEX = /^[A-Z0-9]{4,10}$/;

export function normalizeRoomCode(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const code = raw.trim().toUpperCase();
  if (!ROOM_CODE_REGEX.test(code)) return null;
  return code;
}

export interface RoomContext {
  code: string;
  session: GameSession;
  processingQueue: Promise<void>;
  waveTimer: NodeJS.Timeout | null;
  cancelActiveDelay: (() => void) | null;
  activeTurnAbort: AbortController | null;
  lastMessageAt: Map<string, number>;
  lastHitAt: Map<PlayerId, number>;
  lastGrazeAt: Map<PlayerId, number>;
  heartPositions: Partial<Record<PlayerId, HeartPos>>;
  idleSince: number | null;
}

export class RoomManager {
  private readonly rooms = new Map<string, RoomContext>();
  private readonly gcTimer: NodeJS.Timeout;

  constructor(
    private readonly aiMode: AiMode,
    private readonly aiModel: string,
  ) {
    this.gcTimer = setInterval(() => this.pruneIdleRooms(), 60_000);
    this.gcTimer.unref?.();
  }

  get(code: string): RoomContext | undefined {
    return this.rooms.get(code);
  }

  getOrCreate(code: string): RoomContext | null {
    const existing = this.rooms.get(code);
    if (existing) {
      existing.idleSince = null;
      return existing;
    }
    if (this.rooms.size >= MAX_ROOMS) {
      return null;
    }
    const room: RoomContext = {
      code,
      session: new GameSession(this.aiMode, this.aiModel, code),
      processingQueue: Promise.resolve(),
      waveTimer: null,
      cancelActiveDelay: null,
      activeTurnAbort: null,
      lastMessageAt: new Map(),
      lastHitAt: new Map(),
      lastGrazeAt: new Map(),
      heartPositions: {},
      idleSince: null,
    };
    this.rooms.set(code, room);
    return room;
  }

  markActivity(room: RoomContext): void {
    if (
      room.session.getOnlineCount() === 0 &&
      room.session.getPhase() === 'lobby' &&
      room.session.getState().roundCount === 0
    ) {
      this.cleanupRoomTimers(room);
      this.rooms.delete(room.code);
      return;
    }
    room.idleSince = room.session.getOnlineCount() === 0 ? Date.now() : null;
  }

  canCreateNewRoom(code: string): boolean {
    return this.rooms.has(code) || this.rooms.size < MAX_ROOMS;
  }

  cleanupRoomTimers(room: RoomContext): void {
    if (room.activeTurnAbort) {
      room.activeTurnAbort.abort();
      room.activeTurnAbort = null;
    }
    if (room.cancelActiveDelay) {
      const cancel = room.cancelActiveDelay;
      room.cancelActiveDelay = null;
      cancel();
    }
    if (room.waveTimer) {
      clearTimeout(room.waveTimer);
      room.waveTimer = null;
    }
  }

  getRoomCount(): number {
    return this.rooms.size;
  }

  getTotalPlayersOnline(): number {
    let total = 0;
    for (const room of this.rooms.values()) {
      total += room.session.getOnlineCount();
    }
    return total;
  }

  private pruneIdleRooms(): void {
    const now = Date.now();
    for (const [code, room] of this.rooms.entries()) {
      if (room.session.getOnlineCount() === 0 && room.idleSince !== null && now - room.idleSince >= ROOM_IDLE_TTL_MS) {
        this.cleanupRoomTimers(room);
        this.rooms.delete(code);
      }
    }
  }
}
