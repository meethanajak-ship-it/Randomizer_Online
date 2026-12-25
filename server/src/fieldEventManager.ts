/**
 * FieldEventManager: manages the 5-minute Chaos Field Shift cycle
 * (blood_moon, gold_rush, cyber_overclock, crit_storm, pixel_peace).
 */
import { FIELD_SHIFT_INTERVAL_MS, rollFieldEvent } from '@game/shared';
import type { Rng } from '@game/shared';
import type { FieldEventId, FieldState } from '@game/shared';
import type { WorldContext } from './worldTypes.js';

export class FieldEventManager {
  private field: FieldState;

  constructor(rng: Rng, now: number) {
    this.field = {
      current: rollFieldEvent(null, rng),
      startedAt: now,
      nextShiftAt: now + FIELD_SHIFT_INTERVAL_MS,
    };
  }

  getState(): FieldState {
    return this.field;
  }

  /** Checks the 5-minute timer and rolls a non-repeating Chaos Field Event. */
  step(ctx: WorldContext, now: number): boolean {
    if (now < this.field.nextShiftAt) return false;

    const nextEvent = rollFieldEvent(this.field.current, ctx.rng);
    this.field = {
      current: nextEvent,
      startedAt: now,
      nextShiftAt: now + FIELD_SHIFT_INTERVAL_MS,
    };

    for (const player of ctx.players.values()) {
      ctx.recomputeDerived(player);
      ctx.callbacks.onSelfUpdate?.(player.socketId, ctx.toSelfState(player));
    }

    ctx.callbacks.onFieldShift?.(ctx.mapId, this.field);
    return true;
  }

  /** GM command: forces an immediate Chaos Field Shift to `eventId`. */
  forceShift(ctx: WorldContext, eventId: FieldEventId, now: number): FieldState {
    this.field = {
      current: eventId,
      startedAt: now,
      nextShiftAt: now + FIELD_SHIFT_INTERVAL_MS,
    };

    for (const player of ctx.players.values()) {
      ctx.recomputeDerived(player);
      ctx.callbacks.onSelfUpdate?.(player.socketId, ctx.toSelfState(player));
    }

    ctx.callbacks.onFieldShift?.(ctx.mapId, this.field);
    return this.field;
  }
}
