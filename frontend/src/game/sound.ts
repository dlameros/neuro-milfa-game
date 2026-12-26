import { Emotion } from '../types';

class SoundEngine {
  private ctx: AudioContext | null = null;
  private muted = false;

  constructor() {
    try {
      this.muted = localStorage.getItem('nm_muted') === '1';
    } catch {
      this.muted = false;
    }
  }

  isMuted(): boolean {
    return this.muted;
  }

  toggleMute(): boolean {
    this.muted = !this.muted;
    try {
      localStorage.setItem('nm_muted', this.muted ? '1' : '0');
    } catch {
      // ignore storage failure
    }
    return this.muted;
  }

  private ensureContext(): AudioContext | null {
    if (this.muted || typeof window === 'undefined') return null;
    if (!this.ctx) {
      const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return null;
      this.ctx = new AudioCtx();
    }
    if (this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  private tone(
    freq: number,
    duration: number,
    type: OscillatorType,
    volume: number,
    endFreq?: number,
    delay = 0,
  ): void {
    const ctx = this.ensureContext();
    if (!ctx) return;

    const now = ctx.currentTime + delay;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, now);
    if (endFreq !== undefined) {
      osc.frequency.exponentialRampToValueAtTime(Math.max(20, endFreq), now + duration);
    }
    gain.gain.setValueAtTime(volume, now);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);

    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + duration + 0.01);
  }

  playMenuTick(): void {
    this.tone(680, 0.045, 'square', 0.035, 820);
  }

  playSelect(): void {
    this.tone(520, 0.06, 'square', 0.04, 780);
    this.tone(880, 0.07, 'triangle', 0.045, 1040, 0.04);
  }

  playVoiceBlip(emotion: Emotion): void {
    if (emotion === 'blush') {
      this.tone(420 + Math.random() * 90, 0.045, 'triangle', 0.032, 520);
    } else if (emotion === 'angry') {
      this.tone(185 + Math.random() * 35, 0.05, 'sawtooth', 0.025, 150);
    } else if (emotion === 'smug') {
      this.tone(330 + Math.random() * 70, 0.048, 'square', 0.022, 410);
    } else {
      this.tone(290 + Math.random() * 60, 0.045, 'square', 0.024, 340);
    }
  }

  playCrit(): void {
    this.tone(660, 0.09, 'square', 0.05, 880);
    this.tone(990, 0.12, 'triangle', 0.06, 1320, 0.06);
    this.tone(1320, 0.2, 'sine', 0.06, 1760, 0.12);
  }

  playGraze(): void {
    this.tone(1180, 0.055, 'triangle', 0.04, 1680);
  }

  playHit(): void {
    this.tone(160, 0.18, 'sawtooth', 0.08, 48);
    this.tone(110, 0.14, 'square', 0.055, 42, 0.02);
  }

  playCleanDodge(): void {
    [523.25, 659.25, 783.99, 1046.5].forEach((f, i) => {
      this.tone(f, 0.14, 'triangle', 0.05, undefined, i * 0.07);
    });
  }

  playWin(): void {
    [523.25, 659.25, 783.99, 987.77, 1046.5, 1318.5].forEach((f, i) => {
      this.tone(f, 0.22, 'triangle', 0.06, undefined, i * 0.09);
    });
  }
}

export const sound = new SoundEngine();
