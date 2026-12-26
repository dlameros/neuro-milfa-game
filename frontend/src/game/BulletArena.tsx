import { useEffect, useRef } from 'react';
import { ActiveWave, HeartPos, PlayerId, PlayerState } from '../types';
import { sound } from './sound';

const LOGICAL_W = 480;
const LOGICAL_H = 216;
const HEART_RADIUS = 6;
const GRAZE_RADIUS = 23;
const PLAYER_SPEED = 205;
const FOCUS_SPEED = 110;
const IFRAME_MS = 850;

// Strict Helltaker x Hello Charlotte x Undertale/Deltarune palette
const COL_BG = '#000000';
const COL_GRID = '#18181b';
const COL_WHITE = '#ffffff';
const COL_ACCENT = '#ff3b6b';
const COL_MUTED = '#71717a';
const COL_GHOST = '#a1a1aa';
const COL_TP = '#facc15';

type PatternKey =
  | 'love_letters'
  | 'kiss_marks'
  | 'cupid_arrows'
  | 'heartbeat_wave'
  | 'champagne_rain'
  | 'eyelash_sweep'
  | 'red_flags'
  | 'ring_spiral'
  | 'gaze_beams';

interface BulletArenaProps {
  wave: ActiveWave;
  currentPlayerId: PlayerId;
  players: Record<PlayerId, PlayerState>;
  heartsRef: React.MutableRefObject<Partial<Record<PlayerId, HeartPos>>>;
  onMove: (x: number, y: number) => void;
  onGraze: () => void;
  onHit: (damage: number) => void;
}

type BulletKind =
  | 'envelope'
  | 'paper_note'
  | 'kiss_shard'
  | 'arrow'
  | 'bubble'
  | 'droplet'
  | 'red_flag'
  | 'diamond'
  | 'spark';

interface Bullet {
  x: number;
  y: number;
  prevX: number;
  prevY: number;
  vx: number;
  vy: number;
  r: number;
  kind: BulletKind;
  accent: boolean;
  angle: number;
  spin: number;
  damage: number;
  grazed: boolean;
  age: number;
  // Pattern-specific metadata
  targetX?: number;
  targetY?: number;
  burstAfter?: number;
  baseX?: number;
  popY?: number;
  wobblePhase?: number;
  wobbleAmp?: number;
  wobbleFreq?: number;
  poleLen?: number;
  flagDir?: 1 | -1;
  turnRate?: number;
  turnDuration?: number;
}

interface ArrowTelegraph {
  ox: number;
  oy: number;
  edgeX: number;
  edgeY: number;
  angle: number;
  timer: number;
  maxTimer: number;
  speed: number;
}

interface KissMark {
  x: number;
  y: number;
  angle: number;
  phase: 'telegraph' | 'stamp';
  timer: number;
  maxTimer: number;
  burstDone: boolean;
  grazed: boolean;
  shardSpeed: number;
}

interface LashTelegraph {
  y: number;
  dir: 1 | -1;
  halfH: number;
  timer: number;
  maxTimer: number;
  speed: number;
  vy: number;
}

interface EyelashArc {
  x: number;
  y: number;
  vx: number;
  vy: number;
  dir: 1 | -1;
  halfH: number;
  curveBack: number;
  curveBulge: number;
  damage: number;
  grazed: boolean;
}

interface EcgPoint {
  dx: number;
  dy: number;
  spike: boolean;
}

interface EcgChunk {
  x: number;
  y: number;
  vx: number;
  width: number;
  isGap: boolean;
  points: EcgPoint[];
  damage: number;
  grazed: boolean;
  hasWarningTick?: 'up' | 'down' | null;
}

interface SpiralAnchor {
  x: number;
  y: number;
  phase: 'telegraph' | 'burst';
  timer: number;
  maxTimer: number;
  wavesLeft: number;
  nextWaveTimer: number;
  baseAngle: number;
  spinDir: 1 | -1;
  count: number;
  speed: number;
}

interface GazeBeam {
  orientation: 'horizontal' | 'vertical';
  fromSide: 'top' | 'bottom' | 'left' | 'right';
  x: number;
  y: number;
  w: number;
  h: number;
  phase: 'telegraph' | 'active' | 'retract';
  timer: number;
  maxTimer: number;
  damage: number;
  grazed: boolean;
  shook: boolean;
}

interface LaneSparkSpec {
  orientation: 'horizontal' | 'vertical';
  safeStart: number;
  safeEnd: number;
  remaining: number;
  timer: number;
  dir: 1 | -1;
}

interface Particle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  life: number;
  maxLife: number;
  color: string;
  size: number;
}

interface FloatingText {
  x: number;
  y: number;
  text: string;
  color: string;
  life: number;
}

function mulberry32(seed: number) {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function normalizePattern(raw: string): PatternKey {
  switch (raw) {
    case 'love_letters':
    case 'kiss_marks':
    case 'cupid_arrows':
    case 'heartbeat_wave':
    case 'champagne_rain':
    case 'eyelash_sweep':
    case 'red_flags':
    case 'ring_spiral':
    case 'gaze_beams':
      return raw;
    case 'hearts':
      return 'love_letters';
    case 'needles':
      return 'cupid_arrows';
    case 'storm':
      return 'ring_spiral';
    case 'bubbles':
      return 'champagne_rain';
    default:
      return 'love_letters';
  }
}

function clamp(v: number, lo: number, hi: number): number {
  return Math.max(lo, Math.min(hi, v));
}

function pointToSegmentDist(px: number, py: number, x1: number, y1: number, x2: number, y2: number): number {
  const dx = x2 - x1;
  const dy = y2 - y1;
  const lenSq = dx * dx + dy * dy;
  if (lenSq < 1e-6) return Math.hypot(px - x1, py - y1);
  const t = clamp(((px - x1) * dx + (py - y1) * dy) / lenSq, 0, 1);
  return Math.hypot(px - (x1 + t * dx), py - (y1 + t * dy));
}

function pointToRectDist(px: number, py: number, rx: number, ry: number, rw: number, rh: number): number {
  const cx = clamp(px, rx, rx + rw);
  const cy = clamp(py, ry, ry + rh);
  return Math.hypot(px - cx, py - cy);
}

function drawHeartPath(ctx: CanvasRenderingContext2D, s: number) {
  ctx.beginPath();
  ctx.moveTo(0, s * 0.48);
  ctx.bezierCurveTo(-s * 1.12, -s * 0.18, -s * 0.9, -s * 1.12, 0, -s * 0.34);
  ctx.bezierCurveTo(s * 0.9, -s * 1.12, s * 1.12, -s * 0.18, 0, s * 0.48);
  ctx.closePath();
}

function drawHeartShape(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  size: number,
  fill: string,
  stroke?: string,
  strokeWidth = 1.4,
) {
  ctx.save();
  ctx.translate(x, y);
  drawHeartPath(ctx, size);
  ctx.fillStyle = fill;
  ctx.fill();
  if (stroke) {
    ctx.strokeStyle = stroke;
    ctx.lineWidth = strokeWidth;
    ctx.lineJoin = 'round';
    ctx.stroke();
  }
  ctx.restore();
}

function drawEnvelope(ctx: CanvasRenderingContext2D, b: Bullet, blinkSeal: boolean, burstProgress: number) {
  ctx.save();
  ctx.translate(b.x, b.y);
  ctx.rotate(b.angle);

  if (burstProgress > 0) {
    ctx.save();
    ctx.strokeStyle = COL_MUTED;
    ctx.lineWidth = 1;
    ctx.setLineDash([3, 3]);
    ctx.beginPath();
    ctx.arc(0, 0, 12 + burstProgress * 10, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
  }

  const hw = 10.5;
  const hh = 7;
  // Crisp white body with bold ink border
  ctx.fillStyle = COL_WHITE;
  ctx.strokeStyle = COL_BG;
  ctx.lineWidth = 2.6;
  ctx.fillRect(-hw, -hh, hw * 2, hh * 2);
  ctx.strokeRect(-hw - 0.5, -hh - 0.5, hw * 2 + 1, hh * 2 + 1);

  ctx.fillStyle = COL_WHITE;
  ctx.fillRect(-hw, -hh, hw * 2, hh * 2);

  // Subtle side folds
  ctx.strokeStyle = COL_MUTED;
  ctx.lineWidth = 0.9;
  ctx.beginPath();
  ctx.moveTo(-hw, hh);
  ctx.lineTo(-2, 0.5);
  ctx.moveTo(hw, hh);
  ctx.lineTo(2, 0.5);
  ctx.stroke();

  // Sharp V-flap
  ctx.strokeStyle = COL_BG;
  ctx.lineWidth = 1.3;
  ctx.beginPath();
  ctx.moveTo(-hw, -hh);
  ctx.lineTo(0, 1.5);
  ctx.lineTo(hw, -hh);
  ctx.stroke();

  // Heart wax seal
  drawHeartShape(ctx, 0, 1.8, 3.8, blinkSeal ? COL_WHITE : COL_ACCENT, COL_BG, 0.9);
  ctx.restore();
}

function drawPaperNote(ctx: CanvasRenderingContext2D, b: Bullet) {
  ctx.save();
  ctx.translate(b.x, b.y);
  ctx.rotate(b.angle);
  const hw = 4.5;
  const hh = 5.5;
  ctx.fillStyle = COL_WHITE;
  ctx.strokeStyle = COL_BG;
  ctx.lineWidth = 1.5;
  ctx.fillRect(-hw, -hh, hw * 2, hh * 2);
  ctx.strokeRect(-hw, -hh, hw * 2, hh * 2);
  ctx.strokeStyle = b.accent ? COL_ACCENT : COL_MUTED;
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(-2.5, -2.2);
  ctx.lineTo(2.5, -2.2);
  ctx.moveTo(-2.5, 0.4);
  ctx.lineTo(1.8, 0.4);
  ctx.moveTo(-2.5, 3);
  ctx.lineTo(2.2, 3);
  ctx.stroke();
  ctx.restore();
}

function drawKissMark(ctx: CanvasRenderingContext2D, x: number, y: number, angle: number, scale: number, alpha: number) {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(angle);
  ctx.scale(scale, scale);
  ctx.globalAlpha = alpha;

  // Bold outer silhouette casing
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';

  // Upper Cupid's bow lip
  ctx.fillStyle = COL_ACCENT;
  ctx.strokeStyle = COL_BG;
  ctx.lineWidth = 1.6;
  ctx.beginPath();
  ctx.moveTo(-14, 0);
  ctx.bezierCurveTo(-11, -7.5, -4.5, -10.5, 0, -5);
  ctx.bezierCurveTo(4.5, -10.5, 11, -7.5, 14, 0);
  ctx.quadraticCurveTo(6, -1.6, 0, -0.5);
  ctx.quadraticCurveTo(-6, -1.6, -14, 0);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  // Plump lower lip
  ctx.beginPath();
  ctx.moveTo(-13.5, 1.5);
  ctx.quadraticCurveTo(-5, 0.2, 0, 1.2);
  ctx.quadraticCurveTo(5, 0.2, 13.5, 1.5);
  ctx.bezierCurveTo(9, 10.5, -9, 10.5, -13.5, 1.5);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  // Sharp negative-space lip parting line
  ctx.strokeStyle = COL_BG;
  ctx.lineWidth = 1.8;
  ctx.beginPath();
  ctx.moveTo(-12.5, 0.8);
  ctx.quadraticCurveTo(0, 0, 12.5, 0.8);
  ctx.stroke();

  // Crisp tiny white gloss glint
  ctx.strokeStyle = COL_WHITE;
  ctx.lineWidth = 1.4;
  ctx.beginPath();
  ctx.moveTo(-5.5, 5.2);
  ctx.quadraticCurveTo(-1.5, 6.9, 2.8, 5.6);
  ctx.stroke();

  ctx.restore();
}

function drawFourPointShard(ctx: CanvasRenderingContext2D, x: number, y: number, r: number, angle: number, fill: string) {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(angle);
  ctx.fillStyle = fill;
  ctx.strokeStyle = COL_BG;
  ctx.lineWidth = 1.4;
  ctx.beginPath();
  ctx.moveTo(r * 1.45, 0);
  ctx.lineTo(r * 0.32, r * 0.32);
  ctx.lineTo(0, r * 1.15);
  ctx.lineTo(-r * 0.32, r * 0.32);
  ctx.lineTo(-r * 1.45, 0);
  ctx.lineTo(-r * 0.32, -r * 0.32);
  ctx.lineTo(0, -r * 1.15);
  ctx.lineTo(r * 0.32, -r * 0.32);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
  ctx.restore();
}

function drawCupidArrow(ctx: CanvasRenderingContext2D, b: Bullet) {
  ctx.save();
  ctx.translate(b.x, b.y);
  ctx.rotate(b.angle);

  // Dark ink casing behind shaft
  ctx.strokeStyle = COL_BG;
  ctx.lineWidth = 4.6;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(-16, 0);
  ctx.lineTo(9, 0);
  ctx.stroke();

  // Sleek white arrow shaft
  ctx.strokeStyle = COL_WHITE;
  ctx.lineWidth = 2.4;
  ctx.beginPath();
  ctx.moveTo(-16, 0);
  ctx.lineTo(9, 0);
  ctx.stroke();

  // Accent fletching feathers
  ctx.fillStyle = COL_ACCENT;
  ctx.strokeStyle = COL_BG;
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(-10, 0);
  ctx.lineTo(-17, -5.5);
  ctx.lineTo(-19.5, -5.5);
  ctx.lineTo(-14.5, 0);
  ctx.lineTo(-19.5, 5.5);
  ctx.lineTo(-17, 5.5);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  // Heart arrowhead pointing forward (+X)
  ctx.save();
  ctx.translate(10.5, 0);
  ctx.rotate(Math.PI / 2);
  drawHeartShape(ctx, 0, -0.5, 5.8, COL_ACCENT, COL_BG, 1.1);
  // Crisp white tip glint
  ctx.fillStyle = COL_WHITE;
  ctx.beginPath();
  ctx.arc(-1.8, -1.8, 1.1, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  ctx.restore();
}

function drawRedFlag(ctx: CanvasRenderingContext2D, b: Bullet) {
  const poleLen = b.poleLen ?? 32;
  const dir = b.flagDir ?? 1;
  const flutter = Math.sin(b.age * 11 + (b.wobblePhase ?? 0)) * 2.2;

  ctx.save();
  ctx.translate(b.x, b.y);
  ctx.rotate(b.angle);

  // Pole (ink outline + crisp white shaft)
  ctx.lineCap = 'round';
  ctx.strokeStyle = COL_BG;
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.moveTo(0, -poleLen * 0.5);
  ctx.lineTo(0, poleLen * 0.5);
  ctx.stroke();

  ctx.strokeStyle = COL_WHITE;
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(0, -poleLen * 0.5);
  ctx.lineTo(0, poleLen * 0.5);
  ctx.stroke();

  // Triangular #ff3b6b warning flag
  ctx.fillStyle = COL_ACCENT;
  ctx.strokeStyle = COL_WHITE;
  ctx.lineWidth = 1.4;
  ctx.lineJoin = 'miter';
  ctx.beginPath();
  ctx.moveTo(dir * 0.5, -poleLen * 0.48);
  ctx.lineTo(dir * 21, -poleLen * 0.16 + flutter);
  ctx.lineTo(dir * 0.5, poleLen * 0.14);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  // Tiny crisp exclamation mark on the pennant
  ctx.fillStyle = COL_BG;
  ctx.fillRect(dir * 6 - 0.9, -poleLen * 0.31, 1.8, 5.2);
  ctx.fillRect(dir * 6 - 0.9, -poleLen * 0.08, 1.8, 1.8);

  // Top finial cap
  ctx.fillStyle = COL_WHITE;
  ctx.strokeStyle = COL_BG;
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.arc(0, -poleLen * 0.5, 2.3, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

  ctx.restore();
}

function drawEyelashArc(ctx: CanvasRenderingContext2D, lash: EyelashArc) {
  const { x, y, dir, halfH, curveBack, curveBulge } = lash;
  const p0x = x - dir * curveBack;
  const p0y = y - halfH;
  const p1x = x + dir * curveBulge;
  const p1y = y;
  const p2x = x - dir * curveBack;
  const p2y = y + halfH;

  const innerBulge = curveBulge - 12;

  ctx.save();
  // Stylish razor-sharp crescent body
  ctx.fillStyle = COL_WHITE;
  ctx.strokeStyle = COL_BG;
  ctx.lineWidth = 2;
  ctx.lineJoin = 'round';
  ctx.beginPath();
  ctx.moveTo(p0x, p0y);
  ctx.quadraticCurveTo(p1x, p1y, p2x, p2y);
  ctx.quadraticCurveTo(x + dir * innerBulge, y, p0x, p0y);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  // Signature #ff3b6b leading edge accent stroke
  ctx.strokeStyle = COL_ACCENT;
  ctx.lineWidth = 2.4;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(p0x + dir * 2, p0y + 6);
  ctx.quadraticCurveTo(p1x - dir * 1, p1y, p2x + dir * 2, p2y - 6);
  ctx.stroke();

  // Three sharp sweeping eyelash flicks off the convex arc
  ctx.strokeStyle = COL_WHITE;
  ctx.lineWidth = 1.9;
  for (const t of [0.22, 0.5, 0.78]) {
    const mt = 1 - t;
    const ax = mt * mt * p0x + 2 * mt * t * p1x + t * t * p2x;
    const ay = mt * mt * p0y + 2 * mt * t * p1y + t * t * p2y;
    const flickY = (t - 0.5) * 14;
    ctx.beginPath();
    ctx.moveTo(ax, ay);
    ctx.quadraticCurveTo(ax + dir * 6, ay + flickY * 0.4, ax + dir * 11, ay + flickY);
    ctx.stroke();
  }

  ctx.restore();
}

function drawEyeGlare(ctx: CanvasRenderingContext2D, x: number, y: number, vertical: boolean) {
  ctx.save();
  ctx.translate(x, y);
  if (vertical) ctx.rotate(Math.PI / 2);

  // Almond eye sclera
  ctx.fillStyle = COL_BG;
  ctx.strokeStyle = COL_WHITE;
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(-16, 0);
  ctx.quadraticCurveTo(0, -10.5, 16, 0);
  ctx.quadraticCurveTo(0, 10.5, -16, 0);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  // Crisp #ff3b6b iris & slit pupil
  ctx.fillStyle = COL_ACCENT;
  ctx.beginPath();
  ctx.arc(0, 0, 5.2, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = COL_BG;
  ctx.fillRect(-1.1, -4.4, 2.2, 8.8);

  ctx.fillStyle = COL_WHITE;
  ctx.beginPath();
  ctx.arc(-2, -1.8, 1.3, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

function sampleQuadPoint(
  t: number,
  x0: number,
  y0: number,
  x1: number,
  y1: number,
  x2: number,
  y2: number,
): [number, number] {
  const mt = 1 - t;
  return [mt * mt * x0 + 2 * mt * t * x1 + t * t * x2, mt * mt * y0 + 2 * mt * t * y1 + t * t * y2];
}

function distanceToEyelash(px: number, py: number, lash: EyelashArc): number {
  const { x, y, dir, halfH, curveBack, curveBulge } = lash;
  const p0x = x - dir * curveBack;
  const p0y = y - halfH;
  const p1x = x + dir * (curveBulge - 4.5);
  const p1y = y;
  const p2x = x - dir * curveBack;
  const p2y = y + halfH;

  let best = Infinity;
  let prev = sampleQuadPoint(0, p0x, p0y, p1x, p1y, p2x, p2y);
  const steps = 7;
  for (let i = 1; i <= steps; i += 1) {
    const cur = sampleQuadPoint(i / steps, p0x, p0y, p1x, p1y, p2x, p2y);
    const d = pointToSegmentDist(px, py, prev[0], prev[1], cur[0], cur[1]);
    if (d < best) best = d;
    prev = cur;
  }
  return best;
}

export function BulletArena({
  wave,
  currentPlayerId,
  players,
  heartsRef,
  onMove,
  onGraze,
  onHit,
}: BulletArenaProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const progressRef = useRef<HTMLDivElement | null>(null);
  const playersRef = useRef(players);
  playersRef.current = players;

  const callbacksRef = useRef({ onMove, onGraze, onHit });
  callbacksRef.current = { onMove, onGraze, onHit };

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = LOGICAL_W * dpr;
    canvas.height = LOGICAL_H * dpr;
    ctx.scale(dpr, dpr);

    const pattern = normalizePattern(String(wave.pattern));
    const rng = mulberry32(wave.seed);
    const calm = wave.calmModifier;
    const intensity = wave.intensity;
    const speedMult = (calm ? 0.78 : 1) * (1 + (intensity - 1) * 0.14);
    const spawnMult = (calm ? 0.76 : 1) * (1 + (intensity - 1) * 0.18);

    const keys = new Set<string>();
    let pointerTarget: { x: number; y: number } | null = null;
    let hx = LOGICAL_W / 2;
    let hy = LOGICAL_H / 2 + 12;
    let lastNetSend = 0;
    let iframeUntil = 0;
    let shake = 0;
    let hitFlash = 0;
    let grazeFlash = 0;
    let elapsedSec = 0;

    const bullets: Bullet[] = [];
    const arrowTelegraphs: ArrowTelegraph[] = [];
    const kissMarks: KissMark[] = [];
    const lashTelegraphs: LashTelegraph[] = [];
    const lashes: EyelashArc[] = [];
    const ecgChunks: EcgChunk[] = [];
    const spiralAnchors: SpiralAnchor[] = [];
    const gazeBeams: GazeBeam[] = [];
    const laneSparks: LaneSparkSpec[] = [];
    const particles: Particle[] = [];
    const texts: FloatingText[] = [];

    // Pattern sequencer state
    let spawnAcc = 0;
    let lashDir: 1 | -1 = rng() < 0.5 ? 1 : -1;
    let beamToggle = rng() < 0.5;
    let beamCooldown = 0.25;
    let ecgBeatIndex = 0;
    let ecgCursorX = LOGICAL_W - 10;
    let spiralSideIdx = 0;
    let rafId = 0;
    let prevTime = performance.now();
    const startWall = Date.now();

    // Seed initial rhythm so arena feels immediately alive (yet completely fair)
    if (pattern === 'love_letters') spawnAcc = 0.65;
    else if (pattern === 'kiss_marks') spawnAcc = 0.65;
    else if (pattern === 'cupid_arrows') spawnAcc = 0.48;
    else if (pattern === 'champagne_rain') spawnAcc = 0.35;
    else if (pattern === 'eyelash_sweep') spawnAcc = 0.62;
    else if (pattern === 'red_flags') spawnAcc = 0.4;
    else if (pattern === 'ring_spiral') spawnAcc = 1.05;

    const spawnParticles = (x: number, y: number, color: string, count: number, spd: number) => {
      for (let i = 0; i < count; i += 1) {
        const a = Math.random() * Math.PI * 2;
        const v = spd * (0.35 + Math.random() * 0.85);
        particles.push({
          x,
          y,
          vx: Math.cos(a) * v,
          vy: Math.sin(a) * v,
          life: 0.28 + Math.random() * 0.22,
          maxLife: 0.5,
          color,
          size: 2 + Math.random() * 2.2,
        });
      }
    };

    const registerHit = (now: number, rawDamage: number) => {
      if (now < iframeUntil) return false;
      const me = playersRef.current[currentPlayerId];
      iframeUntil = now + IFRAME_MS;
      shake = 7;
      hitFlash = 0.22;
      sound.playHit();
      spawnParticles(hx, hy, COL_ACCENT, 10, 150);
      spawnParticles(hx, hy, COL_WHITE, 5, 115);
      const effDmg = me?.buffShield ? Math.max(4, Math.round(rawDamage * 0.5)) : rawDamage;
      texts.push({ x: hx, y: hy - 14, text: `−${effDmg}`, color: COL_ACCENT, life: 0.72 });
      callbacksRef.current.onHit(rawDamage);
      return true;
    };

    const registerGraze = (gx: number, gy: number) => {
      grazeFlash = 0.22;
      sound.playGraze();
      spawnParticles((hx + gx) / 2, (hy + gy) / 2, COL_TP, 5, 85);
      texts.push({ x: hx, y: hy - 14, text: '+4 TP', color: COL_TP, life: 0.52 });
      callbacksRef.current.onGraze();
    };

    const onKeyDown = (e: KeyboardEvent) => {
      if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(e.code)) {
        e.preventDefault();
      }
      keys.add(e.code);
      pointerTarget = null;
    };
    const onKeyUp = (e: KeyboardEvent) => keys.delete(e.code);

    const setPointerFromEvent = (clientX: number, clientY: number) => {
      const rect = canvas.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) return;
      const x = ((clientX - rect.left) / rect.width) * LOGICAL_W;
      const y = ((clientY - rect.top) / rect.height) * LOGICAL_H;
      pointerTarget = {
        x: clamp(x, 14, LOGICAL_W - 14),
        y: clamp(y, 14, LOGICAL_H - 14),
      };
    };

    let dragging = false;
    let activePointerId: number | null = null;
    const onPointerDown = (e: PointerEvent) => {
      if (e.pointerType === 'mouse' && e.button !== 0) return;
      dragging = true;
      activePointerId = e.pointerId;
      setPointerFromEvent(e.clientX, e.clientY);
    };
    const onPointerMove = (e: PointerEvent) => {
      if (!dragging || e.pointerId !== activePointerId) return;
      setPointerFromEvent(e.clientX, e.clientY);
    };
    const onPointerUp = (e: PointerEvent) => {
      if (activePointerId !== null && e.pointerId !== activePointerId) return;
      dragging = false;
      activePointerId = null;
      pointerTarget = null;
    };
    const onBlur = () => {
      keys.clear();
      dragging = false;
      activePointerId = null;
      pointerTarget = null;
    };

    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    window.addEventListener('blur', onBlur);
    canvas.addEventListener('pointerdown', onPointerDown);
    window.addEventListener('pointermove', onPointerMove);
    window.addEventListener('pointerup', onPointerUp);
    window.addEventListener('pointercancel', onPointerUp);

    const appendEcgChunk = () => {
      const baseY = LOGICAL_H / 2;
      const speed = -112 * speedMult;
      const step = ecgBeatIndex % 6;
      ecgBeatIndex += 1;

      if (step === 0) {
        // Generous crisp baseline stretch before first spike
        const width = calm ? 58 : 48;
        ecgChunks.push({
          x: ecgCursorX,
          y: baseY,
          vx: speed,
          width,
          isGap: false,
          points: [
            { dx: 0, dy: 0, spike: false },
            { dx: width, dy: 0, spike: false },
          ],
          damage: 13,
          grazed: false,
          hasWarningTick: ecgBeatIndex % 12 < 6 ? 'up' : 'down',
        });
        ecgCursorX += width;
      } else if (step === 1 || step === 4) {
        // Dramatic sharp QRS heartbeat spike (alternating upward and downward)
        const goUp = step === 1 ? ecgBeatIndex % 12 < 6 : ecgBeatIndex % 12 >= 6;
        const sign = goUp ? -1 : 1;
        const amp = calm ? 52 : 60 + intensity * 4;
        const width = 62;
        ecgChunks.push({
          x: ecgCursorX,
          y: baseY,
          vx: speed,
          width,
          isGap: false,
          points: [
            { dx: 0, dy: 0, spike: false },
            { dx: 10, dy: 0, spike: false },
            { dx: 16, dy: -sign * 10, spike: true },
            { dx: 24, dy: sign * 14, spike: true },
            { dx: 31, dy: sign * amp, spike: true },
            { dx: 39, dy: -sign * 20, spike: true },
            { dx: 47, dy: 0, spike: true },
            { dx: width, dy: 0, spike: false },
          ],
          damage: 14,
          grazed: false,
        });
        ecgCursorX += width;
      } else if (step === 2 || step === 5) {
        // Clean pass-through vertical gap between heartbeat beats
        const width = calm ? 74 : Math.max(54, 68 - intensity * 4);
        ecgChunks.push({
          x: ecgCursorX,
          y: baseY,
          vx: speed,
          width,
          isGap: true,
          points: [],
          damage: 0,
          grazed: true,
        });
        ecgCursorX += width;
      } else {
        // Small P-wave bump on baseline
        const width = 46;
        const sign = rng() < 0.5 ? -1 : 1;
        ecgChunks.push({
          x: ecgCursorX,
          y: baseY,
          vx: speed,
          width,
          isGap: false,
          points: [
            { dx: 0, dy: 0, spike: false },
            { dx: 14, dy: 0, spike: false },
            { dx: 22, dy: sign * 16, spike: true },
            { dx: 30, dy: 0, spike: true },
            { dx: width, dy: 0, spike: false },
          ],
          damage: 13,
          grazed: false,
        });
        ecgCursorX += width;
      }
    };

    const spawnPattern = (dt: number) => {
      if (pattern === 'heartbeat_wave') {
        while (ecgCursorX < LOGICAL_W + 140) {
          appendEcgChunk();
        }
        return;
      }

      if (pattern === 'gaze_beams') {
        if (gazeBeams.length > 0) return;
        beamCooldown -= dt;
        if (beamCooldown > 0) return;

        const horizontal = beamToggle;
        beamToggle = !beamToggle;
        const teleTime = 0.72;

        if (horizontal) {
          const laneH = calm ? 108 : Math.max(82, 102 - (intensity - 1) * 8);
          const minCenter = laneH / 2 + 24;
          const maxCenter = LOGICAL_H - laneH / 2 - 24;
          const safeCenter = minCenter + rng() * Math.max(1, maxCenter - minCenter);
          const safeTop = safeCenter - laneH / 2;
          const safeBottom = safeCenter + laneH / 2;

          gazeBeams.push(
            {
              orientation: 'horizontal',
              fromSide: 'top',
              x: 0,
              y: 0,
              w: LOGICAL_W,
              h: safeTop,
              phase: 'telegraph',
              timer: teleTime,
              maxTimer: teleTime,
              damage: 16,
              grazed: false,
              shook: false,
            },
            {
              orientation: 'horizontal',
              fromSide: 'bottom',
              x: 0,
              y: safeBottom,
              w: LOGICAL_W,
              h: LOGICAL_H - safeBottom,
              phase: 'telegraph',
              timer: teleTime,
              maxTimer: teleTime,
              damage: 16,
              grazed: false,
              shook: false,
            },
          );
          laneSparks.push({
            orientation: 'horizontal',
            safeStart: safeTop + 12,
            safeEnd: safeBottom - 12,
            remaining: calm ? 3 : 2 + intensity,
            timer: teleTime + 0.08,
            dir: rng() < 0.5 ? 1 : -1,
          });
        } else {
          const laneW = calm ? 220 : Math.max(164, 206 - (intensity - 1) * 18);
          const minCenter = laneW / 2 + 46;
          const maxCenter = LOGICAL_W - laneW / 2 - 46;
          const reach = (teleTime - 0.14) * PLAYER_SPEED + laneW / 2 - 18;
          const reachableMin = Math.max(minCenter, hx - reach);
          const reachableMax = Math.min(maxCenter, hx + reach);
          const lo = Math.min(reachableMin, reachableMax);
          const hi = Math.max(reachableMin, reachableMax);
          const safeCenter = lo + rng() * Math.max(1, hi - lo);
          const safeLeft = safeCenter - laneW / 2;
          const safeRight = safeCenter + laneW / 2;

          gazeBeams.push(
            {
              orientation: 'vertical',
              fromSide: 'left',
              x: 0,
              y: 0,
              w: safeLeft,
              h: LOGICAL_H,
              phase: 'telegraph',
              timer: teleTime,
              maxTimer: teleTime,
              damage: 16,
              grazed: false,
              shook: false,
            },
            {
              orientation: 'vertical',
              fromSide: 'right',
              x: safeRight,
              y: 0,
              w: LOGICAL_W - safeRight,
              h: LOGICAL_H,
              phase: 'telegraph',
              timer: teleTime,
              maxTimer: teleTime,
              damage: 16,
              grazed: false,
              shook: false,
            },
          );
          laneSparks.push({
            orientation: 'vertical',
            safeStart: safeLeft + 18,
            safeEnd: safeRight - 18,
            remaining: calm ? 3 : 2 + intensity,
            timer: teleTime + 0.08,
            dir: rng() < 0.5 ? 1 : -1,
          });
        }
        beamCooldown = calm ? 0.52 : 0.34;
        return;
      }

      spawnAcc += dt * spawnMult;

      if (pattern === 'love_letters') {
        if (spawnAcc < 0.92) return;
        spawnAcc = 0;
        const count = !calm && intensity === 3 && rng() < 0.45 ? 2 : 1;
        for (let i = 0; i < count; i += 1) {
          const fromTop = rng() < 0.72;
          const startX = fromTop ? 36 + rng() * (LOGICAL_W - 72) : rng() < 0.5 ? -20 : LOGICAL_W + 20;
          const startY = fromTop ? -18 : 26 + rng() * 68;
          const targetX = clamp(
            count === 2
              ? i === 0
                ? 70 + rng() * 130
                : LOGICAL_W - 200 + rng() * 130
              : 54 + rng() * (LOGICAL_W - 108),
            48,
            LOGICAL_W - 48,
          );
          const targetY = 38 + rng() * 64;
          const driftDur = 0.85 + rng() * 0.25;
          bullets.push({
            x: startX,
            y: startY,
            prevX: startX,
            prevY: startY,
            vx: ((targetX - startX) / driftDur) * 0.92,
            vy: ((targetY - startY) / driftDur) * 0.92,
            r: 9,
            kind: 'envelope',
            accent: false,
            angle: (rng() - 0.5) * 0.25,
            spin: 0,
            damage: 13,
            grazed: false,
            age: 0,
            targetX,
            targetY,
            burstAfter: 1.05 + rng() * 0.28,
            wobblePhase: rng() * Math.PI * 2,
          });
        }
      } else if (pattern === 'kiss_marks') {
        if (spawnAcc < 0.88) return;
        spawnAcc = 0;
        const count = calm ? 1 : intensity === 3 ? 2 : rng() < 0.52 ? 2 : 1;
        const placed: Array<{ x: number; y: number }> = [];
        for (let i = 0; i < count; i += 1) {
          let kx = 48 + rng() * (LOGICAL_W - 96);
          let ky = 36 + rng() * (LOGICAL_H - 72);
          for (let tries = 0; tries < 14; tries += 1) {
            const cx = 42 + rng() * (LOGICAL_W - 84);
            const cy = 34 + rng() * (LOGICAL_H - 68);
            const farFromPlayer = Math.hypot(cx - hx, cy - hy) >= 48;
            const farFromOthers = placed.every((p) => Math.hypot(cx - p.x, cy - p.y) >= 78);
            if (farFromPlayer && farFromOthers) {
              kx = cx;
              ky = cy;
              break;
            }
          }
          placed.push({ x: kx, y: ky });
          kissMarks.push({
            x: kx,
            y: ky,
            angle: (rng() - 0.5) * 0.52,
            phase: 'telegraph',
            timer: 0.75,
            maxTimer: 0.75,
            burstDone: false,
            grazed: false,
            shardSpeed: (118 + rng() * 18) * speedMult,
          });
        }
      } else if (pattern === 'cupid_arrows') {
        if (spawnAcc < 0.68) return;
        spawnAcc = 0;
        const edgeRoll = rng();
        let ox = -24;
        let oy = 40;
        if (edgeRoll < 0.4) {
          ox = -24;
          oy = 24 + rng() * (LOGICAL_H - 48);
        } else if (edgeRoll < 0.8) {
          ox = LOGICAL_W + 24;
          oy = 24 + rng() * (LOGICAL_H - 48);
        } else {
          ox = 44 + rng() * (LOGICAL_W - 88);
          oy = -22;
        }
        // Keep safe distance from player origin
        if (Math.hypot(hx - ox, hy - oy) < 88) {
          ox = hx < LOGICAL_W / 2 ? LOGICAL_W + 24 : -24;
        }
        const angle = Math.atan2(hy - oy, hx - ox);
        const dxRay = Math.cos(angle);
        const dyRay = Math.sin(angle);
        let edgeX = clamp(ox, 14, LOGICAL_W - 14);
        let edgeY = clamp(oy, 16, LOGICAL_H - 16);
        for (let step = 0; step < 120; step += 2) {
          const sx = ox + dxRay * step;
          const sy = oy + dyRay * step;
          if (sx >= 14 && sx <= LOGICAL_W - 14 && sy >= 16 && sy <= LOGICAL_H - 16) {
            edgeX = sx;
            edgeY = sy;
            break;
          }
        }

        arrowTelegraphs.push({
          ox,
          oy,
          edgeX,
          edgeY,
          angle,
          timer: 0.62,
          maxTimer: 0.62,
          speed: 335 * speedMult,
        });

        // Subtle second staggered arrow at intensity 3
        if (!calm && intensity === 3 && rng() < 0.35) {
          const ox2 = ox < LOGICAL_W / 2 ? LOGICAL_W + 24 : -24;
          const oy2 = clamp(hy + (rng() < 0.5 ? -36 : 36), 24, LOGICAL_H - 24);
          arrowTelegraphs.push({
            ox: ox2,
            oy: oy2,
            edgeX: ox2 < 0 ? 12 : LOGICAL_W - 12,
            edgeY: oy2,
            angle: Math.atan2(hy - oy2, hx - ox2),
            timer: 0.78,
            maxTimer: 0.78,
            speed: 315 * speedMult,
          });
        }
      } else if (pattern === 'champagne_rain') {
        if (spawnAcc < 0.54) return;
        spawnAcc = 0;
        const count = !calm && intensity >= 2 && rng() < 0.55 ? 2 : 1;
        for (let i = 0; i < count; i += 1) {
          const baseX =
            count === 2
              ? i === 0
                ? 44 + rng() * 170
                : LOGICAL_W - 214 + rng() * 170
              : 32 + rng() * (LOGICAL_W - 64);
          const popY = 36 + rng() * 88;
          bullets.push({
            x: baseX,
            y: LOGICAL_H + 14,
            prevX: baseX,
            prevY: LOGICAL_H + 14,
            vx: 0,
            vy: -(48 + rng() * 20) * speedMult,
            r: 8.5,
            kind: 'bubble',
            accent: rng() < 0.32,
            angle: 0,
            spin: 0,
            damage: 11,
            grazed: false,
            age: 0,
            baseX,
            popY,
            wobblePhase: rng() * Math.PI * 2,
            wobbleAmp: 9 + rng() * 9,
            wobbleFreq: 2.2 + rng() * 1.4,
          });
        }
      } else if (pattern === 'eyelash_sweep') {
        if (spawnAcc < 0.84) return;
        spawnAcc = 0;
        const dir = lashDir;
        lashDir = (lashDir * -1) as 1 | -1;
        const laneRoll = rng();
        const baseY =
          laneRoll < 0.33
            ? 50 + rng() * 18
            : laneRoll < 0.66
              ? LOGICAL_H / 2 + (rng() - 0.5) * 20
              : LOGICAL_H - 68 + rng() * 18;
        const halfH = calm ? 30 : 34 + intensity * 2;
        lashTelegraphs.push({
          y: baseY,
          dir,
          halfH,
          timer: 0.48,
          maxTimer: 0.48,
          speed: (182 + rng() * 24) * speedMult,
          vy: (rng() - 0.5) * 18 * speedMult,
        });
      } else if (pattern === 'red_flags') {
        if (spawnAcc < 0.5) return;
        spawnAcc = 0;
        const count = !calm && intensity === 3 && rng() < 0.48 ? 2 : 1;
        for (let i = 0; i < count; i += 1) {
          const baseX =
            count === 2
              ? i === 0
                ? 44 + rng() * 160
                : LOGICAL_W - 204 + rng() * 160
              : 34 + rng() * (LOGICAL_W - 68);
          bullets.push({
            x: baseX,
            y: -26,
            prevX: baseX,
            prevY: -26,
            vx: 0,
            vy: (66 + rng() * 26) * speedMult,
            r: 9,
            kind: 'red_flag',
            accent: true,
            angle: 0,
            spin: 0,
            damage: 13,
            grazed: false,
            age: 0,
            baseX,
            wobblePhase: rng() * Math.PI * 2,
            wobbleAmp: 16 + rng() * 12,
            wobbleFreq: 2.4 + rng() * 1.1,
            poleLen: 32,
            flagDir: rng() < 0.5 ? 1 : -1,
          });
        }
      } else if (pattern === 'ring_spiral') {
        if (spawnAcc < 1.38) return;
        spawnAcc = 0;
        const anchors = [
          { x: LOGICAL_W / 2, y: 48 },
          { x: 108, y: 74 },
          { x: LOGICAL_W - 108, y: 74 },
        ];
        let pick = anchors[spiralSideIdx % anchors.length];
        spiralSideIdx += 1;
        if (Math.hypot(pick.x - hx, pick.y - hy) < 42) {
          pick = anchors[(spiralSideIdx + 1) % anchors.length];
        }
        spiralAnchors.push({
          x: pick.x,
          y: pick.y,
          phase: 'telegraph',
          timer: 0.65,
          maxTimer: 0.65,
          wavesLeft: !calm && intensity === 3 ? 3 : 2,
          nextWaveTimer: 0,
          baseAngle: rng() * Math.PI * 2,
          spinDir: rng() < 0.5 ? 1 : -1,
          count: calm ? 6 : intensity === 3 ? 10 : 8,
          speed: (96 + intensity * 8) * speedMult,
        });
      }
    };

    const tick = (now: number) => {
      const dt = Math.min(0.05, Math.max(0, (now - prevTime) / 1000));
      prevTime = now;
      elapsedSec += dt;

      const elapsed = Date.now() - startWall;
      const pct = Math.max(0, 1 - elapsed / wave.durationMs);
      if (progressRef.current) {
        progressRef.current.style.width = `${pct * 100}%`;
      }

      const me = playersRef.current[currentPlayerId];
      const knockedOut = Boolean(me?.knockedOutInWave);
      const isFocused = keys.has('ShiftLeft') || keys.has('ShiftRight');

      // Move heart
      if (!knockedOut) {
        let dx = 0;
        let dy = 0;
        if (keys.has('ArrowLeft') || keys.has('KeyA')) dx -= 1;
        if (keys.has('ArrowRight') || keys.has('KeyD')) dx += 1;
        if (keys.has('ArrowUp') || keys.has('KeyW')) dy -= 1;
        if (keys.has('ArrowDown') || keys.has('KeyS')) dy += 1;
        if (dx !== 0 || dy !== 0) {
          const len = Math.hypot(dx, dy);
          const spd = isFocused ? FOCUS_SPEED : PLAYER_SPEED;
          hx += (dx / len) * spd * dt;
          hy += (dy / len) * spd * dt;
        } else if (pointerTarget) {
          const pdx = pointerTarget.x - hx;
          const pdy = pointerTarget.y - hy;
          const d = Math.hypot(pdx, pdy);
          if (d > 2) {
            const step = Math.min(d, PLAYER_SPEED * 1.35 * dt);
            hx += (pdx / d) * step;
            hy += (pdy / d) * step;
          }
        }
        hx = clamp(hx, 12, LOGICAL_W - 12);
        hy = clamp(hy, 12, LOGICAL_H - 12);
      }

      if (now - lastNetSend > 75) {
        lastNetSend = now;
        callbacksRef.current.onMove(hx / LOGICAL_W, hy / LOGICAL_H);
      }

      spawnPattern(dt);

      // Update arrow telegraphs
      for (let i = arrowTelegraphs.length - 1; i >= 0; i -= 1) {
        const t = arrowTelegraphs[i];
        t.timer -= dt;
        if (t.timer <= 0) {
          arrowTelegraphs.splice(i, 1);
          bullets.push({
            x: t.ox,
            y: t.oy,
            prevX: t.ox,
            prevY: t.oy,
            vx: Math.cos(t.angle) * t.speed,
            vy: Math.sin(t.angle) * t.speed,
            r: 5.5,
            kind: 'arrow',
            accent: true,
            angle: t.angle,
            spin: 0,
            damage: 15,
            grazed: false,
            age: 0,
          });
        }
      }

      // Update kiss marks
      for (let i = kissMarks.length - 1; i >= 0; i -= 1) {
        const km = kissMarks[i];
        km.timer -= dt;
        if (km.phase === 'telegraph') {
          if (km.timer <= 0) {
            km.phase = 'stamp';
            km.maxTimer = 0.44;
            km.timer = 0.44;
            shake = Math.max(shake, 2.2);
            if (!km.burstDone) {
              km.burstDone = true;
              for (let k = 0; k < 6; k += 1) {
                const a = km.angle + (k / 6) * Math.PI * 2;
                bullets.push({
                  x: km.x + Math.cos(a) * 10,
                  y: km.y + Math.sin(a) * 10,
                  prevX: km.x + Math.cos(a) * 10,
                  prevY: km.y + Math.sin(a) * 10,
                  vx: Math.cos(a) * km.shardSpeed,
                  vy: Math.sin(a) * km.shardSpeed,
                  r: 4.5,
                  kind: 'kiss_shard',
                  accent: false,
                  angle: a,
                  spin: 3.5,
                  damage: 12,
                  grazed: false,
                  age: 0,
                });
              }
            }
          }
        } else {
          if (!knockedOut && km.timer > 0.24) {
            const dist = Math.hypot(hx - km.x, hy - km.y);
            if (dist < 13 + HEART_RADIUS) {
              registerHit(now, 15);
            } else if (!km.grazed && dist < 13 + GRAZE_RADIUS) {
              km.grazed = true;
              registerGraze(km.x, km.y);
            }
          }
          if (km.timer <= 0) kissMarks.splice(i, 1);
        }
      }

      // Update eyelash telegraphs & arcs
      for (let i = lashTelegraphs.length - 1; i >= 0; i -= 1) {
        const lt = lashTelegraphs[i];
        lt.timer -= dt;
        if (lt.timer <= 0) {
          lashTelegraphs.splice(i, 1);
          lashes.push({
            x: lt.dir > 0 ? -24 : LOGICAL_W + 24,
            y: lt.y,
            vx: lt.dir * lt.speed,
            vy: lt.vy,
            dir: lt.dir,
            halfH: lt.halfH,
            curveBack: 8,
            curveBulge: 20,
            damage: 15,
            grazed: false,
          });
        }
      }
      for (let i = lashes.length - 1; i >= 0; i -= 1) {
        const lash = lashes[i];
        lash.x += lash.vx * dt;
        lash.y += lash.vy * dt;
        if (lash.x < -70 || lash.x > LOGICAL_W + 70) {
          lashes.splice(i, 1);
          continue;
        }
        if (!knockedOut) {
          const dist = distanceToEyelash(hx, hy, lash);
          if (dist < 4.5 + HEART_RADIUS) {
            registerHit(now, lash.damage);
          } else if (!lash.grazed && dist < 4.5 + GRAZE_RADIUS) {
            lash.grazed = true;
            registerGraze(lash.x + lash.dir * 8, lash.y);
          }
        }
      }

      // Update ECG cardiogram chunks
      if (pattern === 'heartbeat_wave') {
        ecgCursorX -= 112 * speedMult * dt;
      }
      for (let i = ecgChunks.length - 1; i >= 0; i -= 1) {
        const chunk = ecgChunks[i];
        chunk.x += chunk.vx * dt;
        if (chunk.x + chunk.width < -24) {
          ecgChunks.splice(i, 1);
          continue;
        }
        if (!knockedOut && !chunk.isGap && chunk.points.length >= 2) {
          let bestDist = Infinity;
          let gx = chunk.x;
          let gy = chunk.y;
          for (let p = 0; p < chunk.points.length - 1; p += 1) {
            const a = chunk.points[p];
            const b = chunk.points[p + 1];
            const d = pointToSegmentDist(hx, hy, chunk.x + a.dx, chunk.y + a.dy, chunk.x + b.dx, chunk.y + b.dy);
            if (d < bestDist) {
              bestDist = d;
              gx = chunk.x + (a.dx + b.dx) / 2;
              gy = chunk.y + (a.dy + b.dy) / 2;
            }
          }
          if (bestDist < 1.8 + HEART_RADIUS) {
            registerHit(now, chunk.damage);
          } else if (!chunk.grazed && bestDist < 1.8 + GRAZE_RADIUS) {
            chunk.grazed = true;
            registerGraze(gx, gy);
          }
        }
      }

      // Update spiral anchors
      for (let i = spiralAnchors.length - 1; i >= 0; i -= 1) {
        const sp = spiralAnchors[i];
        if (sp.phase === 'telegraph') {
          sp.timer -= dt;
          if (sp.timer <= 0) {
            sp.phase = 'burst';
            sp.nextWaveTimer = 0;
          }
        } else {
          sp.nextWaveTimer -= dt;
          if (sp.nextWaveTimer <= 0 && sp.wavesLeft > 0) {
            const dir = sp.wavesLeft % 2 === 0 ? sp.spinDir : ((sp.spinDir * -1) as 1 | -1);
            const accent = dir < 0;
            const offset = sp.wavesLeft * (Math.PI / sp.count);
            for (let k = 0; k < sp.count; k += 1) {
              const a = sp.baseAngle + offset + (k / sp.count) * Math.PI * 2;
              bullets.push({
                x: sp.x,
                y: sp.y,
                prevX: sp.x,
                prevY: sp.y,
                vx: Math.cos(a) * sp.speed,
                vy: Math.sin(a) * sp.speed,
                r: 5.5,
                kind: 'diamond',
                accent,
                angle: a,
                spin: dir * 4.5,
                damage: 14,
                grazed: false,
                age: 0,
                turnRate: dir * 0.95,
                turnDuration: 0.95,
              });
            }
            sp.wavesLeft -= 1;
            sp.nextWaveTimer = calm ? 0.36 : 0.27;
          }
          if (sp.wavesLeft <= 0 && sp.nextWaveTimer <= -0.1) {
            spiralAnchors.splice(i, 1);
          }
        }
      }

      // Update gaze beams & safe-lane sparks
      for (let i = gazeBeams.length - 1; i >= 0; i -= 1) {
        const gb = gazeBeams[i];
        gb.timer -= dt;
        if (gb.phase === 'telegraph') {
          if (gb.timer <= 0) {
            gb.phase = 'active';
            gb.maxTimer = calm ? 1.05 : 1.18;
            gb.timer = gb.maxTimer;
            if (!gb.shook) {
              gb.shook = true;
              shake = Math.max(shake, 3.6);
            }
          }
        } else if (gb.phase === 'active') {
          if (!knockedOut) {
            const dist = pointToRectDist(hx, hy, gb.x, gb.y, gb.w, gb.h);
            if (dist < HEART_RADIUS - 1) {
              registerHit(now, gb.damage);
            } else if (!gb.grazed && dist < GRAZE_RADIUS - 4) {
              gb.grazed = true;
              registerGraze(clamp(hx, gb.x, gb.x + gb.w), clamp(hy, gb.y, gb.y + gb.h));
            }
          }
          if (gb.timer <= 0) {
            gb.phase = 'retract';
            gb.maxTimer = 0.18;
            gb.timer = 0.18;
          }
        } else if (gb.timer <= 0) {
          gazeBeams.splice(i, 1);
        }
      }

      for (let i = laneSparks.length - 1; i >= 0; i -= 1) {
        const ls = laneSparks[i];
        ls.timer -= dt;
        if (ls.timer <= 0 && ls.remaining > 0) {
          ls.remaining -= 1;
          ls.timer = calm ? 0.3 : 0.24;
          const pos = ls.safeStart + rng() * Math.max(1, ls.safeEnd - ls.safeStart);
          if (ls.orientation === 'horizontal') {
            const sx = ls.dir > 0 ? -14 : LOGICAL_W + 14;
            bullets.push({
              x: sx,
              y: pos,
              prevX: sx,
              prevY: pos,
              vx: ls.dir * (162 + rng() * 34) * speedMult,
              vy: 0,
              r: 4.5,
              kind: 'spark',
              accent: false,
              angle: 0,
              spin: 5,
              damage: 11,
              grazed: false,
              age: 0,
            });
          } else {
            const sy = ls.dir > 0 ? -14 : LOGICAL_H + 14;
            bullets.push({
              x: pos,
              y: sy,
              prevX: pos,
              prevY: sy,
              vx: 0,
              vy: ls.dir * (118 + rng() * 28) * speedMult,
              r: 4.5,
              kind: 'spark',
              accent: false,
              angle: 0,
              spin: 5,
              damage: 11,
              grazed: false,
              age: 0,
            });
          }
        }
        if (ls.remaining <= 0) laneSparks.splice(i, 1);
      }

      // Update bullets & collisions
      for (let i = bullets.length - 1; i >= 0; i -= 1) {
        const b = bullets[i];
        b.prevX = b.x;
        b.prevY = b.y;
        b.age += dt;

        if (b.kind === 'envelope') {
          const slow = clamp(1 - b.age * 0.65, 0.2, 1);
          b.x += b.vx * slow * dt;
          b.y += b.vy * slow * dt;
          b.angle = Math.sin(b.age * 13 + (b.wobblePhase ?? 0)) * 0.22;

          if (b.burstAfter !== undefined && b.age >= b.burstAfter) {
            // Burst into crisp 3-way fan of paper notes
            const aim = Math.atan2(hy - b.y, hx - b.x);
            const fanSpread = 0.42;
            const noteSpeed = (118 + intensity * 10) * speedMult;
            spawnParticles(b.x, b.y, COL_WHITE, 6, 95);
            spawnParticles(b.x, b.y, COL_ACCENT, 4, 80);
            for (const offset of [-fanSpread, 0, fanSpread]) {
              const a = aim + offset;
              const nx = b.x + Math.cos(a) * 10;
              const ny = b.y + Math.sin(a) * 10;
              bullets.push({
                x: nx,
                y: ny,
                prevX: b.x,
                prevY: b.y,
                vx: Math.cos(a) * noteSpeed,
                vy: Math.sin(a) * noteSpeed,
                r: 5,
                kind: 'paper_note',
                accent: offset === 0,
                angle: a,
                spin: offset === 0 ? 4.2 : Math.sign(offset) * 5.2,
                damage: 11,
                grazed: false,
                age: 0,
              });
            }
            bullets.splice(i, 1);
            continue;
          }
        } else if (b.kind === 'bubble') {
          b.y += b.vy * dt;
          b.x = (b.baseX ?? b.x) + Math.sin(b.age * (b.wobbleFreq ?? 2.5) + (b.wobblePhase ?? 0)) * (b.wobbleAmp ?? 10);
          if (b.popY !== undefined && b.y <= b.popY) {
            // Pop into clean cardinal '+' 4-way splash of droplets
            const dropSpeed = (112 + intensity * 12) * speedMult;
            spawnParticles(b.x, b.y, b.accent ? COL_ACCENT : COL_WHITE, 5, 65);
            for (const a of [0, Math.PI / 2, Math.PI, -Math.PI / 2]) {
              bullets.push({
                x: b.x + Math.cos(a) * 6,
                y: b.y + Math.sin(a) * 6,
                prevX: b.x,
                prevY: b.y,
                vx: Math.cos(a) * dropSpeed,
                vy: Math.sin(a) * dropSpeed,
                r: 4.5,
                kind: 'droplet',
                accent: b.accent,
                angle: a,
                spin: 0,
                damage: 10,
                grazed: false,
                age: 0,
              });
            }
            bullets.splice(i, 1);
            continue;
          }
        } else if (b.kind === 'red_flag') {
          b.y += b.vy * dt;
          const phase = b.age * (b.wobbleFreq ?? 2.6) + (b.wobblePhase ?? 0);
          b.x = (b.baseX ?? b.x) + Math.sin(phase) * (b.wobbleAmp ?? 18);
          b.angle = Math.cos(phase) * 0.34;
        } else if (b.kind === 'diamond' && b.turnRate && b.turnDuration !== undefined && b.age < b.turnDuration) {
          const v = Math.hypot(b.vx, b.vy);
          const dirA = Math.atan2(b.vy, b.vx) + b.turnRate * dt;
          b.vx = Math.cos(dirA) * v;
          b.vy = Math.sin(dirA) * v;
          b.x += b.vx * dt;
          b.y += b.vy * dt;
          b.angle += b.spin * dt;
        } else {
          b.x += b.vx * dt;
          b.y += b.vy * dt;
          b.angle += b.spin * dt;
        }

        if (b.x < -56 || b.x > LOGICAL_W + 56 || b.y < -56 || b.y > LOGICAL_H + 56) {
          bullets.splice(i, 1);
          continue;
        }

        if (!knockedOut) {
          let dist = Math.hypot(b.x - hx, b.y - hy);
          if (b.kind === 'arrow') {
            const cos = Math.cos(b.angle);
            const sin = Math.sin(b.angle);
            const dBody = pointToSegmentDist(hx, hy, b.x - cos * 11, b.y - sin * 11, b.x + cos * 12, b.y + sin * 12);
            const dSweep = pointToSegmentDist(hx, hy, b.prevX + cos * 10, b.prevY + sin * 10, b.x + cos * 10, b.y + sin * 10);
            dist = Math.min(dBody, dSweep);
          } else if (b.kind === 'red_flag') {
            const poleHalf = (b.poleLen ?? 32) * 0.5;
            const px = Math.sin(b.angle) * poleHalf;
            const py = Math.cos(b.angle) * poleHalf;
            const dPole = pointToSegmentDist(hx, hy, b.x + px, b.y - py, b.x - px, b.y + py) + 6.5;
            const dir = b.flagDir ?? 1;
            const fx = b.x + Math.cos(b.angle) * (dir * 9) + Math.sin(b.angle) * 6;
            const fy = b.y + Math.sin(b.angle) * (dir * 9) - Math.cos(b.angle) * 6;
            const dFlag = Math.hypot(hx - fx, hy - fy) + 0.5;
            dist = Math.min(dPole, dFlag);
          }

          if (dist < b.r + HEART_RADIUS) {
            registerHit(now, b.damage);
            bullets.splice(i, 1);
            continue;
          } else if (!b.grazed && dist < b.r + GRAZE_RADIUS) {
            b.grazed = true;
            registerGraze(b.x, b.y);
          }
        }
      }

      // Particles & floating texts
      for (let i = particles.length - 1; i >= 0; i -= 1) {
        const p = particles[i];
        p.x += p.vx * dt;
        p.y += p.vy * dt;
        p.life -= dt;
        if (p.life <= 0) particles.splice(i, 1);
      }
      for (let i = texts.length - 1; i >= 0; i -= 1) {
        const ft = texts[i];
        ft.y -= 32 * dt;
        ft.life -= dt;
        if (ft.life <= 0) texts.splice(i, 1);
      }

      shake = Math.max(0, shake - 28 * dt);
      hitFlash = Math.max(0, hitFlash - dt);
      grazeFlash = Math.max(0, grazeFlash - dt);

      // ========================
      // RENDER
      // ========================
      ctx.save();
      if (shake > 0.1) {
        ctx.translate((Math.random() - 0.5) * shake * 2, (Math.random() - 0.5) * shake * 2);
      }

      // Pure black arena + ultra-subtle #18181b drafting cross/dot grid
      ctx.fillStyle = COL_BG;
      ctx.fillRect(0, 0, LOGICAL_W, LOGICAL_H);

      ctx.strokeStyle = COL_GRID;
      ctx.lineWidth = 1;
      for (let gx = 40; gx < LOGICAL_W; gx += 40) {
        for (let gy = 36; gy < LOGICAL_H; gy += 36) {
          ctx.beginPath();
          ctx.moveTo(gx - 3, gy);
          ctx.lineTo(gx + 3, gy);
          ctx.moveTo(gx, gy - 3);
          ctx.lineTo(gx, gy + 3);
          ctx.stroke();
        }
      }

      // Crisp corner registration ticks
      ctx.strokeStyle = COL_GRID;
      for (const cx of [14, LOGICAL_W - 14]) {
        for (const cy of [14, LOGICAL_H - 14]) {
          ctx.beginPath();
          ctx.moveTo(cx - 4, cy);
          ctx.lineTo(cx + 4, cy);
          ctx.moveTo(cx, cy - 4);
          ctx.lineTo(cx, cy + 4);
          ctx.stroke();
        }
      }

      // Subtle crisp hit flash
      if (hitFlash > 0) {
        ctx.fillStyle = `rgba(255, 59, 107, ${hitFlash * 0.65})`;
        ctx.fillRect(0, 0, LOGICAL_W, LOGICAL_H);
      }

      // Gaze beams (render below projectiles for crisp spark contrast)
      for (const gb of gazeBeams) {
        if (gb.phase === 'telegraph') {
          const prog = 1 - gb.timer / gb.maxTimer;
          const blink = Math.sin(gb.timer * 38) > -0.15;
          ctx.save();
          ctx.fillStyle = `rgba(24, 24, 27, ${0.42 + prog * 0.25})`;
          ctx.fillRect(gb.x, gb.y, gb.w, gb.h);

          // Crisp hatched diagonal lines
          ctx.beginPath();
          ctx.rect(gb.x, gb.y, gb.w, gb.h);
          ctx.clip();
          ctx.strokeStyle = '#27272a';
          ctx.lineWidth = 1;
          for (let d = -LOGICAL_H; d < LOGICAL_W + LOGICAL_H; d += 18) {
            ctx.beginPath();
            ctx.moveTo(d, 0);
            ctx.lineTo(d + LOGICAL_H, LOGICAL_H);
            ctx.stroke();
          }
          ctx.restore();

          // Dashed muted border
          ctx.save();
          ctx.strokeStyle = blink ? COL_MUTED : COL_WHITE;
          ctx.lineWidth = 1.6;
          ctx.setLineDash([7, 5]);
          if (gb.orientation === 'horizontal') {
            const edgeY = gb.fromSide === 'top' ? gb.h : gb.y;
            ctx.beginPath();
            ctx.moveTo(0, edgeY);
            ctx.lineTo(LOGICAL_W, edgeY);
            ctx.stroke();
          } else {
            const edgeX = gb.fromSide === 'left' ? gb.w : gb.x;
            ctx.beginPath();
            ctx.moveTo(edgeX, 0);
            ctx.lineTo(edgeX, LOGICAL_H);
            ctx.stroke();
          }
          ctx.setLineDash([]);

          // Stylized staring eye glare glyph
          const ex = gb.x + gb.w / 2;
          const ey = gb.y + gb.h / 2;
          drawEyeGlare(ctx, ex, ey, gb.orientation === 'vertical');
          ctx.restore();
        } else {
          const shrink = gb.phase === 'retract' ? Math.max(0.05, gb.timer / gb.maxTimer) : 1;
          ctx.save();
          let rx = gb.x;
          let ry = gb.y;
          let rw = gb.w;
          let rh = gb.h;
          if (gb.orientation === 'horizontal') {
            rh = gb.h * shrink;
            ry = gb.fromSide === 'top' ? 0 : LOGICAL_H - rh;
          } else {
            rw = gb.w * shrink;
            rx = gb.fromSide === 'left' ? 0 : LOGICAL_W - rw;
          }

          ctx.fillStyle = COL_ACCENT;
          ctx.fillRect(rx, ry, rw, rh);

          // Bold white inner speed streaks
          ctx.fillStyle = COL_WHITE;
          if (gb.orientation === 'horizontal') {
            const edgeY = gb.fromSide === 'top' ? ry + rh - 4 : ry;
            ctx.fillRect(rx, edgeY, rw, 4);
            const stripeOff = (elapsedSec * 520) % 72;
            for (let sx = -72 + stripeOff; sx < LOGICAL_W; sx += 72) {
              ctx.fillRect(sx, ry + rh * 0.48, 34, 2);
            }
          } else {
            const edgeX = gb.fromSide === 'left' ? rx + rw - 4 : rx;
            ctx.fillRect(edgeX, ry, 4, rh);
            const stripeOff = (elapsedSec * 420) % 60;
            for (let sy = -60 + stripeOff; sy < LOGICAL_H; sy += 60) {
              ctx.fillRect(rx + rw * 0.48, sy, 2, 26);
            }
          }
          ctx.restore();
        }
      }

      // Kiss mark telegraphs & stamped silhouettes
      for (const km of kissMarks) {
        if (km.phase === 'telegraph') {
          const prog = 1 - km.timer / km.maxTimer;
          const blink = Math.sin(km.timer * 32) > 0;
          ctx.save();
          ctx.translate(km.x, km.y);
          ctx.strokeStyle = blink ? COL_MUTED : COL_WHITE;
          ctx.lineWidth = 1.4;
          ctx.setLineDash([4, 4]);
          ctx.beginPath();
          ctx.arc(0, 0, 22 - prog * 9, 0, Math.PI * 2);
          ctx.stroke();
          ctx.setLineDash([]);

          // Crisp 'x' crosshair lock
          const arm = 7 + (1 - prog) * 4;
          ctx.strokeStyle = prog > 0.72 ? COL_ACCENT : COL_MUTED;
          ctx.lineWidth = 2;
          ctx.beginPath();
          ctx.moveTo(-arm, -arm);
          ctx.lineTo(arm, arm);
          ctx.moveTo(arm, -arm);
          ctx.lineTo(-arm, arm);
          ctx.stroke();
          ctx.restore();
        } else {
          const t = 1 - km.timer / km.maxTimer;
          const scale = t < 0.18 ? 1.25 - t * 1.4 : 1 + t * 0.12;
          const alpha = km.timer < 0.18 ? km.timer / 0.18 : 1;
          drawKissMark(ctx, km.x, km.y, km.angle, scale, alpha);
        }
      }

      // Spiral diamond anchor reticles
      for (const sp of spiralAnchors) {
        if (sp.phase === 'telegraph') {
          const prog = 1 - sp.timer / sp.maxTimer;
          ctx.save();
          ctx.translate(sp.x, sp.y);
          ctx.rotate(prog * Math.PI * 0.8);
          ctx.strokeStyle = COL_MUTED;
          ctx.lineWidth = 1.5;
          ctx.setLineDash([4, 3]);
          const rad = 20 - prog * 7;
          ctx.beginPath();
          ctx.moveTo(0, -rad);
          ctx.lineTo(rad, 0);
          ctx.lineTo(0, rad);
          ctx.lineTo(-rad, 0);
          ctx.closePath();
          ctx.stroke();
          ctx.setLineDash([]);
          ctx.fillStyle = Math.sin(sp.timer * 32) > 0 ? COL_ACCENT : COL_WHITE;
          ctx.beginPath();
          ctx.arc(0, 0, 3.2, 0, Math.PI * 2);
          ctx.fill();
          ctx.restore();
        }
      }

      // Arrow aim telegraphs
      for (const t of arrowTelegraphs) {
        const prog = 1 - t.timer / t.maxTimer;
        const tight = prog > 0.76;
        ctx.save();
        ctx.strokeStyle = tight ? COL_WHITE : COL_MUTED;
        ctx.lineWidth = tight ? 1.8 : 1.4;
        ctx.setLineDash(tight ? [] : [6, 5]);
        ctx.beginPath();
        ctx.moveTo(t.ox, t.oy);
        ctx.lineTo(t.ox + Math.cos(t.angle) * 620, t.oy + Math.sin(t.angle) * 620);
        ctx.stroke();
        ctx.setLineDash([]);

        // Crisp '!' origin warning badge
        ctx.fillStyle = COL_BG;
        ctx.fillRect(t.edgeX - 6, t.edgeY - 8, 12, 16);
        ctx.fillStyle = tight ? COL_ACCENT : COL_WHITE;
        ctx.font = 'bold 13px monospace';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText('!', t.edgeX, t.edgeY + 1);
        ctx.restore();
      }

      // Eyelash edge telegraphs
      for (const lt of lashTelegraphs) {
        const blink = Math.sin(lt.timer * 36) > 0;
        const tx = lt.dir > 0 ? 10 : LOGICAL_W - 10;
        ctx.save();
        ctx.strokeStyle = blink ? COL_ACCENT : COL_MUTED;
        ctx.lineWidth = 2;
        ctx.setLineDash([4, 4]);
        ctx.beginPath();
        ctx.moveTo(tx - lt.dir * 5, lt.y - lt.halfH);
        ctx.quadraticCurveTo(tx + lt.dir * 16, lt.y, tx - lt.dir * 5, lt.y + lt.halfH);
        ctx.stroke();
        ctx.setLineDash([]);
        ctx.fillStyle = COL_WHITE;
        ctx.font = 'bold 11px monospace';
        ctx.textAlign = 'center';
        ctx.fillText('!', tx + lt.dir * 6, lt.y + 4);
        ctx.restore();
      }

      // ECG heartbeat cardiogram wave
      if (ecgChunks.length > 0) {
        // Subtle entry pulse indicator on right edge
        ctx.save();
        ctx.strokeStyle = COL_MUTED;
        ctx.setLineDash([3, 4]);
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(LOGICAL_W - 26, LOGICAL_H / 2);
        ctx.lineTo(LOGICAL_W, LOGICAL_H / 2);
        ctx.stroke();
        ctx.setLineDash([]);
        ctx.restore();

        for (const chunk of ecgChunks) {
          if (chunk.isGap) {
            // Crisp endpoint cap dots framing the safe vertical gap
            ctx.fillStyle = COL_WHITE;
            ctx.beginPath();
            ctx.arc(chunk.x, chunk.y, 2.2, 0, Math.PI * 2);
            ctx.arc(chunk.x + chunk.width, chunk.y, 2.2, 0, Math.PI * 2);
            ctx.fill();
            continue;
          }
          if (chunk.points.length < 2) continue;

          // Dark ink under-stroke for razor legibility
          ctx.lineJoin = 'round';
          ctx.lineCap = 'round';
          ctx.strokeStyle = COL_BG;
          ctx.lineWidth = 5;
          ctx.beginPath();
          ctx.moveTo(chunk.x + chunk.points[0].dx, chunk.y + chunk.points[0].dy);
          for (let p = 1; p < chunk.points.length; p += 1) {
            ctx.lineTo(chunk.x + chunk.points[p].dx, chunk.y + chunk.points[p].dy);
          }
          ctx.stroke();

          // Render crisp baseline (#ffffff) and sharp spikes (#ff3b6b)
          for (let p = 0; p < chunk.points.length - 1; p += 1) {
            const a = chunk.points[p];
            const b = chunk.points[p + 1];
            const isSpike = a.spike || b.spike;
            ctx.strokeStyle = isSpike ? COL_ACCENT : COL_WHITE;
            ctx.lineWidth = isSpike ? 2.8 : 2.2;
            ctx.beginPath();
            ctx.moveTo(chunk.x + a.dx, chunk.y + a.dy);
            ctx.lineTo(chunk.x + b.dx, chunk.y + b.dy);
            ctx.stroke();
          }

          // Subtle white spark glint at peak spike apex
          for (const pt of chunk.points) {
            if (Math.abs(pt.dy) > 40) {
              ctx.fillStyle = COL_WHITE;
              ctx.beginPath();
              ctx.arc(chunk.x + pt.dx, chunk.y + pt.dy, 2, 0, Math.PI * 2);
              ctx.fill();
            }
          }

          // Tiny arrow warning tick indicating upcoming spike side
          if (chunk.hasWarningTick) {
            const dirY = chunk.hasWarningTick === 'up' ? -1 : 1;
            const wx = chunk.x + chunk.width * 0.55;
            const wy = chunk.y + dirY * 11;
            ctx.fillStyle = COL_MUTED;
            ctx.beginPath();
            ctx.moveTo(wx, wy + dirY * 5);
            ctx.lineTo(wx - 4, wy);
            ctx.lineTo(wx + 4, wy);
            ctx.closePath();
            ctx.fill();
          }
        }
      }

      // Eyelash sweep arcs
      for (const lash of lashes) {
        drawEyelashArc(ctx, lash);
      }

      // Bullets
      for (const b of bullets) {
        if (b.kind === 'envelope') {
          const timeLeft = (b.burstAfter ?? 99) - b.age;
          const burstProgress = timeLeft < 0.34 ? 1 - Math.max(0, timeLeft / 0.34) : 0;
          const blinkSeal = timeLeft < 0.34 && Math.floor(timeLeft * 20) % 2 === 0;
          drawEnvelope(ctx, b, blinkSeal, burstProgress);
        } else if (b.kind === 'paper_note') {
          drawPaperNote(ctx, b);
        } else if (b.kind === 'kiss_shard') {
          drawFourPointShard(ctx, b.x, b.y, b.r * 1.15, b.angle, COL_WHITE);
        } else if (b.kind === 'arrow') {
          drawCupidArrow(ctx, b);
        } else if (b.kind === 'bubble') {
          const distToPop = b.popY !== undefined ? b.y - b.popY : 999;
          const nearPop = distToPop < 28;
          const popScale = nearPop ? 1 + (1 - Math.max(0, distToPop / 28)) * 0.24 : 1;
          ctx.save();
          ctx.translate(b.x, b.y);
          ctx.scale(popScale, popScale);
          if (nearPop) {
            // Subtle '+' splash anticipation inside bubble
            ctx.strokeStyle = COL_MUTED;
            ctx.lineWidth = 1;
            ctx.beginPath();
            ctx.moveTo(-4, 0);
            ctx.lineTo(4, 0);
            ctx.moveTo(0, -4);
            ctx.lineTo(0, 4);
            ctx.stroke();
          }
          ctx.strokeStyle = COL_BG;
          ctx.lineWidth = 3.2;
          ctx.beginPath();
          ctx.arc(0, 0, b.r, 0, Math.PI * 2);
          ctx.stroke();

          ctx.strokeStyle = b.accent ? COL_ACCENT : COL_WHITE;
          ctx.lineWidth = 2;
          ctx.beginPath();
          ctx.arc(0, 0, b.r, 0, Math.PI * 2);
          ctx.stroke();

          // Crisp specular crescent
          ctx.strokeStyle = COL_WHITE;
          ctx.lineWidth = 1.4;
          ctx.beginPath();
          ctx.arc(0, 0, b.r - 3, Math.PI * 1.12, Math.PI * 1.56);
          ctx.stroke();
          ctx.restore();
        } else if (b.kind === 'droplet') {
          ctx.save();
          ctx.translate(b.x, b.y);
          ctx.rotate(b.angle);
          ctx.fillStyle = b.accent ? COL_ACCENT : COL_WHITE;
          ctx.strokeStyle = COL_BG;
          ctx.lineWidth = 1.3;
          ctx.beginPath();
          ctx.moveTo(6.5, 0);
          ctx.quadraticCurveTo(0, -4.5, -5.5, 0);
          ctx.quadraticCurveTo(0, 4.5, 6.5, 0);
          ctx.closePath();
          ctx.fill();
          ctx.stroke();
          ctx.restore();
        } else if (b.kind === 'red_flag') {
          drawRedFlag(ctx, b);
        } else if (b.kind === 'diamond') {
          ctx.save();
          ctx.translate(b.x, b.y);
          ctx.rotate(b.angle);
          ctx.fillStyle = b.accent ? COL_ACCENT : COL_WHITE;
          ctx.strokeStyle = COL_BG;
          ctx.lineWidth = 1.5;
          ctx.beginPath();
          ctx.moveTo(0, -b.r * 1.3);
          ctx.lineTo(b.r * 0.9, 0);
          ctx.lineTo(0, b.r * 1.3);
          ctx.lineTo(-b.r * 0.9, 0);
          ctx.closePath();
          ctx.fill();
          ctx.stroke();
          if (b.accent) {
            ctx.fillStyle = COL_WHITE;
            ctx.fillRect(-1.2, -1.2, 2.4, 2.4);
          }
          ctx.restore();
        } else {
          // spark
          drawFourPointShard(ctx, b.x, b.y, b.r * 1.05, b.angle, COL_WHITE);
        }
      }

      // Rival monochrome ghost hearts
      (['1', '2', '3'] as PlayerId[]).forEach((id) => {
        if (id === currentPlayerId) return;
        const pos = heartsRef.current[id];
        if (!pos || !playersRef.current[id]?.connected) return;
        ctx.save();
        ctx.globalAlpha = 0.4;
        drawHeartShape(ctx, pos.x * LOGICAL_W, pos.y * LOGICAL_H, 8, COL_GHOST, COL_BG, 1);
        ctx.fillStyle = COL_GHOST;
        ctx.font = 'bold 9px monospace';
        ctx.textAlign = 'center';
        ctx.fillText(`P${id}`, pos.x * LOGICAL_W, pos.y * LOGICAL_H - 11);
        ctx.restore();
      });

      // Player soul heart
      if (!knockedOut) {
        if (grazeFlash > 0) {
          ctx.save();
          ctx.strokeStyle = `rgba(250, 204, 21, ${Math.min(1, grazeFlash * 4.5)})`;
          ctx.lineWidth = 2;
          ctx.beginPath();
          ctx.arc(hx, hy, GRAZE_RADIUS * 0.85, 0, Math.PI * 2);
          ctx.stroke();
          ctx.restore();
        }
        if (me?.buffShield) {
          ctx.save();
          ctx.translate(hx, hy);
          ctx.rotate(elapsedSec * 1.4);
          ctx.strokeStyle = COL_WHITE;
          ctx.lineWidth = 1.8;
          ctx.setLineDash([4, 3]);
          ctx.beginPath();
          ctx.arc(0, 0, 15, 0, Math.PI * 2);
          ctx.stroke();
          ctx.restore();
        }
        const flicker = now < iframeUntil && Math.floor(now / 70) % 2 === 0;
        if (!flicker) {
          drawHeartShape(ctx, hx, hy, 9.5, COL_ACCENT, COL_BG, 1.4);
          // Crisp tiny white glint
          ctx.fillStyle = COL_WHITE;
          ctx.beginPath();
          ctx.arc(hx - 2.3, hy - 2.5, 1.45, 0, Math.PI * 2);
          ctx.fill();

          if (isFocused) {
            ctx.fillStyle = COL_WHITE;
            ctx.beginPath();
            ctx.arc(hx, hy, 2.2, 0, Math.PI * 2);
            ctx.fill();
          }
        }
      } else {
        ctx.fillStyle = COL_ACCENT;
        ctx.font = 'bold 14px sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText('СМУЩЁН! Восстановление после волны…', LOGICAL_W / 2, LOGICAL_H / 2);
      }

      // Particles & floating texts
      for (const p of particles) {
        ctx.globalAlpha = Math.max(0, p.life / p.maxLife);
        ctx.fillStyle = p.color;
        ctx.fillRect(p.x - p.size / 2, p.y - p.size / 2, p.size, p.size);
      }
      ctx.globalAlpha = 1;

      for (const ft of texts) {
        ctx.globalAlpha = Math.min(1, ft.life * 2);
        ctx.font = 'bold 12px monospace';
        ctx.textAlign = 'center';
        ctx.strokeStyle = COL_BG;
        ctx.lineWidth = 3;
        ctx.strokeText(ft.text, ft.x, ft.y);
        ctx.fillStyle = ft.color;
        ctx.fillText(ft.text, ft.x, ft.y);
      }
      ctx.globalAlpha = 1;
      ctx.restore();

      rafId = requestAnimationFrame(tick);
    };

    rafId = requestAnimationFrame(tick);

    return () => {
      cancelAnimationFrame(rafId);
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('blur', onBlur);
      canvas.removeEventListener('pointerdown', onPointerDown);
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('pointerup', onPointerUp);
      window.removeEventListener('pointercancel', onPointerUp);
    };
  }, [wave.id, wave.seed, wave.pattern, wave.durationMs, wave.intensity, wave.calmModifier, currentPlayerId, heartsRef]);

  return (
    <div className="mx-auto w-full max-w-[460px]">
      <div className="mb-1 flex items-center justify-between gap-2 text-[11px] font-extrabold uppercase tracking-[0.14em]">
        <span className="truncate text-white">
          <span className="mr-1 text-[#ff3b6b]">◆</span>
          {wave.title}
        </span>
        <span className="shrink-0 text-[10px] text-[#a1a1aa]">WASD / Мышь • Shift</span>
      </div>

      {/* Crisp flat timer bar */}
      <div className="mb-1.5 h-2 w-full border-2 border-white bg-black">
        <div
          ref={progressRef}
          className="h-full bg-[#ff3b6b]"
          style={{ width: '100%' }}
        />
      </div>

      {/* Crisp minimalist Helltaker x Deltarune battle box */}
      <div className="relative overflow-hidden rounded-none border-[3px] border-white bg-black">
        <canvas
          ref={canvasRef}
          className="block aspect-[480/216] w-full cursor-crosshair touch-none"
        />
      </div>
    </div>
  );
}
