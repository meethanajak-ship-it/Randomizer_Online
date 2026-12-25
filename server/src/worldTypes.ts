/**
 * Shared internal runtime types for the authoritative 20Hz server simulation.
 * Used across gameLoop, monsterManager, combatManager, lootManager,
 * fieldEventManager, and chaosDiceService.
 */
import type { Rng } from '@game/shared';
import type {
  BossAoeDetonateEvent,
  CastEvent,
  ChaosAffix,
  ChatMessage,
  DamageEvent,
  DerivedStats,
  EntityState,
  Facing,
  FieldState,
  GatherProgressEvent,
  GroundDropKind,
  Hotbar,
  InventoryEntry,
  ItemId,
  JobId,
  LevelUpEvent,
  LifeSkillLevels,
  MapId,
  MonsterId,
  MonsterResist,
  MountId,
  MoveDirIntent,
  MutationType,
  NoticeCode,
  PartyInviteEvent,
  PartyState,
  QuestProgressMap,
  ResourceNodeKind,
  SelfState,
  SkillId,
  SkillLevels,
  SpawnZone,
  Stats,
  Vec2,
  WarpPortalId,
  WorldAnnouncement,
  WorldSnapshot,
} from '@game/shared';
import type { CharacterPersistPayload } from './characterService.js';

export interface ActiveCast {
  readonly skillId: SkillId;
  readonly targetId: string | null;
  readonly startedAt: number;
  readonly endsAt: number;
}

export interface ActiveGather {
  readonly nodeId: string;
  readonly kind: ResourceNodeKind;
  readonly startedAt: number;
  readonly endsAt: number;
}

export interface WorldResourceNode {
  readonly id: string;
  readonly kind: ResourceNodeKind;
  readonly x: number;
  readonly z: number;
  depletedUntil: number | null;
}

export interface WorldMonster {
  readonly id: string;
  readonly monsterId: MonsterId;
  readonly zone: SpawnZone;
  readonly home: Vec2;
  mutation: MutationType;
  resist: MonsterResist;
  x: number;
  z: number;
  facing: Facing;
  state: EntityState;
  hp: number;
  maxHp: number;
  attackDelayMs: number;
  moveSpeed: number;
  scale: number;
  targetId: string | null;
  nextAttackAt: number;
  nextAoeAt: number;
  activeAoeId: string | null;
  wanderTarget: Vec2 | null;
  nextWanderAt: number;
  respawnAt: number | null;
  readonly isAdminSpawn?: boolean;
  readonly noRespawn?: boolean;
}

export interface WorldTelegraph {
  readonly id: string;
  readonly casterId: string;
  readonly skillName: string;
  readonly skillNameTh: string;
  readonly x: number;
  readonly z: number;
  readonly radius: number;
  readonly startedAt: number;
  readonly detonatesAt: number;
}

export interface WorldDrop {
  readonly id: string;
  readonly kind: GroundDropKind;
  readonly itemId: ItemId | null;
  readonly amount: number;
  readonly x: number;
  readonly z: number;
  readonly ownerId: string | null;
  readonly ownerPartyId: string | null;
  readonly ownerUntil: number | null;
  readonly expiresAt: number;
}

export interface WorldPlayer {
  readonly characterId: string;
  readonly userId: string;
  readonly socketId: string;
  readonly name: string;
  job: JobId;
  baseLevel: number;
  jobLevel: number;
  baseExp: number;
  jobExp: number;
  statusPoints: number;
  skillPoints: number;
  skillLevels: SkillLevels;
  questProgress: QuestProgressMap;
  lifeSkills: LifeSkillLevels;
  activeMount: MountId | null;
  isGm: boolean;
  stats: Stats;
  derived: DerivedStats;
  hp: number;
  sp: number;
  gold: number;
  chaosAffix: ChaosAffix | null;
  pendingAffix: ChaosAffix | null;
  inventory: InventoryEntry[];
  hotbar: Hotbar;
  skillCooldowns: Partial<Record<SkillId, number>>;
  x: number;
  z: number;
  facing: Facing;
  state: EntityState;
  moveTarget: Vec2 | null;
  moveDir: MoveDirIntent;
  attackTargetId: string | null;
  pickupTargetId: string | null;
  gatherTargetId: string | null;
  nextAutoAttackAt: number;
  nextItemUseAt: number;
  activeCast: ActiveCast | null;
  activeGather: ActiveGather | null;
  partyId: string | null;
  lastWarpAt: number;
  lastRegenAt: number;
  lastChatAt: number;
}

export type SaveReason =
  | 'interval'
  | 'level_up'
  | 'affix'
  | 'shop'
  | 'skill_up'
  | 'hotbar'
  | 'quest'
  | 'job_advance'
  | 'warp'
  | 'rift'
  | 'gather'
  | 'craft'
  | 'mount'
  | 'trade'
  | 'stall'
  | 'respawn'
  | 'disconnect';

export type ChatResult =
  | { ok: true; message: ChatMessage }
  | { ok: false; code: NoticeCode; message: string };

export interface WorldCallbacks {
  readonly onSnapshot: (mapId: MapId, snapshot: WorldSnapshot) => void;
  readonly onDamage?: (mapId: MapId, event: DamageEvent) => void;
  readonly onCastStart?: (mapId: MapId, event: CastEvent) => void;
  readonly onCastCancel?: (mapId: MapId, casterId: string) => void;
  readonly onGatherStart?: (socketId: string, event: GatherProgressEvent) => void;
  readonly onGatherCancel?: (socketId: string) => void;
  readonly onLevelUp?: (mapId: MapId, event: LevelUpEvent) => void;
  readonly onFieldShift?: (mapId: MapId, field: FieldState) => void;
  readonly onAnnounce?: (mapId: MapId, announcement: WorldAnnouncement) => void;
  readonly onBossAoeDetonate?: (mapId: MapId, event: BossAoeDetonateEvent) => void;
  readonly onPartyUpdate?: (socketId: string, party: PartyState | null) => void;
  readonly onPartyInvite?: (socketId: string, invite: PartyInviteEvent) => void;
  readonly onPlayerWarp?: (player: WorldPlayer, portalId: WarpPortalId) => void;
  readonly onSelfUpdate?: (socketId: string, state: SelfState) => void;
  readonly onNotice?: (socketId: string, code: NoticeCode, message: string) => void;
  readonly onInventoryChanged?: (characterId: string, itemId: ItemId, quantity: number) => void;
  readonly onSaveCharacter?: (payload: CharacterPersistPayload, reason: SaveReason) => void;
}

export interface WorldContext {
  readonly mapId: MapId;
  readonly players: Map<string, WorldPlayer>;
  readonly monsters: Map<string, WorldMonster>;
  readonly drops: Map<string, WorldDrop>;
  readonly telegraphs: Map<string, WorldTelegraph>;
  readonly resourceNodes: Map<string, WorldResourceNode>;
  readonly rng: Rng;
  readonly callbacks: WorldCallbacks;
  getFieldState: () => FieldState;
  recomputeDerived: (player: WorldPlayer) => void;
  toSelfState: (player: WorldPlayer) => SelfState;
  toPersistPayload: (player: WorldPlayer) => CharacterPersistPayload;
  announce: (kind: WorldAnnouncement['kind'], message: string, now?: number) => void;
  getPartyMembersInRange: (player: WorldPlayer, origin: Vec2) => WorldPlayer[];
  onQuestMonsterKilled?: (recipients: readonly WorldPlayer[], monsterId: MonsterId) => void;
}
