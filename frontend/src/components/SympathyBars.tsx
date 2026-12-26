import { PLAYER_ACCENTS, PlayerId, PlayerState } from '../types';

interface SympathyBarsProps {
  players: Record<PlayerId, PlayerState>;
  currentPlayerId: PlayerId;
  winnerId: PlayerId | null;
}

const ORDERED_IDS: PlayerId[] = ['1', '2', '3'];

export function SympathyBars({ players, currentPlayerId, winnerId }: SympathyBarsProps) {
  const maxSympathy = Math.max(...ORDERED_IDS.map((id) => players[id].sympathy));

  return (
    <div className="space-y-3.5">
      <div className="flex items-center justify-between text-[11px] font-semibold uppercase tracking-[0.18em] text-rose-200/70">
        <span>Шкалы симпатии</span>
        <span>−100 … +100</span>
      </div>

      {ORDERED_IDS.map((id) => {
        const player = players[id];
        const accent = PLAYER_ACCENTS[id];
        const isMe = id === currentPlayerId;
        const isLeader = maxSympathy > 0 && player.sympathy === maxSympathy;
        const isWinner = winnerId === id;

        const positiveWidth = player.sympathy > 0 ? Math.min(100, player.sympathy) / 2 : 0;
        const negativeWidth = player.sympathy < 0 ? Math.min(100, Math.abs(player.sympathy)) / 2 : 0;
        const formattedScore = player.sympathy > 0 ? `+${player.sympathy}` : `${player.sympathy}`;

        return (
          <div
            key={id}
            className={`rounded-2xl border p-3 transition-all duration-300 ${
              isWinner
                ? 'border-amber-400/70 bg-amber-500/10 shadow-[0_0_24px_rgba(251,191,36,0.2)]'
                : isMe
                  ? 'border-rose-300/35 bg-white/[0.06]'
                  : 'border-white/10 bg-white/[0.025]'
            }`}
          >
            <div className="mb-2 flex items-center justify-between gap-2">
              <div className="flex min-w-0 items-center gap-2">
                <span
                  className={`h-2.5 w-2.5 shrink-0 rounded-full ${
                    player.connected ? accent.dot : 'bg-stone-600'
                  } ${player.connected ? 'shadow-[0_0_8px_currentColor]' : ''}`}
                  title={player.connected ? 'В сети' : 'Не в сети'}
                />
                <span className="truncate text-sm font-bold text-stone-100">{player.name}</span>
                {isMe && (
                  <span className="rounded-full bg-rose-500/20 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider text-rose-200">
                    Вы
                  </span>
                )}
                {isWinner ? (
                  <span className="text-sm" title="Победитель">
                    💋
                  </span>
                ) : (
                  isLeader && (
                    <span className="text-xs text-amber-300" title="Лидер">
                      ★
                    </span>
                  )
                )}
              </div>

              <div className="flex items-center gap-2">
                {player.lastDelta !== null && (
                  <span
                    className={`rounded-full px-1.5 py-0.5 text-[11px] font-bold ${
                      player.lastDelta > 0
                        ? 'bg-emerald-500/20 text-emerald-300'
                        : player.lastDelta < 0
                          ? 'bg-sky-500/20 text-sky-300'
                          : 'bg-white/10 text-stone-300'
                    }`}
                  >
                    {player.lastDelta > 0 ? `+${player.lastDelta}` : player.lastDelta}
                  </span>
                )}
                <span
                  className={`min-w-[44px] text-right text-sm font-extrabold tabular-nums ${
                    player.sympathy > 0
                      ? 'text-amber-300'
                      : player.sympathy < 0
                        ? 'text-sky-300'
                        : 'text-stone-300'
                  }`}
                >
                  {formattedScore}
                </span>
              </div>
            </div>

            {/* Bipolar gauge centered at 0 */}
            <div className="relative h-2.5 overflow-hidden rounded-full bg-black/45 ring-1 ring-white/10">
              {/* Zero line */}
              <div className="absolute inset-y-0 left-1/2 z-10 w-[1.5px] -translate-x-1/2 bg-white/35" />

              {negativeWidth > 0 && (
                <div
                  className="absolute inset-y-0 right-1/2 rounded-l-full bg-gradient-to-l from-sky-400 to-indigo-500 transition-all duration-500 ease-out"
                  style={{ width: `${negativeWidth}%` }}
                />
              )}

              {positiveWidth > 0 && (
                <div
                  className="absolute inset-y-0 left-1/2 rounded-r-full bg-gradient-to-r from-rose-500 via-pink-400 to-amber-300 transition-all duration-500 ease-out"
                  style={{ width: `${positiveWidth}%` }}
                />
              )}
            </div>

            <div className="mt-1 flex justify-between text-[10px] font-medium text-stone-500">
              <span>−100</span>
              <span>0</span>
              <span>+100</span>
            </div>
          </div>
        );
      })}
    </div>
  );
}
