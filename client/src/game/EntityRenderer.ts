/**
 * EntityRenderer: owns all 3D visual entities for players, monsters, and
 * ground drops, 100ms snapshot interpolation, Y-axis billboards with BOTH
 * castShadow and receiveShadow (NEVER THREE.Sprite), mutation auras, target ring,
 * hit flashes, and 3D -> 2D screen overlay projection.
 */
import * as THREE from 'three';
import {
  DEFAULT_MAP_ID,
  INTERPOLATION_DELAY_MS,
  ITEMS,
  MONSTERS,
  MUTATIONS,
  NPCS,
  NPC_IDS,
  NPC_INTERACT_RANGE,
  WARP_PORTALS,
  WARP_PORTAL_IDS,
  clamp,
} from '@game/shared';
import type {
  EntityState,
  Facing,
  GroundDropKind,
  GroundDropSnapshot,
  ItemId,
  JobId,
  MapId,
  MonsterId,
  MonsterResist,
  MonsterSnapshot,
  MountId,
  MutationType,
  NpcId,
  PlayerSnapshot,
  ResourceNodeKind,
  ResourceNodeSnapshot,
  SkillId,
  WarpPortalId,
  WorldSnapshot,
} from '@game/shared';
import type { JobSpriteFrame, MonsterSpriteFrame, SpriteFactory } from './SpriteFactory';

export interface ProjectedPlayer {
  readonly id: string;
  readonly name: string;
  readonly job: JobId;
  readonly baseLevel: number;
  readonly hp: number;
  readonly maxHp: number;
  readonly sp: number;
  readonly maxSp: number;
  readonly state: EntityState;
  readonly castingSkill: SkillId | null;
  readonly castEndsAt: number | null;
  readonly partyId: string | null;
  readonly isGm: boolean;
  readonly screenX: number;
  readonly screenY: number;
  readonly visible: boolean;
}

export interface ProjectedMonster {
  readonly id: string;
  readonly monsterId: MonsterId;
  readonly mutation: MutationType;
  readonly resist: MonsterResist;
  readonly hp: number;
  readonly maxHp: number;
  readonly screenX: number;
  readonly screenY: number;
  readonly visible: boolean;
}

export interface ProjectedDrop {
  readonly id: string;
  readonly kind: GroundDropKind;
  readonly itemId: ItemId | null;
  readonly amount: number;
  readonly screenX: number;
  readonly screenY: number;
  readonly visible: boolean;
}

export interface ProjectedNpc {
  readonly id: NpcId;
  readonly name: string;
  readonly nameTh: string;
  readonly screenX: number;
  readonly screenY: number;
  readonly visible: boolean;
}

export interface ProjectedPortal {
  readonly id: WarpPortalId;
  readonly label: string;
  readonly labelTh: string;
  readonly color: string;
  readonly screenX: number;
  readonly screenY: number;
  readonly visible: boolean;
}

export interface ProjectedResourceNode {
  readonly id: string;
  readonly kind: ResourceNodeKind;
  readonly depleted: boolean;
  readonly screenX: number;
  readonly screenY: number;
  readonly visible: boolean;
}

export interface ScreenPoint {
  readonly screenX: number;
  readonly screenY: number;
  readonly visible: boolean;
}

interface TimedSnapshot {
  readonly receivedAt: number;
  readonly snapshot: WorldSnapshot;
}

interface PlayerVisual {
  readonly id: string;
  job: JobId;
  renderedJob: JobId;
  name: string;
  baseLevel: number;
  hp: number;
  maxHp: number;
  sp: number;
  maxSp: number;
  state: EntityState;
  castingSkill: SkillId | null;
  castEndsAt: number | null;
  partyId: string | null;
  isGm: boolean;
  weapon: ItemId | null;
  offHand: ItemId | null;
  head: ItemId | null;
  armor: ItemId | null;
  mountId: MountId | null;
  maxUpgrade: number;
  readonly mesh: THREE.Mesh<THREE.PlaneGeometry, THREE.MeshStandardMaterial>;
  readonly mountMesh: THREE.Mesh<THREE.PlaneGeometry, THREE.MeshStandardMaterial>;
  readonly upgradeRing: THREE.Mesh<THREE.RingGeometry, THREE.MeshBasicMaterial>;
  readonly blobShadow: THREE.Mesh<THREE.CircleGeometry, THREE.MeshBasicMaterial>;
  emissiveTex: THREE.Texture;
  currentFrame: JobSpriteFrame;
  walkPhase: number;
  dustCooldown: number;
  facing: Facing;
  flashTimer: number;
  readonly flashColor: THREE.Color;
}

interface NpcVisual {
  readonly id: NpcId;
  readonly name: string;
  readonly nameTh: string;
  readonly x: number;
  readonly z: number;
  readonly mesh: THREE.Mesh<THREE.PlaneGeometry, THREE.MeshStandardMaterial>;
  readonly ring: THREE.Mesh<THREE.RingGeometry, THREE.MeshBasicMaterial>;
  readonly blobShadow: THREE.Mesh<THREE.CircleGeometry, THREE.MeshBasicMaterial>;
}

interface PortalPickVisual {
  readonly id: WarpPortalId;
  readonly label: string;
  readonly labelTh: string;
  readonly color: string;
  readonly x: number;
  readonly z: number;
  readonly radius: number;
  readonly hitbox: THREE.Mesh<THREE.CylinderGeometry, THREE.MeshBasicMaterial>;
}

interface MonsterVisual {
  readonly id: string;
  readonly monsterId: MonsterId;
  mutation: MutationType;
  resist: MonsterResist;
  hp: number;
  maxHp: number;
  scale: number;
  readonly mesh: THREE.Mesh<THREE.PlaneGeometry, THREE.MeshStandardMaterial>;
  readonly auraRing: THREE.Mesh<THREE.RingGeometry, THREE.MeshBasicMaterial> | null;
  readonly blobShadow: THREE.Mesh<THREE.CircleGeometry, THREE.MeshBasicMaterial>;
  emissiveTex: THREE.Texture;
  currentFrame: MonsterSpriteFrame;
  animPhase: number;
  facing: Facing;
  flashTimer: number;
  readonly flashColor: THREE.Color;
  readonly baseEmissive: THREE.Color;
  readonly baseEmissiveIntensity: number;
}

interface DropVisual {
  readonly id: string;
  readonly kind: GroundDropKind;
  readonly itemId: ItemId | null;
  readonly amount: number;
  readonly x: number;
  readonly z: number;
  readonly mesh: THREE.Mesh<THREE.BufferGeometry, THREE.MeshStandardMaterial>;
  readonly ring: THREE.Mesh<THREE.RingGeometry, THREE.MeshBasicMaterial>;
  readonly phase: number;
}

interface ResourceNodeVisual {
  readonly id: string;
  readonly kind: ResourceNodeKind;
  readonly x: number;
  readonly z: number;
  depleted: boolean;
  readonly mesh: THREE.Mesh<THREE.PlaneGeometry, THREE.MeshStandardMaterial>;
}

const CHARACTER_SIZE = 1.65;
const HEAD_OVERLAY_HEIGHT = 2.05;
const MAX_SNAPSHOT_BUFFER = 24;
const WHITE_COLOR = new THREE.Color('#ffffff');

function dropAccentColor(kind: GroundDropKind, itemId: ItemId | null): string {
  if (kind === 'gold') return '#ffd84a';
  if (itemId === 'chaos_dice') return '#e879f9';
  if (itemId !== null) {
    const cat = ITEMS[itemId].category;
    if (cat === 'equipment') return '#38f6ff';
    if (cat === 'consumable') return '#fb7185';
  }
  return '#34d399';
}

function createBlobShadowTexture(): THREE.CanvasTexture {
  const size = 64;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const grad = ctx.createRadialGradient(size / 2, size / 2, 4, size / 2, size / 2, size / 2);
    grad.addColorStop(0, 'rgba(6, 8, 16, 0.62)');
    grad.addColorStop(0.58, 'rgba(6, 8, 16, 0.34)');
    grad.addColorStop(1, 'rgba(6, 8, 16, 0.0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, size, size);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

export class EntityRenderer {
  private readonly scene: THREE.Scene;
  private readonly sprites: SpriteFactory;
  private readonly localCharacterId: string;

  private readonly sharedCharGeo = new THREE.PlaneGeometry(CHARACTER_SIZE, CHARACTER_SIZE);
  private readonly sharedMountGeo = new THREE.PlaneGeometry(1.9, 1.55);
  private readonly sharedResourceGeo = new THREE.PlaneGeometry(1.9, 1.9);
  private readonly sharedMonsterGeo = new THREE.PlaneGeometry(1.35, 1.35);
  private readonly sharedAuraGeo = new THREE.RingGeometry(0.45, 0.65, 24);
  private readonly sharedBlobShadowGeo = new THREE.CircleGeometry(0.68, 20);
  private readonly sharedBlobShadowTex = createBlobShadowTexture();
  private readonly sharedBlobShadowMat = new THREE.MeshBasicMaterial({
    map: this.sharedBlobShadowTex,
    transparent: true,
    opacity: 0.9,
    depthWrite: false,
  });
  private readonly sharedGoldGeo = new THREE.OctahedronGeometry(0.28, 0);
  private readonly sharedItemGeo = new THREE.BoxGeometry(0.42, 0.42, 0.42);
  private readonly sharedDropRingGeo = new THREE.RingGeometry(0.26, 0.42, 18);
  private readonly sharedPortalHitGeo = new THREE.CylinderGeometry(1.9, 1.9, 3.8, 12);

  private readonly targetMarker: THREE.Mesh<THREE.RingGeometry, THREE.MeshBasicMaterial>;
  private readonly playerVisuals = new Map<string, PlayerVisual>();
  private readonly monsterVisuals = new Map<string, MonsterVisual>();
  private readonly dropVisuals = new Map<string, DropVisual>();
  private readonly resourceVisuals = new Map<string, ResourceNodeVisual>();
  private readonly npcVisuals = new Map<NpcId, NpcVisual>();
  private readonly portalVisuals = new Map<WarpPortalId, PortalPickVisual>();
  private readonly snapshotBuffer: TimedSnapshot[] = [];

  private currentMapId: MapId = DEFAULT_MAP_ID;
  private selectedMonsterId: string | null = null;
  private onFootstep: ((x: number, z: number) => void) | null = null;
  private readonly projectionScratch = new THREE.Vector3();

  constructor(
    scene: THREE.Scene,
    sprites: SpriteFactory,
    localCharacterId: string,
    initialMapId: MapId = DEFAULT_MAP_ID,
  ) {
    this.scene = scene;
    this.sprites = sprites;
    this.localCharacterId = localCharacterId;
    this.currentMapId = initialMapId;

    const targetGeo = new THREE.RingGeometry(0.55, 0.72, 24);
    const targetMat = new THREE.MeshBasicMaterial({
      color: '#ff3b5c',
      side: THREE.DoubleSide,
      transparent: true,
      opacity: 0.85,
      depthWrite: false,
    });
    this.targetMarker = new THREE.Mesh(targetGeo, targetMat);
    this.targetMarker.rotation.x = -Math.PI / 2;
    this.targetMarker.position.y = 0.07;
    this.targetMarker.visible = false;
    this.scene.add(this.targetMarker);

    this.populateStaticMapMarkers(initialMapId);
  }

  private clearStaticMapMarkers(): void {
    for (const npc of this.npcVisuals.values()) {
      this.scene.remove(npc.mesh, npc.ring, npc.blobShadow);
      npc.mesh.material.dispose();
      npc.ring.material.dispose();
    }
    this.npcVisuals.clear();

    for (const portal of this.portalVisuals.values()) {
      this.scene.remove(portal.hitbox);
      portal.hitbox.material.dispose();
    }
    this.portalVisuals.clear();
  }

  private populateStaticMapMarkers(mapId: MapId): void {
    this.clearStaticMapMarkers();

    for (const npcId of NPC_IDS) {
      const npc = NPCS[npcId];
      if (npc.mapId !== mapId) continue;
      const tex = this.sprites.getNpcTexture(npcId);
      const mat = new THREE.MeshStandardMaterial({
        map: tex,
        emissive: new THREE.Color('#ffffff'),
        emissiveMap: tex,
        emissiveIntensity: 0.28,
        alphaTest: 0.5,
        transparent: false,
        side: THREE.DoubleSide,
        roughness: 0.85,
        metalness: 0.05,
      });
      const mesh = new THREE.Mesh(this.sharedCharGeo, mat);
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      mesh.position.set(npc.x, CHARACTER_SIZE / 2, npc.z);
      mesh.userData['npcId'] = npc.id;
      this.scene.add(mesh);

      const ringMat = new THREE.MeshBasicMaterial({
        color: '#fbbf24',
        side: THREE.DoubleSide,
        transparent: true,
        opacity: 0.72,
        depthWrite: false,
      });
      const ring = new THREE.Mesh(this.sharedAuraGeo, ringMat);
      ring.rotation.x = -Math.PI / 2;
      ring.position.set(npc.x, 0.06, npc.z);
      ring.scale.set(1.25, 1.25, 1);
      ring.userData['npcId'] = npc.id;
      this.scene.add(ring);

      const npcBlob = new THREE.Mesh(this.sharedBlobShadowGeo, this.sharedBlobShadowMat);
      npcBlob.rotation.x = -Math.PI / 2;
      npcBlob.position.set(npc.x, 0.03, npc.z);
      this.scene.add(npcBlob);

      this.npcVisuals.set(npc.id, {
        id: npc.id,
        name: npc.name,
        nameTh: npc.nameTh,
        x: npc.x,
        z: npc.z,
        mesh,
        ring,
        blobShadow: npcBlob,
      });
    }

    for (const portalId of WARP_PORTAL_IDS) {
      const portal = WARP_PORTALS[portalId];
      if (portal.fromMapId !== mapId) continue;
      const hitMat = new THREE.MeshBasicMaterial({
        transparent: true,
        opacity: 0,
        depthWrite: false,
      });
      const hitbox = new THREE.Mesh(this.sharedPortalHitGeo, hitMat);
      hitbox.position.set(portal.x, 1.9, portal.z);
      hitbox.userData['portalId'] = portal.id;
      this.scene.add(hitbox);

      this.portalVisuals.set(portal.id, {
        id: portal.id,
        label: portal.label,
        labelTh: portal.labelTh,
        color: portal.color,
        x: portal.x,
        z: portal.z,
        radius: portal.radius,
        hitbox,
      });
    }
  }

  setMap(mapId: MapId): void {
    if (mapId === this.currentMapId) return;
    this.currentMapId = mapId;
    this.snapshotBuffer.length = 0;
    this.selectedMonsterId = null;
    this.targetMarker.visible = false;
    this.removeStaleVisuals(new Set(), new Set(), new Set(), new Set());
    this.populateStaticMapMarkers(mapId);
  }

  pushSnapshot(snapshot: WorldSnapshot): void {
    this.snapshotBuffer.push({ receivedAt: performance.now(), snapshot });
    if (this.snapshotBuffer.length > MAX_SNAPSHOT_BUFFER) {
      this.snapshotBuffer.shift();
    }
  }

  setSelectedMonster(monsterId: string | null): void {
    this.selectedMonsterId = monsterId;
    if (!monsterId) {
      this.targetMarker.visible = false;
    }
  }

  getDropPickTargets(): THREE.Object3D[] {
    const targets: THREE.Object3D[] = [];
    for (const drop of this.dropVisuals.values()) {
      targets.push(drop.mesh, drop.ring);
    }
    return targets;
  }

  getMonsterPickTargets(): THREE.Object3D[] {
    const targets: THREE.Object3D[] = [];
    for (const monster of this.monsterVisuals.values()) {
      targets.push(monster.mesh);
    }
    return targets;
  }

  getNpcPickTargets(): THREE.Object3D[] {
    const targets: THREE.Object3D[] = [];
    for (const npc of this.npcVisuals.values()) {
      targets.push(npc.mesh, npc.ring);
    }
    return targets;
  }

  getPortalPickTargets(): THREE.Object3D[] {
    const targets: THREE.Object3D[] = [];
    for (const portal of this.portalVisuals.values()) {
      targets.push(portal.hitbox);
    }
    return targets;
  }

  getResourcePickTargets(): THREE.Object3D[] {
    const targets: THREE.Object3D[] = [];
    for (const node of this.resourceVisuals.values()) {
      if (!node.depleted) {
        targets.push(node.mesh);
      }
    }
    return targets;
  }

  getNearbyPortalId(fallbackX: number, fallbackZ: number): WarpPortalId | null {
    const localPlayer = this.playerVisuals.get(this.localCharacterId);
    const originX = localPlayer ? localPlayer.mesh.position.x : fallbackX;
    const originZ = localPlayer ? localPlayer.mesh.position.z : fallbackZ;

    let bestDist = 5.5;
    let bestId: WarpPortalId | null = null;
    for (const portal of this.portalVisuals.values()) {
      const d = Math.hypot(portal.x - originX, portal.z - originZ);
      if (d <= bestDist) {
        bestDist = d;
        bestId = portal.id;
      }
    }
    return bestId;
  }

  getNearbyNpcId(fallbackX: number, fallbackZ: number): NpcId | null {
    const localPlayer = this.playerVisuals.get(this.localCharacterId);
    const originX = localPlayer ? localPlayer.mesh.position.x : fallbackX;
    const originZ = localPlayer ? localPlayer.mesh.position.z : fallbackZ;

    let bestDist = NPC_INTERACT_RANGE;
    let bestId: NpcId | null = null;
    for (const npc of this.npcVisuals.values()) {
      const d = Math.hypot(npc.x - originX, npc.z - originZ);
      if (d <= bestDist) {
        bestDist = d;
        bestId = npc.id;
      }
    }
    return bestId;
  }

  getNearestDropId(fallbackX: number, fallbackZ: number, maxRange = 8): string | null {
    const localPlayer = this.playerVisuals.get(this.localCharacterId);
    const originX = localPlayer ? localPlayer.mesh.position.x : fallbackX;
    const originZ = localPlayer ? localPlayer.mesh.position.z : fallbackZ;

    let bestDist = maxRange;
    let bestId: string | null = null;
    for (const drop of this.dropVisuals.values()) {
      const dist = Math.hypot(drop.x - originX, drop.z - originZ);
      if (dist <= bestDist) {
        bestDist = dist;
        bestId = drop.id;
      }
    }
    return bestId;
  }

  getEntityPosition(id: string): { readonly x: number; readonly z: number } | null {
    const player = this.playerVisuals.get(id);
    if (player) {
      return { x: player.mesh.position.x, z: player.mesh.position.z };
    }
    const monster = this.monsterVisuals.get(id);
    if (monster) {
      return { x: monster.mesh.position.x, z: monster.mesh.position.z };
    }
    return null;
  }

  setOnFootstep(cb: ((x: number, z: number) => void) | null): void {
    this.onFootstep = cb;
  }

  triggerHitFlash(targetId: string, kind: 'damage' | 'crit' | 'heal'): void {
    const colorHex = kind === 'heal' ? '#34d399' : kind === 'crit' ? '#fff7d6' : '#ffffff';
    const player = this.playerVisuals.get(targetId);
    if (player) {
      player.flashTimer = kind === 'heal' ? 0.14 : 0.07;
      player.flashColor.set(colorHex);
      return;
    }
    const monster = this.monsterVisuals.get(targetId);
    if (monster) {
      monster.flashTimer = 0.07;
      monster.flashColor.set(kind === 'crit' ? '#fff7d6' : '#ffffff');
    }
  }

  projectWorldPoint(
    camera: THREE.Camera,
    width: number,
    height: number,
    x: number,
    y: number,
    z: number,
  ): ScreenPoint {
    if (width <= 0 || height <= 0) {
      return { screenX: 0, screenY: 0, visible: false };
    }
    this.projectionScratch.set(x, y, z).project(camera);
    const visible =
      this.projectionScratch.z >= -1 &&
      this.projectionScratch.z <= 1 &&
      this.projectionScratch.x >= -1.2 &&
      this.projectionScratch.x <= 1.2 &&
      this.projectionScratch.y >= -1.2 &&
      this.projectionScratch.y <= 1.2;

    return {
      screenX: (this.projectionScratch.x * 0.5 + 0.5) * width,
      screenY: (-this.projectionScratch.y * 0.5 + 0.5) * height,
      visible,
    };
  }

  projectAll(
    camera: THREE.Camera,
    width: number,
    height: number,
  ): {
    players: ProjectedPlayer[];
    monsters: ProjectedMonster[];
    drops: ProjectedDrop[];
    npcs: ProjectedNpc[];
    portals: ProjectedPortal[];
    resourceNodes: ProjectedResourceNode[];
  } {
    const players: ProjectedPlayer[] = [];
    for (const visual of this.playerVisuals.values()) {
      const pt = this.projectWorldPoint(
        camera,
        width,
        height,
        visual.mesh.position.x,
        HEAD_OVERLAY_HEIGHT,
        visual.mesh.position.z,
      );
      players.push({
        id: visual.id,
        name: visual.name,
        job: visual.job,
        baseLevel: visual.baseLevel,
        hp: visual.hp,
        maxHp: visual.maxHp,
        sp: visual.sp,
        maxSp: visual.maxSp,
        state: visual.state,
        castingSkill: visual.castingSkill,
        castEndsAt: visual.castEndsAt,
        partyId: visual.partyId,
        isGm: visual.isGm,
        screenX: pt.screenX,
        screenY: pt.screenY,
        visible: pt.visible,
      });
    }

    const monsters: ProjectedMonster[] = [];
    for (const visual of this.monsterVisuals.values()) {
      const headY = 1.35 * visual.scale + 0.35;
      const pt = this.projectWorldPoint(
        camera,
        width,
        height,
        visual.mesh.position.x,
        headY,
        visual.mesh.position.z,
      );
      monsters.push({
        id: visual.id,
        monsterId: visual.monsterId,
        mutation: visual.mutation,
        resist: visual.resist,
        hp: visual.hp,
        maxHp: visual.maxHp,
        screenX: pt.screenX,
        screenY: pt.screenY,
        visible: pt.visible,
      });
    }

    const drops: ProjectedDrop[] = [];
    for (const visual of this.dropVisuals.values()) {
      const pt = this.projectWorldPoint(camera, width, height, visual.x, 0.95, visual.z);
      drops.push({
        id: visual.id,
        kind: visual.kind,
        itemId: visual.itemId,
        amount: visual.amount,
        screenX: pt.screenX,
        screenY: pt.screenY,
        visible: pt.visible,
      });
    }

    const npcs: ProjectedNpc[] = [];
    for (const npc of this.npcVisuals.values()) {
      const pt = this.projectWorldPoint(camera, width, height, npc.x, HEAD_OVERLAY_HEIGHT, npc.z);
      npcs.push({
        id: npc.id,
        name: npc.name,
        nameTh: npc.nameTh,
        screenX: pt.screenX,
        screenY: pt.screenY,
        visible: pt.visible,
      });
    }

    const portals: ProjectedPortal[] = [];
    for (const portal of this.portalVisuals.values()) {
      const pt = this.projectWorldPoint(camera, width, height, portal.x, 4.15, portal.z);
      portals.push({
        id: portal.id,
        label: portal.label,
        labelTh: portal.labelTh,
        color: portal.color,
        screenX: pt.screenX,
        screenY: pt.screenY,
        visible: pt.visible,
      });
    }

    const resourceNodes: ProjectedResourceNode[] = [];
    for (const node of this.resourceVisuals.values()) {
      const pt = this.projectWorldPoint(camera, width, height, node.x, 2.05, node.z);
      resourceNodes.push({
        id: node.id,
        kind: node.kind,
        depleted: node.depleted,
        screenX: pt.screenX,
        screenY: pt.screenY,
        visible: pt.visible,
      });
    }

    return { players, monsters, drops, npcs, portals, resourceNodes };
  }

  private ensurePlayerVisual(player: PlayerSnapshot): PlayerVisual {
    const existing = this.playerVisuals.get(player.id);
    if (existing) {
      existing.name = player.name;
      existing.job = player.job;
      existing.baseLevel = player.baseLevel;
      existing.hp = player.hp;
      existing.maxHp = player.maxHp;
      existing.sp = player.sp;
      existing.maxSp = player.maxSp;
      existing.state = player.state;
      existing.castingSkill = player.castingSkill;
      existing.castEndsAt = player.castEndsAt;
      existing.partyId = player.partyId ?? null;
      existing.isGm = player.isGm === true;
      return existing;
    }

    const initialTex = this.sprites.getEquippedJobTexture(
      player.job,
      'idle',
      player.equippedVisuals?.weapon ?? null,
      player.equippedVisuals?.offHand ?? null,
      player.equippedVisuals?.head ?? null,
      player.equippedVisuals?.armor ?? null,
    );
    const initialEmissiveTex = this.sprites.getJobEmissiveTexture(player.job, 'idle');
    const material = new THREE.MeshStandardMaterial({
      map: initialTex,
      emissive: new THREE.Color('#ffffff'),
      emissiveMap: initialEmissiveTex,
      emissiveIntensity: 1.25,
      alphaTest: 0.5,
      transparent: false,
      side: THREE.DoubleSide,
      roughness: 0.85,
      metalness: 0.05,
    });

    const mesh = new THREE.Mesh(this.sharedCharGeo, material);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    mesh.position.set(player.x, CHARACTER_SIZE / 2, player.z);
    this.scene.add(mesh);

    const mountTex = this.sprites.getMountTexture('forest_steed');
    const mountMat = new THREE.MeshStandardMaterial({
      map: mountTex,
      emissive: new THREE.Color('#ffffff'),
      emissiveMap: mountTex,
      emissiveIntensity: 0.25,
      alphaTest: 0.5,
      transparent: false,
      side: THREE.DoubleSide,
      roughness: 0.85,
      metalness: 0.05,
    });
    const mountMesh = new THREE.Mesh(this.sharedMountGeo, mountMat);
    mountMesh.castShadow = true;
    mountMesh.receiveShadow = true;
    mountMesh.visible = false;
    mountMesh.position.set(player.x, 0.78, player.z);
    this.scene.add(mountMesh);

    const upgradeRingMat = new THREE.MeshBasicMaterial({
      color: '#38f6ff',
      side: THREE.DoubleSide,
      transparent: true,
      opacity: 0.8,
      depthWrite: false,
    });
    const upgradeRing = new THREE.Mesh(this.sharedAuraGeo, upgradeRingMat);
    upgradeRing.rotation.x = -Math.PI / 2;
    upgradeRing.position.set(player.x, 0.055, player.z);
    upgradeRing.visible = false;
    this.scene.add(upgradeRing);

    const blobShadow = new THREE.Mesh(this.sharedBlobShadowGeo, this.sharedBlobShadowMat);
    blobShadow.rotation.x = -Math.PI / 2;
    blobShadow.position.set(player.x, 0.03, player.z);
    this.scene.add(blobShadow);

    const visual: PlayerVisual = {
      id: player.id,
      job: player.job,
      renderedJob: player.job,
      name: player.name,
      baseLevel: player.baseLevel,
      hp: player.hp,
      maxHp: player.maxHp,
      sp: player.sp,
      maxSp: player.maxSp,
      state: player.state,
      castingSkill: player.castingSkill,
      castEndsAt: player.castEndsAt,
      partyId: player.partyId ?? null,
      isGm: player.isGm === true,
      weapon: player.equippedVisuals?.weapon ?? null,
      offHand: player.equippedVisuals?.offHand ?? null,
      head: player.equippedVisuals?.head ?? null,
      armor: player.equippedVisuals?.armor ?? null,
      mountId: null,
      maxUpgrade: player.equippedVisuals?.maxUpgrade ?? 0,
      mesh,
      mountMesh,
      upgradeRing,
      blobShadow,
      emissiveTex: initialEmissiveTex,
      currentFrame: 'idle',
      walkPhase: 0,
      dustCooldown: 0,
      facing: player.facing,
      flashTimer: 0,
      flashColor: new THREE.Color('#ffffff'),
    };
    this.playerVisuals.set(player.id, visual);
    return visual;
  }

  private ensureMonsterVisual(monster: MonsterSnapshot): MonsterVisual {
    const existing = this.monsterVisuals.get(monster.id);
    if (existing && existing.mutation === monster.mutation) {
      existing.hp = monster.hp;
      existing.maxHp = monster.maxHp;
      existing.resist = monster.resist;
      existing.scale = monster.scale;
      return existing;
    }

    if (existing) {
      this.disposeMonsterVisual(existing);
      this.monsterVisuals.delete(monster.id);
    }

    const mutDef = MUTATIONS[monster.mutation];
    const isMutated = monster.mutation !== 'none';
    const initialTex = this.sprites.getMonsterTexture(monster.monsterId, 'idle');
    const initialEmissiveTex = this.sprites.getMonsterEmissiveTexture(monster.monsterId, 'idle');
    const tintColor = new THREE.Color(mutDef.tint);
    const monDef = MONSTERS[monster.monsterId];
    const isWorldBoss = monDef.tier === 'boss';
    const isGlowingMob = isMutated || isWorldBoss || monster.monsterId === 'mecha_wolf';

    const material = new THREE.MeshStandardMaterial({
      map: initialTex,
      color: tintColor,
      emissive: isMutated ? tintColor.clone() : WHITE_COLOR.clone(),
      emissiveMap: isMutated ? initialTex : initialEmissiveTex,
      emissiveIntensity: isMutated ? 0.65 : isGlowingMob ? 1.55 : 1.15,
      alphaTest: 0.5,
      transparent: false,
      side: THREE.DoubleSide,
      roughness: 0.82,
      metalness: 0.05,
    });

    const mesh = new THREE.Mesh(this.sharedMonsterGeo, material);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    mesh.userData['monsterId'] = monster.id;
    const height = 1.35 * monster.scale;
    mesh.position.set(monster.x, height / 2, monster.z);
    this.scene.add(mesh);

    const blobShadow = new THREE.Mesh(this.sharedBlobShadowGeo, this.sharedBlobShadowMat);
    blobShadow.rotation.x = -Math.PI / 2;
    blobShadow.position.set(monster.x, 0.03, monster.z);
    blobShadow.scale.set(monster.scale * 0.9, monster.scale * 0.9, 1);
    this.scene.add(blobShadow);

    let auraRing: THREE.Mesh<THREE.RingGeometry, THREE.MeshBasicMaterial> | null = null;
    if (isMutated || isWorldBoss) {
      const auraMat = new THREE.MeshBasicMaterial({
        color: isMutated ? mutDef.tint : '#f43f5e',
        side: THREE.DoubleSide,
        transparent: true,
        opacity: isWorldBoss ? 0.85 : 0.72,
        depthWrite: false,
      });
      auraRing = new THREE.Mesh(this.sharedAuraGeo, auraMat);
      auraRing.rotation.x = -Math.PI / 2;
      auraRing.position.set(monster.x, 0.05, monster.z);
      auraRing.scale.set(monster.scale, monster.scale, 1);
      this.scene.add(auraRing);
    }

    const visual: MonsterVisual = {
      id: monster.id,
      monsterId: monster.monsterId,
      mutation: monster.mutation,
      resist: monster.resist,
      hp: monster.hp,
      maxHp: monster.maxHp,
      scale: monster.scale,
      mesh,
      auraRing,
      blobShadow,
      emissiveTex: isMutated ? initialTex : initialEmissiveTex,
      currentFrame: 'idle',
      animPhase: 0,
      facing: monster.facing,
      flashTimer: 0,
      flashColor: new THREE.Color('#ffffff'),
      baseEmissive: isMutated ? tintColor.clone() : WHITE_COLOR.clone(),
      baseEmissiveIntensity: isMutated ? 0.65 : isGlowingMob ? 1.55 : 1.15,
    };
    this.monsterVisuals.set(monster.id, visual);
    return visual;
  }

  private ensureDropVisual(drop: GroundDropSnapshot): DropVisual {
    const existing = this.dropVisuals.get(drop.id);
    if (existing) return existing;

    const accent = dropAccentColor(drop.kind, drop.itemId);
    const geo = drop.kind === 'gold' ? this.sharedGoldGeo : this.sharedItemGeo;
    const mat = new THREE.MeshStandardMaterial({
      color: accent,
      emissive: new THREE.Color(accent),
      emissiveIntensity: drop.itemId === 'chaos_dice' || drop.kind === 'gold' ? 1.15 : 0.75,
      roughness: 0.25,
      metalness: 0.4,
      flatShading: true,
    });
    const mesh = new THREE.Mesh(geo, mat);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    mesh.position.set(drop.x, 0.38, drop.z);
    mesh.userData['dropId'] = drop.id;
    this.scene.add(mesh);

    const ringMat = new THREE.MeshBasicMaterial({
      color: accent,
      side: THREE.DoubleSide,
      transparent: true,
      opacity: 0.7,
      depthWrite: false,
    });
    const ring = new THREE.Mesh(this.sharedDropRingGeo, ringMat);
    ring.rotation.x = -Math.PI / 2;
    ring.position.set(drop.x, 0.06, drop.z);
    ring.userData['dropId'] = drop.id;
    this.scene.add(ring);

    const visual: DropVisual = {
      id: drop.id,
      kind: drop.kind,
      itemId: drop.itemId,
      amount: drop.amount,
      x: drop.x,
      z: drop.z,
      mesh,
      ring,
      phase: (drop.x * 1.7 + drop.z * 2.3) % (Math.PI * 2),
    };
    this.dropVisuals.set(drop.id, visual);
    return visual;
  }

  private disposeMonsterVisual(visual: MonsterVisual): void {
    this.scene.remove(visual.mesh, visual.blobShadow);
    visual.mesh.material.dispose();
    if (visual.auraRing) {
      this.scene.remove(visual.auraRing);
      visual.auraRing.material.dispose();
    }
  }

  private disposeDropVisual(visual: DropVisual): void {
    this.scene.remove(visual.mesh, visual.ring);
    visual.mesh.material.dispose();
    visual.ring.material.dispose();
  }

  private ensureResourceVisual(node: ResourceNodeSnapshot): ResourceNodeVisual {
    const depleted = node.depletedUntil !== null;
    const existing = this.resourceVisuals.get(node.id);
    if (existing) {
      if (existing.depleted !== depleted) {
        existing.depleted = depleted;
        const tex = this.sprites.getResourceNodeTexture(node.kind, depleted);
        existing.mesh.material.map = tex;
        existing.mesh.material.emissiveMap = tex;
        existing.mesh.material.needsUpdate = true;
      }
      return existing;
    }

    const tex = this.sprites.getResourceNodeTexture(node.kind, depleted);
    const mat = new THREE.MeshStandardMaterial({
      map: tex,
      emissive: new THREE.Color('#ffffff'),
      emissiveMap: tex,
      emissiveIntensity: 0.2,
      alphaTest: 0.5,
      transparent: false,
      side: THREE.DoubleSide,
      roughness: 0.85,
      metalness: 0.05,
    });
    const mesh = new THREE.Mesh(this.sharedResourceGeo, mat);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    mesh.position.set(node.x, 0.95, node.z);
    mesh.userData['resourceNodeId'] = node.id;
    this.scene.add(mesh);

    const visual: ResourceNodeVisual = {
      id: node.id,
      kind: node.kind,
      x: node.x,
      z: node.z,
      depleted,
      mesh,
    };
    this.resourceVisuals.set(node.id, visual);
    return visual;
  }

  private removeStaleVisuals(
    activePlayers: ReadonlySet<string>,
    activeMonsters: ReadonlySet<string>,
    activeDrops: ReadonlySet<string>,
    activeResources: ReadonlySet<string>,
  ): void {
    for (const [id, visual] of this.playerVisuals.entries()) {
      if (!activePlayers.has(id)) {
        this.scene.remove(visual.mesh, visual.mountMesh, visual.upgradeRing, visual.blobShadow);
        visual.mesh.material.dispose();
        visual.mountMesh.material.dispose();
        visual.upgradeRing.material.dispose();
        this.playerVisuals.delete(id);
      }
    }

    for (const [id, visual] of this.monsterVisuals.entries()) {
      if (!activeMonsters.has(id)) {
        this.disposeMonsterVisual(visual);
        this.monsterVisuals.delete(id);
        if (this.selectedMonsterId === id) {
          this.selectedMonsterId = null;
          this.targetMarker.visible = false;
        }
      }
    }

    for (const [id, visual] of this.dropVisuals.entries()) {
      if (!activeDrops.has(id)) {
        this.disposeDropVisual(visual);
        this.dropVisuals.delete(id);
      }
    }

    for (const [id, visual] of this.resourceVisuals.entries()) {
      if (!activeResources.has(id)) {
        this.scene.remove(visual.mesh);
        visual.mesh.material.dispose();
        this.resourceVisuals.delete(id);
      }
    }
  }

  /**
   * Interpolates all entities at 60 FPS and returns the local player's position
   * (if present) so the camera can track it smoothly.
   */
  update(
    nowMs: number,
    dt: number,
    elapsedSec: number,
    cameraYaw: number,
  ): { x: number; z: number } | null {
    if (this.snapshotBuffer.length === 0) return null;

    const renderTime = nowMs - INTERPOLATION_DELAY_MS;
    let older = this.snapshotBuffer[0];
    let newer = this.snapshotBuffer[this.snapshotBuffer.length - 1];

    for (let i = 0; i < this.snapshotBuffer.length - 1; i += 1) {
      const a = this.snapshotBuffer[i];
      const b = this.snapshotBuffer[i + 1];
      if (a && b && a.receivedAt <= renderTime && renderTime <= b.receivedAt) {
        older = a;
        newer = b;
        break;
      }
    }

    if (!older || !newer) return null;

    const span = newer.receivedAt - older.receivedAt;
    const alpha = span > 0 ? clamp((renderTime - older.receivedAt) / span, 0, 1) : 1;

    const olderPlayers = new Map<string, PlayerSnapshot>();
    for (const p of older.snapshot.players) olderPlayers.set(p.id, p);

    const olderMonsters = new Map<string, MonsterSnapshot>();
    for (const m of older.snapshot.monsters) olderMonsters.set(m.id, m);

    const activePlayerIds = new Set<string>();
    const activeMonsterIds = new Set<string>();
    const activeDropIds = new Set<string>();
    const activeResourceIds = new Set<string>();
    let localPos: { x: number; z: number } | null = null;

    // Players
    for (const targetPlayer of newer.snapshot.players) {
      activePlayerIds.add(targetPlayer.id);
      const visual = this.ensurePlayerVisual(targetPlayer);
      const prev = olderPlayers.get(targetPlayer.id);

      const x = prev ? THREE.MathUtils.lerp(prev.x, targetPlayer.x, alpha) : targetPlayer.x;
      const z = prev ? THREE.MathUtils.lerp(prev.z, targetPlayer.z, alpha) : targetPlayer.z;

      const isDead = targetPlayer.state === 'dead';
      const nextMount = !isDead ? (targetPlayer.mountId ?? null) : null;
      const gallopBounce =
        nextMount && targetPlayer.state === 'moving' ? Math.abs(Math.sin(elapsedSec * 12)) * 0.12 : 0;
      const riderY = isDead ? 0.35 : CHARACTER_SIZE / 2 + (nextMount ? 0.34 + gallopBounce : 0);

      visual.mesh.position.set(x, riderY, z);
      visual.mesh.rotation.set(isDead ? -Math.PI / 2.2 : 0, cameraYaw, 0);
      visual.blobShadow.position.set(x, 0.03, z);
      visual.blobShadow.scale.set(nextMount ? 1.3 : 1.0, nextMount ? 1.15 : 0.85, 1);

      visual.facing = targetPlayer.facing;
      visual.mesh.scale.x = targetPlayer.facing < 0 ? -1 : 1;

      if (targetPlayer.state === 'moving' && !isDead) {
        visual.dustCooldown -= dt;
        if (visual.dustCooldown <= 0) {
          visual.dustCooldown = nextMount ? 0.16 : 0.26;
          this.onFootstep?.(x, z);
        }
      } else {
        visual.dustCooldown = 0.05;
      }

      if (nextMount !== visual.mountId) {
        visual.mountId = nextMount;
        if (nextMount) {
          const mTex = this.sprites.getMountTexture(nextMount);
          visual.mountMesh.material.map = mTex;
          visual.mountMesh.material.emissiveMap = mTex;
          visual.mountMesh.material.needsUpdate = true;
        }
      }
      if (nextMount) {
        visual.mountMesh.visible = true;
        visual.mountMesh.position.set(x, 0.76 + gallopBounce, z + 0.04);
        visual.mountMesh.rotation.set(0, cameraYaw, 0);
        visual.mountMesh.scale.x = targetPlayer.facing < 0 ? -1 : 1;
      } else {
        visual.mountMesh.visible = false;
      }

      let nextFrame: JobSpriteFrame = 'idle';
      if (targetPlayer.state === 'moving' || targetPlayer.state === 'attacking') {
        visual.walkPhase += dt * (targetPlayer.state === 'attacking' ? 9.5 : 7.5);
        nextFrame = Math.floor(visual.walkPhase) % 2 === 0 ? 'walkA' : 'walkB';
      } else {
        visual.walkPhase = 0;
      }

      const nextWeapon = targetPlayer.equippedVisuals?.weapon ?? null;
      const nextOffHand = targetPlayer.equippedVisuals?.offHand ?? null;
      const nextHead = targetPlayer.equippedVisuals?.head ?? null;
      const nextArmor = targetPlayer.equippedVisuals?.armor ?? null;
      const nextMaxUpgrade = targetPlayer.equippedVisuals?.maxUpgrade ?? 0;
      const gearChanged =
        nextWeapon !== visual.weapon ||
        nextOffHand !== visual.offHand ||
        nextHead !== visual.head ||
        nextArmor !== visual.armor ||
        visual.renderedJob !== visual.job;

      if (nextFrame !== visual.currentFrame || gearChanged) {
        visual.currentFrame = nextFrame;
        visual.renderedJob = visual.job;
        visual.weapon = nextWeapon;
        visual.offHand = nextOffHand;
        visual.head = nextHead;
        visual.armor = nextArmor;
        const nextTex = this.sprites.getEquippedJobTexture(
          visual.job,
          nextFrame,
          nextWeapon,
          nextOffHand,
          nextHead,
          nextArmor,
        );
        const nextEmissive = this.sprites.getJobEmissiveTexture(visual.job, nextFrame);
        visual.emissiveTex = nextEmissive;
        visual.mesh.material.map = nextTex;
        visual.mesh.material.emissiveMap = visual.flashTimer > 0 ? nextTex : nextEmissive;
        visual.mesh.material.needsUpdate = true;
      }

      visual.maxUpgrade = nextMaxUpgrade;
      if (nextMaxUpgrade >= 7 && !isDead) {
        visual.upgradeRing.visible = true;
        visual.upgradeRing.position.set(x, 0.055, z);
        const pulse = 1.05 + Math.sin(elapsedSec * 5.2) * 0.1;
        visual.upgradeRing.scale.set(pulse, pulse, 1);
        visual.upgradeRing.material.color.set(nextMaxUpgrade >= 10 ? '#ffd84a' : '#38f6ff');
      } else {
        visual.upgradeRing.visible = false;
      }

      if (visual.flashTimer > 0) {
        visual.flashTimer = Math.max(0, visual.flashTimer - dt);
        visual.mesh.material.emissiveMap = visual.mesh.material.map;
        visual.mesh.material.emissive.copy(visual.flashColor);
        visual.mesh.material.emissiveIntensity = 1.75;
      } else {
        if (visual.mesh.material.emissiveMap !== visual.emissiveTex) {
          visual.mesh.material.emissiveMap = visual.emissiveTex;
        }
        visual.mesh.material.emissive.copy(WHITE_COLOR);
        visual.mesh.material.emissiveIntensity = isDead ? 0.05 : 1.25;
      }

      if (targetPlayer.id === this.localCharacterId) {
        localPos = { x, z };
      }
    }

    // Monsters
    for (const targetMonster of newer.snapshot.monsters) {
      activeMonsterIds.add(targetMonster.id);
      const visual = this.ensureMonsterVisual(targetMonster);
      const prev = olderMonsters.get(targetMonster.id);

      const x = prev ? THREE.MathUtils.lerp(prev.x, targetMonster.x, alpha) : targetMonster.x;
      const z = prev ? THREE.MathUtils.lerp(prev.z, targetMonster.z, alpha) : targetMonster.z;
      const height = 1.35 * targetMonster.scale;

      visual.mesh.position.set(x, height / 2, z);
      visual.mesh.rotation.set(0, cameraYaw, 0);
      visual.blobShadow.position.set(x, 0.03, z);
      visual.blobShadow.scale.set(targetMonster.scale * 0.9, targetMonster.scale * 0.85, 1);
      visual.facing = targetMonster.facing;
      visual.mesh.scale.set(
        targetMonster.facing < 0 ? -targetMonster.scale : targetMonster.scale,
        targetMonster.scale,
        1,
      );

      if (visual.auraRing) {
        const pulse = 1 + Math.sin(elapsedSec * 4.5) * 0.08;
        visual.auraRing.position.set(x, 0.05, z);
        visual.auraRing.scale.set(targetMonster.scale * pulse, targetMonster.scale * pulse, 1);
      }

      visual.animPhase +=
        dt * (targetMonster.state === 'moving' || targetMonster.state === 'attacking' ? 6.5 : 2.2);
      const nextFrame: MonsterSpriteFrame = Math.floor(visual.animPhase) % 2 === 0 ? 'idle' : 'move';
      if (nextFrame !== visual.currentFrame) {
        visual.currentFrame = nextFrame;
        const nextTex = this.sprites.getMonsterTexture(visual.monsterId, nextFrame);
        const nextEm =
          visual.mutation !== 'none'
            ? nextTex
            : this.sprites.getMonsterEmissiveTexture(visual.monsterId, nextFrame);
        visual.emissiveTex = nextEm;
        visual.mesh.material.map = nextTex;
        visual.mesh.material.emissiveMap = visual.flashTimer > 0 ? nextTex : nextEm;
        visual.mesh.material.needsUpdate = true;
      }

      if (visual.flashTimer > 0) {
        visual.flashTimer = Math.max(0, visual.flashTimer - dt);
        visual.mesh.material.emissiveMap = visual.mesh.material.map;
        visual.mesh.material.emissive.copy(visual.flashColor);
        visual.mesh.material.emissiveIntensity = 1.95;
      } else {
        if (visual.mesh.material.emissiveMap !== visual.emissiveTex) {
          visual.mesh.material.emissiveMap = visual.emissiveTex;
        }
        visual.mesh.material.emissive.copy(visual.baseEmissive);
        visual.mesh.material.emissiveIntensity = visual.baseEmissiveIntensity;
      }

      if (this.selectedMonsterId === targetMonster.id) {
        this.targetMarker.visible = true;
        this.targetMarker.position.set(x, 0.07, z);
        const s = targetMonster.scale * (1 + Math.sin(elapsedSec * 7) * 0.06);
        this.targetMarker.scale.set(s, s, 1);
      }
    }

    // Ground Drops
    for (const drop of newer.snapshot.drops) {
      activeDropIds.add(drop.id);
      const visual = this.ensureDropVisual(drop);
      const bob = Math.sin(elapsedSec * 3.8 + visual.phase) * 0.1;
      visual.mesh.position.set(visual.x, 0.4 + bob, visual.z);
      visual.mesh.rotation.y = elapsedSec * 1.9 + visual.phase;
      const ringPulse = 0.92 + Math.sin(elapsedSec * 4.2 + visual.phase) * 0.12;
      visual.ring.scale.set(ringPulse, ringPulse, 1);
    }

    // Resource Nodes (Heartwood Gathering trees, ores, herbs)
    for (const node of newer.snapshot.resourceNodes ?? []) {
      activeResourceIds.add(node.id);
      const visual = this.ensureResourceVisual(node);
      visual.mesh.rotation.set(0, cameraYaw, 0);
    }

    // Keep NPC billboards facing the camera horizontally with gentle ring pulse
    for (const npc of this.npcVisuals.values()) {
      npc.mesh.rotation.set(0, cameraYaw, 0);
      const pulse = 1.2 + Math.sin(elapsedSec * 3.0) * 0.08;
      npc.ring.scale.set(pulse, pulse, 1);
    }

    this.removeStaleVisuals(activePlayerIds, activeMonsterIds, activeDropIds, activeResourceIds);
    return localPos;
  }

  dispose(): void {
    for (const visual of this.playerVisuals.values()) {
      this.scene.remove(visual.mesh, visual.mountMesh, visual.upgradeRing, visual.blobShadow);
      visual.mesh.material.dispose();
      visual.mountMesh.material.dispose();
      visual.upgradeRing.material.dispose();
    }
    this.playerVisuals.clear();

    this.clearStaticMapMarkers();

    for (const visual of this.monsterVisuals.values()) {
      this.disposeMonsterVisual(visual);
    }
    this.monsterVisuals.clear();

    for (const visual of this.dropVisuals.values()) {
      this.disposeDropVisual(visual);
    }
    this.dropVisuals.clear();

    for (const visual of this.resourceVisuals.values()) {
      this.scene.remove(visual.mesh);
      visual.mesh.material.dispose();
    }
    this.resourceVisuals.clear();

    this.scene.remove(this.targetMarker);
    this.targetMarker.geometry.dispose();
    this.targetMarker.material.dispose();

    this.sharedCharGeo.dispose();
    this.sharedMountGeo.dispose();
    this.sharedResourceGeo.dispose();
    this.sharedMonsterGeo.dispose();
    this.sharedAuraGeo.dispose();
    this.sharedBlobShadowGeo.dispose();
    this.sharedBlobShadowMat.dispose();
    this.sharedBlobShadowTex.dispose();
    this.sharedGoldGeo.dispose();
    this.sharedItemGeo.dispose();
    this.sharedDropRingGeo.dispose();
    this.sharedPortalHitGeo.dispose();
  }
}
