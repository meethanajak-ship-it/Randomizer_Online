/**
 * QuestService: server-authoritative starter & progression quests that grant
 * job-specific equipment rewards (with starter +2/+3 upgrades), Gold, and EXP.
 */
import {
  ITEMS,
  JOBS,
  MAX_BASE_LEVEL,
  MAX_JOB_LEVEL,
  MAX_UPGRADE_LEVEL,
  MONSTERS,
  QUESTS,
  QUEST_IDS,
  applyExpGain,
  baseExpToNext,
  clamp,
  jobExpToNext,
  statPointsForLevel,
} from '@game/shared';
import type {
  AckResult,
  MonsterId,
  QuestId,
  QuestRewardItem,
  SelfState,
} from '@game/shared';
import type { WorldContext, WorldPlayer } from './worldTypes.js';

export class QuestService {
  private grantRewardItem(player: WorldPlayer, reward: QuestRewardItem): void {
    const def = ITEMS[reward.itemId];
    const upgradeLv =
      def.effect.type === 'equip'
        ? clamp(Math.floor(reward.upgradeLevel ?? 0), 0, MAX_UPGRADE_LEVEL)
        : 0;
    const existing = player.inventory.find((entry) => entry.itemId === reward.itemId);
    if (existing) {
      if (def.stackable) {
        existing.quantity = Math.min(def.maxStack, existing.quantity + reward.quantity);
      } else if (def.effect.type === 'equip' && upgradeLv > existing.upgradeLevel) {
        existing.upgradeLevel = upgradeLv;
      }
    } else {
      player.inventory.push({
        itemId: reward.itemId,
        quantity: def.stackable ? Math.min(def.maxStack, reward.quantity) : 1,
        equipped: false,
        upgradeLevel: upgradeLv,
      });
    }
  }

  acceptQuest(ctx: WorldContext, player: WorldPlayer, questId: QuestId): AckResult<SelfState> {
    if (ctx.mapId !== 'starter_town_00') {
      return {
        ok: false,
        error: 'กรุณากลับเข้าเมืองเริ่มต้น (Rift Haven) เพื่อรับเควสกับ Guild Master Sora!',
      };
    }
    const def = QUESTS[questId];
    const current = player.questProgress[questId];
    if (current?.status === 'active') {
      return { ok: false, error: `คุณกำลังทำเควส "${def.nameTh}" อยู่แล้ว` };
    }
    if (current?.status === 'claimed') {
      return { ok: false, error: `คุณทำเควส "${def.nameTh}" สำเร็จและรับรางวัลไปแล้ว` };
    }
    if (def.requiredJob && player.job !== def.requiredJob) {
      return {
        ok: false,
        error: `เควสนี้รับได้เฉพาะอาชีพ ${JOBS[def.requiredJob].nameTh} เท่านั้น`,
      };
    }
    if (def.minBaseLevel !== undefined && player.baseLevel < def.minBaseLevel) {
      return {
        ok: false,
        error: `ต้องมี Base LV.${def.minBaseLevel} ขึ้นไปจึงจะรับเควสนี้ได้ (ปัจจุบัน LV.${player.baseLevel})`,
      };
    }
    if (def.minJobLevel !== undefined && player.jobLevel < def.minJobLevel) {
      return {
        ok: false,
        error: `ต้องมี Job LV.${def.minJobLevel} ขึ้นไปจึงจะรับเควสนี้ได้ (ปัจจุบัน Job LV.${player.jobLevel})`,
      };
    }
    if (def.prerequisiteQuestId !== null) {
      const pre = player.questProgress[def.prerequisiteQuestId];
      if (pre?.status !== 'claimed') {
        const preDef = QUESTS[def.prerequisiteQuestId];
        return {
          ok: false,
          error: `กรุณาทำเควส "${preDef.nameTh}" ให้เสร็จและรับรางวัลก่อน`,
        };
      }
    }

    player.questProgress[questId] = { status: 'active', progress: 0 };
    ctx.callbacks.onSaveCharacter?.(ctx.toPersistPayload(player), 'quest');
    const state = ctx.toSelfState(player);
    ctx.callbacks.onSelfUpdate?.(player.socketId, state);
    return { ok: true, data: state };
  }

  /**
   * Increments active hunt quest counters for every eligible killer / party
   * member when a monster is defeated.
   */
  onMonsterKilled(
    ctx: WorldContext,
    recipients: readonly WorldPlayer[],
    monsterId: MonsterId,
  ): void {
    for (const player of recipients) {
      for (const questId of QUEST_IDS) {
        const entry = player.questProgress[questId];
        if (!entry || entry.status !== 'active') continue;
        const def = QUESTS[questId];
        if (def.targetMonsterId !== monsterId) continue;
        if (entry.progress >= def.targetCount) continue;

        entry.progress = Math.min(def.targetCount, entry.progress + 1);
        const monName = MONSTERS[monsterId].name;
        if (entry.progress >= def.targetCount) {
          const msg =
            questId === 'job_change_trial'
              ? `🎉 เควสเปลี่ยนอาชีพครบ ${def.targetCount}/${def.targetCount} แล้ว! กดส่งเควสและเลือกอาชีพใหม่ได้ 6 สายในหน้า เปลี่ยนอาชีพ [J]`
              : `🎉 เควส "${def.nameTh}" สำเร็จครบ ${def.targetCount}/${def.targetCount} แล้ว! กดรับอุปกรณ์ประจำอาชีพในหน้า เควส [Q]`;
          ctx.callbacks.onNotice?.(player.socketId, 'invalid_intent', msg);
        } else {
          ctx.callbacks.onNotice?.(
            player.socketId,
            'invalid_intent',
            `📜 เควส "${def.nameTh}": ${monName} (${entry.progress}/${def.targetCount})`,
          );
        }
      }
    }
  }

  claimQuestReward(
    ctx: WorldContext,
    player: WorldPlayer,
    questId: QuestId,
  ): AckResult<SelfState> {
    if (ctx.mapId !== 'starter_town_00') {
      return {
        ok: false,
        error: 'กรุณากลับเข้าเมืองเริ่มต้น (Rift Haven) เพื่อส่งเควสและรับรางวัลกับ Guild Master Sora!',
      };
    }
    const def = QUESTS[questId];
    const entry = player.questProgress[questId];
    if (!entry || entry.status !== 'active') {
      return { ok: false, error: 'คุณยังไม่ได้รับเควสนี้หรือรับรางวัลไปแล้ว' };
    }
    if (entry.progress < def.targetCount) {
      return {
        ok: false,
        error: `ยังไม่ครบเป้าหมาย (${entry.progress}/${def.targetCount})`,
      };
    }

    entry.status = 'claimed';
    player.gold += def.rewardGold;

    // Grant job-specific equipment reward + bonus items
    const jobGear = def.jobRewardGear[JOBS[player.job].family];
    this.grantRewardItem(player, jobGear);
    for (const bonus of def.bonusItems) {
      this.grantRewardItem(player, bonus);
    }

    // Grant Base & Job EXP with full Level-Up support
    const prevBaseLv = player.baseLevel;
    const baseRes = applyExpGain(
      player.baseLevel,
      player.baseExp,
      def.rewardBaseExp,
      baseExpToNext,
      MAX_BASE_LEVEL,
    );
    player.baseLevel = baseRes.level;
    player.baseExp = baseRes.exp;

    const jobRes = applyExpGain(
      player.jobLevel,
      player.jobExp,
      def.rewardJobExp,
      jobExpToNext,
      MAX_JOB_LEVEL,
    );
    player.jobLevel = jobRes.level;
    player.jobExp = jobRes.exp;

    if (baseRes.levelsGained > 0) {
      for (let lv = prevBaseLv + 1; lv <= player.baseLevel; lv += 1) {
        player.statusPoints += statPointsForLevel(lv);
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
    }

    if (jobRes.levelsGained > 0) {
      player.skillPoints += jobRes.levelsGained;
      ctx.callbacks.onLevelUp?.(ctx.mapId, {
        characterId: player.characterId,
        kind: 'job',
        level: player.jobLevel,
        x: player.x,
        z: player.z,
      });
    }

    ctx.callbacks.onSaveCharacter?.(ctx.toPersistPayload(player), 'quest');
    const state = ctx.toSelfState(player);
    ctx.callbacks.onSelfUpdate?.(player.socketId, state);
    return { ok: true, data: state };
  }
}
