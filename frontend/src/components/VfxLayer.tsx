import { useEffect, useState } from 'react';
import { Emotion } from '../types';

export interface VfxEvent {
  id: string;
  delta: number;
  crit: boolean;
  emotion: Emotion;
  won?: boolean;
}

interface BurstParticle {
  id: string;
  glyph: string;
  color: string;
  xPct: number;
  yPct: number;
  vx: string;
  vy: string;
  rot: string;
  size: string;
  delayMs: number;
}

export function VfxLayer({ event }: { event: VfxEvent | null }) {
  const [particles, setParticles] = useState<BurstParticle[]>([]);
  const [stamp, setStamp] = useState<{ id: string; text: string; color: string } | null>(null);
  const [flashColor, setFlashColor] = useState<string | null>(null);
  const [winRain, setWinRain] = useState<Array<{ id: string; leftPct: number; dur: string; rot: string; color: string; size: string; delayMs: number }>>([]);

  useEffect(() => {
    if (!event) {
      setParticles([]);
      setWinRain([]);
      setFlashColor(null);
      setStamp(null);
      return;
    }

    if (event.won) {
      const drops = Array.from({ length: 28 }, (_, i) => ({
        id: `${event.id}-w-${i}`,
        leftPct: (i * 3.7 + (i % 5) * 4) % 98,
        dur: `${2.2 + (i % 4) * 0.45}s`,
        rot: `${i % 2 === 0 ? 22 : -22}deg`,
        color: i % 3 === 0 ? '#ffffff' : i % 5 === 0 ? '#facc15' : '#ff3b6b',
        size: i % 2 === 0 ? '20px' : '28px',
        delayMs: (i % 7) * 140,
      }));
      setParticles([]);
      setWinRain(drops);
      setFlashColor('#ff3b6b');
      setStamp({ id: `${event.id}-stamp`, text: 'ПОЦЕЛУЙ ♥', color: '#facc15' });
      const t = window.setTimeout(() => {
        setParticles([]);
        setWinRain([]);
        setFlashColor(null);
        setStamp(null);
      }, 4200);
      return () => window.clearTimeout(t);
    }

    const isPositive = event.delta >= 5 || event.emotion === 'blush';
    const isAngry = event.emotion === 'angry' || event.delta <= -4;
    const count = event.crit ? 18 : isPositive ? 12 : isAngry ? 10 : 6;

    const glyphs = isAngry ? ['⚡', '×', '!', '◆'] : event.crit ? ['♥', '✦', '★', '♥'] : isPositive ? ['♥', '✦', '♥', '·'] : ['✦', '·', '◆'];
    const items: BurstParticle[] = Array.from({ length: count }, (_, i) => {
      const angle = (Math.PI * 2 * i) / count + (i % 2 === 0 ? 0.15 : -0.15);
      const radius = 58 + (i % 4) * 28;
      const vx = Math.round(Math.cos(angle) * radius);
      const vy = Math.round(Math.sin(angle) * radius - (isPositive ? 34 : 0));
      const color = event.crit && i % 3 === 0
        ? '#facc15'
        : isAngry
          ? i % 2 === 0
            ? '#ff3b6b'
            : '#ffffff'
          : i % 2 === 0
            ? '#ff3b6b'
            : '#ffffff';
      return {
        id: `${event.id}-${i}`,
        glyph: glyphs[i % glyphs.length],
        color,
        xPct: 16 + (i % 3) * 3,
        yPct: 18 + (i % 2) * 4,
        vx: `${vx}px`,
        vy: `${vy}px`,
        rot: `${(i % 2 === 0 ? 1 : -1) * (12 + (i % 4) * 8)}deg`,
        size: i % 3 === 0 ? '24px' : '16px',
        delayMs: (i % 4) * 45,
      };
    });

    setWinRain([]);
    setParticles(items);
    if (event.crit) {
      setFlashColor('#ffffff');
      setStamp({ id: `${event.id}-stamp`, text: `КРИТ! +${event.delta}`, color: '#facc15' });
    } else if (event.emotion === 'blush' || event.delta >= 8) {
      setFlashColor('#ff3b6b');
      setStamp({
        id: `${event.id}-stamp`,
        text: event.delta >= 10 ? `МУР~ +${event.delta} ♥` : `+${event.delta} ♥`,
        color: '#ff3b6b',
      });
    } else if (isAngry) {
      setFlashColor('#ff3b6b');
      setStamp({
        id: `${event.id}-stamp`,
        text: event.delta < 0 ? `${event.delta} !` : 'ОЙ!',
        color: '#ffffff',
      });
    } else {
      setFlashColor(null);
      setStamp(event.delta > 0 ? { id: `${event.id}-stamp`, text: `+${event.delta}`, color: '#ffffff' } : null);
    }

    const t = window.setTimeout(() => {
      setParticles([]);
      setWinRain([]);
      setStamp(null);
      setFlashColor(null);
    }, 1500);
    return () => window.clearTimeout(t);
  }, [event]);

  if (!particles.length && !stamp && !flashColor && !winRain.length) return null;

  return (
    <div className="pointer-events-none fixed inset-0 z-40 overflow-hidden" aria-hidden="true">
      {flashColor && (
        <div
          key={`flash-${event?.id}`}
          className="animate-vfx-flash fixed inset-0"
          style={{ backgroundColor: flashColor }}
        />
      )}

      {particles.map((p) => (
        <span
          key={p.id}
          className="animate-vfx-burst pixel-outline fixed font-bold leading-none"
          style={
            {
              left: `${p.xPct}%`,
              top: `${p.yPct}%`,
              color: p.color,
              fontSize: p.size,
              animationDelay: `${p.delayMs}ms`,
              '--vx': p.vx,
              '--vy': p.vy,
              '--rot': p.rot,
            } as React.CSSProperties
          }
        >
          {p.glyph}
        </span>
      ))}

      {stamp && (
        <span
          key={stamp.id}
          className="font-pixel animate-vfx-stamp pixel-outline fixed left-[14%] top-[12%] text-sm sm:text-base"
          style={{ color: stamp.color }}
        >
          {stamp.text}
        </span>
      )}

      {winRain.map((d) => (
        <span
          key={d.id}
          className="animate-vfx-fall pixel-outline fixed top-0 font-bold leading-none"
          style={
            {
              left: `${d.leftPct}%`,
              color: d.color,
              fontSize: d.size,
              animationDelay: `${d.delayMs}ms`,
              '--dur': d.dur,
              '--rot': d.rot,
            } as React.CSSProperties
          }
        >
          ♥
        </span>
      ))}
    </div>
  );
}
