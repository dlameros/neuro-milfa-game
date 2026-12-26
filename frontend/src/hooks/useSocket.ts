import { useCallback, useEffect, useRef, useState } from 'react';
import { io, Socket } from 'socket.io-client';
import { ActId, GameState, HeartPos, ItemId, PlayerId } from '../types';

const BACKEND_URL = import.meta.env.VITE_BACKEND_URL?.trim() || undefined;

export function useSocket(playerId: PlayerId | null) {
  const socketRef = useRef<Socket | null>(null);
  const [state, setState] = useState<GameState | null>(null);
  const [hearts, setHearts] = useState<Partial<Record<PlayerId, HeartPos>>>({});
  const [connected, setConnected] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);

  useEffect(() => {
    const socket = io(BACKEND_URL, {
      query: playerId ? { player: playerId } : undefined,
      transports: ['websocket', 'polling'],
      reconnectionAttempts: 20,
      reconnectionDelay: 1000,
    });
    socketRef.current = socket;

    socket.on('connect', () => {
      setConnected(true);
      if (playerId) {
        socket.emit('player:join', { playerId });
      }
    });

    socket.on('disconnect', () => {
      setConnected(false);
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
  }, [playerId]);

  useEffect(() => {
    if (!notice) return;
    const timer = window.setTimeout(() => setNotice(null), 4500);
    return () => window.clearTimeout(timer);
  }, [notice]);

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
    hearts,
    connected,
    notice,
    dismissNotice,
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
