/**
 * MonsterManager: owns 3-tier Monster AI (pixel_slime, mecha_wolf, oni_overlord),
 * Mutated Monsters (17% roll on spawn/respawn), and map-wide Mini-Boss spawn announcements.
 */
import { randomUUID } from 'node:crypto';
import {
  BOSS_AOE_COOLDOWN_MS,
  BOSS_AOE_RADIUS,
  BOSS_AOE_SKILL_NAME,
  BOSS_AOE_SKILL_NAME_TH,
  BOSS_AOE_TELEGRAPH_MS,
  FIELD_EVENTS,
  GM_MAX_EXTRA_SPAWNS,
  MAPS,
  MONSTERS,
  MUTATIONS,
  calcBossAoeDamage,
  calcMonsterDamage,
  clamp,
  distance2D,
  monsterInstanceStats,
  randomFloat,
  randomInt,
  rollChaosResist,
  rollHit,
  rollMutation,
} from '@game/shared';
import type { Rng } from '@game/shared';
import type {
  BossAoeDetonateEvent,
  DamageEvent,
  FieldEventId,
  MapId,
  MonsterId,
  MonsterResist,
  MonsterSnapshot,
  MutationType,
  SpawnZone,
  Vec2,
} from '@game/shared';
import type { WorldMonster, WorldPlayer, WorldTelegraph } from './worldTypes.js';

export interface MonsterStepHandlers {
  readonly onPlayerHit: (player: WorldPlayer, monster: WorldMonster, damage: number) => void;
  readonly onDamageEvent: (event: DamageEvent) => void;
  readonly onMiniBossSpawn: (monster: WorldMonster) => void;
  readonly onBossAoeDetonate: (event: BossAoeDetonateEvent) => void;
}

function randomPointInZone(
  zone: SpawnZone,
  bounds: { minX: number; maxX: number; minZ: number; maxZ: number },
  rng: Rng,
): Vec2 {
  const angle = randomFloat(0, Math.PI * 2, rng);
  const r = Math.sqrt(rng()) * zone.radius;
  return {
    x: clamp(zone.center.x + Math.cos(angle) * r, bounds.minX + 1, bounds.maxX - 1),
    z: clamp(zone.center.z + Math.sin(angle) * r, bounds.minZ + 1, bounds.maxZ - 1),
  };
}

function populateFreshMonster(
  monster: WorldMonster,
  bounds: { minX: number; maxX: number; minZ: number; maxZ: number },
  rng: Rng,
  now: number,
): void {
  const pos = randomPointInZone(monster.zone, bounds, rng);
  const mutation = rollMutation(rng);
  const resist: MonsterResist = MUTATIONS[mutation].randomResist
    ? rollChaosResist(rng)
    : 'none';
  const stats = monsterInstanceStats(monster.monsterId, mutation);

  monster.mutation = mutation;
  monster.resist = resist;
  monster.x = pos.x;
  monster.z = pos.z;
  monster.facing = rng() < 0.5 ? -1 : 1;
  monster.state = 'idle';
  monster.hp = stats.maxHp;
  monster.maxHp = stats.maxHp;
  monster.attackDelayMs = stats.attackDelayMs;
  monster.moveSpeed = stats.moveSpeed;
  monster.scale = stats.scale;
  monster.targetId = null;
  monster.nextAttackAt = now + 500;
  monster.nextAoeAt = now + 3_500;
  monster.activeAoeId = null;
  monster.wanderTarget = null;
  monster.nextWanderAt = now + randomInt(1_500, 4_500, rng);
  monster.respawnAt = null;
}

export class MonsterManager {
  spawnInitialMonsters(mapId: MapId, rng: Rng, now: number): Map<string, WorldMonster> {
    const mapDef = MAPS[mapId];
    const monsters = new Map<string, WorldMonster>();
    if (mapDef.safeZone) {
      return monsters;
    }
    let seq = 0;

    for (const zone of mapDef.spawnZones) {
      for (let i = 0; i < zone.count; i += 1) {
        seq += 1;
        const id = `mon_${zone.monsterId}_${seq}`;
        const monster: WorldMonster = {
          id,
          monsterId: zone.monsterId,
          zone,
          home: { x: zone.center.x, z: zone.center.z },
          mutation: 'none',
          resist: 'none',
          x: zone.center.x,
          z: zone.center.z,
          facing: 1,
          state: 'idle',
          hp: 1,
          maxHp: 1,
          attackDelayMs: 1000,
          moveSpeed: 1,
          scale: 1,
          targetId: null,
          nextAttackAt: now,
          nextAoeAt: now + 3_500,
          activeAoeId: null,
          wanderTarget: null,
          nextWanderAt: now,
          respawnAt: null,
        };
        populateFreshMonster(monster, mapDef.bounds, rng, now);
        monsters.set(id, monster);
      }
    }

    return monsters;
  }

  /** GM `/spawn` command: spawns an extra monster near `origin` (capped at GM_MAX_EXTRA_SPAWNS). */
  spawnAdminMonster(
    monsters: Map<string, WorldMonster>,
    mapId: MapId,
    monsterId: MonsterId,
    mutation: MutationType,
    origin: Vec2,
    rng: Rng,
    now: number,
  ): WorldMonster | null {
    if (MAPS[mapId].safeZone) {
      return null;
    }
    let extraCount = 0;
    for (const m of monsters.values()) {
      if (m.isAdminSpawn && m.state !== 'dead') extraCount += 1;
    }
    if (extraCount >= GM_MAX_EXTRA_SPAWNS) {
      return null;
    }

    const bounds = MAPS[mapId].bounds;
    const angle = randomFloat(0, Math.PI * 2, rng);
    const dist = randomFloat(2.2, 4.0, rng);
    const x = clamp(origin.x + Math.cos(angle) * dist, bounds.minX + 1, bounds.maxX - 1);
    const z = clamp(origin.z + Math.sin(angle) * dist, bounds.minZ + 1, bounds.maxZ - 1);
    const stats = monsterInstanceStats(monsterId, mutation);
    const resist: MonsterResist = MUTATIONS[mutation].randomResist
      ? rollChaosResist(rng)
      : 'none';
    const zone: SpawnZone = {
      monsterId,
      center: { x, z },
      radius: 8,
      count: 1,
    };

    const id = `gm_${monsterId}_${randomUUID().slice(0, 8)}`;
    const spawned: WorldMonster = {
      id,
      monsterId,
      zone,
      home: { x, z },
      mutation,
      resist,
      x,
      z,
      facing: rng() < 0.5 ? -1 : 1,
      state: 'idle',
      hp: stats.maxHp,
      maxHp: stats.maxHp,
      attackDelayMs: stats.attackDelayMs,
      moveSpeed: stats.moveSpeed,
      scale: stats.scale,
      targetId: null,
      nextAttackAt: now + 600,
      nextAoeAt: now + 3_500,
      activeAoeId: null,
      wanderTarget: null,
      nextWanderAt: now + 2_000,
      respawnAt: null,
      isAdminSpawn: true,
    };
    monsters.set(id, spawned);
    return spawned;
  }

  /** Spawns a non-respawning wave monster inside a Chaos Rift instance. */
  spawnWaveMonster(
    monsters: Map<string, WorldMonster>,
    mapId: MapId,
    monsterId: MonsterId,
    mutation: MutationType,
    pos: Vec2,
    rng: Rng,
    now: number,
  ): WorldMonster {
    const bounds = MAPS[mapId].bounds;
    const x = clamp(pos.x, bounds.minX + 1.5, bounds.maxX - 1.5);
    const z = clamp(pos.z, bounds.minZ + 1.5, bounds.maxZ - 1.5);
    const stats = monsterInstanceStats(monsterId, mutation);
    const resist: MonsterResist = MUTATIONS[mutation].randomResist
      ? rollChaosResist(rng)
      : 'none';
    const zone: SpawnZone = {
      monsterId,
      center: { x: 0, z: 0 },
      radius: 16,
      count: 1,
    };

    const id = `rift_${monsterId}_${randomUUID().slice(0, 8)}`;
    const spawned: WorldMonster = {
      id,
      monsterId,
      zone,
      home: { x, z },
      mutation,
      resist,
      x,
      z,
      facing: rng() < 0.5 ? -1 : 1,
      state: 'idle',
      hp: stats.maxHp,
      maxHp: stats.maxHp,
      attackDelayMs: stats.attackDelayMs,
      moveSpeed: stats.moveSpeed,
      scale: stats.scale,
      targetId: null,
      nextAttackAt: now + 700,
      nextAoeAt: now + 3_500,
      activeAoeId: null,
      wanderTarget: null,
      nextWanderAt: now + 1_500,
      respawnAt: null,
      noRespawn: true,
    };
    monsters.set(id, spawned);
    return spawned;
  }

  toSnapshot(m: WorldMonster): MonsterSnapshot {
    return {
      id: m.id,
      monsterId: m.monsterId,
      mutation: m.mutation,
      resist: m.resist,
      x: Math.round(m.x * 1000) / 1000,
      z: Math.round(m.z * 1000) / 1000,
      facing: m.facing,
      state: m.state,
      hp: m.hp,
      maxHp: m.maxHp,
      targetId: m.targetId,
      scale: Math.round(m.scale * 100) / 100,
    };
  }

  step(
    monsters: Map<string, WorldMonster>,
    players: ReadonlyMap<string, WorldPlayer>,
    telegraphs: Map<string, WorldTelegraph>,
    fieldEvent: FieldEventId,
    mapId: MapId,
    dt: number,
    now: number,
    rng: Rng,
    handlers: MonsterStepHandlers,
  ): void {
    // Hard server guarantee: monsters & AoE telegraphs can NEVER exist inside Safe Zone towns.
    if (MAPS[mapId].safeZone) {
      if (monsters.size > 0) monsters.clear();
      if (telegraphs.size > 0) telegraphs.clear();
      return;
    }
    const bounds = MAPS[mapId].bounds;
    const fieldMods = FIELD_EVENTS[fieldEvent].modifiers;

    // 1. Resolve active Mini-Boss AoE Telegraphs
    for (const [telegraphId, telegraph] of telegraphs.entries()) {
      const caster = monsters.get(telegraph.casterId);
      if (!caster || caster.state === 'dead') {
        telegraphs.delete(telegraphId);
        if (caster && caster.activeAoeId === telegraphId) {
          caster.activeAoeId = null;
        }
        continue;
      }

      if (now < telegraph.detonatesAt) continue;

      telegraphs.delete(telegraphId);
      if (caster.activeAoeId === telegraphId) {
        caster.activeAoeId = null;
        caster.state = 'idle';
      }

      handlers.onBossAoeDetonate({
        id: telegraph.id,
        x: telegraph.x,
        z: telegraph.z,
        radius: telegraph.radius,
      });

      for (const candidate of players.values()) {
        if (candidate.state === 'dead') continue;
        if (distance2D(candidate, telegraph) > telegraph.radius) continue;

        const amount = calcBossAoeDamage(
          {
            monsterId: caster.monsterId,
            mutation: caster.mutation,
            fieldEvent,
            defenderDef: candidate.derived.def,
          },
          rng,
        );
        handlers.onPlayerHit(candidate, caster, amount);
        handlers.onDamageEvent({
          sourceId: caster.id,
          targetId: candidate.characterId,
          targetKind: 'player',
          amount,
          crit: true,
          miss: false,
          heal: false,
          skillId: null,
          x: candidate.x,
          z: candidate.z,
        });
      }
    }

    // 2. Step each monster's AI & Boss AoE cast trigger
    for (const monster of monsters.values()) {
      const def = MONSTERS[monster.monsterId];

      if (monster.state === 'dead') {
        if (monster.activeAoeId !== null) {
          telegraphs.delete(monster.activeAoeId);
          monster.activeAoeId = null;
        }
        if (monster.isAdminSpawn || monster.noRespawn) {
          monsters.delete(monster.id);
          continue;
        }
        if (monster.respawnAt !== null && now >= monster.respawnAt) {
          populateFreshMonster(monster, bounds, rng, now);
          if (def.tier === 'miniboss' || def.tier === 'boss') {
            handlers.onMiniBossSpawn(monster);
          }
        }
        continue;
      }

      // While channeling an AoE telegraph, hold position in 'casting' state
      if (monster.activeAoeId !== null) {
        monster.state = 'casting';
        continue;
      }

      // Validate current target or leash back to spawn zone
      let target = monster.targetId ? players.get(monster.targetId) : undefined;
      if (target) {
        const distToTarget = distance2D(monster, target);
        const distFromHome = distance2D(monster, monster.home);
        if (
          target.state === 'dead' ||
          (!monster.noRespawn &&
            (distToTarget > def.chaseRange || distFromHome > def.chaseRange + monster.zone.radius))
        ) {
          monster.targetId = null;
          target = undefined;
          monster.wanderTarget = randomPointInZone(monster.zone, bounds, rng);
          if (!monster.noRespawn) {
            monster.hp = monster.maxHp;
          }
        }
      } else if (monster.targetId !== null) {
        monster.targetId = null;
      }

      // Aggressive, Mini-Boss, and Rift wave aggro scan (paused during pixel_peace for overworld)
      const isRiftWave = monster.noRespawn === true;
      const aggroRadius = isRiftWave ? 30 : def.aggroRange;
      if (
        !target &&
        (isRiftWave || (def.tier !== 'passive' && !fieldMods.monstersPassive)) &&
        aggroRadius > 0
      ) {
        let bestDist = aggroRadius;
        let chosen: WorldPlayer | undefined;
        for (const candidate of players.values()) {
          if (candidate.state === 'dead') continue;
          const d = distance2D(monster, candidate);
          if (d <= bestDist) {
            bestDist = d;
            chosen = candidate;
          }
        }
        if (chosen) {
          monster.targetId = chosen.characterId;
          monster.wanderTarget = null;
          target = chosen;
        }
      }

      if (target) {
        const vx = target.x - monster.x;
        const vz = target.z - monster.z;
        const dist = Math.hypot(vx, vz);

        if (Math.abs(vx) > 0.05) {
          monster.facing = vx < 0 ? -1 : 1;
        }

        // Phase 7+: Mini-Boss & World Boss AoE Telegraph with per-boss themed skill name & radius
        if (
          (def.tier === 'miniboss' || def.tier === 'boss') &&
          now >= monster.nextAoeAt &&
          dist <= def.aggroRange + 2
        ) {
          const telegraphId = `aoe_${randomUUID()}`;
          const telegraph: WorldTelegraph = {
            id: telegraphId,
            casterId: monster.id,
            skillName: def.aoeSkillName ?? BOSS_AOE_SKILL_NAME,
            skillNameTh: def.aoeSkillNameTh ?? BOSS_AOE_SKILL_NAME_TH,
            x: Math.round(clamp(target.x, bounds.minX + 1, bounds.maxX - 1) * 100) / 100,
            z: Math.round(clamp(target.z, bounds.minZ + 1, bounds.maxZ - 1) * 100) / 100,
            radius: def.aoeRadius ?? BOSS_AOE_RADIUS,
            startedAt: now,
            detonatesAt: now + BOSS_AOE_TELEGRAPH_MS,
          };
          telegraphs.set(telegraphId, telegraph);
          monster.activeAoeId = telegraphId;
          monster.nextAoeAt = now + BOSS_AOE_COOLDOWN_MS;
          monster.nextAttackAt = now + BOSS_AOE_TELEGRAPH_MS + 400;
          monster.state = 'casting';
          continue;
        }

        if (dist <= def.attackRange) {
          monster.state = 'attacking';
          if (now >= monster.nextAttackAt) {
            monster.nextAttackAt = now + monster.attackDelayMs;
            const hit = rollHit(def.hit, target.derived.flee, rng);
            if (!hit) {
              handlers.onDamageEvent({
                sourceId: monster.id,
                targetId: target.characterId,
                targetKind: 'player',
                amount: 0,
                crit: false,
                miss: true,
                heal: false,
                skillId: null,
                x: target.x,
                z: target.z,
              });
            } else {
              const amount = calcMonsterDamage(
                {
                  monsterId: monster.monsterId,
                  mutation: monster.mutation,
                  fieldEvent,
                  defenderDef: target.derived.def,
                },
                rng,
              );
              handlers.onPlayerHit(target, monster, amount);
              handlers.onDamageEvent({
                sourceId: monster.id,
                targetId: target.characterId,
                targetKind: 'player',
                amount,
                crit: false,
                miss: false,
                heal: false,
                skillId: null,
                x: target.x,
                z: target.z,
              });
            }
          }
        } else {
          const stepDist = Math.min(dist, monster.moveSpeed * dt);
          monster.x = clamp(monster.x + (vx / dist) * stepDist, bounds.minX + 0.5, bounds.maxX - 0.5);
          monster.z = clamp(monster.z + (vz / dist) * stepDist, bounds.minZ + 0.5, bounds.maxZ - 0.5);
          monster.state = 'moving';
        }
        continue;
      }

      // Idle / Gentle Wander inside spawn zone
      if (monster.wanderTarget !== null) {
        const vx = monster.wanderTarget.x - monster.x;
        const vz = monster.wanderTarget.z - monster.z;
        const dist = Math.hypot(vx, vz);
        const stepDist = monster.moveSpeed * 0.5 * dt;

        if (dist <= stepDist || dist < 0.1) {
          monster.x = monster.wanderTarget.x;
          monster.z = monster.wanderTarget.z;
          monster.wanderTarget = null;
          monster.state = 'idle';
          monster.nextWanderAt = now + randomInt(2_500, 6_000, rng);
        } else {
          if (Math.abs(vx) > 0.05) {
            monster.facing = vx < 0 ? -1 : 1;
          }
          monster.x = clamp(monster.x + (vx / dist) * stepDist, bounds.minX + 0.5, bounds.maxX - 0.5);
          monster.z = clamp(monster.z + (vz / dist) * stepDist, bounds.minZ + 0.5, bounds.maxZ - 0.5);
          monster.state = 'moving';
        }
      } else {
        monster.state = 'idle';
        if (now >= monster.nextWanderAt) {
          monster.wanderTarget = randomPointInZone(monster.zone, bounds, rng);
        }
      }
    }
  }
}
