import { BattlePhase, Emotion } from '../types';

const NOTE_HZ = {
  // Calm lounge-chip motif (C minor / A-flat / F minor / G7)
  C2: 65.41,
  D2: 73.42,
  Eb2: 77.78,
  F2: 87.31,
  G2: 98.0,
  Ab2: 103.83,
  Bb2: 116.54,
  B2: 123.47,
  C3: 130.81,
  Eb3: 155.56,
  F3: 174.61,
  G3: 196.0,
  Ab3: 207.65,
  Bb3: 233.08,
  B3: 246.94,
  C4: 261.63,
  D4: 293.66,
  Eb4: 311.13,
  F4: 349.23,
  G4: 392.0,
  Ab4: 415.3,
  Bb4: 466.16,
  C5: 523.25,
  D5: 587.33,
  Eb5: 622.25,
  F5: 698.46,
  G5: 783.99,
};

// Original Deltarune-inspired lounge-boss 32-step (2-bar @ 16th) chiptune loop
const BASS_NEUTRAL = [
  NOTE_HZ.C2, 0, NOTE_HZ.C3, 0, NOTE_HZ.C2, 0, NOTE_HZ.Eb2, 0,
  NOTE_HZ.Ab2, 0, NOTE_HZ.Eb3, 0, NOTE_HZ.Ab2, 0, NOTE_HZ.G2, 0,
  NOTE_HZ.F2, 0, NOTE_HZ.C3, 0, NOTE_HZ.F2, 0, NOTE_HZ.Ab2, 0,
  NOTE_HZ.G2, 0, NOTE_HZ.G3, 0, NOTE_HZ.G2, 0, NOTE_HZ.B2, 0,
];

const BASS_ANGRY = [
  NOTE_HZ.C2, NOTE_HZ.C2, 0, NOTE_HZ.C3, NOTE_HZ.D2, 0, NOTE_HZ.Eb2, 0,
  NOTE_HZ.F2, NOTE_HZ.F2, 0, NOTE_HZ.C3, NOTE_HZ.Ab2, 0, NOTE_HZ.G2, 0,
  NOTE_HZ.Ab2, NOTE_HZ.Ab2, 0, NOTE_HZ.Eb3, NOTE_HZ.F2, 0, NOTE_HZ.G2, 0,
  NOTE_HZ.G2, NOTE_HZ.B2, 0, NOTE_HZ.G3, NOTE_HZ.G2, 0, NOTE_HZ.F2, 0,
];

const ARP_CALM = [
  NOTE_HZ.C4, 0, NOTE_HZ.Eb4, 0, NOTE_HZ.G4, 0, NOTE_HZ.Bb4, 0,
  NOTE_HZ.Ab4, 0, NOTE_HZ.G4, 0, NOTE_HZ.Eb4, 0, 0, 0,
  NOTE_HZ.F4, 0, NOTE_HZ.Ab4, 0, NOTE_HZ.C5, 0, NOTE_HZ.Bb4, 0,
  NOTE_HZ.G4, 0, NOTE_HZ.F4, 0, NOTE_HZ.D4, 0, NOTE_HZ.B3, 0,
];

const LEAD_DODGE = [
  NOTE_HZ.G4, 0, NOTE_HZ.C5, 0, NOTE_HZ.Eb5, NOTE_HZ.D5, NOTE_HZ.C5, 0,
  NOTE_HZ.Bb4, 0, NOTE_HZ.Ab4, 0, NOTE_HZ.G4, 0, NOTE_HZ.Eb4, 0,
  NOTE_HZ.F4, 0, NOTE_HZ.Ab4, 0, NOTE_HZ.C5, 0, NOTE_HZ.F5, NOTE_HZ.Eb5,
  NOTE_HZ.D5, 0, NOTE_HZ.C5, 0, NOTE_HZ.B3, 0, NOTE_HZ.G4, 0,
];

class SoundEngine {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private musicGain: GainNode | null = null;
  private sfxGain: GainNode | null = null;
  private noiseBuffer: AudioBuffer | null = null;

  private muted = false;
  private unlocked = false;
  private musicTimer: number | null = null;
  private nextStepTime = 0;
  private stepIndex = 0;
  private phase: BattlePhase = 'action';
  private emotion: Emotion = 'neutral';
  private visibilityBound = false;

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

  unlock(onRunning?: () => void): boolean {
    this.unlocked = true;
    this.bindVisibility();
    const ctx = this.ensureContext();
    if (!ctx) return false;
    if (ctx.state === 'running') {
      this.syncMusicLoop();
      onRunning?.();
      return true;
    }
    if (ctx.state === 'suspended') {
      ctx
        .resume()
        .then(() => {
          if (ctx.state === 'running') {
            this.syncMusicLoop();
            onRunning?.();
          }
        })
        .catch(() => {});
    }
    return false;
  }

  toggleMute(): boolean {
    this.muted = !this.muted;
    try {
      localStorage.setItem('nm_muted', this.muted ? '1' : '0');
    } catch {
      // ignore storage failure
    }
    if (this.masterGain && this.ctx) {
      this.masterGain.gain.setTargetAtTime(this.muted ? 0 : 1, this.ctx.currentTime, 0.02);
    }
    if (this.muted) {
      this.stopMusicLoop();
    } else if (this.unlocked) {
      const ctx = this.ensureContext();
      if (ctx && ctx.state === 'suspended') {
        ctx.resume().catch(() => {});
      }
      this.syncMusicLoop();
    }
    return this.muted;
  }

  setMusicState(phase: BattlePhase, emotion: Emotion): void {
    this.phase = phase;
    this.emotion = emotion;
    if (!this.unlocked) return;
    this.syncMusicLoop();
  }

  private bindVisibility(): void {
    if (this.visibilityBound || typeof document === 'undefined') return;
    this.visibilityBound = true;
    document.addEventListener('visibilitychange', () => {
      if (document.hidden) {
        this.stopMusicLoop();
      } else if (this.unlocked && !this.muted) {
        if (this.ctx && this.ctx.state === 'suspended') {
          this.ctx.resume().catch(() => {});
        }
        this.syncMusicLoop();
      }
    });
  }

  private ensureContext(): AudioContext | null {
    if (typeof window === 'undefined') return null;
    if (!this.ctx) {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return null;
      try {
        this.ctx = new AudioCtx();
      } catch {
        return null;
      }

      this.masterGain = this.ctx.createGain();
      this.masterGain.gain.value = this.muted ? 0 : 1;
      this.masterGain.connect(this.ctx.destination);

      this.musicGain = this.ctx.createGain();
      this.musicGain.gain.value = 0.28;
      this.musicGain.connect(this.masterGain);

      this.sfxGain = this.ctx.createGain();
      this.sfxGain.gain.value = 0.85;
      this.sfxGain.connect(this.masterGain);

      // Short white noise buffer for retro hi-hat ticks
      const sampleRate = this.ctx.sampleRate;
      const length = Math.floor(sampleRate * 0.08);
      const buffer = this.ctx.createBuffer(1, length, sampleRate);
      const data = buffer.getChannelData(0);
      for (let i = 0; i < length; i += 1) {
        data[i] = Math.random() * 2 - 1;
      }
      this.noiseBuffer = buffer;
    }
    return this.ctx;
  }

  private getSfxTarget(): { ctx: AudioContext; out: AudioNode } | null {
    if (this.muted || !this.unlocked) return null;
    const ctx = this.ensureContext();
    if (!ctx || !this.sfxGain) return null;
    if (ctx.state === 'suspended') {
      ctx.resume().catch(() => {});
    }
    return { ctx, out: this.sfxGain };
  }

  private syncMusicLoop(): void {
    const shouldPlay =
      this.unlocked &&
      !this.muted &&
      this.phase !== 'gameover' &&
      this.phase !== 'lobby' &&
      (typeof document === 'undefined' || !document.hidden);

    if (!shouldPlay) {
      this.stopMusicLoop();
      return;
    }
    if (this.musicTimer !== null) return;

    const ctx = this.ensureContext();
    if (!ctx) return;

    this.nextStepTime = ctx.currentTime + 0.06;
    this.musicTimer = window.setInterval(() => this.scheduleMusicSteps(), 40);
  }

  private stopMusicLoop(): void {
    if (this.musicTimer !== null) {
      window.clearInterval(this.musicTimer);
      this.musicTimer = null;
    }
  }

  private scheduleMusicSteps(): void {
    if (
      this.muted ||
      !this.unlocked ||
      this.phase === 'gameover' ||
      this.phase === 'lobby' ||
      (typeof document !== 'undefined' && document.hidden)
    ) {
      this.stopMusicLoop();
      return;
    }
    const ctx = this.ensureContext();
    if (!ctx || !this.musicGain || ctx.state !== 'running') return;

    const bpm = this.phase === 'dodge' ? 144 : this.emotion === 'angry' ? 134 : 126;
    const stepDuration = 60 / bpm / 4; // 16th notes
    const lookaheadSec = 0.14;

    // Prevent catch-up oscillator storms after tab throttling or OS sleep
    if (this.nextStepTime < ctx.currentTime - 0.05) {
      this.nextStepTime = ctx.currentTime + 0.02;
    }

    while (this.nextStepTime < ctx.currentTime + lookaheadSec) {
      this.playMusicStep(ctx, this.musicGain, this.stepIndex, this.nextStepTime, stepDuration);
      this.nextStepTime += stepDuration;
      this.stepIndex = (this.stepIndex + 1) % 32;
    }
  }

  private playMusicStep(
    ctx: AudioContext,
    out: AudioNode,
    step: number,
    time: number,
    stepDur: number,
  ): void {
    const isDodge = this.phase === 'dodge';
    const bassLine = this.emotion === 'angry' ? BASS_ANGRY : BASS_NEUTRAL;
    const bassFreq = bassLine[step];
    if (bassFreq > 0) {
      this.scheduleOsc(
        ctx,
        out,
        bassFreq,
        time,
        stepDur * 1.45,
        this.emotion === 'angry' ? 'sawtooth' : 'triangle',
        isDodge ? 0.2 : 0.16,
      );
    }

    const arpFreq = ARP_CALM[step];
    if (arpFreq > 0) {
      this.scheduleOsc(
        ctx,
        out,
        arpFreq,
        time,
        stepDur * 1.1,
        'square',
        isDodge ? 0.045 : 0.032,
      );
    }

    if (isDodge) {
      const leadFreq = LEAD_DODGE[step];
      if (leadFreq > 0) {
        this.scheduleOsc(ctx, out, leadFreq, time, stepDur * 1.35, 'triangle', 0.11);
      }
    }

    // Soft kick on beats
    if (step % 8 === 0 || (isDodge && step % 8 === 6)) {
      this.scheduleOsc(ctx, out, 110, time, 0.09, 'sine', isDodge ? 0.2 : 0.12, 42);
    }

    // Crisp retro hi-hat
    if (this.noiseBuffer && (step % 4 === 2 || (isDodge && step % 2 === 1))) {
      const src = ctx.createBufferSource();
      src.buffer = this.noiseBuffer;
      const filter = ctx.createBiquadFilter();
      filter.type = 'highpass';
      filter.frequency.value = 5500;
      const gain = ctx.createGain();
      gain.gain.setValueAtTime(0.0001, time);
      gain.gain.linearRampToValueAtTime(isDodge ? 0.045 : 0.022, time + 0.002);
      gain.gain.exponentialRampToValueAtTime(0.0001, time + 0.036);
      src.connect(filter);
      filter.connect(gain);
      gain.connect(out);
      src.onended = () => {
        src.disconnect();
        filter.disconnect();
        gain.disconnect();
      };
      src.start(time);
      src.stop(time + 0.042);
    }
  }

  private scheduleOsc(
    ctx: AudioContext,
    out: AudioNode,
    freq: number,
    startTime: number,
    duration: number,
    type: OscillatorType,
    volume: number,
    endFreq?: number,
  ): void {
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, startTime);
    if (endFreq !== undefined) {
      osc.frequency.exponentialRampToValueAtTime(Math.max(20, endFreq), startTime + duration);
    }
    const attack = Math.min(0.003, duration * 0.2);
    gain.gain.setValueAtTime(0.0001, startTime);
    gain.gain.linearRampToValueAtTime(volume, startTime + attack);
    gain.gain.exponentialRampToValueAtTime(0.0001, startTime + duration);
    osc.connect(gain);
    gain.connect(out);
    osc.onended = () => {
      osc.disconnect();
      gain.disconnect();
    };
    osc.start(startTime);
    osc.stop(startTime + duration + 0.015);
  }

  private tone(
    freq: number,
    duration: number,
    type: OscillatorType,
    volume: number,
    endFreq?: number,
    delay = 0,
  ): void {
    const target = this.getSfxTarget();
    if (!target) return;
    this.scheduleOsc(
      target.ctx,
      target.out,
      freq,
      target.ctx.currentTime + delay,
      duration,
      type,
      volume,
      endFreq,
    );
  }

  playMenuTick(): void {
    this.tone(680, 0.045, 'square', 0.04, 820);
  }

  playSelect(): void {
    this.tone(520, 0.06, 'square', 0.045, 780);
    this.tone(880, 0.07, 'triangle', 0.05, 1040, 0.04);
  }

  playCancel(): void {
    this.tone(360, 0.06, 'square', 0.04, 210);
  }

  playItem(): void {
    this.tone(587.33, 0.08, 'triangle', 0.055, 659.25);
    this.tone(880, 0.14, 'triangle', 0.06, 1174.66, 0.06);
  }

  playWaveStart(): void {
    this.tone(240, 0.12, 'sawtooth', 0.055, 520);
    this.tone(320, 0.14, 'square', 0.045, 740, 0.05);
  }

  playKnockout(): void {
    this.tone(260, 0.14, 'sawtooth', 0.08, 120);
    this.tone(180, 0.24, 'square', 0.07, 55, 0.1);
  }

  playVoiceBlip(emotion: Emotion): void {
    if (emotion === 'blush') {
      this.tone(420 + Math.random() * 90, 0.045, 'triangle', 0.036, 520);
    } else if (emotion === 'angry') {
      this.tone(185 + Math.random() * 35, 0.05, 'sawtooth', 0.028, 150);
    } else if (emotion === 'smug') {
      this.tone(330 + Math.random() * 70, 0.048, 'square', 0.025, 410);
    } else {
      this.tone(290 + Math.random() * 60, 0.045, 'square', 0.026, 340);
    }
  }

  playCrit(): void {
    this.tone(660, 0.09, 'square', 0.055, 880);
    this.tone(990, 0.12, 'triangle', 0.065, 1320, 0.06);
    this.tone(1320, 0.2, 'sine', 0.065, 1760, 0.12);
  }

  playGraze(): void {
    this.tone(1180, 0.055, 'triangle', 0.045, 1680);
  }

  playHit(): void {
    this.tone(160, 0.18, 'sawtooth', 0.085, 48);
    this.tone(110, 0.14, 'square', 0.06, 42, 0.02);
  }

  playCleanDodge(): void {
    [523.25, 659.25, 783.99, 1046.5].forEach((f, i) => {
      this.tone(f, 0.14, 'triangle', 0.055, undefined, i * 0.07);
    });
  }

  playWin(): void {
    this.stopMusicLoop();
    [523.25, 659.25, 783.99, 987.77, 1046.5, 1318.5].forEach((f, i) => {
      this.tone(f, 0.22, 'triangle', 0.065, undefined, i * 0.09);
    });
  }
}

export const sound = new SoundEngine();
