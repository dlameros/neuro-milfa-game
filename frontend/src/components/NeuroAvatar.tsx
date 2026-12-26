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
  { border: string; label: string; text: string; flash: string }
> = {
  neutral: {
    border: 'border-white',
    label: 'Спокойна',
    text: 'text-zinc-400',
    flash: 'rgba(255, 255, 255, 0.25)',
  },
  blush: {
    border: 'border-rose-400',
    label: 'Смущена',
    text: 'text-rose-300',
    flash: 'rgba(251, 113, 133, 0.35)',
  },
  smug: {
    border: 'border-fuchsia-400',
    label: 'Дразнит',
    text: 'text-fuchsia-300',
    flash: 'rgba(232, 121, 249, 0.3)',
  },
  angry: {
    border: 'border-red-500',
    label: 'В ярости',
    text: 'text-red-400',
    flash: 'rgba(239, 68, 68, 0.38)',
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

  useEffect(() => {
    if (prevEmotionRef.current !== emotion) {
      prevEmotionRef.current = emotion;
      setFlashTick((t) => t + 1);
    }
  }, [emotion]);

  useEffect(() => {
    if (!shakeKey || !stageRef.current) return;
    const el = stageRef.current;
    el.classList.remove('animate-portrait-shake');
    void el.offsetWidth;
    el.classList.add('animate-portrait-shake');
    const timer = window.setTimeout(() => {
      el.classList.remove('animate-portrait-shake');
    }, 380);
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
        className={`relative h-9 w-9 shrink-0 select-none overflow-hidden border bg-black ${theme.border}`}
        title={`НЕЙРО.МИЛФА — ${theme.label}`}
      >
        <img
          src={imgSrc}
          alt="НЕЙРО.МИЛФА"
          onError={handleImgError}
          draggable={false}
          className={`h-full w-full object-cover object-top ${isThinking ? 'opacity-80' : ''}`}
        />
      </div>
    );
  }

  return (
    <div className="flex shrink-0 select-none flex-col items-center gap-1.5">
      <div
        ref={stageRef}
        className={`relative h-36 w-36 overflow-hidden border-[3px] bg-black transition-colors duration-300 sm:h-[152px] sm:w-[152px] ${theme.border}`}
      >
        <div className="animate-portrait-breathe relative h-full w-full">
          <img
            src={imgSrc}
            alt="НЕЙРО.МИЛФА"
            onError={handleImgError}
            draggable={false}
            className={`h-full w-full object-cover object-top transition-opacity duration-200 ${
              isThinking ? 'opacity-85' : 'opacity-100'
            }`}
          />
        </div>

        {flashTick > 0 && (
          <div
            key={flashTick}
            className="animate-emotion-flash pointer-events-none absolute inset-0"
            style={{ backgroundColor: theme.flash }}
          />
        )}
      </div>

      <span className={`font-pixel text-[10px] uppercase tracking-[0.12em] ${theme.text}`}>
        {isThinking ? '···' : theme.label}
      </span>
    </div>
  );
}
