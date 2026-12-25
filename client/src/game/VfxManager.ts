/**
 * VfxManager: manages all transient 3D visual effects in the HD-2D scene:
 *   - Click-to-move ground ring indicator
 *   - 3D Base (Gold) & Job (Cyan) Level Up light pillars with expanding shockwaves
 *   - Mini-Boss & World Boss AoE red warning telegraphs & fiery detonation shockwaves
 *   - Complete 3D Skill VFX system for all 36 active skills across all 6 job lines / 18 classes
 *   - Rotating 3D Magic Cast Circles during skill casting
 *   - Crisp auto-attack & crit impact sparks
 */
import * as THREE from 'three';
import { SKILLS, clamp } from '@game/shared';
import type { BossTelegraphSnapshot, SkillId } from '@game/shared';

type SkillVfxArchetype =
  | 'slash_arc'
  | 'whirl_aoe'
  | 'lightning_bolt'
  | 'meteor_drop'
  | 'laser_beam'
  | 'barrage_aoe'
  | 'holy_nova'
  | 'heal_aura';

interface SkillVfxSpec {
  readonly archetype: SkillVfxArchetype;
  readonly primary: string;
  readonly secondary: string;
  readonly scale: number;
  readonly duration: number;
}

const SKILL_VFX_SPECS: Readonly<Record<SkillId, SkillVfxSpec>> = {
  // === Samurai / Rune Knight / Dragon Knight ===
  iaido_slash: { archetype: 'slash_arc', primary: '#ff3b5c', secondary: '#fde047', scale: 1.3, duration: 0.42 },
  sakura_whirl: { archetype: 'whirl_aoe', primary: '#f472b6', secondary: '#ffe4e6', scale: 1.25, duration: 0.65 },
  dragon_fang: { archetype: 'slash_arc', primary: '#ef4444', secondary: '#fb923c', scale: 1.5, duration: 0.48 },
  bushido_guard: { archetype: 'heal_aura', primary: '#f43f5e', secondary: '#fbbf24', scale: 1.15, duration: 0.8 },
  crimson_drive: { archetype: 'whirl_aoe', primary: '#dc2626', secondary: '#fbbf24', scale: 1.5, duration: 0.75 },
  dragon_breath: { archetype: 'meteor_drop', primary: '#ef4444', secondary: '#fde047', scale: 1.65, duration: 0.85 },

  // === Cyber Mage / High Wizard / Quantum Warlock ===
  plasma_bolt: { archetype: 'lightning_bolt', primary: '#a855f7', secondary: '#38f6ff', scale: 1.15, duration: 0.55 },
  nova_pulse: { archetype: 'holy_nova', primary: '#d946ef', secondary: '#38f6ff', scale: 1.35, duration: 0.65 },
  glitch_chain: { archetype: 'laser_beam', primary: '#e879f9', secondary: '#22d3ee', scale: 1.1, duration: 0.38 },
  data_barrier: { archetype: 'heal_aura', primary: '#38bdf8', secondary: '#c084fc', scale: 1.2, duration: 0.85 },
  meteor_storm: { archetype: 'meteor_drop', primary: '#f97316', secondary: '#fde047', scale: 1.55, duration: 0.85 },
  astral_collapse: { archetype: 'meteor_drop', primary: '#6366f1', secondary: '#38f6ff', scale: 1.8, duration: 0.95 },

  // === Neon Gunner / Cyber Sniper / Windhawk ===
  rapid_shot: { archetype: 'laser_beam', primary: '#22d3ee', secondary: '#fde047', scale: 0.95, duration: 0.28 },
  rail_snipe: { archetype: 'laser_beam', primary: '#fde047', secondary: '#38f6ff', scale: 1.55, duration: 0.42 },
  plasma_grenade: { archetype: 'barrage_aoe', primary: '#06b6d4', secondary: '#fbbf24', scale: 1.35, duration: 0.68 },
  stim_pack: { archetype: 'heal_aura', primary: '#34d399', secondary: '#fde047', scale: 1.1, duration: 0.75 },
  arrow_storm: { archetype: 'barrage_aoe', primary: '#34d399', secondary: '#a3e635', scale: 1.55, duration: 0.78 },
  orbital_barrage: { archetype: 'barrage_aoe', primary: '#38f6ff', secondary: '#facc15', scale: 1.85, duration: 0.92 },

  // === Rookie Brawler (Drifter) / Super Brawler / Hyper Novice ===
  nano_heal: { archetype: 'heal_aura', primary: '#34d399', secondary: '#38f6ff', scale: 1.15, duration: 0.82 },
  rift_strike: { archetype: 'slash_arc', primary: '#10b981', secondary: '#38f6ff', scale: 1.25, duration: 0.4 },
  chaos_wave: { archetype: 'whirl_aoe', primary: '#22d3ee', secondary: '#e879f9', scale: 1.3, duration: 0.65 },
  multiverse_burst: { archetype: 'holy_nova', primary: '#f59e0b', secondary: '#38f6ff', scale: 1.35, duration: 0.62 },
  chaos_meteor: { archetype: 'meteor_drop', primary: '#d946ef', secondary: '#fbbf24', scale: 1.55, duration: 0.82 },
  reality_break: { archetype: 'meteor_drop', primary: '#fbbf24', secondary: '#38f6ff', scale: 1.9, duration: 0.98 },

  // === Shadow Thief / Assassin Cross / Guillotine Cross ===
  double_stab: { archetype: 'slash_arc', primary: '#a855f7', secondary: '#f43f5e', scale: 1.15, duration: 0.34 },
  shadow_shuriken: { archetype: 'laser_beam', primary: '#c084fc', secondary: '#ffffff', scale: 1.05, duration: 0.32 },
  venom_burst: { archetype: 'whirl_aoe', primary: '#22c55e', secondary: '#9333ea', scale: 1.3, duration: 0.68 },
  shadow_step: { archetype: 'heal_aura', primary: '#9333ea', secondary: '#f472b6', scale: 1.15, duration: 0.75 },
  sonic_blow: { archetype: 'slash_arc', primary: '#7c3aed', secondary: '#fb7185', scale: 1.45, duration: 0.42 },
  cross_impact: { archetype: 'slash_arc', primary: '#be123c', secondary: '#e879f9', scale: 1.85, duration: 0.58 },

  // === Cyber Acolyte / High Priest / Arch Bishop ===
  holy_light: { archetype: 'lightning_bolt', primary: '#fde047', secondary: '#ffffff', scale: 1.25, duration: 0.58 },
  divine_heal: { archetype: 'heal_aura', primary: '#fde047', secondary: '#ffffff', scale: 1.35, duration: 0.9 },
  magnus_wave: { archetype: 'holy_nova', primary: '#facc15', secondary: '#38bdf8', scale: 1.45, duration: 0.72 },
  blessing_surge: { archetype: 'lightning_bolt', primary: '#38bdf8', secondary: '#fef08a', scale: 1.1, duration: 0.45 },
  sanctuary_pulse: { archetype: 'holy_nova', primary: '#34d399', secondary: '#fde047', scale: 1.6, duration: 0.85 },
  judex_nova: { archetype: 'holy_nova', primary: '#fbbf24', secondary: '#ffffff', scale: 1.9, duration: 0.95 },
};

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

interface TransientSkillEffect {
  readonly group: THREE.Group;
  readonly materials: THREE.MeshBasicMaterial[];
  readonly ownedGeometries: THREE.BufferGeometry[];
  age: number;
  readonly duration: number;
  readonly onUpdate: (t: number, dt: number) => void;
}

interface FootstepDustPuff {
  readonly mesh: THREE.Mesh<THREE.BoxGeometry, THREE.MeshBasicMaterial>;
  readonly vx: number;
  readonly vy: number;
  readonly vz: number;
  age: number;
  readonly duration: number;
}

interface CastCircleVisual {
  readonly casterId: string;
  readonly group: THREE.Group;
  readonly outerMat: THREE.MeshBasicMaterial;
  readonly innerMat: THREE.MeshBasicMaterial;
  readonly outerRing: THREE.Mesh;
  readonly innerRing: THREE.Mesh;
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

  // Shared Skill VFX Geometries (disposed cleanly on unmount)
  private readonly sharedSlashArcGeo: THREE.TorusGeometry;
  private readonly sharedSkillRingGeo: THREE.RingGeometry;
  private readonly sharedSkillDiscGeo: THREE.CircleGeometry;
  private readonly sharedSkillBoltGeo: THREE.CylinderGeometry;
  private readonly sharedSkillOrbGeo: THREE.IcosahedronGeometry;
  private readonly sharedSkillDomeGeo: THREE.SphereGeometry;
  private readonly sharedSkillBeamGeo: THREE.BoxGeometry;
  private readonly sharedSparkGeo: THREE.OctahedronGeometry;
  private readonly sharedDustGeo: THREE.BoxGeometry;

  private readonly pillars: LevelUpPillarEffect[] = [];
  private readonly telegraphs = new Map<string, BossTelegraphVisual>();
  private readonly explosions: BossExplosionEffect[] = [];
  private readonly skillEffects: TransientSkillEffect[] = [];
  private readonly castCircles = new Map<string, CastCircleVisual>();
  private readonly dustPuffs: FootstepDustPuff[] = [];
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

    this.sharedSlashArcGeo = new THREE.TorusGeometry(1.15, 0.14, 8, 24, Math.PI * 1.15);
    this.sharedSkillRingGeo = new THREE.RingGeometry(0.68, 1.0, 32);
    this.sharedSkillDiscGeo = new THREE.CircleGeometry(1.0, 32);
    this.sharedSkillBoltGeo = new THREE.CylinderGeometry(0.18, 0.36, 11, 10, 1, true);
    this.sharedSkillOrbGeo = new THREE.IcosahedronGeometry(0.65, 0);
    this.sharedSkillDomeGeo = new THREE.SphereGeometry(1.0, 18, 12, 0, Math.PI * 2, 0, Math.PI / 2);
    this.sharedSkillBeamGeo = new THREE.BoxGeometry(0.24, 0.24, 1.0);
    this.sharedSparkGeo = new THREE.OctahedronGeometry(0.18, 0);
    this.sharedDustGeo = new THREE.BoxGeometry(0.14, 0.14, 0.14);
  }

  /**
   * Emits lightweight pixel footstep dust puffs beneath running characters.
   */
  spawnFootstepDust(x: number, z: number, color = '#e2d8c5'): void {
    if (this.dustPuffs.length >= 44) return;
    for (let i = 0; i < 2; i += 1) {
      const mat = new THREE.MeshBasicMaterial({
        color,
        transparent: true,
        opacity: 0.58,
        depthWrite: false,
      });
      const mesh = new THREE.Mesh(this.sharedDustGeo, mat);
      const jitterX = (Math.random() - 0.5) * 0.35;
      const jitterZ = (Math.random() - 0.5) * 0.35;
      mesh.position.set(x + jitterX, 0.1, z + jitterZ);
      this.scene.add(mesh);
      this.dustPuffs.push({
        mesh,
        vx: (Math.random() - 0.5) * 0.9,
        vy: 0.75 + Math.random() * 0.55,
        vz: (Math.random() - 0.5) * 0.9,
        age: 0,
        duration: 0.36 + Math.random() * 0.14,
      });
    }
  }

  private makeAddMat(color: string, opacity: number): THREE.MeshBasicMaterial {
    return new THREE.MeshBasicMaterial({
      color,
      transparent: true,
      opacity,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
  }

  showClickMarker(x: number, z: number): void {
    this.clickMarker.position.set(x, 0.08, z);
    this.clickMarker.visible = true;
    this.clickMarkerAge = 0;
  }

  /**
   * Starts a rotating 3D Magic Rune Circle beneath a casting player's feet.
   */
  startCastCircle(
    casterId: string,
    x: number,
    z: number,
    skillId: SkillId,
    durationMs: number,
  ): void {
    this.stopCastCircle(casterId);
    const spec = SKILL_VFX_SPECS[skillId];
    const group = new THREE.Group();
    group.position.set(x, 0.08, z);

    const outerMat = this.makeAddMat(spec.primary, 0.85);
    const outerRing = new THREE.Mesh(this.sharedSkillRingGeo, outerMat);
    outerRing.rotation.x = -Math.PI / 2;
    outerRing.scale.set(1.45, 1.45, 1);
    group.add(outerRing);

    const innerMat = this.makeAddMat(spec.secondary, 0.65);
    const innerRing = new THREE.Mesh(this.sharedPillarRingGeo, innerMat);
    innerRing.rotation.x = -Math.PI / 2;
    innerRing.position.y = 0.02;
    innerRing.scale.set(0.85, 0.85, 1);
    group.add(innerRing);

    this.scene.add(group);
    this.castCircles.set(casterId, {
      casterId,
      group,
      outerMat,
      innerMat,
      outerRing,
      innerRing,
      age: 0,
      duration: Math.max(0.2, durationMs / 1000),
    });
  }

  stopCastCircle(casterId: string): void {
    const existing = this.castCircles.get(casterId);
    if (!existing) return;
    this.scene.remove(existing.group);
    existing.outerMat.dispose();
    existing.innerMat.dispose();
    this.castCircles.delete(casterId);
  }

  /** Crisp impact burst for normal / crit auto-attacks. */
  spawnHitSpark(x: number, z: number, crit: boolean): void {
    const group = new THREE.Group();
    group.position.set(x, 1.0, z);
    const mats: THREE.MeshBasicMaterial[] = [];

    const ringMat = this.makeAddMat(crit ? '#fde047' : '#ffffff', crit ? 0.92 : 0.72);
    mats.push(ringMat);
    const ring = new THREE.Mesh(this.sharedSkillRingGeo, ringMat);
    ring.rotation.x = -Math.PI / 2;
    group.add(ring);

    const sparks: Array<{ mesh: THREE.Mesh; vx: number; vy: number; vz: number }> = [];
    const count = crit ? 6 : 3;
    for (let i = 0; i < count; i += 1) {
      const m = this.makeAddMat(i % 2 === 0 ? (crit ? '#fde047' : '#fff7ed') : '#fb7185', 0.9);
      mats.push(m);
      const mesh = new THREE.Mesh(this.sharedSparkGeo, m);
      const ang = (i / count) * Math.PI * 2 + 0.4;
      const spd = crit ? 3.4 : 2.1;
      sparks.push({ mesh, vx: Math.cos(ang) * spd, vy: 1.2 + (i % 3) * 0.7, vz: Math.sin(ang) * spd });
      group.add(mesh);
    }

    this.scene.add(group);
    this.skillEffects.push({
      group,
      materials: mats,
      ownedGeometries: [],
      age: 0,
      duration: crit ? 0.36 : 0.24,
      onUpdate: (t, dt) => {
        const s = (crit ? 0.5 : 0.3) + t * (crit ? 1.45 : 0.75);
        ring.scale.set(s, s, 1);
        ringMat.opacity = (1 - t) * (crit ? 0.9 : 0.7);
        for (const sp of sparks) {
          sp.mesh.position.x += sp.vx * dt;
          sp.mesh.position.y += sp.vy * dt;
          sp.mesh.position.z += sp.vz * dt;
          sp.vy -= 6.5 * dt;
          sp.mesh.rotation.y += dt * 10;
          sp.mesh.scale.setScalar(Math.max(0.05, (1 - t) * (crit ? 1.2 : 0.8)));
        }
      },
    });
  }

  /**
   * Spawns a bespoke 3D HD-2D visual effect for any of the 36 active job skills.
   */
  spawnSkillEffect(
    skillId: SkillId,
    originX: number,
    originZ: number,
    targetX: number,
    targetZ: number,
  ): void {
    const spec = SKILL_VFX_SPECS[skillId];
    const skillDef = SKILLS[skillId];
    const aoeR = skillDef.aoeRadius ?? 0;

    switch (spec.archetype) {
      case 'slash_arc':
        this.spawnSlashArc(spec, targetX, targetZ, originX, originZ);
        break;
      case 'whirl_aoe':
        this.spawnWhirlAoe(spec, targetX, targetZ, Math.max(2.6, aoeR));
        break;
      case 'lightning_bolt':
        this.spawnLightningBolt(spec, targetX, targetZ);
        break;
      case 'meteor_drop':
        this.spawnMeteorDrop(spec, targetX, targetZ, Math.max(3.2, aoeR));
        break;
      case 'laser_beam':
        this.spawnLaserBeam(spec, originX, originZ, targetX, targetZ);
        break;
      case 'barrage_aoe':
        this.spawnBarrageAoe(spec, targetX, targetZ, Math.max(3.2, aoeR));
        break;
      case 'holy_nova':
        this.spawnHolyNova(spec, targetX, targetZ, Math.max(2.8, aoeR));
        break;
      case 'heal_aura':
        this.spawnHealAura(spec, targetX, targetZ);
        break;
    }
  }

  private spawnSlashArc(
    spec: SkillVfxSpec,
    tx: number,
    tz: number,
    ox: number,
    oz: number,
  ): void {
    const group = new THREE.Group();
    group.position.set(tx, 1.05, tz);
    const yaw = Math.atan2(tx - ox, tz - oz);
    group.rotation.y = yaw;

    const mats: THREE.MeshBasicMaterial[] = [];
    const primaryMat = this.makeAddMat(spec.primary, 0.95);
    const secondaryMat = this.makeAddMat(spec.secondary, 0.9);
    const ringMat = this.makeAddMat(spec.primary, 0.8);
    mats.push(primaryMat, secondaryMat, ringMat);

    const arc1 = new THREE.Mesh(this.sharedSlashArcGeo, primaryMat);
    arc1.rotation.set(Math.PI / 2.2, 0, -0.45);
    group.add(arc1);

    const arc2 = new THREE.Mesh(this.sharedSlashArcGeo, secondaryMat);
    arc2.rotation.set(-Math.PI / 2.6, 0.4, 0.55);
    arc2.scale.setScalar(0.82);
    group.add(arc2);

    const groundRing = new THREE.Mesh(this.sharedSkillRingGeo, ringMat);
    groundRing.rotation.x = -Math.PI / 2;
    groundRing.position.y = -0.95;
    group.add(groundRing);

    this.scene.add(group);
    this.skillEffects.push({
      group,
      materials: mats,
      ownedGeometries: [],
      age: 0,
      duration: spec.duration,
      onUpdate: (t, dt) => {
        const s = spec.scale * (0.65 + t * 0.95);
        arc1.scale.setScalar(s);
        arc1.rotation.z += dt * 11;
        arc2.scale.setScalar(s * 0.88);
        arc2.rotation.z -= dt * 13;
        groundRing.scale.setScalar(spec.scale * (0.5 + t * 1.4));
        const fade = Math.max(0, 1 - t);
        primaryMat.opacity = fade * 0.95;
        secondaryMat.opacity = fade * 0.9;
        ringMat.opacity = fade * 0.72;
      },
    });
  }

  private spawnWhirlAoe(spec: SkillVfxSpec, x: number, z: number, radius: number): void {
    const group = new THREE.Group();
    group.position.set(x, 0.1, z);
    const mats: THREE.MeshBasicMaterial[] = [];

    const ringMat = this.makeAddMat(spec.primary, 0.9);
    const discMat = this.makeAddMat(spec.secondary, 0.32);
    const arcMat = this.makeAddMat(spec.secondary, 0.92);
    mats.push(ringMat, discMat, arcMat);

    const ring = new THREE.Mesh(this.sharedSkillRingGeo, ringMat);
    ring.rotation.x = -Math.PI / 2;
    group.add(ring);

    const disc = new THREE.Mesh(this.sharedSkillDiscGeo, discMat);
    disc.rotation.x = -Math.PI / 2;
    disc.position.y = 0.02;
    group.add(disc);

    const blades: THREE.Mesh[] = [];
    for (let i = 0; i < 4; i += 1) {
      const blade = new THREE.Mesh(this.sharedSlashArcGeo, i % 2 === 0 ? ringMat : arcMat);
      blade.position.y = 0.65 + i * 0.32;
      blade.rotation.x = Math.PI / 2;
      blade.rotation.z = (i * Math.PI) / 2;
      blades.push(blade);
      group.add(blade);
    }

    this.scene.add(group);
    this.skillEffects.push({
      group,
      materials: mats,
      ownedGeometries: [],
      age: 0,
      duration: spec.duration,
      onUpdate: (t, dt) => {
        const r = radius * (0.35 + t * 0.78);
        ring.scale.set(r, r, 1);
        disc.scale.set(r * 0.92, r * 0.92, 1);
        for (let i = 0; i < blades.length; i += 1) {
          const b = blades[i];
          if (!b) continue;
          b.rotation.z += dt * (10 + i * 2.5);
          b.position.y = 0.45 + i * 0.28 + t * 1.1;
          b.scale.setScalar((radius / 2.2) * (0.55 + t * 0.65));
        }
        const fade = Math.max(0, 1 - t);
        ringMat.opacity = fade * 0.9;
        discMat.opacity = fade * 0.34;
        arcMat.opacity = fade * 0.92;
      },
    });
  }

  private spawnLightningBolt(spec: SkillVfxSpec, x: number, z: number): void {
    const group = new THREE.Group();
    group.position.set(x, 0, z);
    const mats: THREE.MeshBasicMaterial[] = [];

    const outerMat = this.makeAddMat(spec.primary, 0.92);
    const coreMat = this.makeAddMat(spec.secondary, 0.98);
    const ringMat = this.makeAddMat(spec.primary, 0.9);
    mats.push(outerMat, coreMat, ringMat);

    const outerBolt = new THREE.Mesh(this.sharedSkillBoltGeo, outerMat);
    outerBolt.position.y = 5.5;
    group.add(outerBolt);

    const coreBolt = new THREE.Mesh(this.sharedSkillBoltGeo, coreMat);
    coreBolt.position.y = 5.5;
    coreBolt.scale.set(0.45, 1, 0.45);
    group.add(coreBolt);

    const impactRing = new THREE.Mesh(this.sharedSkillRingGeo, ringMat);
    impactRing.rotation.x = -Math.PI / 2;
    impactRing.position.y = 0.1;
    group.add(impactRing);

    const impactOrb = new THREE.Mesh(this.sharedSkillOrbGeo, coreMat);
    impactOrb.position.y = 0.9;
    group.add(impactOrb);

    this.scene.add(group);
    this.skillEffects.push({
      group,
      materials: mats,
      ownedGeometries: [],
      age: 0,
      duration: spec.duration,
      onUpdate: (t, dt) => {
        const flicker = 0.78 + Math.sin(t * 48) * 0.22;
        const w = spec.scale * (1.25 - t * 0.75);
        outerBolt.scale.set(w, 1, w);
        coreBolt.scale.set(w * 0.45, 1, w * 0.45);
        outerBolt.rotation.y += dt * 12;

        const r = spec.scale * (0.6 + t * 2.1);
        impactRing.scale.set(r, r, 1);
        impactOrb.scale.setScalar(spec.scale * (1.2 - t * 0.9));
        impactOrb.rotation.y += dt * 9;

        const fade = Math.max(0, 1 - t);
        outerMat.opacity = fade * 0.92 * flicker;
        coreMat.opacity = fade * 0.98;
        ringMat.opacity = fade * 0.88;
      },
    });
  }

  private spawnMeteorDrop(spec: SkillVfxSpec, x: number, z: number, radius: number): void {
    const group = new THREE.Group();
    group.position.set(x, 0, z);
    const mats: THREE.MeshBasicMaterial[] = [];

    const meteorMat = this.makeAddMat(spec.primary, 0.95);
    const coreMat = this.makeAddMat(spec.secondary, 0.98);
    const shockMat = this.makeAddMat(spec.primary, 0.9);
    const domeMat = this.makeAddMat(spec.secondary, 0.52);
    mats.push(meteorMat, coreMat, shockMat, domeMat);

    const meteor = new THREE.Mesh(this.sharedSkillOrbGeo, meteorMat);
    meteor.position.set(2.5, 11.5, -2.0);
    meteor.scale.setScalar(spec.scale * 1.15);
    group.add(meteor);

    const core = new THREE.Mesh(this.sharedSkillOrbGeo, coreMat);
    core.scale.setScalar(0.65);
    meteor.add(core);

    const shockRing = new THREE.Mesh(this.sharedSkillRingGeo, shockMat);
    shockRing.rotation.x = -Math.PI / 2;
    shockRing.position.y = 0.12;
    shockRing.visible = false;
    group.add(shockRing);

    const dome = new THREE.Mesh(this.sharedSkillDomeGeo, domeMat);
    dome.position.y = 0.08;
    dome.visible = false;
    group.add(dome);

    this.scene.add(group);
    this.skillEffects.push({
      group,
      materials: mats,
      ownedGeometries: [],
      age: 0,
      duration: spec.duration,
      onUpdate: (t, dt) => {
        const impactAt = 0.34;
        if (t < impactAt) {
          const dropT = t / impactAt;
          meteor.position.set(
            THREE.MathUtils.lerp(2.5, 0, dropT),
            THREE.MathUtils.lerp(11.5, 0.8, dropT * dropT),
            THREE.MathUtils.lerp(-2.0, 0, dropT),
          );
          meteor.rotation.x += dt * 8;
          meteor.rotation.y += dt * 10;
        } else {
          const blastT = (t - impactAt) / (1 - impactAt);
          meteor.visible = blastT < 0.25;
          shockRing.visible = true;
          dome.visible = true;

          const r = radius * (0.28 + blastT * 0.95);
          shockRing.scale.set(r, r, 1);
          dome.scale.set(r * 0.82, r * 0.55, r * 0.82);

          const fade = Math.max(0, 1 - blastT);
          shockMat.opacity = fade * 0.95;
          domeMat.opacity = fade * 0.55;
          meteorMat.opacity = fade;
          coreMat.opacity = fade;
        }
      },
    });
  }

  private spawnLaserBeam(
    spec: SkillVfxSpec,
    ox: number,
    oz: number,
    tx: number,
    tz: number,
  ): void {
    const group = new THREE.Group();
    const dx = tx - ox;
    const dz = tz - oz;
    const dist = Math.max(0.8, Math.hypot(dx, dz));
    const midX = (ox + tx) * 0.5;
    const midZ = (oz + tz) * 0.5;
    const yaw = Math.atan2(dx, dz);

    const mats: THREE.MeshBasicMaterial[] = [];
    const beamMat = this.makeAddMat(spec.primary, 0.95);
    const coreMat = this.makeAddMat(spec.secondary, 0.98);
    const flashMat = this.makeAddMat(spec.secondary, 0.92);
    mats.push(beamMat, coreMat, flashMat);

    const beam = new THREE.Mesh(this.sharedSkillBeamGeo, beamMat);
    beam.position.set(midX, 1.05, midZ);
    beam.rotation.y = yaw;
    beam.scale.set(spec.scale * 0.95, spec.scale * 0.95, dist);
    group.add(beam);

    const core = new THREE.Mesh(this.sharedSkillBeamGeo, coreMat);
    core.position.set(midX, 1.05, midZ);
    core.rotation.y = yaw;
    core.scale.set(spec.scale * 0.4, spec.scale * 0.4, dist);
    group.add(core);

    const impact = new THREE.Mesh(this.sharedSkillOrbGeo, flashMat);
    impact.position.set(tx, 1.05, tz);
    group.add(impact);

    this.scene.add(group);
    this.skillEffects.push({
      group,
      materials: mats,
      ownedGeometries: [],
      age: 0,
      duration: spec.duration,
      onUpdate: (t, dt) => {
        const fade = Math.max(0, 1 - t);
        const thickness = spec.scale * Math.max(0.08, fade);
        beam.scale.set(thickness * 0.95, thickness * 0.95, dist);
        core.scale.set(thickness * 0.4, thickness * 0.4, dist);
        impact.scale.setScalar(spec.scale * (0.45 + t * 1.15));
        impact.rotation.y += dt * 14;
        beamMat.opacity = fade * 0.95;
        coreMat.opacity = fade * 0.98;
        flashMat.opacity = fade * 0.9;
      },
    });
  }

  private spawnBarrageAoe(spec: SkillVfxSpec, x: number, z: number, radius: number): void {
    const group = new THREE.Group();
    group.position.set(x, 0, z);
    const mats: THREE.MeshBasicMaterial[] = [];

    const ringMat = this.makeAddMat(spec.primary, 0.88);
    const boltMat = this.makeAddMat(spec.secondary, 0.95);
    const domeMat = this.makeAddMat(spec.primary, 0.42);
    mats.push(ringMat, boltMat, domeMat);

    const ring = new THREE.Mesh(this.sharedSkillRingGeo, ringMat);
    ring.rotation.x = -Math.PI / 2;
    ring.position.y = 0.1;
    group.add(ring);

    const dome = new THREE.Mesh(this.sharedSkillDomeGeo, domeMat);
    dome.position.y = 0.08;
    group.add(dome);

    const bolts: Array<{ mesh: THREE.Mesh; startY: number }> = [];
    for (let i = 0; i < 6; i += 1) {
      const ang = (i / 6) * Math.PI * 2;
      const dist = i === 0 ? 0 : radius * 0.55;
      const b = new THREE.Mesh(this.sharedSkillBoltGeo, i % 2 === 0 ? boltMat : ringMat);
      const startY = 8.5 + (i % 3) * 2.2;
      b.position.set(Math.cos(ang) * dist, startY, Math.sin(ang) * dist);
      b.scale.set(0.45, 0.55, 0.45);
      bolts.push({ mesh: b, startY });
      group.add(b);
    }

    this.scene.add(group);
    this.skillEffects.push({
      group,
      materials: mats,
      ownedGeometries: [],
      age: 0,
      duration: spec.duration,
      onUpdate: (t) => {
        const r = radius * (0.4 + t * 0.75);
        ring.scale.set(r, r, 1);
        dome.scale.set(r * 0.85, r * 0.48, r * 0.85);
        for (const item of bolts) {
          item.mesh.position.y = THREE.MathUtils.lerp(item.startY, 1.5, Math.min(1, t * 1.9));
        }
        const fade = Math.max(0, 1 - t);
        ringMat.opacity = fade * 0.88;
        boltMat.opacity = fade * 0.95;
        domeMat.opacity = fade * 0.42;
      },
    });
  }

  private spawnHolyNova(spec: SkillVfxSpec, x: number, z: number, radius: number): void {
    const group = new THREE.Group();
    group.position.set(x, 0, z);
    const mats: THREE.MeshBasicMaterial[] = [];

    const ringMat = this.makeAddMat(spec.primary, 0.94);
    const innerMat = this.makeAddMat(spec.secondary, 0.92);
    const pillarMat = this.makeAddMat(spec.primary, 0.65);
    mats.push(ringMat, innerMat, pillarMat);

    const outerRing = new THREE.Mesh(this.sharedSkillRingGeo, ringMat);
    outerRing.rotation.x = -Math.PI / 2;
    outerRing.position.y = 0.1;
    group.add(outerRing);

    const halo = new THREE.Mesh(this.sharedPillarRingGeo, innerMat);
    halo.rotation.x = -Math.PI / 2;
    halo.position.y = 0.4;
    group.add(halo);

    const pillar = new THREE.Mesh(this.sharedExplosionPillarGeo, pillarMat);
    pillar.position.y = 3.25;
    group.add(pillar);

    this.scene.add(group);
    this.skillEffects.push({
      group,
      materials: mats,
      ownedGeometries: [],
      age: 0,
      duration: spec.duration,
      onUpdate: (t, dt) => {
        const r = radius * (0.3 + t * 0.9);
        outerRing.scale.set(r, r, 1);
        halo.scale.set(r * 0.65, r * 0.65, 1);
        halo.position.y = 0.4 + t * 3.8;
        halo.rotation.z += dt * 4;

        const pScale = radius * (0.28 + t * 0.45);
        pillar.scale.set(pScale, Math.max(0.25, 1.25 - t * 0.55), pScale);
        pillar.rotation.y += dt * 3;

        const fade = Math.max(0, 1 - t);
        ringMat.opacity = fade * 0.94;
        innerMat.opacity = fade * 0.92;
        pillarMat.opacity = fade * 0.65;
      },
    });
  }

  private spawnHealAura(spec: SkillVfxSpec, x: number, z: number): void {
    const group = new THREE.Group();
    group.position.set(x, 0, z);
    const mats: THREE.MeshBasicMaterial[] = [];

    const ringMat = this.makeAddMat(spec.primary, 0.9);
    const ring2Mat = this.makeAddMat(spec.secondary, 0.85);
    const domeMat = this.makeAddMat(spec.primary, 0.32);
    mats.push(ringMat, ring2Mat, domeMat);

    const ring1 = new THREE.Mesh(this.sharedSkillRingGeo, ringMat);
    ring1.rotation.x = -Math.PI / 2;
    ring1.position.y = 0.12;
    group.add(ring1);

    const ring2 = new THREE.Mesh(this.sharedSkillRingGeo, ring2Mat);
    ring2.rotation.x = -Math.PI / 2;
    ring2.position.y = 0.5;
    group.add(ring2);

    const dome = new THREE.Mesh(this.sharedSkillDomeGeo, domeMat);
    dome.position.y = 0.08;
    group.add(dome);

    const motes: THREE.Mesh[] = [];
    for (let i = 0; i < 6; i += 1) {
      const mote = new THREE.Mesh(this.sharedSparkGeo, i % 2 === 0 ? ringMat : ring2Mat);
      motes.push(mote);
      group.add(mote);
    }

    this.scene.add(group);
    this.skillEffects.push({
      group,
      materials: mats,
      ownedGeometries: [],
      age: 0,
      duration: spec.duration,
      onUpdate: (t) => {
        const s = spec.scale * (0.85 + t * 0.55);
        ring1.scale.set(s, s, 1);
        ring1.position.y = 0.12 + t * 2.2;
        ring2.scale.set(s * 0.78, s * 0.78, 1);
        ring2.position.y = 0.4 + t * 2.8;
        dome.scale.set(s * 0.95, s * 1.1, s * 0.95);

        for (let i = 0; i < motes.length; i += 1) {
          const mote = motes[i];
          if (!mote) continue;
          const ang = (i / motes.length) * Math.PI * 2 + t * 5.2;
          const rad = spec.scale * 0.85;
          mote.position.set(Math.cos(ang) * rad, 0.3 + t * 2.6 + (i % 2) * 0.35, Math.sin(ang) * rad);
          mote.scale.setScalar(Math.max(0.05, 1 - t));
        }

        const fade = Math.max(0, 1 - t);
        ringMat.opacity = fade * 0.9;
        ring2Mat.opacity = fade * 0.85;
        domeMat.opacity = fade * 0.35;
      },
    });
  }

  spawnLevelUpPillar(x: number, z: number, kind: 'base' | 'job'): void {
    const mainColor = kind === 'base' ? '#ffd84a' : '#38f6ff';
    const coreColor = kind === 'base' ? '#fff7cc' : '#dcfbff';

    const group = new THREE.Group();
    group.position.set(x, 0, z);

    const outerMat = this.makeAddMat(mainColor, 0.72);
    const outerMesh = new THREE.Mesh(this.sharedPillarOuterGeo, outerMat);
    outerMesh.position.y = 7;
    group.add(outerMesh);

    const innerMat = this.makeAddMat(coreColor, 0.92);
    const innerMesh = new THREE.Mesh(this.sharedPillarInnerGeo, innerMat);
    innerMesh.position.y = 7;
    group.add(innerMesh);

    const ringMat = this.makeAddMat(mainColor, 0.9);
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
   * Synchronizes active Mini-Boss & World Boss AoE red warning rings at 60 FPS
   * so the inner danger fill expands smoothly until `detonatesAt`.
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

    const shockMat = this.makeAddMat('#ff4d4d', 0.92);
    const shockMesh = new THREE.Mesh(this.sharedExplosionShockGeo, shockMat);
    shockMesh.rotation.x = -Math.PI / 2;
    shockMesh.position.y = 0.12;
    group.add(shockMesh);

    const pillarMat = this.makeAddMat('#ff2442', 0.75);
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

    for (const [casterId, circle] of this.castCircles.entries()) {
      circle.age += dt;
      if (circle.age >= circle.duration + 0.15) {
        this.stopCastCircle(casterId);
        continue;
      }
      const p = clamp(circle.age / circle.duration, 0, 1);
      circle.outerRing.rotation.z += dt * 3.2;
      circle.innerRing.rotation.z -= dt * 4.8;
      const pulse = 1.0 + Math.sin(circle.age * 10) * 0.08;
      circle.group.scale.set(pulse, 1, pulse);
      circle.outerMat.opacity = 0.55 + p * 0.4;
      circle.innerMat.opacity = 0.4 + p * 0.45;
    }

    for (let i = this.skillEffects.length - 1; i >= 0; i -= 1) {
      const fx = this.skillEffects[i];
      if (!fx) continue;
      fx.age += dt;
      if (fx.age >= fx.duration) {
        this.scene.remove(fx.group);
        for (const m of fx.materials) m.dispose();
        for (const g of fx.ownedGeometries) g.dispose();
        this.skillEffects.splice(i, 1);
        continue;
      }
      fx.onUpdate(clamp(fx.age / fx.duration, 0, 1), dt);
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

    for (let i = this.dustPuffs.length - 1; i >= 0; i -= 1) {
      const puff = this.dustPuffs[i];
      if (!puff) continue;
      puff.age += dt;
      if (puff.age >= puff.duration) {
        this.scene.remove(puff.mesh);
        puff.mesh.material.dispose();
        this.dustPuffs.splice(i, 1);
        continue;
      }
      const t = puff.age / puff.duration;
      puff.mesh.position.x += puff.vx * dt;
      puff.mesh.position.y += puff.vy * (1 - t * 0.7) * dt;
      puff.mesh.position.z += puff.vz * dt;
      const sc = 0.75 + t * 0.85;
      puff.mesh.scale.set(sc, sc, sc);
      puff.mesh.material.opacity = Math.max(0, (1 - t) * 0.58);
    }
  }

  dispose(): void {
    this.scene.remove(this.clickMarker);
    this.clickMarker.geometry.dispose();
    this.clickMarker.material.dispose();

    for (const casterId of Array.from(this.castCircles.keys())) {
      this.stopCastCircle(casterId);
    }

    for (const fx of this.skillEffects) {
      this.scene.remove(fx.group);
      for (const m of fx.materials) m.dispose();
      for (const g of fx.ownedGeometries) g.dispose();
    }
    this.skillEffects.length = 0;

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

    for (const puff of this.dustPuffs) {
      this.scene.remove(puff.mesh);
      puff.mesh.material.dispose();
    }
    this.dustPuffs.length = 0;

    this.sharedPillarOuterGeo.dispose();
    this.sharedPillarInnerGeo.dispose();
    this.sharedPillarRingGeo.dispose();
    this.sharedTelegraphBorderGeo.dispose();
    this.sharedTelegraphDiscGeo.dispose();
    this.sharedExplosionShockGeo.dispose();
    this.sharedExplosionPillarGeo.dispose();

    this.sharedSlashArcGeo.dispose();
    this.sharedSkillRingGeo.dispose();
    this.sharedSkillDiscGeo.dispose();
    this.sharedSkillBoltGeo.dispose();
    this.sharedSkillOrbGeo.dispose();
    this.sharedSkillDomeGeo.dispose();
    this.sharedSkillBeamGeo.dispose();
    this.sharedSparkGeo.dispose();
    this.sharedDustGeo.dispose();
  }
}
