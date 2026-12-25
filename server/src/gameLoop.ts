/**
 * GameLoop: 20Hz (50ms) server-authoritative world orchestrator for rift_nexus_01.
 * Coordinates MonsterManager, CombatManager, LootManager, FieldEventManager,
 * and ChaosDiceService while owning player movement, map chat, and 60s Auto-Save.
 */
import { randomUUID } from 'node:crypto';
import {
  AUTO_SAVE_INTERVAL_MS,
  CHAT_MAX_LENGTH,
  CHAT_RATE_LIMIT_MS,
  DEFAULT_LIFE_SKILLS,
  DEFAULT_MAP_ID,
  FIELD_EVENTS,
  GATHER_RANGE,
  HOTBAR_SLOT_COUNT,
  ITEMS,
  JOBS,
  MAPS,
  MAX_BASE_LEVEL,
  MAX_JOB_LEVEL,
  MONSTERS,
  MOUNTS,
  MUTATIONS,
  PICKUP_RANGE,
  RIFT_ANOMALIES,
  TICK_MS,
  WARP_COOLDOWN_MS,
  WARP_PORTALS,
  WARP_PORTAL_IDS,
  baseExpToNext,
  canJobUseSkill,
  clamp,
  computeDerivedStats,
  distance2D,
  jobExpToNext,
  statPointsForLevel,
} from '@game/shared';
import type { Rng } from '@game/shared';
import type {
  AckResult,
  AffixChoice,
  BossTelegraphSnapshot,
  ChaosAffix,
  CraftRecipeId,
  DiceResult,
  EquippedVisuals,
  FieldEventId,
  FieldState,
  GroundDropSnapshot,
  Hotbar,
  HotbarSlot,
  ItemId,
  JobId,
  MapId,
  MonsterId,
  MonsterSnapshot,
  MountId,
  MoveDirIntent,
  MutationType,
  PartyState,
  PlayerSnapshot,
  QuestId,
  QuestProgressMap,
  ResourceNodeSnapshot,
  RiftAnomalyId,
  RiftRewardItem,
  RiftStatusSnapshot,
  SelfState,
  SellJunkResult,
  SkillId,
  SkillTreeNodeId,
  StatKey,
  UpgradeResult,
  Vec2,
  WarpPortalId,
  WorldAnnouncement,
  WorldSnapshot,
} from '@game/shared';
import { ChaosDiceService } from './chaosDiceService.js';
import type { CharacterPersistPayload } from './characterService.js';
import { CombatManager } from './combatManager.js';
import { FieldEventManager } from './fieldEventManager.js';
import { GatheringManager } from './gatheringManager.js';
import { LootManager } from './lootManager.js';
import { MonsterManager } from './monsterManager.js';
import { PartyManager } from './partyManager.js';
import { QuestService } from './questService.js';
import { ShopService } from './shopService.js';
import type {
  ChatResult,
  WorldCallbacks,
  WorldContext,
  WorldDrop,
  WorldMonster,
  WorldPlayer,
  WorldResourceNode,
  WorldTelegraph,
} from './worldTypes.js';

const REGEN_INTERVAL_MS = 3_000;

export class GameLoop {
  readonly mapId: MapId;
  private readonly players = new Map<string, WorldPlayer>();
  private readonly monsters: Map<string, WorldMonster>;
  private readonly drops = new Map<string, WorldDrop>();
  private readonly telegraphs = new Map<string, WorldTelegraph>();
  private readonly resourceNodes: Map<string, WorldResourceNode>;
  private readonly callbacks: WorldCallbacks;
  private readonly rng: Rng;

  private readonly monsterManager = new MonsterManager();
  private readonly gatheringManager = new GatheringManager();
  private readonly lootManager = new LootManager();
  private readonly combatManager = new CombatManager(this.lootManager);
  private readonly fieldEventManager: FieldEventManager;
  private readonly chaosDiceService = new ChaosDiceService();
  private readonly shopService = new ShopService();
  private readonly questService = new QuestService();
  private readonly partyManager: PartyManager;
  private readonly ctx: WorldContext;
  private readonly riftAnomaly: RiftAnomalyId | null;
  private readonly riftStatusProvider: (() => RiftStatusSnapshot | null) | null;

  private tickCount = 0;
  private timer: ReturnType<typeof setInterval> | null = null;
  private lastAutoSaveAt: number;

  constructor(
    callbacks: WorldCallbacks,
    options?: {
      readonly mapId?: MapId;
      readonly rng?: Rng;
      readonly now?: number;
      readonly partyManager?: PartyManager;
      readonly riftAnomaly?: RiftAnomalyId | null;
      readonly riftStatusProvider?: (() => RiftStatusSnapshot | null) | null;
    },
  ) {
    this.mapId = options?.mapId ?? DEFAULT_MAP_ID;
    this.callbacks = callbacks;
    this.rng = options?.rng ?? Math.random;
    this.partyManager = options?.partyManager ?? new PartyManager();
    this.riftAnomaly = options?.riftAnomaly ?? null;
    this.riftStatusProvider = options?.riftStatusProvider ?? null;
    const now = options?.now ?? Date.now();
    this.lastAutoSaveAt = now;
    this.fieldEventManager = new FieldEventManager(this.rng, now);
    this.monsters = this.monsterManager.spawnInitialMonsters(this.mapId, this.rng, now);
    this.resourceNodes = this.gatheringManager.spawnMapNodes(this.mapId);

    this.ctx = {
      mapId: this.mapId,
      players: this.players,
      monsters: this.monsters,
      drops: this.drops,
      telegraphs: this.telegraphs,
      resourceNodes: this.resourceNodes,
      rng: this.rng,
      callbacks: this.callbacks,
      getFieldState: () => this.fieldEventManager.getState(),
      recomputeDerived: (player) => this.recomputeDerived(player),
      toSelfState: (player) => this.toSelfState(player),
      toPersistPayload: (player) => this.toPersistPayload(player),
      announce: (kind, message, at) => this.announce(kind, message, at),
      getPartyMembersInRange: (player, origin) =>
        this.partyManager.getPartyMembersInRange(this.ctx, player, origin),
      onQuestMonsterKilled: (recipients, monsterId) =>
        this.questService.onMonsterKilled(this.ctx, recipients, monsterId),
    };
  }

  start(): void {
    if (this.timer !== null) return;
    this.timer = setInterval(() => {
      this.step();
    }, TICK_MS);
  }

  stop(): void {
    if (this.timer !== null) {
      clearInterval(this.timer);
      this.timer = null;
    }
  }

  getFieldState(): FieldState {
    return this.fieldEventManager.getState();
  }

  getMonsters(): ReadonlyMap<string, WorldMonster> {
    return this.monsters;
  }

  getDrops(): ReadonlyMap<string, WorldDrop> {
    return this.drops;
  }

  getTelegraphs(): ReadonlyMap<string, WorldTelegraph> {
    return this.telegraphs;
  }

  getPlayer(characterId: string): WorldPlayer | undefined {
    return this.players.get(characterId);
  }

  playerCount(): number {
    return this.players.size;
  }

  getAllPersistPayloads(): CharacterPersistPayload[] {
    const out: CharacterPersistPayload[] = [];
    for (const player of this.players.values()) {
      out.push(this.toPersistPayload(player));
    }
    return out;
  }

  announce(
    kind: WorldAnnouncement['kind'],
    message: string,
    now: number = Date.now(),
  ): void {
    this.callbacks.onAnnounce?.(this.mapId, {
      id: randomUUID(),
      kind,
      message,
      sentAt: now,
    });
  }

  recomputeDerived(player: WorldPlayer): void {
    const equipped = player.inventory
      .filter((entry) => entry.equipped)
      .map((entry) => ({ itemId: entry.itemId, upgradeLevel: entry.upgradeLevel }));
    const computed = computeDerivedStats({
      job: player.job,
      stats: player.stats,
      baseLevel: player.baseLevel,
      affix: player.chaosAffix,
      equipped,
      fieldEvent: this.fieldEventManager.getState().current,
      skillLevels: player.skillLevels,
    });

    if (this.riftAnomaly) {
      const anomaly = RIFT_ANOMALIES[this.riftAnomaly];
      player.derived = {
        ...computed,
        crit: clamp(computed.crit + anomaly.critBonus, 0, 100),
        attackDelayMs: Math.max(120, Math.round(computed.attackDelayMs * anomaly.playerAttackDelayMultiplier)),
        castTimeMultiplier: Math.max(0.15, computed.castTimeMultiplier * anomaly.castTimeMultiplier),
      };
    } else {
      player.derived = computed;
    }

    player.hp = clamp(player.hp, 0, player.derived.maxHp);
    player.sp = clamp(player.sp, 0, player.derived.maxSp);
  }

  private computeEquippedVisuals(player: WorldPlayer): EquippedVisuals {
    let weapon: ItemId | null = null;
    let offHand: ItemId | null = null;
    let head: ItemId | null = null;
    let armor: ItemId | null = null;
    let maxUpgrade = 0;

    for (const entry of player.inventory) {
      if (!entry.equipped) continue;
      const eff = ITEMS[entry.itemId].effect;
      if (eff.type !== 'equip') continue;
      if (eff.slot === 'main_hand') weapon = entry.itemId;
      else if (eff.slot === 'off_hand') offHand = entry.itemId;
      else if (eff.slot === 'head') head = entry.itemId;
      else if (eff.slot === 'body') armor = entry.itemId;
      if (entry.upgradeLevel > maxUpgrade) maxUpgrade = entry.upgradeLevel;
    }

    return { weapon, offHand, head, armor, maxUpgrade };
  }

  private cloneQuestProgress(map: QuestProgressMap): QuestProgressMap {
    const out: QuestProgressMap = {};
    for (const [k, v] of Object.entries(map)) {
      if (v) out[k as QuestId] = { ...v };
    }
    return out;
  }

  toSelfState(player: WorldPlayer): SelfState {
    return {
      characterId: player.characterId,
      name: player.name,
      job: player.job,
      mapId: this.mapId,
      isGm: player.isGm,
      baseLevel: player.baseLevel,
      jobLevel: player.jobLevel,
      baseExp: player.baseExp,
      baseExpToNext: baseExpToNext(player.baseLevel),
      jobExp: player.jobExp,
      jobExpToNext: jobExpToNext(player.jobLevel),
      statusPoints: player.statusPoints,
      skillPoints: player.skillPoints,
      skillLevels: { ...player.skillLevels },
      questProgress: this.cloneQuestProgress(player.questProgress),
      lifeSkills: { ...player.lifeSkills },
      activeMount: player.activeMount,
      stats: { ...player.stats },
      derived: player.derived,
      hp: player.hp,
      sp: player.sp,
      gold: player.gold,
      chaosAffix: player.chaosAffix,
      pendingAffix: player.pendingAffix,
      inventory: player.inventory.map((item) => ({ ...item })),
      hotbar: player.hotbar,
      skillCooldowns: { ...player.skillCooldowns },
    };
  }

  toPersistPayload(player: WorldPlayer): CharacterPersistPayload {
    // Players inside transient Chaos Rift instances always persist to Starter Town safely.
    const persistInTown = this.mapId === 'chaos_rift_arena';
    const safeSpawn = MAPS[DEFAULT_MAP_ID].playerSpawn;
    return {
      characterId: player.characterId,
      job: player.job,
      mapId: persistInTown ? DEFAULT_MAP_ID : this.mapId,
      baseLevel: player.baseLevel,
      jobLevel: player.jobLevel,
      baseExp: player.baseExp,
      jobExp: player.jobExp,
      statusPoints: player.statusPoints,
      skillPoints: player.skillPoints,
      skillLevels: { ...player.skillLevels },
      questProgress: this.cloneQuestProgress(player.questProgress),
      lifeSkills: { ...player.lifeSkills },
      activeMount: player.activeMount,
      stats: { ...player.stats },
      hp: player.hp,
      sp: player.sp,
      gold: player.gold,
      chaosAffix: player.chaosAffix,
      pendingAffix: player.pendingAffix,
      hotbar: player.hotbar,
      x: persistInTown ? safeSpawn.x : player.x,
      z: persistInTown ? safeSpawn.z : player.z,
      inventory: player.inventory.map((item) => ({ ...item })),
    };
  }

  addPlayer(
    userId: string,
    socketId: string,
    selfState: SelfState,
    spawnPos: Vec2,
    now: number = Date.now(),
    options?: { readonly partyId?: string | null; readonly lastWarpAt?: number },
  ): WorldPlayer {
    const bounds = MAPS[this.mapId].bounds;
    const player: WorldPlayer = {
      characterId: selfState.characterId,
      userId,
      socketId,
      name: selfState.name,
      job: selfState.job,
      baseLevel: selfState.baseLevel,
      jobLevel: selfState.jobLevel,
      baseExp: selfState.baseExp,
      jobExp: selfState.jobExp,
      statusPoints: selfState.statusPoints,
      skillPoints: selfState.skillPoints,
      skillLevels: { ...selfState.skillLevels },
      questProgress: this.cloneQuestProgress(selfState.questProgress ?? {}),
      lifeSkills: { ...(selfState.lifeSkills ?? DEFAULT_LIFE_SKILLS) },
      activeMount: selfState.activeMount ?? null,
      isGm: selfState.isGm,
      stats: { ...selfState.stats },
      derived: selfState.derived,
      hp: selfState.hp,
      sp: selfState.sp,
      gold: selfState.gold,
      chaosAffix: selfState.chaosAffix,
      pendingAffix: selfState.pendingAffix,
      inventory: selfState.inventory.map((entry) => ({ ...entry })),
      hotbar: selfState.hotbar,
      skillCooldowns: { ...selfState.skillCooldowns },
      x: clamp(spawnPos.x, bounds.minX, bounds.maxX),
      z: clamp(spawnPos.z, bounds.minZ, bounds.maxZ),
      facing: 1,
      state: selfState.hp > 0 ? 'idle' : 'dead',
      moveTarget: null,
      moveDir: { dx: 0, dz: 0 },
      attackTargetId: null,
      pickupTargetId: null,
      gatherTargetId: null,
      nextAutoAttackAt: now,
      nextItemUseAt: now,
      activeCast: null,
      activeGather: null,
      partyId: options?.partyId ?? null,
      lastWarpAt: options?.lastWarpAt ?? 0,
      lastRegenAt: now,
      lastChatAt: 0,
    };

    this.recomputeDerived(player);
    this.players.set(player.characterId, player);
    return player;
  }

  removePlayer(
    characterId: string,
    options?: { readonly keepParty?: boolean },
  ): CharacterPersistPayload | null {
    const existing = this.players.get(characterId);
    if (!existing) return null;
    const snapshot = this.toPersistPayload(existing);
    const prevPartyId = existing.partyId;
    this.players.delete(characterId);
    if (!options?.keepParty) {
      this.partyManager.handlePlayerRemoved(this.ctx, characterId, prevPartyId);
    }
    for (const monster of this.monsters.values()) {
      if (monster.targetId === characterId) {
        monster.targetId = null;
      }
    }
    return snapshot;
  }

  // --- Player Intents (delegated to domain managers) ---

  setMoveTo(characterId: string, target: Vec2): boolean {
    const player = this.players.get(characterId);
    if (!player || player.state === 'dead') return false;
    if (!Number.isFinite(target.x) || !Number.isFinite(target.z)) return false;

    this.combatManager.cancelCast(this.ctx, player);
    this.gatheringManager.cancelGather(this.ctx, player);
    player.attackTargetId = null;
    player.pickupTargetId = null;
    const bounds = MAPS[this.mapId].bounds;
    player.moveTarget = {
      x: clamp(target.x, bounds.minX, bounds.maxX),
      z: clamp(target.z, bounds.minZ, bounds.maxZ),
    };
    player.moveDir = { dx: 0, dz: 0 };
    return true;
  }

  setMoveDir(characterId: string, dir: MoveDirIntent): boolean {
    const player = this.players.get(characterId);
    if (!player || player.state === 'dead') return false;

    player.moveDir = { dx: dir.dx, dz: dir.dz };
    if (dir.dx !== 0 || dir.dz !== 0) {
      this.combatManager.cancelCast(this.ctx, player);
      this.gatheringManager.cancelGather(this.ctx, player);
      player.moveTarget = null;
      player.attackTargetId = null;
      player.pickupTargetId = null;
    }
    return true;
  }

  setAttackTarget(characterId: string, monsterId: string): boolean {
    const player = this.players.get(characterId);
    if (!player || player.state === 'dead') return false;
    const monster = this.monsters.get(monsterId);
    if (!monster || monster.state === 'dead') return false;

    this.gatheringManager.cancelGather(this.ctx, player);
    if (player.activeMount !== null) {
      player.activeMount = null;
      this.callbacks.onSelfUpdate?.(player.socketId, this.toSelfState(player));
    }
    player.attackTargetId = monsterId;
    player.pickupTargetId = null;
    player.moveTarget = null;
    player.moveDir = { dx: 0, dz: 0 };
    return true;
  }

  stopAttack(characterId: string): void {
    const player = this.players.get(characterId);
    if (!player) return;
    player.attackTargetId = null;
    player.pickupTargetId = null;
  }

  useSkill(
    characterId: string,
    skillId: SkillId,
    requestedTargetId: string | null,
    now: number = Date.now(),
  ): boolean {
    const player = this.players.get(characterId);
    if (!player) return false;
    this.gatheringManager.cancelGather(this.ctx, player);
    if (player.activeMount !== null) {
      player.activeMount = null;
      this.callbacks.onSelfUpdate?.(player.socketId, this.toSelfState(player));
    }
    return this.combatManager.useSkill(this.ctx, player, skillId, requestedTargetId, now);
  }

  startGather(characterId: string, nodeId: string, now: number = Date.now()): boolean {
    const player = this.players.get(characterId);
    if (!player) return false;
    return this.gatheringManager.requestGather(
      this.ctx,
      player,
      nodeId,
      (p) => this.combatManager.cancelCast(this.ctx, p),
      now,
    );
  }

  craftItem(characterId: string, recipeId: CraftRecipeId): AckResult<SelfState> {
    const player = this.players.get(characterId);
    if (!player) return { ok: false, error: 'ยังไม่เข้าสู่แผนที่' };
    return this.gatheringManager.craftItem(this.ctx, player, recipeId);
  }

  toggleMount(
    characterId: string,
    mountId?: MountId | null,
  ): AckResult<{ activeMount: MountId | null }> {
    const player = this.players.get(characterId);
    if (!player) return { ok: false, error: 'ยังไม่เข้าสู่แผนที่' };
    return this.gatheringManager.toggleMount(this.ctx, player, mountId);
  }

  getResourceNodes(): ReadonlyMap<string, WorldResourceNode> {
    return this.resourceNodes;
  }

  useItem(characterId: string, itemId: ItemId, now: number = Date.now()): boolean {
    const player = this.players.get(characterId);
    if (!player) return false;
    return this.combatManager.useItem(this.ctx, player, itemId, now);
  }

  respawnPlayer(characterId: string): boolean {
    const player = this.players.get(characterId);
    if (!player) return false;
    return this.combatManager.respawnPlayer(this.ctx, player);
  }

  pickupDrop(characterId: string, dropId: string, now: number = Date.now()): boolean {
    const player = this.players.get(characterId);
    if (!player) return false;
    return this.lootManager.requestPickup(
      this.ctx,
      player,
      dropId,
      (p) => this.combatManager.cancelCast(this.ctx, p),
      now,
    );
  }

  allocateStat(characterId: string, stat: StatKey, amount: number): boolean {
    const player = this.players.get(characterId);
    if (!player) return false;
    return this.chaosDiceService.allocateStat(this.ctx, player, stat, amount);
  }

  toggleEquip(characterId: string, itemId: ItemId, equip: boolean): boolean {
    const player = this.players.get(characterId);
    if (!player) return false;
    return this.chaosDiceService.toggleEquip(this.ctx, player, itemId, equip);
  }

  rollChaosDice(characterId: string, now: number = Date.now()): AckResult<DiceResult> {
    const player = this.players.get(characterId);
    if (!player) return { ok: false, error: 'ยังไม่เข้าสู่แผนที่' };
    return this.chaosDiceService.roll(this.ctx, player, now);
  }

  resolveChaosDice(characterId: string, choice: AffixChoice): AckResult<ChaosAffix | null> {
    const player = this.players.get(characterId);
    if (!player) return { ok: false, error: 'ยังไม่เข้าสู่แผนที่' };
    return this.chaosDiceService.resolve(this.ctx, player, choice);
  }

  buyItem(characterId: string, itemId: ItemId, quantity: number): AckResult<SelfState> {
    const player = this.players.get(characterId);
    if (!player) return { ok: false, error: 'ยังไม่เข้าสู่แผนที่' };
    return this.shopService.buyItem(this.ctx, player, itemId, quantity);
  }

  sellItem(characterId: string, itemId: ItemId, quantity: number): AckResult<SelfState> {
    const player = this.players.get(characterId);
    if (!player) return { ok: false, error: 'ยังไม่เข้าสู่แผนที่' };
    return this.shopService.sellItem(this.ctx, player, itemId, quantity);
  }

  sellAllJunk(characterId: string): AckResult<SellJunkResult> {
    const player = this.players.get(characterId);
    if (!player) return { ok: false, error: 'ยังไม่เข้าสู่แผนที่' };
    return this.shopService.sellAllJunk(this.ctx, player);
  }

  upgradeItem(
    characterId: string,
    itemId: ItemId,
    now: number = Date.now(),
  ): AckResult<UpgradeResult> {
    const player = this.players.get(characterId);
    if (!player) return { ok: false, error: 'ยังไม่เข้าสู่แผนที่' };
    return this.shopService.upgradeItem(this.ctx, player, itemId, now);
  }

  createParty(characterId: string): AckResult<PartyState> {
    const player = this.players.get(characterId);
    if (!player) return { ok: false, error: 'ยังไม่เข้าสู่แผนที่' };
    return this.partyManager.createParty(this.ctx, player);
  }

  inviteToParty(
    characterId: string,
    targetCharacterId: string,
    now: number = Date.now(),
  ): AckResult<{ invitedName: string }> {
    const player = this.players.get(characterId);
    if (!player) return { ok: false, error: 'ยังไม่เข้าสู่แผนที่' };
    return this.partyManager.invitePlayer(this.ctx, player, targetCharacterId, now);
  }

  respondPartyInvite(
    characterId: string,
    inviteId: string,
    accept: boolean,
    now: number = Date.now(),
  ): AckResult<PartyState | null> {
    const player = this.players.get(characterId);
    if (!player) return { ok: false, error: 'ยังไม่เข้าสู่แผนที่' };
    return this.partyManager.respondInvite(this.ctx, player, inviteId, accept, now);
  }

  leaveParty(characterId: string): AckResult<{ left: true }> {
    const player = this.players.get(characterId);
    if (!player) return { ok: false, error: 'ยังไม่เข้าสู่แผนที่' };
    return this.partyManager.leaveParty(this.ctx, player);
  }

  kickPartyMember(characterId: string, targetCharacterId: string): AckResult<PartyState> {
    const player = this.players.get(characterId);
    if (!player) return { ok: false, error: 'ยังไม่เข้าสู่แผนที่' };
    return this.partyManager.kickMember(this.ctx, player, targetCharacterId);
  }

  upgradeSkillNode(characterId: string, nodeId: SkillTreeNodeId): AckResult<SelfState> {
    const player = this.players.get(characterId);
    if (!player) return { ok: false, error: 'ยังไม่เข้าสู่แผนที่' };
    return this.chaosDiceService.upgradeSkillNode(this.ctx, player, nodeId);
  }

  advanceJob(
    characterId: string,
    targetJob: JobId,
    now: number = Date.now(),
  ): AckResult<SelfState> {
    const player = this.players.get(characterId);
    if (!player) return { ok: false, error: 'ยังไม่เข้าสู่แผนที่' };
    return this.chaosDiceService.advanceJob(this.ctx, player, targetJob, now);
  }

  setHotbarSlot(
    characterId: string,
    slotIndex: number,
    slot: HotbarSlot,
  ): AckResult<SelfState> {
    const player = this.players.get(characterId);
    if (!player) return { ok: false, error: 'ยังไม่เข้าสู่แผนที่' };
    if (!Number.isInteger(slotIndex) || slotIndex < 0 || slotIndex >= HOTBAR_SLOT_COUNT) {
      return { ok: false, error: `ช่องคีย์ลัดต้องอยู่ระหว่าง 1 ถึง ${HOTBAR_SLOT_COUNT}` };
    }

    if (slot !== null) {
      if (slot.kind === 'skill') {
        if (!canJobUseSkill(player.job, slot.skillId)) {
          return { ok: false, error: 'ไม่สามารถใส่สกิลของอาชีพอื่นลงช่องคีย์ลัดได้' };
        }
      } else {
        const eff = ITEMS[slot.itemId].effect.type;
        if (eff !== 'heal_hp' && eff !== 'heal_sp' && eff !== 'heal_both' && eff !== 'equip') {
          return { ok: false, error: 'ไอเทมนี้ไม่สามารถวางในช่องคีย์ลัดได้' };
        }
      }
    }

    const nextSlots: HotbarSlot[] = [...player.hotbar];
    while (nextSlots.length < HOTBAR_SLOT_COUNT) nextSlots.push(null);
    nextSlots[slotIndex] = slot;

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

    this.callbacks.onSaveCharacter?.(this.toPersistPayload(player), 'hotbar');
    const state = this.toSelfState(player);
    this.callbacks.onSelfUpdate?.(player.socketId, state);
    return { ok: true, data: state };
  }

  acceptQuest(characterId: string, questId: QuestId): AckResult<SelfState> {
    const player = this.players.get(characterId);
    if (!player) return { ok: false, error: 'ยังไม่เข้าสู่แผนที่' };
    return this.questService.acceptQuest(this.ctx, player, questId);
  }

  claimQuestReward(characterId: string, questId: QuestId): AckResult<SelfState> {
    const player = this.players.get(characterId);
    if (!player) return { ok: false, error: 'ยังไม่เข้าสู่แผนที่' };
    return this.questService.claimQuestReward(this.ctx, player, questId);
  }

  forceFieldEvent(eventId: FieldEventId, now: number = Date.now()): FieldState {
    return this.fieldEventManager.forceShift(this.ctx, eventId, now);
  }

  spawnGmMonster(
    monsterId: MonsterId,
    mutation: MutationType,
    origin: Vec2,
    now: number = Date.now(),
  ): AckResult<{ id: string; label: string }> {
    if (MAPS[this.mapId].safeZone) {
      return { ok: false, error: '🛡️ เขตเมืองปลอดภัย! มอนสเตอร์ไม่สามารถเข้ามาหรือถูกเสกในเมืองได้เด็ดขาด' };
    }
    const spawned = this.monsterManager.spawnAdminMonster(
      this.monsters,
      this.mapId,
      monsterId,
      mutation,
      origin,
      this.rng,
      now,
    );
    if (!spawned) {
      return { ok: false, error: 'ถึงเพดานจำนวนมอนสเตอร์ที่เสกเสริมในแมปนี้แล้ว' };
    }
    const monDef = MONSTERS[monsterId];
    const label = mutation === 'none' ? monDef.name : `${MUTATIONS[mutation].name} ${monDef.name}`;
    if (monDef.tier === 'boss') {
      this.announce(
        'boss_spawn',
        `🔥 [GM WORLD BOSS] เวิลด์บอส ${label} ปรากฏตัวใน ${MAPS[this.mapId].name}!`,
        now,
      );
    } else if (monDef.tier === 'miniboss') {
      this.announce(
        'boss_spawn',
        `👑 [GM Event] มินิบอส ${label} ปรากฏตัวใน ${MAPS[this.mapId].name}!`,
        now,
      );
    }
    return { ok: true, data: { id: spawned.id, label } };
  }

  /** GM helper: applies an authoritative mutation to a player, recomputes stats, saves, and syncs. */
  mutatePlayerAsGm(characterId: string, mutate: (player: WorldPlayer) => void): boolean {
    const player = this.players.get(characterId);
    if (!player) return false;
    mutate(player);
    this.recomputeDerived(player);
    player.hp = clamp(player.hp, 0, player.derived.maxHp);
    player.sp = clamp(player.sp, 0, player.derived.maxSp);
    this.callbacks.onSaveCharacter?.(this.toPersistPayload(player), 'affix');
    this.callbacks.onSelfUpdate?.(player.socketId, this.toSelfState(player));
    return true;
  }

  /** Spawns a wave monster inside a Chaos Rift instance (does not respawn). */
  spawnRiftWaveMonster(
    monsterId: MonsterId,
    mutation: MutationType,
    pos: Vec2,
    now: number = Date.now(),
  ): WorldMonster {
    return this.monsterManager.spawnWaveMonster(
      this.monsters,
      this.mapId,
      monsterId,
      mutation,
      pos,
      this.rng,
      now,
    );
  }

  countAliveMonsters(): number {
    let alive = 0;
    for (const m of this.monsters.values()) {
      if (m.state !== 'dead') alive += 1;
    }
    return alive;
  }

  getPlayers(): readonly WorldPlayer[] {
    return Array.from(this.players.values());
  }

  /** Grants Chaos Rift clear rewards (Gold, Base/Job EXP with Level-Up, and Items) + Auto-Save. */
  grantRiftClearRewards(
    player: WorldPlayer,
    gold: number,
    baseExpGain: number,
    jobExpGain: number,
    items: readonly RiftRewardItem[],
    now: number = Date.now(),
  ): void {
    player.gold += Math.max(0, Math.floor(gold));
    player.baseExp += Math.max(0, Math.floor(baseExpGain));
    player.jobExp += Math.max(0, Math.floor(jobExpGain));

    let leveledBase = false;
    while (player.baseLevel < MAX_BASE_LEVEL && player.baseExp >= baseExpToNext(player.baseLevel)) {
      player.baseExp -= baseExpToNext(player.baseLevel);
      player.baseLevel += 1;
      player.statusPoints += statPointsForLevel(player.baseLevel);
      leveledBase = true;
    }

    let leveledJob = false;
    while (player.jobLevel < MAX_JOB_LEVEL && player.jobExp >= jobExpToNext(player.jobLevel)) {
      player.jobExp -= jobExpToNext(player.jobLevel);
      player.jobLevel += 1;
      player.skillPoints += 1;
      leveledJob = true;
    }

    for (const reward of items) {
      const def = ITEMS[reward.itemId];
      const existing = player.inventory.find((entry) => entry.itemId === reward.itemId);
      if (existing) {
        existing.quantity = Math.min(def.maxStack, existing.quantity + reward.quantity);
      } else {
        player.inventory.push({
          itemId: reward.itemId,
          quantity: Math.min(def.maxStack, reward.quantity),
          equipped: false,
          upgradeLevel: 0,
        });
      }
    }

    this.recomputeDerived(player);
    if (leveledBase) {
      player.hp = player.derived.maxHp;
      player.sp = player.derived.maxSp;
      this.callbacks.onLevelUp?.(this.mapId, {
        characterId: player.characterId,
        kind: 'base',
        level: player.baseLevel,
        x: player.x,
        z: player.z,
      });
    }
    if (leveledJob) {
      this.callbacks.onLevelUp?.(this.mapId, {
        characterId: player.characterId,
        kind: 'job',
        level: player.jobLevel,
        x: player.x,
        z: player.z,
      });
    }

    this.callbacks.onSaveCharacter?.(this.toPersistPayload(player), 'rift');
    this.callbacks.onSelfUpdate?.(player.socketId, this.toSelfState(player));
    void now;
  }

  /** GM helper: removes all GM-spawned extra monsters from this map. */
  clearGmSpawns(): number {
    let removed = 0;
    for (const [id, monster] of this.monsters.entries()) {
      if (!monster.isAdminSpawn) continue;
      if (monster.activeAoeId) {
        this.telegraphs.delete(monster.activeAoeId);
      }
      this.monsters.delete(id);
      removed += 1;
    }
    return removed;
  }

  findPlayerByName(targetName: string): WorldPlayer | undefined {
    const needle = targetName.trim().toLowerCase();
    for (const p of this.players.values()) {
      if (p.name.toLowerCase() === needle) return p;
    }
    return undefined;
  }

  validatePortalUse(
    characterId: string,
    portalId: WarpPortalId,
    now: number = Date.now(),
  ): AckResult<WorldPlayer> {
    const player = this.players.get(characterId);
    if (!player) return { ok: false, error: 'ยังไม่เข้าสู่แผนที่' };
    if (player.state === 'dead') {
      return { ok: false, error: 'ไม่สามารถวาร์ปขณะหมดสติได้' };
    }
    const portal = WARP_PORTALS[portalId];
    if (portal.fromMapId !== this.mapId) {
      return { ok: false, error: 'ประตูวาร์ปไม่ได้อยู่ในแผนที่นี้' };
    }
    if (now - player.lastWarpAt < WARP_COOLDOWN_MS) {
      return { ok: false, error: 'กรุณารอสักครู่ก่อนวาร์ปอีกครั้ง' };
    }
    const bounds = MAPS[this.mapId].bounds;
    const nearPortalCircle = distance2D(player, portal) <= portal.radius + 3.0;
    const onNorthBorder =
      portal.z < 0 &&
      player.z <= bounds.minZ + 2.0 &&
      Math.abs(player.x - portal.x) <= 8.5;
    const onSouthBorder =
      portal.z > 0 &&
      player.z >= bounds.maxZ - 2.0 &&
      Math.abs(player.x - portal.x) <= 8.5;
    if (!nearPortalCircle && !onNorthBorder && !onSouthBorder) {
      return { ok: false, error: 'กรุณาเดินเข้าใกล้ประตูวาร์ปก่อนใช้งาน' };
    }
    return { ok: true, data: player };
  }

  handleChat(characterId: string, rawText: string, now: number = Date.now()): ChatResult {
    const player = this.players.get(characterId);
    if (!player) {
      return { ok: false, code: 'invalid_intent', message: 'ยังไม่เข้าสู่แผนที่' };
    }
    if (now - player.lastChatAt < CHAT_RATE_LIMIT_MS) {
      return { ok: false, code: 'rate_limited', message: 'ส่งข้อความเร็วเกินไป กรุณารอสักครู่' };
    }

    const cleaned = rawText
      .replace(/[\r\n\t]+/g, ' ')
      .trim()
      .slice(0, CHAT_MAX_LENGTH);

    if (cleaned.length === 0) {
      return { ok: false, code: 'invalid_intent', message: 'ไม่สามารถส่งข้อความว่างได้' };
    }

    player.lastChatAt = now;
    return {
      ok: true,
      message: {
        id: randomUUID(),
        senderId: player.characterId,
        senderName: player.name,
        text: cleaned,
        sentAt: now,
      },
    };
  }

  buildSnapshot(now: number = Date.now()): WorldSnapshot {
    const players: PlayerSnapshot[] = [];
    for (const p of this.players.values()) {
      players.push({
        id: p.characterId,
        name: p.name,
        job: p.job,
        x: Math.round(p.x * 1000) / 1000,
        z: Math.round(p.z * 1000) / 1000,
        facing: p.facing,
        state: p.state,
        hp: p.hp,
        maxHp: p.derived.maxHp,
        sp: p.sp,
        maxSp: p.derived.maxSp,
        baseLevel: p.baseLevel,
        jobLevel: p.jobLevel,
        castingSkill: p.activeCast?.skillId ?? null,
        castEndsAt: p.activeCast?.endsAt ?? null,
        affixTier: p.chaosAffix?.tier ?? null,
        equippedVisuals: this.computeEquippedVisuals(p),
        mountId: p.activeMount,
        partyId: p.partyId,
        isGm: p.isGm,
      });
    }

    const monsters: MonsterSnapshot[] = [];
    for (const m of this.monsters.values()) {
      if (m.state !== 'dead') {
        monsters.push(this.monsterManager.toSnapshot(m));
      }
    }

    const drops: GroundDropSnapshot[] = [];
    for (const d of this.drops.values()) {
      drops.push({
        id: d.id,
        kind: d.kind,
        itemId: d.itemId,
        amount: d.amount,
        x: d.x,
        z: d.z,
        ownerId: d.ownerId,
        ownerPartyId: d.ownerPartyId,
        ownerUntil: d.ownerUntil,
        expiresAt: d.expiresAt,
      });
    }

    const telegraphs: BossTelegraphSnapshot[] = [];
    for (const t of this.telegraphs.values()) {
      telegraphs.push({
        id: t.id,
        casterId: t.casterId,
        skillName: t.skillName,
        skillNameTh: t.skillNameTh,
        x: t.x,
        z: t.z,
        radius: t.radius,
        startedAt: t.startedAt,
        detonatesAt: t.detonatesAt,
      });
    }

    const resourceNodes: ResourceNodeSnapshot[] = [];
    for (const node of this.resourceNodes.values()) {
      resourceNodes.push(this.gatheringManager.toSnapshot(node));
    }

    return {
      tick: this.tickCount,
      serverTime: now,
      mapId: this.mapId,
      players,
      monsters,
      drops,
      telegraphs,
      field: this.fieldEventManager.getState(),
      rift: this.riftStatusProvider ? this.riftStatusProvider() : null,
      resourceNodes,
    };
  }

  /** Advances the world simulation by one fixed 20Hz tick (TICK_MS = 50ms). */
  step(now: number = Date.now()): void {
    this.tickCount += 1;
    const dt = TICK_MS / 1000;
    const bounds = MAPS[this.mapId].bounds;

    // 1. Chaos Field Shift (every 5 minutes)
    this.fieldEventManager.step(this.ctx, now);

    // 2. Expire old ground drops (60s), respawn resource nodes & prune stale party invites
    this.lootManager.expireDrops(this.ctx, now);
    this.gatheringManager.stepRespawns(this.resourceNodes, now);
    if (this.tickCount % 20 === 0) {
      this.partyManager.pruneExpiredInvites(now);
    }

    // 3. Auto-Save every 60 seconds
    if (now - this.lastAutoSaveAt >= AUTO_SAVE_INTERVAL_MS) {
      this.lastAutoSaveAt = now;
      for (const player of this.players.values()) {
        this.callbacks.onSaveCharacter?.(this.toPersistPayload(player), 'interval');
      }
    }

    const currentField = this.fieldEventManager.getState().current;
    const regenMult = FIELD_EVENTS[currentField].modifiers.regenMultiplier;

    // 4. Player Casting, Movement, Auto-Pickup, ASPD Auto-Attack & Passive Regen
    for (const player of this.players.values()) {
      if (player.state === 'dead') continue;

      if (player.activeCast !== null) {
        if (now >= player.activeCast.endsAt) {
          const cast = player.activeCast;
          player.activeCast = null;
          player.state = 'idle';
          this.combatManager.executeSkill(this.ctx, player, cast.skillId, cast.targetId, now);
        } else {
          player.state = 'casting';
        }
        continue;
      }

      if (player.activeGather !== null) {
        if (now >= player.activeGather.endsAt) {
          this.gatheringManager.completeGather(this.ctx, player, now);
        } else {
          player.state = 'casting';
        }
        continue;
      }

      const jobDef = JOBS[player.job];
      const mountMult = player.activeMount ? MOUNTS[player.activeMount].speedMultiplier : 1;
      const speed = jobDef.moveSpeed * mountMult;
      const { dx, dz } = player.moveDir;

      if (dx !== 0 || dz !== 0) {
        const len = Math.hypot(dx, dz);
        const nx = dx / len;
        const nz = dz / len;
        const nextX = clamp(player.x + nx * speed * dt, bounds.minX, bounds.maxX);
        const nextZ = clamp(player.z + nz * speed * dt, bounds.minZ, bounds.maxZ);
        const moved = Math.hypot(nextX - player.x, nextZ - player.z) > 0.0005;

        if (dx < 0) player.facing = -1;
        else if (dx > 0) player.facing = 1;

        player.x = nextX;
        player.z = nextZ;
        player.state = moved ? 'moving' : 'idle';
      } else if (player.gatherTargetId !== null) {
        const node = this.resourceNodes.get(player.gatherTargetId);
        if (!node || (node.depletedUntil !== null && now < node.depletedUntil)) {
          player.gatherTargetId = null;
          player.state = 'idle';
        } else {
          const vx = node.x - player.x;
          const vz = node.z - player.z;
          const dist = Math.hypot(vx, vz);
          if (Math.abs(vx) > 0.05) player.facing = vx < 0 ? -1 : 1;

          if (dist <= GATHER_RANGE) {
            this.gatheringManager.beginGatherChannel(this.ctx, player, node, now);
          } else {
            const stepDist = Math.min(dist, speed * dt);
            player.x = clamp(player.x + (vx / dist) * stepDist, bounds.minX, bounds.maxX);
            player.z = clamp(player.z + (vz / dist) * stepDist, bounds.minZ, bounds.maxZ);
            player.state = 'moving';
          }
        }
      } else if (player.pickupTargetId !== null) {
        const drop = this.drops.get(player.pickupTargetId);
        if (!drop) {
          player.pickupTargetId = null;
          player.state = 'idle';
        } else {
          const vx = drop.x - player.x;
          const vz = drop.z - player.z;
          const dist = Math.hypot(vx, vz);
          if (Math.abs(vx) > 0.05) player.facing = vx < 0 ? -1 : 1;

          if (dist <= PICKUP_RANGE) {
            player.state = 'idle';
            this.lootManager.executeAtomicPickup(this.ctx, player, drop.id, now);
          } else {
            const stepDist = Math.min(dist, speed * dt);
            player.x = clamp(player.x + (vx / dist) * stepDist, bounds.minX, bounds.maxX);
            player.z = clamp(player.z + (vz / dist) * stepDist, bounds.minZ, bounds.maxZ);
            player.state = 'moving';
          }
        }
      } else if (player.moveTarget !== null) {
        const vx = player.moveTarget.x - player.x;
        const vz = player.moveTarget.z - player.z;
        const dist = Math.hypot(vx, vz);
        const maxStep = speed * dt;

        if (dist <= maxStep || dist < 0.05) {
          player.x = clamp(player.moveTarget.x, bounds.minX, bounds.maxX);
          player.z = clamp(player.moveTarget.z, bounds.minZ, bounds.maxZ);
          player.moveTarget = null;
          player.state = 'idle';
        } else {
          const nx = vx / dist;
          const nz = vz / dist;
          player.x = clamp(player.x + nx * maxStep, bounds.minX, bounds.maxX);
          player.z = clamp(player.z + nz * maxStep, bounds.minZ, bounds.maxZ);
          if (Math.abs(nx) > 0.05) player.facing = nx < 0 ? -1 : 1;
          player.state = 'moving';
        }
      } else if (player.attackTargetId !== null) {
        const target = this.monsters.get(player.attackTargetId);
        if (!target || target.state === 'dead') {
          player.attackTargetId = null;
          player.state = 'idle';
        } else {
          const vx = target.x - player.x;
          const vz = target.z - player.z;
          const dist = Math.hypot(vx, vz);
          if (Math.abs(vx) > 0.05) player.facing = vx < 0 ? -1 : 1;

          if (dist <= jobDef.attackRange) {
            player.state = 'attacking';
            if (now >= player.nextAutoAttackAt) {
              player.nextAutoAttackAt = now + player.derived.attackDelayMs;
              this.combatManager.performAutoAttack(this.ctx, player, target, now);
            }
          } else {
            const stepDist = Math.max(0.01, Math.min(dist - jobDef.attackRange * 0.9, speed * dt));
            player.x = clamp(player.x + (vx / dist) * stepDist, bounds.minX, bounds.maxX);
            player.z = clamp(player.z + (vz / dist) * stepDist, bounds.minZ, bounds.maxZ);
            player.state = 'moving';
          }
        }
      } else {
        player.state = 'idle';
      }

      if (now - player.lastRegenAt >= REGEN_INTERVAL_MS) {
        player.lastRegenAt = now;
        const safeZoneBoost = MAPS[this.mapId].safeZone ? 3 : 1;
        const hpGain = Math.max(2, Math.floor(player.derived.maxHp * 0.025 * regenMult * safeZoneBoost));
        const spGain = Math.max(2, Math.floor(player.derived.maxSp * 0.04 * regenMult * safeZoneBoost));
        const prevHp = player.hp;
        const prevSp = player.sp;
        player.hp = Math.min(player.derived.maxHp, player.hp + hpGain);
        player.sp = Math.min(player.derived.maxSp, player.sp + spGain);
        if (player.hp !== prevHp || player.sp !== prevSp) {
          this.callbacks.onSelfUpdate?.(player.socketId, this.toSelfState(player));
        }
      }

      // Phase 8+: Step-on Warp Portal & Wide Border Road Crossing (with cooldown anti-bounce)
      if (this.callbacks.onPlayerWarp && now - player.lastWarpAt >= WARP_COOLDOWN_MS) {
        for (const portalId of WARP_PORTAL_IDS) {
          const portal = WARP_PORTALS[portalId];
          if (portal.fromMapId !== this.mapId) continue;
          const inPortalCircle = distance2D(player, portal) <= portal.radius + 0.8;
          const isNorthBorderExit =
            portal.z < 0 &&
            player.z <= bounds.minZ + 1.5 &&
            Math.abs(player.x - portal.x) <= 8.5;
          const isSouthBorderExit =
            portal.z > 0 &&
            player.z >= bounds.maxZ - 1.5 &&
            Math.abs(player.x - portal.x) <= 8.5;
          if (inPortalCircle || isNorthBorderExit || isSouthBorderExit) {
            this.callbacks.onPlayerWarp(player, portalId);
            break;
          }
        }
      }
    }

    // 5. Monster AI, Mini-Boss AoE Telegraphs & Respawn Announcement
    this.monsterManager.step(
      this.monsters,
      this.players,
      this.telegraphs,
      currentField,
      this.mapId,
      dt,
      now,
      this.rng,
      {
        onPlayerHit: (victim, _monster, damage) => {
          this.gatheringManager.cancelGather(this.ctx, victim);
          if (victim.activeMount !== null) {
            victim.activeMount = null;
          }
          this.combatManager.handlePlayerDamaged(this.ctx, victim, damage);
        },
        onDamageEvent: (event) => {
          this.callbacks.onDamage?.(this.mapId, event);
        },
        onMiniBossSpawn: (boss) => {
          const bossDef = MONSTERS[boss.monsterId];
          const prefix = bossDef.tier === 'boss' ? '🔥 [WORLD BOSS] เวิลด์บอส' : '👑 มินิบอส';
          this.announce(
            'boss_spawn',
            `${prefix} ${bossDef.name} (${bossDef.nameTh ?? bossDef.name}) ปรากฏตัวใน ${MAPS[this.mapId].name} แล้ว!`,
            now,
          );
        },
        onBossAoeDetonate: (event) => {
          this.callbacks.onBossAoeDetonate?.(this.mapId, event);
        },
      },
    );

    // 6. Broadcast 20Hz WorldSnapshot
    if (this.players.size > 0) {
      this.callbacks.onSnapshot(this.mapId, this.buildSnapshot(now));
    }
  }
}
