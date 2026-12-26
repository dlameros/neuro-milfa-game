import { useEffect, useRef } from 'react';
import { ChatMessage, Emotion, PLAYER_ACCENTS, PlayerId } from '../types';

interface ChatDisplayProps {
  messages: ChatMessage[];
  currentPlayerId: PlayerId;
  isThinking: boolean;
  thinkingForPlayerId: PlayerId | null;
  emotion: Emotion;
}

const EMOTION_LABELS: Record<Emotion, string> = {
  blush: 'смущена',
  smug: 'дразнит',
  angry: 'злится',
  neutral: 'спокойна',
};

function formatTime(ts: number): string {
  return new Date(ts).toLocaleTimeString('ru-RU', { hour: '2-digit', minute: '2-digit' });
}

function formatDelta(delta: number): string {
  if (delta > 0) return `+${delta}`;
  if (delta < 0) return `−${Math.abs(delta)}`;
  return '0';
}

export function ChatDisplay({
  messages,
  currentPlayerId,
  isThinking,
  thinkingForPlayerId,
}: ChatDisplayProps) {
  const bottomRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
  }, [messages.length, isThinking]);

  return (
    <div className="chat-scroll flex-1 space-y-3 overflow-y-auto px-4 py-4">
      {messages.length === 0 && !isThinking && (
        <p className="py-8 text-center font-mono text-xs text-zinc-400">
          Пока тихо. Сделай первый ход.
        </p>
      )}

      {messages.map((msg) => {
        if (msg.kind === 'system') {
          return (
            <div key={msg.id} className="border-l-2 border-zinc-700 pl-3 py-0.5">
              <p className="text-[11px] leading-relaxed text-zinc-400">{msg.text}</p>
            </div>
          );
        }

        if (msg.kind === 'player') {
          const isMe = msg.playerId === currentPlayerId;
          const accent = PLAYER_ACCENTS[msg.playerId];
          return (
            <div
              key={msg.id}
              className="border-l-2 pl-3 py-0.5"
              style={{ borderColor: accent.heartHex }}
            >
              <div className="mb-0.5 flex items-baseline justify-between gap-2 text-[10px]">
                <span className={`font-bold ${accent.text}`}>
                  {msg.playerName}
                  {isMe ? ' (вы)' : ''}
                </span>
                <span className="font-mono text-zinc-400">{formatTime(msg.timestamp)}</span>
              </div>
              <p className="break-words text-[13px] leading-snug text-zinc-100">{msg.text}</p>
            </div>
          );
        }

        if (msg.kind === 'reply') {
          return (
            <div key={msg.id} className="border-l-2 border-white pl-3 py-0.5">
              <div className="mb-0.5 flex flex-wrap items-baseline gap-2 text-[10px]">
                <span className="font-bold uppercase tracking-wider text-white">НЕЙРО.МИЛФА</span>
                <span className="text-zinc-400">→ {msg.targetPlayerName}</span>
                <span
                  className={`font-mono font-bold tabular-nums ${
                    msg.sympathyDelta > 0
                      ? 'text-emerald-400'
                      : msg.sympathyDelta < 0
                        ? 'text-sky-400'
                        : 'text-zinc-400'
                  }`}
                >
                  {formatDelta(msg.sympathyDelta)}
                </span>
                <span className="text-zinc-400">{EMOTION_LABELS[msg.emotion]}</span>
                <span className="ml-auto font-mono text-zinc-400">{formatTime(msg.timestamp)}</span>
              </div>
              <p className="break-words text-[13px] leading-snug text-zinc-100">
                <span className="mr-1.5 font-mono text-zinc-400">*</span>
                {msg.text}
              </p>
            </div>
          );
        }

        return (
          <div key={msg.id} className="thought-card px-3 py-2">
            <div className="mb-1 flex items-center gap-2 font-mono text-[9px] uppercase tracking-[0.16em] text-amber-300">
              <span>ЭКСКЛЮЗИВ</span>
              <span className="text-zinc-400">/ {msg.targetPlayerName}</span>
            </div>
            <p className="break-words text-xs italic leading-snug text-amber-100/90">
              «{msg.text}»
            </p>
          </div>
        );
      })}

      {isThinking && (
        <div className="border-l-2 border-zinc-500 pl-3 py-0.5 font-mono text-[11px] text-zinc-400">
          * Думает{thinkingForPlayerId ? ` о Player${thinkingForPlayerId}` : ''}…
        </div>
      )}

      <div ref={bottomRef} />
    </div>
  );
}
