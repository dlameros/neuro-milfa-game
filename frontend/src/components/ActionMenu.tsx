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
  isMyTurn,
  activeTurnPlayerName,
  onSendPickup,
  onAct,
  onItem,
  onKiss,
}: {
  player: PlayerState;
  phase: BattlePhase;
  connected: boolean;
  isMyTurn: boolean;
  activeTurnPlayerName: string | null;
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

  const isActionable = connected && phase === 'action' && isMyTurn;
  const kissReady = player.sympathy >= 85;

  pickupTextRef.current = pickupText;
  onSendPickupRef.current = onSendPickup;
  isActionableRef.current = isActionable;

  useEffect(() => {
    if (!isActionable) setSubMenu('none');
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
        sound.playCancel();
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
    if (canSend && trimmed) onSendPickupRef.current(trimmed, crit);
  }, []);

  const handleTimingCancel = useCallback(() => {
    sound.playCancel();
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
    sound.playItem();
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
    : phase === 'lobby'
      ? 'ОЖИДАНИЕ ИГРОКОВ'
      : phase === 'dodge'
        ? 'УКЛОНЯЙСЯ'
        : phase === 'thinking'
          ? 'ХОД СОПЕРНИЦЫ'
          : phase === 'gameover'
            ? 'БОЙ ОКОНЧЕН'
            : !isMyTurn
              ? activeTurnPlayerName
                ? `ХОД: ${activeTurnPlayerName}`
                : 'ЧУЖОЙ ХОД'
              : null;

  const baseCmdClass = (active: boolean) =>
    !isActionable
      ? 'cursor-not-allowed border-zinc-700 bg-black text-zinc-500'
      : active
        ? 'border-[#ff3b6b] bg-[#ff3b6b] text-black'
        : 'border-white bg-black text-white hover:border-[#ff3b6b] hover:bg-[#ff3b6b] hover:text-black';

  return (
    <div className="flex flex-col gap-2.5">
      {isActionable && subMenu === 'pickup' && (
        <form onSubmit={handlePickupSubmit} className="animate-menu-pop battle-frame p-3.5">
          <div className="mb-2.5 flex items-center justify-between gap-2">
            <span className="font-pixel text-[10px] uppercase text-white">* Твоя фраза</span>
            <button
              type="button"
              onMouseEnter={() => tickIfEnabled(true)}
              onFocus={() => tickIfEnabled(true)}
              onClick={() => {
                sound.playCancel();
                setSubMenu('none');
              }}
              className="text-xs font-bold text-zinc-400 transition hover:text-white"
            >
              [ESC] Назад
            </button>
          </div>
          <div className="flex flex-col gap-2.5 sm:flex-row">
            <input
              ref={inputRef}
              type="text"
              value={pickupText}
              onChange={(e) => setPickupText(e.target.value)}
              maxLength={MAX_PICKUP_LEN}
              placeholder="Напиши фразу для подката..."
              className="min-w-0 flex-1 rounded-none border-2 border-white bg-black px-3.5 py-2.5 text-[15px] text-white placeholder-zinc-400 outline-none focus:border-[#ff3b6b]"
            />
            <button
              type="submit"
              disabled={!pickupText.trim()}
              onMouseEnter={() => tickIfEnabled(Boolean(pickupText.trim()))}
              onFocus={() => tickIfEnabled(Boolean(pickupText.trim()))}
              className="font-pixel shrink-0 rounded-none border-[3px] border-[#ff3b6b] bg-black px-5 py-2.5 text-[11px] uppercase text-[#ff3b6b] transition hover:bg-[#ff3b6b] hover:text-black disabled:cursor-not-allowed disabled:opacity-40"
            >
              Подача
            </button>
          </div>
          {player.buffPoem && (
            <div className="mt-2 text-xs font-bold text-[#ff3b6b]">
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
            <span className="font-pixel text-[10px] uppercase text-white">
              * Приём · <span className="text-[#facc15]">TP {Math.round(player.tp)}%</span>
            </span>
            <button
              type="button"
              onMouseEnter={() => tickIfEnabled(true)}
              onFocus={() => tickIfEnabled(true)}
              onClick={() => {
                sound.playCancel();
                setSubMenu('none');
              }}
              className="text-xs font-bold text-zinc-400 transition hover:text-white"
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
                  className={`group flex items-start justify-between gap-2 rounded-none border-2 px-3.5 py-2.5 text-left transition ${
                    canAfford
                      ? 'border-zinc-500 bg-black hover:border-[#ff3b6b]'
                      : 'cursor-not-allowed border-zinc-700 bg-black text-zinc-500'
                  }`}
                >
                  <div className="min-w-0">
                    <div
                      className={`flex items-center gap-1.5 text-[15px] font-bold ${
                        canAfford ? 'text-white' : 'text-zinc-500'
                      }`}
                    >
                      <span className="text-[#ff3b6b] opacity-0 group-hover:opacity-100">♥</span>
                      <span>{act.name}</span>
                    </div>
                    <div
                      className={`mt-0.5 pl-4 text-xs ${
                        canAfford ? 'text-zinc-300' : 'text-zinc-500'
                      }`}
                    >
                      {act.desc}
                    </div>
                  </div>
                  <span
                    className={`shrink-0 text-xs font-bold tabular-nums ${
                      act.tpCost === 0
                        ? 'text-zinc-400'
                        : canAfford
                          ? 'text-[#facc15]'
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
            <span className="font-pixel text-[10px] uppercase text-white">* Предмет</span>
            <button
              type="button"
              onMouseEnter={() => tickIfEnabled(true)}
              onFocus={() => tickIfEnabled(true)}
              onClick={() => {
                sound.playCancel();
                setSubMenu('none');
              }}
              className="text-xs font-bold text-zinc-400 transition hover:text-white"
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
                  className={`flex flex-col justify-between gap-1 rounded-none border-2 px-3.5 py-2.5 text-left transition ${
                    available
                      ? 'border-zinc-500 bg-black hover:border-[#ff3b6b]'
                      : 'cursor-not-allowed border-zinc-700 bg-black text-zinc-500'
                  }`}
                >
                  <div className="flex items-center justify-between gap-1.5">
                    <span
                      className={`text-[15px] font-bold ${available ? 'text-white' : 'text-zinc-500'}`}
                    >
                      {item.name}
                    </span>
                    <span
                      className={`text-sm font-bold tabular-nums ${
                        available ? 'text-[#facc15]' : 'text-zinc-500'
                      }`}
                    >
                      ×{count}
                    </span>
                  </div>
                  <div className={`text-xs ${available ? 'text-zinc-300' : 'text-zinc-500'}`}>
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
            className={`font-pixel inline-block max-w-full truncate align-bottom text-[10px] uppercase tracking-[0.18em] ${
              phase === 'dodge' ? 'text-[#ff3b6b]' : 'text-zinc-400'
            }`}
          >
            {statusLabel}
          </span>
        </div>
      )}

      {/* Unified Undertale/Deltarune monochrome + rose 4-button dock */}
      <div className="grid grid-cols-2 gap-2.5 md:grid-cols-4 md:gap-3">
        <button
          type="button"
          disabled={!isActionable}
          onMouseEnter={() => tickIfEnabled(isActionable)}
          onFocus={() => tickIfEnabled(isActionable)}
          onClick={() => toggleSubMenu('pickup')}
          className={`flex items-center justify-center gap-2.5 rounded-none border-[3px] px-3 py-3 transition-colors ${baseCmdClass(
            subMenu === 'pickup' || subMenu === 'timing',
          )}`}
        >
          <span className="text-sm leading-none" aria-hidden="true">⚔</span>
          <span className="font-pixel text-[11px] uppercase lg:text-[12px]">ПИКАП</span>
        </button>

        <button
          type="button"
          disabled={!isActionable}
          onMouseEnter={() => tickIfEnabled(isActionable)}
          onFocus={() => tickIfEnabled(isActionable)}
          onClick={() => toggleSubMenu('act')}
          className={`flex items-center justify-center gap-2.5 rounded-none border-[3px] px-3 py-3 transition-colors ${baseCmdClass(
            subMenu === 'act',
          )}`}
        >
          <span className="text-sm leading-none" aria-hidden="true">✦</span>
          <span className="font-pixel text-[11px] uppercase lg:text-[12px]">ПРИЁМ</span>
        </button>

        <button
          type="button"
          disabled={!isActionable}
          onMouseEnter={() => tickIfEnabled(isActionable)}
          onFocus={() => tickIfEnabled(isActionable)}
          onClick={() => toggleSubMenu('item')}
          className={`flex items-center justify-center gap-2.5 rounded-none border-[3px] px-3 py-3 transition-colors ${baseCmdClass(
            subMenu === 'item',
          )}`}
        >
          <span className="text-sm leading-none" aria-hidden="true">◆</span>
          <span className="font-pixel text-[11px] uppercase lg:text-[12px]">ПРЕДМЕТ</span>
        </button>

        <button
          type="button"
          disabled={!isActionable}
          onMouseEnter={() => tickIfEnabled(isActionable)}
          onFocus={() => tickIfEnabled(isActionable)}
          onClick={handleKissClick}
          className={`flex items-center justify-center gap-2.5 rounded-none border-[3px] px-3 py-3 transition-colors ${
            !isActionable
              ? 'cursor-not-allowed border-zinc-700 bg-black text-zinc-500'
              : kissReady
                ? 'animate-kiss-ready border-[#facc15] bg-[#facc15] text-black hover:outline hover:outline-2 hover:outline-white focus-visible:outline focus-visible:outline-2 focus-visible:outline-white'
                : 'border-white bg-black text-white hover:border-[#facc15] hover:bg-[#facc15] hover:text-black'
          }`}
        >
          <span className="text-sm leading-none" aria-hidden="true">♥</span>
          <span className="font-pixel text-[11px] uppercase lg:text-[12px]">ПОЦЕЛУЙ</span>
        </button>
      </div>
    </div>
  );
}
