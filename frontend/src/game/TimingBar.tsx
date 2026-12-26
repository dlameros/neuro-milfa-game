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
      className="battle-frame cursor-pointer select-none px-5 py-4 text-center"
    >
      <div className="mb-1.5 flex flex-wrap items-center justify-between gap-2 text-[10px] font-bold uppercase">
        <span className="font-pixel text-[#facc15]">ПОДАЧА ФРАЗЫ</span>
        <span className="text-zinc-400">ПРОБЕЛ / клик · ESC назад</span>
      </div>
      <p className="mb-3 truncate text-sm italic text-zinc-200">«{phrasePreview}»</p>

      <div className="relative mx-auto h-10 w-full max-w-md overflow-hidden border-2 border-white bg-black">
        {/* Target reticle */}
        <div
          className="absolute inset-y-0 left-1/2 -translate-x-1/2 bg-[#ff3b6b]/25"
          style={{ width: '64%' }}
        />
        <div
          className="absolute inset-y-0 left-1/2 -translate-x-1/2 border-x-2 border-[#facc15] bg-[#facc15]/30"
          style={{ width: '26%' }}
        />
        <div className="absolute inset-y-0 left-1/2 w-[2px] -translate-x-1/2 bg-white" />

        {/* Moving bar */}
        <div
          className={`absolute inset-y-0 w-3 -translate-x-1/2 ${
            resolved === 'crit'
              ? 'bg-[#facc15]'
              : resolved === 'normal'
                ? 'bg-[#ff3b6b]'
                : 'bg-white'
          }`}
          style={{ left: `${pos}%` }}
        />
      </div>

      <div className="font-pixel mt-2.5 h-4 text-[10px] uppercase">
        {resolved === 'crit' && <span className="text-[#facc15]">КРИТ! +4</span>}
        {resolved === 'normal' && <span className="text-[#ff3b6b]">НОРМАЛЬНО</span>}
        {!resolved && <span className="text-zinc-400">ЦЕЛЬ: ЗОЛОТОЙ ЦЕНТР (+4)</span>}
      </div>
    </div>
  );
}
