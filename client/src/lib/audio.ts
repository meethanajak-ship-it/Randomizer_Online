/**
 * Procedural Web Audio API SFX synthesizer for RANDOMIZER ONLINE (Phase 5).
 * Generates crisp retro × sci-fi sound effects without external audio assets.
 * Respects browser autoplay rules and persists mute state in localStorage.
 */

export type SfxKind =
  | 'hit'
  | 'crit'
  | 'miss'
  | 'skill'
  | 'castStart'
  | 'heal'
  | 'pickup'
  | 'levelUp'
  | 'diceRoll'
  | 'fieldShift'
  | 'bossWarn'
  | 'bossSlam'
  | 'legendary'
  | 'warp'
  | 'skillUp';

const MUTE_STORAGE_KEY = 'randomizer_online_muted';
const MASTER_VOLUME = 0.22;

const MIN_GAP_MS: Readonly<Record<SfxKind, number>> = {
  hit: 55,
  crit: 70,
  miss: 80,
  skill: 90,
  castStart: 180,
  heal: 120,
  pickup: 75,
  levelUp: 300,
  diceRoll: 200,
  fieldShift: 500,
  bossWarn: 700,
  bossSlam: 400,
  legendary: 900,
  warp: 400,
  skillUp: 180,
};

function readInitialMute(): boolean {
  try {
    return window.localStorage.getItem(MUTE_STORAGE_KEY) === '1';
  } catch {
    return false;
  }
}

class SoundEngine {
  private ctx: AudioContext | null = null;
  private master: GainNode | null = null;
  private muted: boolean = readInitialMute();
  private readonly lastPlayedAt: Partial<Record<SfxKind, number>> = {};

  isMuted(): boolean {
    return this.muted;
  }

  setMuted(next: boolean): void {
    this.muted = next;
    try {
      window.localStorage.setItem(MUTE_STORAGE_KEY, next ? '1' : '0');
    } catch {
      // Ignore storage failures in private/restricted browsers.
    }
    if (this.master && this.ctx) {
      this.master.gain.setTargetAtTime(next ? 0 : MASTER_VOLUME, this.ctx.currentTime, 0.015);
    }
  }

  toggleMute(): boolean {
    this.setMuted(!this.muted);
    return this.muted;
  }

  /** Must be called from a user gesture to satisfy browser autoplay policy. */
  unlock(): void {
    const ctx = this.ensureContext();
    if (ctx && ctx.state === 'suspended') {
      void ctx.resume();
    }
  }

  private ensureContext(): AudioContext | null {
    if (typeof window === 'undefined' || typeof window.AudioContext === 'undefined') {
      return null;
    }
    if (!this.ctx) {
      this.ctx = new window.AudioContext();
      this.master = this.ctx.createGain();
      this.master.gain.value = this.muted ? 0 : MASTER_VOLUME;
      this.master.connect(this.ctx.destination);
    }
    return this.ctx;
  }

  play(kind: SfxKind): void {
    if (this.muted) return;
    const nowMs = performance.now();
    const prevMs = this.lastPlayedAt[kind] ?? 0;
    if (nowMs - prevMs < MIN_GAP_MS[kind]) return;
    this.lastPlayedAt[kind] = nowMs;

    const ctx = this.ensureContext();
    const master = this.master;
    if (!ctx || !master) return;
    if (ctx.state === 'suspended') {
      void ctx.resume();
    }

    const t = ctx.currentTime;
    switch (kind) {
      case 'hit':
        this.tone(ctx, master, 'square', 220, 95, t, 0.075, 0.55);
        this.tone(ctx, master, 'triangle', 140, 60, t, 0.06, 0.45);
        break;
      case 'crit':
        this.tone(ctx, master, 'sawtooth', 520, 880, t, 0.08, 0.55);
        this.tone(ctx, master, 'square', 880, 1320, t + 0.05, 0.12, 0.5);
        this.tone(ctx, master, 'triangle', 180, 70, t, 0.1, 0.5);
        break;
      case 'miss':
        this.tone(ctx, master, 'sine', 340, 180, t, 0.08, 0.25);
        break;
      case 'skill':
        this.tone(ctx, master, 'sawtooth', 320, 760, t, 0.12, 0.4);
        this.tone(ctx, master, 'square', 640, 420, t + 0.07, 0.1, 0.35);
        break;
      case 'castStart':
        this.tone(ctx, master, 'sine', 280, 560, t, 0.28, 0.32);
        this.tone(ctx, master, 'triangle', 420, 840, t + 0.04, 0.24, 0.2);
        break;
      case 'heal':
        this.tone(ctx, master, 'sine', 523.25, 523.25, t, 0.1, 0.4);
        this.tone(ctx, master, 'sine', 659.25, 659.25, t + 0.07, 0.1, 0.4);
        this.tone(ctx, master, 'sine', 783.99, 1046.5, t + 0.14, 0.18, 0.45);
        break;
      case 'pickup':
        this.tone(ctx, master, 'square', 987.77, 987.77, t, 0.065, 0.32);
        this.tone(ctx, master, 'square', 1318.51, 1318.51, t + 0.065, 0.14, 0.36);
        break;
      case 'levelUp': {
        const notes = [523.25, 659.25, 783.99, 1046.5, 1318.51];
        notes.forEach((freq, i) => {
          this.tone(ctx, master, 'triangle', freq, freq, t + i * 0.085, 0.24, 0.5);
          this.tone(ctx, master, 'square', freq * 0.5, freq * 0.5, t + i * 0.085, 0.22, 0.18);
        });
        break;
      }
      case 'diceRoll': {
        const pips = [420, 560, 480, 680, 820, 1080];
        pips.forEach((freq, i) => {
          this.tone(ctx, master, 'square', freq, freq * 1.08, t + i * 0.045, 0.04, 0.3);
        });
        break;
      }
      case 'fieldShift':
        this.tone(ctx, master, 'sawtooth', 110, 55, t, 0.55, 0.45);
        this.tone(ctx, master, 'sine', 220, 660, t + 0.12, 0.48, 0.35);
        break;
      case 'bossWarn':
        this.tone(ctx, master, 'sawtooth', 165, 110, t, 0.24, 0.45);
        this.tone(ctx, master, 'sawtooth', 165, 98, t + 0.28, 0.28, 0.5);
        break;
      case 'bossSlam':
        this.tone(ctx, master, 'sawtooth', 130, 32, t, 0.42, 0.72);
        this.tone(ctx, master, 'triangle', 95, 28, t + 0.03, 0.48, 0.7);
        this.tone(ctx, master, 'square', 220, 52, t, 0.2, 0.35);
        break;
      case 'legendary': {
        const chord = [523.25, 659.25, 783.99, 1046.5, 1318.51, 1567.98];
        chord.forEach((freq, i) => {
          this.tone(ctx, master, 'triangle', freq, freq, t + i * 0.075, 0.42, 0.48);
          this.tone(ctx, master, 'sine', freq * 0.5, freq * 0.5, t + i * 0.075, 0.38, 0.28);
        });
        break;
      }
      case 'warp':
        this.tone(ctx, master, 'sine', 220, 880, t, 0.36, 0.42);
        this.tone(ctx, master, 'triangle', 440, 1320, t + 0.08, 0.32, 0.36);
        break;
      case 'skillUp':
        this.tone(ctx, master, 'triangle', 587.33, 587.33, t, 0.09, 0.38);
        this.tone(ctx, master, 'triangle', 880, 1174.66, t + 0.08, 0.2, 0.44);
        break;
    }
  }

  private tone(
    ctx: AudioContext,
    destination: AudioNode,
    type: OscillatorType,
    startFreq: number,
    endFreq: number,
    startTime: number,
    durationSec: number,
    peakGain: number,
  ): void {
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(startFreq, startTime);
    if (startFreq !== endFreq) {
      osc.frequency.exponentialRampToValueAtTime(Math.max(20, endFreq), startTime + durationSec);
    }

    gain.gain.setValueAtTime(0.0001, startTime);
    gain.gain.linearRampToValueAtTime(peakGain, startTime + Math.min(0.012, durationSec * 0.2));
    gain.gain.exponentialRampToValueAtTime(0.0001, startTime + durationSec);

    osc.connect(gain);
    gain.connect(destination);
    osc.start(startTime);
    osc.stop(startTime + durationSec + 0.02);
  }
}

export const soundEngine = new SoundEngine();
