/**
 * RiftManager: authoritative orchestrator for Chaos Rift Dungeon instances.
 * Each Solo or Party run gets its own isolated 20Hz GameLoop (`chaos_rift_arena`),
 * unique Socket.io room (`rift:<instanceId>`), 5 randomized waves + final boss,
 * random Rift Anomaly modifier, atomic entry Gold deduction, idempotent clear
 * rewards, audit logging, and safe return to `starter_town_00`.
 */
import { randomUUID } from 'node:crypto';
import {
  DEFAULT_MAP_ID,
  MAPS,
  MONSTERS,
  RIFT_ANOMALIES,
  RIFT_ANOMALY_IDS,
  RIFT_CLEAR_EXIT_DELAY_MS,
  RIFT_DURATION_MS,
  RIFT_ENTRY_COOLDOWN_MS,
  RIFT_MAX_CONCURRENT_INSTANCES,
  RIFT_MAX_WAVES,
  RIFT_TIERS,
  RIFT_WAVE_DELAY_MS,
  rollMutation,
} from '@game/shared';
import type { Rng } from '@game/shared';
import type {
  AckResult,
  MonsterId,
  MutationType,
  RiftAnomalyId,
  RiftCompletionEvent,
  RiftRewardSummary,
  RiftRunStatus,
  RiftStatusSnapshot,
  RiftTierId,
  Vec2,
} from '@game/shared';
import type { AuditLogInput, RiftRunRecordInput } from './characterService.js';
import { GameLoop } from './gameLoop.js';
import type { PartyManager } from './partyManager.js';
import type { WorldCallbacks, WorldPlayer } from './worldTypes.js';

export function riftRoomName(instanceId: string): string {
  return `rift:${instanceId}`;
}

export interface RiftRoomCallbacks {
  readonly createLoopCallbacks: (roomName: string) => WorldCallbacks;
  readonly onRiftResult?: (socketId: string, result: RiftCompletionEvent) => void;
  readonly onAuditLog?: (entry: AuditLogInput) => void;
  readonly onRiftRunRecorded?: (record: RiftRunRecordInput) => void;
  readonly onGlobalAnnounce?: (message: string, now: number) => void;
  readonly onAutoEvictToTown?: (characterId: string, now: number) => void;
}

export interface RiftInstance {
  readonly instanceId: string;
  readonly roomName: string;
  readonly tier: RiftTierId;
  readonly anomaly: RiftAnomalyId;
  readonly openerCharacterId: string;
  readonly goldSpent: number;
  readonly partySize: number;
  readonly startedAt: number;
  readonly expiresAt: number;
  readonly loop: GameLoop;
  wave: number;
  totalWaveMonsters: number;
  nextWaveAt: number | null;
  status: RiftRunStatus;
  rewardGranted: boolean;
  rewardSummary: RiftRewardSummary | null;
  finishedAt: number | null;
}

const MUTATION_NON_NORMAL: readonly Exclude<MutationType, 'none'>[] = [
  'golden',
  'giant',
  'berserk',
  'chaos',
];

function pickRandom<T>(list: readonly T[], rng: Rng): T {
  const idx = Math.min(list.length - 1, Math.floor(rng() * list.length));
  const chosen = list[idx];
  if (chosen === undefined) {
    throw new Error('RiftManager: cannot pick from empty list');
  }
  return chosen;
}

function rollRiftMutation(extraChance: number, rng: Rng): MutationType {
  const base = rollMutation(rng);
  if (base !== 'none') return base;
  if (extraChance > 0 && rng() < extraChance) {
    return pickRandom(MUTATION_NON_NORMAL, rng);
  }
  return 'none';
}

export class RiftManager {
  private readonly instances = new Map<string, RiftInstance>();
  private readonly playerToInstance = new Map<string, string>();
  private readonly userLastEntryAt = new Map<string, number>();
  private readonly rng: Rng;
  private readonly partyManager: PartyManager;
  private readonly callbacks: RiftRoomCallbacks;

  constructor(
    callbacks: RiftRoomCallbacks,
    partyManager: PartyManager,
    rng: Rng = Math.random,
  ) {
    this.callbacks = callbacks;
    this.partyManager = partyManager;
    this.rng = rng;
  }

  activeInstanceCount(): number {
    return this.instances.size;
  }

  getInstanceForPlayer(characterId: string): RiftInstance | null {
    const id = this.playerToInstance.get(characterId);
    if (!id) return null;
    return this.instances.get(id) ?? null;
  }

  getPlayerLoop(characterId: string): GameLoop | null {
    return this.getInstanceForPlayer(characterId)?.loop ?? null;
  }

  getPlayerRoom(characterId: string): string | null {
    return this.getInstanceForPlayer(characterId)?.roomName ?? null;
  }

  getAllInstances(): readonly RiftInstance[] {
    return Array.from(this.instances.values());
  }

  buildStatusSnapshot(inst: RiftInstance): RiftStatusSnapshot {
    return {
      instanceId: inst.instanceId,
      tier: inst.tier,
      anomaly: inst.anomaly,
      wave: inst.wave,
      maxWaves: RIFT_MAX_WAVES,
      monstersRemaining: inst.loop.countAliveMonsters(),
      totalWaveMonsters: inst.totalWaveMonsters,
      startedAt: inst.startedAt,
      expiresAt: inst.expiresAt,
      nextWaveAt: inst.nextWaveAt,
      status: inst.status,
      rewardSummary: inst.rewardSummary,
    };
  }

  validateEntry(
    requester: WorldPlayer,
    tier: RiftTierId,
    mode: 'solo' | 'party',
    inStarterTown: boolean,
    now: number,
  ): AckResult<true> {
    if (!inStarterTown) {
      return {
        ok: false,
        error: 'ต้องอยู่ในเมืองเริ่มต้น (Rift Haven Town) เท่านั้นจึงจะเปิดดันเจี้ยน Chaos Rift ได้',
      };
    }
    if (requester.state === 'dead') {
      return { ok: false, error: 'ไม่สามารถเข้าดันเจี้ยนขณะหมดสติได้' };
    }
    if (this.playerToInstance.has(requester.characterId)) {
      return { ok: false, error: 'คุณอยู่ในดันเจี้ยน Chaos Rift อยู่แล้ว' };
    }
    if (this.instances.size >= RIFT_MAX_CONCURRENT_INSTANCES) {
      return {
        ok: false,
        error: 'ขณะนี้มีดันเจี้ยนเปิดพร้อมกันเต็มเพดานเซิร์ฟเวอร์แล้ว กรุณารอสักครู่',
      };
    }

    const tierDef = RIFT_TIERS[tier];
    if (requester.baseLevel < tierDef.minBaseLevel) {
      return {
        ok: false,
        error: `${tierDef.nameTh} ต้องมี Base LV อย่างน้อย ${tierDef.minBaseLevel} (ปัจจุบัน LV.${requester.baseLevel})`,
      };
    }

    const lastEntry = this.userLastEntryAt.get(requester.userId) ?? 0;
    if (now - lastEntry < RIFT_ENTRY_COOLDOWN_MS) {
      const waitSec = Math.ceil((RIFT_ENTRY_COOLDOWN_MS - (now - lastEntry)) / 1000);
      return { ok: false, error: `กรุณารอคูลดาวน์เปิดดันเจี้ยนอีก ${waitSec} วินาที` };
    }

    if (requester.gold < tierDef.entryGoldCost) {
      return {
        ok: false,
        error: `Gold ไม่พอสำหรับเปิดประตู (ต้องการ ${tierDef.entryGoldCost.toLocaleString()} G)`,
      };
    }

    if (mode === 'party') {
      const party = this.partyManager.getPartyOf(requester.characterId);
      if (!party) {
        return { ok: false, error: 'คุณยังไม่ได้อยู่ในปาร์ตี้ (สร้างปาร์ตี้ก่อน หรือเลือกโหมดโซโล่)' };
      }
      if (party.leaderId !== requester.characterId) {
        return { ok: false, error: 'เฉพาะหัวหน้าปาร์ตี้เท่านั้นที่สามารถเปิดดันเจี้ยนแบบปาร์ตี้ได้' };
      }
    }

    return { ok: true, data: true };
  }

  createInstance(
    opener: WorldPlayer,
    tier: RiftTierId,
    partySize: number,
    now: number,
  ): RiftInstance {
    const instanceId = randomUUID();
    const roomName = riftRoomName(instanceId);
    const anomaly = pickRandom(RIFT_ANOMALY_IDS, this.rng);
    const tierDef = RIFT_TIERS[tier];

    let instRef: RiftInstance | null = null;
    const loop = new GameLoop(this.callbacks.createLoopCallbacks(roomName), {
      mapId: 'chaos_rift_arena',
      rng: this.rng,
      now,
      partyManager: this.partyManager,
      riftAnomaly: anomaly,
      riftStatusProvider: () => (instRef ? this.buildStatusSnapshot(instRef) : null),
    });

    const instance: RiftInstance = {
      instanceId,
      roomName,
      tier,
      anomaly,
      openerCharacterId: opener.characterId,
      goldSpent: tierDef.entryGoldCost,
      partySize: Math.max(1, partySize),
      startedAt: now,
      expiresAt: now + RIFT_DURATION_MS,
      loop,
      wave: 0,
      totalWaveMonsters: 0,
      nextWaveAt: null,
      status: 'preparing',
      rewardGranted: false,
      rewardSummary: null,
      finishedAt: null,
    };
    instRef = instance;

    this.instances.set(instanceId, instance);
    this.userLastEntryAt.set(opener.userId, now);

    this.callbacks.onAuditLog?.({
      userId: opener.userId,
      characterId: opener.characterId,
      action: 'rift_enter',
      goldDelta: -tierDef.entryGoldCost,
      metadata: {
        instanceId,
        tier,
        anomaly,
        partySize: instance.partySize,
      },
    });

    // Immediately spawn Wave 1 so action begins as soon as players enter!
    this.spawnNextWave(instance, now);
    return instance;
  }

  registerPlayer(characterId: string, instanceId: string): void {
    this.playerToInstance.set(characterId, instanceId);
  }

  unregisterPlayer(characterId: string): RiftInstance | null {
    const id = this.playerToInstance.get(characterId);
    this.playerToInstance.delete(characterId);
    if (!id) return null;
    const inst = this.instances.get(id) ?? null;
    if (inst && inst.loop.playerCount() === 0) {
      this.instances.delete(id);
    }
    return inst;
  }

  private spawnNextWave(inst: RiftInstance, now: number): void {
    const tierDef = RIFT_TIERS[inst.tier];
    const anomalyDef = RIFT_ANOMALIES[inst.anomaly];
    const extraMutChance = Math.min(0.85, tierDef.extraMutationChance + anomalyDef.extraMutationBonus);

    inst.wave += 1;
    inst.nextWaveAt = null;
    inst.status = 'active';

    const spawnList: Array<{ readonly monsterId: MonsterId; readonly mutation: MutationType; readonly pos: Vec2 }> = [];

    if (inst.wave < RIFT_MAX_WAVES) {
      const count = tierDef.waveMonsterCount + Math.min(2, Math.floor((inst.wave - 1) / 2));
      for (let i = 0; i < count; i += 1) {
        const angle = (i / count) * Math.PI * 2 + this.rng() * 0.4;
        const radius = 8.5 + this.rng() * 4.5;
        const monsterId = pickRandom(tierDef.wavePool, this.rng);
        const mutation = rollRiftMutation(extraMutChance, this.rng);
        spawnList.push({
          monsterId,
          mutation,
          pos: { x: Math.cos(angle) * radius, z: Math.sin(angle) * radius - 2.0 },
        });
      }
      inst.loop.announce(
        'system',
        `🌀 [Wave ${inst.wave}/${RIFT_MAX_WAVES}] ฝูงมอนสเตอร์ข้ามมิติ ${spawnList.length} ตัวบุกเข้ามาแล้ว!`,
        now,
      );
    } else {
      // Wave 5: Final Rift Boss + 2 Elite Guards
      const bossId = pickRandom(tierDef.bossPool, this.rng);
      const bossMut = rollRiftMutation(extraMutChance * 0.6, this.rng);
      spawnList.push({
        monsterId: bossId,
        mutation: bossMut,
        pos: { x: 0, z: -6.5 },
      });
      for (const side of [-7.5, 7.5]) {
        spawnList.push({
          monsterId: pickRandom(tierDef.wavePool, this.rng),
          mutation: rollRiftMutation(extraMutChance, this.rng),
          pos: { x: side, z: -4.0 },
        });
      }
      const bossDef = MONSTERS[bossId];
      inst.loop.announce(
        'boss_spawn',
        `🔥 [FINAL WAVE 5/5] บอสดันเจี้ยน ${bossDef.name} (${bossDef.nameTh ?? bossDef.name}) ปรากฏตัวแล้ว!`,
        now,
      );
    }

    for (const item of spawnList) {
      inst.loop.spawnRiftWaveMonster(item.monsterId, item.mutation, item.pos, now);
    }
    inst.totalWaveMonsters = spawnList.length;
  }

  private completeInstance(inst: RiftInstance, cleared: boolean, reason: string, now: number): void {
    if (inst.finishedAt !== null) return;
    inst.finishedAt = now;
    inst.status = cleared ? 'cleared' : 'failed';
    inst.nextWaveAt = null;

    const tierDef = RIFT_TIERS[inst.tier];
    const anomalyDef = RIFT_ANOMALIES[inst.anomaly];
    const durationSec = Math.max(1, Math.round((now - inst.startedAt) / 1000));
    const wavesCleared = cleared ? RIFT_MAX_WAVES : Math.max(0, inst.wave - 1);

    let rewardSummary: RiftRewardSummary | null = null;
    if (cleared && !inst.rewardGranted) {
      inst.rewardGranted = true;
      const gold = Math.round(tierDef.rewardGold * anomalyDef.goldMultiplier);
      const baseExp = Math.round(tierDef.rewardBaseExp * anomalyDef.expMultiplier);
      const jobExp = Math.round(tierDef.rewardJobExp * anomalyDef.expMultiplier);
      rewardSummary = {
        gold,
        baseExp,
        jobExp,
        items: tierDef.rewardItems,
      };
      inst.rewardSummary = rewardSummary;

      const participants = inst.loop.getPlayers();
      const names: string[] = [];

      for (const player of participants) {
        names.push(player.name);
        inst.loop.grantRiftClearRewards(player, gold, baseExp, jobExp, tierDef.rewardItems, now);
        this.callbacks.onAuditLog?.({
          userId: player.userId,
          characterId: player.characterId,
          action: 'rift_clear_reward',
          goldDelta: gold,
          metadata: {
            instanceId: inst.instanceId,
            tier: inst.tier,
            anomaly: inst.anomaly,
            baseExp,
            jobExp,
            items: tierDef.rewardItems,
          },
        });
      }

      if (tierDef.announceServerClear && names.length > 0) {
        this.callbacks.onGlobalAnnounce?.(
          `🏆 [CHAOS RIFT CLEARED] ${names.join(', ')} พิชิตดันเจี้ยน ${tierDef.nameTh} (${anomalyDef.nameTh}) สำเร็จใน ${durationSec} วินาที!`,
          now,
        );
      }
    }

    const participants = inst.loop.getPlayers();
    const completionEvent: RiftCompletionEvent = {
      instanceId: inst.instanceId,
      tier: inst.tier,
      anomaly: inst.anomaly,
      cleared,
      wavesCleared,
      durationSec,
      reward: rewardSummary,
      reason,
    };

    for (const player of participants) {
      this.callbacks.onRiftRunRecorded?.({
        instanceId: inst.instanceId,
        userId: player.userId,
        characterId: player.characterId,
        tier: inst.tier,
        anomaly: inst.anomaly,
        partySize: inst.partySize,
        wavesCleared,
        cleared,
        durationSec,
        goldSpent: player.characterId === inst.openerCharacterId ? inst.goldSpent : 0,
        goldEarned: rewardSummary?.gold ?? 0,
      });
      this.callbacks.onRiftResult?.(player.socketId, completionEvent);
    }
  }

  /** Steps every active Chaos Rift instance at 20Hz. */
  stepAll(now: number = Date.now()): void {
    const toCleanup: string[] = [];

    for (const inst of this.instances.values()) {
      if (inst.loop.playerCount() === 0) {
        toCleanup.push(inst.instanceId);
        continue;
      }

      inst.loop.step(now);

      if (inst.finishedAt !== null) {
        if (now - inst.finishedAt >= RIFT_CLEAR_EXIT_DELAY_MS) {
          for (const player of inst.loop.getPlayers()) {
            this.callbacks.onAutoEvictToTown?.(player.characterId, now);
          }
          toCleanup.push(inst.instanceId);
        }
        continue;
      }

      // Time expired check (6 minutes)
      if (now >= inst.expiresAt) {
        this.completeInstance(
          inst,
          false,
          'หมดเวลา 6 นาที! รอยแยกมิติปิดตัวลงแล้ว ระบบจะพากลับเมืองเริ่มต้น',
          now,
        );
        continue;
      }

      const alive = inst.loop.countAliveMonsters();

      if (inst.status === 'active' && alive === 0) {
        if (inst.wave >= RIFT_MAX_WAVES) {
          this.completeInstance(
            inst,
            true,
            `พิชิตดันเจี้ยน ${RIFT_TIERS[inst.tier].nameTh} ครบทั้ง 5 เวฟสำเร็จ!`,
            now,
          );
        } else {
          inst.status = 'preparing';
          inst.nextWaveAt = now + RIFT_WAVE_DELAY_MS;
          inst.loop.announce(
            'system',
            `✨ เคลียร์ Wave ${inst.wave}/${RIFT_MAX_WAVES} แล้ว! เตรียมรับมือ Wave ถัดไปใน 3 วินาที...`,
            now,
          );
        }
      } else if (inst.status === 'preparing' && inst.nextWaveAt !== null && now >= inst.nextWaveAt) {
        this.spawnNextWave(inst, now);
      }
    }

    for (const id of toCleanup) {
      const inst = this.instances.get(id);
      if (inst && inst.loop.playerCount() === 0) {
        this.instances.delete(id);
      }
    }
  }

  /** Returns default safe town return coordinates. */
  getTownReturnSpawn(): Vec2 {
    return MAPS[DEFAULT_MAP_ID].playerSpawn;
  }
}
