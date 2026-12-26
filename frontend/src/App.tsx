import { FormEvent, useEffect, useMemo, useRef, useState } from 'react';
import { ActionMenu } from './components/ActionMenu';
import { FloatingTextOverlay } from './components/FloatingTextOverlay';
import { NeuroAvatar } from './components/NeuroAvatar';
import { PartyHud } from './components/PartyHud';
import { VfxEvent, VfxLayer } from './components/VfxLayer';
import { BulletArena } from './game/BulletArena';
import { sound } from './game/sound';
import { useSocket } from './hooks/useSocket';
import { Emotion, PLAYER_ACCENTS, PlayerId, PlayerState } from './types';

const PLAYER_OPTIONS: PlayerId[] = ['1', '2', '3'];
const CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const NICK_STORAGE_KEY = 'neuro-milfa-nickname';
const MAX_NICK_LEN = 16;

function clipNick(raw: string): string {
  return Array.from(raw).slice(0, MAX_NICK_LEN).join('');
}

function readSavedNickname(): string {
  try {
    return clipNick(window.localStorage.getItem(NICK_STORAGE_KEY) ?? '');
  } catch {
    return '';
  }
}

function saveNickname(value: string): void {
  try {
    const trimmed = clipNick(value.trim());
    if (trimmed) {
      window.localStorage.setItem(NICK_STORAGE_KEY, trimmed);
    } else {
      window.localStorage.removeItem(NICK_STORAGE_KEY);
    }
  } catch {
    // ignore storage quota/privacy restrictions
  }
}

const EMOTION_LABELS: Record<Emotion, string> = {
  blush: 'смущена',
  smug: 'дразнит',
  angry: 'злится',
  neutral: 'спокойна',
};

function generateRoomCode(): string {
  let code = '';
  for (let i = 0; i < 5; i += 1) {
    code += CODE_ALPHABET[Math.floor(Math.random() * CODE_ALPHABET.length)];
  }
  return code;
}

function readParamsFromUrl(): { roomCode: string | null; preferredPlayer: PlayerId | null } {
  const params = new URLSearchParams(window.location.search);
  const rawPlayer = params.get('player');
  const preferredPlayer: PlayerId | null =
    rawPlayer === '1' || rawPlayer === '2' || rawPlayer === '3' ? rawPlayer : null;

  const rawRoom = params.get('room')?.trim().toUpperCase() ?? '';
  if (/^[A-Z0-9]{4,10}$/.test(rawRoom)) {
    return { roomCode: rawRoom, preferredPlayer };
  }
  // Backwards compatibility for legacy ?player=1|2|3 links
  if (preferredPlayer) {
    return { roomCode: 'MAIN', preferredPlayer };
  }
  return { roomCode: null, preferredPlayer: null };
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
  const { roomCode: initialRoom, preferredPlayer: initialPreferred } = useMemo(
    () => readParamsFromUrl(),
    [],
  );
  const [roomCode, setRoomCode] = useState<string | null>(initialRoom);
  const [preferredPlayer, setPreferredPlayer] = useState<PlayerId | null>(initialPreferred);
  const [nickname, setNickname] = useState<string>(() => readSavedNickname());
  const [nickSaved, setNickSaved] = useState(false);
  const [joinInput, setJoinInput] = useState('');
  const [joinError, setJoinError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const copyTimerRef = useRef<number | null>(null);

  const {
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
  } = useSocket(roomCode, preferredPlayer, nickname);

  const playerId = assignedPlayerId;
  const heartsRef = useRef(hearts);
  heartsRef.current = hearts;

  const [muted, setMuted] = useState(() => sound.isMuted());
  const [shakeKey, setShakeKey] = useState(0);
  const [vfxEvent, setVfxEvent] = useState<VfxEvent | null>(null);

  const hasSyncedRef = useRef(false);
  const lastBubbleIdRef = useRef<string | null>(null);
  const lastCleanBannerRef = useRef<string | null>(null);
  const prevWinnerIdRef = useRef<PlayerId | null>(null);
  const prevPhaseRef = useRef<string | null>(null);
  const prevKnockedOutRef = useRef(false);

  const [typedCount, setTypedCount] = useState(0);
  const typedForIdRef = useRef<string | null>(null);
  const typewriterTimerRef = useRef<number | null>(null);

  const lastBubble = state?.lastBubble ?? null;
  const fullBubbleText = lastBubble?.text ?? '';
  const bubbleId = lastBubble?.id ?? null;
  const bubbleEmotion: Emotion = lastBubble?.emotion ?? state?.emotion ?? 'neutral';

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

  useEffect(() => {
    sound.setMusicState(state?.phase ?? 'lobby', state?.emotion ?? 'neutral');
  }, [state?.phase, state?.emotion]);

  useEffect(() => {
    if (!state) return;

    const nextBubble = state.lastBubble ?? null;
    const nextBubbleId = nextBubble?.id ?? null;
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

    if (!nextBubble && !nextWinner) {
      setVfxEvent(null);
    } else if (nextBubble && nextBubbleId !== lastBubbleIdRef.current && !nextBubble.isErrorFallback) {
      setShakeKey((k) => k + 1);
      setVfxEvent({
        id: nextBubble.id,
        delta: nextBubble.delta,
        crit: nextBubble.crit,
        emotion: nextBubble.emotion,
        won: Boolean(nextWinner && prevWinnerIdRef.current === null),
      });
    } else if (nextWinner && prevWinnerIdRef.current === null) {
      setVfxEvent({
        id: `win-${Date.now()}`,
        delta: 100,
        crit: true,
        emotion: 'blush',
        won: true,
      });
    }
    lastBubbleIdRef.current = nextBubbleId;

    if (prevPhaseRef.current === 'lobby' && nextPhase === 'action') {
      sound.playSelect();
    }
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
      typedForIdRef.current = null;
      setTypedCount(0);
      return;
    }

    if (typedForIdRef.current === bubbleId) return;
    typedForIdRef.current = bubbleId;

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

  useEffect(() => {
    setCopied(false);
    if (copyTimerRef.current !== null) {
      window.clearTimeout(copyTimerRef.current);
      copyTimerRef.current = null;
    }
    return () => {
      if (copyTimerRef.current !== null) {
        window.clearTimeout(copyTimerRef.current);
        copyTimerRef.current = null;
      }
    };
  }, [roomCode]);

  const navigateToRoom = (code: string) => {
    const clean = code.trim().toUpperCase();
    window.history.replaceState(null, '', `/?room=${clean}`);
    hasSyncedRef.current = false;
    setVfxEvent(null);
    setPreferredPlayer(null);
    setNickSaved(false);
    setRoomCode(clean);
  };

  const handleNicknameChange = (value: string) => {
    const clipped = clipNick(value);
    setNickname(clipped);
    setNickSaved(false);
  };

  const handleLobbyNickSubmit = (e: FormEvent) => {
    e.preventDefault();
    if (!connected) return;
    const trimmed = clipNick(nickname.trim());
    setNickname(trimmed);
    saveNickname(trimmed);
    updateNickname(trimmed);
    sound.playMenuTick();
    setNickSaved(true);
  };

  const handleCreateRoom = () => {
    sound.unlock();
    sound.playSelect();
    saveNickname(nickname);
    navigateToRoom(generateRoomCode());
  };

  const handleJoinSubmit = (e: FormEvent) => {
    e.preventDefault();
    const clean = joinInput.trim().toUpperCase();
    if (!/^[A-Z0-9]{4,10}$/.test(clean)) {
      setJoinError('Код: 4–10 латинских букв или цифр.');
      return;
    }
    sound.unlock();
    sound.playSelect();
    saveNickname(nickname);
    setJoinError(null);
    navigateToRoom(clean);
  };

  const handleCopyLink = () => {
    if (!roomCode || !navigator.clipboard?.writeText) return;
    const url = `${window.location.origin}/?room=${roomCode}`;
    navigator.clipboard
      .writeText(url)
      .then(() => {
        sound.playMenuTick();
        setCopied(true);
        if (copyTimerRef.current !== null) {
          window.clearTimeout(copyTimerRef.current);
        }
        copyTimerRef.current = window.setTimeout(() => {
          copyTimerRef.current = null;
          setCopied(false);
        }, 1800);
      })
      .catch(() => {});
  };

  const handleLeaveRoom = () => {
    sound.playCancel();
    window.history.replaceState(null, '', '/');
    hasSyncedRef.current = false;
    setVfxEvent(null);
    setPreferredPlayer(null);
    setNickSaved(false);
    setRoomCode(null);
  };

  // 1) Room entry screen (Create / Join by code)
  if (!roomCode) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-black px-6 py-12">
        <div className="w-full max-w-lg text-center">
          <div className="mb-6 flex justify-center">
            <NeuroAvatar emotion="smug" isThinking={false} />
          </div>

          <h1 className="font-pixel text-xl leading-relaxed text-white sm:text-2xl">
            ПИКАП <span className="text-[#ff3b6b]">НЕЙРО.МИЛФЫ</span>
          </h1>

          <p className="mx-auto mt-3.5 text-sm leading-relaxed text-zinc-300">
            Комната на 3 игроков. Кидай одну ссылку друзьям — как все зайдут, стартуем.
          </p>

          <div className="mt-6 text-left">
            <label htmlFor="entry-nick" className="font-pixel mb-1.5 block text-[9px] uppercase text-zinc-400">
              Твой ник (необязательно)
            </label>
            <input
              id="entry-nick"
              type="text"
              value={nickname}
              onChange={(e) => handleNicknameChange(e.target.value)}
              maxLength={MAX_NICK_LEN * 2}
              placeholder="Player1 / твой ник"
              className="w-full rounded-none border-2 border-zinc-500 bg-black px-4 py-2.5 text-center font-mono text-sm font-bold text-white placeholder-zinc-500 outline-none focus:border-[#ff3b6b]"
            />
          </div>

          <button
            type="button"
            onClick={handleCreateRoom}
            className="font-pixel mt-4 w-full rounded-none border-[3px] border-[#ff3b6b] bg-[#ff3b6b] px-6 py-4 text-xs uppercase text-black transition hover:bg-black hover:text-[#ff3b6b]"
          >
            Создать комнату
          </button>

          <form onSubmit={handleJoinSubmit} className="mt-4 flex flex-col gap-2.5 sm:flex-row">
            <input
              type="text"
              value={joinInput}
              onChange={(e) => {
                setJoinInput(e.target.value.toUpperCase());
                setJoinError(null);
              }}
              maxLength={10}
              placeholder="КОД КОМНАТЫ (напр. K7M4P)"
              className="min-w-0 flex-1 rounded-none border-2 border-white bg-black px-4 py-3 text-center font-mono text-sm font-bold uppercase tracking-widest text-white placeholder-zinc-500 outline-none focus:border-[#ff3b6b]"
            />
            <button
              type="submit"
              className="font-pixel shrink-0 rounded-none border-[3px] border-white bg-black px-5 py-3 text-[11px] uppercase text-white transition hover:border-[#ff3b6b] hover:bg-[#ff3b6b] hover:text-black"
            >
              Войти
            </button>
          </form>

          {joinError && <p className="mt-2.5 text-xs font-bold text-[#ff3b6b]">* {joinError}</p>}
        </div>
      </div>
    );
  }

  // 2) Rejected (room full / slot taken / invalid / server full)
  if (rejectedReason) {
    const msg =
      rejectedReason === 'room_full'
        ? `Комната ${roomCode} заполнена (3/3).`
        : rejectedReason === 'slot_taken'
          ? 'Этот слот уже занят другим игроком.'
          : rejectedReason === 'server_full'
            ? 'Сервер сейчас переполнен. Попробуйте чуть позже.'
            : rejectedReason === 'rate_limited'
              ? 'Слишком частые попытки создать комнату. Подождите секунду.'
              : 'Неверный код комнаты.';

    return (
      <div className="flex min-h-screen items-center justify-center bg-black px-6 py-12">
        <div className="battle-frame w-full max-w-md px-6 py-8 text-center">
          <p className="font-pixel text-xs uppercase leading-relaxed text-[#ff3b6b]">
            НЕ УДАЛОСЬ ВОЙТИ
          </p>
          <p className="mt-3 text-sm text-white">{msg}</p>
          <div className="mt-6 flex flex-col gap-2.5">
            <button
              type="button"
              onClick={handleCreateRoom}
              className="font-pixel rounded-none border-[3px] border-[#ff3b6b] bg-[#ff3b6b] px-5 py-3 text-[10px] uppercase text-black transition hover:bg-black hover:text-[#ff3b6b]"
            >
              Создать свою комнату
            </button>
            <button
              type="button"
              onClick={handleLeaveRoom}
              className="font-pixel rounded-none border-2 border-white bg-black px-5 py-2.5 text-[10px] uppercase text-white transition hover:border-[#ff3b6b] hover:text-[#ff3b6b]"
            >
              Назад
            </button>
          </div>
        </div>
      </div>
    );
  }

  // 3) Waiting for server connection / wake-up (handles Render Free cold start cleanly)
  if (!state || !playerId) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-black px-6 py-12">
        <div className="w-full max-w-md text-center">
          <div className="mb-5 flex justify-center">
            <NeuroAvatar emotion="neutral" isThinking={true} />
          </div>
          <p className="font-pixel text-xs uppercase tracking-wider text-white">
            ВХОД В #{roomCode}…
          </p>
          <p className="mt-3 text-xs leading-relaxed text-zinc-400">
            Если сервер спал (Render Free), первое пробуждение займёт до 30–60 секунд — просто
            подождите.
          </p>
          <button
            type="button"
            onClick={handleLeaveRoom}
            className="mt-6 border-2 border-zinc-600 px-4 py-2 text-xs text-zinc-300 hover:border-white hover:text-white"
          >
            Отмена
          </button>
        </div>
      </div>
    );
  }

  const players: Record<PlayerId, PlayerState> = state.players ?? {
    '1': createEmptyPlayer('1'),
    '2': createEmptyPlayer('2'),
    '3': createEmptyPlayer('3'),
  };
  const occupiedCount = PLAYER_OPTIONS.filter((id) => players[id].connected).length;
  const phase = state.phase;

  // 4) Room lobby waiting for players (auto-starts at 3/3, or manual start for 1–2)
  if (phase === 'lobby') {
    const inviteUrl = `${window.location.origin}/?room=${roomCode}`;
    return (
      <div className="flex min-h-screen flex-col bg-black">
        <header className="flex items-center justify-between gap-3 border-b-2 border-zinc-800 px-4 py-2.5 sm:px-6">
          <h1 className="font-pixel text-[12px] text-white sm:text-[14px]">
            НЕЙРО<span className="text-[#ff3b6b]">.</span>МИЛФА
          </h1>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handleToggleMute}
              className="flex h-8 w-8 items-center justify-center border-2 border-zinc-500 text-sm text-white transition hover:border-white"
              title={muted ? 'Включить звук' : 'Выключить звук'}
              aria-label={muted ? 'Включить звук' : 'Выключить звук'}
            >
              {muted ? '🔇' : '🔊'}
            </button>
            <button
              type="button"
              onClick={handleLeaveRoom}
              className="h-8 border-2 border-zinc-500 px-3 text-xs font-bold text-white transition hover:border-[#ff3b6b] hover:text-[#ff3b6b]"
            >
              Выйти
            </button>
          </div>
        </header>

        {notice && (
          <div className="flex items-center justify-between gap-3 border-b-2 border-[#facc15] bg-black px-5 py-2 text-xs font-bold text-[#facc15]">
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

        <main className="mx-auto flex w-full max-w-2xl flex-1 flex-col items-center justify-center px-5 py-8 text-center">
          <div className="mb-5">
            <NeuroAvatar emotion="smug" isThinking={false} />
          </div>

          <p className="font-pixel text-[11px] uppercase tracking-[0.2em] text-zinc-400">
            ЛОББИ · КОМНАТА <span className="text-white">#{roomCode}</span>
          </p>
          <p className="mt-2 text-sm text-zinc-300">
            Игроков в сети: <span className="font-bold text-[#ff3b6b]">{occupiedCount}/3</span> ·
            автостарт, когда зайдут все трое
          </p>

          <div className="mt-6 grid w-full gap-3 sm:grid-cols-3">
            {PLAYER_OPTIONS.map((id) => {
              const slot = players[id];
              const isMe = id === playerId;
              return (
                <div
                  key={id}
                  className={`flex flex-col items-center gap-2 rounded-none border-[3px] bg-black px-4 py-5 ${
                    isMe
                      ? 'border-white'
                      : slot.connected
                        ? 'border-[#ff3b6b]'
                        : 'border-zinc-800'
                  }`}
                >
                  <span
                    className={`text-lg leading-none ${
                      slot.connected ? 'text-[#ff3b6b]' : 'text-zinc-700'
                    }`}
                    aria-hidden="true"
                  >
                    {PLAYER_ACCENTS[id].symbol}
                  </span>
                  <div className="flex max-w-full items-center gap-1.5">
                    <span
                      className={`font-pixel truncate text-[11px] uppercase ${
                        slot.connected ? 'text-white' : 'text-zinc-500'
                      }`}
                      title={slot.name}
                    >
                      {slot.name}
                    </span>
                    {isMe && (
                      <span className="font-pixel shrink-0 bg-[#ff3b6b] px-1 py-0.5 text-[8px] text-black">
                        ВЫ
                      </span>
                    )}
                  </div>
                  <span
                    className={`text-xs font-bold ${
                      slot.connected ? 'text-zinc-200' : 'text-zinc-500'
                    }`}
                  >
                    {slot.connected ? 'в сети' : 'ожидание…'}
                  </span>
                </div>
              );
            })}
          </div>

          <form onSubmit={handleLobbyNickSubmit} className="mt-5 flex w-full flex-col gap-2 sm:flex-row sm:items-center">
            <label htmlFor="lobby-nick" className="font-pixel shrink-0 text-[9px] uppercase text-zinc-400">
              Твой ник
            </label>
            <input
              id="lobby-nick"
              type="text"
              value={nickname}
              onChange={(e) => handleNicknameChange(e.target.value)}
              maxLength={MAX_NICK_LEN * 2}
              placeholder={`Player${playerId}`}
              className="min-w-0 flex-1 rounded-none border-2 border-zinc-600 bg-black px-3 py-2 font-mono text-xs font-bold text-white placeholder-zinc-500 outline-none focus:border-[#ff3b6b]"
            />
            <button
              type="submit"
              disabled={!connected}
              className="font-pixel shrink-0 rounded-none border-2 border-zinc-400 bg-black px-3.5 py-2 text-[9px] uppercase text-white transition hover:border-[#ff3b6b] hover:text-[#ff3b6b] disabled:opacity-40"
            >
              {nickSaved ? 'ОК ✓' : 'Применить'}
            </button>
          </form>

          <div className="mt-6 flex w-full flex-col gap-2.5 sm:flex-row">
            <div className="flex min-w-0 flex-1 items-center border-2 border-zinc-600 bg-black px-3 py-2 text-left text-xs text-zinc-300">
              <span className="truncate font-mono">{inviteUrl}</span>
            </div>
            <button
              type="button"
              onClick={handleCopyLink}
              className="font-pixel shrink-0 rounded-none border-[3px] border-white bg-black px-4 py-2.5 text-[10px] uppercase text-white transition hover:border-[#ff3b6b] hover:bg-[#ff3b6b] hover:text-black"
            >
              {copied ? 'Скопировано!' : 'Копировать'}
            </button>
          </div>

          <button
            type="button"
            onClick={() => {
              sound.unlock();
              sound.playSelect();
              startMatch();
            }}
            disabled={!connected}
            className="font-pixel mt-5 rounded-none border-[3px] border-[#facc15] bg-black px-6 py-3.5 text-[11px] uppercase text-[#facc15] transition hover:bg-[#facc15] hover:text-black disabled:opacity-40"
          >
            {occupiedCount >= 3 ? 'Старт!' : `Начать сейчас (${occupiedCount}/3)`}
          </button>
        </main>
      </div>
    );
  }

  // 5) Active Battle Stage
  const me = players[playerId];
  const activeTurnPlayerId = state.activeTurnPlayerId ?? null;
  const isMyTurn = activeTurnPlayerId === null || activeTurnPlayerId === playerId;
  const activeTurnPlayerName = activeTurnPlayerId ? players[activeTurnPlayerId].name : null;
  const emotion: Emotion = state.emotion ?? 'neutral';
  const winner = state.winnerId ? players[state.winnerId] : null;
  const isTyping = Boolean(lastBubble) && typedCount < fullBubbleText.length;
  const visibleText = lastBubble ? fullBubbleText.slice(0, typedCount) : '';
  const bannerText = state.bannerText ?? null;
  const isCleanDodgeBanner = Boolean(bannerText?.startsWith('БЕЗ ЦАРАПИН'));
  const bubbleEmotionLabel = EMOTION_LABELS[bubbleEmotion];

  return (
    <div className="flex min-h-screen w-full flex-col bg-black lg:h-screen lg:overflow-hidden">
      <VfxLayer event={vfxEvent} />

      <header className="flex flex-wrap items-center justify-between gap-3 border-b-2 border-zinc-800 px-4 py-2.5 sm:px-6">
        <div className="flex flex-wrap items-center gap-3.5">
          <h1 className="font-pixel text-[12px] leading-none text-white sm:text-[14px]">
            НЕЙРО<span className="text-[#ff3b6b]">.</span>МИЛФА
          </h1>

          <button
            type="button"
            onClick={handleCopyLink}
            className="border border-zinc-600 px-2 py-0.5 font-mono text-[11px] font-bold text-zinc-200 transition hover:border-[#ff3b6b] hover:text-[#ff3b6b]"
            title="Нажми, чтобы скопировать ссылку на комнату"
          >
            {copied ? 'СКОПИРОВАНО' : `#${roomCode}`}
          </button>

          <span className="flex items-center gap-1.5 text-xs text-zinc-300">
            <span className={`h-2 w-2 ${connected ? 'bg-white' : 'bg-[#ff3b6b]'}`} />
            {connected ? 'онлайн' : 'связь…'}
          </span>

          <span
            className="max-w-[180px] truncate text-xs text-zinc-400"
            title={
              state.aiMode === 'groq'
                ? `Подключена модель Groq: ${state.aiModel}`
                : 'Локальный Demo AI'
            }
          >
            {state.aiMode === 'groq' ? state.aiModel : 'demo ai'}
          </span>

          {state.roundCount > 0 && (
            <span className="hidden text-xs text-zinc-400 sm:inline">ход {state.roundCount}</span>
          )}
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={handleToggleMute}
            className="flex h-8 w-8 items-center justify-center border-2 border-zinc-500 text-sm text-white transition hover:border-white"
            title={muted ? 'Включить музыку и звуки' : 'Выключить музыку и звуки'}
            aria-label={muted ? 'Включить музыку и звуки' : 'Выключить музыку и звуки'}
          >
            {muted ? '🔇' : '🔊'}
          </button>

          <span
            className="hidden max-w-[180px] border-2 border-zinc-600 px-2.5 py-1 font-mono text-xs font-bold text-white sm:inline-flex sm:items-center sm:gap-1.5"
            title={me.name}
          >
            <span className="shrink-0 text-[#ff3b6b]">{PLAYER_ACCENTS[playerId].symbol}</span>
            <span className="truncate">{me.name}</span>
          </span>

          <button
            type="button"
            onClick={resetGame}
            disabled={!connected}
            className="h-8 border-2 border-zinc-500 px-3 text-xs font-bold text-white transition hover:border-[#ff3b6b] hover:text-[#ff3b6b] disabled:cursor-not-allowed disabled:opacity-40"
          >
            Сброс
          </button>

          <button
            type="button"
            onClick={handleLeaveRoom}
            className="h-8 border-2 border-zinc-600 px-2.5 text-xs font-bold text-zinc-300 transition hover:border-white hover:text-white"
          >
            Выйти
          </button>
        </div>
      </header>

      {notice && (
        <div className="flex items-center justify-between gap-3 border-b-2 border-[#facc15] bg-black px-5 py-2 text-xs font-bold text-[#facc15]">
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

      <main className="chat-scroll mx-auto flex min-h-0 w-full max-w-[1060px] flex-1 flex-col justify-between gap-3 overflow-y-auto px-4 py-3.5 sm:px-8">
        <section className="flex shrink-0 flex-col items-center gap-3.5 sm:flex-row sm:items-start sm:gap-5">
          <NeuroAvatar
            emotion={emotion}
            isThinking={Boolean(state.isThinking)}
            isTalking={isTyping && !state.isThinking}
            shakeKey={shakeKey}
          />

          <div
            onClick={handleSkipTypewriter}
            className={`battle-frame flex min-h-[164px] w-full min-w-0 flex-1 flex-col justify-between px-5 py-4 ${
              isTyping ? 'cursor-pointer' : ''
            }`}
            title={isTyping ? 'Нажми, чтобы показать текст сразу' : undefined}
          >
            {state.isThinking ? (
              <div className="flex flex-1 flex-col justify-center">
                <p className="text-base leading-relaxed text-zinc-200">
                  * НЕЙРО.МИЛФА оценивает ход
                  {state.thinkingForPlayerId ? ` ${players[state.thinkingForPlayerId].name}` : ''}…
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
                        lastBubble.delta > 0 ? 'text-[#ff3b6b]' : 'text-zinc-400'
                      }`}
                    >
                      {formatDelta(lastBubble.delta)}
                    </span>
                    {lastBubble.crit && (
                      <span className="font-pixel text-[10px] text-[#facc15]">КРИТ!</span>
                    )}
                    <span className="text-zinc-400">· {bubbleEmotionLabel}</span>
                  </div>

                  <p className="min-h-[44px] break-words text-[16px] leading-relaxed text-[#ff3b6b]">
                    <span className="mr-2 text-white">*</span>
                    <span>{visibleText}</span>
                    {isTyping && (
                      <span className="ml-1 inline-block h-4 w-2 animate-pulse bg-[#ff3b6b] align-middle" />
                    )}
                  </p>
                </div>

                {lastBubble.thought && (
                  <div className="thought-card mt-3 flex items-baseline gap-2.5 px-3.5 py-2">
                    <span className="font-pixel shrink-0 text-[9px] uppercase text-[#ff3b6b]">
                      ЭКСКЛЮЗИВ
                    </span>
                    <p className="min-w-0 break-words text-[13px] italic leading-snug text-white">
                      «{lastBubble.thought}»
                    </p>
                  </div>
                )}
              </>
            ) : (
              <div className="flex flex-1 flex-col justify-center">
                <p className="text-[16px] leading-relaxed text-white">
                  <span className="mr-2 text-[#ff3b6b]">*</span>
                  НЕЙРО.МИЛФА щурится и лениво ухмыляется. Ну же, удиви меня.
                </p>
              </div>
            )}
          </div>
        </section>

        <section className="relative flex min-h-[120px] shrink-0 flex-1 flex-col items-center justify-center py-0.5">
          {phase === 'dodge' && state.activeWave ? (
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
            <div className="battle-frame w-full max-w-xl border-[#facc15] px-6 py-5 text-center">
              <p className="font-pixel text-xs uppercase leading-relaxed text-[#facc15]">
                ПОЦЕЛУЙ ЗАВОЁВАН
              </p>
              <p className="mt-2.5 text-lg font-bold text-white">
                {winner.name} (+{winner.sympathy}) <span className="text-[#ff3b6b]">♥</span>
              </p>
              <button
                type="button"
                onClick={resetGame}
                disabled={!connected}
                className="font-pixel mt-4 rounded-none border-[3px] border-[#facc15] bg-black px-5 py-2.5 text-[10px] uppercase text-[#facc15] transition hover:bg-[#facc15] hover:text-black disabled:opacity-40"
              >
                Сыграть ещё
              </button>
            </div>
          ) : phase === 'thinking' ? (
            bannerText ? (
              <p className="font-pixel absolute bottom-1 left-0 right-0 text-center text-[9px] uppercase tracking-wider text-[#facc15]">
                {bannerText}
              </p>
            ) : null
          ) : (
            <p
              className={`text-center text-sm tracking-wide ${
                isCleanDodgeBanner ? 'font-bold text-[#facc15]' : 'text-zinc-400'
              }`}
            >
              {bannerText ? `* ${bannerText}` : '* Выбери действие.'}
            </p>
          )}
          <FloatingTextOverlay
            ready={true}
            visible={phase === 'thinking'}
            lastPlayerLine={state.lastPlayerLine ?? null}
            lastBubble={state.lastBubble ?? null}
          />
        </section>

        <div className="flex shrink-0 flex-col gap-3">
          <PartyHud
            players={players}
            currentPlayerId={playerId}
            activeTurnPlayerId={activeTurnPlayerId}
            winnerId={state.winnerId ?? null}
          />
          <ActionMenu
            player={me}
            phase={phase}
            connected={connected}
            isMyTurn={isMyTurn}
            activeTurnPlayerName={activeTurnPlayerName}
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
