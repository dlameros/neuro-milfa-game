import { useCallback, useEffect, useRef, useState } from 'react';
import { io, Socket } from 'socket.io-client';
import { ActId, GameState, HeartPos, ItemId, PlayerId } from '../types';

const BACKEND_URL = import.meta.env.VITE_BACKEND_URL?.trim() || undefined;

export type RoomRejectReason = 'invalid_room' | 'room_full' | 'slot_taken' | 'server_full' | 'rate_limited' | null;

export function useSocket(roomCode: string | null, preferredPlayerId: PlayerId | null, nickname: string) {
  const socketRef = useRef<Socket | null>(null);
  const nicknameRef = useRef(nickname);
  nicknameRef.current = nickname;
  const [state, setState] = useState<GameState | null>(null);
  const [assignedPlayerId, setAssignedPlayerId] = useState<PlayerId | null>(null);
  const [hearts, setHearts] = useState<Partial<Record<PlayerId, HeartPos>>>({});
  const [connected, setConnected] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [rejectedReason, setRejectedReason] = useState<RoomRejectReason>(null);

  useEffect(() => {
    setState(null);
    setAssignedPlayerId(null);
    setHearts({});
    setConnected(false);
    setRejectedReason(null);
    setNotice(null);

    if (!roomCode) {
      return;
    }

    // Join strictly via single 'room:join' emit on connect to avoid double join notices on reject
    const socket = io(BACKEND_URL, {
      transports: ['websocket', 'polling'],
      reconnectionAttempts: Infinity,
      reconnectionDelay: 1000,
      reconnectionDelayMax: 4000,
    });
    socketRef.current = socket;

    socket.on('connect', () => {
      setConnected(true);
      const trimmedNick = nicknameRef.current.trim();
      socket.emit('room:join', {
        roomCode,
        ...(preferredPlayerId ? { playerId: preferredPlayerId } : {}),
        ...(trimmedNick ? { nickname: trimmedNick } : {}),
      });
    });

    socket.on('disconnect', () => {
      setConnected(false);
    });

    socket.on('player:assigned', (payload: { roomCode?: string; playerId?: PlayerId }) => {
      if (payload?.playerId) {
        setAssignedPlayerId(payload.playerId);
        setRejectedReason(null);
      }
    });

    socket.on('room:rejected', (payload: { reason?: RoomRejectReason }) => {
      setRejectedReason(payload?.reason ?? 'room_full');
      socket.disconnect();
    });

    socket.on('state:sync', (nextState: GameState) => {
      setState(nextState);
    });

    socket.on('hearts:sync', (nextHearts: Partial<Record<PlayerId, HeartPos>>) => {
      setHearts(nextHearts);
    });

    socket.on('error:notice', (payload: { message?: string }) => {
      if (payload?.message) {
        setNotice(payload.message);
      }
    });

    return () => {
      socket.disconnect();
      socketRef.current = null;
    };
  }, [roomCode, preferredPlayerId]);

  useEffect(() => {
    if (!notice) return;
    const timer = window.setTimeout(() => setNotice(null), 4500);
    return () => window.clearTimeout(timer);
  }, [notice]);

  const startMatch = useCallback(() => {
    socketRef.current?.emit('room:start');
  }, []);

  const updateNickname = useCallback((nextNick: string) => {
    socketRef.current?.emit('room:nick', { nickname: nextNick });
  }, []);

  const sendMessage = useCallback((text: string, crit = false) => {
    const trimmed = text.trim();
    if (!trimmed || !socketRef.current) return;
    socketRef.current.emit('message:send', { text: trimmed, crit });
  }, []);

  const sendAct = useCallback((actId: ActId) => {
    socketRef.current?.emit('battle:act', { actId });
  }, []);

  const sendItem = useCallback((itemId: ItemId) => {
    socketRef.current?.emit('battle:item', { itemId });
  }, []);

  const sendKiss = useCallback(() => {
    socketRef.current?.emit('battle:kiss');
  }, []);

  const sendHeartMove = useCallback((x: number, y: number) => {
    socketRef.current?.emit('wave:move', { x, y });
  }, []);

  const sendGraze = useCallback(() => {
    socketRef.current?.emit('wave:graze');
  }, []);

  const sendHit = useCallback((damage: number) => {
    socketRef.current?.emit('wave:hit', { damage });
  }, []);

  const resetGame = useCallback(() => {
    socketRef.current?.emit('game:reset');
  }, []);

  const dismissNotice = useCallback(() => setNotice(null), []);

  return {
    state,
    assignedPlayerId,
    rejectedReason,
    hearts,
    connected,
    notice,
    dismissNotice,
    startMatch,
    updateNickname,
    sendMessage,
    sendAct,
    sendItem,
    sendKiss,
    sendHeartMove,
    sendGraze,
    sendHit,
    resetGame,
  };
}
