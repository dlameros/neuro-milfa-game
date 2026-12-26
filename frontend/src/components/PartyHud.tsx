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
    <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-3">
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

        const cardStyle = isWinner
          ? {
              borderColor: '#fde047',
              boxShadow:
                '0 0 22px rgba(251, 191, 36, 0.4), inset 0 0 18px rgba(251, 191, 36, 0.14)',
            }
          : isMe
            ? {
                borderColor: accent.heartHex,
                boxShadow: `0 0 16px ${accent.heartHex}44, inset 0 0 14px ${accent.heartHex}18`,
              }
            : {
                borderColor: `${accent.heartHex}55`,
              };

        return (
          <div
            key={id}
            style={cardStyle}
            className={`relative flex flex-col gap-2 overflow-hidden rounded-[2px] border-2 px-3 py-2.5 transition-all duration-300 ${
              isWinner
                ? 'bg-gradient-to-b from-amber-950/75 via-[#140d1d] to-[#0a0610]'
                : isMe
                  ? 'bg-gradient-to-b from-[#1a1026] to-[#09060e]'
                  : 'bg-[#0b0711]/95'
            } ${player.knockedOutInWave ? 'opacity-75 ring-1 ring-red-500/60' : ''}`}
          >
            {/* Top accent bar like Deltarune party headers */}
            <div
              className="pointer-events-none absolute inset-x-0 top-0 h-[3px]"
              style={{
                background: isWinner
                  ? 'linear-gradient(90deg, #f59e0b, #fde047, #f472b6)'
                  : accent.heartHex,
                opacity: isMe || isWinner ? 1 : 0.45,
              }}
            />

            {/* Header row: dot, name, ВЫ / leader / winner, delta pill */}
            <div className="flex items-center justify-between gap-1.5 pt-0.5">
              <div className="flex min-w-0 items-center gap-1.5">
                <span
                  className={`h-2 w-2 shrink-0 rounded-full ${
                    player.connected ? accent.dot : 'bg-stone-600'
                  }`}
                  style={
                    player.connected
                      ? { boxShadow: `0 0 7px ${accent.heartHex}` }
                      : undefined
                  }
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
                    className="font-pixel shrink-0 rounded-[2px] px-1.5 py-[2px] text-[7px] uppercase text-black"
                    style={{ backgroundColor: accent.heartHex }}
                  >
                    ВЫ
                  </span>
                )}
                {isWinner ? (
                  <span className="shrink-0 text-sm leading-none" title="Победитель">
                    💋
                  </span>
                ) : (
                  isLeader && (
                    <span
                      className="shrink-0 text-xs leading-none text-amber-300 drop-shadow-[0_0_6px_rgba(251,191,36,0.75)]"
                      title="Лидер"
                    >
                      ★
                    </span>
                  )
                )}
              </div>

              {player.lastDelta !== null && (
                <span
                  className={`shrink-0 rounded-[2px] border px-1.5 py-0.5 text-[10px] font-extrabold leading-none tabular-nums ${
                    player.lastDelta > 0
                      ? 'border-emerald-400/50 bg-emerald-500/20 text-emerald-300'
                      : player.lastDelta < 0
                        ? 'border-cyan-400/50 bg-cyan-500/20 text-cyan-300'
                        : 'border-white/15 bg-white/10 text-stone-300'
                  }`}
                >
                  {player.lastDelta > 0 ? `+${player.lastDelta}` : player.lastDelta}
                </span>
              )}
            </div>

            {/* HP bar */}
            <div className="space-y-0.5">
              <div className="flex items-center justify-between text-[10px] font-bold leading-none">
                <span className="text-[10px] leading-none text-rose-400" aria-hidden="true">
                  ♥
                </span>
                <span
                  className={`font-mono text-[11px] font-extrabold tabular-nums ${
                    isLowHp ? 'animate-pulse text-red-400' : 'text-stone-100'
                  }`}
                >
                  HP {safeHp}/{safeMaxHp}
                </span>
              </div>
              <div className="relative h-2.5 w-full overflow-hidden rounded-[1px] border border-white/25 bg-black/85">
                <div
                  className={`h-full transition-all duration-300 ease-out ${
                    isLowHp
                      ? 'bg-gradient-to-r from-red-700 via-red-500 to-rose-400'
                      : 'bg-gradient-to-r from-rose-600 via-rose-400 to-emerald-400'
                  }`}
                  style={{ width: `${hpPct}%` }}
                />
              </div>
            </div>

            {/* Bipolar СИМП bar (-100..+100) */}
            <div className="space-y-0.5">
              <div className="flex items-center justify-between text-[10px] font-bold leading-none">
                <span className="font-pixel text-[8px] text-pink-200/85">СИМП</span>
                <span
                  className={`font-mono text-[11px] font-extrabold tabular-nums ${
                    symp >= 85
                      ? 'text-amber-300 drop-shadow-[0_0_6px_rgba(253,224,71,0.65)]'
                      : symp > 0
                        ? 'text-rose-200'
                        : symp < 0
                          ? 'text-cyan-300'
                          : 'text-stone-300'
                  }`}
                >
                  {formattedSymp}
                </span>
              </div>
              <div className="relative h-2.5 w-full overflow-hidden rounded-[1px] border border-white/25 bg-black/85">
                {/* Center zero line */}
                <div className="absolute inset-y-0 left-1/2 z-10 w-[2px] -translate-x-1/2 bg-white/80" />

                {negWidth > 0 && (
                  <div
                    className="absolute inset-y-0 right-1/2 bg-gradient-to-l from-cyan-400 to-sky-600 transition-all duration-500 ease-out"
                    style={{ width: `${negWidth}%` }}
                  />
                )}

                {posWidth > 0 && (
                  <div
                    className="absolute inset-y-0 left-1/2 bg-gradient-to-r from-rose-500 via-pink-400 to-amber-300 transition-all duration-500 ease-out"
                    style={{ width: `${posWidth}%` }}
                  />
                )}
              </div>
            </div>

            {/* TP bar (0..100%) */}
            <div className="space-y-0.5">
              <div className="flex items-center justify-between text-[10px] font-bold leading-none">
                <span className="font-pixel text-[8px] text-amber-300/95">TP</span>
                <span
                  className={`font-mono text-[11px] font-extrabold tabular-nums ${
                    tp >= 50 ? 'text-amber-300' : 'text-amber-100/80'
                  }`}
                >
                  {tp}%
                </span>
              </div>
              <div className="relative h-2 w-full overflow-hidden rounded-[1px] border border-amber-300/30 bg-black/85">
                <div
                  className="h-full bg-gradient-to-r from-orange-500 via-amber-400 to-yellow-200 transition-all duration-300 ease-out"
                  style={{
                    width: `${tp}%`,
                    boxShadow: tp >= 50 ? '0 0 8px rgba(251, 191, 36, 0.7)' : undefined,
                  }}
                />
              </div>
            </div>

            {/* Active buff chips */}
            {(hasBuffs || player.knockedOutInWave) && (
              <div className="flex flex-wrap items-center gap-1 pt-0.5">
                {player.buffPoem && (
                  <span className="rounded-[2px] border border-rose-400/55 bg-rose-500/20 px-1.5 py-0.5 text-[10px] font-bold leading-none text-rose-100">
                    💌 +6
                  </span>
                )}
                {player.buffShield && (
                  <span className="rounded-[2px] border border-cyan-400/55 bg-cyan-500/20 px-1.5 py-0.5 text-[10px] font-bold leading-none text-cyan-100">
                    🕶️ ЩИТ
                  </span>
                )}
                {player.buffCalm && (
                  <span className="rounded-[2px] border border-emerald-400/55 bg-emerald-500/20 px-1.5 py-0.5 text-[10px] font-bold leading-none text-emerald-100">
                    😌 МЯГКО
                  </span>
                )}
                {player.knockedOutInWave && (
                  <span className="rounded-[2px] border border-red-400/60 bg-red-600/25 px-1.5 py-0.5 text-[10px] font-bold uppercase leading-none text-red-200">
                    Нокдаун
                  </span>
                )}
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
}
