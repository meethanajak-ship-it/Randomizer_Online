/**
 * Procedural Web Audio API SFX synthesizer for RANDOMIZER ONLINE.
 * Supports multi-channel volume mixing (Master, Combat, UI/Items, Events/Level-Up),
 * browser autoplay unlocking, and live audio preview from the in-game Settings menu.
 */
import type { AudioSettings } from './settings';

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

export type AudioChannel = 'combat' | 'ui' | 'event';

const MUTE_STORAGE_KEY = 'randomizer_online_muted';
const BASE_MASTER_GAIN = 0.28;

const SFX_CHANNEL: Readonly<Record<SfxKind, AudioChannel>> = {
  hit: 'combat',
  crit: 'combat',
  miss: 'combat',
  skill: 'combat',
  castStart: 'combat',
  bossWarn: 'combat',
  bossSlam: 'combat',
  heal: 'ui',
  pickup: 'ui',
  diceRoll: 'ui',
  warp: 'ui',
  skillUp: 'ui',
  levelUp: 'event',
  fieldShift: 'event',
  legendary: 'event',
};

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
  private masterVolume = 0.8;
  private readonly channelVolumes: Record<AudioChannel, number> = {
    combat: 0.85,
    ui: 0.8,
    event: 0.9,
  };
  private readonly lastPlayedAt: Partial<Record<SfxKind, number>> = {};

  isMuted(): boolean {
    return this.muted;
  }

  private computeMasterGain(): number {
    return this.muted ? 0 : BASE_MASTER_GAIN * this.masterVolume;
  }

  applySettings(settings: AudioSettings): void {
    this.muted = settings.muted;
    this.masterVolume = Math.max(0, Math.min(1, settings.masterVolume / 100));
    this.channelVolumes.combat = Math.max(0, Math.min(1, settings.combatVolume / 100));
    this.channelVolumes.ui = Math.max(0, Math.min(1, settings.uiVolume / 100));
    this.channelVolumes.event = Math.max(0, Math.min(1, settings.eventVolume / 100));

    try {
      window.localStorage.setItem(MUTE_STORAGE_KEY, this.muted ? '1' : '0');
    } catch {
      // Ignore storage failures in private/restricted browsers.
    }

    if (this.master && this.ctx) {
      this.master.gain.setTargetAtTime(this.computeMasterGain(), this.ctx.currentTime, 0.015);
    }
  }

  setMuted(next: boolean): void {
    this.muted = next;
    try {
      window.localStorage.setItem(MUTE_STORAGE_KEY, next ? '1' : '0');
    } catch {
      // Ignore storage failures in private/restricted browsers.
    }
    if (this.master && this.ctx) {
      this.master.gain.setTargetAtTime(this.computeMasterGain(), this.ctx.currentTime, 0.015);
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
      this.master.gain.value = this.computeMasterGain();
      this.master.connect(this.ctx.destination);
    }
    return this.ctx;
  }

  play(kind: SfxKind): void {
    if (this.muted || this.masterVolume <= 0) return;
    const channel = SFX_CHANNEL[kind];
    const chVol = this.channelVolumes[channel];
    if (chVol <= 0) return;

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
    const tone = (
      type: OscillatorType,
      startFreq: number,
      endFreq: number,
      startTime: number,
      durationSec: number,
      peakGain: number,
    ): void => {
      this.tone(ctx, master, type, startFreq, endFreq, startTime, durationSec, peakGain * chVol);
    };

    switch (kind) {
      case 'hit':
        tone('square', 220, 95, t, 0.075, 0.55);
        tone('triangle', 140, 60, t, 0.06, 0.45);
        break;
      case 'crit':
        tone('sawtooth', 520, 880, t, 0.08, 0.55);
        tone('square', 880, 1320, t + 0.05, 0.12, 0.5);
        tone('triangle', 180, 70, t, 0.1, 0.5);
        break;
      case 'miss':
        tone('sine', 340, 180, t, 0.08, 0.25);
        break;
      case 'skill':
        tone('sawtooth', 320, 760, t, 0.12, 0.4);
        tone('square', 640, 420, t + 0.07, 0.1, 0.35);
        break;
      case 'castStart':
        tone('sine', 280, 560, t, 0.28, 0.32);
        tone('triangle', 420, 840, t + 0.04, 0.24, 0.2);
        break;
      case 'heal':
        tone('sine', 523.25, 523.25, t, 0.1, 0.4);
        tone('sine', 659.25, 659.25, t + 0.07, 0.1, 0.4);
        tone('sine', 783.99, 1046.5, t + 0.14, 0.18, 0.45);
        break;
      case 'pickup':
        tone('square', 987.77, 987.77, t, 0.065, 0.32);
        tone('square', 1318.51, 1318.51, t + 0.065, 0.14, 0.36);
        break;
      case 'levelUp': {
        const notes = [523.25, 659.25, 783.99, 1046.5, 1318.51];
        notes.forEach((freq, i) => {
          tone('triangle', freq, freq, t + i * 0.085, 0.24, 0.5);
          tone('square', freq * 0.5, freq * 0.5, t + i * 0.085, 0.22, 0.18);
        });
        break;
      }
      case 'diceRoll': {
        const pips = [420, 560, 480, 680, 820, 1080];
        pips.forEach((freq, i) => {
          tone('square', freq, freq * 1.08, t + i * 0.045, 0.04, 0.3);
        });
        break;
      }
      case 'fieldShift':
        tone('sawtooth', 110, 55, t, 0.55, 0.45);
        tone('sine', 220, 660, t + 0.12, 0.48, 0.35);
        break;
      case 'bossWarn':
        tone('sawtooth', 165, 110, t, 0.24, 0.45);
        tone('sawtooth', 165, 98, t + 0.28, 0.28, 0.5);
        break;
      case 'bossSlam':
        tone('sawtooth', 130, 32, t, 0.42, 0.72);
        tone('triangle', 95, 28, t + 0.03, 0.48, 0.7);
        tone('square', 220, 52, t, 0.2, 0.35);
        break;
      case 'legendary': {
        const chord = [523.25, 659.25, 783.99, 1046.5, 1318.51, 1567.98];
        chord.forEach((freq, i) => {
          tone('triangle', freq, freq, t + i * 0.075, 0.42, 0.48);
          tone('sine', freq * 0.5, freq * 0.5, t + i * 0.075, 0.38, 0.28);
        });
        break;
      }
      case 'warp':
        tone('sine', 220, 880, t, 0.36, 0.42);
        tone('triangle', 440, 1320, t + 0.08, 0.32, 0.36);
        break;
      case 'skillUp':
        tone('triangle', 587.33, 587.33, t, 0.09, 0.38);
        tone('triangle', 880, 1174.66, t + 0.08, 0.2, 0.44);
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
    const safeGain = Math.max(0.0002, peakGain);
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(startFreq, startTime);
    if (startFreq !== endFreq) {
      osc.frequency.exponentialRampToValueAtTime(Math.max(20, endFreq), startTime + durationSec);
    }

    gain.gain.setValueAtTime(0.0001, startTime);
    gain.gain.linearRampToValueAtTime(safeGain, startTime + Math.min(0.012, durationSec * 0.2));
    gain.gain.exponentialRampToValueAtTime(0.0001, startTime + durationSec);

    osc.connect(gain);
    gain.connect(destination);
    osc.start(startTime);
    osc.stop(startTime + durationSec + 0.02);
  }
}

export const soundEngine = new SoundEngine();
