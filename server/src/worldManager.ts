/**
 * WorldManager: orchestrates all overworld 20Hz map loops (`OVERWORLD_MAP_IDS`)
 * AND instanced Chaos Rift Dungeon loops (`RiftManager`) with a shared cross-map
 * PartyManager, seamless Warp Portal & Rift transfers, and global player lookup.
 */
import {
  DEFAULT_MAP_ID,
  MAPS,
  OVERWORLD_MAP_IDS,
  RIFT_TIERS,
  WARP_PORTALS,
} from '@game/shared';
import type { Rng } from '@game/shared';
import type {
  AckResult,
  AffixChoice,
  BossAoeDetonateEvent,
  CastEvent,
  ChaosAffix,
  CraftRecipeId,
  DamageEvent,
  DiceResult,
  FieldEventId,
  FieldState,
  GatherProgressEvent,
  HotbarSlot,
  ItemId,
  JobId,
  LevelUpEvent,
  MapId,
  MonsterId,
  MountId,
  MoveDirIntent,
  MutationType,
  NoticeCode,
  PartyInviteEvent,
  PartyState,
  PlayerStallDetail,
  QuestId,
  RiftCompletionEvent,
  RiftStatusSnapshot,
  RiftTierId,
  SelfState,
  SellJunkResult,
  SkillId,
  SkillTreeNodeId,
  StatKey,
  TradeClosedEvent,
  TradeInviteEvent,
  TradeSessionState,
  UpgradeResult,
  Vec2,
  WarpPortalId,
  WorldAnnouncement,
  WorldSnapshot,
} from '@game/shared';
import type {
  AuditLogInput,
  CharacterPersistPayload,
  RiftRunRecordInput,
} from './characterService.js';
import { GameLoop } from './gameLoop.js';
import { PartyManager } from './partyManager.js';
import { RiftManager } from './riftManager.js';
import { StallManager } from './stallManager.js';
import { TradeManager } from './tradeManager.js';
import type { ChatResult, SaveReason, WorldCallbacks, WorldPlayer } from './worldTypes.js';

export function mapRoomName(mapId: MapId): string {
  return `map:${mapId}`;
}

export interface PlayerRoomTransfer {
  readonly characterId: string;
  readonly socketId: string;
  readonly fromRoom: string;
  readonly toRoom: string;
  readonly fromMapId: MapId;
  readonly toMapId: MapId;
  readonly selfState: SelfState;
  readonly targetSnapshot: WorldSnapshot;
  readonly sourceSnapshot: WorldSnapshot | null;
}

export interface WorldManagerCallbacks {
  readonly onSnapshot: (room: string, snapshot: WorldSnapshot) => void;
  readonly onDamage?: (room: string, event: DamageEvent) => void;
  readonly onCastStart?: (room: string, event: CastEvent) => void;
  readonly onCastCancel?: (room: string, casterId: string) => void;
  readonly onGatherStart?: (socketId: string, event: GatherProgressEvent) => void;
  readonly onGatherCancel?: (socketId: string) => void;
  readonly onLevelUp?: (room: string, event: LevelUpEvent) => void;
  readonly onFieldShift?: (room: string, field: FieldState) => void;
  readonly onAnnounce?: (room: string, announcement: WorldAnnouncement) => void;
  readonly onBossAoeDetonate?: (room: string, event: BossAoeDetonateEvent) => void;
  readonly onPartyUpdate?: (socketId: string, party: PartyState | null) => void;
  readonly onPartyInvite?: (socketId: string, invite: PartyInviteEvent) => void;
  readonly onTradeInvite?: (socketId: string, invite: TradeInviteEvent) => void;
  readonly onTradeUpdate?: (socketId: string, session: TradeSessionState) => void;
  readonly onTradeClosed?: (socketId: string, event: TradeClosedEvent) => void;
  readonly onStallUpdate?: (socketId: string, stall: PlayerStallDetail | null) => void;
  readonly onPlayerWarped?: (transfer: PlayerRoomTransfer) => void;
  readonly onRiftResult?: (socketId: string, result: RiftCompletionEvent) => void;
  readonly onAuditLog?: (entry: AuditLogInput) => void;
  readonly onRiftRunRecorded?: (record: RiftRunRecordInput) => void;
  readonly onSelfUpdate?: (socketId: string, state: SelfState) => void;
  readonly onNotice?: (socketId: string, code: NoticeCode, message: string) => void;
  readonly onInventoryChanged?: (characterId: string, itemId: ItemId, quantity: number) => void;
  readonly onSaveCharacter?: (payload: CharacterPersistPayload, reason: SaveReason) => void;
}

export class WorldManager {
  private readonly maps = new Map<MapId, GameLoop>();
  private readonly playerMap = new Map<string, MapId>();
  private readonly partyManager = new PartyManager();
  private readonly riftManager: RiftManager;
  private readonly tradeManager: TradeManager;
  private readonly stallManager: StallManager;
  private readonly callbacks: WorldManagerCallbacks;
  private riftTimer: ReturnType<typeof setInterval> | null = null;

  constructor(
    callbacks: WorldManagerCallbacks,
    options?: { readonly rng?: Rng; readonly now?: number },
  ) {
    this.callbacks = callbacks;
    this.partyManager.setGlobalLookup((characterId) => this.getPlayer(characterId));

    const getPlayerWithMap = (
      characterId: string,
    ): { mapId: MapId; player: WorldPlayer } | null => {
      const mapId = this.playerMap.get(characterId);
      if (!mapId) return null;
      const player = this.maps.get(mapId)?.getPlayer(characterId);
      if (!player) return null;
      return { mapId, player };
    };

    const syncAndSave = (characterId: string, reason: 'trade' | 'stall'): SelfState | null => {
      const loop = this.getPlayerLoop(characterId);
      const player = loop?.getPlayer(characterId);
      if (!loop || !player) return null;
      const selfState = loop.toSelfState(player);
      this.callbacks.onSaveCharacter?.(loop.toPersistPayload(player), reason);
      this.callbacks.onSelfUpdate?.(player.socketId, selfState);
      return selfState;
    };

    this.stallManager = new StallManager({
      getPlayerWithMap,
      isTrading: (charId) => this.tradeManager.isTrading(charId),
      onStallUpdate: (socketId, stall) => this.callbacks.onStallUpdate?.(socketId, stall),
      onNotice: (socketId, message) => this.callbacks.onNotice?.(socketId, 'invalid_intent', message),
      onSyncAndSave: (charId, reason) => syncAndSave(charId, reason),
    });

    this.tradeManager = new TradeManager({
      getPlayerWithMap,
      hasActiveStall: (charId) => this.stallManager.hasActiveStall(charId),
      onTradeInvite: (socketId, invite) => this.callbacks.onTradeInvite?.(socketId, invite),
      onTradeUpdate: (socketId, session) => this.callbacks.onTradeUpdate?.(socketId, session),
      onTradeClosed: (socketId, event) => this.callbacks.onTradeClosed?.(socketId, event),
      onSyncAndSave: (charId, reason) => {
        syncAndSave(charId, reason);
      },
    });

    const now = options?.now ?? Date.now();
    for (const mapId of OVERWORLD_MAP_IDS) {
      const room = mapRoomName(mapId);
      const loop = new GameLoop(this.createRoomBoundCallbacks(room, true), {
        mapId,
        rng: options?.rng,
        now,
        partyManager: this.partyManager,
      });
      this.maps.set(mapId, loop);
    }

    this.riftManager = new RiftManager(
      {
        createLoopCallbacks: (room) => this.createRoomBoundCallbacks(room, false),
        onRiftResult: (socketId, result) => this.callbacks.onRiftResult?.(socketId, result),
        onAuditLog: (entry) => this.callbacks.onAuditLog?.(entry),
        onRiftRunRecorded: (record) => this.callbacks.onRiftRunRecorded?.(record),
        onGlobalAnnounce: (message, at) => this.announceGlobal('legendary_affix', message, at),
        onAutoEvictToTown: (characterId, at) => {
          this.leaveRift(characterId, at);
        },
      },
      this.partyManager,
      options?.rng,
    );
  }

  private createRoomBoundCallbacks(room: string, allowPortals: boolean): WorldCallbacks {
    return {
      onSnapshot: (mapId, snapshot) => {
        const stalls = this.stallManager.getMapStallSummaries(mapId);
        this.callbacks.onSnapshot(room, stalls.length > 0 ? { ...snapshot, stalls } : snapshot);
      },
      onDamage: (_mapId, event) => this.callbacks.onDamage?.(room, event),
      onCastStart: (_mapId, event) => this.callbacks.onCastStart?.(room, event),
      onCastCancel: (_mapId, casterId) => this.callbacks.onCastCancel?.(room, casterId),
      onGatherStart: (socketId, event) => this.callbacks.onGatherStart?.(socketId, event),
      onGatherCancel: (socketId) => this.callbacks.onGatherCancel?.(socketId),
      onLevelUp: (_mapId, event) => this.callbacks.onLevelUp?.(room, event),
      onFieldShift: (_mapId, field) => this.callbacks.onFieldShift?.(room, field),
      onAnnounce: (_mapId, ann) => this.callbacks.onAnnounce?.(room, ann),
      onBossAoeDetonate: (_mapId, ev) => this.callbacks.onBossAoeDetonate?.(room, ev),
      onPartyUpdate: (socketId, party) => this.callbacks.onPartyUpdate?.(socketId, party),
      onPartyInvite: (socketId, invite) => this.callbacks.onPartyInvite?.(socketId, invite),
      onPlayerWarp: allowPortals
        ? (player, portalId) => {
            this.warpPlayer(player.characterId, portalId, Date.now());
          }
        : undefined,
      onSelfUpdate: (socketId, state) => this.callbacks.onSelfUpdate?.(socketId, state),
      onNotice: (socketId, code, message) => this.callbacks.onNotice?.(socketId, code, message),
      onInventoryChanged: (charId, itemId, qty) =>
        this.callbacks.onInventoryChanged?.(charId, itemId, qty),
      onSaveCharacter: (payload, reason) => this.callbacks.onSaveCharacter?.(payload, reason),
    };
  }

  start(): void {
    for (const loop of this.maps.values()) loop.start();
    if (this.riftTimer === null) {
      this.riftTimer = setInterval(() => {
        this.riftManager.stepAll(Date.now());
      }, 50);
    }
  }

  stop(): void {
    for (const loop of this.maps.values()) loop.stop();
    if (this.riftTimer !== null) {
      clearInterval(this.riftTimer);
      this.riftTimer = null;
    }
  }

  stepAll(now: number = Date.now()): void {
    for (const loop of this.maps.values()) loop.step(now);
    this.riftManager.stepAll(now);
  }

  activeRiftCount(): number {
    return this.riftManager.activeInstanceCount();
  }

  getMap(mapId: MapId): GameLoop {
    const loop = this.maps.get(mapId) ?? this.maps.get(DEFAULT_MAP_ID);
    if (!loop) throw new Error(`WorldManager: map ${mapId} not initialized`);
    return loop;
  }

  getPlayerMapId(characterId: string): MapId | null {
    if (this.riftManager.getInstanceForPlayer(characterId)) {
      return 'chaos_rift_arena';
    }
    return this.playerMap.get(characterId) ?? null;
  }

  getPlayerRoom(characterId: string): string | null {
    const riftRoom = this.riftManager.getPlayerRoom(characterId);
    if (riftRoom) return riftRoom;
    const mapId = this.playerMap.get(characterId);
    return mapId ? mapRoomName(mapId) : null;
  }

  getPlayerLoop(characterId: string): GameLoop | null {
    const riftLoop = this.riftManager.getPlayerLoop(characterId);
    if (riftLoop) return riftLoop;
    const mapId = this.playerMap.get(characterId);
    return mapId ? this.getMap(mapId) : null;
  }

  getPlayer(characterId: string): WorldPlayer | undefined {
    return this.getPlayerLoop(characterId)?.getPlayer(characterId);
  }

  findPlayerByName(name: string): { readonly mapId: MapId; readonly player: WorldPlayer } | null {
    for (const [mapId, loop] of this.maps.entries()) {
      const found = loop.findPlayerByName(name);
      if (found) return { mapId, player: found };
    }
    for (const inst of this.riftManager.getAllInstances()) {
      const found = inst.loop.findPlayerByName(name);
      if (found) return { mapId: 'chaos_rift_arena', player: found };
    }
    return null;
  }

  playerCount(): number {
    let riftPlayers = 0;
    for (const inst of this.riftManager.getAllInstances()) {
      riftPlayers += inst.loop.playerCount();
    }
    return this.playerMap.size + riftPlayers;
  }

  getAllPersistPayloads(): CharacterPersistPayload[] {
    const out: CharacterPersistPayload[] = [];
    for (const loop of this.maps.values()) {
      out.push(...loop.getAllPersistPayloads());
    }
    for (const inst of this.riftManager.getAllInstances()) {
      out.push(...inst.loop.getAllPersistPayloads());
    }
    return out;
  }

  getFieldState(mapId: MapId = DEFAULT_MAP_ID): FieldState {
    return this.getMap(mapId).getFieldState();
  }

  buildSnapshot(mapId: MapId, now: number = Date.now()): WorldSnapshot {
    const snap = this.getMap(mapId).buildSnapshot(now);
    const stalls = this.stallManager.getMapStallSummaries(mapId);
    return stalls.length > 0 ? { ...snap, stalls } : snap;
  }

  addPlayer(
    mapId: MapId,
    userId: string,
    socketId: string,
    selfState: SelfState,
    spawnPos: Vec2,
    now: number = Date.now(),
  ): { readonly mapId: MapId; readonly player: WorldPlayer; readonly selfState: SelfState } {
    const safeMapId: MapId = mapId === 'chaos_rift_arena' ? DEFAULT_MAP_ID : mapId;
    const loop = this.getMap(safeMapId);
    const player = loop.addPlayer(userId, socketId, selfState, spawnPos, now);
    this.playerMap.set(player.characterId, loop.mapId);
    return {
      mapId: loop.mapId,
      player,
      selfState: loop.toSelfState(player),
    };
  }

  removePlayer(characterId: string): {
    readonly mapId: MapId | null;
    readonly room: string | null;
    readonly remainingSnapshot: WorldSnapshot | null;
    readonly payload: CharacterPersistPayload | null;
  } {
    this.tradeManager.cancelForPlayer(characterId, 'disconnected');
    this.stallManager.closeStall(characterId);

    const riftInst = this.riftManager.getInstanceForPlayer(characterId);
    if (riftInst) {
      const payload = riftInst.loop.removePlayer(characterId);
      this.riftManager.unregisterPlayer(characterId);
      return {
        mapId: 'chaos_rift_arena',
        room: riftInst.roomName,
        remainingSnapshot: riftInst.loop.playerCount() > 0 ? riftInst.loop.buildSnapshot() : null,
        payload,
      };
    }

    const mapId = this.playerMap.get(characterId) ?? null;
    this.playerMap.delete(characterId);
    if (!mapId) {
      return { mapId: null, room: null, remainingSnapshot: null, payload: null };
    }
    const loop = this.getMap(mapId);
    const payload = loop.removePlayer(characterId);
    return {
      mapId,
      room: mapRoomName(mapId),
      remainingSnapshot: loop.playerCount() > 0 ? loop.buildSnapshot() : null,
      payload,
    };
  }

  warpPlayer(
    characterId: string,
    portalId: WarpPortalId,
    now: number = Date.now(),
  ): AckResult<{ mapId: MapId }> {
    const fromMapId = this.playerMap.get(characterId);
    if (!fromMapId) return { ok: false, error: 'ยังไม่เข้าสู่แผนที่' };

    const sourceLoop = this.getMap(fromMapId);
    const check = sourceLoop.validatePortalUse(characterId, portalId, now);
    if (!check.ok) return check;

    const player = check.data;
    this.tradeManager.cancelForPlayer(characterId, 'disconnected');
    this.stallManager.closeStall(characterId, '🏪 ปิดร้านค้าส่วนตัวอัตโนมัติเนื่องจากวาร์ปเปลี่ยนแผนที่');
    const portal = WARP_PORTALS[portalId];
    const targetLoop = this.getMap(portal.targetMapId);

    const carriedSelf = sourceLoop.toSelfState(player);
    const carriedPartyId = player.partyId;
    const carriedUserId = player.userId;
    const carriedSocketId = player.socketId;

    sourceLoop.removePlayer(characterId, { keepParty: true });
    const nextPlayer = targetLoop.addPlayer(
      carriedUserId,
      carriedSocketId,
      { ...carriedSelf, mapId: portal.targetMapId },
      { x: portal.targetX, z: portal.targetZ },
      now,
      { partyId: carriedPartyId, lastWarpAt: now },
    );
    this.playerMap.set(characterId, targetLoop.mapId);

    const nextSelf = targetLoop.toSelfState(nextPlayer);
    this.callbacks.onSaveCharacter?.(targetLoop.toPersistPayload(nextPlayer), 'warp');
    this.callbacks.onSelfUpdate?.(carriedSocketId, nextSelf);

    this.callbacks.onPlayerWarped?.({
      characterId,
      socketId: carriedSocketId,
      fromRoom: mapRoomName(fromMapId),
      toRoom: mapRoomName(targetLoop.mapId),
      fromMapId,
      toMapId: targetLoop.mapId,
      selfState: nextSelf,
      targetSnapshot: targetLoop.buildSnapshot(now),
      sourceSnapshot: sourceLoop.playerCount() > 0 ? sourceLoop.buildSnapshot(now) : null,
    });

    return { ok: true, data: { mapId: targetLoop.mapId } };
  }

  /**
   * World Map Fast Travel between any overworld maps (`OVERWORLD_MAP_IDS`).
   * Server-authoritative with anti-spam cooldown, safe-state check, and auto-save.
   */
  travelToMap(
    characterId: string,
    targetMapId: MapId,
    now: number = Date.now(),
  ): AckResult<{ mapId: MapId }> {
    const fromMapId = this.playerMap.get(characterId);
    if (!fromMapId) return { ok: false, error: 'ยังไม่เข้าสู่แผนที่' };

    if (fromMapId === 'chaos_rift_arena') {
      return { ok: false, error: 'ไม่สามารถวาร์ปจากแผนที่โลกขณะอยู่ในดันเจี้ยนได้ กรุณาออกดันเจี้ยนก่อน' };
    }
    if (!(OVERWORLD_MAP_IDS as readonly MapId[]).includes(targetMapId)) {
      return { ok: false, error: 'แผนที่ปลายทางไม่รองรับการเดินทางจากแผนที่โลก' };
    }
    if (fromMapId === targetMapId) {
      return { ok: false, error: 'คุณอยู่ในแผนที่นี้อยู่แล้ว' };
    }

    const sourceLoop = this.getMap(fromMapId);
    const player = sourceLoop.getPlayer(characterId);
    if (!player) return { ok: false, error: 'ไม่พบข้อมูลตัวละคร' };
    if (player.state === 'dead') {
      return { ok: false, error: 'ไม่สามารถวาร์ปขณะหมดสติได้' };
    }
    if (now - player.lastWarpAt < 2_500) {
      return { ok: false, error: 'กรุณารอสักครู่ก่อนวาร์ปอีกครั้ง' };
    }

    const targetLoop = this.getMap(targetMapId);
    const spawn = MAPS[targetMapId].playerSpawn;
    this.tradeManager.cancelForPlayer(characterId, 'disconnected');
    this.stallManager.closeStall(characterId, '🏪 ปิดร้านค้าส่วนตัวอัตโนมัติเนื่องจากเดินทางข้ามแผนที่');

    const carriedSelf = sourceLoop.toSelfState(player);
    const carriedPartyId = player.partyId;
    const carriedUserId = player.userId;
    const carriedSocketId = player.socketId;

    sourceLoop.removePlayer(characterId, { keepParty: true });
    const nextPlayer = targetLoop.addPlayer(
      carriedUserId,
      carriedSocketId,
      { ...carriedSelf, mapId: targetMapId },
      { x: spawn.x, z: spawn.z },
      now,
      { partyId: carriedPartyId, lastWarpAt: now },
    );
    this.playerMap.set(characterId, targetLoop.mapId);

    const nextSelf = targetLoop.toSelfState(nextPlayer);
    this.callbacks.onSaveCharacter?.(targetLoop.toPersistPayload(nextPlayer), 'warp');
    this.callbacks.onSelfUpdate?.(carriedSocketId, nextSelf);

    this.callbacks.onPlayerWarped?.({
      characterId,
      socketId: carriedSocketId,
      fromRoom: mapRoomName(fromMapId),
      toRoom: mapRoomName(targetLoop.mapId),
      fromMapId,
      toMapId: targetLoop.mapId,
      selfState: nextSelf,
      targetSnapshot: targetLoop.buildSnapshot(now),
      sourceSnapshot: sourceLoop.playerCount() > 0 ? sourceLoop.buildSnapshot(now) : null,
    });

    return { ok: true, data: { mapId: targetLoop.mapId } };
  }

  // --- Chaos Rift Dungeon (Solo / Party Instanced Wave Dungeon) ---

  enterRift(
    characterId: string,
    tier: RiftTierId,
    mode: 'solo' | 'party',
    now: number = Date.now(),
  ): AckResult<RiftStatusSnapshot> {
    const fromMapId = this.playerMap.get(characterId);
    if (!fromMapId) return { ok: false, error: 'ยังไม่เข้าสู่แผนที่' };

    const sourceLoop = this.getMap(fromMapId);
    const requester = sourceLoop.getPlayer(characterId);
    if (!requester) return { ok: false, error: 'ไม่พบข้อมูลตัวละคร' };

    const check = this.riftManager.validateEntry(
      requester,
      tier,
      mode,
      fromMapId === 'starter_town_00',
      now,
    );
    if (!check.ok) return check;

    const tierDef = RIFT_TIERS[tier];
    const participants: WorldPlayer[] = [requester];

    if (mode === 'party') {
      const party = this.partyManager.getPartyOf(characterId);
      if (party) {
        for (const memberId of party.memberIds) {
          if (memberId === characterId) continue;
          if (this.playerMap.get(memberId) !== 'starter_town_00') continue;
          const member = sourceLoop.getPlayer(memberId);
          if (!member || member.state === 'dead') continue;
          if (member.baseLevel < tierDef.minBaseLevel) {
            this.callbacks.onNotice?.(
              member.socketId,
              'invalid_intent',
              `⚠️ เลเวลไม่ถึงขั้นต่ำ LV.${tierDef.minBaseLevel} สำหรับ ${tierDef.nameTh} จึงไม่ได้เข้าดันเจี้ยนพร้อมปาร์ตี้`,
            );
            continue;
          }
          participants.push(member);
        }
      }
    }

    // Atomic Gold deduction from opener BEFORE creating the instance
    requester.gold -= tierDef.entryGoldCost;
    this.callbacks.onSaveCharacter?.(sourceLoop.toPersistPayload(requester), 'rift');

    const inst = this.riftManager.createInstance(requester, tier, participants.length, now);
    const arenaSpawn = MAPS.chaos_rift_arena.playerSpawn;

    const transfers: Array<{
      readonly player: WorldPlayer;
      readonly selfState: SelfState;
    }> = [];

    for (let i = 0; i < participants.length; i += 1) {
      const member = participants[i];
      if (!member) continue;
      const carriedSelf = sourceLoop.toSelfState(member);
      const carriedPartyId = member.partyId;
      const carriedUserId = member.userId;
      const carriedSocketId = member.socketId;

      sourceLoop.removePlayer(member.characterId, { keepParty: true });
      this.playerMap.delete(member.characterId);

      const offsetX = (i - (participants.length - 1) / 2) * 1.8;
      const entered = inst.loop.addPlayer(
        carriedUserId,
        carriedSocketId,
        { ...carriedSelf, mapId: 'chaos_rift_arena' },
        { x: arenaSpawn.x + offsetX, z: arenaSpawn.z },
        now,
        { partyId: carriedPartyId, lastWarpAt: now },
      );
      this.riftManager.registerPlayer(entered.characterId, inst.instanceId);
      const nextSelf = inst.loop.toSelfState(entered);
      this.callbacks.onSelfUpdate?.(carriedSocketId, nextSelf);
      transfers.push({ player: entered, selfState: nextSelf });
    }

    const targetSnapshot = inst.loop.buildSnapshot(now);
    const sourceSnapshot = sourceLoop.playerCount() > 0 ? sourceLoop.buildSnapshot(now) : null;

    for (const tr of transfers) {
      this.callbacks.onPlayerWarped?.({
        characterId: tr.player.characterId,
        socketId: tr.player.socketId,
        fromRoom: mapRoomName(fromMapId),
        toRoom: inst.roomName,
        fromMapId,
        toMapId: 'chaos_rift_arena',
        selfState: tr.selfState,
        targetSnapshot,
        sourceSnapshot,
      });
    }

    return { ok: true, data: this.riftManager.buildStatusSnapshot(inst) };
  }

  leaveRift(characterId: string, now: number = Date.now()): AckResult<{ mapId: MapId }> {
    const inst = this.riftManager.getInstanceForPlayer(characterId);
    if (!inst) return { ok: false, error: 'คุณไม่ได้อยู่ในดันเจี้ยน Chaos Rift' };

    const player = inst.loop.getPlayer(characterId);
    if (!player) return { ok: false, error: 'ไม่พบข้อมูลตัวละครในดันเจี้ยน' };

    const carriedSelf = inst.loop.toSelfState(player);
    const carriedPartyId = player.partyId;
    const carriedUserId = player.userId;
    const carriedSocketId = player.socketId;

    inst.loop.removePlayer(characterId, { keepParty: true });
    this.riftManager.unregisterPlayer(characterId);

    const townLoop = this.getMap(DEFAULT_MAP_ID);
    const townSpawn = this.riftManager.getTownReturnSpawn();
    const returned = townLoop.addPlayer(
      carriedUserId,
      carriedSocketId,
      {
        ...carriedSelf,
        mapId: DEFAULT_MAP_ID,
        hp: Math.max(1, carriedSelf.hp),
      },
      townSpawn,
      now,
      { partyId: carriedPartyId, lastWarpAt: now },
    );
    this.playerMap.set(characterId, DEFAULT_MAP_ID);

    const nextSelf = townLoop.toSelfState(returned);
    this.callbacks.onSaveCharacter?.(townLoop.toPersistPayload(returned), 'rift');
    this.callbacks.onSelfUpdate?.(carriedSocketId, nextSelf);

    this.callbacks.onPlayerWarped?.({
      characterId,
      socketId: carriedSocketId,
      fromRoom: inst.roomName,
      toRoom: mapRoomName(DEFAULT_MAP_ID),
      fromMapId: 'chaos_rift_arena',
      toMapId: DEFAULT_MAP_ID,
      selfState: nextSelf,
      targetSnapshot: townLoop.buildSnapshot(now),
      sourceSnapshot: inst.loop.playerCount() > 0 ? inst.loop.buildSnapshot(now) : null,
    });

    return { ok: true, data: { mapId: DEFAULT_MAP_ID } };
  }

  // --- Delegated Player Intents ---

  setMoveTo(characterId: string, target: Vec2): boolean {
    if (this.stallManager.hasActiveStall(characterId)) {
      this.stallManager.closeStall(characterId, '🏪 ปิดร้านค้าส่วนตัวอัตโนมัติเนื่องจากเริ่มเคลื่อนที่');
    }
    return this.getPlayerLoop(characterId)?.setMoveTo(characterId, target) ?? false;
  }

  setMoveDir(characterId: string, dir: MoveDirIntent): boolean {
    if ((dir.dx !== 0 || dir.dz !== 0) && this.stallManager.hasActiveStall(characterId)) {
      this.stallManager.closeStall(characterId, '🏪 ปิดร้านค้าส่วนตัวอัตโนมัติเนื่องจากเริ่มเคลื่อนที่');
    }
    return this.getPlayerLoop(characterId)?.setMoveDir(characterId, dir) ?? false;
  }

  setAttackTarget(characterId: string, monsterId: string): boolean {
    return this.getPlayerLoop(characterId)?.setAttackTarget(characterId, monsterId) ?? false;
  }

  stopAttack(characterId: string): void {
    this.getPlayerLoop(characterId)?.stopAttack(characterId);
  }

  useSkill(
    characterId: string,
    skillId: SkillId,
    targetId: string | null,
    now: number = Date.now(),
  ): boolean {
    return this.getPlayerLoop(characterId)?.useSkill(characterId, skillId, targetId, now) ?? false;
  }

  startGather(characterId: string, nodeId: string, now: number = Date.now()): boolean {
    return this.getPlayerLoop(characterId)?.startGather(characterId, nodeId, now) ?? false;
  }

  craftItem(characterId: string, recipeId: CraftRecipeId): AckResult<SelfState> {
    const loop = this.getPlayerLoop(characterId);
    if (!loop) return { ok: false, error: 'ยังไม่เข้าสู่แผนที่' };
    return loop.craftItem(characterId, recipeId);
  }

  toggleMount(
    characterId: string,
    mountId?: MountId | null,
  ): AckResult<{ activeMount: MountId | null }> {
    const loop = this.getPlayerLoop(characterId);
    if (!loop) return { ok: false, error: 'ยังไม่เข้าสู่แผนที่' };
    return loop.toggleMount(characterId, mountId);
  }

  creditOnlineSeller(sellerCharacterId: string, netGold: number, itemName: string): boolean {
    const loop = this.getPlayerLoop(sellerCharacterId);
    const seller = loop?.getPlayer(sellerCharacterId);
    if (!loop || !seller) return false;
    seller.gold += netGold;
    this.callbacks.onSaveCharacter?.(loop.toPersistPayload(seller), 'shop');
    this.callbacks.onSelfUpdate?.(seller.socketId, loop.toSelfState(seller));
    this.callbacks.onNotice?.(
      seller.socketId,
      'invalid_intent',
      `💰 ขาย ${itemName} ในตลาดกลางออกแล้ว! ได้รับ +${netGold.toLocaleString()} Gold (หักภาษี 5%)`,
    );
    return true;
  }

  useItem(characterId: string, itemId: ItemId, now: number = Date.now()): boolean {
    return this.getPlayerLoop(characterId)?.useItem(characterId, itemId, now) ?? false;
  }

  respawnPlayer(characterId: string): boolean {
    return this.getPlayerLoop(characterId)?.respawnPlayer(characterId) ?? false;
  }

  pickupDrop(characterId: string, dropId: string, now: number = Date.now()): boolean {
    return this.getPlayerLoop(characterId)?.pickupDrop(characterId, dropId, now) ?? false;
  }

  allocateStat(characterId: string, stat: StatKey, amount: number): boolean {
    return this.getPlayerLoop(characterId)?.allocateStat(characterId, stat, amount) ?? false;
  }

  toggleEquip(characterId: string, itemId: ItemId, equip: boolean): boolean {
    return this.getPlayerLoop(characterId)?.toggleEquip(characterId, itemId, equip) ?? false;
  }

  rollChaosDice(characterId: string, now: number = Date.now()): AckResult<DiceResult> {
    const loop = this.getPlayerLoop(characterId);
    if (!loop) return { ok: false, error: 'ยังไม่เข้าสู่แผนที่' };
    return loop.rollChaosDice(characterId, now);
  }

  resolveChaosDice(characterId: string, choice: AffixChoice): AckResult<ChaosAffix | null> {
    const loop = this.getPlayerLoop(characterId);
    if (!loop) return { ok: false, error: 'ยังไม่เข้าสู่แผนที่' };
    return loop.resolveChaosDice(characterId, choice);
  }

  buyItem(characterId: string, itemId: ItemId, quantity: number): AckResult<SelfState> {
    const loop = this.getPlayerLoop(characterId);
    if (!loop) return { ok: false, error: 'ยังไม่เข้าสู่แผนที่' };
    return loop.buyItem(characterId, itemId, quantity);
  }

  sellItem(characterId: string, itemId: ItemId, quantity: number): AckResult<SelfState> {
    const loop = this.getPlayerLoop(characterId);
    if (!loop) return { ok: false, error: 'ยังไม่เข้าสู่แผนที่' };
    return loop.sellItem(characterId, itemId, quantity);
  }

  sellAllJunk(characterId: string): AckResult<SellJunkResult> {
    const loop = this.getPlayerLoop(characterId);
    if (!loop) return { ok: false, error: 'ยังไม่เข้าสู่แผนที่' };
    return loop.sellAllJunk(characterId);
  }

  upgradeItem(
    characterId: string,
    itemId: ItemId,
    now: number = Date.now(),
  ): AckResult<UpgradeResult> {
    const loop = this.getPlayerLoop(characterId);
    if (!loop) return { ok: false, error: 'ยังไม่เข้าสู่แผนที่' };
    return loop.upgradeItem(characterId, itemId, now);
  }

  upgradeSkillNode(characterId: string, nodeId: SkillTreeNodeId): AckResult<SelfState> {
    const loop = this.getPlayerLoop(characterId);
    if (!loop) return { ok: false, error: 'ยังไม่เข้าสู่แผนที่' };
    return loop.upgradeSkillNode(characterId, nodeId);
  }

  advanceJob(
    characterId: string,
    targetJob: JobId,
    now: number = Date.now(),
  ): AckResult<SelfState> {
    const loop = this.getPlayerLoop(characterId);
    if (!loop) return { ok: false, error: 'ยังไม่เข้าสู่แผนที่' };
    return loop.advanceJob(characterId, targetJob, now);
  }

  setHotbarSlot(
    characterId: string,
    slotIndex: number,
    slot: HotbarSlot,
  ): AckResult<SelfState> {
    const loop = this.getPlayerLoop(characterId);
    if (!loop) return { ok: false, error: 'ยังไม่เข้าสู่แผนที่' };
    return loop.setHotbarSlot(characterId, slotIndex, slot);
  }

  acceptQuest(characterId: string, questId: QuestId): AckResult<SelfState> {
    const loop = this.getPlayerLoop(characterId);
    if (!loop) return { ok: false, error: 'ยังไม่เข้าสู่แผนที่' };
    return loop.acceptQuest(characterId, questId);
  }

  claimQuestReward(characterId: string, questId: QuestId): AckResult<SelfState> {
    const loop = this.getPlayerLoop(characterId);
    if (!loop) return { ok: false, error: 'ยังไม่เข้าสู่แผนที่' };
    return loop.claimQuestReward(characterId, questId);
  }

  createParty(characterId: string): AckResult<PartyState> {
    const loop = this.getPlayerLoop(characterId);
    if (!loop) return { ok: false, error: 'ยังไม่เข้าสู่แผนที่' };
    return loop.createParty(characterId);
  }

  inviteToParty(
    characterId: string,
    targetCharacterId: string,
    now: number = Date.now(),
  ): AckResult<{ invitedName: string }> {
    const loop = this.getPlayerLoop(characterId);
    if (!loop) return { ok: false, error: 'ยังไม่เข้าสู่แผนที่' };
    return loop.inviteToParty(characterId, targetCharacterId, now);
  }

  respondPartyInvite(
    characterId: string,
    inviteId: string,
    accept: boolean,
    now: number = Date.now(),
  ): AckResult<PartyState | null> {
    const loop = this.getPlayerLoop(characterId);
    if (!loop) return { ok: false, error: 'ยังไม่เข้าสู่แผนที่' };
    return loop.respondPartyInvite(characterId, inviteId, accept, now);
  }

  leaveParty(characterId: string): AckResult<{ left: true }> {
    const loop = this.getPlayerLoop(characterId);
    if (!loop) return { ok: false, error: 'ยังไม่เข้าสู่แผนที่' };
    return loop.leaveParty(characterId);
  }

  kickPartyMember(characterId: string, targetCharacterId: string): AckResult<PartyState> {
    const loop = this.getPlayerLoop(characterId);
    if (!loop) return { ok: false, error: 'ยังไม่เข้าสู่แผนที่' };
    return loop.kickPartyMember(characterId, targetCharacterId);
  }

  // --- Direct Player-to-Player Trade ---

  requestTrade(
    characterId: string,
    targetCharacterId: string,
    now: number = Date.now(),
  ): AckResult<{ invitedName: string }> {
    return this.tradeManager.requestTrade(characterId, targetCharacterId, now);
  }

  respondTradeInvite(
    characterId: string,
    inviteId: string,
    accept: boolean,
    now: number = Date.now(),
  ): AckResult<TradeSessionState | null> {
    return this.tradeManager.respondInvite(characterId, inviteId, accept, now);
  }

  setTradeOffer(
    characterId: string,
    items: ReadonlyArray<{ itemId: ItemId; quantity: number }>,
    gold: number,
  ): AckResult<TradeSessionState> {
    return this.tradeManager.setOffer(characterId, items, gold);
  }

  lockTradeOffer(characterId: string): AckResult<TradeSessionState> {
    return this.tradeManager.lockOffer(characterId);
  }

  confirmTrade(
    characterId: string,
  ): AckResult<{ completed: boolean; session: TradeSessionState | null }> {
    return this.tradeManager.confirmTrade(characterId);
  }

  cancelTrade(characterId: string): AckResult<{ cancelled: true }> {
    this.tradeManager.cancelForPlayer(characterId, 'cancelled');
    return { ok: true, data: { cancelled: true } };
  }

  // --- Personal Player Stalls (Vending Shops) ---

  openPlayerStall(
    characterId: string,
    title: string,
    items: ReadonlyArray<{ itemId: ItemId; quantity: number; priceGold: number }>,
  ): AckResult<PlayerStallDetail> {
    return this.stallManager.openStall(characterId, title, items);
  }

  closePlayerStall(characterId: string): AckResult<{ closed: true }> {
    this.stallManager.closeStall(characterId);
    return { ok: true, data: { closed: true } };
  }

  viewPlayerStall(viewerId: string, ownerId: string): AckResult<PlayerStallDetail> {
    return this.stallManager.viewStall(viewerId, ownerId);
  }

  buyFromPlayerStall(
    buyerId: string,
    ownerId: string,
    slotIndex: number,
    quantity: number,
  ): AckResult<{ stall: PlayerStallDetail | null; state: SelfState }> {
    return this.stallManager.buyFromStall(buyerId, ownerId, slotIndex, quantity);
  }

  handleChat(characterId: string, rawText: string, now: number = Date.now()): {
    readonly room: string | null;
    readonly result: ChatResult;
  } {
    const room = this.getPlayerRoom(characterId);
    const loop = this.getPlayerLoop(characterId);
    if (!room || !loop) {
      return {
        room: null,
        result: { ok: false, code: 'invalid_intent', message: 'ยังไม่เข้าสู่แผนที่' },
      };
    }
    return { room, result: loop.handleChat(characterId, rawText, now) };
  }

  // --- GM Helpers ---

  forceFieldEvent(mapId: MapId, eventId: FieldEventId, now: number = Date.now()): FieldState {
    return this.getMap(mapId).forceFieldEvent(eventId, now);
  }

  spawnGmMonster(
    mapId: MapId,
    monsterId: MonsterId,
    mutation: MutationType,
    origin: Vec2,
    now: number = Date.now(),
  ): AckResult<{ id: string; label: string }> {
    return this.getMap(mapId).spawnGmMonster(monsterId, mutation, origin, now);
  }

  mutatePlayerAsGm(characterId: string, mutate: (player: WorldPlayer) => void): boolean {
    return this.getPlayerLoop(characterId)?.mutatePlayerAsGm(characterId, mutate) ?? false;
  }

  clearGmSpawns(mapId: MapId): number {
    return this.getMap(mapId).clearGmSpawns();
  }

  /** GM `/tp` command: teleports a GM directly to any overworld map's spawn point. */
  gmTeleportPlayer(
    characterId: string,
    targetMapId: MapId,
    now: number = Date.now(),
  ): AckResult<{ mapId: MapId }> {
    if (targetMapId === 'chaos_rift_arena') {
      return { ok: false, error: 'กรุณาเปิดดันเจี้ยน Chaos Rift ผ่าน Rift Warden Kael ในเมืองเริ่มต้น' };
    }
    // If currently in a Rift, leave cleanly first
    if (this.riftManager.getInstanceForPlayer(characterId)) {
      this.leaveRift(characterId, now);
    }

    const fromMapId = this.playerMap.get(characterId);
    if (!fromMapId) return { ok: false, error: 'ยังไม่เข้าสู่แผนที่' };

    const spawn = MAPS[targetMapId].playerSpawn;
    if (fromMapId === targetMapId) {
      this.mutatePlayerAsGm(characterId, (p) => {
        p.x = spawn.x;
        p.z = spawn.z;
        p.moveTarget = null;
        p.moveDir = { dx: 0, dz: 0 };
      });
      return { ok: true, data: { mapId: targetMapId } };
    }

    const sourceLoop = this.getMap(fromMapId);
    const player = sourceLoop.getPlayer(characterId);
    if (!player) return { ok: false, error: 'ไม่พบข้อมูลตัวละคร' };
    const targetLoop = this.getMap(targetMapId);

    const carriedSelf = sourceLoop.toSelfState(player);
    const carriedPartyId = player.partyId;
    const carriedUserId = player.userId;
    const carriedSocketId = player.socketId;

    sourceLoop.removePlayer(characterId, { keepParty: true });
    const nextPlayer = targetLoop.addPlayer(
      carriedUserId,
      carriedSocketId,
      { ...carriedSelf, mapId: targetMapId },
      spawn,
      now,
      { partyId: carriedPartyId, lastWarpAt: now },
    );
    this.playerMap.set(characterId, targetLoop.mapId);

    const nextSelf = targetLoop.toSelfState(nextPlayer);
    this.callbacks.onSaveCharacter?.(targetLoop.toPersistPayload(nextPlayer), 'warp');
    this.callbacks.onSelfUpdate?.(carriedSocketId, nextSelf);
    this.callbacks.onPlayerWarped?.({
      characterId,
      socketId: carriedSocketId,
      fromRoom: mapRoomName(fromMapId),
      toRoom: mapRoomName(targetLoop.mapId),
      fromMapId,
      toMapId: targetLoop.mapId,
      selfState: nextSelf,
      targetSnapshot: targetLoop.buildSnapshot(now),
      sourceSnapshot: sourceLoop.playerCount() > 0 ? sourceLoop.buildSnapshot(now) : null,
    });

    return { ok: true, data: { mapId: targetLoop.mapId } };
  }

  announceGlobal(
    kind: WorldAnnouncement['kind'],
    message: string,
    now: number = Date.now(),
  ): void {
    this.getMap(DEFAULT_MAP_ID).announce(kind, message, now);
  }
}
