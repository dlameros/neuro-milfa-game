import { useEffect, useRef, useState } from 'react';
import { Emotion } from '../types';

const EMOTION_LIST: Emotion[] = ['neutral', 'blush', 'smug', 'angry'];

const PORTRAIT_SRC: Record<Emotion, string> = {
  neutral: '/character/neutral.jpg',
  blush: '/character/blush.jpg',
  smug: '/character/smug.jpg',
  angry: '/character/angry.jpg',
};

const EMOTION_THEME: Record<
  Emotion,
  {
    aura: string;
    ring: string;
    flash: string;
    corner: string;
    label: string;
    badge: string;
    shadow: string;
  }
> = {
  neutral: {
    aura: 'radial-gradient(circle at 50% 42%, rgba(168, 85, 247, 0.42), rgba(244, 114, 182, 0.24) 44%, transparent 72%)',
    ring: 'from-violet-400/75 via-rose-400/60 to-amber-300/50',
    flash: 'rgba(216, 180, 254, 0.4)',
    corner: 'border-rose-300/55',
    label: 'Спокойна',
    badge: 'text-rose-200/80 border-rose-300/30 bg-black/75',
    shadow: '0 0 32px rgba(168, 85, 247, 0.25), 0 0 18px rgba(244, 114, 182, 0.2)',
  },
  blush: {
    aura: 'radial-gradient(circle at 50% 42%, rgba(251, 113, 133, 0.62), rgba(253, 224, 71, 0.36) 46%, transparent 74%)',
    ring: 'from-amber-300 via-rose-400 to-pink-400',
    flash: 'rgba(251, 113, 133, 0.55)',
    corner: 'border-amber-300/80',
    label: 'Смущена',
    badge: 'text-amber-200 border-amber-300/45 bg-rose-950/80',
    shadow: '0 0 42px rgba(251, 113, 133, 0.38), 0 0 24px rgba(253, 224, 71, 0.24)',
  },
  smug: {
    aura: 'radial-gradient(circle at 50% 42%, rgba(217, 70, 239, 0.58), rgba(245, 158, 11, 0.38) 46%, transparent 74%)',
    ring: 'from-fuchsia-400 via-pink-500 to-amber-400',
    flash: 'rgba(232, 121, 249, 0.5)',
    corner: 'border-fuchsia-400/75',
    label: 'Дразнит',
    badge: 'text-fuchsia-200 border-fuchsia-400/45 bg-fuchsia-950/80',
    shadow: '0 0 42px rgba(217, 70, 239, 0.35), 0 0 24px rgba(245, 158, 11, 0.22)',
  },
  angry: {
    aura: 'radial-gradient(circle at 50% 42%, rgba(239, 68, 68, 0.65), rgba(159, 18, 57, 0.42) 48%, transparent 74%)',
    ring: 'from-red-500 via-rose-600 to-orange-400',
    flash: 'rgba(239, 68, 68, 0.6)',
    corner: 'border-red-500/85',
    label: 'В ярости',
    badge: 'text-red-200 border-red-400/55 bg-red-950/85',
    shadow: '0 0 46px rgba(239, 68, 68, 0.42), 0 0 20px rgba(190, 18, 60, 0.32)',
  },
};

export function NeuroAvatar({
  emotion,
  isThinking,
  shakeKey = 0,
  compact = false,
}: {
  emotion: Emotion;
  isThinking: boolean;
  shakeKey?: number;
  compact?: boolean;
}) {
  const [failedEmotions, setFailedEmotions] = useState<Partial<Record<Emotion, boolean>>>({});
  const [flashTick, setFlashTick] = useState(0);
  const prevEmotionRef = useRef<Emotion>(emotion);
  const stageRef = useRef<HTMLDivElement | null>(null);

  // Preload all 4 portraits so switching expressions is instantaneous with zero flicker.
  useEffect(() => {
    const preloaded = EMOTION_LIST.map((em) => {
      const img = new Image();
      img.src = PORTRAIT_SRC[em];
      return img;
    });
    return () => {
      preloaded.length = 0;
    };
  }, []);

  // Trigger a brief mood flash whenever emotion changes.
  useEffect(() => {
    if (prevEmotionRef.current !== emotion) {
      prevEmotionRef.current = emotion;
      setFlashTick((t) => t + 1);
    }
  }, [emotion]);

  // Trigger crisp hit-shake animation whenever shakeKey updates.
  useEffect(() => {
    if (!shakeKey || !stageRef.current) return;
    const el = stageRef.current;
    el.classList.remove('animate-portrait-shake');
    void el.offsetWidth;
    el.classList.add('animate-portrait-shake');
    const timer = window.setTimeout(() => {
      el.classList.remove('animate-portrait-shake');
    }, 450);
    return () => window.clearTimeout(timer);
  }, [shakeKey]);

  const theme = EMOTION_THEME[emotion];
  const resolvedEmotion: Emotion = failedEmotions[emotion] ? 'neutral' : emotion;
  const imgSrc = PORTRAIT_SRC[resolvedEmotion];

  const handleImgError = () => {
    if (emotion !== 'neutral' && !failedEmotions[emotion]) {
      setFailedEmotions((prev) => ({ ...prev, [emotion]: true }));
    }
  };

  if (compact) {
    return (
      <div
        ref={stageRef}
        className="relative h-10 w-10 shrink-0 select-none"
        title={`НЕЙРО.МИЛФА — ${theme.label}`}
      >
        <div
          className={`absolute -inset-0.5 rounded-full bg-gradient-to-tr ${theme.ring} opacity-75 blur-[4px] transition-all duration-500 ${
            isThinking ? 'animate-boss-thinking' : ''
          }`}
        />
        <div
          className={`relative h-full w-full overflow-hidden rounded-full bg-gradient-to-tr ${theme.ring} p-[1.5px] transition-all duration-500`}
        >
          <div className="relative h-full w-full overflow-hidden rounded-full bg-[#0b0711]">
            <img
              src={imgSrc}
              alt="НЕЙРО.МИЛФА"
              onError={handleImgError}
              draggable={false}
              className="h-full w-full object-cover object-top transition-[filter,transform] duration-300"
            />
            {isThinking && (
              <div className="absolute inset-0 bg-fuchsia-400/15 animate-pulse" />
            )}
          </div>
        </div>
      </div>
    );
  }

  return (
    <div ref={stageRef} className="relative h-40 w-40 shrink-0 select-none sm:h-44 sm:w-44">
      {/* Ambient mood-reactive aura behind the boss */}
      <div
        className={`pointer-events-none absolute -inset-6 rounded-full blur-xl transition-all duration-500 ${
          isThinking ? 'animate-boss-thinking' : 'opacity-90'
        }`}
        style={{ background: theme.aura }}
      />

      {/* Subtle JRPG stage frame */}
      <div
        className="relative h-full w-full overflow-hidden rounded-sm border border-white/15 bg-[#08050d] transition-shadow duration-500"
        style={{ boxShadow: theme.shadow }}
      >
        {/* Inner glowing backdrop gradient */}
        <div
          className="pointer-events-none absolute inset-0 transition-opacity duration-500"
          style={{ background: theme.aura, opacity: isThinking ? 0.85 : 0.55 }}
        />

        {/* Delicate pixel-crisp corner brackets */}
        <span
          className={`pointer-events-none absolute left-1.5 top-1.5 z-20 h-3.5 w-3.5 border-l-2 border-t-2 transition-colors duration-500 ${theme.corner}`}
        />
        <span
          className={`pointer-events-none absolute right-1.5 top-1.5 z-20 h-3.5 w-3.5 border-r-2 border-t-2 transition-colors duration-500 ${theme.corner}`}
        />
        <span
          className={`pointer-events-none absolute bottom-1.5 left-1.5 z-20 h-3.5 w-3.5 border-b-2 border-l-2 transition-colors duration-500 ${theme.corner}`}
        />
        <span
          className={`pointer-events-none absolute bottom-1.5 right-1.5 z-20 h-3.5 w-3.5 border-b-2 border-r-2 transition-colors duration-500 ${theme.corner}`}
        />

        {/* Breathing anime portrait with radial dark vignette mask */}
        <div className="animate-portrait-breathe relative z-10 h-full w-full">
          <img
            src={imgSrc}
            alt="НЕЙРО.МИЛФА"
            onError={handleImgError}
            draggable={false}
            className={`h-full w-full object-cover object-top transition-[filter,transform] duration-500 ${
              isThinking ? 'brightness-110 saturate-110' : 'brightness-100'
            }`}
            style={{
              WebkitMaskImage:
                'radial-gradient(ellipse 84% 88% at 50% 46%, #000 58%, rgba(0,0,0,0.45) 82%, transparent 100%)',
              maskImage:
                'radial-gradient(ellipse 84% 88% at 50% 46%, #000 58%, rgba(0,0,0,0.45) 82%, transparent 100%)',
            }}
          />
        </div>

        {/* Dark plum edge vignette so the portrait melts seamlessly into the stage */}
        <div
          className="pointer-events-none absolute inset-0 z-10"
          style={{
            background:
              'radial-gradient(ellipse 80% 80% at 50% 44%, transparent 48%, rgba(11, 7, 17, 0.58) 80%, rgba(8, 5, 13, 0.94) 100%)',
          }}
        />

        {/* Subtle emotion-change flash overlay */}
        {flashTick > 0 && (
          <div
            key={flashTick}
            className="animate-emotion-flash pointer-events-none absolute inset-0 z-20"
            style={{
              background: `radial-gradient(circle at 50% 45%, ${theme.flash}, transparent 70%)`,
            }}
          />
        )}

        {/* Thinking indicator pill */}
        {isThinking && (
          <div className="absolute right-2.5 top-2.5 z-30 flex items-center gap-1 rounded-sm border border-amber-300/60 bg-black/85 px-2 py-1 shadow-[0_0_12px_rgba(251,191,36,0.35)]">
            <span className="h-1.5 w-1.5 animate-bounce rounded-full bg-amber-300 [animation-delay:0ms]" />
            <span className="h-1.5 w-1.5 animate-bounce rounded-full bg-rose-300 [animation-delay:140ms]" />
            <span className="h-1.5 w-1.5 animate-bounce rounded-full bg-fuchsia-300 [animation-delay:280ms]" />
          </div>
        )}

        {/* Compact mood label chip */}
        <div className="absolute bottom-2 left-1/2 z-30 -translate-x-1/2">
          <span
            className={`font-pixel inline-block whitespace-nowrap rounded-[2px] border px-2 py-0.5 text-[8px] uppercase tracking-wider transition-colors duration-500 ${theme.badge}`}
          >
            {theme.label}
          </span>
        </div>
      </div>
    </div>
  );
}
