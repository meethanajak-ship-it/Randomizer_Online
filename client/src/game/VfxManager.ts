/**
 * VfxManager: manages transient 3D visual effects in the HD-2D scene:
 *   - Click-to-move ground ring indicator
 *   - 3D Base (Gold) & Job (Cyan) Level Up light pillars with expanding shockwaves
 *   - Phase 7: Mini-Boss AoE red warning telegraphs & fiery detonation shockwaves
 */
import * as THREE from 'three';
import { clamp } from '@game/shared';
import type { BossTelegraphSnapshot } from '@game/shared';

interface LevelUpPillarEffect {
  readonly group: THREE.Group;
  readonly outerMat: THREE.MeshBasicMaterial;
  readonly innerMat: THREE.MeshBasicMaterial;
  readonly ringMesh: THREE.Mesh<THREE.RingGeometry, THREE.MeshBasicMaterial>;
  readonly ringMat: THREE.MeshBasicMaterial;
  age: number;
  readonly duration: number;
}

interface BossTelegraphVisual {
  readonly id: string;
  readonly group: THREE.Group;
  readonly outerMat: THREE.MeshBasicMaterial;
  readonly baseFillMat: THREE.MeshBasicMaterial;
  readonly chargeMesh: THREE.Mesh<THREE.CircleGeometry, THREE.MeshBasicMaterial>;
  readonly chargeMat: THREE.MeshBasicMaterial;
}

interface BossExplosionEffect {
  readonly group: THREE.Group;
  readonly shockMesh: THREE.Mesh<THREE.RingGeometry, THREE.MeshBasicMaterial>;
  readonly shockMat: THREE.MeshBasicMaterial;
  readonly pillarMesh: THREE.Mesh<THREE.CylinderGeometry, THREE.MeshBasicMaterial>;
  readonly pillarMat: THREE.MeshBasicMaterial;
  readonly radius: number;
  age: number;
  readonly duration: number;
}

export class VfxManager {
  private readonly scene: THREE.Scene;
  private readonly clickMarker: THREE.Mesh<THREE.RingGeometry, THREE.MeshBasicMaterial>;
  private readonly sharedPillarOuterGeo: THREE.CylinderGeometry;
  private readonly sharedPillarInnerGeo: THREE.CylinderGeometry;
  private readonly sharedPillarRingGeo: THREE.RingGeometry;
  private readonly sharedTelegraphBorderGeo: THREE.RingGeometry;
  private readonly sharedTelegraphDiscGeo: THREE.CircleGeometry;
  private readonly sharedExplosionShockGeo: THREE.RingGeometry;
  private readonly sharedExplosionPillarGeo: THREE.CylinderGeometry;
  private readonly pillars: LevelUpPillarEffect[] = [];
  private readonly telegraphs = new Map<string, BossTelegraphVisual>();
  private readonly explosions: BossExplosionEffect[] = [];
  private clickMarkerAge = 99;

  constructor(scene: THREE.Scene) {
    this.scene = scene;

    const ringGeo = new THREE.RingGeometry(0.32, 0.52, 24);
    const ringMat = new THREE.MeshBasicMaterial({
      color: '#38f6ff',
      side: THREE.DoubleSide,
      transparent: true,
      opacity: 0,
      depthWrite: false,
    });
    this.clickMarker = new THREE.Mesh(ringGeo, ringMat);
    this.clickMarker.rotation.x = -Math.PI / 2;
    this.clickMarker.position.y = 0.06;
    this.clickMarker.visible = false;
    this.scene.add(this.clickMarker);

    this.sharedPillarOuterGeo = new THREE.CylinderGeometry(0.9, 1.35, 14, 24, 1, true);
    this.sharedPillarInnerGeo = new THREE.CylinderGeometry(0.32, 0.52, 14, 16, 1, true);
    this.sharedPillarRingGeo = new THREE.RingGeometry(0.75, 1.15, 32);
    this.sharedTelegraphBorderGeo = new THREE.RingGeometry(0.9, 1.0, 48);
    this.sharedTelegraphDiscGeo = new THREE.CircleGeometry(1.0, 48);
    this.sharedExplosionShockGeo = new THREE.RingGeometry(0.55, 1.0, 40);
    this.sharedExplosionPillarGeo = new THREE.CylinderGeometry(0.8, 1.0, 6.5, 24, 1, true);
  }

  showClickMarker(x: number, z: number): void {
    this.clickMarker.position.set(x, 0.08, z);
    this.clickMarker.visible = true;
    this.clickMarkerAge = 0;
  }

  spawnLevelUpPillar(x: number, z: number, kind: 'base' | 'job'): void {
    const mainColor = kind === 'base' ? '#ffd84a' : '#38f6ff';
    const coreColor = kind === 'base' ? '#fff7cc' : '#dcfbff';

    const group = new THREE.Group();
    group.position.set(x, 0, z);

    const outerMat = new THREE.MeshBasicMaterial({
      color: mainColor,
      transparent: true,
      opacity: 0.72,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const outerMesh = new THREE.Mesh(this.sharedPillarOuterGeo, outerMat);
    outerMesh.position.y = 7;
    group.add(outerMesh);

    const innerMat = new THREE.MeshBasicMaterial({
      color: coreColor,
      transparent: true,
      opacity: 0.92,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const innerMesh = new THREE.Mesh(this.sharedPillarInnerGeo, innerMat);
    innerMesh.position.y = 7;
    group.add(innerMesh);

    const ringMat = new THREE.MeshBasicMaterial({
      color: mainColor,
      transparent: true,
      opacity: 0.9,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const ringMesh = new THREE.Mesh(this.sharedPillarRingGeo, ringMat);
    ringMesh.rotation.x = -Math.PI / 2;
    ringMesh.position.y = 0.09;
    group.add(ringMesh);

    this.scene.add(group);
    this.pillars.push({
      group,
      outerMat,
      innerMat,
      ringMesh,
      ringMat,
      age: 0,
      duration: 2.2,
    });
  }

  /**
   * Synchronizes active Mini-Boss AoE red warning rings at 60 FPS so the inner
   * danger fill expands smoothly until `detonatesAt`.
   */
  syncTelegraphs(telegraphs: readonly BossTelegraphSnapshot[], serverNowMs: number): void {
    const activeIds = new Set<string>();

    for (const t of telegraphs) {
      activeIds.add(t.id);
      let visual = this.telegraphs.get(t.id);
      if (!visual) {
        const group = new THREE.Group();
        group.position.set(t.x, 0.075, t.z);

        const baseFillMat = new THREE.MeshBasicMaterial({
          color: '#dc2626',
          transparent: true,
          opacity: 0.22,
          side: THREE.DoubleSide,
          depthWrite: false,
        });
        const baseFill = new THREE.Mesh(this.sharedTelegraphDiscGeo, baseFillMat);
        baseFill.rotation.x = -Math.PI / 2;
        baseFill.scale.set(t.radius, t.radius, 1);
        group.add(baseFill);

        const chargeMat = new THREE.MeshBasicMaterial({
          color: '#ff3b4a',
          transparent: true,
          opacity: 0.42,
          side: THREE.DoubleSide,
          depthWrite: false,
        });
        const chargeMesh = new THREE.Mesh(this.sharedTelegraphDiscGeo, chargeMat);
        chargeMesh.rotation.x = -Math.PI / 2;
        chargeMesh.position.y = 0.01;
        chargeMesh.scale.set(0.05, 0.05, 1);
        group.add(chargeMesh);

        const outerMat = new THREE.MeshBasicMaterial({
          color: '#ff2a3c',
          transparent: true,
          opacity: 0.95,
          side: THREE.DoubleSide,
          depthWrite: false,
        });
        const outerRing = new THREE.Mesh(this.sharedTelegraphBorderGeo, outerMat);
        outerRing.rotation.x = -Math.PI / 2;
        outerRing.position.y = 0.02;
        outerRing.scale.set(t.radius, t.radius, 1);
        group.add(outerRing);

        this.scene.add(group);
        visual = {
          id: t.id,
          group,
          outerMat,
          baseFillMat,
          chargeMesh,
          chargeMat,
        };
        this.telegraphs.set(t.id, visual);
      }

      const span = Math.max(1, t.detonatesAt - t.startedAt);
      const progress = clamp((serverNowMs - t.startedAt) / span, 0.04, 1);
      const fillRadius = t.radius * progress;
      visual.chargeMesh.scale.set(fillRadius, fillRadius, 1);
      visual.chargeMat.opacity = 0.28 + progress * 0.36;
      visual.outerMat.opacity = 0.72 + Math.sin(progress * Math.PI * 6) * 0.25;
    }

    for (const [id, visual] of this.telegraphs.entries()) {
      if (!activeIds.has(id)) {
        this.scene.remove(visual.group);
        visual.outerMat.dispose();
        visual.baseFillMat.dispose();
        visual.chargeMat.dispose();
        this.telegraphs.delete(id);
      }
    }
  }

  /** Plays a crimson shockwave + flame pillar when a Boss AoE telegraph detonates. */
  spawnBossAoeExplosion(x: number, z: number, radius: number): void {
    const group = new THREE.Group();
    group.position.set(x, 0, z);

    const shockMat = new THREE.MeshBasicMaterial({
      color: '#ff4d4d',
      transparent: true,
      opacity: 0.92,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const shockMesh = new THREE.Mesh(this.sharedExplosionShockGeo, shockMat);
    shockMesh.rotation.x = -Math.PI / 2;
    shockMesh.position.y = 0.12;
    group.add(shockMesh);

    const pillarMat = new THREE.MeshBasicMaterial({
      color: '#ff2442',
      transparent: true,
      opacity: 0.75,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const pillarMesh = new THREE.Mesh(this.sharedExplosionPillarGeo, pillarMat);
    pillarMesh.position.y = 3.25;
    pillarMesh.scale.set(radius * 0.65, 1, radius * 0.65);
    group.add(pillarMesh);

    this.scene.add(group);
    this.explosions.push({
      group,
      shockMesh,
      shockMat,
      pillarMesh,
      pillarMat,
      radius,
      age: 0,
      duration: 0.65,
    });
  }

  update(dt: number): void {
    if (this.clickMarker.visible) {
      this.clickMarkerAge += dt;
      const duration = 0.65;
      if (this.clickMarkerAge >= duration) {
        this.clickMarker.visible = false;
      } else {
        const progress = this.clickMarkerAge / duration;
        const scale = 0.7 + progress * 1.1;
        this.clickMarker.scale.set(scale, scale, 1);
        this.clickMarker.material.opacity = (1 - progress) * 0.9;
      }
    }

    for (let i = this.pillars.length - 1; i >= 0; i -= 1) {
      const fx = this.pillars[i];
      if (!fx) continue;
      fx.age += dt;
      if (fx.age >= fx.duration) {
        this.scene.remove(fx.group);
        fx.outerMat.dispose();
        fx.innerMat.dispose();
        fx.ringMat.dispose();
        this.pillars.splice(i, 1);
        continue;
      }

      const t = fx.age / fx.duration;
      const fade = t < 0.18 ? t / 0.18 : 1 - (t - 0.18) / 0.82;
      const beamScaleXZ = 0.65 + t * 0.85;
      fx.group.scale.set(beamScaleXZ, 1, beamScaleXZ);
      fx.group.rotation.y += dt * 1.6;
      fx.outerMat.opacity = Math.max(0, fade * 0.7);
      fx.innerMat.opacity = Math.max(0, fade * 0.92);
      const ringScale = 0.8 + t * 2.8;
      fx.ringMesh.scale.set(ringScale, ringScale, 1);
      fx.ringMat.opacity = Math.max(0, (1 - t) * 0.9);
    }

    for (let i = this.explosions.length - 1; i >= 0; i -= 1) {
      const ex = this.explosions[i];
      if (!ex) continue;
      ex.age += dt;
      if (ex.age >= ex.duration) {
        this.scene.remove(ex.group);
        ex.shockMat.dispose();
        ex.pillarMat.dispose();
        this.explosions.splice(i, 1);
        continue;
      }

      const t = ex.age / ex.duration;
      const shockScale = ex.radius * (0.4 + t * 0.85);
      ex.shockMesh.scale.set(shockScale, shockScale, 1);
      ex.shockMat.opacity = Math.max(0, (1 - t) * 0.92);

      const pillarXZ = ex.radius * (0.45 + t * 0.55);
      ex.pillarMesh.scale.set(pillarXZ, Math.max(0.2, 1.15 - t * 0.6), pillarXZ);
      ex.pillarMat.opacity = Math.max(0, (1 - t) * 0.72);
    }
  }

  dispose(): void {
    this.scene.remove(this.clickMarker);
    this.clickMarker.geometry.dispose();
    this.clickMarker.material.dispose();

    for (const fx of this.pillars) {
      this.scene.remove(fx.group);
      fx.outerMat.dispose();
      fx.innerMat.dispose();
      fx.ringMat.dispose();
    }
    this.pillars.length = 0;

    for (const visual of this.telegraphs.values()) {
      this.scene.remove(visual.group);
      visual.outerMat.dispose();
      visual.baseFillMat.dispose();
      visual.chargeMat.dispose();
    }
    this.telegraphs.clear();

    for (const ex of this.explosions) {
      this.scene.remove(ex.group);
      ex.shockMat.dispose();
      ex.pillarMat.dispose();
    }
    this.explosions.length = 0;

    this.sharedPillarOuterGeo.dispose();
    this.sharedPillarInnerGeo.dispose();
    this.sharedPillarRingGeo.dispose();
    this.sharedTelegraphBorderGeo.dispose();
    this.sharedTelegraphDiscGeo.dispose();
    this.sharedExplosionShockGeo.dispose();
    this.sharedExplosionPillarGeo.dispose();
  }
}
