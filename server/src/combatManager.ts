/**
 * CombatManager: owns RO-style ASPD auto-attacks, Hotbar skill & consumable
 * execution, Cast Bar lifecycle, 50% Chaos Resistance, Mini-Boss defeat
 * announcements, 1% Base EXP death penalty, and Respawn.
 */
import {
  DEATH_EXP_PENALTY,
  ITEMS,
  JOBS,
  MAPS,
  MONSTERS,
  RESPAWN_HP_RATIO,
  SKILLS,
  applyResistance,
  baseExpToNext,
  calcHealAmount,
  calcMagicDamage,
  calcPhysicalDamage,
  canJobUseSkill,
  computeCastTimeMs,
  distance2D,
  getActiveSkillLevel,
  rollCrit,
  rollHit,
  skillCooldownForLevel,
  skillPowerMultiplierForLevel,
} from '@game/shared';
import type { ItemId, SkillId, Vec2 } from '@game/shared';
import type { LootManager } from './lootManager.js';
import type { WorldContext, WorldMonster, WorldPlayer } from './worldTypes.js';

export class CombatManager {
  private readonly loot: LootManager;

  constructor(loot: LootManager) {
    this.loot = loot;
  }

  cancelCast(ctx: WorldContext, player: WorldPlayer): void {
    if (!player.activeCast) return;
    player.activeCast = null;
    if (player.state === 'casting') {
      player.state = 'idle';
    }
    ctx.callbacks.onCastCancel?.(ctx.mapId, player.characterId);
  }

  private findNearestLivingMonster(
    ctx: WorldContext,
    origin: Vec2,
    maxRange: number,
  ): WorldMonster | undefined {
    let bestDist = maxRange + 0.5;
    let best: WorldMonster | undefined;
    for (const m of ctx.monsters.values()) {
      if (m.state === 'dead') continue;
      const d = distance2D(origin, m);
      if (d <= bestDist) {
        bestDist = d;
        best = m;
      }
    }
    return best;
  }

  private applyDamageToMonster(
    ctx: WorldContext,
    attacker: WorldPlayer,
    monster: WorldMonster,
    damage: number,
    now: number,
  ): void {
    monster.hp = Math.max(0, monster.hp - damage);
    if (monster.targetId === null) {
      monster.targetId = attacker.characterId;
      monster.wanderTarget = null;
    }

    if (attacker.derived.lifestealPct > 0 && damage > 0) {
      const heal = Math.floor((damage * attacker.derived.lifestealPct) / 100);
      if (heal > 0) {
        attacker.hp = Math.min(attacker.derived.maxHp, attacker.hp + heal);
        ctx.callbacks.onSelfUpdate?.(attacker.socketId, ctx.toSelfState(attacker));
      }
    }

    if (monster.hp <= 0) {
      const def = MONSTERS[monster.monsterId];
      monster.state = 'dead';
      monster.targetId = null;
      monster.wanderTarget = null;
      monster.respawnAt = now + def.respawnMs;
      if (monster.activeAoeId !== null) {
        ctx.telegraphs.delete(monster.activeAoeId);
        monster.activeAoeId = null;
      }

      for (const p of ctx.players.values()) {
        if (p.attackTargetId === monster.id) {
          p.attackTargetId = null;
        }
      }

      if (def.tier === 'boss') {
        ctx.announce(
          'boss_defeat',
          `🔥 [WORLD BOSS DEFEATED] ${attacker.name} โค่นเวิลด์บอส ${def.name} (${def.nameTh ?? def.name}) ลงได้สำเร็จ!`,
          now,
        );
      } else if (def.tier === 'miniboss') {
        ctx.announce(
          'boss_defeat',
          `🏆 ${attacker.name} ปราบมินิบอส ${def.name} (${def.nameTh ?? def.name}) ลงได้สำเร็จ!`,
          now,
        );
      }

      this.loot.grantKillRewards(ctx, attacker, monster, now);
    }
  }

  performAutoAttack(
    ctx: WorldContext,
    player: WorldPlayer,
    monster: WorldMonster,
    now: number,
  ): void {
    const jobDef = JOBS[player.job];
    const monDef = MONSTERS[monster.monsterId];

    if (jobDef.attackKind === 'magic') {
      const raw = calcMagicDamage(
        { matk: player.derived.matk, defenderMdef: monDef.mdef, skillMultiplier: 1.0 },
        ctx.rng,
      );
      const finalDamage = applyResistance(raw, 'magic', monster.resist);
      this.applyDamageToMonster(ctx, player, monster, finalDamage, now);
      ctx.callbacks.onDamage?.(ctx.mapId, {
        sourceId: player.characterId,
        targetId: monster.id,
        targetKind: 'monster',
        amount: finalDamage,
        crit: false,
        miss: false,
        heal: false,
        skillId: null,
        x: monster.x,
        z: monster.z,
      });
      return;
    }

    const crit = rollCrit(player.derived.crit, ctx.rng);
    const hit = crit || rollHit(player.derived.hit, monDef.flee, ctx.rng);
    if (!hit) {
      ctx.callbacks.onDamage?.(ctx.mapId, {
        sourceId: player.characterId,
        targetId: monster.id,
        targetKind: 'monster',
        amount: 0,
        crit: false,
        miss: true,
        heal: false,
        skillId: null,
        x: monster.x,
        z: monster.z,
      });
      return;
    }

    const raw = calcPhysicalDamage(
      {
        atk: player.derived.atk,
        defenderDef: monDef.def,
        skillMultiplier: 1.0,
        crit,
      },
      ctx.rng,
    );
    const finalDamage = applyResistance(raw, 'physical', monster.resist);
    this.applyDamageToMonster(ctx, player, monster, finalDamage, now);
    ctx.callbacks.onDamage?.(ctx.mapId, {
      sourceId: player.characterId,
      targetId: monster.id,
      targetKind: 'monster',
      amount: finalDamage,
      crit,
      miss: false,
      heal: false,
      skillId: null,
      x: monster.x,
      z: monster.z,
    });
  }

  useSkill(
    ctx: WorldContext,
    player: WorldPlayer,
    skillId: SkillId,
    requestedTargetId: string | null,
    now: number,
  ): boolean {
    if (player.state === 'dead') return false;

    const skill = SKILLS[skillId];
    if (!canJobUseSkill(player.job, skillId)) {
      ctx.callbacks.onNotice?.(player.socketId, 'invalid_intent', 'อาชีพของคุณไม่สามารถใช้สกิลนี้ได้');
      return false;
    }
    if (player.activeCast) {
      ctx.callbacks.onNotice?.(player.socketId, 'on_cooldown', 'กำลังร่ายสกิลอยู่');
      return false;
    }
    const readyAt = player.skillCooldowns[skillId] ?? 0;
    if (now < readyAt) {
      ctx.callbacks.onNotice?.(player.socketId, 'on_cooldown', 'สกิลยังติดคูลดาวน์');
      return false;
    }
    if (player.sp < skill.spCost) {
      ctx.callbacks.onNotice?.(player.socketId, 'not_enough_sp', 'SP ไม่เพียงพอ');
      return false;
    }

    let resolvedTargetId: string | null = null;
    if (skill.target === 'enemy') {
      const candidateId = requestedTargetId ?? player.attackTargetId;
      let target = candidateId ? ctx.monsters.get(candidateId) : undefined;
      if (!target || target.state === 'dead') {
        target = this.findNearestLivingMonster(ctx, player, skill.range);
      }
      if (!target) {
        ctx.callbacks.onNotice?.(
          player.socketId,
          'out_of_range',
          'ไม่พบมอนสเตอร์ในระยะสกิล กรุณาเข้าใกล้หรือคลิกเลือกเป้า',
        );
        return false;
      }
      if (distance2D(player, target) > skill.range + 0.5) {
        ctx.callbacks.onNotice?.(player.socketId, 'out_of_range', 'เป้าหมายอยู่นอกระยะสกิล');
        return false;
      }
      resolvedTargetId = target.id;
      player.attackTargetId = target.id;
      player.pickupTargetId = null;
      if (Math.abs(target.x - player.x) > 0.05) {
        player.facing = target.x < player.x ? -1 : 1;
      }
    }

    const castMs = computeCastTimeMs(skill.castTimeMs, player.derived.castTimeMultiplier);
    if (castMs > 0) {
      player.moveTarget = null;
      player.moveDir = { dx: 0, dz: 0 };
      player.pickupTargetId = null;
      player.state = 'casting';
      player.activeCast = {
        skillId,
        targetId: resolvedTargetId,
        startedAt: now,
        endsAt: now + castMs,
      };
      ctx.callbacks.onCastStart?.(ctx.mapId, {
        casterId: player.characterId,
        skillId,
        durationMs: castMs,
        endsAt: now + castMs,
      });
      return true;
    }

    return this.executeSkill(ctx, player, skillId, resolvedTargetId, now);
  }

  executeSkill(
    ctx: WorldContext,
    player: WorldPlayer,
    skillId: SkillId,
    targetId: string | null,
    now: number,
  ): boolean {
    const skill = SKILLS[skillId];
    if (player.sp < skill.spCost) {
      ctx.callbacks.onNotice?.(player.socketId, 'not_enough_sp', 'SP ไม่เพียงพอ');
      return false;
    }

    const activeSkillLevel = getActiveSkillLevel(player.job, player.skillLevels);
    const effectiveCooldownMs = skillCooldownForLevel(skill.cooldownMs, activeSkillLevel);

    if (skill.kind === 'heal') {
      player.sp -= skill.spCost;
      player.skillCooldowns[skillId] = now + effectiveCooldownMs;
      const baseHeal = calcHealAmount(
        skill.healBase,
        player.derived.effectiveStats.int,
        player.baseLevel,
      );
      const healAmt = Math.max(1, Math.floor(skillPowerMultiplierForLevel(baseHeal, activeSkillLevel)));
      player.hp = Math.min(player.derived.maxHp, player.hp + healAmt);
      ctx.callbacks.onDamage?.(ctx.mapId, {
        sourceId: player.characterId,
        targetId: player.characterId,
        targetKind: 'player',
        amount: healAmt,
        crit: false,
        miss: false,
        heal: true,
        skillId,
        x: player.x,
        z: player.z,
      });
      ctx.callbacks.onSelfUpdate?.(player.socketId, ctx.toSelfState(player));
      return true;
    }

    const monster = targetId ? ctx.monsters.get(targetId) : undefined;
    if (!monster || monster.state === 'dead') {
      ctx.callbacks.onNotice?.(player.socketId, 'invalid_intent', 'เป้าหมายหายไปหรือถูกกำจัดแล้ว');
      return false;
    }
    if (distance2D(player, monster) > skill.range + 1.0) {
      ctx.callbacks.onNotice?.(player.socketId, 'out_of_range', 'เป้าหมายหลุดออกจากระยะสกิล');
      return false;
    }

    player.sp -= skill.spCost;
    player.skillCooldowns[skillId] = now + effectiveCooldownMs;
    const scaledDamageMultiplier = skillPowerMultiplierForLevel(
      skill.damageMultiplier,
      activeSkillLevel,
    );

    // Collect single target or all living monsters inside AoE radius
    const targets: WorldMonster[] = [monster];
    if (skill.aoeRadius !== undefined && skill.aoeRadius > 0) {
      const origin = skill.range <= 3.5 ? player : monster;
      for (const candidate of ctx.monsters.values()) {
        if (candidate.id === monster.id || candidate.state === 'dead' || candidate.hp <= 0) {
          continue;
        }
        if (distance2D(origin, candidate) <= skill.aoeRadius) {
          targets.push(candidate);
        }
      }
    }

    for (const hitTarget of targets) {
      const monDef = MONSTERS[hitTarget.monsterId];
      for (let h = 0; h < skill.hits; h += 1) {
        if (hitTarget.hp <= 0) break;
        const spreadX = skill.hits > 1 ? (h - (skill.hits - 1) / 2) * 0.45 : 0;
        const spreadZ = skill.hits > 1 ? (h % 2 === 0 ? -0.15 : 0.15) : 0;

        if (skill.kind === 'magic') {
          const raw = calcMagicDamage(
            {
              matk: player.derived.matk,
              defenderMdef: monDef.mdef,
              skillMultiplier: scaledDamageMultiplier,
            },
            ctx.rng,
          );
          const finalDamage = applyResistance(raw, 'magic', hitTarget.resist);
          this.applyDamageToMonster(ctx, player, hitTarget, finalDamage, now);
          ctx.callbacks.onDamage?.(ctx.mapId, {
            sourceId: player.characterId,
            targetId: hitTarget.id,
            targetKind: 'monster',
            amount: finalDamage,
            crit: false,
            miss: false,
            heal: false,
            skillId,
            x: hitTarget.x + spreadX,
            z: hitTarget.z + spreadZ,
          });
        } else {
          const crit = rollCrit(player.derived.crit, ctx.rng);
          const hit = crit || rollHit(player.derived.hit, monDef.flee, ctx.rng);
          if (!hit) {
            ctx.callbacks.onDamage?.(ctx.mapId, {
              sourceId: player.characterId,
              targetId: hitTarget.id,
              targetKind: 'monster',
              amount: 0,
              crit: false,
              miss: true,
              heal: false,
              skillId,
              x: hitTarget.x + spreadX,
              z: hitTarget.z + spreadZ,
            });
          } else {
            const raw = calcPhysicalDamage(
              {
                atk: player.derived.atk,
                defenderDef: monDef.def,
                skillMultiplier: scaledDamageMultiplier,
                crit,
              },
              ctx.rng,
            );
            const finalDamage = applyResistance(raw, 'physical', hitTarget.resist);
            this.applyDamageToMonster(ctx, player, hitTarget, finalDamage, now);
            ctx.callbacks.onDamage?.(ctx.mapId, {
              sourceId: player.characterId,
              targetId: hitTarget.id,
              targetKind: 'monster',
              amount: finalDamage,
              crit,
              miss: false,
              heal: false,
              skillId,
              x: hitTarget.x + spreadX,
              z: hitTarget.z + spreadZ,
            });
          }
        }
      }
    }

    ctx.callbacks.onSelfUpdate?.(player.socketId, ctx.toSelfState(player));
    return true;
  }

  useItem(ctx: WorldContext, player: WorldPlayer, itemId: ItemId, now: number): boolean {
    if (player.state === 'dead') return false;

    const def = ITEMS[itemId];
    if (
      def.effect.type !== 'heal_hp' &&
      def.effect.type !== 'heal_sp' &&
      def.effect.type !== 'heal_both'
    ) {
      ctx.callbacks.onNotice?.(
        player.socketId,
        'invalid_intent',
        'ไอเทมนี้ไม่สามารถกดใช้จาก Hotbar ได้',
      );
      return false;
    }

    if (now < player.nextItemUseAt) {
      ctx.callbacks.onNotice?.(player.socketId, 'on_cooldown', 'กรุณารอสักครู่ก่อนใช้ไอเทมชิ้นถัดไป');
      return false;
    }

    const invIndex = player.inventory.findIndex((entry) => entry.itemId === itemId);
    const invEntry = invIndex >= 0 ? player.inventory[invIndex] : undefined;
    if (!invEntry || invEntry.quantity <= 0) {
      ctx.callbacks.onNotice?.(player.socketId, 'missing_item', `ไม่มี ${def.nameTh} ในกระเป๋า`);
      return false;
    }

    let restored = 0;
    let displayAmount = 0;
    if (def.effect.type === 'heal_hp') {
      const prevHp = player.hp;
      player.hp = Math.min(player.derived.maxHp, player.hp + def.effect.amount);
      restored = player.hp - prevHp;
      displayAmount = def.effect.amount;
    } else if (def.effect.type === 'heal_sp') {
      const prevSp = player.sp;
      player.sp = Math.min(player.derived.maxSp, player.sp + def.effect.amount);
      restored = player.sp - prevSp;
      displayAmount = def.effect.amount;
    } else {
      const prevHp = player.hp;
      const prevSp = player.sp;
      player.hp = Math.min(player.derived.maxHp, player.hp + def.effect.hpAmount);
      player.sp = Math.min(player.derived.maxSp, player.sp + def.effect.spAmount);
      restored = player.hp - prevHp + (player.sp - prevSp);
      displayAmount = def.effect.hpAmount;
    }

    const nextQty = invEntry.quantity - 1;
    if (nextQty <= 0) {
      player.inventory.splice(invIndex, 1);
    } else {
      invEntry.quantity = nextQty;
    }
    player.nextItemUseAt = now + def.cooldownMs;

    ctx.callbacks.onInventoryChanged?.(player.characterId, itemId, nextQty);
    ctx.callbacks.onDamage?.(ctx.mapId, {
      sourceId: player.characterId,
      targetId: player.characterId,
      targetKind: 'player',
      amount: restored > 0 ? restored : displayAmount,
      crit: false,
      miss: false,
      heal: true,
      skillId: null,
      x: player.x,
      z: player.z,
    });
    ctx.callbacks.onSelfUpdate?.(player.socketId, ctx.toSelfState(player));
    return true;
  }

  handlePlayerDamaged(ctx: WorldContext, victim: WorldPlayer, damage: number): void {
    if (victim.state === 'dead') return;
    victim.hp = Math.max(0, victim.hp - damage);
    if (victim.hp <= 0) {
      this.cancelCast(ctx, victim);
      victim.state = 'dead';
      victim.moveTarget = null;
      victim.moveDir = { dx: 0, dz: 0 };
      victim.attackTargetId = null;
      victim.pickupTargetId = null;
      const expPenalty = Math.floor(baseExpToNext(victim.baseLevel) * DEATH_EXP_PENALTY);
      victim.baseExp = Math.max(0, victim.baseExp - expPenalty);
    }
    ctx.callbacks.onSelfUpdate?.(victim.socketId, ctx.toSelfState(victim));
  }

  respawnPlayer(ctx: WorldContext, player: WorldPlayer): boolean {
    if (player.state !== 'dead') return false;

    const spawn = MAPS[ctx.mapId].playerSpawn;
    player.x = spawn.x;
    player.z = spawn.z;
    player.hp = Math.max(1, Math.floor(player.derived.maxHp * RESPAWN_HP_RATIO));
    player.sp = Math.max(player.sp, Math.floor(player.derived.maxSp * 0.5));
    player.state = 'idle';
    player.moveTarget = null;
    player.moveDir = { dx: 0, dz: 0 };
    player.attackTargetId = null;
    player.pickupTargetId = null;
    player.activeCast = null;
    ctx.callbacks.onSaveCharacter?.(ctx.toPersistPayload(player), 'respawn');
    ctx.callbacks.onSelfUpdate?.(player.socketId, ctx.toSelfState(player));
    return true;
  }
}
