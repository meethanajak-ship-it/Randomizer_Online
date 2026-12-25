/**
 * WorldManager (Phase 8): orchestrates multiple authoritative 20Hz map loops
 * (`rift_nexus_01`, `cyber_shrine_02`) with a shared cross-map PartyManager,
 * seamless Warp Portal transfers, and global player lookup for GM commands.
 */
import { DEFAULT_MAP_ID, MAPS, MAP_IDS, WARP_PORTALS } from '@game/shared';
import type { Rng } from '@game/shared';
import type {
  AckResult,
  AffixChoice,
  ChaosAffix,
  DiceResult,
  FieldEventId,
  FieldState,
  HotbarSlot,
  ItemId,
  JobId,
  MapId,
  MonsterId,
  MoveDirIntent,
  MutationType,
  PartyState,
  QuestId,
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
import type { CharacterPersistPayload } from './characterService.js';
import { GameLoop } from './gameLoop.js';
import { PartyManager } from './partyManager.js';
import type { ChatResult, WorldCallbacks, WorldPlayer } from './worldTypes.js';

export interface PlayerWarpTransfer {
  readonly characterId: string;
  readonly socketId: string;
  readonly fromMapId: MapId;
  readonly toMapId: MapId;
  readonly selfState: SelfState;
  readonly targetSnapshot: WorldSnapshot;
  readonly sourceSnapshot: WorldSnapshot | null;
}

export interface WorldManagerCallbacks extends Omit<WorldCallbacks, 'onPlayerWarp'> {
  readonly onPlayerWarped?: (transfer: PlayerWarpTransfer) => void;
}

export class WorldManager {
  private readonly maps = new Map<MapId, GameLoop>();
  private readonly playerMap = new Map<string, MapId>();
  private readonly partyManager = new PartyManager();
  private readonly callbacks: WorldManagerCallbacks;

  constructor(
    callbacks: WorldManagerCallbacks,
    options?: { readonly rng?: Rng; readonly now?: number },
  ) {
    this.callbacks = callbacks;
    this.partyManager.setGlobalLookup((characterId) => this.getPlayer(characterId));

    const now = options?.now ?? Date.now();
    for (const mapId of MAP_IDS) {
      const loop = new GameLoop(
        {
          ...callbacks,
          onPlayerWarp: (player, portalId) => {
            this.warpPlayer(player.characterId, portalId, Date.now());
          },
        },
        {
          mapId,
          rng: options?.rng,
          now,
          partyManager: this.partyManager,
        },
      );
      this.maps.set(mapId, loop);
    }
  }

  start(): void {
    for (const loop of this.maps.values()) loop.start();
  }

  stop(): void {
    for (const loop of this.maps.values()) loop.stop();
  }

  stepAll(now: number = Date.now()): void {
    for (const loop of this.maps.values()) loop.step(now);
  }

  getMap(mapId: MapId): GameLoop {
    const loop = this.maps.get(mapId) ?? this.maps.get(DEFAULT_MAP_ID);
    if (!loop) throw new Error(`WorldManager: map ${mapId} not initialized`);
    return loop;
  }

  getPlayerMapId(characterId: string): MapId | null {
    return this.playerMap.get(characterId) ?? null;
  }

  getPlayerLoop(characterId: string): GameLoop | null {
    const mapId = this.playerMap.get(characterId);
    return mapId ? this.getMap(mapId) : null;
  }

  getPlayer(characterId: string): WorldPlayer | undefined {
    const loop = this.getPlayerLoop(characterId);
    return loop?.getPlayer(characterId);
  }

  findPlayerByName(name: string): { readonly mapId: MapId; readonly player: WorldPlayer } | null {
    for (const [mapId, loop] of this.maps.entries()) {
      const found = loop.findPlayerByName(name);
      if (found) return { mapId, player: found };
    }
    return null;
  }

  playerCount(): number {
    return this.playerMap.size;
  }

  getAllPersistPayloads(): CharacterPersistPayload[] {
    const out: CharacterPersistPayload[] = [];
    for (const loop of this.maps.values()) {
      out.push(...loop.getAllPersistPayloads());
    }
    return out;
  }

  getFieldState(mapId: MapId = DEFAULT_MAP_ID): FieldState {
    return this.getMap(mapId).getFieldState();
  }

  buildSnapshot(mapId: MapId, now: number = Date.now()): WorldSnapshot {
    return this.getMap(mapId).buildSnapshot(now);
  }

  addPlayer(
    mapId: MapId,
    userId: string,
    socketId: string,
    selfState: SelfState,
    spawnPos: Vec2,
    now: number = Date.now(),
  ): { readonly mapId: MapId; readonly player: WorldPlayer; readonly selfState: SelfState } {
    const loop = this.getMap(mapId);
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
    readonly payload: CharacterPersistPayload | null;
  } {
    const mapId = this.playerMap.get(characterId) ?? null;
    this.playerMap.delete(characterId);
    if (!mapId) return { mapId: null, payload: null };
    const payload = this.getMap(mapId).removePlayer(characterId);
    return { mapId, payload };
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
      fromMapId,
      toMapId: targetLoop.mapId,
      selfState: nextSelf,
      targetSnapshot: targetLoop.buildSnapshot(now),
      sourceSnapshot: sourceLoop.playerCount() > 0 ? sourceLoop.buildSnapshot(now) : null,
    });

    return { ok: true, data: { mapId: targetLoop.mapId } };
  }

  // --- Delegated Player Intents ---

  setMoveTo(characterId: string, target: Vec2): boolean {
    return this.getPlayerLoop(characterId)?.setMoveTo(characterId, target) ?? false;
  }

  setMoveDir(characterId: string, dir: MoveDirIntent): boolean {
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

  handleChat(characterId: string, rawText: string, now: number = Date.now()): {
    readonly mapId: MapId | null;
    readonly result: ChatResult;
  } {
    const mapId = this.playerMap.get(characterId) ?? null;
    if (!mapId) {
      return {
        mapId: null,
        result: { ok: false, code: 'invalid_intent', message: 'ยังไม่เข้าสู่แผนที่' },
      };
    }
    return { mapId, result: this.getMap(mapId).handleChat(characterId, rawText, now) };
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

  /** GM `/tp` command: teleports a GM directly to any map's spawn point without a portal. */
  gmTeleportPlayer(
    characterId: string,
    targetMapId: MapId,
    now: number = Date.now(),
  ): AckResult<{ mapId: MapId }> {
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
