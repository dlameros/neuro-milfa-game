import { useCallback, useEffect, useRef, useState } from 'react';
import { sound } from './sound';

interface TimingBarProps {
  phrasePreview: string;
  onComplete: (crit: boolean) => void;
  onCancel: () => void;
}

const CYCLE_MS = 1150;

export function TimingBar({ phrasePreview, onComplete, onCancel }: TimingBarProps) {
  const [pos, setPos] = useState(0); // 0..100
  const [resolved, setResolved] = useState<'crit' | 'normal' | null>(null);

  const posRef = useRef(0);
  const resolvedRef = useRef<'crit' | 'normal' | null>(null);
  const finishedRef = useRef(false);
  const rafRef = useRef<number | null>(null);
  const autoTimeoutRef = useRef<number | null>(null);
  const strikeTimeoutRef = useRef<number | null>(null);
  const onCompleteRef = useRef(onComplete);
  const onCancelRef = useRef(onCancel);
  onCompleteRef.current = onComplete;
  onCancelRef.current = onCancel;

  const clearTimers = useCallback(() => {
    if (rafRef.current !== null) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    if (autoTimeoutRef.current !== null) {
      window.clearTimeout(autoTimeoutRef.current);
      autoTimeoutRef.current = null;
    }
    if (strikeTimeoutRef.current !== null) {
      window.clearTimeout(strikeTimeoutRef.current);
      strikeTimeoutRef.current = null;
    }
  }, []);

  useEffect(() => {
    finishedRef.current = false;
    resolvedRef.current = null;
    const start = performance.now();

    const tick = (now: number) => {
      if (resolvedRef.current !== null || finishedRef.current) return;
      const elapsed = now - start;
      if (elapsed >= CYCLE_MS * 2.1) {
        clearTimers();
        resolvedRef.current = 'normal';
        setResolved('normal');
        sound.playSelect();
        autoTimeoutRef.current = window.setTimeout(() => {
          autoTimeoutRef.current = null;
          if (!finishedRef.current) {
            finishedRef.current = true;
            onCompleteRef.current(false);
          }
        }, 320);
        return;
      }
      const phase = (elapsed % CYCLE_MS) / CYCLE_MS;
      const pingPong = phase < 0.5 ? phase * 2 : (1 - phase) * 2;
      const nextPos = pingPong * 100;
      posRef.current = nextPos;
      setPos(nextPos);
      rafRef.current = requestAnimationFrame(tick);
    };

    rafRef.current = requestAnimationFrame(tick);
    return clearTimers;
  }, [clearTimers]);

  const strike = useCallback(() => {
    if (resolvedRef.current !== null || finishedRef.current) return;
    clearTimers();
    const dist = Math.abs(posRef.current - 50);
    const isCrit = dist <= 13;
    resolvedRef.current = isCrit ? 'crit' : 'normal';
    setResolved(isCrit ? 'crit' : 'normal');
    if (isCrit) sound.playCrit();
    else sound.playSelect();
    strikeTimeoutRef.current = window.setTimeout(() => {
      strikeTimeoutRef.current = null;
      if (!finishedRef.current) {
        finishedRef.current = true;
        onCompleteRef.current(isCrit);
      }
    }, 380);
  }, [clearTimers]);

  const cancel = useCallback(() => {
    if (finishedRef.current) return;
    finishedRef.current = true;
    clearTimers();
    onCancelRef.current();
  }, [clearTimers]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.code === 'Space' || e.code === 'Enter') {
        e.preventDefault();
        strike();
      } else if (e.code === 'Escape') {
        e.preventDefault();
        cancel();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [strike, cancel]);

  return (
    <div
      onClick={strike}
      role="button"
      tabIndex={0}
      className="cursor-pointer select-none rounded-sm border-2 border-amber-300/90 bg-black/95 px-5 py-4 text-center shadow-[0_0_28px_rgba(251,191,36,0.25)]"
    >
      <div className="mb-1 flex items-center justify-between text-[11px] font-bold uppercase tracking-[0.2em]">
        <span className="text-amber-300">ПОДАЧА ФРАЗЫ!</span>
        <span className="text-stone-400">Жми ПРОБЕЛ или кликни</span>
      </div>
      <p className="mb-3 truncate text-xs italic text-rose-100/80">«{phrasePreview}»</p>

      <div className="relative mx-auto h-10 w-full max-w-md overflow-hidden rounded-sm border-2 border-white/80 bg-[#14091c]">
        {/* Target gradient reticle */}
        <div
          className="absolute inset-y-0 left-1/2 -translate-x-1/2 bg-gradient-to-r from-transparent via-rose-500/40 to-transparent"
          style={{ width: '64%' }}
        />
        <div
          className="absolute inset-y-0 left-1/2 -translate-x-1/2 border-x border-amber-300/70 bg-gradient-to-r from-amber-500/20 via-amber-300/55 to-amber-500/20"
          style={{ width: '26%' }}
        />
        <div className="absolute inset-y-0 left-1/2 w-[2px] -translate-x-1/2 bg-white/90" />

        {/* Moving bar */}
        <div
          className={`absolute inset-y-0 w-2.5 -translate-x-1/2 transition-colors ${
            resolved === 'crit'
              ? 'bg-amber-300 shadow-[0_0_16px_#fde047]'
              : resolved === 'normal'
                ? 'bg-rose-400'
                : 'bg-white shadow-[0_0_12px_rgba(255,255,255,0.9)]'
          }`}
          style={{ left: `${pos}%` }}
        />
      </div>

      <div className="mt-2 h-4 text-xs font-extrabold uppercase tracking-[0.2em]">
        {resolved === 'crit' && <span className="text-amber-300">★ КРИТИЧЕСКИЙ ШАРМ! +4 ★</span>}
        {resolved === 'normal' && <span className="text-rose-300">Нормальная подача</span>}
        {!resolved && <span className="text-stone-400">Попади в золотой центр для +4</span>}
      </div>
    </div>
  );
}
