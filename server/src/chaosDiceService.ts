/**
 * ChaosDiceService: owns Chaos Dice & Affix rolling (Keep/Replace with immediate
 * pending_affix DB save), 6-stat allocation, and equipment toggling.
 */
import {
  AFFIXES,
  CHAOS_DICE_GOLD_COST,
  CHAOS_DICE_ITEM,
  HOTBAR_SLOT_COUNT,
  ITEMS,
  JOBS,
  MAX_STAT,
  QUESTS,
  SKILL_TREE_NODES,
  STAT_KEYS,
  canJobEquip,
  clamp,
  getSkillNodeLevel,
  isSkillTreeNodeId,
  rollAffix,
  statRaiseTotalCost,
} from '@game/shared';
import type {
  AckResult,
  AffixChoice,
  ChaosAffix,
  DiceResult,
  Hotbar,
  HotbarSlot,
  ItemId,
  JobId,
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
      if (!canJobEquip(player.job, def.effect.jobs)) {
        const requiredNames = def.effect.jobs.map((jid) => JOBS[jid].nameTh).join(', ');
        ctx.callbacks.onNotice?.(
          player.socketId,
          'invalid_intent',
          `🔒 ${def.name} สวมใส่ได้เฉพาะสายอาชีพ ${requiredNames} เท่านั้น!`,
        );
        return false;
      }
      const targetSlot = def.effect.slot;
      if (targetSlot === 'accessory') {
        // Allow wearing up to 2 distinct accessories simultaneously (Left & Right Accessory)
        const equippedAccessories = player.inventory.filter((other) => {
          if (other.itemId === itemId || !other.equipped) return false;
          const otherEff = ITEMS[other.itemId].effect;
          return otherEff.type === 'equip' && otherEff.slot === 'accessory';
        });
        if (equippedAccessories.length >= 2) {
          const toUnequip = equippedAccessories[0];
          if (toUnequip) toUnequip.equipped = false;
        }
      } else {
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
      }
      entry.equipped = true;
    } else {
      entry.equipped = false;
    }

    ctx.recomputeDerived(player);
    ctx.callbacks.onSaveCharacter?.(ctx.toPersistPayload(player), 'shop');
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
    if (def.job !== JOBS[player.job].family) {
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

  /**
   * Advances a player from their current Job Tier to the next Job Tier
   * (Tier 1 -> Tier 2 at Base LV 15 / Job LV 10, Tier 2 -> Tier 3 at Base LV 40 / Job LV 25).
   */
  advanceJob(
    ctx: WorldContext,
    player: WorldPlayer,
    targetJobId: JobId,
    now: number,
  ): AckResult<SelfState> {
    const currentDef = JOBS[player.job];
    const targetDef = JOBS[targetJobId];

    // GM Instant Class Switch: bypasses level, quest, Gold, and linear branch restrictions
    if (player.isGm) {
      if (player.job === targetJobId) {
        return { ok: false, error: `คุณกำลังเล่นอาชีพ ${targetDef.nameTh} อยู่แล้ว` };
      }

      const prevFamily = currentDef.family;
      player.job = targetJobId;

      if (prevFamily !== targetDef.family) {
        let refundedPoints = 0;
        for (const [nodeKey, level] of Object.entries(player.skillLevels)) {
          if (typeof level === 'number' && isSkillTreeNodeId(nodeKey)) {
            refundedPoints += Math.max(0, level - SKILL_TREE_NODES[nodeKey].baseLevel);
          }
        }
        player.skillLevels = {};
        player.skillPoints += refundedPoints;

        for (const item of player.inventory) {
          if (!item.equipped) continue;
          const eff = ITEMS[item.itemId].effect;
          if (eff.type === 'equip' && !canJobEquip(targetJobId, eff.jobs)) {
            item.equipped = false;
          }
        }
      }

      player.hotbar = targetDef.defaultHotbar;
      player.skillCooldowns = {};
      ctx.recomputeDerived(player);
      player.hp = player.derived.maxHp;
      player.sp = player.derived.maxSp;

      ctx.callbacks.onLevelUp?.(ctx.mapId, {
        characterId: player.characterId,
        kind: 'job',
        level: player.jobLevel,
        x: player.x,
        z: player.z,
      });
      ctx.callbacks.onSaveCharacter?.(ctx.toPersistPayload(player), 'job_advance');
      const state = ctx.toSelfState(player);
      ctx.callbacks.onSelfUpdate?.(player.socketId, state);
      return { ok: true, data: state };
    }

    if (!currentDef.advancesTo.includes(targetJobId)) {
      return { ok: false, error: 'ไม่สามารถเปลี่ยนไปยังอาชีพนี้จากคลาสปัจจุบันได้' };
    }

    const req = targetDef.advanceReq;
    if (!req) {
      return { ok: false, error: 'ไม่พบเงื่อนไขการเปลี่ยนอาชีพเป้าหมาย' };
    }
    if (player.baseLevel < req.minBaseLevel) {
      return {
        ok: false,
        error: `ต้องมี Base LV.${req.minBaseLevel} ขึ้นไป (ปัจจุบัน LV.${player.baseLevel})`,
      };
    }
    if (player.jobLevel < req.minJobLevel) {
      return {
        ok: false,
        error: `ต้องมี Job LV.${req.minJobLevel} ขึ้นไป (ปัจจุบัน Job LV.${player.jobLevel})`,
      };
    }
    if (player.gold < req.goldCost) {
      return {
        ok: false,
        error: `Gold ไม่พอสำหรับค่าธรรมเนียมเปลี่ยนอาชีพ (ต้องการ ${req.goldCost.toLocaleString()} G)`,
      };
    }
    if (req.requiredQuestId) {
      const questEntry = player.questProgress[req.requiredQuestId];
      if (questEntry?.status !== 'claimed') {
        const questDef = QUESTS[req.requiredQuestId];
        return {
          ok: false,
          error: `กรุณาทำเควส "${questDef.nameTh}" ให้สำเร็จและกดรับรางวัลก่อนเปลี่ยนอาชีพ`,
        };
      }
    }

    const prevJob = player.job;
    player.gold -= req.goldCost;
    player.job = targetJobId;

    if (targetDef.advanceBonusStats) {
      for (const statKey of STAT_KEYS) {
        const bonus = targetDef.advanceBonusStats[statKey] ?? 0;
        if (bonus > 0) {
          player.stats[statKey] = clamp(player.stats[statKey] + bonus, 1, MAX_STAT);
        }
      }
    }

    player.statusPoints += 10;
    player.skillPoints += 5;

    if (prevJob === 'drifter') {
      // Branching out from Rookie Brawler: refund spent Skill Tree points if switching family,
      // unequip incompatible gear, load the new class's default hotbar, and grant starter class weapon.
      if (targetDef.family !== 'drifter') {
        let refundedPoints = 0;
        for (const [nodeKey, level] of Object.entries(player.skillLevels)) {
          if (typeof level === 'number' && isSkillTreeNodeId(nodeKey)) {
            refundedPoints += Math.max(0, level - SKILL_TREE_NODES[nodeKey].baseLevel);
          }
        }
        player.skillLevels = {};
        player.skillPoints += refundedPoints;
      }

      for (const item of player.inventory) {
        if (!item.equipped) continue;
        const eff = ITEMS[item.itemId].effect;
        if (eff.type === 'equip' && !canJobEquip(targetJobId, eff.jobs)) {
          item.equipped = false;
        }
      }

      const giftGear = QUESTS.starter_slime_hunt.jobRewardGear[targetDef.family];
      const existingGift = player.inventory.find((entry) => entry.itemId === giftGear.itemId);
      if (!existingGift) {
        player.inventory.push({
          itemId: giftGear.itemId,
          quantity: 1,
          equipped: false,
          upgradeLevel: giftGear.upgradeLevel ?? 2,
        });
      }

      player.hotbar = targetDef.defaultHotbar;
      player.skillCooldowns = {};
    } else {
      // Class 2 / Class 3 progression: auto-place the newly unlocked signature skill in first empty slot
      const alreadyOnBar = player.hotbar.some(
        (slot) => slot?.kind === 'skill' && slot.skillId === targetDef.signatureSkill,
      );
      if (!alreadyOnBar) {
        const nextSlots: HotbarSlot[] = [...player.hotbar];
        while (nextSlots.length < HOTBAR_SLOT_COUNT) nextSlots.push(null);
        const emptyIdx = nextSlots.findIndex((slot) => slot === null);
        if (emptyIdx >= 0) {
          nextSlots[emptyIdx] = { kind: 'skill', skillId: targetDef.signatureSkill };
          const updatedHotbar: Hotbar = [
            nextSlots[0] ?? null,
            nextSlots[1] ?? null,
            nextSlots[2] ?? null,
            nextSlots[3] ?? null,
            nextSlots[4] ?? null,
            nextSlots[5] ?? null,
            nextSlots[6] ?? null,
            nextSlots[7] ?? null,
            nextSlots[8] ?? null,
          ];
          player.hotbar = updatedHotbar;
        }
      }
    }

    ctx.recomputeDerived(player);
    player.hp = player.derived.maxHp;
    player.sp = player.derived.maxSp;

    ctx.callbacks.onLevelUp?.(ctx.mapId, {
      characterId: player.characterId,
      kind: 'base',
      level: player.baseLevel,
      x: player.x,
      z: player.z,
    });
    ctx.callbacks.onLevelUp?.(ctx.mapId, {
      characterId: player.characterId,
      kind: 'job',
      level: player.jobLevel,
      x: player.x,
      z: player.z,
    });

    ctx.announce(
      'system',
      `🌟 ${player.name} เปลี่ยนอาชีพเป็น ${targetDef.name} (${targetDef.nameTh}) สำเร็จ!`,
      now,
    );

    ctx.callbacks.onSaveCharacter?.(ctx.toPersistPayload(player), 'job_advance');
    const state = ctx.toSelfState(player);
    ctx.callbacks.onSelfUpdate?.(player.socketId, state);
    return { ok: true, data: state };
  }
}
