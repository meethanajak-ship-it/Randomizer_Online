/**
 * Basic server-side Anti-Cheat guard (Phase 5):
 *   - Per-socket sliding-window rate limits per intent category
 *   - Coordinate sanity validation against map bounds
 *   - Decaying violation strike counter with auto-kick for flooders/bots
 */
import { MAPS } from '@game/shared';
import type { MapId } from '@game/shared';

export type IntentCategory = 'move' | 'combat' | 'economy' | 'chat';

export interface AntiCheatDecision {
  readonly allowed: boolean;
  readonly warn: boolean;
  readonly kick: boolean;
  readonly strikes: number;
}

interface SocketTracker {
  readonly windows: Record<IntentCategory, number[]>;
  strikes: number;
  lastDecayAt: number;
  lastWarnAt: number;
}

const WINDOW_MS = 1_000;
const STRIKE_DECAY_MS = 30_000;
const WARN_COOLDOWN_MS = 2_000;
const KICK_STRIKE_THRESHOLD = 15;

const MAX_PER_SECOND: Readonly<Record<IntentCategory, number>> = {
  move: 25,
  combat: 12,
  economy: 8,
  chat: 4,
};

export class AntiCheatGuard {
  private readonly trackers = new Map<string, SocketTracker>();
  private totalKicks = 0;

  private getOrCreate(socketId: string, now: number): SocketTracker {
    let tracker = this.trackers.get(socketId);
    if (!tracker) {
      tracker = {
        windows: { move: [], combat: [], economy: [], chat: [] },
        strikes: 0,
        lastDecayAt: now,
        lastWarnAt: 0,
      };
      this.trackers.set(socketId, tracker);
    }

    // Decay accumulated strikes slowly over time so normal players never get penalized.
    if (tracker.strikes > 0 && now - tracker.lastDecayAt >= STRIKE_DECAY_MS) {
      const steps = Math.floor((now - tracker.lastDecayAt) / STRIKE_DECAY_MS);
      tracker.strikes = Math.max(0, tracker.strikes - steps);
      tracker.lastDecayAt += steps * STRIKE_DECAY_MS;
    }

    return tracker;
  }

  /**
   * Checks whether the socket may perform an intent in `category`.
   * Exceeding the per-second limit rejects the intent and adds a strike.
   */
  check(
    socketId: string,
    category: IntentCategory,
    now: number = Date.now(),
  ): AntiCheatDecision {
    const tracker = this.getOrCreate(socketId, now);
    const timestamps = tracker.windows[category];
    const cutoff = now - WINDOW_MS;

    while (timestamps.length > 0 && (timestamps[0] ?? 0) < cutoff) {
      timestamps.shift();
    }

    if (timestamps.length >= MAX_PER_SECOND[category]) {
      return this.addStrike(tracker, 1, now);
    }

    timestamps.push(now);
    return { allowed: true, warn: false, kick: false, strikes: tracker.strikes };
  }

  /** Records a deliberate tamper / invalid-payload violation. */
  recordViolation(
    socketId: string,
    weight = 2,
    now: number = Date.now(),
  ): AntiCheatDecision {
    const tracker = this.getOrCreate(socketId, now);
    return this.addStrike(tracker, Math.max(1, Math.floor(weight)), now);
  }

  /**
   * Validates that client-supplied world coordinates are finite and reasonably
   * close to the map bounds (rejects extreme packet-tampering values).
   */
  isSaneCoordinate(x: number, z: number, mapId: MapId): boolean {
    if (!Number.isFinite(x) || !Number.isFinite(z)) return false;
    const b = MAPS[mapId].bounds;
    const maxAbsX = Math.max(Math.abs(b.minX), Math.abs(b.maxX)) * 2;
    const maxAbsZ = Math.max(Math.abs(b.minZ), Math.abs(b.maxZ)) * 2;
    return Math.abs(x) <= maxAbsX && Math.abs(z) <= maxAbsZ;
  }

  private addStrike(tracker: SocketTracker, weight: number, now: number): AntiCheatDecision {
    tracker.strikes += weight;
    const kick = tracker.strikes >= KICK_STRIKE_THRESHOLD;
    if (kick) {
      this.totalKicks += 1;
    }
    const warn = !kick && now - tracker.lastWarnAt >= WARN_COOLDOWN_MS;
    if (warn) {
      tracker.lastWarnAt = now;
    }
    return { allowed: false, warn, kick, strikes: tracker.strikes };
  }

  clear(socketId: string): void {
    this.trackers.delete(socketId);
  }

  getTotalKicks(): number {
    return this.totalKicks;
  }
}
