/**
 * Shared HD-2D atmosphere & lighting helpers for SceneBuilder and RealmScenes:
 *   - Tight 30x30 texel-snapped DirectionalLight shadow frustum
 *   - Dynamic atmospheric dust / ember / data-mote particles synced to Day/Night & Chaos Field Shift
 *   - Wind-swaying InstancedMesh grass tufts with Low/Medium/High quality scaling
 *   - Low-roughness reflective wet stone / puddle accents for night neon reflections
 *   - Organic multi-harmonic lantern / neon PointLight flicker
 */
import * as THREE from 'three';
import type { FieldEventId, MapDef } from '@game/shared';
import type { DayNightMode } from './SceneBuilder';

type MapBounds = MapDef['bounds'];

export type SceneQualityTier = 'low' | 'medium' | 'high';

export const TIGHT_SHADOW_EXTENT = 15; // 30x30 world units around the player

export function configureTightShadowCamera(
  sunLight: THREE.DirectionalLight,
  mapSize = 2048,
): void {
  sunLight.shadow.mapSize.set(mapSize, mapSize);
  sunLight.shadow.camera.near = 2;
  sunLight.shadow.camera.far = 95;
  sunLight.shadow.camera.left = -TIGHT_SHADOW_EXTENT;
  sunLight.shadow.camera.right = TIGHT_SHADOW_EXTENT;
  sunLight.shadow.camera.top = TIGHT_SHADOW_EXTENT;
  sunLight.shadow.camera.bottom = -TIGHT_SHADOW_EXTENT;
  sunLight.shadow.bias = -0.00045;
  sunLight.shadow.normalBias = 0.025;
  sunLight.shadow.camera.updateProjectionMatrix();
}

export function updateSnappedSunShadow(
  sunLight: THREE.DirectionalLight,
  focusX: number,
  focusZ: number,
  sunOffset: THREE.Vector3,
): void {
  const mapWidth = Math.max(256, sunLight.shadow.mapSize.x);
  const texelWorld = (TIGHT_SHADOW_EXTENT * 2) / mapWidth;
  const snappedX = Math.round(focusX / texelWorld) * texelWorld;
  const snappedZ = Math.round(focusZ / texelWorld) * texelWorld;
  sunLight.target.position.set(snappedX, 0, snappedZ);
  sunLight.position.set(
    snappedX + sunOffset.x,
    sunOffset.y,
    snappedZ + sunOffset.z,
  );
  sunLight.target.updateMatrixWorld();
}

export function computeOrganicFlicker(elapsed: number, index: number): number {
  const p = index * 1.73;
  return 0.9 + Math.sin(elapsed * 5.2 + p) * 0.06 + Math.sin(elapsed * 13.7 + p * 2.1) * 0.04;
}

export interface AtmosphericParticlesHandle {
  readonly points: THREE.Points<THREE.BufferGeometry, THREE.PointsMaterial>;
  readonly setQuality: (tier: SceneQualityTier) => void;
  readonly update: (
    mode: DayNightMode,
    fieldEvent: FieldEventId | null,
    dt: number,
    elapsed: number,
  ) => void;
  readonly dispose: () => void;
}

const FIELD_PARTICLE_COLORS: Readonly<Record<FieldEventId, string>> = {
  blood_moon: '#ff4d6d',
  gold_rush: '#fde047',
  cyber_overclock: '#38f6ff',
  crit_storm: '#d946ef',
  pixel_peace: '#86efac',
};

export function createAtmosphericParticles(
  bounds: MapBounds,
  dayColorHex = '#fff8dc',
  nightColorHex = '#7dd3fc',
  maxCount = 150,
): AtmosphericParticlesHandle {
  const positions = new Float32Array(maxCount * 3);
  const phases = new Float32Array(maxCount);
  const speeds = new Float32Array(maxCount);

  let seed = 90210;
  const nextRand = (): number => {
    seed = (seed * 16807) % 2147483647;
    return seed / 2147483647;
  };

  const width = bounds.maxX - bounds.minX;
  const depth = bounds.maxZ - bounds.minZ;
  for (let i = 0; i < maxCount; i += 1) {
    positions[i * 3] = bounds.minX + nextRand() * width;
    positions[i * 3 + 1] = 0.6 + nextRand() * 6.5;
    positions[i * 3 + 2] = bounds.minZ + nextRand() * depth;
    phases[i] = nextRand() * Math.PI * 2;
    speeds[i] = 0.35 + nextRand() * 0.65;
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));

  const mat = new THREE.PointsMaterial({
    color: dayColorHex,
    size: 0.2,
    transparent: true,
    opacity: 0.68,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    sizeAttenuation: true,
  });

  const points = new THREE.Points(geo, mat);
  points.frustumCulled = false;

  const dayCol = new THREE.Color(dayColorHex);
  const nightCol = new THREE.Color(nightColorHex);
  const fieldCol = new THREE.Color();
  const targetCol = new THREE.Color();
  let activeCount = maxCount;

  const setQuality = (tier: SceneQualityTier): void => {
    activeCount = tier === 'low' ? 0 : tier === 'medium' ? Math.floor(maxCount * 0.5) : maxCount;
    geo.setDrawRange(0, activeCount);
    points.visible = activeCount > 0;
  };

  const update = (
    mode: DayNightMode,
    fieldEvent: FieldEventId | null,
    dt: number,
    elapsed: number,
  ): void => {
    if (activeCount <= 0) return;

    targetCol.copy(mode === 'night' ? nightCol : dayCol);
    let riseSpeed = mode === 'night' ? 0.55 : 0.28;
    let driftSpeed = mode === 'night' ? 0.45 : 0.35;

    if (fieldEvent !== null) {
      fieldCol.set(FIELD_PARTICLE_COLORS[fieldEvent]);
      targetCol.lerp(fieldCol, 0.78);
      if (fieldEvent === 'blood_moon' || fieldEvent === 'crit_storm') {
        riseSpeed = 1.05;
        driftSpeed = 0.85;
      } else if (fieldEvent === 'cyber_overclock') {
        riseSpeed = 1.25;
        driftSpeed = 0.25;
      }
    }

    mat.color.lerp(targetCol, Math.min(1, dt * 3));
    mat.opacity = THREE.MathUtils.lerp(
      mat.opacity,
      mode === 'night' || fieldEvent !== null ? 0.78 : 0.48,
      Math.min(1, dt * 3),
    );

    const posAttr = geo.getAttribute('position') as THREE.BufferAttribute;
    const arr = posAttr.array as Float32Array;
    for (let i = 0; i < activeCount; i += 1) {
      const idx = i * 3;
      const ph = phases[i] ?? 0;
      const spd = speeds[i] ?? 0.5;

      let x = (arr[idx] ?? 0) + Math.sin(elapsed * 0.7 + ph) * driftSpeed * spd * dt;
      let y = (arr[idx + 1] ?? 1) + riseSpeed * spd * dt;
      let z = (arr[idx + 2] ?? 0) + Math.cos(elapsed * 0.55 + ph) * driftSpeed * spd * dt;

      if (y > 7.6) y = 0.45;
      if (x < bounds.minX) x = bounds.maxX;
      else if (x > bounds.maxX) x = bounds.minX;
      if (z < bounds.minZ) z = bounds.maxZ;
      else if (z > bounds.maxZ) z = bounds.minZ;

      arr[idx] = x;
      arr[idx + 1] = y;
      arr[idx + 2] = z;
    }
    posAttr.needsUpdate = true;
  };

  const dispose = (): void => {
    geo.dispose();
    mat.dispose();
  };

  return { points, setQuality, update, dispose };
}

export interface InstancedGrassHandle {
  readonly mesh: THREE.InstancedMesh<THREE.BufferGeometry, THREE.MeshStandardMaterial>;
  readonly setQuality: (tier: SceneQualityTier) => void;
  readonly update: (elapsed: number) => void;
  readonly dispose: () => void;
}

export function createInstancedSwayingGrass(
  bounds: MapBounds,
  maxCount: number,
  colorHex: string,
  excludeCenterRadius = 7.5,
  roadHalfWidth = 3.2,
): InstancedGrassHandle {
  // Lightweight crossed grass blade geometry
  const bladeGeo = new THREE.PlaneGeometry(0.48, 0.56);
  bladeGeo.translate(0, 0.28, 0);

  const canvas = document.createElement('canvas');
  canvas.width = 16;
  canvas.height = 16;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.clearRect(0, 0, 16, 16);
    const drawBlade = (bx: number, bh: number, col: string): void => {
      ctx.fillStyle = col;
      ctx.fillRect(bx, 16 - bh, 2, bh);
      ctx.fillStyle = '#d9f99d';
      ctx.fillRect(bx, 16 - bh, 2, 2);
    };
    drawBlade(2, 9, colorHex);
    drawBlade(6, 13, colorHex);
    drawBlade(10, 11, colorHex);
    drawBlade(13, 8, colorHex);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.magFilter = THREE.NearestFilter;
  tex.minFilter = THREE.NearestFilter;
  tex.generateMipmaps = false;
  tex.colorSpace = THREE.SRGBColorSpace;

  const mat = new THREE.MeshStandardMaterial({
    map: tex,
    alphaTest: 0.5,
    transparent: false,
    side: THREE.DoubleSide,
    roughness: 0.9,
    metalness: 0.0,
  });

  const mesh = new THREE.InstancedMesh(bladeGeo, mat, maxCount);
  mesh.receiveShadow = true;
  mesh.castShadow = false;

  const baseX = new Float32Array(maxCount);
  const baseZ = new Float32Array(maxCount);
  const baseRotY = new Float32Array(maxCount);
  const baseScale = new Float32Array(maxCount);
  const phases = new Float32Array(maxCount);

  let seed = 7331;
  const nextRand = (): number => {
    seed = (seed * 16807) % 2147483647;
    return seed / 2147483647;
  };

  const width = bounds.maxX - bounds.minX - 4;
  const depth = bounds.maxZ - bounds.minZ - 4;
  const dummy = new THREE.Object3D();

  let placed = 0;
  let attempts = 0;
  while (placed < maxCount && attempts < maxCount * 5) {
    attempts += 1;
    const x = bounds.minX + 2 + nextRand() * width;
    const z = bounds.minZ + 2 + nextRand() * depth;
    if (Math.hypot(x, z) < excludeCenterRadius) continue;
    if (Math.abs(x) < roadHalfWidth) continue;

    baseX[placed] = x;
    baseZ[placed] = z;
    baseRotY[placed] = nextRand() * Math.PI;
    baseScale[placed] = 0.78 + nextRand() * 0.55;
    phases[placed] = nextRand() * Math.PI * 2;

    dummy.position.set(x, 0.01, z);
    dummy.rotation.set(0, baseRotY[placed] ?? 0, 0);
    const sc = baseScale[placed] ?? 1;
    dummy.scale.set(sc, sc, sc);
    dummy.updateMatrix();
    mesh.setMatrixAt(placed, dummy.matrix);
    placed += 1;
  }

  const totalPlaced = placed;
  mesh.count = totalPlaced;
  mesh.instanceMatrix.needsUpdate = true;

  let activeCount = totalPlaced;
  let lastSwayBucket = -1;

  const setQuality = (tier: SceneQualityTier): void => {
    activeCount =
      tier === 'low' ? 0 : tier === 'medium' ? Math.floor(totalPlaced * 0.5) : totalPlaced;
    mesh.count = activeCount;
    mesh.visible = activeCount > 0;
  };

  const update = (elapsed: number): void => {
    if (activeCount <= 0) return;
    // Update wind sway at ~30Hz for crisp performance
    const bucket = Math.floor(elapsed * 30);
    if (bucket === lastSwayBucket) return;
    lastSwayBucket = bucket;

    for (let i = 0; i < activeCount; i += 1) {
      const x = baseX[i] ?? 0;
      const z = baseZ[i] ?? 0;
      const ry = baseRotY[i] ?? 0;
      const sc = baseScale[i] ?? 1;
      const ph = phases[i] ?? 0;
      const sway = Math.sin(elapsed * 2.3 + ph + x * 0.14) * 0.16;
      dummy.position.set(x, 0.01, z);
      dummy.rotation.set(sway * 0.5, ry, sway);
      dummy.scale.set(sc, sc, sc);
      dummy.updateMatrix();
      mesh.setMatrixAt(i, dummy.matrix);
    }
    mesh.instanceMatrix.needsUpdate = true;
  };

  const dispose = (): void => {
    bladeGeo.dispose();
    mat.dispose();
    tex.dispose();
  };

  return { mesh, setQuality, update, dispose };
}

export function addReflectiveWetPuddles(
  group: THREE.Group,
  puddles: ReadonlyArray<{ readonly x: number; readonly z: number; readonly r: number; readonly tint?: string }>,
  trackGeo: <T extends THREE.BufferGeometry>(g: T) => T,
  trackMat: <T extends THREE.Material>(m: T) => T,
): void {
  const puddleGeo = trackGeo(new THREE.CircleGeometry(1, 20));
  for (const p of puddles) {
    const mat = trackMat(
      new THREE.MeshStandardMaterial({
        color: p.tint ?? '#1a273b',
        roughness: 0.1,
        metalness: 0.58,
        transparent: true,
        opacity: 0.72,
      }),
    );
    const mesh = new THREE.Mesh(puddleGeo, mat);
    mesh.rotation.x = -Math.PI / 2;
    mesh.scale.set(p.r, p.r * 0.82, 1);
    mesh.position.set(p.x, 0.025, p.z);
    mesh.receiveShadow = true;
    group.add(mesh);
  }
}
