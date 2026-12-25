/**
 * LootManager: owns atomic ground drops (anti-dupe removal before crediting),
 * loot priority windows, drop expiration, and Base/Job EXP + Level Up rewards.
 */
import { randomUUID } from 'node:crypto';
import {
  DROP_LIFETIME_MS,
  DROP_LOOT_PRIORITY_MS,
  ITEMS,
  MAPS,
  MAX_BASE_LEVEL,
  MAX_JOB_LEVEL,
  MONSTERS,
  PICKUP_RANGE,
  applyExpGain,
  baseExpToNext,
  clamp,
  computeExpReward,
  computePartyExpShare,
  distance2D,
  jobExpToNext,
  randomFloat,
  rollDrops,
  rollGold,
  statPointsForLevel,
} from '@game/shared';
import type { Vec2 } from '@game/shared';
import type { WorldContext, WorldDrop, WorldMonster, WorldPlayer } from './worldTypes.js';

const PICKUP_TOLERANCE = 0.65;

export class LootManager {
  expireDrops(ctx: WorldContext, now: number): void {
    for (const [dropId, drop] of ctx.drops.entries()) {
      if (now >= drop.expiresAt) {
        ctx.drops.delete(dropId);
      }
    }
  }

  spawnMonsterDrops(
    ctx: WorldContext,
    monster: WorldMonster,
    killer: WorldPlayer,
    now: number,
  ): void {
    const monDef = MONSTERS[monster.monsterId];
    const bounds = MAPS[ctx.mapId].bounds;
    const ownerUntil = now + DROP_LOOT_PRIORITY_MS;
    const expiresAt = now + DROP_LIFETIME_MS;
    const currentField = ctx.getFieldState().current;

    const scatter = (): Vec2 => {
      const angle = randomFloat(0, Math.PI * 2, ctx.rng);
      const dist = randomFloat(0.35, 1.25, ctx.rng);
      return {
        x:
          Math.round(
            clamp(monster.x + Math.cos(angle) * dist, bounds.minX + 1, bounds.maxX - 1) * 100,
          ) / 100,
        z:
          Math.round(
            clamp(monster.z + Math.sin(angle) * dist, bounds.minZ + 1, bounds.maxZ - 1) * 100,
          ) / 100,
      };
    };

    const goldAmount = rollGold(
      monDef,
      monster.mutation,
      currentField,
      killer.derived.goldDropPct,
      ctx.rng,
    );
    if (goldAmount > 0) {
      const pos = scatter();
      const drop: WorldDrop = {
        id: `drop_${randomUUID()}`,
        kind: 'gold',
        itemId: null,
        amount: goldAmount,
        x: pos.x,
        z: pos.z,
        ownerId: killer.characterId,
        ownerPartyId: killer.partyId,
        ownerUntil,
        expiresAt,
      };
      ctx.drops.set(drop.id, drop);
    }

    const rolledItems = rollDrops(monDef, monster.mutation, currentField, ctx.rng);
    for (const rolled of rolledItems) {
      const pos = scatter();
      const drop: WorldDrop = {
        id: `drop_${randomUUID()}`,
        kind: 'item',
        itemId: rolled.itemId,
        amount: rolled.quantity,
        x: pos.x,
        z: pos.z,
        ownerId: killer.characterId,
        ownerPartyId: killer.partyId,
        ownerUntil,
        expiresAt,
      };
      ctx.drops.set(drop.id, drop);
    }
  }

  grantKillRewards(
    ctx: WorldContext,
    killer: WorldPlayer,
    monster: WorldMonster,
    now: number,
  ): void {
    const monDef = MONSTERS[monster.monsterId];
    const currentField = ctx.getFieldState().current;
    const recipients = ctx.getPartyMembersInRange(killer, monster);
    ctx.onQuestMonsterKilled?.(recipients, monster.monsterId);
    const basePool = computeExpReward(monDef, monster.mutation, currentField, 0);
    const shared = computePartyExpShare(basePool.base, basePool.job, recipients.length);

    for (const recipient of recipients) {
      const expBoost = 1 + recipient.derived.expPct / 100;
      const gainedBase = Math.max(1, Math.floor(shared.base * expBoost));
      const gainedJob = Math.max(1, Math.floor(shared.job * expBoost));

      const prevBaseLv = recipient.baseLevel;
      const baseRes = applyExpGain(
        recipient.baseLevel,
        recipient.baseExp,
        gainedBase,
        baseExpToNext,
        MAX_BASE_LEVEL,
      );
      recipient.baseLevel = baseRes.level;
      recipient.baseExp = baseRes.exp;

      const jobRes = applyExpGain(
        recipient.jobLevel,
        recipient.jobExp,
        gainedJob,
        jobExpToNext,
        MAX_JOB_LEVEL,
      );
      recipient.jobLevel = jobRes.level;
      recipient.jobExp = jobRes.exp;

      let leveledUp = false;

      if (baseRes.levelsGained > 0) {
        leveledUp = true;
        for (let lv = prevBaseLv + 1; lv <= recipient.baseLevel; lv += 1) {
          recipient.statusPoints += statPointsForLevel(lv);
        }
        ctx.recomputeDerived(recipient);
        recipient.hp = recipient.derived.maxHp;
        recipient.sp = recipient.derived.maxSp;
        ctx.callbacks.onLevelUp?.(ctx.mapId, {
          characterId: recipient.characterId,
          kind: 'base',
          level: recipient.baseLevel,
          x: recipient.x,
          z: recipient.z,
        });
      }

      if (jobRes.levelsGained > 0) {
        leveledUp = true;
        recipient.skillPoints += jobRes.levelsGained;
        ctx.callbacks.onLevelUp?.(ctx.mapId, {
          characterId: recipient.characterId,
          kind: 'job',
          level: recipient.jobLevel,
          x: recipient.x,
          z: recipient.z,
        });
      }

      if (leveledUp) {
        ctx.callbacks.onSaveCharacter?.(ctx.toPersistPayload(recipient), 'level_up');
      }
      ctx.callbacks.onSelfUpdate?.(recipient.socketId, ctx.toSelfState(recipient));
    }

    this.spawnMonsterDrops(ctx, monster, killer, now);
  }

  /**
   * Handles a client's pickup intent. Walks automatically if farther than
   * PICKUP_RANGE, otherwise executes atomic removal & credit immediately.
   */
  requestPickup(
    ctx: WorldContext,
    player: WorldPlayer,
    dropId: string,
    cancelCast: (p: WorldPlayer) => void,
    now: number,
  ): boolean {
    if (player.state === 'dead') return false;

    const drop = ctx.drops.get(dropId);
    if (!drop) return false;

    if (now >= drop.expiresAt) {
      ctx.drops.delete(dropId);
      return false;
    }

    const hasLootPriority =
      drop.ownerId === null ||
      drop.ownerId === player.characterId ||
      (drop.ownerPartyId !== null && drop.ownerPartyId === player.partyId);

    if (!hasLootPriority && drop.ownerUntil !== null && now < drop.ownerUntil) {
      const waitSec = Math.ceil((drop.ownerUntil - now) / 1000);
      ctx.callbacks.onNotice?.(
        player.socketId,
        'invalid_intent',
        `ของดรอปนี้เป็นสิทธิ์ของผู้ที่กำจัดมอน (รออีก ${waitSec} วินาที)`,
      );
      return false;
    }

    const dist = distance2D(player, drop);
    if (dist > PICKUP_RANGE + PICKUP_TOLERANCE) {
      cancelCast(player);
      player.attackTargetId = null;
      player.moveTarget = null;
      player.moveDir = { dx: 0, dz: 0 };
      player.pickupTargetId = dropId;
      return true;
    }

    return this.executeAtomicPickup(ctx, player, dropId, now);
  }

  /**
   * ATOMIC PICKUP: deletes `dropId` from `ctx.drops` in the same synchronous
   * turn BEFORE mutating Gold or inventory so no two players can dupe loot.
   */
  executeAtomicPickup(
    ctx: WorldContext,
    player: WorldPlayer,
    dropId: string,
    now: number,
  ): boolean {
    const drop = ctx.drops.get(dropId);
    if (!drop) {
      player.pickupTargetId = null;
      return false;
    }

    if (now >= drop.expiresAt) {
      ctx.drops.delete(dropId);
      player.pickupTargetId = null;
      return false;
    }

    const hasLootPriority =
      drop.ownerId === null ||
      drop.ownerId === player.characterId ||
      (drop.ownerPartyId !== null && drop.ownerPartyId === player.partyId);

    if (!hasLootPriority && drop.ownerUntil !== null && now < drop.ownerUntil) {
      player.pickupTargetId = null;
      return false;
    }

    if (drop.kind === 'item' && drop.itemId !== null) {
      const def = ITEMS[drop.itemId];
      const existing = player.inventory.find((entry) => entry.itemId === drop.itemId);
      if (existing && existing.quantity >= def.maxStack) {
        player.pickupTargetId = null;
        ctx.callbacks.onNotice?.(
          player.socketId,
          'invalid_intent',
          `${def.nameTh} ในกระเป๋าเต็มแล้ว (สูงสุด ${def.maxStack})`,
        );
        return false;
      }
    }

    if (!ctx.drops.delete(dropId)) {
      player.pickupTargetId = null;
      return false;
    }
    player.pickupTargetId = null;

    if (drop.kind === 'gold') {
      player.gold += drop.amount;
      ctx.callbacks.onNotice?.(
        player.socketId,
        'invalid_intent',
        `ได้รับ +${drop.amount.toLocaleString()} Gold`,
      );
    } else if (drop.itemId !== null) {
      const def = ITEMS[drop.itemId];
      const existing = player.inventory.find((entry) => entry.itemId === drop.itemId);
      if (existing) {
        existing.quantity = Math.min(def.maxStack, existing.quantity + drop.amount);
        ctx.callbacks.onInventoryChanged?.(player.characterId, drop.itemId, existing.quantity);
      } else {
        const qty = Math.min(def.maxStack, drop.amount);
        player.inventory.push({ itemId: drop.itemId, quantity: qty, equipped: false, upgradeLevel: 0 });
        ctx.callbacks.onInventoryChanged?.(player.characterId, drop.itemId, qty);
      }
      ctx.callbacks.onNotice?.(
        player.socketId,
        'invalid_intent',
        `เก็บไอเทม: ${def.name} (${def.nameTh}) ×${drop.amount}`,
      );
    }

    ctx.callbacks.onSelfUpdate?.(player.socketId, ctx.toSelfState(player));
    return true;
  }
}
