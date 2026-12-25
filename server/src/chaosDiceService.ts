/**
 * ChaosDiceService: owns Chaos Dice & Affix rolling (Keep/Replace with immediate
 * pending_affix DB save), 6-stat allocation, and equipment toggling.
 */
import {
  AFFIXES,
  CHAOS_DICE_GOLD_COST,
  CHAOS_DICE_ITEM,
  ITEMS,
  JOBS,
  SKILL_TREE_NODES,
  getSkillNodeLevel,
  rollAffix,
  statRaiseTotalCost,
} from '@game/shared';
import type {
  AckResult,
  AffixChoice,
  ChaosAffix,
  DiceResult,
  ItemId,
  SelfState,
  SkillTreeNodeId,
  StatKey,
} from '@game/shared';
import type { WorldContext, WorldPlayer } from './worldTypes.js';

export class ChaosDiceService {
  allocateStat(
    ctx: WorldContext,
    player: WorldPlayer,
    stat: StatKey,
    amount: number,
  ): boolean {
    if (!Number.isInteger(amount) || amount < 1 || amount > 10) {
      ctx.callbacks.onNotice?.(player.socketId, 'invalid_intent', 'จำนวนที่อัปไม่ถูกต้อง');
      return false;
    }

    const cost = statRaiseTotalCost(player.stats[stat], amount);
    if (cost === null) {
      ctx.callbacks.onNotice?.(player.socketId, 'invalid_intent', 'ค่า Status นี้เต็มเพดานแล้ว (99)');
      return false;
    }
    if (player.statusPoints < cost) {
      ctx.callbacks.onNotice?.(
        player.socketId,
        'invalid_intent',
        `Status Points ไม่พอ (ต้องการ ${cost} พอยต์)`,
      );
      return false;
    }

    player.statusPoints -= cost;
    player.stats[stat] += amount;
    ctx.recomputeDerived(player);
    ctx.callbacks.onSelfUpdate?.(player.socketId, ctx.toSelfState(player));
    return true;
  }

  toggleEquip(
    ctx: WorldContext,
    player: WorldPlayer,
    itemId: ItemId,
    equip: boolean,
  ): boolean {
    const entry = player.inventory.find((item) => item.itemId === itemId && item.quantity > 0);
    if (!entry) {
      ctx.callbacks.onNotice?.(player.socketId, 'missing_item', 'ไม่พบไอเทมนี้ในกระเป๋า');
      return false;
    }

    const def = ITEMS[itemId];
    if (def.effect.type !== 'equip') {
      ctx.callbacks.onNotice?.(player.socketId, 'invalid_intent', 'ไอเทมนี้ไม่ใช่อุปกรณ์สวมใส่');
      return false;
    }

    if (equip) {
      if (!def.effect.jobs.includes(player.job)) {
        ctx.callbacks.onNotice?.(
          player.socketId,
          'invalid_intent',
          `อาชีพ ${JOBS[player.job].name} ไม่สามารถสวมใส่ ${def.name} ได้`,
        );
        return false;
      }
      const targetSlot = def.effect.slot;
      for (const other of player.inventory) {
        const otherEff = ITEMS[other.itemId].effect;
        if (
          other.itemId !== itemId &&
          other.equipped &&
          otherEff.type === 'equip' &&
          otherEff.slot === targetSlot
        ) {
          other.equipped = false;
        }
      }
      entry.equipped = true;
    } else {
      entry.equipped = false;
    }

    ctx.recomputeDerived(player);
    ctx.callbacks.onSelfUpdate?.(player.socketId, ctx.toSelfState(player));
    return true;
  }

  roll(ctx: WorldContext, player: WorldPlayer, now: number): AckResult<DiceResult> {
    // Anti-reroll guard: return existing pending roll without charging again.
    if (player.pendingAffix !== null) {
      return {
        ok: true,
        data: { current: player.chaosAffix, pending: player.pendingAffix },
      };
    }

    if (player.gold < CHAOS_DICE_GOLD_COST) {
      return {
        ok: false,
        error: `Gold ไม่พอ (ต้องใช้ ${CHAOS_DICE_GOLD_COST} Gold)`,
      };
    }

    const diceIdx = player.inventory.findIndex(
      (entry) => entry.itemId === CHAOS_DICE_ITEM && entry.quantity > 0,
    );
    const diceEntry = diceIdx >= 0 ? player.inventory[diceIdx] : undefined;
    if (!diceEntry) {
      return { ok: false, error: 'ไม่มีลูกเต๋าเคออส (Chaos Dice) ในกระเป๋า' };
    }

    player.gold -= CHAOS_DICE_GOLD_COST;
    const nextQty = diceEntry.quantity - 1;
    if (nextQty <= 0) {
      player.inventory.splice(diceIdx, 1);
    } else {
      diceEntry.quantity = nextQty;
    }

    const pending = rollAffix(ctx.rng, new Date(now).toISOString());
    player.pendingAffix = pending;

    if (pending.tier === 'legendary') {
      const affixDef = AFFIXES[pending.affixId];
      ctx.announce(
        'legendary_affix',
        `🌟 [LEGENDARY] ${player.name} ทอย Chaos Dice ได้พลังระดับตำนาน ${affixDef.name} (${affixDef.nameTh})!`,
        now,
      );
    }

    ctx.callbacks.onSaveCharacter?.(ctx.toPersistPayload(player), 'affix');
    ctx.callbacks.onSelfUpdate?.(player.socketId, ctx.toSelfState(player));
    return {
      ok: true,
      data: { current: player.chaosAffix, pending },
    };
  }

  resolve(
    ctx: WorldContext,
    player: WorldPlayer,
    choice: AffixChoice,
  ): AckResult<ChaosAffix | null> {
    if (player.pendingAffix === null) {
      return { ok: false, error: 'ไม่มีผลทอย Chaos Dice ที่รอการยืนยัน' };
    }

    if (choice === 'replace') {
      player.chaosAffix = player.pendingAffix;
    }
    player.pendingAffix = null;
    ctx.recomputeDerived(player);

    ctx.callbacks.onSaveCharacter?.(ctx.toPersistPayload(player), 'affix');
    ctx.callbacks.onSelfUpdate?.(player.socketId, ctx.toSelfState(player));
    return { ok: true, data: player.chaosAffix };
  }

  /** Phase 8: Spends 1 `skill_points` to upgrade a Skill Tree node (up to LV.5). */
  upgradeSkillNode(
    ctx: WorldContext,
    player: WorldPlayer,
    nodeId: SkillTreeNodeId,
  ): AckResult<SelfState> {
    const def = SKILL_TREE_NODES[nodeId];
    if (def.job !== player.job) {
      return { ok: false, error: 'สกิลนี้ไม่ตรงกับอาชีพของคุณ' };
    }
    if (player.skillPoints < 1) {
      return { ok: false, error: 'Skill Points ไม่เพียงพอ (เลเวล Job เพื่อรับ Skill Point)' };
    }

    const currentLevel = getSkillNodeLevel(nodeId, player.skillLevels);
    if (currentLevel >= def.maxLevel) {
      return { ok: false, error: `${def.name} เต็มระดับ LV.${def.maxLevel} แล้ว` };
    }

    if (def.requires) {
      const reqLevel = getSkillNodeLevel(def.requires.nodeId, player.skillLevels);
      if (reqLevel < def.requires.minLevel) {
        const reqDef = SKILL_TREE_NODES[def.requires.nodeId];
        return {
          ok: false,
          error: `ต้องอัป ${reqDef.name} ถึง LV.${def.requires.minLevel} ก่อน`,
        };
      }
    }

    player.skillPoints -= 1;
    player.skillLevels[nodeId] = currentLevel + 1;
    ctx.recomputeDerived(player);

    ctx.callbacks.onSaveCharacter?.(ctx.toPersistPayload(player), 'skill_up');
    const state = ctx.toSelfState(player);
    ctx.callbacks.onSelfUpdate?.(player.socketId, state);
    return { ok: true, data: state };
  }
}
