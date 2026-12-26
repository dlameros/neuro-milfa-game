import { PLAYER_ACCENTS, PlayerId, PlayerState } from '../types';

const ORDERED_IDS: PlayerId[] = ['1', '2', '3'];

export function PartyHud({
  players,
  currentPlayerId,
  activeTurnPlayerId,
  winnerId,
}: {
  players: Record<PlayerId, PlayerState>;
  currentPlayerId: PlayerId;
  activeTurnPlayerId: PlayerId | null;
  winnerId: PlayerId | null;
}) {
  const maxSympathy = Math.max(...ORDERED_IDS.map((id) => players[id].sympathy));

  return (
    <div className="grid grid-cols-1 gap-3 lg:grid-cols-3">
      {ORDERED_IDS.map((id) => {
        const player = players[id];
        const accent = PLAYER_ACCENTS[id];
        const isMe = id === currentPlayerId;
        const isTurn = winnerId === null && activeTurnPlayerId === id;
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
            ? '#ff3b6b'
            : isTurn
              ? '#facc15'
              : isMe
                ? '#ffffff'
                : player.connected
                  ? '#a1a1aa'
                  : '#3f3f46';

        return (
          <div
            key={id}
            style={{ borderColor }}
            className="flex flex-col gap-2.5 rounded-none border-[3px] bg-black px-4 py-3 transition-colors"
          >
            {/* Header row */}
            <div className="flex items-center justify-between gap-2">
              <div className="flex min-w-0 items-center gap-2">
                <span
                  className="shrink-0 text-sm leading-none"
                  style={{ color: player.connected ? (isMe ? '#ff3b6b' : '#ffffff') : '#52525b' }}
                  title={player.connected ? 'В сети' : 'Не в сети'}
                >
                  {accent.symbol}
                </span>
                <span
                  className="font-pixel truncate text-[12px] uppercase text-white"
                  title={player.name}
                >
                  {player.name}
                </span>
                {isMe && (
                  <span className="font-pixel shrink-0 bg-[#ff3b6b] px-1.5 py-0.5 text-[9px] uppercase text-black">
                    ВЫ
                  </span>
                )}
                {isTurn && (
                  <span className="font-pixel shrink-0 bg-[#facc15] px-1.5 py-0.5 text-[9px] uppercase text-black">
                    ХОД
                  </span>
                )}
                {isWinner ? (
                  <span className="shrink-0 text-sm leading-none text-[#facc15]" title="Победитель">
                    ♥
                  </span>
                ) : (
                  isLeader && (
                    <span className="shrink-0 text-sm leading-none text-[#facc15]" title="Лидер">
                      ★
                    </span>
                  )
                )}
              </div>

              {player.lastDelta !== null && (
                <span
                  className={`shrink-0 text-[14px] font-bold leading-none tabular-nums ${
                    player.lastDelta > 0
                      ? 'text-[#ff3b6b]'
                      : player.lastDelta < 0
                        ? 'text-zinc-400'
                        : 'text-zinc-500'
                  }`}
                >
                  {player.lastDelta > 0 ? `+${player.lastDelta}` : player.lastDelta}
                </span>
              )}
            </div>

            {/* HP — crisp white bar (flashes rose on low HP) */}
            <div className="flex items-center gap-2.5">
              <span className="font-pixel w-12 shrink-0 text-[10px] text-zinc-300">HP</span>
              <div className="relative h-4 flex-1 border-2 border-zinc-500 bg-black">
                <div
                  className={`h-full transition-all duration-200 ${
                    isLowHp ? 'animate-pulse bg-[#ff3b6b]' : 'bg-white'
                  }`}
                  style={{ width: `${hpPct}%` }}
                />
              </div>
              <span
                className={`w-[72px] shrink-0 text-right text-[14px] font-bold leading-none tabular-nums ${
                  isLowHp ? 'text-[#ff3b6b]' : 'text-white'
                }`}
              >
                {safeHp}/{safeMaxHp}
              </span>
            </div>

            {/* Sympathy (-100..+100) — grey left, signature rose right */}
            <div className="flex items-center gap-2.5">
              <span className="font-pixel w-12 shrink-0 text-[10px] text-zinc-300">СИМП</span>
              <div className="relative h-4 flex-1 border-2 border-zinc-500 bg-black">
                <div className="absolute inset-y-0 left-1/2 z-10 w-[2px] -translate-x-1/2 bg-white" />
                {negWidth > 0 && (
                  <div
                    className="absolute inset-y-0 right-1/2 bg-zinc-500 transition-all duration-300"
                    style={{ width: `${negWidth}%` }}
                  />
                )}
                {posWidth > 0 && (
                  <div
                    className="absolute inset-y-0 left-1/2 bg-[#ff3b6b] transition-all duration-300"
                    style={{ width: `${posWidth}%` }}
                  />
                )}
              </div>
              <span
                className={`w-[72px] shrink-0 text-right text-[15px] font-bold leading-none tabular-nums ${
                  symp >= 85
                    ? 'text-[#facc15]'
                    : symp > 0
                      ? 'text-[#ff3b6b]'
                      : symp < 0
                        ? 'text-zinc-400'
                        : 'text-white'
                }`}
              >
                {formattedSymp}
              </span>
            </div>

            {/* TP — rare Undertale/Deltarune yellow */}
            <div className="flex items-center gap-2.5">
              <span className="font-pixel w-12 shrink-0 text-[10px] text-[#facc15]">TP</span>
              <div className="relative h-4 flex-1 border-2 border-zinc-500 bg-black">
                <div
                  className="h-full bg-[#facc15] transition-all duration-200"
                  style={{ width: `${tp}%` }}
                />
              </div>
              <span className="w-[72px] shrink-0 text-right text-[15px] font-bold leading-none tabular-nums text-[#facc15]">
                {tp}%
              </span>
            </div>

            {/* Active buffs (strict monochrome + rose) */}
            {(hasBuffs || player.knockedOutInWave) && (
              <div className="flex flex-wrap items-center gap-2.5 pt-0.5 text-[11px] font-bold uppercase tracking-wider">
                {player.buffPoem && <span className="text-[#ff3b6b]">+6 СТИХИ</span>}
                {player.buffShield && <span className="text-white">ЩИТ</span>}
                {player.buffCalm && <span className="text-zinc-300">МЯГКО</span>}
                {player.knockedOutInWave && <span className="text-[#ff3b6b]">НОКДАУН</span>}
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
}
