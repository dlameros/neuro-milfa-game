import { useEffect, useRef, useState } from 'react';
import { LastBubble, LastPlayerLine } from '../types';

// Dominant lifted wine-rose accent sampled from /character/neutral.jpg (hue ~330°-345°)
export const MILFA_PALETTE_HEX = '#e07b9d';

interface PopupItem {
  key: string;
  speaker: string;
  text: string;
  color: string;
  durationMs: number;
  kind: 'player' | 'milfa';
}

interface FloatingTextOverlayProps {
  ready: boolean;
  visible: boolean;
  lastPlayerLine: LastPlayerLine | null;
  lastBubble: LastBubble | null;
}

export function FloatingTextOverlay({
  ready,
  visible,
  lastPlayerLine,
  lastBubble,
}: FloatingTextOverlayProps) {
  const [popup, setPopup] = useState<PopupItem | null>(null);
  const initializedRef = useRef(false);
  const seenPlayerIdRef = useRef<string | null>(null);
  const seenBubbleIdRef = useRef<string | null>(null);
  const hideTimerRef = useRef<number | null>(null);

  useEffect(() => {
    if (!ready) return;

    const clearHideTimer = () => {
      if (hideTimerRef.current !== null) {
        window.clearTimeout(hideTimerRef.current);
        hideTimerRef.current = null;
      }
    };

    if (!initializedRef.current) {
      initializedRef.current = true;
      seenPlayerIdRef.current = lastPlayerLine?.id ?? null;
      seenBubbleIdRef.current = lastBubble?.id ?? null;
      return;
    }

    // Cleared by game:reset
    if (!lastPlayerLine && !lastBubble) {
      clearHideTimer();
      seenPlayerIdRef.current = null;
      seenBubbleIdRef.current = null;
      setPopup(null);
      return;
    }

    const showPopup = (next: PopupItem) => {
      clearHideTimer();
      setPopup(next);
      hideTimerRef.current = window.setTimeout(() => {
        hideTimerRef.current = null;
        setPopup((current) => (current?.key === next.key ? null : current));
      }, next.durationMs + 80);
    };

    if (lastBubble && lastBubble.id !== seenBubbleIdRef.current) {
      seenBubbleIdRef.current = lastBubble.id;
      seenPlayerIdRef.current = lastPlayerLine?.id ?? seenPlayerIdRef.current;
      if (visible) {
        showPopup({
          key: `milfa-${lastBubble.id}`,
          speaker: 'НЕЙРО.МИЛФА',
          text: lastBubble.text,
          color: MILFA_PALETTE_HEX,
          durationMs: lastBubble.durationMs,
          kind: 'milfa',
        });
      }
      return;
    }

    if (lastPlayerLine && lastPlayerLine.id !== seenPlayerIdRef.current) {
      seenPlayerIdRef.current = lastPlayerLine.id;
      if (visible) {
        showPopup({
          key: `player-${lastPlayerLine.id}`,
          speaker: lastPlayerLine.playerName,
          text: lastPlayerLine.text,
          color: '#ffffff',
          durationMs: lastPlayerLine.durationMs,
          kind: 'player',
        });
      }
    }
  }, [ready, visible, lastPlayerLine, lastBubble]);

  useEffect(() => {
    return () => {
      if (hideTimerRef.current !== null) {
        window.clearTimeout(hideTimerRef.current);
      }
    };
  }, []);

  if (!visible || !popup) return null;

  return (
    <div
      className="pointer-events-none absolute inset-0 mx-auto flex w-full min-w-0 max-w-2xl flex-col items-center justify-center px-4 text-center"
      aria-live="polite"
    >
      <div
        key={popup.key}
        className="animate-float-dissolve flex w-full min-w-0 flex-col items-center gap-2"
        style={{ animationDuration: `${popup.durationMs}ms` }}
      >
        <span
          className="font-pixel pixel-outline text-[10px] uppercase tracking-[0.2em]"
          style={{ color: popup.kind === 'milfa' ? MILFA_PALETTE_HEX : '#d4d4d8' }}
        >
          {popup.speaker}
        </span>
        <p
          className="pixel-outline max-w-full break-words text-xl font-bold leading-snug [overflow-wrap:anywhere] sm:text-2xl"
          style={{ color: popup.color }}
        >
          {popup.kind === 'milfa' ? `«${popup.text}»` : popup.text}
        </p>
      </div>
    </div>
  );
}
