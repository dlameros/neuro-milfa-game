import { useEffect, useMemo, useRef, useState } from 'react';
import { ActionMenu } from './components/ActionMenu';
import { FloatingTextOverlay } from './components/FloatingTextOverlay';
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

  const hasSyncedRef = useRef(false);
  const lastBubbleIdRef = useRef<string | null>(null);
  const lastCleanBannerRef = useRef<string | null>(null);
  const prevWinnerIdRef = useRef<PlayerId | null>(null);
  const prevPhaseRef = useRef<string | null>(null);
  const prevKnockedOutRef = useRef(false);

  const [typedCount, setTypedCount] = useState(0);
  const typedForTsRef = useRef<string | null>(null);
  const typewriterTimerRef = useRef<number | null>(null);

  const lastBubble = state?.lastBubble ?? null;
  const fullBubbleText = lastBubble?.text ?? '';
  const bubbleId = lastBubble?.id ?? null;
  const bubbleEmotion: Emotion = lastBubble?.emotion ?? state?.emotion ?? 'neutral';

  // Unlock Web Audio API + start battle music strictly after first valid user gesture
  useEffect(() => {
    const removeListeners = () => {
      window.removeEventListener('pointerdown', onFirstPointer);
      window.removeEventListener('keydown', onFirstKey);
    };
    const onFirstPointer = () => {
      sound.unlock(removeListeners);
    };
    const onFirstKey = (e: KeyboardEvent) => {
      if (['Alt', 'Shift', 'Control', 'Meta', 'Tab'].includes(e.key)) return;
      sound.unlock(removeListeners);
    };
    window.addEventListener('pointerdown', onFirstPointer, { passive: true });
    window.addEventListener('keydown', onFirstKey);
    return removeListeners;
  }, []);

  // Keep procedural battle music synchronized with phase & boss emotion
  useEffect(() => {
    sound.setMusicState(state?.phase ?? 'action', state?.emotion ?? 'neutral');
  }, [state?.phase, state?.emotion]);

  useEffect(() => {
    if (!state) return;

    const nextBubbleId = state.lastBubble?.id ?? null;
    const nextBanner = state.bannerText ?? null;
    const nextWinner = state.winnerId ?? null;
    const nextPhase = state.phase;
    const nextKnockedOut = playerId ? Boolean(state.players[playerId]?.knockedOutInWave) : false;

    if (!hasSyncedRef.current) {
      hasSyncedRef.current = true;
      lastBubbleIdRef.current = nextBubbleId;
      lastCleanBannerRef.current =
        nextBanner && nextBanner.startsWith('БЕЗ ЦАРАПИН') ? nextBanner : null;
      prevWinnerIdRef.current = nextWinner;
      prevPhaseRef.current = nextPhase;
      prevKnockedOutRef.current = nextKnockedOut;
      return;
    }

    if (nextBubbleId !== null && nextBubbleId !== lastBubbleIdRef.current) {
      setShakeKey((k) => k + 1);
    }
    lastBubbleIdRef.current = nextBubbleId;

    if (nextPhase === 'dodge' && prevPhaseRef.current !== 'dodge') {
      sound.playWaveStart();
    }
    prevPhaseRef.current = nextPhase;

    if (nextKnockedOut && !prevKnockedOutRef.current) {
      sound.playKnockout();
    }
    prevKnockedOutRef.current = nextKnockedOut;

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
  }, [state, playerId]);

  useEffect(() => {
    if (typewriterTimerRef.current !== null) {
      window.clearInterval(typewriterTimerRef.current);
      typewriterTimerRef.current = null;
    }

    if (!lastBubble || bubbleId === null) {
      typedForTsRef.current = null;
      setTypedCount(0);
      return;
    }

    if (typedForTsRef.current === bubbleId) return;
    typedForTsRef.current = bubbleId;

    const text = lastBubble.text;
    const emotionForBlip = lastBubble.emotion;
    let index = 0;
    setTypedCount(0);

    const stepMs = text.length > 140 ? 18 : 24;
    const timer = window.setInterval(() => {
      index += 1;
      setTypedCount(index);

      const ch = text[index - 1];
      if (ch && ch !== ' ' && ch !== '—' && ch !== '.' && ch !== ',' && index % 3 === 1) {
        sound.playVoiceBlip(emotionForBlip);
      }

      if (index >= text.length) {
        window.clearInterval(timer);
        if (typewriterTimerRef.current === timer) {
          typewriterTimerRef.current = null;
        }
      }
    }, stepMs);
    typewriterTimerRef.current = timer;

    return () => {
      window.clearInterval(timer);
      if (typewriterTimerRef.current === timer) {
        typewriterTimerRef.current = null;
      }
    };
  }, [bubbleId, lastBubble?.text, lastBubble?.emotion]);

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
    sound.unlock();
    const next = sound.toggleMute();
    setMuted(next);
    if (!next) {
      sound.playMenuTick();
    }
  };

  if (!playerId) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#050507] px-6 py-12">
        <div className="w-full max-w-2xl text-center">
          <div className="mb-6 flex justify-center">
            <NeuroAvatar emotion="smug" isThinking={false} />
          </div>

          <h1 className="font-pixel text-xl leading-relaxed text-white sm:text-2xl">
            ПИКАП НЕЙРО.МИЛФЫ
          </h1>

          <p className="mx-auto mt-4 max-w-lg text-sm leading-relaxed text-zinc-300">
            Дуэль шармом для троих в стиле Deltarune. Первый на{' '}
            <span className="font-bold text-amber-300">+100</span> получает поцелуй.
          </p>

          <div className="mt-8 grid gap-3.5 sm:grid-cols-3">
            {PLAYER_OPTIONS.map((id) => {
              const online = state?.players[id]?.connected ?? false;
              const accent = PLAYER_ACCENTS[id];
              return (
                <a
                  key={id}
                  href={`?player=${id}`}
                  className="flex flex-col items-center gap-2.5 rounded-none border-[3px] bg-black px-5 py-6 transition-colors hover:bg-zinc-950"
                  style={{ borderColor: accent.heartHex }}
                >
                  <span className="font-pixel text-[13px] uppercase text-white">
                    Player{id}
                  </span>
                  <span className="flex items-center gap-2 text-xs text-zinc-300">
                    <span
                      className="h-2.5 w-2.5"
                      style={{ backgroundColor: online ? accent.heartHex : '#52525b' }}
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
      {/* Minimal pixel top bar */}
      <header className="flex flex-wrap items-center justify-between gap-3 border-b-2 border-zinc-800 px-4 py-2.5 sm:px-6">
        <div className="flex flex-wrap items-center gap-3.5">
          <h1 className="font-pixel text-[12px] leading-none text-white sm:text-[14px]">
            НЕЙРО.МИЛФА
          </h1>

          <span className="flex items-center gap-1.5 text-xs text-zinc-300">
            <span
              className={`h-2 w-2 ${connected ? 'bg-emerald-400' : 'bg-rose-500'}`}
            />
            {connected ? 'онлайн' : 'связь…'}
          </span>

          {state && (
            <span
              className="max-w-[200px] truncate text-xs text-zinc-400"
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
            <span className="hidden text-xs text-zinc-400 sm:inline">
              ход {state.roundCount}
            </span>
          )}
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={handleToggleMute}
            className="flex h-8 w-8 items-center justify-center border-2 border-zinc-600 text-sm text-zinc-200 transition hover:border-white"
            title={muted ? 'Включить музыку и звуки' : 'Выключить музыку и звуки'}
            aria-label={muted ? 'Включить музыку и звуки' : 'Выключить музыку и звуки'}
          >
            {muted ? '🔇' : '🔊'}
          </button>

          <div className="flex items-center border-2 border-zinc-600">
            {PLAYER_OPTIONS.map((id) => (
              <a
                key={id}
                href={`?player=${id}`}
                target={id === playerId ? undefined : '_blank'}
                rel={id === playerId ? undefined : 'noreferrer'}
                className={`px-2.5 py-1 text-xs font-bold transition-colors ${
                  id === playerId
                    ? 'bg-white text-black'
                    : 'text-zinc-300 hover:bg-zinc-900 hover:text-white'
                }`}
              >
                P{id}
              </a>
            ))}
          </div>

          <button
            type="button"
            onClick={resetGame}
            disabled={!connected}
            className="h-8 border-2 border-zinc-600 px-3 text-xs font-bold text-zinc-200 transition hover:border-white hover:text-white disabled:cursor-not-allowed disabled:opacity-40"
          >
            Сброс
          </button>
        </div>
      </header>

      {notice && (
        <div className="flex items-center justify-between gap-3 border-b-2 border-amber-400 bg-black px-5 py-2 text-xs font-bold text-amber-200">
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

      {/* Centered full-focus Deltarune Battle Stage (no chat sidebar) */}
      <main className="chat-scroll mx-auto flex min-h-0 w-full max-w-[1060px] flex-1 flex-col justify-between gap-3 overflow-y-auto px-4 py-3.5 sm:px-8">
        {/* Boss Portrait + Crisp Pixel Dialogue Box */}
        <section className="flex shrink-0 flex-col items-center gap-3.5 sm:flex-row sm:items-start sm:gap-5">
          <NeuroAvatar
            emotion={emotion}
            isThinking={Boolean(state?.isThinking)}
            shakeKey={shakeKey}
          />

          <div
            onClick={handleSkipTypewriter}
            className={`battle-frame flex min-h-[152px] w-full min-w-0 flex-1 flex-col justify-between px-5 py-4 ${
              isTyping ? 'cursor-pointer' : ''
            }`}
            title={isTyping ? 'Нажми, чтобы показать текст сразу' : undefined}
          >
            {state?.isThinking ? (
              <div className="flex flex-1 flex-col justify-center">
                <p className="text-base leading-relaxed text-zinc-200">
                  * НЕЙРО.МИЛФА оценивает ход
                  {state.thinkingForPlayerId ? ` Player${state.thinkingForPlayerId}` : ''}…
                </p>
              </div>
            ) : lastBubble ? (
              <>
                <div>
                  <div className="mb-2 flex flex-wrap items-center gap-2.5 text-xs">
                    <span className="font-pixel text-[10px] uppercase text-zinc-300">
                      {lastBubble.targetPlayerName}
                    </span>
                    <span
                      className={`text-sm font-bold tabular-nums ${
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
                      <span className="font-pixel text-[10px] text-amber-300">КРИТ!</span>
                    )}
                    <span className="text-zinc-400">· {bubbleEmotionLabel}</span>
                  </div>

                  <p className="min-h-[44px] break-words text-[16px] leading-relaxed text-white">
                    <span className="mr-2 text-zinc-400">*</span>
                    <span>{visibleText}</span>
                    {isTyping && (
                      <span className="ml-1 inline-block h-4 w-2 animate-pulse bg-white align-middle" />
                    )}
                  </p>
                </div>

                {lastBubble.thought && (
                  <div className="thought-card mt-3 flex items-baseline gap-2.5 px-3.5 py-2">
                    <span className="font-pixel shrink-0 text-[9px] uppercase text-amber-300">
                      ЭКСКЛЮЗИВ
                    </span>
                    <p className="min-w-0 break-words text-[13px] italic leading-snug text-amber-100">
                      «{lastBubble.thought}»
                    </p>
                  </div>
                )}
              </>
            ) : (
              <div className="flex flex-1 flex-col justify-center">
                <p className="text-[16px] leading-relaxed text-white">
                  <span className="mr-2 text-zinc-400">*</span>
                  НЕЙРО.МИЛФА смотрит прямо на тебя и улыбается. Ну же, удиви меня.
                </p>
              </div>
            )}
          </div>
        </section>

        {/* Center Action / Floating Text / Dodge / Victory Slot */}
        <section className="relative flex min-h-[120px] shrink-0 flex-1 flex-col items-center justify-center py-0.5">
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
              <p className="font-pixel text-xs uppercase leading-relaxed text-yellow-300">
                ПОЦЕЛУЙ ЗАВОЁВАН
              </p>
              <p className="mt-2.5 text-lg font-bold text-white">
                {winner.name} (+{winner.sympathy}) 💋
              </p>
              <button
                type="button"
                onClick={resetGame}
                disabled={!connected}
                className="font-pixel mt-4 rounded-none border-[3px] border-yellow-300 bg-black px-5 py-2.5 text-[10px] uppercase text-yellow-300 transition hover:bg-yellow-300 hover:text-black disabled:opacity-40"
              >
                Сыграть ещё
              </button>
            </div>
          ) : phase === 'thinking' ? (
            bannerText ? (
              <p className="absolute bottom-1 left-0 right-0 text-center font-pixel text-[9px] uppercase tracking-wider text-amber-300">
                {bannerText}
              </p>
            ) : null
          ) : (
            <p
              className={`text-center text-sm tracking-wide ${
                isCleanDodgeBanner ? 'font-bold text-amber-300' : 'text-zinc-400'
              }`}
            >
              {bannerText ? `* ${bannerText}` : '* Выбери действие.'}
            </p>
          )}
          <FloatingTextOverlay
            ready={state !== null}
            visible={phase === 'thinking'}
            lastPlayerLine={state?.lastPlayerLine ?? null}
            lastBubble={state?.lastBubble ?? null}
          />
        </section>

        {/* Big Pixel Party HUD & Command Dock */}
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
    </div>
  );
}
