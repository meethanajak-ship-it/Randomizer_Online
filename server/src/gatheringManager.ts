/**
 * GatheringManager: Heartwood Online-style Gathering (Mining, Woodcutting, Herbalism),
 * Artisan Crafting, and Mount toggling on the authoritative 20Hz server.
 */
import {
  CRAFT_RECIPES,
  DEFAULT_MAP_ID,
  GATHER_RANGE,
  ITEMS,
  LIFE_SKILL_LABELS,
  MAP_RESOURCE_SPAWNS,
  MAX_LIFE_SKILL_LEVEL,
  MOUNTS,
  MOUNT_IDS,
  RESOURCE_NODES,
  clamp,
  distance2D,
  randomInt,
} from '@game/shared';
import type {
  AckResult,
  CraftRecipeId,
  MapId,
  MountId,
  ResourceNodeKind,
  ResourceNodeSnapshot,
  SelfState,
} from '@game/shared';
import type { WorldContext, WorldPlayer, WorldResourceNode } from './worldTypes.js';

export class GatheringManager {
  spawnMapNodes(mapId: MapId): Map<string, WorldResourceNode> {
    const nodes = new Map<string, WorldResourceNode>();
    const defs = MAP_RESOURCE_SPAWNS[mapId];
    if (!defs) return nodes;

    defs.forEach((entry, index) => {
      const id = `node_${mapId}_${entry.kind}_${index + 1}`;
      nodes.set(id, {
        id,
        kind: entry.kind,
        x: entry.pos.x,
        z: entry.pos.z,
        depletedUntil: null,
      });
    });
    return nodes;
  }

  toSnapshot(node: WorldResourceNode): ResourceNodeSnapshot {
    return {
      id: node.id,
      kind: node.kind,
      x: node.x,
      z: node.z,
      depletedUntil: node.depletedUntil,
    };
  }

  stepRespawns(nodes: Map<string, WorldResourceNode>, now: number): void {
    for (const node of nodes.values()) {
      if (node.depletedUntil !== null && now >= node.depletedUntil) {
        node.depletedUntil = null;
      }
    }
  }

  cancelGather(ctx: WorldContext, player: WorldPlayer): void {
    if (player.activeGather !== null) {
      player.activeGather = null;
      ctx.callbacks.onGatherCancel?.(player.socketId);
    }
    player.gatherTargetId = null;
  }

  requestGather(
    ctx: WorldContext,
    player: WorldPlayer,
    nodeId: string,
    cancelCast: (p: WorldPlayer) => void,
    now: number,
  ): boolean {
    if (player.state === 'dead') return false;
    const node = ctx.resourceNodes.get(nodeId);
    if (!node) {
      ctx.callbacks.onNotice?.(player.socketId, 'invalid_intent', 'ไม่พบจุดเก็บทรัพยากรนี้');
      return false;
    }

    if (node.depletedUntil !== null && now < node.depletedUntil) {
      const remainSec = Math.max(1, Math.ceil((node.depletedUntil - now) / 1000));
      ctx.callbacks.onNotice?.(
        player.socketId,
        'on_cooldown',
        `ทรัพยากรนี้เพิ่งถูกเก็บไป จะเกิดใหม่ในอีก ${remainSec} วินาที`,
      );
      return false;
    }

    const def = RESOURCE_NODES[node.kind];
    const currentLv = player.lifeSkills[def.skill];
    if (currentLv < def.requiredSkillLevel) {
      const skillMeta = LIFE_SKILL_LABELS[def.skill];
      ctx.callbacks.onNotice?.(
        player.socketId,
        'invalid_intent',
        `🔒 ต้องมีสกิล ${skillMeta.icon} ${skillMeta.nameTh} LV.${def.requiredSkillLevel} ขึ้นไป (ปัจจุบัน LV.${currentLv})`,
      );
      return false;
    }

    cancelCast(player);
    player.attackTargetId = null;
    player.pickupTargetId = null;
    player.moveTarget = null;
    player.moveDir = { dx: 0, dz: 0 };

    if (distance2D(player, node) <= GATHER_RANGE) {
      this.beginGatherChannel(ctx, player, node, now);
    } else {
      player.gatherTargetId = node.id;
    }
    return true;
  }

  beginGatherChannel(
    ctx: WorldContext,
    player: WorldPlayer,
    node: WorldResourceNode,
    now: number,
  ): void {
    if (node.depletedUntil !== null && now < node.depletedUntil) {
      player.gatherTargetId = null;
      return;
    }
    const def = RESOURCE_NODES[node.kind];
    const skillLv = player.lifeSkills[def.skill];
    // Higher Life Skill gathers up to 40% faster
    const speedFactor = Math.max(0.6, 1 - (skillLv - 1) * 0.02);
    const durationMs = Math.max(850, Math.round(def.gatherMs * speedFactor));

    if (player.activeMount !== null) {
      player.activeMount = null;
      ctx.callbacks.onSelfUpdate?.(player.socketId, ctx.toSelfState(player));
    }

    player.gatherTargetId = null;
    player.activeGather = {
      nodeId: node.id,
      kind: node.kind,
      startedAt: now,
      endsAt: now + durationMs,
    };
    player.state = 'casting';
    ctx.callbacks.onGatherStart?.(player.socketId, {
      nodeId: node.id,
      kind: node.kind,
      durationMs,
      endsAt: now + durationMs,
    });
  }

  completeGather(ctx: WorldContext, player: WorldPlayer, now: number): void {
    const active = player.activeGather;
    if (!active) return;
    player.activeGather = null;
    player.state = 'idle';

    const node = ctx.resourceNodes.get(active.nodeId);
    if (!node || (node.depletedUntil !== null && now < node.depletedUntil)) {
      ctx.callbacks.onNotice?.(player.socketId, 'invalid_intent', 'มีผู้เล่นอื่นเก็บทรัพยากรนี้ไปแล้ว');
      return;
    }

    const def = RESOURCE_NODES[node.kind];
    const itemDef = ITEMS[def.yieldItemId];
    const skillLv = player.lifeSkills[def.skill];

    // Atomic deplete before granting item (prevents race/double gather)
    node.depletedUntil = now + def.respawnMs;

    let qty = randomInt(def.minQty, def.maxQty, ctx.rng);
    // Bonus harvest chance scales with Life Skill level
    if (ctx.rng() < Math.min(0.45, 0.08 + skillLv * 0.015)) {
      qty += 1;
    }

    const existing = player.inventory.find((entry) => entry.itemId === def.yieldItemId);
    if (existing) {
      existing.quantity = Math.min(itemDef.maxStack, existing.quantity + qty);
    } else {
      player.inventory.push({
        itemId: def.yieldItemId,
        quantity: Math.min(itemDef.maxStack, qty),
        equipped: false,
        upgradeLevel: 0,
      });
    }

    let leveledSkill = false;
    if (player.lifeSkills[def.skill] < MAX_LIFE_SKILL_LEVEL) {
      // Gain +1 life skill level per harvest at low levels, scaling smoothly at higher levels
      const lvUpChance = Math.max(0.25, 1 - (player.lifeSkills[def.skill] - 1) * 0.05);
      if (ctx.rng() <= lvUpChance) {
        player.lifeSkills[def.skill] = clamp(
          player.lifeSkills[def.skill] + 1,
          1,
          MAX_LIFE_SKILL_LEVEL,
        );
        leveledSkill = true;
      }
    }

    const skillMeta = LIFE_SKILL_LABELS[def.skill];
    ctx.callbacks.onNotice?.(
      player.socketId,
      'invalid_intent',
      leveledSkill
        ? `${skillMeta.icon} เก็บได้ ${itemDef.nameTh} ×${qty}! • สกิล ${skillMeta.nameTh} อัปเป็น LV.${player.lifeSkills[def.skill]}!`
        : `${skillMeta.icon} เก็บได้ ${itemDef.nameTh} ×${qty} (${def.nameTh})`,
    );
    ctx.callbacks.onSaveCharacter?.(ctx.toPersistPayload(player), 'gather');
    ctx.callbacks.onSelfUpdate?.(player.socketId, ctx.toSelfState(player));
  }

  craftItem(
    ctx: WorldContext,
    player: WorldPlayer,
    recipeId: CraftRecipeId,
  ): AckResult<SelfState> {
    if (ctx.mapId !== DEFAULT_MAP_ID) {
      return {
        ok: false,
        error: 'ต้องอยู่ที่โต๊ะคราฟต์ในเมืองเริ่มต้น (Rift Haven Town) เท่านั้นจึงจะคราฟต์ได้',
      };
    }

    const recipe = CRAFT_RECIPES[recipeId];
    if (player.lifeSkills.crafting < recipe.requiredCraftingLevel) {
      return {
        ok: false,
        error: `ต้องมีสกิล 🔨 คราฟต์ไอเทม LV.${recipe.requiredCraftingLevel} ขึ้นไป (ปัจจุบัน LV.${player.lifeSkills.crafting})`,
      };
    }

    if (player.gold < recipe.goldCost) {
      return {
        ok: false,
        error: `Gold ไม่พอสำหรับค่าคราฟต์ (ต้องการ ${recipe.goldCost.toLocaleString()} G)`,
      };
    }

    for (const ing of recipe.ingredients) {
      const owned = player.inventory.find((entry) => entry.itemId === ing.itemId)?.quantity ?? 0;
      if (owned < ing.quantity) {
        return {
          ok: false,
          error: `วัตถุดิบไม่พอ: ต้องการ ${ITEMS[ing.itemId].nameTh} ×${ing.quantity} (มี ×${owned})`,
        };
      }
    }

    const outDef = ITEMS[recipe.outputItemId];
    const existingOut = player.inventory.find((entry) => entry.itemId === recipe.outputItemId);
    if (!outDef.stackable && existingOut && existingOut.quantity >= 1) {
      return { ok: false, error: `คุณมี ${outDef.nameTh} ในกระเป๋าอยู่แล้ว` };
    }

    // Atomic deduction of Gold & ingredients
    player.gold -= recipe.goldCost;
    for (const ing of recipe.ingredients) {
      const idx = player.inventory.findIndex((entry) => entry.itemId === ing.itemId);
      const entry = idx >= 0 ? player.inventory[idx] : undefined;
      if (!entry) continue;
      entry.quantity -= ing.quantity;
      if (entry.quantity <= 0) {
        player.inventory.splice(idx, 1);
      }
    }

    if (existingOut) {
      existingOut.quantity = Math.min(outDef.maxStack, existingOut.quantity + recipe.outputQuantity);
    } else {
      player.inventory.push({
        itemId: recipe.outputItemId,
        quantity: Math.min(outDef.maxStack, recipe.outputQuantity),
        equipped: false,
        upgradeLevel: 0,
      });
    }

    if (player.lifeSkills.crafting < MAX_LIFE_SKILL_LEVEL) {
      player.lifeSkills.crafting += 1;
    }

    ctx.callbacks.onSaveCharacter?.(ctx.toPersistPayload(player), 'craft');
    const state = ctx.toSelfState(player);
    ctx.callbacks.onSelfUpdate?.(player.socketId, state);
    return { ok: true, data: state };
  }

  toggleMount(
    ctx: WorldContext,
    player: WorldPlayer,
    requestedMountId?: MountId | null,
  ): AckResult<{ activeMount: MountId | null }> {
    if (player.state === 'dead') {
      return { ok: false, error: 'ไม่สามารถเรียกสัตว์ขี่ขณะหมดสติได้' };
    }

    // Explicit dismount or toggling off current mount
    if (requestedMountId === null || (requestedMountId === undefined && player.activeMount !== null)) {
      player.activeMount = null;
      ctx.callbacks.onSaveCharacter?.(ctx.toPersistPayload(player), 'mount');
      ctx.callbacks.onSelfUpdate?.(player.socketId, ctx.toSelfState(player));
      return { ok: true, data: { activeMount: null } };
    }

    const ownedMounts = MOUNT_IDS.filter((mId) => {
      const itemId = MOUNTS[mId].itemId;
      return player.inventory.some((entry) => entry.itemId === itemId && entry.quantity > 0);
    });

    if (ownedMounts.length === 0) {
      return {
        ok: false,
        error: 'คุณยังไม่มีสัตว์ขี่! ซื้อหรือคราฟต์ได้ที่ Artisan Rowan ในเมืองเริ่มต้น',
      };
    }

    let chosen: MountId;
    if (requestedMountId !== undefined) {
      if (!ownedMounts.includes(requestedMountId)) {
        return { ok: false, error: `คุณยังไม่ได้ปลดล็อกสัตว์ขี่ ${MOUNTS[requestedMountId].nameTh}` };
      }
      if (player.activeMount === requestedMountId) {
        player.activeMount = null;
        ctx.callbacks.onSaveCharacter?.(ctx.toPersistPayload(player), 'mount');
        ctx.callbacks.onSelfUpdate?.(player.socketId, ctx.toSelfState(player));
        return { ok: true, data: { activeMount: null } };
      }
      chosen = requestedMountId;
    } else {
      // Pick fastest owned mount automatically!
      chosen = [...ownedMounts].sort(
        (a, b) => MOUNTS[b].speedMultiplier - MOUNTS[a].speedMultiplier,
      )[0] ?? ownedMounts[0]!;
    }

    player.attackTargetId = null;
    this.cancelGather(ctx, player);
    player.activeMount = chosen;
    ctx.callbacks.onSaveCharacter?.(ctx.toPersistPayload(player), 'mount');
    ctx.callbacks.onSelfUpdate?.(player.socketId, ctx.toSelfState(player));
    return { ok: true, data: { activeMount: chosen } };
  }
}

export type { ResourceNodeKind };
