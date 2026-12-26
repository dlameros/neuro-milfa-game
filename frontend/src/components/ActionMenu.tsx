import { FormEvent, useCallback, useEffect, useRef, useState } from 'react';
import { TimingBar } from '../game/TimingBar';
import { sound } from '../game/sound';
import { ACT_DEFS, ActId, BattlePhase, ITEM_DEFS, ItemId, PlayerState } from '../types';

type SubMenu = 'none' | 'pickup' | 'timing' | 'act' | 'item';

const MAX_PICKUP_LEN = 240;

export function ActionMenu({
  player,
  phase,
  connected,
  onSendPickup,
  onAct,
  onItem,
  onKiss,
}: {
  player: PlayerState;
  phase: BattlePhase;
  connected: boolean;
  onSendPickup: (text: string, crit: boolean) => void;
  onAct: (actId: ActId) => void;
  onItem: (itemId: ItemId) => void;
  onKiss: () => void;
}) {
  const [subMenu, setSubMenu] = useState<SubMenu>('none');
  const [pickupText, setPickupText] = useState('');
  const inputRef = useRef<HTMLInputElement | null>(null);
  const pickupTextRef = useRef(pickupText);
  const onSendPickupRef = useRef(onSendPickup);
  const isActionableRef = useRef(false);

  const isActionable = connected && phase === 'action';
  const kissReady = player.sympathy >= 85;

  pickupTextRef.current = pickupText;
  onSendPickupRef.current = onSendPickup;
  isActionableRef.current = isActionable;

  // Collapse sub-menu automatically when leaving the action phase or disconnecting.
  useEffect(() => {
    if (!isActionable) {
      setSubMenu('none');
    }
  }, [isActionable]);

  // Autofocus input when opening the pickup box.
  useEffect(() => {
    if (subMenu === 'pickup' && isActionable) {
      window.setTimeout(() => inputRef.current?.focus(), 0);
    }
  }, [subMenu, isActionable]);

  // Close open sub-menu on Escape (TimingBar handles Escape itself while active).
  useEffect(() => {
    if (subMenu === 'none' || subMenu === 'timing') return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        sound.playMenuTick();
        setSubMenu('none');
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [subMenu]);

  // Stable callbacks so TimingBar's requestAnimationFrame effect never resets mid-swing.
  const handleTimingComplete = useCallback((crit: boolean) => {
    const trimmed = pickupTextRef.current.trim();
    const canSend = isActionableRef.current;
    setSubMenu('none');
    setPickupText('');
    if (canSend && trimmed) {
      onSendPickupRef.current(trimmed, crit);
    }
  }, []);

  const handleTimingCancel = useCallback(() => {
    sound.playMenuTick();
    setSubMenu('pickup');
  }, []);

  const tickIfEnabled = (enabled: boolean) => {
    if (enabled) sound.playMenuTick();
  };

  const toggleSubMenu = (target: 'pickup' | 'act' | 'item') => {
    if (!isActionable) return;
    sound.playSelect();
    setSubMenu((prev) => (prev === target ? 'none' : target));
  };

  const handlePickupSubmit = (e: FormEvent) => {
    e.preventDefault();
    if (!isActionable) return;
    if (!pickupText.trim()) return;
    sound.playSelect();
    setSubMenu('timing');
  };

  const handleActClick = (actId: ActId, tpCost: number) => {
    if (!isActionable || player.tp < tpCost) return;
    sound.playSelect();
    setSubMenu('none');
    onAct(actId);
  };

  const handleItemClick = (itemId: ItemId, count: number) => {
    if (!isActionable || count <= 0) return;
    sound.playSelect();
    setSubMenu('none');
    onItem(itemId);
  };

  const handleKissClick = () => {
    if (!isActionable) return;
    sound.playSelect();
    setSubMenu('none');
    onKiss();
  };

  const statusLabel = !connected
    ? 'НЕТ СОЕДИНЕНИЯ...'
    : phase === 'dodge'
      ? 'УКЛОНЯЙСЯ!'
      : phase === 'thinking'
        ? 'НЕЙРО.МИЛФА ДУМАЕТ...'
        : phase === 'gameover'
          ? 'БОЙ ОКОНЧЕН'
          : null;

  return (
    <div className="flex flex-col gap-2.5">
      {/* Sub-menus expanding cleanly above the 4 arcade buttons */}
      {isActionable && subMenu === 'pickup' && (
        <form
          onSubmit={handlePickupSubmit}
          className="animate-menu-pop battle-frame bg-[#0b0612]/95 p-3 sm:p-3.5"
        >
          <div className="mb-2 flex items-center justify-between gap-2">
            <span className="font-pixel text-[9px] uppercase tracking-wider text-orange-300">
              ♥ Твоя фраза для подката
            </span>
            <button
              type="button"
              onMouseEnter={() => tickIfEnabled(true)}
              onFocus={() => tickIfEnabled(true)}
              onClick={() => {
                sound.playMenuTick();
                setSubMenu('none');
              }}
              className="rounded-[2px] border border-white/25 px-2 py-0.5 text-[11px] font-bold text-stone-300 transition hover:border-white/70 hover:text-white"
            >
              Назад (Esc)
            </button>
          </div>
          <div className="flex flex-col gap-2 sm:flex-row">
            <input
              ref={inputRef}
              type="text"
              value={pickupText}
              onChange={(e) => setPickupText(e.target.value)}
              maxLength={MAX_PICKUP_LEN}
              placeholder="Напиши дерзкий или нежный подкат..."
              className="min-w-0 flex-1 rounded-[2px] border-2 border-orange-400/60 bg-black/90 px-3 py-2 text-sm text-white placeholder-stone-500 outline-none transition focus:border-amber-300 focus:shadow-[0_0_12px_rgba(251,146,60,0.35)]"
            />
            <button
              type="submit"
              disabled={!pickupText.trim()}
              onMouseEnter={() => tickIfEnabled(Boolean(pickupText.trim()))}
              onFocus={() => tickIfEnabled(Boolean(pickupText.trim()))}
              className="font-pixel shrink-0 rounded-[2px] border-2 border-orange-300 bg-gradient-to-r from-orange-600 to-rose-600 px-4 py-2 text-[10px] uppercase tracking-wider text-white transition hover:brightness-110 disabled:cursor-not-allowed disabled:opacity-40"
            >
              Подача ↵
            </button>
          </div>
          {player.buffPoem && (
            <div className="mt-1.5 text-[11px] font-semibold text-rose-200">
              💌 Активны «Стихи» — следующий ПИКАП получит бонус +6 к симпатии!
            </div>
          )}
        </form>
      )}

      {isActionable && subMenu === 'timing' && (
        <div className="animate-menu-pop">
          <TimingBar
            phrasePreview={pickupText.trim()}
            onComplete={handleTimingComplete}
            onCancel={handleTimingCancel}
          />
        </div>
      )}

      {isActionable && subMenu === 'act' && (
        <div className="animate-menu-pop battle-frame bg-[#070b14]/95 p-3 sm:p-3.5">
          <div className="mb-2 flex items-center justify-between gap-2">
            <span className="font-pixel text-[9px] uppercase tracking-wider text-cyan-300">
              ★ Выбери приём · TP {Math.round(player.tp)}%
            </span>
            <button
              type="button"
              onMouseEnter={() => tickIfEnabled(true)}
              onFocus={() => tickIfEnabled(true)}
              onClick={() => {
                sound.playMenuTick();
                setSubMenu('none');
              }}
              className="rounded-[2px] border border-white/25 px-2 py-0.5 text-[11px] font-bold text-stone-300 transition hover:border-white/70 hover:text-white"
            >
              Назад (Esc)
            </button>
          </div>
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
            {ACT_DEFS.map((act) => {
              const canAfford = player.tp >= act.tpCost;
              return (
                <button
                  key={act.id}
                  type="button"
                  disabled={!canAfford}
                  onMouseEnter={() => tickIfEnabled(canAfford)}
                  onFocus={() => tickIfEnabled(canAfford)}
                  onClick={() => handleActClick(act.id, act.tpCost)}
                  className={`group flex items-start justify-between gap-2 rounded-[2px] border-2 px-3 py-2 text-left transition ${
                    canAfford
                      ? 'border-cyan-400/55 bg-cyan-950/35 hover:border-cyan-200 hover:bg-cyan-500/20 hover:shadow-[0_0_14px_rgba(34,211,238,0.28)]'
                      : 'cursor-not-allowed border-white/15 bg-black/50 opacity-45'
                  }`}
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5 text-sm font-extrabold text-white">
                      <span className="text-cyan-300 opacity-0 transition-opacity group-hover:opacity-100">
                        ▸
                      </span>
                      <span>{act.name}</span>
                    </div>
                    <div className="mt-0.5 pl-3.5 text-[11px] text-cyan-100/75">{act.desc}</div>
                  </div>
                  <span
                    className={`shrink-0 rounded-[2px] border px-1.5 py-0.5 font-mono text-[10px] font-extrabold tabular-nums ${
                      act.tpCost === 0
                        ? 'border-emerald-400/40 bg-emerald-500/15 text-emerald-200'
                        : canAfford
                          ? 'border-amber-300/60 bg-amber-500/20 text-amber-200'
                          : 'border-white/20 bg-white/5 text-stone-400'
                    }`}
                  >
                    {act.tpCost === 0 ? '0 TP' : `${act.tpCost} TP`}
                  </span>
                </button>
              );
            })}
          </div>
        </div>
      )}

      {isActionable && subMenu === 'item' && (
        <div className="animate-menu-pop battle-frame bg-[#08120e]/95 p-3 sm:p-3.5">
          <div className="mb-2 flex items-center justify-between gap-2">
            <span className="font-pixel text-[9px] uppercase tracking-wider text-emerald-300">
              ✦ Выбери предмет
            </span>
            <button
              type="button"
              onMouseEnter={() => tickIfEnabled(true)}
              onFocus={() => tickIfEnabled(true)}
              onClick={() => {
                sound.playMenuTick();
                setSubMenu('none');
              }}
              className="rounded-[2px] border border-white/25 px-2 py-0.5 text-[11px] font-bold text-stone-300 transition hover:border-white/70 hover:text-white"
            >
              Назад (Esc)
            </button>
          </div>
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
            {ITEM_DEFS.map((item) => {
              const count = player.items[item.id] ?? 0;
              const available = count > 0;
              return (
                <button
                  key={item.id}
                  type="button"
                  disabled={!available}
                  onMouseEnter={() => tickIfEnabled(available)}
                  onFocus={() => tickIfEnabled(available)}
                  onClick={() => handleItemClick(item.id, count)}
                  className={`flex flex-col justify-between gap-1.5 rounded-[2px] border-2 px-3 py-2 text-left transition ${
                    available
                      ? 'border-emerald-400/55 bg-emerald-950/35 hover:border-amber-200 hover:bg-emerald-500/20 hover:shadow-[0_0_14px_rgba(52,211,153,0.28)]'
                      : 'cursor-not-allowed border-white/15 bg-black/50 opacity-40'
                  }`}
                >
                  <div className="flex items-center justify-between gap-1.5">
                    <span className="flex items-center gap-1.5 text-sm font-extrabold text-white">
                      <span className="text-base leading-none">{item.icon}</span>
                      <span>{item.name}</span>
                    </span>
                    <span
                      className={`font-mono text-xs font-extrabold tabular-nums ${
                        available ? 'text-amber-300' : 'text-stone-500'
                      }`}
                    >
                      ×{count}
                    </span>
                  </div>
                  <div className="text-[11px] text-emerald-100/75">{item.desc}</div>
                </button>
              );
            })}
          </div>
        </div>
      )}

      {/* Phase status bar when actions are locked */}
      {statusLabel && (
        <div className="flex items-center justify-center rounded-[2px] border border-white/20 bg-black/75 px-3 py-1.5">
          <span
            className={`font-pixel text-[9px] uppercase tracking-[0.14em] ${
              phase === 'dodge'
                ? 'animate-pulse text-rose-400'
                : phase === 'thinking'
                  ? 'animate-pulse text-amber-300'
                  : 'text-stone-300'
            }`}
          >
            {statusLabel}
          </span>
        </div>
      )}

      {/* Iconic Deltarune 4-button arcade command row */}
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4 sm:gap-2.5">
        {/* ПИКАП */}
        <button
          type="button"
          disabled={!isActionable}
          onMouseEnter={() => tickIfEnabled(isActionable)}
          onFocus={() => tickIfEnabled(isActionable)}
          onClick={() => toggleSubMenu('pickup')}
          className={`group flex items-center justify-center gap-2 rounded-[2px] border-2 px-2 py-2.5 transition-all sm:py-3 ${
            !isActionable
              ? 'cursor-not-allowed border-orange-500/20 bg-black/60 text-orange-300/35'
              : subMenu === 'pickup' || subMenu === 'timing'
                ? 'border-amber-200 bg-gradient-to-b from-orange-500/40 to-rose-700/45 text-white shadow-[0_0_18px_rgba(251,146,60,0.45)]'
                : 'border-orange-500/80 bg-[#12080d]/95 text-orange-300 hover:border-amber-200 hover:bg-orange-500/20 hover:text-white hover:shadow-[0_0_16px_rgba(251,146,60,0.35)]'
          }`}
        >
          <svg viewBox="0 0 24 24" className="h-4 w-4 shrink-0 fill-current" aria-hidden="true">
            <path d="M19.5 3.5L14 5.5 6.5 13l-2-1-1 1 3 3-3.5 3.5 1.5 1.5L8 17.5l3 3 1-1-1-2 7.5-7.5 2-5.5-1-1zm-11 11.2l-.7-.7 6.8-6.8.7.7-6.8 6.8z" />
          </svg>
          <span className="font-pixel text-[9px] uppercase tracking-wide sm:text-[10px]">
            ПИКАП
          </span>
        </button>

        {/* ПРИЁМ */}
        <button
          type="button"
          disabled={!isActionable}
          onMouseEnter={() => tickIfEnabled(isActionable)}
          onFocus={() => tickIfEnabled(isActionable)}
          onClick={() => toggleSubMenu('act')}
          className={`group flex items-center justify-center gap-2 rounded-[2px] border-2 px-2 py-2.5 transition-all sm:py-3 ${
            !isActionable
              ? 'cursor-not-allowed border-cyan-500/20 bg-black/60 text-cyan-300/35'
              : subMenu === 'act'
                ? 'border-cyan-100 bg-gradient-to-b from-cyan-500/35 to-sky-800/45 text-white shadow-[0_0_18px_rgba(34,211,238,0.4)]'
                : 'border-cyan-400/80 bg-[#070d14]/95 text-cyan-300 hover:border-cyan-100 hover:bg-cyan-500/20 hover:text-white hover:shadow-[0_0_16px_rgba(34,211,238,0.32)]'
          }`}
        >
          <svg viewBox="0 0 24 24" className="h-4 w-4 shrink-0 fill-current" aria-hidden="true">
            <path d="M12 2l2.4 6.6L21 11l-6.6 2.4L12 20l-2.4-6.6L3 11l6.6-2.4L12 2z" />
          </svg>
          <span className="font-pixel text-[9px] uppercase tracking-wide sm:text-[10px]">
            ПРИЁМ
          </span>
        </button>

        {/* ПРЕДМЕТ */}
        <button
          type="button"
          disabled={!isActionable}
          onMouseEnter={() => tickIfEnabled(isActionable)}
          onFocus={() => tickIfEnabled(isActionable)}
          onClick={() => toggleSubMenu('item')}
          className={`group flex items-center justify-center gap-2 rounded-[2px] border-2 px-2 py-2.5 transition-all sm:py-3 ${
            !isActionable
              ? 'cursor-not-allowed border-emerald-500/20 bg-black/60 text-emerald-300/35'
              : subMenu === 'item'
                ? 'border-amber-200 bg-gradient-to-b from-emerald-500/35 to-amber-700/35 text-white shadow-[0_0_18px_rgba(52,211,153,0.4)]'
                : 'border-emerald-400/80 bg-[#07120e]/95 text-emerald-300 hover:border-amber-200 hover:bg-emerald-500/20 hover:text-white hover:shadow-[0_0_16px_rgba(52,211,153,0.32)]'
          }`}
        >
          <svg viewBox="0 0 24 24" className="h-4 w-4 shrink-0 fill-current" aria-hidden="true">
            <path d="M8 3h8v2h3v15a1 1 0 01-1 1H6a1 1 0 01-1-1V5h3V3zm2 2v1h4V5h-4zm-3 4v10h10V9H7zm2 2h6v2H9v-2z" />
          </svg>
          <span className="font-pixel text-[9px] uppercase tracking-wide sm:text-[10px]">
            ПРЕДМЕТ
          </span>
        </button>

        {/* ПОЦЕЛУЙ */}
        <button
          type="button"
          disabled={!isActionable}
          onMouseEnter={() => tickIfEnabled(isActionable)}
          onFocus={() => tickIfEnabled(isActionable)}
          onClick={handleKissClick}
          className={`group relative flex items-center justify-center gap-2 rounded-[2px] border-2 px-2 py-2.5 transition-all sm:py-3 ${
            !isActionable
              ? 'cursor-not-allowed border-amber-400/20 bg-black/60 text-amber-200/35'
              : kissReady
                ? 'animate-kiss-ready border-yellow-200 bg-gradient-to-r from-amber-400 via-pink-400 to-amber-300 text-black hover:brightness-110'
                : 'border-amber-400/80 bg-[#140b12]/95 text-amber-300 hover:border-pink-200 hover:bg-gradient-to-r hover:from-amber-500/25 hover:to-pink-500/25 hover:text-white hover:shadow-[0_0_16px_rgba(251,191,36,0.35)]'
          }`}
        >
          <svg viewBox="0 0 24 24" className="h-4 w-4 shrink-0 fill-current" aria-hidden="true">
            <path d="M12 20.5s-7.5-4.7-9.5-9C1 8.2 3.2 4.5 7 4.5c2 0 3.7 1.1 5 2.8 1.3-1.7 3-2.8 5-2.8 3.8 0 6 3.7 4.5 7-2 4.3-9.5 9-9.5 9z" />
          </svg>
          <span className="font-pixel text-[9px] uppercase tracking-wide sm:text-[10px]">
            ПОЦЕЛУЙ
          </span>
          {kissReady && isActionable && (
            <span className="absolute -right-1 -top-1 flex h-2.5 w-2.5">
              <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-yellow-200 opacity-85" />
              <span className="relative inline-flex h-2.5 w-2.5 rounded-full bg-white" />
            </span>
          )}
        </button>
      </div>
    </div>
  );
}
