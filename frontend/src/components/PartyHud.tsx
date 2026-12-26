import { PLAYER_ACCENTS, PlayerId, PlayerState } from '../types';

const ORDERED_IDS: PlayerId[] = ['1', '2', '3'];

export function PartyHud({
  players,
  currentPlayerId,
  winnerId,
}: {
  players: Record<PlayerId, PlayerState>;
  currentPlayerId: PlayerId;
  winnerId: PlayerId | null;
}) {
  const maxSympathy = Math.max(...ORDERED_IDS.map((id) => players[id].sympathy));

  return (
    <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
      {ORDERED_IDS.map((id) => {
        const player = players[id];
        const accent = PLAYER_ACCENTS[id];
        const isMe = id === currentPlayerId;
        const isWinner = winnerId === id;
        const isLeader = !isWinner && maxSympathy > 0 && player.sympathy === maxSympathy;

        const safeMaxHp = Math.max(1, player.maxHp || 100);
        const safeHp = Math.max(0, Math.min(safeMaxHp, Math.round(player.hp)));
        const hpPct = (safeHp / safeMaxHp) * 100;
        const isLowHp = hpPct <= 30;

        const symp = Math.max(-100, Math.min(100, Math.round(player.sympathy)));
        const posWidth = symp > 0 ? symp / 2 : 0;
        const negWidth = symp < 0 ? Math.abs(symp) / 2 : 0;
        const formattedSymp = symp > 0 ? `+${symp}` : `${symp}`;

        const tp = Math.max(0, Math.min(100, Math.round(player.tp)));
        const hasBuffs = player.buffPoem || player.buffShield || player.buffCalm;

        const borderColor = isWinner
          ? '#facc15'
          : player.knockedOutInWave
            ? '#ef4444'
            : isMe
              ? accent.heartHex
              : player.connected
                ? `${accent.heartHex}80`
                : '#27272a';

        return (
          <div
            key={id}
            style={{ borderColor }}
            className="relative flex flex-col gap-2 rounded-none border-2 bg-black px-3 py-2.5 transition-colors"
          >
            {/* Header row */}
            <div className="flex items-center justify-between gap-2">
              <div className="flex min-w-0 items-center gap-2">
                <span
                  className="h-2 w-2 shrink-0"
                  style={{
                    backgroundColor: player.connected ? accent.heartHex : '#3f3f46',
                  }}
                  title={player.connected ? 'В сети' : 'Не в сети'}
                />
                <span
                  className="font-pixel truncate text-[9px] uppercase tracking-wide text-white lg:text-[10px]"
                  title={player.name}
                >
                  {player.name}
                </span>
                {isMe && (
                  <span
                    className="font-pixel shrink-0 px-1 py-[2px] text-[7px] uppercase text-black"
                    style={{ backgroundColor: accent.heartHex }}
                  >
                    ВЫ
                  </span>
                )}
                {isWinner ? (
                  <span className="shrink-0 text-xs leading-none" title="Победитель">
                    💋
                  </span>
                ) : (
                  isLeader && (
                    <span className="shrink-0 text-xs leading-none text-amber-300" title="Лидер">
                      ★
                    </span>
                  )
                )}
              </div>

              {player.lastDelta !== null && (
                <span
                  className={`shrink-0 font-mono text-[11px] font-bold leading-none tabular-nums ${
                    player.lastDelta > 0
                      ? 'text-emerald-400'
                      : player.lastDelta < 0
                        ? 'text-sky-400'
                        : 'text-zinc-400'
                  }`}
                >
                  {player.lastDelta > 0 ? `+${player.lastDelta}` : player.lastDelta}
                </span>
              )}
            </div>

            {/* HP */}
            <div className="flex items-center gap-2">
              <span className="w-10 shrink-0 font-pixel text-[8px] text-zinc-400">HP</span>
              <div className="relative h-2.5 flex-1 border border-zinc-700 bg-black">
                <div
                  className={`h-full transition-all duration-200 ${
                    isLowHp ? 'animate-pulse bg-red-500' : 'bg-emerald-400'
                  }`}
                  style={{ width: `${hpPct}%` }}
                />
              </div>
              <span
                className={`w-14 shrink-0 text-right font-mono text-[11px] font-bold tabular-nums ${
                  isLowHp ? 'text-red-400' : 'text-zinc-200'
                }`}
              >
                {safeHp}/{safeMaxHp}
              </span>
            </div>

            {/* Sympathy (-100..+100) */}
            <div className="flex items-center gap-2">
              <span className="w-10 shrink-0 font-pixel text-[8px] text-zinc-400">СИМП</span>
              <div className="relative h-2.5 flex-1 border border-zinc-700 bg-black">
                <div className="absolute inset-y-0 left-1/2 z-10 w-[1px] -translate-x-1/2 bg-white/70" />
                {negWidth > 0 && (
                  <div
                    className="absolute inset-y-0 right-1/2 bg-sky-400 transition-all duration-300"
                    style={{ width: `${negWidth}%` }}
                  />
                )}
                {posWidth > 0 && (
                  <div
                    className="absolute inset-y-0 left-1/2 bg-rose-400 transition-all duration-300"
                    style={{ width: `${posWidth}%` }}
                  />
                )}
              </div>
              <span
                className={`w-14 shrink-0 text-right font-mono text-[11px] font-bold tabular-nums ${
                  symp >= 85
                    ? 'text-yellow-300'
                    : symp > 0
                      ? 'text-rose-300'
                      : symp < 0
                        ? 'text-sky-300'
                        : 'text-zinc-400'
                }`}
              >
                {formattedSymp}
              </span>
            </div>

            {/* TP */}
            <div className="flex items-center gap-2">
              <span className="w-10 shrink-0 font-pixel text-[8px] text-amber-300">TP</span>
              <div className="relative h-2 flex-1 border border-zinc-700 bg-black">
                <div
                  className="h-full bg-amber-300 transition-all duration-200"
                  style={{ width: `${tp}%` }}
                />
              </div>
              <span className="w-14 shrink-0 text-right font-mono text-[11px] font-bold tabular-nums text-amber-200">
                {tp}%
              </span>
            </div>

            {/* Active buffs (compact flat tags) */}
            {(hasBuffs || player.knockedOutInWave) && (
              <div className="flex flex-wrap items-center gap-2 pt-0.5 font-mono text-[10px] font-bold uppercase tracking-wider">
                {player.buffPoem && <span className="text-rose-300">+6 СТИХИ</span>}
                {player.buffShield && <span className="text-sky-300">ЩИТ</span>}
                {player.buffCalm && <span className="text-emerald-300">МЯГКО</span>}
                {player.knockedOutInWave && <span className="text-red-400">НОКДАУН</span>}
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
}
