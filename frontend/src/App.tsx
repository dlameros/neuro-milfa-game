import { useEffect, useMemo, useRef, useState } from 'react';
import { ActionMenu } from './components/ActionMenu';
import { ChatDisplay } from './components/ChatDisplay';
import { NeuroAvatar } from './components/NeuroAvatar';
import { PartyHud } from './components/PartyHud';
import { BulletArena } from './game/BulletArena';
import { sound } from './game/sound';
import { useSocket } from './hooks/useSocket';
import { Emotion, PLAYER_ACCENTS, PlayerId, PlayerState } from './types';

const PLAYER_OPTIONS: PlayerId[] = ['1', '2', '3'];

const EMOTION_TAGS: Record<Emotion, { label: string; className: string }> = {
  blush: {
    label: 'смущена',
    className: 'bg-rose-500/25 text-rose-200 ring-1 ring-rose-400/45',
  },
  smug: {
    label: 'дразнит',
    className: 'bg-fuchsia-500/25 text-fuchsia-200 ring-1 ring-fuchsia-400/45',
  },
  angry: {
    label: 'злится',
    className: 'bg-red-500/25 text-red-200 ring-1 ring-red-400/45',
  },
  neutral: {
    label: 'спокойна',
    className: 'bg-white/10 text-stone-300 ring-1 ring-white/20',
  },
};

function readPlayerIdFromUrl(): PlayerId | null {
  const param = new URLSearchParams(window.location.search).get('player');
  if (param === '1' || param === '2' || param === '3') return param;
  return null;
}

function createEmptyPlayer(id: PlayerId): PlayerState {
  return {
    id,
    name: `Player${id}`,
    sympathy: 0,
    connected: false,
    lastDelta: null,
    hp: 100,
    maxHp: 100,
    tp: 0,
    items: { champagne: 0, poem: 0, poker_face: 0 },
    buffPoem: false,
    buffShield: false,
    buffCalm: false,
    waveHitsTaken: 0,
    waveGrazes: 0,
    knockedOutInWave: false,
  };
}

function formatDelta(delta: number): string {
  if (delta > 0) return `+${delta}`;
  if (delta < 0) return `−${Math.abs(delta)}`;
  return '0';
}

export default function App() {
  const playerId = useMemo(() => readPlayerIdFromUrl(), []);
  const {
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
  } = useSocket(playerId);

  const heartsRef = useRef(hearts);
  heartsRef.current = hearts;

  const [muted, setMuted] = useState(() => sound.isMuted());
  const [shakeKey, setShakeKey] = useState(0);
  const [mobileChatOpen, setMobileChatOpen] = useState(false);

  // Track initial state snapshot so page refresh does not misfire shake/fanfare
  const hasSyncedRef = useRef(false);
  const lastBubbleTsRef = useRef<number | null>(null);
  const lastCleanBannerRef = useRef<string | null>(null);
  const prevWinnerIdRef = useRef<PlayerId | null>(null);

  // Typewriter dialogue box state
  const [typedCount, setTypedCount] = useState(0);
  const typedForTsRef = useRef<number | null>(null);
  const typewriterTimerRef = useRef<number | null>(null);

  const lastBubble = state?.lastBubble ?? null;
  const fullBubbleText = lastBubble?.text ?? '';
  const bubbleTimestamp = lastBubble?.timestamp ?? null;
  const bubbleEmotion: Emotion = lastBubble?.emotion ?? state?.emotion ?? 'neutral';

  useEffect(() => {
    if (!state) return;

    const nextBubbleTs = state.lastBubble?.timestamp ?? null;
    const nextBanner = state.bannerText ?? null;
    const nextWinner = state.winnerId ?? null;

    if (!hasSyncedRef.current) {
      hasSyncedRef.current = true;
      lastBubbleTsRef.current = nextBubbleTs;
      lastCleanBannerRef.current =
        nextBanner && nextBanner.startsWith('БЕЗ ЦАРАПИН') ? nextBanner : null;
      prevWinnerIdRef.current = nextWinner;
      return;
    }

    if (nextBubbleTs !== null && nextBubbleTs !== lastBubbleTsRef.current) {
      setShakeKey((k) => k + 1);
    }
    lastBubbleTsRef.current = nextBubbleTs;

    if (nextBanner && nextBanner.startsWith('БЕЗ ЦАРАПИН')) {
      if (nextBanner !== lastCleanBannerRef.current) {
        sound.playCleanDodge();
        lastCleanBannerRef.current = nextBanner;
      }
    } else {
      lastCleanBannerRef.current = null;
    }

    if (nextWinner && prevWinnerIdRef.current === null) {
      sound.playWin();
    }
    prevWinnerIdRef.current = nextWinner;
  }, [state]);

  // Animate typewriter whenever a new lastBubble arrives
  useEffect(() => {
    if (typewriterTimerRef.current !== null) {
      window.clearInterval(typewriterTimerRef.current);
      typewriterTimerRef.current = null;
    }

    if (!lastBubble || bubbleTimestamp === null) {
      typedForTsRef.current = null;
      setTypedCount(0);
      return;
    }

    if (typedForTsRef.current === bubbleTimestamp) return;
    typedForTsRef.current = bubbleTimestamp;

    const text = lastBubble.text;
    const emotionForBlip = lastBubble.emotion;
    let index = 0;
    setTypedCount(0);

    const stepMs = text.length > 140 ? 18 : 24;
    typewriterTimerRef.current = window.setInterval(() => {
      index += 1;
      setTypedCount(index);

      const ch = text[index - 1];
      if (ch && ch !== ' ' && ch !== '—' && ch !== '.' && ch !== ',' && index % 3 === 1) {
        sound.playVoiceBlip(emotionForBlip);
      }

      if (index >= text.length && typewriterTimerRef.current !== null) {
        window.clearInterval(typewriterTimerRef.current);
        typewriterTimerRef.current = null;
      }
    }, stepMs);

    return () => {
      if (typewriterTimerRef.current !== null) {
        window.clearInterval(typewriterTimerRef.current);
        typewriterTimerRef.current = null;
      }
    };
  }, [bubbleTimestamp, lastBubble?.text, lastBubble?.emotion]);

  const handleSkipTypewriter = () => {
    if (typewriterTimerRef.current !== null) {
      window.clearInterval(typewriterTimerRef.current);
      typewriterTimerRef.current = null;
    }
    if (lastBubble && typedCount < fullBubbleText.length) {
      setTypedCount(fullBubbleText.length);
    }
  };

  const handleToggleMute = () => {
    const next = sound.toggleMute();
    setMuted(next);
    if (!next) {
      sound.playMenuTick();
    }
  };

  if (!playerId) {
    return (
      <div className="flex min-h-screen items-center justify-center px-4 py-10">
        <div className="glass-panel relative w-full max-w-2xl overflow-hidden rounded-3xl p-6 text-center shadow-[0_24px_80px_rgba(0,0,0,0.65)] sm:p-10">
          <div className="pointer-events-none absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-rose-400/70 to-transparent" />
          <div className="pointer-events-none absolute inset-x-0 bottom-0 h-px bg-gradient-to-r from-transparent via-amber-300/50 to-transparent" />

          <div className="mb-5 flex justify-center">
            <div className="animate-float-slow">
              <NeuroAvatar emotion="smug" isThinking={false} />
            </div>
          </div>

          <div className="mb-2 inline-flex items-center gap-2 rounded-full border border-amber-300/35 bg-amber-400/10 px-3 py-1 text-[10px] font-extrabold uppercase tracking-[0.22em] text-amber-200">
            <span>♥</span>
            <span>Аркадная босс-дуэль в стиле Deltarune</span>
          </div>

          <h1 className="font-display text-4xl font-bold tracking-tight text-white sm:text-5xl">
            Пикап НЕЙРО.МИЛФЫ
          </h1>

          <p className="mx-auto mt-3 max-w-lg text-sm leading-relaxed text-stone-300">
            Бои в духе Deltarune для <span className="font-bold text-white">3 игроков</span>:
            атакуй дерзким пикапом и приёмами, копи TP, уклоняйся сердцем от атак-волн и читай
            откровенные мысли в общем чате. Первый, кто наберёт{' '}
            <span className="font-extrabold text-amber-300">+100</span>, завоюет поцелуй!
          </p>

          <div className="mt-7 grid gap-3 sm:grid-cols-3">
            {PLAYER_OPTIONS.map((id) => {
              const online = state?.players[id]?.connected ?? false;
              const accent = PLAYER_ACCENTS[id];
              return (
                <a
                  key={id}
                  href={`?player=${id}`}
                  className={`group relative flex flex-col items-center gap-2 rounded-2xl border-2 bg-black/55 p-5 transition-all hover:-translate-y-1 hover:bg-black/80 hover:shadow-[0_0_24px_rgba(244,63,94,0.22)] ${accent.border}`}
                >
                  <span
                    className="text-xl leading-none transition-transform group-hover:scale-125"
                    style={{ color: accent.heartHex }}
                  >
                    ♥
                  </span>
                  <div className="flex items-center gap-2">
                    <span
                      className={`h-2 w-2 rounded-full ${online ? accent.dot : 'bg-stone-600'}`}
                    />
                    <span className="text-base font-extrabold tracking-wide text-white">
                      Player{id}
                    </span>
                  </div>
                  <span className="text-[11px] font-semibold text-stone-400 group-hover:text-stone-200">
                    {online ? 'Уже в сети' : 'Свободно'} • ?player={id}
                  </span>
                </a>
              );
            })}
          </div>

          <p className="mt-6 text-[11px] text-stone-500">
            Совет: открой 3 вкладки для P1, P2 и P3, чтобы сражаться одновременно.
          </p>
        </div>
      </div>
    );
  }

  const players: Record<PlayerId, PlayerState> = state?.players ?? {
    '1': createEmptyPlayer('1'),
    '2': createEmptyPlayer('2'),
    '3': createEmptyPlayer('3'),
  };
  const me = players[playerId];
  const phase = state?.phase ?? 'action';
  const emotion: Emotion = state?.emotion ?? 'neutral';
  const winner = state?.winnerId ? players[state.winnerId] : null;
  const isTyping = Boolean(lastBubble) && typedCount < fullBubbleText.length;
  const visibleText = lastBubble ? fullBubbleText.slice(0, typedCount) : '';
  const bannerText = state?.bannerText ?? null;
  const isCleanDodgeBanner = Boolean(bannerText?.startsWith('БЕЗ ЦАРАПИН'));
  const bubbleEmotionTag = EMOTION_TAGS[bubbleEmotion];

  return (
    <div className="mx-auto flex min-h-screen w-full max-w-[1440px] flex-col gap-3 px-2.5 py-2.5 sm:px-4 sm:py-3 lg:h-screen lg:overflow-hidden">
      {/* Top Bar */}
      <header className="glass-panel flex flex-wrap items-center justify-between gap-2 rounded-2xl px-3.5 py-2.5 sm:px-4">
        <div className="flex flex-wrap items-center gap-2.5">
          <h1 className="font-display text-2xl font-bold leading-none tracking-wide text-white sm:text-[26px]">
            НЕЙРО.МИЛФА
          </h1>

          {state && state.roundCount > 0 && (
            <span className="hidden rounded border border-white/15 bg-black/45 px-2 py-0.5 text-[10px] font-bold uppercase tracking-[0.14em] text-stone-300 sm:inline-flex">
              Ход {state.roundCount}
            </span>
          )}

          <span
            className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[11px] font-semibold ${
              connected
                ? 'border-emerald-400/35 bg-emerald-500/15 text-emerald-200'
                : 'border-rose-400/35 bg-rose-500/15 text-rose-200'
            }`}
          >
            <span
              className={`h-1.5 w-1.5 rounded-full ${
                connected ? 'bg-emerald-400' : 'animate-pulse bg-rose-400'
              }`}
            />
            {connected ? 'Онлайн' : 'Переподключение…'}
          </span>

          {state && (
            <span
              className={`max-w-[200px] truncate rounded-full border px-2.5 py-0.5 text-[11px] font-semibold ${
                state.aiMode === 'groq'
                  ? 'border-amber-300/35 bg-amber-400/10 text-amber-200'
                  : 'border-stone-500/40 bg-white/5 text-stone-300'
              }`}
              title={
                state.aiMode === 'groq'
                  ? `Подключена модель Groq: ${state.aiModel}`
                  : 'Локальный Demo AI'
              }
            >
              {state.aiMode === 'groq' ? `Groq • ${state.aiModel}` : 'Demo AI'}
            </span>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            onClick={handleToggleMute}
            className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-white/15 bg-black/45 text-sm transition hover:border-amber-300/50 hover:bg-white/10"
            title={muted ? 'Включить звук' : 'Выключить звук'}
            aria-label={muted ? 'Включить звук' : 'Выключить звук'}
          >
            {muted ? '🔇' : '🔊'}
          </button>

          <div className="flex items-center overflow-hidden rounded-lg border border-white/15 bg-black/45">
            {PLAYER_OPTIONS.map((id) => (
              <a
                key={id}
                href={`?player=${id}`}
                target={id === playerId ? undefined : '_blank'}
                rel={id === playerId ? undefined : 'noreferrer'}
                className={`px-2.5 py-1.5 text-[11px] font-extrabold transition-colors ${
                  id === playerId
                    ? 'bg-rose-500/30 text-white'
                    : 'text-stone-400 hover:bg-white/10 hover:text-white'
                }`}
              >
                P{id}
              </a>
            ))}
          </div>

          <button
            type="button"
            onClick={() => setMobileChatOpen((open) => !open)}
            className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-rose-300/35 bg-rose-500/15 px-2.5 text-[11px] font-bold text-rose-100 transition hover:bg-rose-500/25 lg:hidden"
          >
            <span>Чат</span>
            <span className="rounded bg-black/40 px-1 text-[10px] tabular-nums text-amber-200">
              {state?.messages.length ?? 0}
            </span>
          </button>

          <button
            type="button"
            onClick={resetGame}
            disabled={!connected}
            className="h-8 rounded-lg border border-white/15 bg-white/[0.04] px-3 text-[11px] font-bold text-stone-200 transition hover:border-rose-300/45 hover:bg-rose-500/20 disabled:cursor-not-allowed disabled:opacity-40"
          >
            Сброс
          </button>
        </div>
      </header>

      {notice && (
        <div className="flex items-center justify-between gap-3 rounded-xl border border-amber-400/45 bg-amber-500/15 px-4 py-2 text-xs font-medium text-amber-100 shadow">
          <span>{notice}</span>
          <button
            type="button"
            onClick={dismissNotice}
            className="text-amber-200/80 transition hover:text-white"
            aria-label="Закрыть уведомление"
          >
            ✕
          </button>
        </div>
      )}

      {/* Main 2-Column Encounter Layout */}
      <div className="flex min-h-0 flex-1 flex-col gap-3 lg:flex-row">
        {/* Left / Main Battle Stage */}
        <main className="glass-panel chat-scroll flex min-h-0 min-w-0 flex-1 flex-col justify-between gap-2.5 overflow-y-auto rounded-3xl p-3 sm:p-4">
          {/* Boss Portrait + Deltarune Dialogue Box */}
          <section className="flex shrink-0 flex-col items-center gap-3 sm:flex-row sm:items-stretch sm:gap-4">
            <div className="flex shrink-0 items-center justify-center">
              <NeuroAvatar
                emotion={emotion}
                isThinking={Boolean(state?.isThinking)}
                shakeKey={shakeKey}
              />
            </div>

            <div
              onClick={handleSkipTypewriter}
              className={`battle-frame flex min-h-[124px] min-w-0 flex-1 flex-col justify-between border-[3px] border-white bg-black px-4 py-3 shadow-[0_0_24px_rgba(244,63,94,0.18)] ${
                isTyping ? 'cursor-pointer' : ''
              }`}
              title={isTyping ? 'Нажми, чтобы показать текст сразу' : undefined}
            >
              {state?.isThinking ? (
                <div className="flex flex-1 flex-col justify-center">
                  <div className="mb-1 text-[10px] font-extrabold uppercase tracking-[0.2em] text-rose-300">
                    НЕЙРО.МИЛФА • ХОД СОПЕРНИЦЫ
                  </div>
                  <p className="font-mono text-sm leading-relaxed text-rose-100 sm:text-[15px]">
                    <span>
                      * НЕЙРО.МИЛФА оценивает выпад
                      {state.thinkingForPlayerId ? ` Player${state.thinkingForPlayerId}` : ''}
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
                  </p>
                </div>
              ) : lastBubble ? (
                <>
                  <div>
                    <div className="mb-1.5 flex flex-wrap items-center gap-1.5 text-[10px]">
                      <span className="font-extrabold uppercase tracking-[0.18em] text-rose-300">
                        НЕЙРО.МИЛФА
                      </span>
                      <span className="text-stone-400">→ {lastBubble.targetPlayerName}</span>
                      <span
                        className={`rounded px-1.5 py-0.5 font-extrabold tabular-nums leading-none ${
                          lastBubble.delta > 0
                            ? 'bg-emerald-500/25 text-emerald-300 ring-1 ring-emerald-400/40'
                            : lastBubble.delta < 0
                              ? 'bg-sky-500/25 text-sky-300 ring-1 ring-sky-400/40'
                              : 'bg-white/10 text-stone-300'
                        }`}
                      >
                        {formatDelta(lastBubble.delta)}
                      </span>
                      {lastBubble.crit && (
                        <span className="rounded bg-amber-400/25 px-1.5 py-0.5 font-black uppercase tracking-wider text-amber-200 ring-1 ring-amber-300/60 leading-none">
                          КРИТ!
                        </span>
                      )}
                      <span
                        className={`rounded-full px-2 py-0.5 text-[9px] font-bold uppercase tracking-wider leading-none ${bubbleEmotionTag.className}`}
                      >
                        {bubbleEmotionTag.label}
                      </span>
                    </div>

                    <p className="min-h-[42px] break-words text-sm font-medium leading-relaxed text-white sm:text-[15px]">
                      <span className="mr-2 font-mono text-rose-300">*</span>
                      <span>{visibleText}</span>
                      {isTyping && (
                        <span className="ml-0.5 inline-block h-3.5 w-1.5 animate-pulse bg-white align-middle" />
                      )}
                    </p>
                  </div>

                  {lastBubble.thought && (
                    <div className="thought-card mt-2.5 flex items-start gap-2 rounded-md border border-dashed border-amber-400/70 bg-amber-500/10 px-2.5 py-1.5">
                      <span className="mt-0.5 shrink-0 rounded border border-dashed border-amber-300/80 bg-amber-400/20 px-1.5 py-0.5 text-[9px] font-black uppercase tracking-[0.14em] text-amber-200 leading-none">
                        ЭКСКЛЮЗИВ
                      </span>
                      <p className="min-w-0 break-words text-xs italic leading-snug text-amber-50/90">
                        «{lastBubble.thought}»
                      </p>
                    </div>
                  )}
                </>
              ) : (
                <div className="flex flex-1 flex-col justify-center">
                  <div className="mb-1 text-[10px] font-extrabold uppercase tracking-[0.2em] text-amber-300/85">
                    ВСТРЕЧА НАЧАЛАСЬ
                  </div>
                  <p className="text-sm font-medium leading-relaxed text-white sm:text-[15px]">
                    <span className="mr-2 font-mono text-rose-300">*</span>
                    НЕЙРО.МИЛФА смотрит прямо на тебя и лениво улыбается. Ну же, удиви меня!
                  </p>
                </div>
              )}
            </div>
          </section>

          {/* Center Action / Dodge / Victory Slot */}
          <section className="flex shrink-0 flex-1 flex-col items-center justify-center py-0.5">
            {phase === 'dodge' && state?.activeWave ? (
              <div className="w-full">
                <BulletArena
                  wave={state.activeWave}
                  currentPlayerId={playerId}
                  players={players}
                  heartsRef={heartsRef}
                  onMove={sendHeartMove}
                  onGraze={sendGraze}
                  onHit={sendHit}
                />
              </div>
            ) : phase === 'gameover' && winner ? (
              <div className="w-full max-w-2xl rounded-2xl border-2 border-amber-300/80 bg-gradient-to-r from-rose-600/35 via-fuchsia-600/30 to-amber-500/30 px-5 py-4 text-center shadow-[0_0_40px_rgba(251,191,36,0.28)]">
                <p className="text-[11px] font-black uppercase tracking-[0.24em] text-amber-200">
                  ★ ФИНАЛ БОЯ ★
                </p>
                <p className="mt-1 text-lg font-extrabold text-white sm:text-xl">
                  ПОЦЕЛУЙ ЗАВОЁВАН! — {winner.name} (+{winner.sympathy}) 💋
                </p>
                <button
                  type="button"
                  onClick={resetGame}
                  disabled={!connected}
                  className="mt-3 rounded-xl bg-gradient-to-r from-rose-500 via-pink-500 to-amber-300 px-6 py-2.5 text-sm font-black uppercase tracking-wider text-velvet-950 shadow-[0_0_24px_rgba(251,191,36,0.5)] transition hover:scale-[1.03] hover:brightness-110 active:scale-[0.98] disabled:opacity-40"
                >
                  Сыграть ещё
                </button>
              </div>
            ) : (
              <div
                className={`w-full max-w-2xl rounded-xl border px-4 py-2.5 text-center text-xs font-bold tracking-wide sm:text-sm ${
                  isCleanDodgeBanner
                    ? 'border-amber-300/70 bg-amber-400/15 text-amber-100 shadow-[0_0_24px_rgba(251,191,36,0.22)]'
                    : phase === 'thinking'
                      ? 'border-rose-400/45 bg-rose-500/10 text-rose-100'
                      : 'border-white/15 bg-black/45 text-stone-200'
                }`}
              >
                <span className="mr-2 text-amber-300">{isCleanDodgeBanner ? '★' : '◆'}</span>
                {bannerText || 'Твой ход! Сражайся шармом, уклоняйся сердцем.'}
              </div>
            )}
          </section>

          {/* Party HUD (3 Deltarune cards) */}
          <section className="shrink-0">
            <PartyHud
              players={players}
              currentPlayerId={playerId}
              winnerId={state?.winnerId ?? null}
            />
          </section>

          {/* Bottom Command Dock */}
          <section className="shrink-0">
            <ActionMenu
              player={me}
              phase={phase}
              connected={connected}
              onSendPickup={sendMessage}
              onAct={sendAct}
              onItem={sendItem}
              onKiss={sendKiss}
            />
          </section>
        </main>

        {/* Right / Collapsible Shared Chat Log */}
        <aside
          className={`glass-panel max-h-[420px] min-h-[320px] flex-col overflow-hidden rounded-3xl lg:flex lg:max-h-none lg:min-h-0 lg:w-[340px] lg:shrink-0 ${
            mobileChatOpen ? 'flex' : 'hidden'
          }`}
        >
          <div className="flex items-center justify-between gap-2 border-b border-white/10 bg-black/30 px-4 py-3">
            <div className="min-w-0">
              <h2 className="truncate text-sm font-extrabold tracking-wide text-white">
                Хроника боя & Чат
              </h2>
              <p className="text-[11px] text-stone-400">Ответы и мысли видят все</p>
            </div>
            <div className="flex items-center gap-2">
              <span
                className={`rounded-full border px-2.5 py-0.5 text-[11px] font-bold ${PLAYER_ACCENTS[playerId].badge}`}
              >
                {me.name}
              </span>
              <button
                type="button"
                onClick={() => setMobileChatOpen(false)}
                className="rounded-lg border border-white/15 px-2 py-0.5 text-xs text-stone-300 hover:bg-white/10 hover:text-white lg:hidden"
                aria-label="Скрыть чат"
              >
                ✕
              </button>
            </div>
          </div>

          <ChatDisplay
            messages={state?.messages ?? []}
            currentPlayerId={playerId}
            isThinking={Boolean(state?.isThinking)}
            thinkingForPlayerId={state?.thinkingForPlayerId ?? null}
            emotion={emotion}
          />
        </aside>
      </div>
    </div>
  );
}
