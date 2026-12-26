import { useEffect, useRef } from 'react';
import { ActiveWave, HeartPos, PLAYER_ACCENTS, PlayerId, PlayerState } from '../types';
import { sound } from './sound';

const LOGICAL_W = 480;
const LOGICAL_H = 216;
const HEART_RADIUS = 6;
const GRAZE_RADIUS = 23;
const PLAYER_SPEED = 205;
const FOCUS_SPEED = 110;
const IFRAME_MS = 850;

interface BulletArenaProps {
  wave: ActiveWave;
  currentPlayerId: PlayerId;
  players: Record<PlayerId, PlayerState>;
  heartsRef: React.MutableRefObject<Partial<Record<PlayerId, HeartPos>>>;
  onMove: (x: number, y: number) => void;
  onGraze: () => void;
  onHit: (damage: number) => void;
}

interface Bullet {
  x: number;
  y: number;
  vx: number;
  vy: number;
  r: number;
  kind: 'heart' | 'needle' | 'diamond' | 'bubble';
  color: string;
  angle: number;
  spin: number;
  damage: number;
  grazed: boolean;
  bounce?: boolean;
}

interface Telegraph {
  x: number;
  y: number;
  horizontal: boolean;
  timer: number;
  maxTimer: number;
  speed: number;
  dir: number;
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

function drawHeartShape(ctx: CanvasRenderingContext2D, x: number, y: number, size: number, fill: string, glow?: string) {
  ctx.save();
  ctx.translate(x, y);
  if (glow) {
    ctx.shadowColor = glow;
    ctx.shadowBlur = 10;
  }
  ctx.fillStyle = fill;
  ctx.beginPath();
  const s = size;
  ctx.moveTo(0, s * 0.45);
  ctx.bezierCurveTo(-s * 1.1, -s * 0.2, -s * 0.9, -s * 1.15, 0, -s * 0.35);
  ctx.bezierCurveTo(s * 0.9, -s * 1.15, s * 1.1, -s * 0.2, 0, s * 0.45);
  ctx.closePath();
  ctx.fill();
  ctx.restore();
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

    const rng = mulberry32(wave.seed);
    const speedMult = (wave.calmModifier ? 0.72 : 1) * (1 + (wave.intensity - 1) * 0.16);
    const spawnMult = wave.calmModifier ? 0.78 : 1 + (wave.intensity - 1) * 0.2;

    const keys = new Set<string>();
    let pointerTarget: { x: number; y: number } | null = null;
    let hx = LOGICAL_W / 2;
    let hy = LOGICAL_H / 2 + 12;
    let lastNetSend = 0;
    let iframeUntil = 0;
    let shake = 0;
    let hitFlash = 0;
    let grazeFlash = 0;

    const bullets: Bullet[] = [];
    const telegraphs: Telegraph[] = [];
    const particles: Particle[] = [];
    const texts: FloatingText[] = [];
    let spawnAcc = 0;
    let rafId = 0;
    let prevTime = performance.now();
    const startWall = Date.now();

    const spawnParticles = (x: number, y: number, color: string, count: number, spd: number) => {
      for (let i = 0; i < count; i += 1) {
        const a = Math.random() * Math.PI * 2;
        const v = spd * (0.4 + Math.random() * 0.8);
        particles.push({
          x,
          y,
          vx: Math.cos(a) * v,
          vy: Math.sin(a) * v,
          life: 0.35 + Math.random() * 0.2,
          maxLife: 0.55,
          color,
          size: 2 + Math.random() * 2.5,
        });
      }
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
      const x = ((clientX - rect.left) / rect.width) * LOGICAL_W;
      const y = ((clientY - rect.top) / rect.height) * LOGICAL_H;
      pointerTarget = {
        x: Math.max(14, Math.min(LOGICAL_W - 14, x)),
        y: Math.max(14, Math.min(LOGICAL_H - 14, y)),
      };
    };

    let dragging = false;
    const onPointerDown = (e: PointerEvent) => {
      dragging = true;
      setPointerFromEvent(e.clientX, e.clientY);
    };
    const onPointerMove = (e: PointerEvent) => {
      if (!dragging) return;
      setPointerFromEvent(e.clientX, e.clientY);
    };
    const onPointerUp = () => {
      dragging = false;
      pointerTarget = null;
    };

    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    canvas.addEventListener('pointerdown', onPointerDown);
    window.addEventListener('pointermove', onPointerMove);
    window.addEventListener('pointerup', onPointerUp);

    const spawnPattern = (dt: number) => {
      spawnAcc += dt * spawnMult;
      if (wave.pattern === 'hearts') {
        if (spawnAcc >= 0.34) {
          spawnAcc = 0;
          const fromTop = rng() < 0.65;
          if (fromTop) {
            const x = 24 + rng() * (LOGICAL_W - 48);
            bullets.push({
              x,
              y: -14,
              vx: (rng() - 0.5) * 40 * speedMult,
              vy: (78 + rng() * 44) * speedMult,
              r: 8.5,
              kind: 'heart',
              color: rng() < 0.3 ? '#fde68a' : '#fb7185',
              angle: 0,
              spin: (rng() - 0.5) * 2.4,
              damage: 13,
              grazed: false,
            });
          } else {
            const left = rng() < 0.5;
            const y = 24 + rng() * (LOGICAL_H - 48);
            bullets.push({
              x: left ? -14 : LOGICAL_W + 14,
              y,
              vx: (left ? 1 : -1) * (95 + rng() * 45) * speedMult,
              vy: Math.sin(y) * 28,
              r: 8.5,
              kind: 'heart',
              color: '#f472b6',
              angle: 0,
              spin: 0,
              damage: 13,
              grazed: false,
            });
          }
        }
      } else if (wave.pattern === 'needles') {
        if (spawnAcc >= 0.52) {
          spawnAcc = 0;
          const horizontal = rng() < 0.65;
          if (horizontal) {
            const y = 24 + rng() * (LOGICAL_H - 48);
            const dir = rng() < 0.5 ? 1 : -1;
            telegraphs.push({ x: 0, y, horizontal: true, timer: 0.55, maxTimer: 0.55, speed: 300 * speedMult, dir });
          } else {
            const x = 36 + rng() * (LOGICAL_W - 72);
            const dir = rng() < 0.5 ? 1 : -1;
            telegraphs.push({ x, y: 0, horizontal: false, timer: 0.55, maxTimer: 0.55, speed: 245 * speedMult, dir });
          }
        }
      } else if (wave.pattern === 'storm') {
        if (spawnAcc >= 0.72) {
          spawnAcc = 0;
          const cx = rng() < 0.5 ? 40 + rng() * 140 : LOGICAL_W - 40 - rng() * 140;
          const cy = 22 + rng() * 55;
          const count = wave.calmModifier ? 6 : 8;
          const baseA = rng() * Math.PI * 2;
          for (let i = 0; i < count; i += 1) {
            const a = baseA + (i / count) * Math.PI * 2;
            const v = (118 + rng() * 25) * speedMult;
            bullets.push({
              x: cx,
              y: cy,
              vx: Math.cos(a) * v,
              vy: Math.sin(a) * v,
              r: 6.5,
              kind: 'diamond',
              color: i % 2 === 0 ? '#fb7185' : '#fde047',
              angle: a,
              spin: 4,
              damage: 16,
              grazed: false,
            });
          }
        }
      } else {
        // bubbles
        if (spawnAcc >= 0.45) {
          spawnAcc = 0;
          const left = rng() < 0.5;
          const x = left ? 10 : LOGICAL_W - 10;
          const y = 30 + rng() * (LOGICAL_H - 60);
          bullets.push({
            x,
            y,
            vx: (left ? 1 : -1) * (90 + rng() * 48) * speedMult,
            vy: (rng() < 0.5 ? -1 : 1) * (62 + rng() * 38) * speedMult,
            r: 8,
            kind: 'bubble',
            color: rng() < 0.4 ? '#f5d0fe' : '#fbbf24',
            angle: 0,
            spin: 0,
            damage: 12,
            grazed: false,
            bounce: true,
          });
        }
      }
    };

    const tick = (now: number) => {
      const dt = Math.min(0.05, (now - prevTime) / 1000);
      prevTime = now;
      const elapsed = Date.now() - startWall;
      const pct = Math.max(0, 1 - elapsed / wave.durationMs);
      if (progressRef.current) {
        progressRef.current.style.width = `${pct * 100}%`;
      }

      const me = playersRef.current[currentPlayerId];
      const knockedOut = Boolean(me?.knockedOutInWave);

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
          const spd = keys.has('ShiftLeft') || keys.has('ShiftRight') ? FOCUS_SPEED : PLAYER_SPEED;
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
        hx = Math.max(12, Math.min(LOGICAL_W - 12, hx));
        hy = Math.max(12, Math.min(LOGICAL_H - 12, hy));
      }

      if (now - lastNetSend > 75) {
        lastNetSend = now;
        callbacksRef.current.onMove(hx / LOGICAL_W, hy / LOGICAL_H);
      }

      spawnPattern(dt);

      // Update telegraphs
      for (let i = telegraphs.length - 1; i >= 0; i -= 1) {
        const t = telegraphs[i];
        t.timer -= dt;
        if (t.timer <= 0) {
          telegraphs.splice(i, 1);
          if (t.horizontal) {
            bullets.push({
              x: t.dir > 0 ? -18 : LOGICAL_W + 18,
              y: t.y,
              vx: t.dir * t.speed,
              vy: 0,
              r: 6,
              kind: 'needle',
              color: '#f472b6',
              angle: t.dir > 0 ? 0 : Math.PI,
              spin: 0,
              damage: 15,
              grazed: false,
            });
          } else {
            bullets.push({
              x: t.x,
              y: t.dir > 0 ? -18 : LOGICAL_H + 18,
              vx: 0,
              vy: t.dir * t.speed,
              r: 6,
              kind: 'needle',
              color: '#fde047',
              angle: t.dir > 0 ? Math.PI / 2 : -Math.PI / 2,
              spin: 0,
              damage: 15,
              grazed: false,
            });
          }
        }
      }

      // Update bullets & collision
      for (let i = bullets.length - 1; i >= 0; i -= 1) {
        const b = bullets[i];
        b.x += b.vx * dt;
        b.y += b.vy * dt;
        b.angle += b.spin * dt;

        if (b.bounce) {
          if (b.y < 10 && b.vy < 0) b.vy *= -1;
          if (b.y > LOGICAL_H - 10 && b.vy > 0) b.vy *= -1;
        }

        if (b.x < -40 || b.x > LOGICAL_W + 40 || b.y < -40 || b.y > LOGICAL_H + 40) {
          bullets.splice(i, 1);
          continue;
        }

        if (!knockedOut) {
          const dist = Math.hypot(b.x - hx, b.y - hy);
          if (dist < b.r + HEART_RADIUS) {
            if (now >= iframeUntil) {
              iframeUntil = now + IFRAME_MS;
              shake = 7;
              hitFlash = 0.25;
              sound.playHit();
              spawnParticles(hx, hy, '#fb7185', 14, 150);
              const effDmg = me?.buffShield ? Math.max(4, Math.round(b.damage * 0.5)) : b.damage;
              texts.push({ x: hx, y: hy - 12, text: `−${effDmg}`, color: '#fda4af', life: 0.7 });
              callbacksRef.current.onHit(b.damage);
            }
            bullets.splice(i, 1);
            continue;
          } else if (!b.grazed && dist < b.r + GRAZE_RADIUS) {
            b.grazed = true;
            grazeFlash = 0.22;
            sound.playGraze();
            spawnParticles((hx + b.x) / 2, (hy + b.y) / 2, '#fde047', 6, 85);
            texts.push({ x: hx, y: hy - 14, text: '+4 TP', color: '#fde047', life: 0.5 });
            callbacksRef.current.onGraze();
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

      // RENDER
      ctx.save();
      if (shake > 0.1) {
        ctx.translate((Math.random() - 0.5) * shake * 2, (Math.random() - 0.5) * shake * 2);
      }

      // Arena dark background + subtle grid
      ctx.fillStyle = '#07040b';
      ctx.fillRect(0, 0, LOGICAL_W, LOGICAL_H);
      ctx.strokeStyle = 'rgba(244, 114, 182, 0.06)';
      ctx.lineWidth = 1;
      for (let gx = 40; gx < LOGICAL_W; gx += 40) {
        ctx.beginPath();
        ctx.moveTo(gx, 0);
        ctx.lineTo(gx, LOGICAL_H);
        ctx.stroke();
      }
      for (let gy = 36; gy < LOGICAL_H; gy += 36) {
        ctx.beginPath();
        ctx.moveTo(0, gy);
        ctx.lineTo(LOGICAL_W, gy);
        ctx.stroke();
      }

      if (hitFlash > 0) {
        ctx.fillStyle = `rgba(225, 29, 72, ${hitFlash * 0.9})`;
        ctx.fillRect(0, 0, LOGICAL_W, LOGICAL_H);
      }

      // Telegraphs
      for (const t of telegraphs) {
        const blink = Math.sin(t.timer * 34) > 0 ? 0.7 : 0.25;
        ctx.save();
        ctx.strokeStyle = `rgba(251, 191, 36, ${blink})`;
        ctx.setLineDash([6, 6]);
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        if (t.horizontal) {
          ctx.moveTo(0, t.y);
          ctx.lineTo(LOGICAL_W, t.y);
        } else {
          ctx.moveTo(t.x, 0);
          ctx.lineTo(t.x, LOGICAL_H);
        }
        ctx.stroke();
        ctx.setLineDash([]);
        ctx.fillStyle = '#fde047';
        ctx.font = 'bold 12px monospace';
        if (t.horizontal) {
          ctx.fillText('!', t.dir > 0 ? 8 : LOGICAL_W - 14, t.y + 4);
        } else {
          ctx.fillText('!', t.x - 3, t.dir > 0 ? 14 : LOGICAL_H - 6);
        }
        ctx.restore();
      }

      // Bullets
      for (const b of bullets) {
        if (b.kind === 'heart') {
          drawHeartShape(ctx, b.x, b.y, b.r * 1.15, b.color, b.color);
        } else if (b.kind === 'needle') {
          ctx.save();
          ctx.translate(b.x, b.y);
          ctx.rotate(b.angle);
          ctx.shadowColor = b.color;
          ctx.shadowBlur = 8;
          ctx.fillStyle = b.color;
          ctx.beginPath();
          ctx.moveTo(14, 0);
          ctx.lineTo(-10, -4.5);
          ctx.lineTo(-6, 0);
          ctx.lineTo(-10, 4.5);
          ctx.closePath();
          ctx.fill();
          ctx.restore();
        } else if (b.kind === 'diamond') {
          ctx.save();
          ctx.translate(b.x, b.y);
          ctx.rotate(b.angle);
          ctx.shadowColor = b.color;
          ctx.shadowBlur = 8;
          ctx.fillStyle = b.color;
          ctx.beginPath();
          ctx.moveTo(0, -b.r * 1.2);
          ctx.lineTo(b.r * 0.9, 0);
          ctx.lineTo(0, b.r * 1.2);
          ctx.lineTo(-b.r * 0.9, 0);
          ctx.closePath();
          ctx.fill();
          ctx.restore();
        } else {
          ctx.save();
          ctx.shadowColor = b.color;
          ctx.shadowBlur = 9;
          ctx.strokeStyle = b.color;
          ctx.fillStyle = 'rgba(255,255,255,0.14)';
          ctx.lineWidth = 2;
          ctx.beginPath();
          ctx.arc(b.x, b.y, b.r, 0, Math.PI * 2);
          ctx.fill();
          ctx.stroke();
          ctx.restore();
        }
      }

      // Rival ghost hearts
      (['1', '2', '3'] as PlayerId[]).forEach((id) => {
        if (id === currentPlayerId) return;
        const pos = heartsRef.current[id];
        if (!pos || !playersRef.current[id]?.connected) return;
        ctx.save();
        ctx.globalAlpha = 0.42;
        drawHeartShape(ctx, pos.x * LOGICAL_W, pos.y * LOGICAL_H, 8, PLAYER_ACCENTS[id].heartHex);
        ctx.fillStyle = '#fff';
        ctx.font = 'bold 9px sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText(`P${id}`, pos.x * LOGICAL_W, pos.y * LOGICAL_H - 11);
        ctx.restore();
      });

      // Player heart
      if (!knockedOut) {
        if (grazeFlash > 0) {
          ctx.save();
          ctx.strokeStyle = `rgba(253, 224, 71, ${grazeFlash * 3.5})`;
          ctx.lineWidth = 2;
          ctx.beginPath();
          ctx.arc(hx, hy, GRAZE_RADIUS * 0.85, 0, Math.PI * 2);
          ctx.stroke();
          ctx.restore();
        }
        if (me?.buffShield) {
          ctx.save();
          ctx.strokeStyle = 'rgba(125, 211, 252, 0.75)';
          ctx.lineWidth = 2;
          ctx.setLineDash([4, 3]);
          ctx.beginPath();
          ctx.arc(hx, hy, 15, 0, Math.PI * 2);
          ctx.stroke();
          ctx.restore();
        }
        const flicker = now < iframeUntil && Math.floor(now / 70) % 2 === 0;
        if (!flicker) {
          const heartColor = PLAYER_ACCENTS[currentPlayerId].heartHex;
          drawHeartShape(ctx, hx, hy, 9.5, heartColor, heartColor);
          ctx.fillStyle = '#fff';
          ctx.beginPath();
          ctx.arc(hx, hy - 1, 2, 0, Math.PI * 2);
          ctx.fill();
        }
      } else {
        ctx.fillStyle = 'rgba(251, 113, 133, 0.85)';
        ctx.font = 'bold 14px sans-serif';
        ctx.textAlign = 'center';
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
        ctx.fillStyle = ft.color;
        ctx.font = 'bold 12px sans-serif';
        ctx.textAlign = 'center';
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
      canvas.removeEventListener('pointerdown', onPointerDown);
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('pointerup', onPointerUp);
    };
  }, [wave.id, wave.seed, wave.pattern, wave.durationMs, wave.intensity, wave.calmModifier, currentPlayerId, heartsRef]);

  return (
    <div className="mx-auto w-full max-w-[460px]">
      <div className="mb-1 flex items-center justify-between gap-2 text-[11px] font-extrabold uppercase tracking-[0.14em]">
        <span className="truncate text-rose-300">⚡ {wave.title}</span>
        <span className="shrink-0 text-[10px] text-amber-300/90">WASD / Мышь • Shift</span>
      </div>

      {/* Timer bar */}
      <div className="mb-1 h-1.5 w-full overflow-hidden rounded-full bg-white/10">
        <div
          ref={progressRef}
          className="h-full bg-gradient-to-r from-rose-500 via-amber-300 to-fuchsia-400"
          style={{ width: '100%' }}
        />
      </div>

      {/* Iconic white/rose Deltarune battle box */}
      <div className="relative overflow-hidden rounded-sm border-[3px] border-white bg-black shadow-[0_0_28px_rgba(244,63,94,0.3)]">
        <canvas
          ref={canvasRef}
          className="block aspect-[480/216] w-full cursor-crosshair touch-none"
        />
      </div>
    </div>
  );
}
