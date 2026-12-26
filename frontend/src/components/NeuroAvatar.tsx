import { useEffect, useId, useRef, useState } from 'react';
import { Emotion } from '../types';

const EMOTION_THEME: Record<
  Emotion,
  { border: string; label: string; text: string; flash: string }
> = {
  neutral: {
    border: 'border-white',
    label: 'СПОКОЙНА',
    text: 'text-[#f7f3f2]',
    flash: 'rgba(255, 255, 255, 0.22)',
  },
  blush: {
    border: 'border-[#ff3b6b]',
    label: 'СМУЩЕНА',
    text: 'text-[#ff3b6b]',
    flash: 'rgba(255, 59, 107, 0.3)',
  },
  smug: {
    border: 'border-[#ff3b6b]',
    label: 'ДРАЗНИТ',
    text: 'text-[#ff3b6b]',
    flash: 'rgba(255, 59, 107, 0.24)',
  },
  angry: {
    border: 'border-[#ff3b6b]',
    label: 'В ЯРОСТИ',
    text: 'text-[#ff3b6b]',
    flash: 'rgba(255, 59, 107, 0.38)',
  },
};

const INK = '#000000';
const HAIR = '#111114';
const SKIN = '#f7f3f2';
const WHITE = '#ffffff';
const SHADOW = '#d4cfd0';
const ROSE = '#ff3b6b';

const BACK_HAIR_PATH = `
  M 90 19
  L 96 10 L 101 21
  C 117 21, 131 29, 138 43
  L 146 41 L 140 53
  C 146 65, 149 79, 147 93
  L 154 97 L 144 107
  L 151 121 L 139 125
  L 147 141 L 133 142
  L 141 159 L 122 153
  L 116 167 L 90 160
  L 64 167 L 58 153
  L 39 159 L 47 142
  L 33 141 L 41 125
  L 29 121 L 36 107
  L 26 97 L 33 93
  C 31 79, 34 65, 40 53
  L 34 41 L 42 43
  C 49 29, 63 21, 79 21
  L 84 9 Z
`;

const FACE_PATH = `
  M 58 63
  C 57 77, 57 90, 62 100
  C 67 109, 77 115, 90 119
  C 103 115, 113 109, 118 100
  C 123 90, 123 77, 122 63
  C 120 47, 106 42, 90 42
  C 74 42, 60 47, 58 63 Z
`;

const LEFT_EYE_PATH: Record<Emotion, string> = {
  neutral: 'M 63 83 C 66 78.6, 75.5 78.4, 81.5 82.8 C 78.2 88.2, 67.2 88.6, 63 83 Z',
  blush: 'M 62.5 83.2 C 65 76.2, 76.5 75.8, 82 82.6 C 79.4 90.2, 66.2 90.4, 62.5 83.2 Z',
  smug: 'M 63 83.2 C 67 79.8, 76.5 79.8, 82 83.4 C 78.2 87.6, 67.6 87.6, 63 83.2 Z',
  angry: 'M 63 80.2 C 68.5 79.8, 77.5 81.6, 82.2 84.8 C 77.4 88.6, 66.8 87.8, 63 80.2 Z',
};

const RIGHT_EYE_PATH: Record<Emotion, string> = {
  neutral: 'M 98.5 82.8 C 104.5 78.4, 114 78.6, 117 83 C 112.8 88.6, 101.8 88.2, 98.5 82.8 Z',
  blush: 'M 98 82.6 C 103.5 75.8, 115 76.2, 117.5 83.2 C 113.8 90.4, 100.6 90.2, 98 82.6 Z',
  smug: 'M 98 83.4 C 103.5 79.8, 113 79.8, 117 83.2 C 112.4 87.6, 101.8 87.6, 98 83.4 Z',
  angry: 'M 97.8 84.8 C 102.5 81.6, 111.5 79.8, 117 80.2 C 113.2 87.8, 102.6 88.6, 97.8 84.8 Z',
};

function renderSpark(cx: number, cy: number, r: number, fill: string, stroke?: string) {
  const k = r * 0.28;
  const d = `M ${cx} ${cy - r} L ${cx + k} ${cy - k} L ${cx + r} ${cy} L ${cx + k} ${cy + k} L ${cx} ${cy + r} L ${cx - k} ${cy + k} L ${cx - r} ${cy} L ${cx - k} ${cy - k} Z`;
  return <path d={d} fill={fill} stroke={stroke} strokeWidth={stroke ? 1.4 : 0} />;
}

function EyePair({
  emotion,
  isBlinking,
  isThinking,
  idPrefix,
}: {
  emotion: Emotion;
  isBlinking: boolean;
  isThinking: boolean;
  idPrefix: string;
}) {
  if (isBlinking) {
    const leftLid =
      emotion === 'angry'
        ? 'M 61 81.5 Q 72 86.2 82.5 85.4'
        : emotion === 'smug'
          ? 'M 61 83.6 Q 71.5 86.4 82.2 82.6'
          : 'M 60.5 82.8 Q 72 87.6 82.2 83.2';
    const rightLid =
      emotion === 'angry'
        ? 'M 97.5 85.4 Q 108 86.2 119 81.5'
        : emotion === 'smug'
          ? 'M 97.8 82.6 Q 108.5 86.4 119 83.6'
          : 'M 97.8 83.2 Q 108 87.6 119.5 82.8';
    return (
      <g>
        <path d={leftLid} fill="none" stroke={INK} strokeWidth={3.1} />
        <path d={rightLid} fill="none" stroke={INK} strokeWidth={3.1} />
        <path d="M 60.8 82.6 L 56.8 80.2" fill="none" stroke={INK} strokeWidth={2.2} />
        <path d="M 119.2 82.6 L 123.2 80.2" fill="none" stroke={INK} strokeWidth={2.2} />
        <path d="M 65.5 86.6 L 63.5 88.8" fill="none" stroke={INK} strokeWidth={1.2} />
        <path d="M 114.5 86.6 L 116.5 88.8" fill="none" stroke={INK} strokeWidth={1.2} />
        <path d="M 67.5 79.4 Q 72.5 78.1 77.5 79.2" fill="none" stroke={INK} strokeWidth={1.1} />
        <path d="M 102.5 79.2 Q 107.5 78.1 112.5 79.4" fill="none" stroke={INK} strokeWidth={1.1} />
      </g>
    );
  }

  const leftClipId = `${idPrefix}-eye-l`;
  const rightClipId = `${idPrefix}-eye-r`;
  const irisShiftX = emotion === 'smug' ? -2.8 : isThinking && emotion === 'neutral' ? -1.8 : 0;
  const irisShiftY =
    emotion === 'blush' ? 0.5 : isThinking && emotion === 'neutral' ? -1.2 : 0.2;
  const leftIrisX = 72.5 + irisShiftX;
  const rightIrisX = 107.5 + irisShiftX;
  const irisY = 83 + irisShiftY;
  const irisRx = emotion === 'angry' ? 4.6 : emotion === 'blush' ? 5.6 : 5.2;
  const irisRy = emotion === 'angry' ? 4.7 : emotion === 'blush' ? 6.2 : 5.5;

  const upperWingLeft =
    emotion === 'angry'
      ? 'M 58.2 76.2 L 62.8 80.2 C 68.5 79.4, 77.5 81.4, 82.6 84.8'
      : emotion === 'blush'
        ? 'M 58.2 78.4 L 62.5 82.8 C 65 75.8, 76.5 75.5, 82.4 82.6'
        : emotion === 'smug'
          ? 'M 58.0 78.6 L 63 82.8 C 67.2 79.2, 76.5 79.4, 82.4 83.2'
          : 'M 57.6 77.8 L 62.8 82.6 C 66 78.2, 75.5 78.0, 82.0 82.6';

  const upperWingRight =
    emotion === 'angry'
      ? 'M 121.8 76.2 L 117.2 80.2 C 111.5 79.4, 102.5 81.4, 97.4 84.8'
      : emotion === 'blush'
        ? 'M 121.8 78.4 L 117.5 82.8 C 115 75.8, 103.5 75.5, 97.6 82.6'
        : emotion === 'smug'
          ? 'M 122.0 78.6 L 117 82.8 C 112.8 79.2, 103.5 79.4, 97.6 83.2'
          : 'M 122.4 77.8 L 117.2 82.6 C 114 78.2, 104.5 78.0, 98.0 82.6';

  return (
    <g>
      <defs>
        <clipPath id={leftClipId}>
          <path d={LEFT_EYE_PATH[emotion]} />
        </clipPath>
        <clipPath id={rightClipId}>
          <path d={RIGHT_EYE_PATH[emotion]} />
        </clipPath>
      </defs>

      <path d={LEFT_EYE_PATH[emotion]} fill={WHITE} stroke={INK} strokeWidth={1.6} />
      <path d={RIGHT_EYE_PATH[emotion]} fill={WHITE} stroke={INK} strokeWidth={1.6} />

      {[
        { clipId: leftClipId, cx: leftIrisX, side: -1 },
        { clipId: rightClipId, cx: rightIrisX, side: 1 },
      ].map(({ clipId, cx, side }) => (
        <g key={clipId} clipPath={`url(#${clipId})`}>
          <rect
            x={side === -1 ? 61 : 96}
            y={75}
            width={24}
            height={emotion === 'angry' ? 8.2 : 6.4}
            fill={SHADOW}
          />
          <ellipse cx={cx} cy={irisY} rx={irisRx} ry={irisRy} fill={INK} />
          <ellipse
            cx={cx}
            cy={irisY + (emotion === 'angry' ? 0.5 : 0.8)}
            rx={irisRx - 1.0}
            ry={irisRy - 1.0}
            fill={ROSE}
          />
          {emotion === 'angry' ? (
            <>
              <rect x={cx - 4.8} y={irisY - 5.2} width={9.6} height={3.6} fill={HAIR} />
              <ellipse cx={cx} cy={irisY + 0.4} rx={1.1} ry={2.7} fill={INK} />
              <polygon
                points={`${cx - 2.6},${irisY - 0.5} ${cx - 0.8},${irisY - 0.9} ${cx - 1.3},${irisY + 0.8}`}
                fill={WHITE}
              />
            </>
          ) : (
            <>
              <path
                d={`M ${cx - irisRx} ${irisY - 0.4} A ${irisRx} ${irisRy} 0 0 1 ${cx + irisRx} ${irisY - 0.4} L ${cx + irisRx} ${irisY - 6.2} L ${cx - irisRx} ${irisY - 6.2} Z`}
                fill={HAIR}
              />
              <ellipse
                cx={cx}
                cy={irisY + 0.3}
                rx={emotion === 'blush' ? 2.1 : 1.7}
                ry={emotion === 'blush' ? 2.6 : 2.3}
                fill={INK}
              />
              <ellipse
                cx={cx - 2.0}
                cy={irisY - 1.6}
                rx={emotion === 'blush' ? 1.8 : 1.35}
                ry={emotion === 'blush' ? 1.9 : 1.25}
                transform={`rotate(-18 ${cx - 2.0} ${irisY - 1.6})`}
                fill={WHITE}
              />
              <circle
                cx={cx + 2.0}
                cy={irisY + 2.2}
                r={emotion === 'blush' ? 1.15 : 0.78}
                fill={WHITE}
              />
            </>
          )}
        </g>
      ))}

      <path d={upperWingLeft} fill="none" stroke={INK} strokeWidth={3.3} />
      <path d={upperWingRight} fill="none" stroke={INK} strokeWidth={3.3} />
      <path d="M 60.5 81.4 L 56.6 79.4" fill="none" stroke={INK} strokeWidth={2.0} />
      <path d="M 119.5 81.4 L 123.4 79.4" fill="none" stroke={INK} strokeWidth={2.0} />
      <path d="M 66.2 87.6 Q 73 89.2 78.6 87.4" fill="none" stroke={INK} strokeWidth={1.3} />
      <path d="M 101.4 87.4 Q 107 89.2 113.8 87.6" fill="none" stroke={INK} strokeWidth={1.3} />
      <path d="M 65.2 87.6 L 63.4 89.8" fill="none" stroke={INK} strokeWidth={1.2} />
      <path d="M 114.8 87.6 L 116.6 89.8" fill="none" stroke={INK} strokeWidth={1.2} />
    </g>
  );
}

function Eyebrows({ emotion }: { emotion: Emotion }) {
  if (emotion === 'blush') {
    return (
      <g fill={INK}>
        <path d="M 61 73.2 Q 70.5 68.2 81.2 65.2 L 80.6 68.0 Q 71.2 70.8 61.8 74.8 Z" />
        <path d="M 119 73.2 Q 109.5 68.2 98.8 65.2 L 99.4 68.0 Q 108.8 70.8 118.2 74.8 Z" />
      </g>
    );
  }
  if (emotion === 'smug') {
    return (
      <g fill={INK}>
        <path d="M 60.8 71.0 Q 71.5 71.4 81.8 74.2 L 81.4 76.6 Q 71.2 74.4 61.0 73.2 Z" />
        <path d="M 97.6 66.6 Q 108.5 61.6 119.8 64.6 L 119.0 67.2 Q 108.6 64.8 98.4 69.2 Z" />
      </g>
    );
  }
  if (emotion === 'angry') {
    return (
      <g>
        <g fill={INK}>
          <path d="M 59.8 65.0 Q 72.5 68.2 83.2 74.2 L 81.8 77.0 Q 71.2 71.6 60.4 68.2 Z" />
          <path d="M 120.2 65.0 Q 107.5 68.2 96.8 74.2 L 98.2 77.0 Q 108.8 71.6 119.6 68.2 Z" />
        </g>
        <path d="M 88.2 70.5 L 87.2 75.5" stroke={INK} strokeWidth={1.3} fill="none" />
        <path d="M 91.8 70.5 L 92.8 75.5" stroke={INK} strokeWidth={1.3} fill="none" />
      </g>
    );
  }
  return (
    <g fill={INK}>
      <path d="M 60.8 72.2 Q 70.8 68.6 81.6 69.6 L 81.0 72.0 Q 71.2 71.4 61.2 74.2 Z" />
      <path d="M 98.4 68.6 Q 109.2 64.8 119.6 68.6 L 118.8 71.0 Q 108.8 67.8 99.0 71.0 Z" />
    </g>
  );
}

function Mouth({ emotion, mouthOpen }: { emotion: Emotion; mouthOpen: boolean }) {
  if (mouthOpen) {
    if (emotion === 'blush') {
      return (
        <g>
          <ellipse cx={90} cy={107.2} rx={4.2} ry={3.4} fill={HAIR} stroke={INK} strokeWidth={1.8} />
          <path d="M 86.8 108.2 Q 90 110.2 93.2 108.2" fill={ROSE} />
          <path d="M 87.5 104.7 Q 90 104.1 92.5 104.7" fill="none" stroke={ROSE} strokeWidth={1.1} />
        </g>
      );
    }
    if (emotion === 'smug') {
      return (
        <g>
          <path
            d="M 81.2 106.6 Q 91 104.2 100.6 103.6 C 99.2 110.4, 88.2 112.4, 81.2 106.6 Z"
            fill={HAIR}
            stroke={INK}
            strokeWidth={1.9}
          />
          <path d="M 83.2 106.6 Q 91 104.9 98.6 104.4 L 97.6 107.0 L 84.8 108.0 Z" fill={WHITE} />
          <polygon points="95.4,104.5 97.5,104.4 96.4,107.8" fill={WHITE} stroke={INK} strokeWidth={0.9} />
          <path d="M 86.8 109.2 Q 91.6 107.2 95.8 108.6 Q 91.4 111.0 86.8 109.2 Z" fill={ROSE} />
        </g>
      );
    }
    if (emotion === 'angry') {
      return (
        <g>
          <path
            d="M 81.4 109.4 C 82.8 104.2, 97.2 104.2, 98.6 109.4 C 94.8 111.2, 85.2 111.2, 81.4 109.4 Z"
            fill={HAIR}
            stroke={INK}
            strokeWidth={2.0}
          />
          <path d="M 82.8 106.8 Q 90 105.2 97.2 106.8 L 96.2 108.2 L 83.8 108.2 Z" fill={WHITE} />
          <path d="M 83.5 109.6 L 96.5 109.6 L 95.8 108.6 L 84.2 108.6 Z" fill={WHITE} />
          <path d="M 86.8 106.1 L 86.8 109.9 M 90 105.8 L 90 110.2 M 93.2 106.1 L 93.2 109.9" stroke={INK} strokeWidth={0.9} />
        </g>
      );
    }
    return (
      <g>
        <path
          d="M 82.2 105.8 Q 90 104.6 97.8 105.4 C 96.6 110.6, 84.4 111.2, 82.2 105.8 Z"
          fill={HAIR}
          stroke={INK}
          strokeWidth={1.8}
        />
        <path d="M 84.0 105.9 Q 90 105.1 96.0 105.7 L 95.2 107.2 L 84.8 107.2 Z" fill={WHITE} />
        <path d="M 85.6 108.9 Q 90 107.1 94.2 108.8 Q 90 110.5 85.6 108.9 Z" fill={ROSE} />
      </g>
    );
  }

  if (emotion === 'blush') {
    return (
      <g>
        <ellipse cx={90} cy={108.4} rx={5.2} ry={1.3} fill={ROSE} opacity={0.85} />
        <path d="M 84.6 107.2 Q 87.4 109.2 90 107.8 Q 92.6 109.2 95.4 107.2" fill="none" stroke={INK} strokeWidth={1.9} />
        <circle cx={91.5} cy={108.9} r={0.65} fill={WHITE} />
      </g>
    );
  }
  if (emotion === 'smug') {
    return (
      <g>
        <path d="M 81.8 107.6 Q 90.8 111.4 100.4 104.8 Q 92.6 109.4 81.8 107.6 Z" fill={ROSE} />
        <path d="M 81.4 107.4 Q 91.2 110.2 100.8 104.0" fill="none" stroke={INK} strokeWidth={2.0} />
        <path d="M 100.4 103.0 L 101.6 104.6" fill="none" stroke={INK} strokeWidth={1.3} />
        <polygon points="95.4,106.5 97.6,105.6 96.8,108.8" fill={WHITE} stroke={INK} strokeWidth={0.9} />
      </g>
    );
  }
  if (emotion === 'angry') {
    return (
      <g>
        <path d="M 82.6 109.0 Q 90 105.0 97.4 109.0 Q 90 107.2 82.6 109.0 Z" fill={ROSE} />
        <path d="M 82.2 109.0 Q 90 104.6 97.8 109.0" fill="none" stroke={INK} strokeWidth={2.1} />
        <path d="M 85.4 109.9 Q 90 108.6 94.6 109.9" fill="none" stroke={SHADOW} strokeWidth={1.2} />
      </g>
    );
  }
  return (
    <g>
      <path d="M 83.2 107.5 Q 90 111.0 97.4 106.8 Q 90.6 109.0 83.2 107.5 Z" fill={ROSE} />
      <path d="M 82.6 107.2 Q 90.4 109.4 98.4 105.4" fill="none" stroke={INK} strokeWidth={1.9} />
      <circle cx={90.8} cy={108.6} r={0.65} fill={WHITE} />
    </g>
  );
}

function EmotionVfx({ emotion }: { emotion: Emotion }) {
  if (emotion === 'blush') {
    return (
      <g>
        <g transform="translate(30, 44) rotate(-14)">
          <path
            d="M 0 3.2 C -4.6 -1.4, -10.4 -0.4, -10.4 4.8 C -10.4 9.6, -4.6 12.2, 0 16.4 C 4.6 12.2, 10.4 9.6, 10.4 4.8 C 10.4 -0.4, 4.6 -1.4, 0 3.2 Z"
            fill={ROSE}
            stroke={INK}
            strokeWidth={2.2}
          />
          <path d="M -6.2 4.2 C -6.2 2.4, -4.6 1.8, -3.2 2.4" fill="none" stroke={WHITE} strokeWidth={1.6} />
        </g>
        <g transform="translate(152, 34) rotate(12) scale(0.56)">
          <path
            d="M 0 3.2 C -4.6 -1.4, -10.4 -0.4, -10.4 4.8 C -10.4 9.6, -4.6 12.2, 0 16.4 C 4.6 12.2, 10.4 9.6, 10.4 4.8 C 10.4 -0.4, 4.6 -1.4, 0 3.2 Z"
            fill={ROSE}
            stroke={INK}
            strokeWidth={2.8}
          />
        </g>
      </g>
    );
  }
  if (emotion === 'smug') {
    return (
      <g>
        {renderSpark(150, 44, 10.5, ROSE, INK)}
        {renderSpark(137, 29, 4.5, WHITE)}
        {renderSpark(29, 64, 6.2, WHITE, INK)}
      </g>
    );
  }
  if (emotion === 'angry') {
    return (
      <g transform="translate(138, 42) rotate(10)">
        <path
          d="M -9 -3.5 Q -3.5 -3.5 -3.5 -9 M 9 -3.5 Q 3.5 -3.5 3.5 -9 M -9 3.5 Q -3.5 3.5 -3.5 9 M 9 3.5 Q 3.5 3.5 3.5 9"
          fill="none"
          stroke={INK}
          strokeWidth={5.2}
        />
        <path
          d="M -9 -3.5 Q -3.5 -3.5 -3.5 -9 M 9 -3.5 Q 3.5 -3.5 3.5 -9 M -9 3.5 Q -3.5 3.5 -3.5 9 M 9 3.5 Q 3.5 3.5 3.5 9"
          fill="none"
          stroke={ROSE}
          strokeWidth={2.6}
        />
      </g>
    );
  }
  return (
    <g>
      {renderSpark(150, 42, 7.2, ROSE)}
      {renderSpark(31, 61, 4.6, WHITE)}
    </g>
  );
}

function NeuroSpriteSvg({
  emotion,
  isBlinking,
  isThinking,
  mouthOpen,
  compact,
  idPrefix,
}: {
  emotion: Emotion;
  isBlinking: boolean;
  isThinking: boolean;
  mouthOpen: boolean;
  compact: boolean;
  idPrefix: string;
}) {
  const headTilt =
    emotion === 'smug'
      ? 'rotate(-2.2 90 128)'
      : emotion === 'angry'
        ? 'rotate(1.4 90 128)'
        : emotion === 'blush'
          ? 'rotate(1.8 90 128)'
          : 'rotate(-0.8 90 128)';

  return (
    <svg
      viewBox={compact ? '32 16 116 116' : '0 0 180 180'}
      className="h-full w-full"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-label="НЕЙРО.МИЛФА"
      role="img"
    >
      <rect width="180" height="180" fill={INK} />

      <g className="animate-portrait-breathe">
        <path
          d={BACK_HAIR_PATH}
          fill={HAIR}
          stroke={SKIN}
          strokeWidth={4.2}
          paintOrder="stroke fill"
        />
        <path d={BACK_HAIR_PATH} fill="none" stroke={INK} strokeWidth={1.6} />

        <path
          d="M 48 64 L 41 112 M 40 124 L 48 148 M 132 64 L 139 112 M 140 124 L 132 148"
          fill="none"
          stroke={INK}
          strokeWidth={2.0}
        />

        <path
          d="M 59 74 C 52 94, 49 114, 48 134 L 56 128 L 52 150 L 66 122 C 63 108, 63 92, 65 78 Z"
          fill={ROSE}
          stroke={INK}
          strokeWidth={2.2}
        />
        <path
          d="M 121 76 C 127 96, 130 116, 132 135 L 125 129 L 129 149 L 116 122 C 118 108, 118 93, 115 79 Z"
          fill={ROSE}
          stroke={INK}
          strokeWidth={2.2}
        />
      </g>

      <g>
        <path
          d="M 78 102 L 102 102 L 101 130 C 102 139, 108 144, 122 146 C 139 149, 150 156, 156 171 L 160 184 L 20 184 L 24 171 C 30 156, 41 149, 58 146 C 72 144, 78 139, 79 130 Z"
          fill={SKIN}
          stroke={INK}
          strokeWidth={2.8}
        />

        <path
          d="M 79 108 L 101 108 L 101 124 L 90 130 L 79 124 Z"
          fill={SHADOW}
        />
        <path
          d="M 58 146 C 72 144, 78 139, 79 130 L 82 130 C 81 140, 74 146, 58 148 Z"
          fill={SHADOW}
        />
        <path
          d="M 122 146 C 108 144, 102 139, 101 130 L 98 130 C 99 140, 106 146, 122 148 Z"
          fill={SHADOW}
        />

        <path
          d="M 32 157 C 37 151, 44 148, 52 148"
          fill="none"
          stroke={WHITE}
          strokeWidth={2.2}
        />
        <path
          d="M 148 157 C 143 151, 136 148, 128 148"
          fill="none"
          stroke={WHITE}
          strokeWidth={2.2}
        />

        <path d="M 83 154 C 71 153, 58 150, 44 153" fill="none" stroke={SHADOW} strokeWidth={3.2} />
        <path d="M 97 154 C 109 153, 122 150, 136 153" fill="none" stroke={SHADOW} strokeWidth={3.2} />
        <path d="M 84 152.2 C 72 151.4, 59 148.5, 44 151.6" fill="none" stroke={INK} strokeWidth={2.0} />
        <path d="M 96 152.2 C 108 151.4, 121 148.5, 136 151.6" fill="none" stroke={INK} strokeWidth={2.0} />
        <path d="M 86.5 151.8 Q 90 155 93.5 151.8" fill="none" stroke={INK} strokeWidth={1.6} />

        <path
          d="M 78 128 Q 90 133 102 128 L 102 135 Q 90 140 78 135 Z"
          fill={INK}
          stroke={INK}
          strokeWidth={1.4}
        />
        <path d="M 79 129.4 Q 90 133.8 101 129.4" fill="none" stroke={SKIN} strokeWidth={1.1} />
        <circle cx={82.2} cy={132.4} r={1.25} fill={WHITE} />
        <circle cx={97.8} cy={132.4} r={1.25} fill={WHITE} />
        <circle cx={90} cy={138.2} r={4.8} fill={INK} />
        <circle cx={90} cy={138.2} r={3.1} fill="none" stroke={SKIN} strokeWidth={1.6} />
        <path d="M 90 142.2 L 90 144.6" stroke={SKIN} strokeWidth={1.3} />
        <polygon points="90,143.6 92.6,146.6 90,149.4 87.4,146.6" fill={ROSE} stroke={INK} strokeWidth={1.3} />

        <path
          d="M 48 164 L 62 153 L 69 164 L 54 170 Z"
          fill={WHITE}
          stroke={INK}
          strokeWidth={2.0}
        />
        <path
          d="M 132 164 L 118 153 L 111 164 L 126 170 Z"
          fill={WHITE}
          stroke={INK}
          strokeWidth={2.0}
        />

        <path
          d="M 55 147 L 49.5 163"
          fill="none"
          stroke={INK}
          strokeWidth={4.2}
        />
        <path
          d="M 55 147 L 49.5 163"
          fill="none"
          stroke={HAIR}
          strokeWidth={2.2}
        />
        <circle cx={51.8} cy={156} r={2.2} fill={INK} stroke={SKIN} strokeWidth={1.1} />

        <path
          d="M 18 184 L 22 169 C 33 162, 52 159, 68 160 Q 90 163 112 160 C 128 159, 147 162, 158 169 L 162 184 Z"
          fill={HAIR}
          stroke={SKIN}
          strokeWidth={3.6}
          paintOrder="stroke fill"
        />
        <path
          d="M 22 169 C 33 162, 52 159, 68 160 Q 90 163 112 160 C 128 159, 147 162, 158 169"
          fill="none"
          stroke={INK}
          strokeWidth={2.6}
        />
        <path
          d="M 26 175 C 46 167, 70 168, 90 169 C 110 168, 134 167, 154 175"
          fill="none"
          stroke={INK}
          strokeWidth={2.2}
        />
        <path
          d="M 42 166 L 40 182 M 58 168 L 57 182 M 74 169 L 74 182 M 106 169 L 106 182 M 122 168 L 123 182 M 138 166 L 140 182"
          fill="none"
          stroke={INK}
          strokeWidth={1.8}
        />
        <path
          d="M 30 166 C 40 162, 50 161, 60 161"
          fill="none"
          stroke={SKIN}
          strokeWidth={1.4}
        />
        <path
          d="M 120 161 C 130 161, 140 162, 150 166"
          fill="none"
          stroke={SKIN}
          strokeWidth={1.4}
        />

        <g transform="translate(124, 169) rotate(-18)">
          <rect x={-7} y={-2.2} width={14} height={4.4} rx={2.2} fill="none" stroke={ROSE} strokeWidth={1.7} />
          <circle cx={-5.8} cy={0} r={1.3} fill={WHITE} />
        </g>
        <path d="M 90 162 L 90 180" fill="none" stroke={INK} strokeWidth={2.4} />
        <circle cx={90} cy={170.5} r={2.8} fill={ROSE} stroke={INK} strokeWidth={1.2} />
      </g>

      <g className="animate-portrait-breathe">
        <g transform={headTilt}>
          <g transform={mouthOpen ? 'translate(0, 1.2)' : undefined}>
            <path
              d="M 55 82 C 51 82, 50.5 91, 54 96 C 55.5 98, 57.5 98, 58.5 96"
              fill={SKIN}
              stroke={INK}
              strokeWidth={2.2}
            />
            <path
              d="M 125 82 C 129 82, 129.5 91, 126 96 C 124.5 98, 122.5 98, 121.5 96"
              fill={SKIN}
              stroke={INK}
              strokeWidth={2.2}
            />

            <path d={FACE_PATH} fill={SKIN} stroke={INK} strokeWidth={2.6} />

            <path
              d="M 60 54 C 78 48, 102 48, 120 54 L 122 65 C 106 59, 94 58, 89 67 C 82 59, 70 60, 58 65 Z"
              fill={SHADOW}
            />
            <path
              d="M 118 68 C 118 82, 117 94, 112 103 C 106 111, 98 115, 91 118.5 C 103 115, 113 109, 118 100 C 122.5 91, 122.5 78, 121.5 67 Z"
              fill={SHADOW}
            />

            {emotion === 'angry' && (
              <g opacity={0.34}>
                <path
                  d="M 60 52 C 78 46, 102 46, 120 52 L 121 72 C 108 68, 72 68, 59 72 Z"
                  fill={HAIR}
                />
                <path
                  d="M 65 54 L 65 69 M 72 52 L 72 70 M 79 51 L 79 69 M 86 50 L 86 70 M 93 50 L 93 70 M 100 51 L 100 69 M 107 52 L 107 70 M 114 54 L 114 69"
                  stroke={INK}
                  strokeWidth={1.3}
                />
              </g>
            )}

            {emotion === 'blush' && (
              <g>
                <ellipse cx={69} cy={95.5} rx={7.8} ry={3.8} fill={ROSE} opacity={0.22} />
                <ellipse cx={111} cy={95.5} rx={7.8} ry={3.8} fill={ROSE} opacity={0.22} />
                <path
                  d="M 62.5 98.2 L 66.2 92.8 M 66.5 98.4 L 70.2 92.8 M 70.5 98.4 L 74.2 92.8 M 74.5 98.0 L 77.6 93.4"
                  stroke={ROSE}
                  strokeWidth={1.7}
                />
                <path
                  d="M 102.6 98.0 L 105.8 93.4 M 106.2 98.4 L 109.9 92.8 M 110.2 98.4 L 113.9 92.8 M 114.2 98.2 L 117.6 92.8"
                  stroke={ROSE}
                  strokeWidth={1.7}
                />
              </g>
            )}

            <EyePair
              emotion={emotion}
              isBlinking={isBlinking}
              isThinking={isThinking}
              idPrefix={idPrefix}
            />
            <Eyebrows emotion={emotion} />

            <polygon points="89.4,88.6 87.2,97.2 90.6,96.4" fill={SHADOW} />
            <path
              d="M 89.2 91.5 L 87.6 97.4 Q 89.8 98.6 91.8 97.4"
              fill="none"
              stroke={INK}
              strokeWidth={1.5}
            />

            <circle cx={113.5} cy={95.8} r={1.25} fill={INK} />

            <Mouth emotion={emotion} mouthOpen={mouthOpen} />

            <path
              d="M 52 56 C 43 74, 39 101, 41 131 L 49 121 L 47 146 L 56 122 C 50 108, 51 87, 57 68 Z"
              fill={HAIR}
              stroke={INK}
              strokeWidth={2.5}
            />
            <path
              d="M 128 56 C 137 74, 141 101, 139 131 L 131 121 L 133 146 L 124 122 C 130 108, 129 87, 123 68 Z"
              fill={HAIR}
              stroke={INK}
              strokeWidth={2.5}
            />

            <path
              d="M 56.5 72 L 50.5 103 L 53.5 103 L 57.2 84 Z"
              fill={ROSE}
            />

            <g>
              <line x1={55} y1={98} x2={55} y2={108.5} stroke={SKIN} strokeWidth={1.5} />
              <circle cx={55} cy={97.5} r={1.8} fill={WHITE} stroke={INK} strokeWidth={1.1} />
              <path
                d="M 55 110 C 52.8 107.6, 49.8 108.2, 49.8 110.8 C 49.8 113.4, 52.8 114.6, 55 116.8 C 57.2 114.6, 60.2 113.4, 60.2 110.8 C 60.2 108.2, 57.2 107.6, 55 110 Z"
                fill={ROSE}
                stroke={INK}
                strokeWidth={1.5}
              />
              <circle cx={53.2} cy={110.5} r={0.8} fill={WHITE} />
            </g>
            <g>
              <line x1={125} y1={98} x2={125} y2={108.5} stroke={SKIN} strokeWidth={1.5} />
              <circle cx={125} cy={97.5} r={1.8} fill={WHITE} stroke={INK} strokeWidth={1.1} />
              <path
                d="M 125 110 C 122.8 107.6, 119.8 108.2, 119.8 110.8 C 119.8 113.4, 122.8 114.6, 125 116.8 C 127.2 114.6, 130.2 113.4, 130.2 110.8 C 130.2 108.2, 127.2 107.6, 125 110 Z"
                fill={ROSE}
                stroke={INK}
                strokeWidth={1.5}
              />
              <circle cx={123.2} cy={110.5} r={0.8} fill={WHITE} />
            </g>

            <path
              d={`
                M 45 60
                C 47 36, 64 21, 90 21
                C 116 21, 133 36, 135 60
                L 128 73 L 124 56
                C 122 68, 125 80, 122 92
                L 118 65
                C 112 58, 103 54, 94 53
                L 89.5 75
                L 84 52
                C 75 54, 67 59, 62 67
                L 59 55
                C 56 65, 55 75, 52 84 Z
              `}
              fill={HAIR}
              stroke={INK}
              strokeWidth={2.6}
            />

            <path
              d="M 55 56 C 56 46, 66 36, 76 32 L 73 48 C 66 52, 60 56, 55 56 Z"
              fill={HAIR}
            />
            <path
              d="M 79 26 L 86 48 M 101 26 L 96 47 M 114 31 L 113 51 M 64 31 L 66 49"
              fill="none"
              stroke={INK}
              strokeWidth={2.0}
            />

            <path
              d="M 96 33 C 110 37, 122 48, 126 64 L 123 86 C 119 71, 114 58, 100 50 Z"
              fill={HAIR}
              stroke={INK}
              strokeWidth={2.1}
            />

            <path
              d="M 53 45 L 67 39 L 65 44 L 74 42 L 70 48 L 51 50 Z"
              fill={WHITE}
            />
            <path
              d="M 80 39 L 97 38 L 93 44 L 84 44 Z"
              fill={SKIN}
            />
            <path
              d="M 103 39 L 119 42 L 128 49 L 115 47 L 104 44 Z"
              fill={WHITE}
            />
            <path
              d="M 121 56 L 126 66 L 123 71 L 119 61 Z"
              fill={ROSE}
            />
          </g>
        </g>
      </g>

      {!compact && <EmotionVfx emotion={emotion} />}
    </svg>
  );
}

export function NeuroAvatar({
  emotion,
  isThinking,
  isTalking = false,
  shakeKey = 0,
  compact = false,
}: {
  emotion: Emotion;
  isThinking: boolean;
  isTalking?: boolean;
  shakeKey?: number;
  compact?: boolean;
}) {
  const rawId = useId();
  const idPrefix = rawId.replace(/[^a-zA-Z0-9_-]/g, '');

  const [flashTick, setFlashTick] = useState(0);
  const [isBlinking, setIsBlinking] = useState(false);
  const [talkFrame, setTalkFrame] = useState(false);
  const prevEmotionRef = useRef<Emotion>(emotion);
  const stageRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    let blinkTimeout: number | undefined;
    let openTimeout: number | undefined;
    let cancelled = false;

    const scheduleBlink = () => {
      const delay = 2600 + Math.random() * 2200;
      blinkTimeout = window.setTimeout(() => {
        if (cancelled) return;
        setIsBlinking(true);
        openTimeout = window.setTimeout(() => {
          if (cancelled) return;
          setIsBlinking(false);
          scheduleBlink();
        }, 130);
      }, delay);
    };

    scheduleBlink();
    return () => {
      cancelled = true;
      if (blinkTimeout !== undefined) window.clearTimeout(blinkTimeout);
      if (openTimeout !== undefined) window.clearTimeout(openTimeout);
    };
  }, []);

  useEffect(() => {
    if (!isTalking) {
      setTalkFrame(false);
      return;
    }
    setTalkFrame(true);
    const interval = window.setInterval(() => {
      setTalkFrame((open) => !open);
    }, 110);
    return () => window.clearInterval(interval);
  }, [isTalking]);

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
  const mouthOpen = isTalking && talkFrame;

  if (compact) {
    return (
      <div
        ref={stageRef}
        className={`relative h-9 w-9 shrink-0 select-none overflow-hidden border bg-black ${theme.border}`}
        title={`НЕЙРО.МИЛФА — ${theme.label}`}
      >
        <div className={isThinking ? 'h-full w-full opacity-85' : 'h-full w-full'}>
          <NeuroSpriteSvg
            emotion={emotion}
            isBlinking={isBlinking}
            isThinking={isThinking}
            mouthOpen={mouthOpen}
            compact
            idPrefix={idPrefix}
          />
        </div>
      </div>
    );
  }

  return (
    <div className="flex shrink-0 select-none flex-col items-center gap-1.5">
      <div
        ref={stageRef}
        className={`relative h-40 w-40 overflow-hidden border-[3px] bg-black transition-colors duration-200 sm:h-[164px] sm:w-[164px] ${theme.border}`}
      >
        <div
          className={`h-full w-full transition-opacity duration-200 ${
            isThinking ? 'opacity-90' : 'opacity-100'
          }`}
        >
          <NeuroSpriteSvg
            emotion={emotion}
            isBlinking={isBlinking}
            isThinking={isThinking}
            mouthOpen={mouthOpen}
            compact={false}
            idPrefix={idPrefix}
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
