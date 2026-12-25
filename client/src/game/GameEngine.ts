/**
 * Pure Three.js HD-2D GameEngine Coordinator for RANDOMIZER ONLINE.
 * 100% decoupled from React: owns the 60 FPS render loop, camera, Raycaster,
 * and Post-Processing (UnrealBloom + Tilt-Shift DoF), delegating scene geometry,
 * sprites, entities, and 3D VFX to SceneBuilder, SpriteFactory, EntityRenderer,
 * and VfxManager.
 */
import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { DEFAULT_MAP_ID, MAPS, clamp, isNpcId, isWarpPortalId } from '@game/shared';
import type {
  BossTelegraphSnapshot,
  FieldEventId,
  MapId,
  NpcId,
  SkillId,
  Vec2,
  WarpPortalId,
  WorldSnapshot,
} from '@game/shared';
import {
  EntityRenderer,
  type ProjectedDrop,
  type ProjectedMonster,
  type ProjectedNpc,
  type ProjectedPlayer,
  type ProjectedPortal,
  type ProjectedResourceNode,
  type ScreenPoint,
} from './EntityRenderer';
import {
  buildMapScene,
  type DayNightMode,
  type RiftNexusEnvironment,
  type SceneQualityTier,
} from './SceneBuilder';
import { SpriteFactory } from './SpriteFactory';
import { VfxManager } from './VfxManager';
import { createTiltShiftPass, resizeTiltShiftPass, updateTiltShiftPass } from './tiltShiftPass';
import type { GraphicsSettings } from '../lib/settings';

export type {
  ProjectedDrop,
  ProjectedMonster,
  ProjectedNpc,
  ProjectedPlayer,
  ProjectedPortal,
  ProjectedResourceNode,
  ScreenPoint,
};
export type { DayNightMode };

export interface GameEngineCallbacks {
  readonly onMoveTo: (target: Vec2) => void;
  readonly onAttackTarget: (monsterId: string) => void;
  readonly onPickupDrop: (dropId: string) => void;
  readonly onInteractNpc: (npcId: NpcId) => void;
  readonly onGatherNode?: (nodeId: string) => void;
  readonly onUsePortal?: (portalId: WarpPortalId) => void;
  readonly onFpsUpdate?: (fps: number) => void;
  readonly onProjectEntities: (
    players: readonly ProjectedPlayer[],
    monsters: readonly ProjectedMonster[],
    drops: readonly ProjectedDrop[],
    npcs: readonly ProjectedNpc[],
    portals: readonly ProjectedPortal[],
    resourceNodes: readonly ProjectedResourceNode[],
  ) => void;
}

export class GameEngine {
  private readonly container: HTMLElement;
  private readonly callbacks: GameEngineCallbacks;

  private readonly renderer: THREE.WebGLRenderer;
  private readonly scene: THREE.Scene;
  private readonly camera: THREE.PerspectiveCamera;
  private readonly composer: EffectComposer;
  private readonly bloomPass: UnrealBloomPass;
  private readonly tiltShiftPass: ReturnType<typeof createTiltShiftPass>;

  private environment: RiftNexusEnvironment;
  private readonly sprites: SpriteFactory;
  private readonly entities: EntityRenderer;
  private readonly vfx: VfxManager;
  private readonly localCharacterId: string;
  private currentMapId: MapId;

  private readonly raycaster = new THREE.Raycaster();
  private readonly groundPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);

  private readonly cameraTarget = new THREE.Vector3(0, 0.8, 0);
  private readonly baseCameraOffset = new THREE.Vector3(0, 14.5, 17.5);
  private cameraZoom = 1.0;
  private cameraStyle: GraphicsSettings['cameraStyle'] = 'hd2d';
  private dayNightMode: DayNightMode = 'day';
  private fieldEvent: FieldEventId | null = null;
  private qualityTier: SceneQualityTier = 'high';
  private shakeIntensity = 0;
  private shakeRemaining = 0;
  private shakeDuration = 0.001;
  private shakeOffsetX = 0;
  private shakeOffsetY = 0;
  private shakeOffsetZ = 0;

  private rafId: number | null = null;
  private lastFrameMs = 0;
  private elapsedSec = 0;
  private fpsFrames = 0;
  private fpsWindowStartMs = 0;
  private bloomEnabled = true;
  private shadowsEnabled = true;
  private disposed = false;
  private serverClockOffsetMs = 0;
  private activeTelegraphs: readonly BossTelegraphSnapshot[] = [];

  private readonly resizeObserver: ResizeObserver;

  constructor(
    container: HTMLElement,
    localCharacterId: string,
    callbacks: GameEngineCallbacks,
    initialMapId: MapId = DEFAULT_MAP_ID,
  ) {
    this.container = container;
    this.localCharacterId = localCharacterId;
    this.callbacks = callbacks;
    this.currentMapId = initialMapId;

    const width = Math.max(1, container.clientWidth);
    const height = Math.max(1, container.clientHeight);

    this.renderer = new THREE.WebGLRenderer({
      antialias: true,
      powerPreference: 'high-performance',
    });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.setSize(width, height);
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.08;
    container.appendChild(this.renderer.domElement);

    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(38, width / height, 0.5, 160);
    this.camera.position.copy(this.cameraTarget).add(this.baseCameraOffset);
    this.camera.lookAt(this.cameraTarget);

    this.environment = buildMapScene(this.scene, initialMapId);
    this.sprites = new SpriteFactory();
    this.entities = new EntityRenderer(this.scene, this.sprites, localCharacterId, initialMapId);
    this.vfx = new VfxManager(this.scene);
    this.entities.setOnFootstep((x, z) => {
      if (this.qualityTier !== 'low') {
        this.vfx.spawnFootstepDust(x, z);
      }
    });

    // Post-processing: Render -> Selective UnrealBloom -> Tilt-Shift DoF -> Output
    this.composer = new EffectComposer(this.renderer);
    this.composer.addPass(new RenderPass(this.scene, this.camera));
    this.bloomPass = new UnrealBloomPass(new THREE.Vector2(width, height), 0.42, 0.52, 0.88);
    this.composer.addPass(this.bloomPass);
    this.tiltShiftPass = createTiltShiftPass(width, height);
    this.composer.addPass(this.tiltShiftPass);
    this.composer.addPass(new OutputPass());

    this.renderer.domElement.addEventListener('pointerdown', this.handlePointerDown);
    this.renderer.domElement.addEventListener('wheel', this.handleWheel, { passive: true });

    this.resizeObserver = new ResizeObserver(() => this.handleResize());
    this.resizeObserver.observe(this.container);

    this.lastFrameMs = performance.now();
    this.fpsWindowStartMs = this.lastFrameMs;
    this.rafId = window.requestAnimationFrame(this.loop);
  }

  applyGraphicsSettings(settings: GraphicsSettings): void {
    if (this.disposed) return;

    const targetRatio = Math.min(window.devicePixelRatio || 1, settings.resolutionScale);
    this.renderer.setPixelRatio(Math.max(0.5, targetRatio));

    this.shadowsEnabled = settings.shadows;
    this.renderer.shadowMap.enabled = settings.shadows;
    this.scene.traverse((obj) => {
      if (obj instanceof THREE.DirectionalLight || obj instanceof THREE.SpotLight) {
        obj.castShadow = settings.shadows;
      }
    });
    this.renderer.shadowMap.needsUpdate = true;

    const nextQuality: SceneQualityTier =
      settings.preset === 'low' || (!settings.shadows && !settings.bloom)
        ? 'low'
        : settings.preset === 'medium' || !settings.tiltShift
          ? 'medium'
          : 'high';
    this.qualityTier = nextQuality;
    this.environment.setQuality(nextQuality);

    this.bloomEnabled = settings.bloom;
    this.bloomPass.enabled = settings.bloom;
    this.cameraStyle = settings.cameraStyle;

    // Heartwood Classic Top-Down mode: higher top-down angle, razor-sharp pixels (no DoF blur)
    if (settings.cameraStyle === 'heartwood') {
      this.baseCameraOffset.set(0, 20.5, 11.5);
      this.camera.fov = 32;
      this.tiltShiftPass.enabled = false;
    } else {
      this.baseCameraOffset.set(0, 14.5, 17.5);
      this.camera.fov = 38;
      this.tiltShiftPass.enabled = settings.tiltShift;
    }
    this.camera.updateProjectionMatrix();
    this.updateCamera();

    this.handleResize();
  }

  /**
   * Triggers a micro camera shake strictly on CRIT hits or Boss AoE detonations.
   */
  triggerScreenShake(intensity: number, durationMs: number): void {
    const clampedIntensity = clamp(intensity, 0.04, 0.45);
    const durSec = clamp(durationMs / 1000, 0.06, 0.4);
    if (clampedIntensity >= this.shakeIntensity || this.shakeRemaining <= 0) {
      this.shakeIntensity = clampedIntensity;
      this.shakeDuration = durSec;
      this.shakeRemaining = durSec;
    }
  }

  setDayNightMode(mode: DayNightMode): void {
    this.dayNightMode = mode;
  }

  setFieldEvent(fieldEvent: FieldEventId): void {
    this.fieldEvent = fieldEvent;
  }

  setSelectedMonster(monsterId: string | null): void {
    this.entities.setSelectedMonster(monsterId);
  }

  getNearestDropId(maxRange = 8): string | null {
    return this.entities.getNearestDropId(this.cameraTarget.x, this.cameraTarget.z, maxRange);
  }

  getNearbyNpcId(): NpcId | null {
    return this.entities.getNearbyNpcId(this.cameraTarget.x, this.cameraTarget.z);
  }

  getNearbyPortalId(): WarpPortalId | null {
    return this.entities.getNearbyPortalId(this.cameraTarget.x, this.cameraTarget.z);
  }

  triggerLevelUpPillar(x: number, z: number, kind: 'base' | 'job'): void {
    this.vfx.spawnLevelUpPillar(x, z, kind);
  }

  triggerBossAoeExplosion(x: number, z: number, radius: number): void {
    this.vfx.spawnBossAoeExplosion(x, z, radius);
    this.triggerScreenShake(0.32, 230);
  }

  triggerHitFlash(targetId: string, kind: 'damage' | 'crit' | 'heal'): void {
    this.entities.triggerHitFlash(targetId, kind);
  }

  triggerSkillVfx(skillId: SkillId, sourceId: string, targetX: number, targetZ: number): void {
    const origin = this.entities.getEntityPosition(sourceId);
    const ox = origin ? origin.x : targetX;
    const oz = origin ? origin.z : targetZ;
    this.vfx.spawnSkillEffect(skillId, ox, oz, targetX, targetZ);
  }

  triggerHitSpark(x: number, z: number, crit: boolean): void {
    this.vfx.spawnHitSpark(x, z, crit);
  }

  startCastVfx(casterId: string, skillId: SkillId, durationMs: number): void {
    const pos = this.entities.getEntityPosition(casterId);
    if (!pos) return;
    this.vfx.startCastCircle(casterId, pos.x, pos.z, skillId, durationMs);
  }

  cancelCastVfx(casterId: string): void {
    this.vfx.stopCastCircle(casterId);
  }

  projectWorldPoint(x: number, y: number, z: number): ScreenPoint {
    return this.entities.projectWorldPoint(
      this.camera,
      this.container.clientWidth,
      this.container.clientHeight,
      x,
      y,
      z,
    );
  }

  pushSnapshot(snapshot: WorldSnapshot): void {
    if (snapshot.mapId !== this.currentMapId) {
      this.currentMapId = snapshot.mapId;
      this.environment.dispose();
      this.environment = buildMapScene(this.scene, snapshot.mapId);
      this.environment.setQuality(this.qualityTier);
      this.scene.traverse((obj) => {
        if (obj instanceof THREE.DirectionalLight || obj instanceof THREE.SpotLight) {
          obj.castShadow = this.shadowsEnabled;
        }
      });
      this.entities.setMap(snapshot.mapId);
      this.activeTelegraphs = [];
      this.vfx.syncTelegraphs([], Date.now());
      const localPlayer = snapshot.players.find((p) => p.id === this.localCharacterId);
      if (localPlayer) {
        this.cameraTarget.set(localPlayer.x, 0.8, localPlayer.z);
      } else {
        const spawn = MAPS[snapshot.mapId].playerSpawn;
        this.cameraTarget.set(spawn.x, 0.8, spawn.z);
      }
      this.updateCamera();
    }

    this.fieldEvent = snapshot.field.current;
    this.serverClockOffsetMs = snapshot.serverTime - Date.now();
    this.activeTelegraphs = snapshot.telegraphs ?? [];
    this.entities.pushSnapshot(snapshot);
  }

  private handleResize(): void {
    if (this.disposed) return;
    const width = Math.max(1, this.container.clientWidth);
    const height = Math.max(1, this.container.clientHeight);
    this.camera.aspect = width / height;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(width, height);
    this.composer.setSize(width, height);
    this.bloomPass.resolution.set(width, height);
    resizeTiltShiftPass(this.tiltShiftPass, width, height);
  }

  private handleWheel = (event: WheelEvent): void => {
    this.cameraZoom = clamp(this.cameraZoom + event.deltaY * 0.0007, 0.72, 1.35);
  };

  private handlePointerDown = (event: PointerEvent): void => {
    if (event.button !== 0) return;
    const rect = this.renderer.domElement.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return;

    const ndcX = ((event.clientX - rect.left) / rect.width) * 2 - 1;
    const ndcY = -((event.clientY - rect.top) / rect.height) * 2 + 1;
    this.raycaster.setFromCamera(new THREE.Vector2(ndcX, ndcY), this.camera);

    // 1. Ground drops take top click priority
    const dropHits = this.raycaster.intersectObjects(this.entities.getDropPickTargets(), false);
    const firstDrop = dropHits[0];
    if (firstDrop) {
      const hitDropId = firstDrop.object.userData['dropId'];
      if (typeof hitDropId === 'string') {
        this.callbacks.onPickupDrop(hitDropId);
        return;
      }
    }

    // 2. NPC interaction click
    const npcHits = this.raycaster.intersectObjects(this.entities.getNpcPickTargets(), false);
    const firstNpc = npcHits[0];
    if (firstNpc) {
      const hitNpcId = firstNpc.object.userData['npcId'];
      if (isNpcId(hitNpcId)) {
        this.callbacks.onInteractNpc(hitNpcId);
        return;
      }
    }

    // 3. Monsters click-to-attack
    const monsterHits = this.raycaster.intersectObjects(this.entities.getMonsterPickTargets(), false);
    const firstMonster = monsterHits[0];
    if (firstMonster) {
      const hitMonsterId = firstMonster.object.userData['monsterId'];
      if (typeof hitMonsterId === 'string') {
        this.entities.setSelectedMonster(hitMonsterId);
        this.callbacks.onAttackTarget(hitMonsterId);
        return;
      }
    }

    // 3.5 Interactive Gathering Resource Nodes (trees, ore veins, herbs)
    const resourceHits = this.raycaster.intersectObjects(this.entities.getResourcePickTargets(), false);
    const firstResource = resourceHits[0];
    if (firstResource) {
      const hitNodeId = firstResource.object.userData['resourceNodeId'];
      if (typeof hitNodeId === 'string') {
        this.entities.setSelectedMonster(null);
        this.callbacks.onGatherNode?.(hitNodeId);
        return;
      }
    }

    // 4. Warp Portals
    const portalHits = this.raycaster.intersectObjects(this.entities.getPortalPickTargets(), false);
    const firstPortal = portalHits[0];
    if (firstPortal) {
      const hitPortalId = firstPortal.object.userData['portalId'];
      if (isWarpPortalId(hitPortalId)) {
        this.callbacks.onUsePortal?.(hitPortalId);
        return;
      }
    }

    // 5. Ground plane click-to-move
    const hitPoint = new THREE.Vector3();
    if (!this.raycaster.ray.intersectPlane(this.groundPlane, hitPoint)) return;

    const bounds = MAPS[this.currentMapId].bounds;
    const target: Vec2 = {
      x: clamp(hitPoint.x, bounds.minX, bounds.maxX),
      z: clamp(hitPoint.z, bounds.minZ, bounds.maxZ),
    };

    this.entities.setSelectedMonster(null);
    this.vfx.showClickMarker(target.x, target.z);
    this.callbacks.onMoveTo(target);
  };

  private updateCamera(): void {
    this.camera.position.set(
      this.cameraTarget.x + this.baseCameraOffset.x * this.cameraZoom + this.shakeOffsetX,
      this.cameraTarget.y + this.baseCameraOffset.y * this.cameraZoom + this.shakeOffsetY,
      this.cameraTarget.z + this.baseCameraOffset.z * this.cameraZoom + this.shakeOffsetZ,
    );
    this.camera.lookAt(
      this.cameraTarget.x + this.shakeOffsetX * 0.45,
      this.cameraTarget.y,
      this.cameraTarget.z + this.shakeOffsetZ * 0.45,
    );
  }

  private loop = (nowMs: number): void => {
    if (this.disposed) return;
    const dt = Math.min(0.1, Math.max(0.001, (nowMs - this.lastFrameMs) / 1000));
    this.lastFrameMs = nowMs;
    this.elapsedSec += dt;

    const cameraYaw = Math.atan2(
      this.camera.position.x - this.cameraTarget.x,
      this.camera.position.z - this.cameraTarget.z,
    );
    const localPos = this.entities.update(nowMs, dt, this.elapsedSec, cameraYaw);
    if (localPos) {
      const camLerp = Math.min(1, dt * 8.5);
      this.cameraTarget.x += (localPos.x - this.cameraTarget.x) * camLerp;
      this.cameraTarget.z += (localPos.z - this.cameraTarget.z) * camLerp;
    }

    if (this.shakeRemaining > 0) {
      this.shakeRemaining = Math.max(0, this.shakeRemaining - dt);
      const decay = this.shakeRemaining / this.shakeDuration;
      const mag = this.shakeIntensity * decay * decay;
      this.shakeOffsetX = (Math.random() - 0.5) * 2 * mag;
      this.shakeOffsetY = (Math.random() - 0.5) * mag;
      this.shakeOffsetZ = (Math.random() - 0.5) * 2 * mag;
    } else {
      this.shakeOffsetX = 0;
      this.shakeOffsetY = 0;
      this.shakeOffsetZ = 0;
    }

    this.vfx.syncTelegraphs(this.activeTelegraphs, Date.now() + this.serverClockOffsetMs);
    this.vfx.update(dt);
    this.updateCamera();

    // Smooth Day (1.08–1.15) vs Night (0.88–0.96) ACES Filmic Exposure + Tilt-Shift Vignette
    const targetExposure =
      this.cameraStyle === 'heartwood'
        ? this.dayNightMode === 'night'
          ? 0.98
          : 1.15
        : this.dayNightMode === 'night'
          ? 0.92
          : 1.11;
    this.renderer.toneMappingExposure = THREE.MathUtils.lerp(
      this.renderer.toneMappingExposure,
      targetExposure,
      Math.min(1, dt * 3.0),
    );

    if (this.tiltShiftPass.enabled) {
      const targetVignette = this.dayNightMode === 'night' ? 0.28 : 0.18;
      updateTiltShiftPass(this.tiltShiftPass, 2.25, targetVignette);
    }

    const bloomStrength = this.environment.update(
      this.dayNightMode,
      this.fieldEvent,
      dt,
      this.elapsedSec,
      this.cameraTarget.x,
      this.cameraTarget.z,
    );
    const bloomScale = this.qualityTier === 'medium' ? 0.65 : 1.0;
    this.bloomPass.strength = this.bloomEnabled ? bloomStrength * bloomScale : 0;

    this.composer.render();

    this.fpsFrames += 1;
    const fpsElapsed = nowMs - this.fpsWindowStartMs;
    if (fpsElapsed >= 500) {
      const fps = Math.round((this.fpsFrames * 1000) / fpsElapsed);
      this.fpsFrames = 0;
      this.fpsWindowStartMs = nowMs;
      this.callbacks.onFpsUpdate?.(fps);
    }

    const projected = this.entities.projectAll(
      this.camera,
      this.container.clientWidth,
      this.container.clientHeight,
    );
    this.callbacks.onProjectEntities(
      projected.players,
      projected.monsters,
      projected.drops,
      projected.npcs,
      projected.portals,
      projected.resourceNodes,
    );

    this.rafId = window.requestAnimationFrame(this.loop);
  };

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;

    if (this.rafId !== null) {
      window.cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }

    this.resizeObserver.disconnect();
    this.renderer.domElement.removeEventListener('pointerdown', this.handlePointerDown);
    this.renderer.domElement.removeEventListener('wheel', this.handleWheel);

    this.entities.dispose();
    this.vfx.dispose();
    this.environment.dispose();
    this.sprites.dispose();
    this.bloomPass.dispose();
    this.tiltShiftPass.dispose();
    this.composer.dispose();
    this.renderer.dispose();

    if (this.renderer.domElement.parentNode === this.container) {
      this.container.removeChild(this.renderer.domElement);
    }
  }
}
