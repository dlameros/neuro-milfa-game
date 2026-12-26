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

const EMOTION_LABELS: Record<Emotion, string> = {
  blush: 'смущена',
  smug: 'дразнит',
  angry: 'злится',
  neutral: 'спокойна',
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
      <div className="flex min-h-screen items-center justify-center bg-[#050507] px-6 py-12">
        <div className="w-full max-w-xl text-center">
          <div className="mb-6 flex justify-center">
            <NeuroAvatar emotion="smug" isThinking={false} />
          </div>

          <h1 className="font-display text-4xl font-bold tracking-tight text-white sm:text-5xl">
            Пикап НЕЙРО.МИЛФЫ
          </h1>

          <p className="mx-auto mt-3 max-w-md text-sm leading-relaxed text-zinc-400">
            Дуэль шармом для троих в стиле Deltarune. Первый на{' '}
            <span className="font-mono font-bold text-amber-300">+100</span> получает поцелуй.
          </p>

          <div className="mt-8 grid gap-3 sm:grid-cols-3">
            {PLAYER_OPTIONS.map((id) => {
              const online = state?.players[id]?.connected ?? false;
              const accent = PLAYER_ACCENTS[id];
              return (
                <a
                  key={id}
                  href={`?player=${id}`}
                  className="group flex flex-col items-center gap-2 rounded-none border-2 bg-black px-4 py-5 transition-colors hover:bg-zinc-950"
                  style={{ borderColor: accent.heartHex }}
                >
                  <span className="font-pixel text-[10px] uppercase tracking-wider text-white">
                    Player{id}
                  </span>
                  <span className="flex items-center gap-1.5 font-mono text-[11px] text-zinc-400">
                    <span
                      className="h-1.5 w-1.5"
                      style={{ backgroundColor: online ? accent.heartHex : '#3f3f46' }}
                    />
                    {online ? 'в сети' : 'свободно'}
                  </span>
                </a>
              );
            })}
          </div>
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
  const bubbleEmotionLabel = EMOTION_LABELS[bubbleEmotion];

  return (
    <div className="flex min-h-screen w-full flex-col bg-[#050507] lg:h-screen lg:overflow-hidden">
      {/* Minimal flat top bar */}
      <header className="flex flex-wrap items-center justify-between gap-3 border-b border-zinc-800 px-4 py-2.5 sm:px-6">
        <div className="flex flex-wrap items-center gap-3">
          <h1 className="font-display text-2xl font-bold leading-none tracking-wide text-white">
            НЕЙРО.МИЛФА
          </h1>

          <span className="flex items-center gap-1.5 font-mono text-[11px] text-zinc-400">
            <span
              className={`h-1.5 w-1.5 ${connected ? 'bg-emerald-400' : 'bg-rose-500'}`}
            />
            {connected ? 'онлайн' : 'связь…'}
          </span>

          {state && (
            <span
              className="max-w-[200px] truncate font-mono text-[11px] text-zinc-400"
              title={
                state.aiMode === 'groq'
                  ? `Подключена модель Groq: ${state.aiModel}`
                  : 'Локальный Demo AI'
              }
            >
              {state.aiMode === 'groq' ? state.aiModel : 'demo ai'}
            </span>
          )}

          {state && state.roundCount > 0 && (
            <span className="hidden font-mono text-[11px] text-zinc-400 sm:inline">
              ход {state.roundCount}
            </span>
          )}
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={handleToggleMute}
            className="flex h-7 w-7 items-center justify-center border border-zinc-700 text-xs text-zinc-200 transition hover:border-white"
            title={muted ? 'Включить звук' : 'Выключить звук'}
            aria-label={muted ? 'Включить звук' : 'Выключить звук'}
          >
            {muted ? '🔇' : '🔊'}
          </button>

          <div className="flex items-center border border-zinc-700">
            {PLAYER_OPTIONS.map((id) => (
              <a
                key={id}
                href={`?player=${id}`}
                target={id === playerId ? undefined : '_blank'}
                rel={id === playerId ? undefined : 'noreferrer'}
                className={`px-2 py-1 font-mono text-[11px] font-bold transition-colors ${
                  id === playerId
                    ? 'bg-white text-black'
                    : 'text-zinc-400 hover:bg-zinc-900 hover:text-white'
                }`}
              >
                P{id}
              </a>
            ))}
          </div>

          <button
            type="button"
            onClick={() => setMobileChatOpen((open) => !open)}
            className="h-7 border border-zinc-700 px-2.5 font-mono text-[11px] text-zinc-200 hover:border-white lg:hidden"
          >
            чат ({state?.messages.length ?? 0})
          </button>

          <button
            type="button"
            onClick={resetGame}
            disabled={!connected}
            className="h-7 border border-zinc-700 px-2.5 font-mono text-[11px] text-zinc-300 transition hover:border-white hover:text-white disabled:cursor-not-allowed disabled:opacity-40"
          >
            сброс
          </button>
        </div>
      </header>

      {notice && (
        <div className="flex items-center justify-between gap-3 border-b border-amber-400/50 bg-black px-5 py-2 font-mono text-xs text-amber-200">
          <span>* {notice}</span>
          <button
            type="button"
            onClick={dismissNotice}
            className="text-zinc-400 hover:text-white"
            aria-label="Закрыть уведомление"
          >
            ✕
          </button>
        </div>
      )}

      {/* Main 2-Column Encounter Layout */}
      <div className="flex min-h-0 flex-1 flex-col lg:flex-row">
        {/* Left / Main Battle Stage */}
        <main className="chat-scroll mx-auto flex min-h-0 w-full max-w-[960px] min-w-0 flex-1 flex-col justify-between gap-2.5 overflow-y-auto px-4 py-3.5 sm:px-7">
          {/* Boss Portrait + Deltarune Dialogue Box */}
          <section className="flex shrink-0 flex-col items-center gap-3 sm:flex-row sm:items-start sm:gap-4">
            <NeuroAvatar
              emotion={emotion}
              isThinking={Boolean(state?.isThinking)}
              shakeKey={shakeKey}
            />

            <div
              onClick={handleSkipTypewriter}
              className={`battle-frame flex min-h-[132px] w-full min-w-0 flex-1 flex-col justify-between px-4 py-3.5 ${
                isTyping ? 'cursor-pointer' : ''
              }`}
              title={isTyping ? 'Нажми, чтобы показать текст сразу' : undefined}
            >
              {state?.isThinking ? (
                <div className="flex flex-1 flex-col justify-center">
                  <p className="font-mono text-sm leading-relaxed text-zinc-200 sm:text-[15px]">
                    * НЕЙРО.МИЛФА оценивает ход
                    {state.thinkingForPlayerId ? ` Player${state.thinkingForPlayerId}` : ''}…
                  </p>
                </div>
              ) : lastBubble ? (
                <>
                  <div>
                    <div className="mb-2 flex flex-wrap items-center gap-2 font-mono text-[10px]">
                      <span className="font-bold uppercase tracking-wider text-zinc-400">
                        {lastBubble.targetPlayerName}
                      </span>
                      <span
                        className={`font-bold tabular-nums ${
                          lastBubble.delta > 0
                            ? 'text-emerald-400'
                            : lastBubble.delta < 0
                              ? 'text-sky-400'
                              : 'text-zinc-400'
                        }`}
                      >
                        {formatDelta(lastBubble.delta)}
                      </span>
                      {lastBubble.crit && (
                        <span className="font-bold uppercase tracking-wider text-amber-300">
                          КРИТ
                        </span>
                      )}
                      <span className="text-zinc-400">· {bubbleEmotionLabel}</span>
                    </div>

                    <p className="min-h-[42px] break-words text-[15px] leading-relaxed text-white">
                      <span className="mr-2 font-mono text-zinc-500">*</span>
                      <span>{visibleText}</span>
                      {isTyping && (
                        <span className="ml-0.5 inline-block h-3.5 w-1.5 animate-pulse bg-white align-middle" />
                      )}
                    </p>
                  </div>

                  {lastBubble.thought && (
                    <div className="thought-card mt-3 flex items-baseline gap-2.5 px-3 py-2">
                      <span className="shrink-0 font-mono text-[9px] font-bold uppercase tracking-[0.14em] text-amber-300">
                        ЭКСКЛЮЗИВ
                      </span>
                      <p className="min-w-0 break-words text-xs italic leading-snug text-amber-100/90">
                        «{lastBubble.thought}»
                      </p>
                    </div>
                  )}
                </>
              ) : (
                <div className="flex flex-1 flex-col justify-center">
                  <p className="text-[15px] leading-relaxed text-white">
                    <span className="mr-2 font-mono text-zinc-500">*</span>
                    НЕЙРО.МИЛФА смотрит прямо на тебя и улыбается. Ну же, удиви меня.
                  </p>
                </div>
              )}
            </div>
          </section>

          {/* Center Action / Dodge / Victory Slot */}
          <section className="flex shrink-0 flex-1 flex-col items-center justify-center py-1">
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
              <div className="battle-frame w-full max-w-xl border-yellow-300 px-6 py-5 text-center">
                <p className="font-pixel text-[10px] uppercase tracking-[0.2em] text-yellow-300">
                  ПОЦЕЛУЙ ЗАВОЁВАН
                </p>
                <p className="mt-2 text-lg font-bold text-white">
                  {winner.name} (+{winner.sympathy}) 💋
                </p>
                <button
                  type="button"
                  onClick={resetGame}
                  disabled={!connected}
                  className="mt-4 rounded-none border-2 border-yellow-300 bg-black px-5 py-2 font-pixel text-[9px] uppercase tracking-wider text-yellow-300 transition hover:bg-yellow-300 hover:text-black disabled:opacity-40"
                >
                  Сыграть ещё
                </button>
              </div>
            ) : (
              <p
                className={`font-mono text-xs tracking-wide ${
                  isCleanDodgeBanner ? 'font-bold text-amber-300' : 'text-zinc-400'
                }`}
              >
                {bannerText ? `* ${bannerText}` : '* Выбери действие.'}
              </p>
            )}
          </section>

          {/* Party HUD & Command Dock */}
          <div className="flex shrink-0 flex-col gap-3">
            <PartyHud
              players={players}
              currentPlayerId={playerId}
              winnerId={state?.winnerId ?? null}
            />
            <ActionMenu
              player={me}
              phase={phase}
              connected={connected}
              onSendPickup={sendMessage}
              onAct={sendAct}
              onItem={sendItem}
              onKiss={sendKiss}
            />
          </div>
        </main>

        {/* Right / Collapsible Shared Chat Log */}
        <aside
          className={`max-h-[420px] min-h-[280px] flex-col border-t border-zinc-800 bg-[#050507] lg:flex lg:max-h-none lg:min-h-0 lg:w-[320px] lg:shrink-0 lg:border-l lg:border-t-0 ${
            mobileChatOpen ? 'flex' : 'hidden'
          }`}
        >
          <div className="flex items-center justify-between gap-2 border-b border-zinc-800 px-4 py-2.5">
            <span className="font-mono text-[11px] font-bold uppercase tracking-[0.14em] text-zinc-400">
              Хроника боя
            </span>
            <div className="flex items-center gap-2">
              <span
                className="font-mono text-[11px] font-bold"
                style={{ color: PLAYER_ACCENTS[playerId].heartHex }}
              >
                {me.name}
              </span>
              <button
                type="button"
                onClick={() => setMobileChatOpen(false)}
                className="font-mono text-xs text-zinc-500 hover:text-white lg:hidden"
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
