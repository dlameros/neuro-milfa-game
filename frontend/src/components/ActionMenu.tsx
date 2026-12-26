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

  useEffect(() => {
    if (!isActionable) {
      setSubMenu('none');
    }
  }, [isActionable]);

  useEffect(() => {
    if (subMenu === 'pickup' && isActionable) {
      window.setTimeout(() => inputRef.current?.focus(), 0);
    }
  }, [subMenu, isActionable]);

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
    if (!isActionable || !pickupText.trim()) return;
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
    ? 'НЕТ СВЯЗИ'
    : phase === 'dodge'
      ? 'УКЛОНЯЙСЯ'
      : phase === 'thinking'
        ? 'ХОД СОПЕРНИЦЫ'
        : phase === 'gameover'
          ? 'БОЙ ОКОНЧЕН'
          : null;

  return (
    <div className="flex flex-col gap-2.5">
      {isActionable && subMenu === 'pickup' && (
        <form onSubmit={handlePickupSubmit} className="animate-menu-pop battle-frame p-3.5">
          <div className="mb-2.5 flex items-center justify-between gap-2">
            <span className="font-pixel text-[9px] uppercase tracking-wider text-orange-400">
              * Твоя фраза
            </span>
            <button
              type="button"
              onMouseEnter={() => tickIfEnabled(true)}
              onFocus={() => tickIfEnabled(true)}
              onClick={() => {
                sound.playMenuTick();
                setSubMenu('none');
              }}
              className="font-mono text-[11px] font-bold text-zinc-400 transition hover:text-white"
            >
              [ESC] Назад
            </button>
          </div>
          <div className="flex flex-col gap-2 sm:flex-row">
            <input
              ref={inputRef}
              type="text"
              value={pickupText}
              onChange={(e) => setPickupText(e.target.value)}
              maxLength={MAX_PICKUP_LEN}
              placeholder="Напиши фразу для подката..."
              className="min-w-0 flex-1 rounded-none border-2 border-zinc-600 bg-black px-3 py-2 text-sm text-white placeholder-zinc-400 outline-none focus:border-orange-400"
            />
            <button
              type="submit"
              disabled={!pickupText.trim()}
              onMouseEnter={() => tickIfEnabled(Boolean(pickupText.trim()))}
              onFocus={() => tickIfEnabled(Boolean(pickupText.trim()))}
              className="font-pixel shrink-0 rounded-none border-2 border-orange-400 bg-black px-4 py-2 text-[9px] uppercase tracking-wider text-orange-400 transition hover:bg-orange-400 hover:text-black disabled:cursor-not-allowed disabled:opacity-40"
            >
              Подача ↵
            </button>
          </div>
          {player.buffPoem && (
            <div className="mt-2 font-mono text-[11px] text-rose-300">
              * Активны «Стихи»: +6 к следующему пикапу.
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
        <div className="animate-menu-pop battle-frame p-3.5">
          <div className="mb-2.5 flex items-center justify-between gap-2">
            <span className="font-pixel text-[9px] uppercase tracking-wider text-sky-400">
              * Приём · TP {Math.round(player.tp)}%
            </span>
            <button
              type="button"
              onMouseEnter={() => tickIfEnabled(true)}
              onFocus={() => tickIfEnabled(true)}
              onClick={() => {
                sound.playMenuTick();
                setSubMenu('none');
              }}
              className="font-mono text-[11px] font-bold text-zinc-400 transition hover:text-white"
            >
              [ESC] Назад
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
                  className={`group flex items-start justify-between gap-2 rounded-none border px-3 py-2 text-left transition ${
                    canAfford
                      ? 'border-zinc-700 bg-black hover:border-sky-400 hover:bg-zinc-950'
                      : 'cursor-not-allowed border-zinc-700 bg-black text-zinc-500'
                  }`}
                >
                  <div className="min-w-0">
                    <div
                      className={`flex items-center gap-1.5 text-sm font-bold ${
                        canAfford ? 'text-white' : 'text-zinc-500'
                      }`}
                    >
                      <span className="text-sky-400 opacity-0 group-hover:opacity-100">▸</span>
                      <span>{act.name}</span>
                    </div>
                    <div
                      className={`mt-0.5 pl-3.5 text-[11px] ${
                        canAfford ? 'text-zinc-400' : 'text-zinc-500'
                      }`}
                    >
                      {act.desc}
                    </div>
                  </div>
                  <span
                    className={`shrink-0 font-mono text-[10px] font-bold tabular-nums ${
                      act.tpCost === 0
                        ? 'text-zinc-400'
                        : canAfford
                          ? 'text-amber-300'
                          : 'text-zinc-500'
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
        <div className="animate-menu-pop battle-frame p-3.5">
          <div className="mb-2.5 flex items-center justify-between gap-2">
            <span className="font-pixel text-[9px] uppercase tracking-wider text-emerald-400">
              * Предмет
            </span>
            <button
              type="button"
              onMouseEnter={() => tickIfEnabled(true)}
              onFocus={() => tickIfEnabled(true)}
              onClick={() => {
                sound.playMenuTick();
                setSubMenu('none');
              }}
              className="font-mono text-[11px] font-bold text-zinc-400 transition hover:text-white"
            >
              [ESC] Назад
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
                  className={`flex flex-col justify-between gap-1 rounded-none border px-3 py-2 text-left transition ${
                    available
                      ? 'border-zinc-700 bg-black hover:border-emerald-400 hover:bg-zinc-950'
                      : 'cursor-not-allowed border-zinc-700 bg-black text-zinc-500'
                  }`}
                >
                  <div className="flex items-center justify-between gap-1.5">
                    <span
                      className={`text-sm font-bold ${available ? 'text-white' : 'text-zinc-500'}`}
                    >
                      {item.name}
                    </span>
                    <span
                      className={`font-mono text-xs font-bold tabular-nums ${
                        available ? 'text-amber-300' : 'text-zinc-500'
                      }`}
                    >
                      ×{count}
                    </span>
                  </div>
                  <div className={`text-[11px] ${available ? 'text-zinc-400' : 'text-zinc-500'}`}>
                    {item.desc}
                  </div>
                </button>
              );
            })}
          </div>
        </div>
      )}

      {statusLabel && (
        <div className="py-0.5 text-center">
          <span
            className={`font-pixel text-[9px] uppercase tracking-[0.2em] ${
              phase === 'dodge'
                ? 'text-rose-400'
                : phase === 'thinking'
                  ? 'text-amber-300'
                  : 'text-zinc-500'
            }`}
          >
            {statusLabel}
          </span>
        </div>
      )}

      {/* Flat Deltarune 4-button command row */}
      <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4 sm:gap-3">
        <button
          type="button"
          disabled={!isActionable}
          onMouseEnter={() => tickIfEnabled(isActionable)}
          onFocus={() => tickIfEnabled(isActionable)}
          onClick={() => toggleSubMenu('pickup')}
            className={`flex items-center justify-center gap-2 rounded-none border-2 px-2 py-2.5 transition-colors ${
            !isActionable
              ? 'cursor-not-allowed border-zinc-700 bg-black text-zinc-500'
              : subMenu === 'pickup' || subMenu === 'timing'
                ? 'border-orange-400 bg-orange-400 text-black'
                : 'border-orange-400 bg-black text-orange-400 hover:bg-orange-400 hover:text-black'
          }`}
        >
          <svg viewBox="0 0 24 24" className="h-3.5 w-3.5 shrink-0 fill-current" aria-hidden="true">
            <path d="M19.5 3.5L14 5.5 6.5 13l-2-1-1 1 3 3-3.5 3.5 1.5 1.5L8 17.5l3 3 1-1-1-2 7.5-7.5 2-5.5-1-1z" />
          </svg>
          <span className="font-pixel text-[9px] uppercase tracking-wide sm:text-[10px]">
            ПИКАП
          </span>
        </button>

        <button
          type="button"
          disabled={!isActionable}
          onMouseEnter={() => tickIfEnabled(isActionable)}
          onFocus={() => tickIfEnabled(isActionable)}
          onClick={() => toggleSubMenu('act')}
            className={`flex items-center justify-center gap-2 rounded-none border-2 px-2 py-2.5 transition-colors ${
            !isActionable
              ? 'cursor-not-allowed border-zinc-700 bg-black text-zinc-500'
              : subMenu === 'act'
                ? 'border-sky-400 bg-sky-400 text-black'
                : 'border-sky-400 bg-black text-sky-400 hover:bg-sky-400 hover:text-black'
          }`}
        >
          <svg viewBox="0 0 24 24" className="h-3.5 w-3.5 shrink-0 fill-current" aria-hidden="true">
            <path d="M12 2l2.4 6.6L21 11l-6.6 2.4L12 20l-2.4-6.6L3 11l6.6-2.4L12 2z" />
          </svg>
          <span className="font-pixel text-[9px] uppercase tracking-wide sm:text-[10px]">
            ПРИЁМ
          </span>
        </button>

        <button
          type="button"
          disabled={!isActionable}
          onMouseEnter={() => tickIfEnabled(isActionable)}
          onFocus={() => tickIfEnabled(isActionable)}
          onClick={() => toggleSubMenu('item')}
            className={`flex items-center justify-center gap-2 rounded-none border-2 px-2 py-2.5 transition-colors ${
            !isActionable
              ? 'cursor-not-allowed border-zinc-700 bg-black text-zinc-500'
              : subMenu === 'item'
                ? 'border-emerald-400 bg-emerald-400 text-black'
                : 'border-emerald-400 bg-black text-emerald-400 hover:bg-emerald-400 hover:text-black'
          }`}
        >
          <svg viewBox="0 0 24 24" className="h-3.5 w-3.5 shrink-0 fill-current" aria-hidden="true">
            <path d="M8 3h8v2h3v15a1 1 0 01-1 1H6a1 1 0 01-1-1V5h3V3zm2 2v1h4V5h-4zm-3 4v10h10V9H7z" />
          </svg>
          <span className="font-pixel text-[9px] uppercase tracking-wide sm:text-[10px]">
            ПРЕДМЕТ
          </span>
        </button>

        <button
          type="button"
          disabled={!isActionable}
          onMouseEnter={() => tickIfEnabled(isActionable)}
          onFocus={() => tickIfEnabled(isActionable)}
          onClick={handleKissClick}
            className={`flex items-center justify-center gap-2 rounded-none border-2 px-2 py-2.5 transition-colors ${
            !isActionable
              ? 'cursor-not-allowed border-zinc-700 bg-black text-zinc-500'
              : kissReady
                ? 'animate-kiss-ready border-yellow-300 bg-yellow-400 text-black hover:outline hover:outline-2 hover:outline-white focus-visible:outline focus-visible:outline-2 focus-visible:outline-white'
                : 'border-yellow-400 bg-black text-yellow-400 hover:bg-yellow-400 hover:text-black'
          }`}
        >
          <svg viewBox="0 0 24 24" className="h-3.5 w-3.5 shrink-0 fill-current" aria-hidden="true">
            <path d="M12 20.5s-7.5-4.7-9.5-9C1 8.2 3.2 4.5 7 4.5c2 0 3.7 1.1 5 2.8 1.3-1.7 3-2.8 5-2.8 3.8 0 6 3.7 4.5 7-2 4.3-9.5 9-9.5 9z" />
          </svg>
          <span className="font-pixel text-[9px] uppercase tracking-wide sm:text-[10px]">
            ПОЦЕЛУЙ
          </span>
        </button>
      </div>
    </div>
  );
}
