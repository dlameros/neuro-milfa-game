import { useEffect, useRef } from 'react';
import { ChatMessage, Emotion, PLAYER_ACCENTS, PlayerId } from '../types';
import { NeuroAvatar } from './NeuroAvatar';

interface ChatDisplayProps {
  messages: ChatMessage[];
  currentPlayerId: PlayerId;
  isThinking: boolean;
  thinkingForPlayerId: PlayerId | null;
  emotion: Emotion;
}

const EMOTION_TAGS: Record<Emotion, { label: string; className: string }> = {
  blush: {
    label: 'смущена',
    className: 'bg-rose-500/20 text-rose-200 ring-1 ring-rose-400/35',
  },
  smug: {
    label: 'дразнит',
    className: 'bg-fuchsia-500/20 text-fuchsia-200 ring-1 ring-fuchsia-400/35',
  },
  angry: {
    label: 'злится',
    className: 'bg-red-500/25 text-red-200 ring-1 ring-red-400/40',
  },
  neutral: {
    label: 'спокойна',
    className: 'bg-white/10 text-stone-300 ring-1 ring-white/15',
  },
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
  emotion,
}: ChatDisplayProps) {
  const bottomRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
  }, [messages.length, isThinking]);

  return (
    <div className="chat-scroll flex-1 space-y-2.5 overflow-y-auto px-3 py-3">
      {messages.length === 0 && !isThinking && (
        <div className="flex h-full min-h-[120px] items-center justify-center px-3 text-center">
          <p className="rounded-xl border border-white/10 bg-black/40 px-3.5 py-2.5 text-xs text-stone-400">
            Хроника пуста. Сделай первый ход через <span className="font-bold text-rose-300">ПИКАП</span> или{' '}
            <span className="font-bold text-amber-300">ПРИЁМ</span>.
          </p>
        </div>
      )}

      {messages.map((msg) => {
        if (msg.kind === 'system') {
          return (
            <div key={msg.id} className="animate-fade-slide flex justify-center py-0.5">
              <div className="max-w-full rounded-full border border-rose-200/15 bg-black/55 px-3 py-1 text-center text-[11px] font-medium leading-snug text-rose-100/80 shadow-sm">
                <span className="mr-1 text-amber-300/80">◆</span>
                {msg.text}
              </div>
            </div>
          );
        }

        if (msg.kind === 'player') {
          const isMe = msg.playerId === currentPlayerId;
          const accent = PLAYER_ACCENTS[msg.playerId];
          return (
            <div
              key={msg.id}
              className={`animate-fade-slide flex flex-col ${isMe ? 'items-end' : 'items-start'}`}
            >
              <div className="mb-1 flex items-center gap-1.5 px-1 text-[10px] font-bold tracking-wide">
                <span className={`h-1.5 w-1.5 rounded-full ${accent.dot}`} />
                <span className={accent.text}>
                  {msg.playerName}
                  {isMe ? ' (вы)' : ''}
                </span>
                <span className="font-medium text-stone-500">{formatTime(msg.timestamp)}</span>
              </div>
              <div
                className={`max-w-[90%] break-words rounded-xl border px-3 py-2 text-[13px] leading-snug text-stone-100 shadow-sm ${
                  accent.bubble
                } ${isMe ? 'rounded-tr-sm' : 'rounded-tl-sm'}`}
              >
                {msg.text}
              </div>
            </div>
          );
        }

        if (msg.kind === 'reply') {
          const deltaPositive = msg.sympathyDelta > 0;
          const deltaNegative = msg.sympathyDelta < 0;
          const emotionTag = EMOTION_TAGS[msg.emotion];
          return (
            <div key={msg.id} className="animate-fade-slide flex items-start gap-2">
              <div className="mt-0.5 shrink-0">
                <NeuroAvatar emotion={msg.emotion} isThinking={false} compact={true} />
              </div>
              <div className="min-w-0 flex-1">
                <div className="mb-1 flex flex-wrap items-center gap-1.5 text-[10px]">
                  <span className="font-extrabold tracking-wider text-rose-300">НЕЙРО.МИЛФА</span>
                  <span className="text-stone-500">→ {msg.targetPlayerName}</span>
                  <span
                    className={`rounded px-1.5 py-0.5 font-extrabold tabular-nums leading-none ${
                      deltaPositive
                        ? 'bg-emerald-500/20 text-emerald-300 ring-1 ring-emerald-400/35'
                        : deltaNegative
                          ? 'bg-sky-500/20 text-sky-300 ring-1 ring-sky-400/35'
                          : 'bg-white/10 text-stone-300 ring-1 ring-white/15'
                    }`}
                  >
                    {formatDelta(msg.sympathyDelta)}
                  </span>
                  <span
                    className={`rounded-full px-1.5 py-0.5 text-[9px] font-bold uppercase tracking-wider leading-none ${emotionTag.className}`}
                  >
                    {emotionTag.label}
                  </span>
                </div>
                <div className="break-words rounded-lg rounded-tl-sm border-2 border-white/80 bg-black/90 px-3 py-2 text-[13px] leading-snug text-white shadow-[0_0_12px_rgba(244,63,94,0.12)]">
                  <span className="mr-1.5 font-mono text-rose-300">*</span>
                  {msg.text}
                </div>
                <div className="mt-0.5 px-1 text-[10px] text-stone-500">
                  {formatTime(msg.timestamp)}
                </div>
              </div>
            </div>
          );
        }

        // exclusiveThought — visibly stamped "ЭКСКЛЮЗИВ" in dashed golden amber
        return (
          <div key={msg.id} className="animate-fade-slide pl-7">
            <div className="thought-card rounded-lg border border-dashed border-amber-400/70 bg-gradient-to-br from-amber-500/15 via-amber-900/10 to-rose-950/20 px-3 py-2 shadow-[inset_0_0_18px_rgba(245,158,11,0.08)]">
              <div className="mb-1 flex flex-wrap items-center gap-1.5">
                <span className="inline-flex items-center rounded border border-dashed border-amber-300/80 bg-amber-400/20 px-1.5 py-0.5 text-[9px] font-black uppercase tracking-[0.16em] text-amber-200 leading-none">
                  ЭКСКЛЮЗИВ
                </span>
                <span className="text-[10px] font-semibold text-amber-200/75">
                  о {msg.targetPlayerName}
                </span>
              </div>
              <p className="break-words text-[12px] italic leading-snug text-amber-50/90">
                «{msg.text}»
              </p>
            </div>
          </div>
        );
      })}

      {isThinking && (
        <div className="animate-fade-slide flex items-center gap-2 py-0.5">
          <div className="shrink-0">
            <NeuroAvatar emotion={emotion} isThinking={true} compact={true} />
          </div>
          <div className="rounded-lg rounded-tl-sm border border-rose-300/35 bg-black/75 px-3 py-2 text-[11px] font-semibold text-rose-200/90">
            <span>
              НЕЙРО.МИЛФА думает
              {thinkingForPlayerId ? ` о Player${thinkingForPlayerId}` : ''}
            </span>
            <span className="ml-1 inline-flex gap-0.5">
              <span className="animate-bounce" style={{ animationDelay: '0ms' }}>
                .
              </span>
              <span className="animate-bounce" style={{ animationDelay: '150ms' }}>
                .
              </span>
              <span className="animate-bounce" style={{ animationDelay: '300ms' }}>
                .
              </span>
            </span>
          </div>
        </div>
      )}

      <div ref={bottomRef} />
    </div>
  );
}
