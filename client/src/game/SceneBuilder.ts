/**
 * Builds the HD-2D Low-Poly Diorama for rift_nexus_01:
 *   - Pixel-textured meadow terrain + stone plaza & paths
 *   - Fantasy Zone: Ancient stone ruins, broken pillars & low-poly trees
 *   - Samurai Zone: Vermilion Torii gate, stone lanterns & cherry blossoms
 *   - Cyberpunk/Sci-Fi Zone: Glowing neon billboards, streetlamps & crates
 *   - Smooth Day / Night lighting & atmosphere transitions
 */
import * as THREE from 'three';
import { FIELD_EVENTS, MAPS, WARP_PORTALS, WARP_PORTAL_IDS } from '@game/shared';
import type { FieldEventId, MapId } from '@game/shared';
import {
  buildChaosRiftArenaScene,
  buildDemonAbyssScene,
  buildRetroArcadeScene,
  buildSciFiCitadelScene,
} from './RealmScenes';
import {
  addReflectiveWetPuddles,
  computeOrganicFlicker,
  configureTightShadowCamera,
  createAtmosphericParticles,
  createInstancedSwayingGrass,
  updateSnappedSunShadow,
  type SceneQualityTier,
} from './sceneAtmosphere';

export type DayNightMode = 'day' | 'night';
export type { SceneQualityTier };

export interface RiftNexusEnvironment {
  readonly group: THREE.Group;
  readonly sunLight: THREE.DirectionalLight;
  readonly hemiLight: THREE.HemisphereLight;
  readonly setQuality: (tier: SceneQualityTier) => void;
  readonly update: (
    mode: DayNightMode,
    fieldEvent: FieldEventId | null,
    dt: number,
    elapsed: number,
    focusX: number,
    focusZ: number,
  ) => number;
  readonly dispose: () => void;
}

interface LightingPreset {
  readonly sky: THREE.Color;
  readonly fog: THREE.Color;
  readonly fogDensity: number;
  readonly sunColor: THREE.Color;
  readonly sunIntensity: number;
  readonly sunOffset: THREE.Vector3;
  readonly hemiSky: THREE.Color;
  readonly hemiGround: THREE.Color;
  readonly hemiIntensity: number;
  readonly neonEmissive: number;
  readonly lanternEmissive: number;
  readonly pointLightScale: number;
}

const DAY_PRESET: LightingPreset = {
  sky: new THREE.Color('#74b2e8'),
  fog: new THREE.Color('#97c8ef'),
  fogDensity: 0.0085,
  sunColor: new THREE.Color('#fff2d4'),
  sunIntensity: 2.35,
  sunOffset: new THREE.Vector3(24, 34, 18),
  hemiSky: new THREE.Color('#cbe7ff'),
  hemiGround: new THREE.Color('#4a5c3c'),
  hemiIntensity: 0.95,
  neonEmissive: 0.85,
  lanternEmissive: 0.4,
  pointLightScale: 0.25,
};

const NIGHT_PRESET: LightingPreset = {
  sky: new THREE.Color('#09071a'),
  fog: new THREE.Color('#130d2e'),
  fogDensity: 0.0155,
  sunColor: new THREE.Color('#9ec2ff'),
  sunIntensity: 1.2,
  sunOffset: new THREE.Vector3(-18, 28, 16),
  hemiSky: new THREE.Color('#4f4691'),
  hemiGround: new THREE.Color('#1d1a33'),
  hemiIntensity: 0.72,
  neonEmissive: 2.4,
  lanternEmissive: 2.2,
  pointLightScale: 1.0,
};

function createPixelGrassTexture(): THREE.CanvasTexture {
  const size = 64;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    // Heartwood Online-inspired vibrant crisp 16-bit meadow palette
    ctx.fillStyle = '#539447';
    ctx.fillRect(0, 0, size, size);
    const shades = ['#49863e', '#5ea350', '#427938', '#6ab05a'];
    // Deterministic pixel meadow pattern (no Math.random flicker across reloads).
    let seed = 1337;
    const nextRand = (): number => {
      seed = (seed * 16807) % 2147483647;
      return seed / 2147483647;
    };
    for (let y = 0; y < size; y += 2) {
      for (let x = 0; x < size; x += 2) {
        const pick = shades[Math.floor(nextRand() * shades.length)];
        if (pick) {
          ctx.fillStyle = pick;
          ctx.fillRect(x, y, 2, 2);
        }
      }
    }
    // Crisp Heartwood pixel wildflowers & grass blades
    const flowers = ['#fef08a', '#f9a8d4', '#bae6fd', '#ffffff'];
    for (let i = 0; i < 20; i += 1) {
      const fx = Math.floor(nextRand() * 32) * 2;
      const fy = Math.floor(nextRand() * 32) * 2;
      ctx.fillStyle = flowers[i % flowers.length] ?? '#ffffff';
      ctx.fillRect(fx, fy, 2, 2);
    }
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(22, 22);
  tex.magFilter = THREE.NearestFilter;
  tex.minFilter = THREE.NearestFilter;
  tex.generateMipmaps = false;
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createNeonSignTexture(label: string, accent: string, bg: string): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 128;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, 256, 128);

    ctx.strokeStyle = accent;
    ctx.lineWidth = 8;
    ctx.strokeRect(8, 8, 240, 112);

    ctx.fillStyle = accent;
    ctx.font = 'bold 48px monospace';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(label, 128, 66);

    // Retro scanline strips
    ctx.fillStyle = 'rgba(0,0,0,0.22)';
    for (let y = 0; y < 128; y += 6) {
      ctx.fillRect(0, y, 256, 2);
    }
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.magFilter = THREE.NearestFilter;
  tex.minFilter = THREE.NearestFilter;
  tex.generateMipmaps = false;
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function buildRiftNexusScene(scene: THREE.Scene): RiftNexusEnvironment {
  const group = new THREE.Group();
  scene.add(group);

  const geometries: THREE.BufferGeometry[] = [];
  const materials: THREE.Material[] = [];
  const textures: THREE.Texture[] = [];
  const neonMaterials: THREE.MeshStandardMaterial[] = [];
  const lanternMaterials: THREE.MeshStandardMaterial[] = [];
  const accentLights: Array<{ light: THREE.PointLight; baseIntensity: number }> = [];
  const floatingCrystals: Array<{ mesh: THREE.Mesh; baseY: number; phase: number }> = [];

  const trackGeo = <T extends THREE.BufferGeometry>(g: T): T => {
    geometries.push(g);
    return g;
  };
  const trackMat = <T extends THREE.Material>(m: T): T => {
    materials.push(m);
    return m;
  };
  const trackTex = <T extends THREE.Texture>(t: T): T => {
    textures.push(t);
    return t;
  };

  // --- Lights ---
  const hemiLight = new THREE.HemisphereLight(
    DAY_PRESET.hemiSky.getHex(),
    DAY_PRESET.hemiGround.getHex(),
    DAY_PRESET.hemiIntensity,
  );
  scene.add(hemiLight);

  const sunLight = new THREE.DirectionalLight(
    DAY_PRESET.sunColor.getHex(),
    DAY_PRESET.sunIntensity,
  );
  sunLight.position.copy(DAY_PRESET.sunOffset);
  sunLight.castShadow = true;
  configureTightShadowCamera(sunLight, 2048);
  scene.add(sunLight);
  scene.add(sunLight.target);

  const skyColor = DAY_PRESET.sky.clone();
  const fog = new THREE.FogExp2(DAY_PRESET.fog.getHex(), DAY_PRESET.fogDensity);
  scene.background = skyColor;
  scene.fog = fog;

  // --- Terrain & Diorama Plinth ---
  const bounds = MAPS.rift_nexus_01.bounds;
  const mapWidth = bounds.maxX - bounds.minX;
  const mapDepth = bounds.maxZ - bounds.minZ;

  const grassTex = trackTex(createPixelGrassTexture());
  const groundMat = trackMat(
    new THREE.MeshStandardMaterial({
      map: grassTex,
      roughness: 0.95,
      metalness: 0.0,
    }),
  );
  const ground = new THREE.Mesh(trackGeo(new THREE.PlaneGeometry(mapWidth + 6, mapDepth + 6)), groundMat);
  ground.rotation.x = -Math.PI / 2;
  ground.receiveShadow = true;
  group.add(ground);

  // Diorama rocky slab underneath
  const cliffMat = trackMat(
    new THREE.MeshStandardMaterial({ color: '#393245', roughness: 0.92, flatShading: true }),
  );
  const plinth = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(mapWidth + 7, 5, mapDepth + 7)),
    cliffMat,
  );
  plinth.position.y = -2.52;
  group.add(plinth);

  // Shared materials
  const stoneMat = trackMat(
    new THREE.MeshStandardMaterial({ color: '#8d92a3', roughness: 0.88, flatShading: true }),
  );
  const darkStoneMat = trackMat(
    new THREE.MeshStandardMaterial({ color: '#585c6b', roughness: 0.9, flatShading: true }),
  );
  const woodMat = trackMat(
    new THREE.MeshStandardMaterial({ color: '#6b472b', roughness: 0.9, flatShading: true }),
  );
  const toriiRedMat = trackMat(
    new THREE.MeshStandardMaterial({ color: '#c42b2b', roughness: 0.65, flatShading: true }),
  );
  const toriiCapMat = trackMat(
    new THREE.MeshStandardMaterial({ color: '#21222b', roughness: 0.7, flatShading: true }),
  );
  const foliageGreenMat = trackMat(
    new THREE.MeshStandardMaterial({ color: '#2f6d3b', roughness: 0.88, flatShading: true }),
  );
  const sakuraMat = trackMat(
    new THREE.MeshStandardMaterial({ color: '#f29bc0', roughness: 0.82, flatShading: true }),
  );
  const metalMat = trackMat(
    new THREE.MeshStandardMaterial({ color: '#272c3d', roughness: 0.45, metalness: 0.55 }),
  );
  const crateMat = trackMat(
    new THREE.MeshStandardMaterial({ color: '#3e4c63', roughness: 0.6, metalness: 0.35 }),
  );

  // --- Central Nexus Plaza (0, 0) ---
  const plazaBase = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(7.2, 7.6, 0.04, 8)), stoneMat);
  plazaBase.position.y = 0.02;
  plazaBase.receiveShadow = true;
  group.add(plazaBase);

  const runeMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: '#3cf2ff',
      emissive: new THREE.Color('#22d3ee'),
      emissiveIntensity: 1.2,
      roughness: 0.3,
    }),
  );
  neonMaterials.push(runeMat);

  const runeRing = new THREE.Mesh(trackGeo(new THREE.RingGeometry(4.4, 4.9, 32)), runeMat);
  runeRing.rotation.x = -Math.PI / 2;
  runeRing.position.y = 0.05;
  group.add(runeRing);

  // Floating Rift Crystal at center
  const crystalMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: '#e879f9',
      emissive: new THREE.Color('#c026d3'),
      emissiveIntensity: 1.4,
      roughness: 0.2,
      metalness: 0.2,
      flatShading: true,
    }),
  );
  neonMaterials.push(crystalMat);

  const mainCrystal = new THREE.Mesh(trackGeo(new THREE.OctahedronGeometry(0.95, 0)), crystalMat);
  mainCrystal.position.set(0, 3.3, -4.5);
  mainCrystal.castShadow = true;
  group.add(mainCrystal);
  floatingCrystals.push({ mesh: mainCrystal, baseY: 3.3, phase: 0 });

  const crystalPedestal = new THREE.Mesh(
    trackGeo(new THREE.CylinderGeometry(0.8, 1.15, 1.3, 6)),
    darkStoneMat,
  );
  crystalPedestal.position.set(0, 0.65, -4.5);
  crystalPedestal.castShadow = true;
  crystalPedestal.receiveShadow = true;
  group.add(crystalPedestal);

  const plazaLight = new THREE.PointLight('#c084fc', 16, 18, 1.8);
  plazaLight.position.set(0, 3.5, -4.5);
  group.add(plazaLight);
  accentLights.push({ light: plazaLight, baseIntensity: 16 });

  // Stone paths connecting the plaza to the 3 zones
  const addPath = (x: number, z: number, length: number, angleY: number): void => {
    const path = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(2.6, 0.08, length)), darkStoneMat);
    path.position.set(x, 0.04, z);
    path.rotation.y = angleY;
    path.receiveShadow = true;
    group.add(path);
  };
  addPath(-9, 7, 18, Math.atan2(-18, 14));
  addPath(10, -8, 20, Math.atan2(20, -16));
  addPath(11, 11, 20, Math.atan2(22, 22));

  // --- Helper builders ---
  const addTree = (x: number, z: number, scale: number, sakura: boolean): void => {
    const trunk = new THREE.Mesh(
      trackGeo(new THREE.CylinderGeometry(0.24 * scale, 0.36 * scale, 2.0 * scale, 6)),
      woodMat,
    );
    trunk.position.set(x, 1.0 * scale, z);
    trunk.castShadow = true;
    trunk.receiveShadow = true;
    group.add(trunk);

    const leafMat = sakura ? sakuraMat : foliageGreenMat;
    const crown1 = new THREE.Mesh(
      trackGeo(new THREE.ConeGeometry(1.55 * scale, 2.2 * scale, 7)),
      leafMat,
    );
    crown1.position.set(x, 2.6 * scale, z);
    crown1.castShadow = true;
    group.add(crown1);

    const crown2 = new THREE.Mesh(
      trackGeo(new THREE.ConeGeometry(1.1 * scale, 1.8 * scale, 7)),
      leafMat,
    );
    crown2.position.set(x, 3.7 * scale, z);
    crown2.castShadow = true;
    group.add(crown2);
  };

  const addStonePillar = (x: number, z: number, height: number, tilt = 0): void => {
    const pillar = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.45, 0.55, height, 7)), stoneMat);
    pillar.position.set(x, height / 2, z);
    pillar.rotation.z = tilt;
    pillar.castShadow = true;
    pillar.receiveShadow = true;
    group.add(pillar);
  };

  // --- 1. Fantasy Zone: Ancient Ruins (West / Northwest) ---
  addStonePillar(-16, 10, 4.4);
  addStonePillar(-22, 10, 4.4);
  const ruinArch = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(7.2, 0.85, 1.15)), stoneMat);
  ruinArch.position.set(-19, 4.6, 10);
  ruinArch.castShadow = true;
  ruinArch.receiveShadow = true;
  group.add(ruinArch);

  addStonePillar(-14, 17, 2.4, 0.14);
  addStonePillar(-24, 16, 3.1, -0.09);
  addStonePillar(-18, -14, 3.8);
  addStonePillar(-24, -12, 2.2, 0.22);

  // Ruin glowing relic crystal
  const relicCrystal = new THREE.Mesh(trackGeo(new THREE.OctahedronGeometry(0.55, 0)), runeMat);
  relicCrystal.position.set(-19, 2.0, 14);
  relicCrystal.castShadow = true;
  group.add(relicCrystal);
  floatingCrystals.push({ mesh: relicCrystal, baseY: 2.0, phase: 2.1 });

  const ruinLight = new THREE.PointLight('#38bdf8', 10, 14, 2);
  ruinLight.position.set(-19, 2.2, 14);
  group.add(ruinLight);
  accentLights.push({ light: ruinLight, baseIntensity: 10 });

  // Scattered fantasy pine trees
  const pineCoords: ReadonlyArray<readonly [number, number, number]> = [
    [-28, 8, 1.2],
    [-26, 22, 1.05],
    [-11, 21, 1.1],
    [-30, -8, 1.3],
    [-15, -22, 1.15],
    [-8, -18, 0.95],
    [-32, 16, 1.25],
    [-6, 26, 1.1],
  ];
  for (const [tx, tz, sc] of pineCoords) {
    addTree(tx, tz, sc, false);
  }

  // --- 2. Samurai Zone: Vermilion Torii Gate & Sakura (Southeast) ---
  const buildTorii = (cx: number, cz: number, rotationY: number): void => {
    const torii = new THREE.Group();
    torii.position.set(cx, 0, cz);
    torii.rotation.y = rotationY;

    const leftPost = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.28, 0.34, 5.4, 8)), toriiRedMat);
    leftPost.position.set(-2.4, 2.7, 0);
    leftPost.castShadow = true;
    torii.add(leftPost);

    const rightPost = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.28, 0.34, 5.4, 8)), toriiRedMat);
    rightPost.position.set(2.4, 2.7, 0);
    rightPost.castShadow = true;
    torii.add(rightPost);

    const lowerBeam = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(6.4, 0.36, 0.42)), toriiRedMat);
    lowerBeam.position.set(0, 4.3, 0);
    lowerBeam.castShadow = true;
    torii.add(lowerBeam);

    const topBeam = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(7.6, 0.48, 0.65)), toriiRedMat);
    topBeam.position.set(0, 5.45, 0);
    topBeam.castShadow = true;
    torii.add(topBeam);

    const cap = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(8.1, 0.25, 0.8)), toriiCapMat);
    cap.position.set(0, 5.8, 0);
    cap.castShadow = true;
    torii.add(cap);

    group.add(torii);
  };

  buildTorii(18, 18, -Math.PI / 4);
  buildTorii(25, 25, -Math.PI / 4);

  const lanternCoreMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: '#ffdf8e',
      emissive: new THREE.Color('#ff9d2e'),
      emissiveIntensity: 1.5,
      roughness: 0.3,
    }),
  );
  lanternMaterials.push(lanternCoreMat);

  const addStoneLantern = (x: number, z: number): void => {
    const base = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.7, 1.4, 0.7)), darkStoneMat);
    base.position.set(x, 0.7, z);
    base.castShadow = true;
    group.add(base);

    const lamp = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.55, 0.55, 0.55)), lanternCoreMat);
    lamp.position.set(x, 1.65, z);
    group.add(lamp);

    const roof = new THREE.Mesh(trackGeo(new THREE.ConeGeometry(0.78, 0.55, 4)), darkStoneMat);
    roof.position.set(x, 2.2, z);
    roof.rotation.y = Math.PI / 4;
    roof.castShadow = true;
    group.add(roof);

    const light = new THREE.PointLight('#ffaa44', 12, 13, 2);
    light.position.set(x, 1.8, z);
    group.add(light);
    accentLights.push({ light, baseIntensity: 12 });
  };

  addStoneLantern(14.5, 19.5);
  addStoneLantern(19.5, 14.5);
  addStoneLantern(22.5, 27.5);

  const sakuraCoords: ReadonlyArray<readonly [number, number, number]> = [
    [13, 26, 1.2],
    [27, 15, 1.15],
    [31, 24, 1.25],
    [20, 31, 1.05],
  ];
  for (const [sx, sz, sc] of sakuraCoords) {
    addTree(sx, sz, sc, true);
  }

  // --- 3. Cyberpunk / Sci-Fi Zone: Neon Billboards & Crates (Northeast) ---
  const addNeonBillboard = (
    x: number,
    z: number,
    rotY: number,
    label: string,
    accentHex: string,
    bgHex: string,
  ): void => {
    const holder = new THREE.Group();
    holder.position.set(x, 0, z);
    holder.rotation.y = rotY;

    const poleL = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.28, 5.2, 0.28)), metalMat);
    poleL.position.set(-2.1, 2.6, 0);
    poleL.castShadow = true;
    holder.add(poleL);

    const poleR = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.28, 5.2, 0.28)), metalMat);
    poleR.position.set(2.1, 2.6, 0);
    poleR.castShadow = true;
    holder.add(poleR);

    const frame = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(4.9, 2.55, 0.32)), metalMat);
    frame.position.set(0, 4.1, 0);
    frame.castShadow = true;
    holder.add(frame);

    const signTex = trackTex(createNeonSignTexture(label, accentHex, bgHex));
    const signMat = trackMat(
      new THREE.MeshStandardMaterial({
        map: signTex,
        emissive: new THREE.Color(accentHex),
        emissiveMap: signTex,
        emissiveIntensity: DAY_PRESET.neonEmissive,
        roughness: 0.25,
      }),
    );
    neonMaterials.push(signMat);

    const frontFace = new THREE.Mesh(trackGeo(new THREE.PlaneGeometry(4.6, 2.3)), signMat);
    frontFace.position.set(0, 4.1, 0.18);
    holder.add(frontFace);

    const backFace = new THREE.Mesh(trackGeo(new THREE.PlaneGeometry(4.6, 2.3)), signMat);
    backFace.position.set(0, 4.1, -0.18);
    backFace.rotation.y = Math.PI;
    holder.add(backFace);

    const glowLight = new THREE.PointLight(accentHex, 15, 16, 1.8);
    glowLight.position.set(0, 3.6, 1.2);
    holder.add(glowLight);
    accentLights.push({ light: glowLight, baseIntensity: 15 });

    group.add(holder);
  };

  addNeonBillboard(16, -18, -0.55, 'CHAOS', '#ff3df2', '#170726');
  addNeonBillboard(26, -12, -1.15, 'RIFT-01', '#22f3ff', '#071b24');
  addNeonBillboard(11, -26, 0.2, 'CYBER', '#ffd54a', '#241905');

  // Sci-fi cargo crates
  const crateCoords: ReadonlyArray<readonly [number, number, number]> = [
    [19, -12, 1.2],
    [20.5, -11.4, 0.9],
    [23, -20, 1.3],
    [13, -21, 1.0],
  ];
  for (const [cx, cz, sz] of crateCoords) {
    const crate = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(sz, sz, sz)), crateMat);
    crate.position.set(cx, sz / 2, cz);
    crate.rotation.y = cx * 0.3;
    crate.castShadow = true;
    crate.receiveShadow = true;
    group.add(crate);
  }

  // --- Perimeter Rift Boundary Pillars (visual cue for -40..40 bounds) ---
  const pillarGeo = trackGeo(new THREE.BoxGeometry(1.1, 1.8, 1.1));
  for (let offset = -36; offset <= 36; offset += 12) {
    const spots: ReadonlyArray<readonly [number, number]> = [
      [offset, bounds.minZ - 0.8],
      [offset, bounds.maxZ + 0.8],
      [bounds.minX - 0.8, offset],
      [bounds.maxX + 0.8, offset],
    ];
    for (const [px, pz] of spots) {
      const marker = new THREE.Mesh(pillarGeo, darkStoneMat);
      marker.position.set(px, 0.9, pz);
      marker.castShadow = true;
      marker.receiveShadow = true;
      group.add(marker);
    }
  }

    // Floating Warp Portals for rift_nexus_01
    for (const portalId of WARP_PORTAL_IDS) {
      const portal = WARP_PORTALS[portalId];
      if (portal.fromMapId !== 'rift_nexus_01') continue;
      const pGroup = new THREE.Group();
      pGroup.position.set(portal.x, 0, portal.z);

      const portalMat = trackMat(
        new THREE.MeshStandardMaterial({
          color: portal.color,
          emissive: new THREE.Color(portal.color),
          emissiveIntensity: 1.7,
          roughness: 0.2,
          metalness: 0.4,
        }),
      );
      neonMaterials.push(portalMat);

      const outerTorus = new THREE.Mesh(trackGeo(new THREE.TorusGeometry(1.75, 0.14, 12, 32)), portalMat);
      outerTorus.position.y = 2.05;
      pGroup.add(outerTorus);

      const innerRing = new THREE.Mesh(
        trackGeo(new THREE.TorusGeometry(1.15, 0.08, 10, 28)),
        trackMat(
          new THREE.MeshBasicMaterial({
            color: '#38f6ff',
            transparent: true,
            opacity: 0.85,
          }),
        ),
      );
      innerRing.position.y = 2.05;
      pGroup.add(innerRing);

      const beam = new THREE.Mesh(
        trackGeo(new THREE.CylinderGeometry(1.15, 1.55, 4.4, 24, 1, true)),
        trackMat(
          new THREE.MeshBasicMaterial({
            color: portal.color,
            transparent: true,
            opacity: 0.22,
            side: THREE.DoubleSide,
            blending: THREE.AdditiveBlending,
            depthWrite: false,
          }),
        ),
      );
      beam.position.y = 2.2;
      pGroup.add(beam);

      const floorRing = new THREE.Mesh(
        trackGeo(new THREE.RingGeometry(1.4, portal.radius, 36)),
        trackMat(
          new THREE.MeshBasicMaterial({
            color: portal.color,
            transparent: true,
            opacity: 0.72,
            side: THREE.DoubleSide,
            depthWrite: false,
          }),
        ),
      );
      floorRing.rotation.x = -Math.PI / 2;
      floorRing.position.y = 0.07;
      pGroup.add(floorRing);

      const portalLight = new THREE.PointLight(portal.color, 5, 14, 1.6);
      portalLight.position.set(0, 2.2, 0);
      pGroup.add(portalLight);
      accentLights.push({ light: portalLight, baseIntensity: 5 });

      floatingCrystals.push({ mesh: innerRing, baseY: 2.05, phase: 1.2 });
      group.add(pGroup);
    }

  // HD-2D Wind-Swaying Instanced Grass, Reflective Wet Puddles & Atmospheric Particles
  const swayingGrass = createInstancedSwayingGrass(bounds, 220, '#4ca344', 8.0, 3.6);
  group.add(swayingGrass.mesh);
  addReflectiveWetPuddles(
    group,
    [
      { x: 9.5, z: -6.5, r: 2.2, tint: '#1b2842' },
      { x: -10.5, z: 7.0, r: 1.9, tint: '#192a38' },
      { x: 6.2, z: 10.5, r: 1.6, tint: '#1e2940' },
      { x: -7.5, z: -12.0, r: 2.0, tint: '#251a3d' },
    ],
    trackGeo,
    trackMat,
  );
  const particles = createAtmosphericParticles(bounds, '#fef3c7', '#7dd3fc', 160);
  group.add(particles.points);

  // --- Dynamic Day / Night + Chaos Field Shift Smooth Transition ---
  let blend = 0; // 0 = day, 1 = night
  const currentSunOffset = DAY_PRESET.sunOffset.clone();
  const targetSky = new THREE.Color();
  const targetFog = new THREE.Color();
  const targetSun = new THREE.Color();
  const targetHemiSky = new THREE.Color();
  const targetHemiGround = new THREE.Color();
  const fieldSkyScratch = new THREE.Color();
  const fieldFogScratch = new THREE.Color();
  const fieldSunScratch = new THREE.Color();
  const fieldAmbientScratch = new THREE.Color();
  let currentBloom = 0.42;

  const update = (
    mode: DayNightMode,
    fieldEvent: FieldEventId | null,
    dt: number,
    elapsed: number,
    focusX: number,
    focusZ: number,
  ): number => {
    const targetBlend = mode === 'night' ? 1 : 0;
    const lerpSpeed = Math.min(1, dt * 2.5);
    blend += (targetBlend - blend) * lerpSpeed;

    targetSky.copy(DAY_PRESET.sky).lerp(NIGHT_PRESET.sky, blend);
    targetFog.copy(DAY_PRESET.fog).lerp(NIGHT_PRESET.fog, blend);
    let targetFogDensity = THREE.MathUtils.lerp(
      DAY_PRESET.fogDensity,
      NIGHT_PRESET.fogDensity,
      blend,
    );
    targetSun.copy(DAY_PRESET.sunColor).lerp(NIGHT_PRESET.sunColor, blend);
    let targetSunIntensity = THREE.MathUtils.lerp(
      DAY_PRESET.sunIntensity,
      NIGHT_PRESET.sunIntensity,
      blend,
    );
    targetHemiSky.copy(DAY_PRESET.hemiSky).lerp(NIGHT_PRESET.hemiSky, blend);
    targetHemiGround.copy(DAY_PRESET.hemiGround).lerp(NIGHT_PRESET.hemiGround, blend);
    let targetHemiIntensity = THREE.MathUtils.lerp(
      DAY_PRESET.hemiIntensity,
      NIGHT_PRESET.hemiIntensity,
      blend,
    );
    let targetBloom = THREE.MathUtils.lerp(0.36, 0.68, blend);

    // Blend active Chaos Field Shift atmosphere into the scene lighting.
    if (fieldEvent !== null) {
      const fl = FIELD_EVENTS[fieldEvent].lighting;
      fieldSkyScratch.set(fl.skyBottom);
      fieldFogScratch.set(fl.fogColor);
      fieldSunScratch.set(fl.sunColor);
      fieldAmbientScratch.set(fl.ambientColor);

      const fieldInfluence = 0.68;
      targetSky.lerp(fieldSkyScratch, fieldInfluence);
      targetFog.lerp(fieldFogScratch, fieldInfluence);
      targetFogDensity = THREE.MathUtils.lerp(targetFogDensity, fl.fogDensity, fieldInfluence);
      targetSun.lerp(fieldSunScratch, fieldInfluence);
      targetSunIntensity = THREE.MathUtils.lerp(
        targetSunIntensity,
        fl.sunIntensity * (mode === 'night' ? 0.85 : 1.15),
        fieldInfluence,
      );
      targetHemiSky.lerp(fieldAmbientScratch, fieldInfluence);
      targetHemiIntensity = THREE.MathUtils.lerp(
        targetHemiIntensity,
        fl.ambientIntensity + 0.35,
        fieldInfluence,
      );
      targetBloom = THREE.MathUtils.lerp(targetBloom, fl.bloomStrength * 0.72, fieldInfluence);
    }

    skyColor.lerp(targetSky, lerpSpeed);
    fog.color.lerp(targetFog, lerpSpeed);
    fog.density = THREE.MathUtils.lerp(fog.density, targetFogDensity, lerpSpeed);

    sunLight.color.lerp(targetSun, lerpSpeed);
    sunLight.intensity = THREE.MathUtils.lerp(sunLight.intensity, targetSunIntensity, lerpSpeed);
    currentSunOffset.copy(DAY_PRESET.sunOffset).lerp(NIGHT_PRESET.sunOffset, blend);
    updateSnappedSunShadow(sunLight, focusX, focusZ, currentSunOffset);

    hemiLight.color.lerp(targetHemiSky, lerpSpeed);
    hemiLight.groundColor.lerp(targetHemiGround, lerpSpeed);
    hemiLight.intensity = THREE.MathUtils.lerp(hemiLight.intensity, targetHemiIntensity, lerpSpeed);

    const neonBoost = fieldEvent === 'cyber_overclock' ? 1.35 : 1.0;
    const neonIntensity =
      THREE.MathUtils.lerp(DAY_PRESET.neonEmissive, NIGHT_PRESET.neonEmissive, blend) * neonBoost;
    const flicker = 0.96 + Math.sin(elapsed * 9.5) * 0.04;
    for (const mat of neonMaterials) {
      mat.emissiveIntensity = neonIntensity * flicker;
    }

    const lanternIntensity = THREE.MathUtils.lerp(
      DAY_PRESET.lanternEmissive,
      NIGHT_PRESET.lanternEmissive,
      blend,
    );
    for (const mat of lanternMaterials) {
      mat.emissiveIntensity = lanternIntensity * (0.92 + Math.sin(elapsed * 7.2) * 0.08);
    }

    const pointScale = THREE.MathUtils.lerp(
      DAY_PRESET.pointLightScale,
      NIGHT_PRESET.pointLightScale,
      blend,
    );
    for (let i = 0; i < accentLights.length; i += 1) {
      const entry = accentLights[i];
      if (!entry) continue;
      entry.light.intensity = entry.baseIntensity * pointScale * computeOrganicFlicker(elapsed, i);
    }

    swayingGrass.update(elapsed);
    particles.update(mode, fieldEvent, dt, elapsed);

    for (const crystal of floatingCrystals) {
      crystal.mesh.position.y = crystal.baseY + Math.sin(elapsed * 2.1 + crystal.phase) * 0.25;
      crystal.mesh.rotation.y = elapsed * 0.9 + crystal.phase;
    }

    currentBloom = THREE.MathUtils.lerp(currentBloom, targetBloom, lerpSpeed);
    return currentBloom;
  };

  const setQuality = (tier: SceneQualityTier): void => {
    swayingGrass.setQuality(tier);
    particles.setQuality(tier);
    const nextSize = tier === 'medium' ? 1024 : 2048;
    if (sunLight.shadow.mapSize.x !== nextSize) {
      sunLight.shadow.map?.dispose();
      sunLight.shadow.map = null;
      configureTightShadowCamera(sunLight, nextSize);
    }
  };

  const dispose = (): void => {
    scene.remove(group, sunLight, sunLight.target, hemiLight);
    swayingGrass.dispose();
    particles.dispose();
    for (const g of geometries) g.dispose();
    for (const m of materials) m.dispose();
    for (const t of textures) t.dispose();
  };

  return { group, sunLight, hemiLight, setQuality, update, dispose };
}

function createCyberShrineGroundTexture(): THREE.CanvasTexture {
  const size = 64;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.fillStyle = '#1f2336';
    ctx.fillRect(0, 0, size, size);
    const tiles = ['#252a40', '#1a1e30', '#2b304a', '#1d2238'];
    let seed = 4242;
    const nextRand = (): number => {
      seed = (seed * 16807) % 2147483647;
      return seed / 2147483647;
    };
    for (let y = 0; y < size; y += 8) {
      for (let x = 0; x < size; x += 8) {
        ctx.fillStyle = tiles[Math.floor(nextRand() * tiles.length)] ?? '#252a40';
        ctx.fillRect(x, y, 7, 7);
      }
    }
    // Scattered glowing cherry petals on stone courtyard
    const petals = ['#f472b6', '#fbcfe8', '#c084fc'];
    for (let i = 0; i < 16; i += 1) {
      const px = Math.floor(nextRand() * 32) * 2;
      const py = Math.floor(nextRand() * 32) * 2;
      ctx.fillStyle = petals[i % petals.length] ?? '#f472b6';
      ctx.fillRect(px, py, 2, 2);
    }
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(20, 20);
  tex.magFilter = THREE.NearestFilter;
  tex.minFilter = THREE.NearestFilter;
  tex.generateMipmaps = false;
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/**
 * Phase 8 themed HD-2D map: Cyber Sakura Shrine (`cyber_shrine_02`).
 * Combines neo-Tokyo holographic shrine plazas, crimson-pink Torii avenue,
 * glowing cherry blossom trees, and a high-tier Oni Boss sanctuary.
 */
export function buildCyberShrineScene(scene: THREE.Scene): RiftNexusEnvironment {
  const group = new THREE.Group();
  scene.add(group);

  const geometries: THREE.BufferGeometry[] = [];
  const materials: THREE.Material[] = [];
  const textures: THREE.Texture[] = [];
  const neonMaterials: THREE.MeshStandardMaterial[] = [];
  const accentLights: Array<{ light: THREE.PointLight; baseIntensity: number }> = [];
  const floatingMeshes: Array<{ mesh: THREE.Mesh; baseY: number; phase: number }> = [];

  const trackGeo = <T extends THREE.BufferGeometry>(g: T): T => {
    geometries.push(g);
    return g;
  };
  const trackMat = <T extends THREE.Material>(m: T): T => {
    materials.push(m);
    return m;
  };
  const trackTex = <T extends THREE.Texture>(t: T): T => {
    textures.push(t);
    return t;
  };

  const shrineDay: LightingPreset = {
    sky: new THREE.Color('#3b2259'),
    fog: new THREE.Color('#4a2a6b'),
    fogDensity: 0.011,
    sunColor: new THREE.Color('#ffd4f0'),
    sunIntensity: 1.9,
    sunOffset: new THREE.Vector3(20, 32, 18),
    hemiSky: new THREE.Color('#f0abfc'),
    hemiGround: new THREE.Color('#271c3b'),
    hemiIntensity: 0.85,
    neonEmissive: 1.5,
    lanternEmissive: 1.4,
    pointLightScale: 0.7,
  };

  const shrineNight: LightingPreset = {
    sky: new THREE.Color('#090518'),
    fog: new THREE.Color('#180a33'),
    fogDensity: 0.016,
    sunColor: new THREE.Color('#e879f9'),
    sunIntensity: 1.15,
    sunOffset: new THREE.Vector3(-18, 28, 16),
    hemiSky: new THREE.Color('#7c3aed'),
    hemiGround: new THREE.Color('#130b24'),
    hemiIntensity: 0.68,
    neonEmissive: 2.5,
    lanternEmissive: 2.4,
    pointLightScale: 1.0,
  };

  const hemiLight = new THREE.HemisphereLight(
    shrineDay.hemiSky.getHex(),
    shrineDay.hemiGround.getHex(),
    shrineDay.hemiIntensity,
  );
  scene.add(hemiLight);

  const sunLight = new THREE.DirectionalLight(shrineDay.sunColor.getHex(), shrineDay.sunIntensity);
  sunLight.position.copy(shrineDay.sunOffset);
  sunLight.castShadow = true;
  configureTightShadowCamera(sunLight, 2048);
  scene.add(sunLight);
  scene.add(sunLight.target);

  const skyColor = shrineDay.sky.clone();
  const fog = new THREE.FogExp2(shrineDay.fog.getHex(), shrineDay.fogDensity);
  scene.background = skyColor;
  scene.fog = fog;

  // Ground plane
  const groundTex = trackTex(createCyberShrineGroundTexture());
  const ground = new THREE.Mesh(
    trackGeo(new THREE.PlaneGeometry(110, 110)),
    trackMat(new THREE.MeshStandardMaterial({ map: groundTex, roughness: 0.9, metalness: 0.08 })),
  );
  ground.rotation.x = -Math.PI / 2;
  ground.receiveShadow = true;
  group.add(ground);

  // Central shrine walkway from South Warp Portal (z=26) to North Boss Altar (z=-16)
  const walkwayMat = trackMat(
    new THREE.MeshStandardMaterial({ color: '#2b223d', roughness: 0.8, metalness: 0.15 }),
  );
  const walkway = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(5.6, 0.05, 44)), walkwayMat);
  walkway.position.set(0, 0.025, 4);
  walkway.receiveShadow = true;
  group.add(walkway);

  // Neon cyan & sakura border rails along walkway
  const neonPinkMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: '#f472b6',
      emissive: new THREE.Color('#ec4899'),
      emissiveIntensity: 1.8,
      roughness: 0.25,
    }),
  );
  const neonCyanMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: '#38f6ff',
      emissive: new THREE.Color('#06b6d4'),
      emissiveIntensity: 1.8,
      roughness: 0.25,
    }),
  );
  neonMaterials.push(neonPinkMat, neonCyanMat);

  for (const side of [-2.9, 2.9]) {
    const rail = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.16, 0.1, 44)), neonPinkMat);
    rail.position.set(side, 0.06, 4);
    group.add(rail);
  }

  // Boss Sanctuary Plaza at (0, -16)
  const sanctuary = new THREE.Mesh(
    trackGeo(new THREE.CylinderGeometry(11.5, 12.2, 0.08, 8)),
    walkwayMat,
  );
  sanctuary.position.set(0, 0.04, -16);
  sanctuary.receiveShadow = true;
  group.add(sanctuary);

  const sanctuaryRing = new THREE.Mesh(
    trackGeo(new THREE.RingGeometry(9.4, 9.9, 48)),
    trackMat(
      new THREE.MeshBasicMaterial({
        color: '#f472b6',
        side: THREE.DoubleSide,
        transparent: true,
        opacity: 0.85,
        depthWrite: false,
      }),
    ),
  );
  sanctuaryRing.rotation.x = -Math.PI / 2;
  sanctuaryRing.position.set(0, 0.09, -16);
  group.add(sanctuaryRing);

  // Torii Gate Avenue
  const vermilionMat = trackMat(
    new THREE.MeshStandardMaterial({ color: '#c82333', roughness: 0.55, metalness: 0.1 }),
  );
  const darkWoodMat = trackMat(
    new THREE.MeshStandardMaterial({ color: '#1b1424', roughness: 0.75 }),
  );
  const pillarGeo = trackGeo(new THREE.CylinderGeometry(0.32, 0.38, 6.2, 8));
  const topBarGeo = trackGeo(new THREE.BoxGeometry(8.2, 0.45, 0.75));
  const subBarGeo = trackGeo(new THREE.BoxGeometry(6.8, 0.3, 0.5));
  const neonStripGeo = trackGeo(new THREE.BoxGeometry(7.2, 0.12, 0.82));

  for (const zPos of [16, 6, -4]) {
    const gate = new THREE.Group();
    gate.position.set(0, 0, zPos);

    for (const px of [-2.8, 2.8]) {
      const col = new THREE.Mesh(pillarGeo, vermilionMat);
      col.position.set(px, 3.1, 0);
      col.castShadow = true;
      col.receiveShadow = true;
      gate.add(col);
    }
    const top = new THREE.Mesh(topBarGeo, darkWoodMat);
    top.position.set(0, 6.25, 0);
    top.castShadow = true;
    gate.add(top);

    const strip = new THREE.Mesh(neonStripGeo, neonCyanMat);
    strip.position.set(0, 5.95, 0);
    gate.add(strip);

    const sub = new THREE.Mesh(subBarGeo, vermilionMat);
    sub.position.set(0, 5.1, 0);
    sub.castShadow = true;
    gate.add(sub);

    group.add(gate);
  }

  // Glowing Cyber Sakura Trees around the courtyard
  const trunkGeo = trackGeo(new THREE.CylinderGeometry(0.32, 0.46, 3.4, 7));
  const blossomGeo = trackGeo(new THREE.DodecahedronGeometry(2.15, 0));
  const trunkMat = trackMat(new THREE.MeshStandardMaterial({ color: '#3b2435', roughness: 0.9 }));
  const blossomMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: '#f9a8d4',
      emissive: new THREE.Color('#db2777'),
      emissiveIntensity: 0.55,
      roughness: 0.7,
      flatShading: true,
    }),
  );

  const treeCoords: readonly [number, number][] = [
    [-12, 18],
    [12, 18],
    [-14, 4],
    [14, 4],
    [-16, -12],
    [16, -12],
    [-10, -26],
    [10, -26],
    [-24, 14],
    [24, -6],
  ];
  for (const [tx, tz] of treeCoords) {
    const tree = new THREE.Group();
    tree.position.set(tx, 0, tz);
    const trunk = new THREE.Mesh(trunkGeo, trunkMat);
    trunk.position.y = 1.7;
    trunk.castShadow = true;
    trunk.receiveShadow = true;
    tree.add(trunk);

    const crown = new THREE.Mesh(blossomGeo, blossomMat);
    crown.position.y = 4.2;
    crown.castShadow = true;
    tree.add(crown);
    group.add(tree);
  }

  // Floating Shrine Holo-Crystal behind the boss altar
  const crystal = new THREE.Mesh(
    trackGeo(new THREE.OctahedronGeometry(1.4, 0)),
    neonPinkMat,
  );
  crystal.position.set(0, 4.6, -24);
  crystal.castShadow = true;
  group.add(crystal);
  floatingMeshes.push({ mesh: crystal, baseY: 4.6, phase: 0 });

  const altarLight = new THREE.PointLight('#ec4899', 7, 24, 1.5);
  altarLight.position.set(0, 5.2, -16);
  group.add(altarLight);
  accentLights.push({ light: altarLight, baseIntensity: 7 });

  // Return Warp Portal(s) on cyber_shrine_02
  for (const portalId of WARP_PORTAL_IDS) {
    const portal = WARP_PORTALS[portalId];
    if (portal.fromMapId !== 'cyber_shrine_02') continue;
    const pGroup = new THREE.Group();
    pGroup.position.set(portal.x, 0, portal.z);

    const portalMat = trackMat(
      new THREE.MeshStandardMaterial({
        color: portal.color,
        emissive: new THREE.Color(portal.color),
        emissiveIntensity: 1.8,
        roughness: 0.2,
        metalness: 0.4,
      }),
    );
    neonMaterials.push(portalMat);

    const outerTorus = new THREE.Mesh(trackGeo(new THREE.TorusGeometry(1.75, 0.14, 12, 32)), portalMat);
    outerTorus.position.y = 2.05;
    pGroup.add(outerTorus);

    const innerRing = new THREE.Mesh(
      trackGeo(new THREE.TorusGeometry(1.15, 0.08, 10, 28)),
      trackMat(new THREE.MeshBasicMaterial({ color: '#fde047', transparent: true, opacity: 0.88 })),
    );
    innerRing.position.y = 2.05;
    pGroup.add(innerRing);

    const beam = new THREE.Mesh(
      trackGeo(new THREE.CylinderGeometry(1.15, 1.55, 4.4, 24, 1, true)),
      trackMat(
        new THREE.MeshBasicMaterial({
          color: portal.color,
          transparent: true,
          opacity: 0.24,
          side: THREE.DoubleSide,
          blending: THREE.AdditiveBlending,
          depthWrite: false,
        }),
      ),
    );
    beam.position.y = 2.2;
    pGroup.add(beam);

    const floorRing = new THREE.Mesh(
      trackGeo(new THREE.RingGeometry(1.4, portal.radius, 36)),
      trackMat(
        new THREE.MeshBasicMaterial({
          color: portal.color,
          transparent: true,
          opacity: 0.78,
          side: THREE.DoubleSide,
          depthWrite: false,
        }),
      ),
    );
    floorRing.rotation.x = -Math.PI / 2;
    floorRing.position.y = 0.07;
    pGroup.add(floorRing);

    const portalLight = new THREE.PointLight(portal.color, 5.5, 14, 1.6);
    portalLight.position.set(0, 2.2, 0);
    pGroup.add(portalLight);
    accentLights.push({ light: portalLight, baseIntensity: 5.5 });

    floatingMeshes.push({ mesh: innerRing, baseY: 2.05, phase: 2.1 });
    group.add(pGroup);
  }

  addReflectiveWetPuddles(
    group,
    [
      { x: 6.5, z: -7.5, r: 2.1, tint: '#2a1a3d' },
      { x: -7.5, z: 6.5, r: 2.0, tint: '#1b2640' },
      { x: 8.0, z: 11.0, r: 1.8, tint: '#291c3a' },
    ],
    trackGeo,
    trackMat,
  );
  const shrineParticles = createAtmosphericParticles(
    MAPS.cyber_shrine_02.bounds,
    '#fbcfe8',
    '#f472b6',
    160,
  );
  group.add(shrineParticles.points);

  let blend = 0;
  const currentSunOffset = shrineDay.sunOffset.clone();
  const targetSky = new THREE.Color();
  const targetFog = new THREE.Color();
  const targetSun = new THREE.Color();
  const targetHemiSky = new THREE.Color();
  const targetHemiGround = new THREE.Color();
  const fieldSkyScratch = new THREE.Color();
  const fieldFogScratch = new THREE.Color();
  const fieldSunScratch = new THREE.Color();
  const fieldAmbientScratch = new THREE.Color();
  let currentBloom = 0.58;

  const update = (
    mode: DayNightMode,
    fieldEvent: FieldEventId | null,
    dt: number,
    elapsed: number,
    focusX: number,
    focusZ: number,
  ): number => {
    const targetBlend = mode === 'night' ? 1 : 0;
    const lerpSpeed = Math.min(1, dt * 2.5);
    blend += (targetBlend - blend) * lerpSpeed;

    targetSky.copy(shrineDay.sky).lerp(shrineNight.sky, blend);
    targetFog.copy(shrineDay.fog).lerp(shrineNight.fog, blend);
    let targetFogDensity = THREE.MathUtils.lerp(shrineDay.fogDensity, shrineNight.fogDensity, blend);
    targetSun.copy(shrineDay.sunColor).lerp(shrineNight.sunColor, blend);
    let targetSunIntensity = THREE.MathUtils.lerp(
      shrineDay.sunIntensity,
      shrineNight.sunIntensity,
      blend,
    );
    targetHemiSky.copy(shrineDay.hemiSky).lerp(shrineNight.hemiSky, blend);
    targetHemiGround.copy(shrineDay.hemiGround).lerp(shrineNight.hemiGround, blend);
    let targetHemiIntensity = THREE.MathUtils.lerp(
      shrineDay.hemiIntensity,
      shrineNight.hemiIntensity,
      blend,
    );
    let targetBloom = THREE.MathUtils.lerp(0.55, 0.82, blend);

    if (fieldEvent !== null) {
      const fl = FIELD_EVENTS[fieldEvent].lighting;
      fieldSkyScratch.set(fl.skyBottom);
      fieldFogScratch.set(fl.fogColor);
      fieldSunScratch.set(fl.sunColor);
      fieldAmbientScratch.set(fl.ambientColor);
      const inf = 0.55;
      targetSky.lerp(fieldSkyScratch, inf);
      targetFog.lerp(fieldFogScratch, inf);
      targetFogDensity = THREE.MathUtils.lerp(targetFogDensity, fl.fogDensity, inf);
      targetSun.lerp(fieldSunScratch, inf);
      targetSunIntensity = THREE.MathUtils.lerp(targetSunIntensity, fl.sunIntensity, inf);
      targetHemiSky.lerp(fieldAmbientScratch, inf);
      targetBloom = THREE.MathUtils.lerp(targetBloom, fl.bloomStrength * 0.78, inf);
    }

    skyColor.lerp(targetSky, lerpSpeed);
    fog.color.lerp(targetFog, lerpSpeed);
    fog.density = THREE.MathUtils.lerp(fog.density, targetFogDensity, lerpSpeed);

    sunLight.color.lerp(targetSun, lerpSpeed);
    sunLight.intensity = THREE.MathUtils.lerp(sunLight.intensity, targetSunIntensity, lerpSpeed);
    currentSunOffset.copy(shrineDay.sunOffset).lerp(shrineNight.sunOffset, blend);
    updateSnappedSunShadow(sunLight, focusX, focusZ, currentSunOffset);

    hemiLight.color.lerp(targetHemiSky, lerpSpeed);
    hemiLight.groundColor.lerp(targetHemiGround, lerpSpeed);
    hemiLight.intensity = THREE.MathUtils.lerp(hemiLight.intensity, targetHemiIntensity, lerpSpeed);

    const neonIntensity = THREE.MathUtils.lerp(
      shrineDay.neonEmissive,
      shrineNight.neonEmissive,
      blend,
    );
    for (const mat of neonMaterials) {
      mat.emissiveIntensity = neonIntensity * (0.95 + Math.sin(elapsed * 7) * 0.05);
    }

    const pointScale = THREE.MathUtils.lerp(
      shrineDay.pointLightScale,
      shrineNight.pointLightScale,
      blend,
    );
    for (let i = 0; i < accentLights.length; i += 1) {
      const entry = accentLights[i];
      if (!entry) continue;
      entry.light.intensity = entry.baseIntensity * pointScale * computeOrganicFlicker(elapsed, i);
    }

    shrineParticles.update(mode, fieldEvent, dt, elapsed);

    for (const item of floatingMeshes) {
      item.mesh.position.y = item.baseY + Math.sin(elapsed * 2.2 + item.phase) * 0.22;
      item.mesh.rotation.y = elapsed * 1.1 + item.phase;
    }

    currentBloom = THREE.MathUtils.lerp(currentBloom, targetBloom, lerpSpeed);
    return currentBloom;
  };

  const setQuality = (tier: SceneQualityTier): void => {
    shrineParticles.setQuality(tier);
    const nextSize = tier === 'medium' ? 1024 : 2048;
    if (sunLight.shadow.mapSize.x !== nextSize) {
      sunLight.shadow.map?.dispose();
      sunLight.shadow.map = null;
      configureTightShadowCamera(sunLight, nextSize);
    }
  };

  const dispose = (): void => {
    scene.remove(group, sunLight, sunLight.target, hemiLight);
    shrineParticles.dispose();
    for (const g of geometries) g.dispose();
    for (const m of materials) m.dispose();
    for (const t of textures) t.dispose();
  };

  return { group, sunLight, hemiLight, setQuality, update, dispose };
}

function createCobblestoneTexture(): THREE.CanvasTexture {
  const size = 64;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.fillStyle = '#5c5968';
    ctx.fillRect(0, 0, size, size);
    const stones = ['#8c8799', '#9b96a8', '#7d798a', '#a6a0b3', '#757082'];
    let seed = 4242;
    const nextRand = (): number => {
      seed = (seed * 16807) % 2147483647;
      return seed / 2147483647;
    };
    for (let row = 0; row < 8; row += 1) {
      const offset = (row % 2) * 4;
      for (let col = 0; col < 8; col += 1) {
        const x = (col * 8 + offset) % size;
        const y = row * 8;
        ctx.fillStyle = stones[Math.floor(nextRand() * stones.length)] ?? '#8c8799';
        ctx.fillRect(x + 1, y + 1, 6, 6);
        ctx.fillStyle = 'rgba(255,255,255,0.12)';
        ctx.fillRect(x + 1, y + 1, 6, 1);
      }
    }
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(16, 16);
  tex.magFilter = THREE.NearestFilter;
  tex.minFilter = THREE.NearestFilter;
  tex.generateMipmaps = false;
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/**
 * Builds the HD-2D Safe Zone Starter Town ("Rift Haven Town" / starter_town_00):
 * Cobblestone town square, central healing fountain, Adventurer's Guild Hall,
 * 4 specialized shop stalls (Potion, Weapon, Armor, Blacksmith Forge),
 * fortified perimeter walls + guarded North Gate leading outside to Rift Nexus.
 */
export function buildStarterTownScene(scene: THREE.Scene): RiftNexusEnvironment {
  const group = new THREE.Group();
  scene.add(group);

  const geometries: THREE.BufferGeometry[] = [];
  const materials: THREE.Material[] = [];
  const textures: THREE.Texture[] = [];
  const neonMaterials: THREE.MeshStandardMaterial[] = [];
  const lanternMaterials: THREE.MeshStandardMaterial[] = [];
  const accentLights: Array<{ light: THREE.PointLight; baseIntensity: number }> = [];
  const floatingMeshes: Array<{ mesh: THREE.Mesh; baseY: number; phase: number }> = [];

  const trackGeo = <T extends THREE.BufferGeometry>(g: T): T => {
    geometries.push(g);
    return g;
  };
  const trackMat = <T extends THREE.Material>(m: T): T => {
    materials.push(m);
    return m;
  };
  const trackTex = <T extends THREE.Texture>(t: T): T => {
    textures.push(t);
    return t;
  };

  const townDay: LightingPreset = {
    sky: new THREE.Color('#7dc4f7'),
    fog: new THREE.Color('#a8d8f8'),
    fogDensity: 0.0068,
    sunColor: new THREE.Color('#fff5dc'),
    sunIntensity: 2.4,
    sunOffset: new THREE.Vector3(22, 34, 18),
    hemiSky: new THREE.Color('#d8f0ff'),
    hemiGround: new THREE.Color('#5a6748'),
    hemiIntensity: 1.0,
    neonEmissive: 0.95,
    lanternEmissive: 0.55,
    pointLightScale: 0.35,
  };

  const townNight: LightingPreset = {
    sky: new THREE.Color('#0c0b24'),
    fog: new THREE.Color('#18143b'),
    fogDensity: 0.013,
    sunColor: new THREE.Color('#a6c8ff'),
    sunIntensity: 1.25,
    sunOffset: new THREE.Vector3(-18, 28, 16),
    hemiSky: new THREE.Color('#635aa8'),
    hemiGround: new THREE.Color('#251e3d'),
    hemiIntensity: 0.78,
    neonEmissive: 2.1,
    lanternEmissive: 2.4,
    pointLightScale: 1.0,
  };

  const hemiLight = new THREE.HemisphereLight(
    townDay.hemiSky.getHex(),
    townDay.hemiGround.getHex(),
    townDay.hemiIntensity,
  );
  scene.add(hemiLight);

  const sunLight = new THREE.DirectionalLight(townDay.sunColor.getHex(), townDay.sunIntensity);
  sunLight.position.copy(townDay.sunOffset);
  sunLight.castShadow = true;
  configureTightShadowCamera(sunLight, 2048);
  scene.add(sunLight);
  scene.add(sunLight.target);

  const skyColor = townDay.sky.clone();
  const fog = new THREE.FogExp2(townDay.fog.getHex(), townDay.fogDensity);
  scene.background = skyColor;
  scene.fog = fog;

  const bounds = MAPS.starter_town_00.bounds;
  const mapW = bounds.maxX - bounds.minX;
  const mapD = bounds.maxZ - bounds.minZ;

  // Outer grassy town lawn + Diorama plinth
  const grassTex = trackTex(createPixelGrassTexture());
  grassTex.repeat.set(14, 14);
  const grassGround = new THREE.Mesh(
    trackGeo(new THREE.PlaneGeometry(mapW + 10, mapD + 10)),
    trackMat(new THREE.MeshStandardMaterial({ map: grassTex, roughness: 0.94 })),
  );
  grassGround.rotation.x = -Math.PI / 2;
  grassGround.receiveShadow = true;
  group.add(grassGround);

  const plinth = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(mapW + 11, 5, mapD + 11)),
    trackMat(new THREE.MeshStandardMaterial({ color: '#3b354a', roughness: 0.92, flatShading: true })),
  );
  plinth.position.y = -2.52;
  group.add(plinth);

  // Cobblestone Town Square
  const cobbleTex = trackTex(createCobblestoneTexture());
  const townSquare = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(34, 0.08, 32)),
    trackMat(new THREE.MeshStandardMaterial({ map: cobbleTex, roughness: 0.88 })),
  );
  townSquare.position.set(0, 0.02, -1);
  townSquare.receiveShadow = true;
  group.add(townSquare);

  // Road to North Gate
  const northRoad = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(7.2, 0.09, 10)),
    trackMat(new THREE.MeshStandardMaterial({ map: cobbleTex, roughness: 0.86 })),
  );
  northRoad.position.set(0, 0.03, -15.5);
  northRoad.receiveShadow = true;
  group.add(northRoad);

  // Shared architectural materials
  const wallStoneMat = trackMat(
    new THREE.MeshStandardMaterial({ color: '#9ba2b8', roughness: 0.85, flatShading: true }),
  );
  const darkStoneMat = trackMat(
    new THREE.MeshStandardMaterial({ color: '#53586e', roughness: 0.88, flatShading: true }),
  );
  const woodMat = trackMat(
    new THREE.MeshStandardMaterial({ color: '#784c2c', roughness: 0.88, flatShading: true }),
  );
  const goldTrimMat = trackMat(
    new THREE.MeshStandardMaterial({ color: '#fbbf24', roughness: 0.35, metalness: 0.55 }),
  );
  const foliageMat = trackMat(
    new THREE.MeshStandardMaterial({ color: '#2e7d47', roughness: 0.88, flatShading: true }),
  );
  const sakuraMat = trackMat(
    new THREE.MeshStandardMaterial({ color: '#f9a8d4', roughness: 0.82, flatShading: true }),
  );
  const lanternMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: '#fef08a',
      emissive: new THREE.Color('#f59e0b'),
      emissiveIntensity: 0.9,
      roughness: 0.3,
    }),
  );
  lanternMaterials.push(lanternMat);

  // --- Central Safe Haven Crystal Fountain (0, 0) ---
  const fountainRim = new THREE.Mesh(
    trackGeo(new THREE.CylinderGeometry(3.1, 3.4, 0.55, 12)),
    wallStoneMat,
  );
  fountainRim.position.set(0, 0.3, 0);
  fountainRim.castShadow = true;
  fountainRim.receiveShadow = true;
  group.add(fountainRim);

  const waterMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: '#38bdf8',
      emissive: new THREE.Color('#0ea5e9'),
      emissiveIntensity: 0.85,
      roughness: 0.15,
    }),
  );
  neonMaterials.push(waterMat);
  const fountainWater = new THREE.Mesh(
    trackGeo(new THREE.CylinderGeometry(2.6, 2.6, 0.45, 12)),
    waterMat,
  );
  fountainWater.position.set(0, 0.38, 0);
  group.add(fountainWater);

  const fountainPillar = new THREE.Mesh(
    trackGeo(new THREE.CylinderGeometry(0.45, 0.65, 1.8, 8)),
    darkStoneMat,
  );
  fountainPillar.position.set(0, 1.1, 0);
  fountainPillar.castShadow = true;
  group.add(fountainPillar);

  const safeCrystalMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: '#fde047',
      emissive: new THREE.Color('#fbbf24'),
      emissiveIntensity: 1.35,
      roughness: 0.2,
      flatShading: true,
    }),
  );
  neonMaterials.push(safeCrystalMat);
  const townCrystal = new THREE.Mesh(
    trackGeo(new THREE.OctahedronGeometry(0.72, 0)),
    safeCrystalMat,
  );
  townCrystal.position.set(0, 2.9, 0);
  townCrystal.castShadow = true;
  group.add(townCrystal);
  floatingMeshes.push({ mesh: townCrystal, baseY: 2.9, phase: 0 });

  const fountainLight = new THREE.PointLight('#fbbf24', 12, 16, 1.6);
  fountainLight.position.set(0, 3.2, 0);
  group.add(fountainLight);
  accentLights.push({ light: fountainLight, baseIntensity: 12 });

  // Helper: Market Stall / Pavilion builder
  const buildShopStall = (
    x: number,
    z: number,
    rotY: number,
    roofHex: string,
    signLabel: string,
    signAccent: string,
    width = 4.4,
  ): void => {
    const stall = new THREE.Group();
    stall.position.set(x, 0, z);
    stall.rotation.y = rotY;

    const roofMat = trackMat(
      new THREE.MeshStandardMaterial({ color: roofHex, roughness: 0.65, flatShading: true }),
    );
    const base = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(width, 1.1, 2.2)), woodMat);
    base.position.y = 0.55;
    base.castShadow = true;
    base.receiveShadow = true;
    stall.add(base);

    const counterTop = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(width + 0.3, 0.16, 2.5)),
      wallStoneMat,
    );
    counterTop.position.y = 1.15;
    counterTop.castShadow = true;
    stall.add(counterTop);

    // 4 Corner Posts
    const postGeo = trackGeo(new THREE.BoxGeometry(0.22, 3.0, 0.22));
    for (const px of [-width / 2 + 0.2, width / 2 - 0.2]) {
      for (const pz of [-0.95, 0.95]) {
        const post = new THREE.Mesh(postGeo, woodMat);
        post.position.set(px, 1.5, pz);
        post.castShadow = true;
        stall.add(post);
      }
    }

    // Sloped Awning Roof
    const roof = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(width + 0.8, 0.35, 3.1)), roofMat);
    roof.position.set(0, 3.1, 0.1);
    roof.rotation.x = 0.16;
    roof.castShadow = true;
    roof.receiveShadow = true;
    stall.add(roof);

    // Glowing Shop Signboard
    const signTex = trackTex(createNeonSignTexture(signLabel, signAccent, '#111827'));
    const signMat = trackMat(
      new THREE.MeshStandardMaterial({
        map: signTex,
        emissiveMap: signTex,
        emissive: new THREE.Color('#ffffff'),
        emissiveIntensity: 1.1,
        roughness: 0.3,
      }),
    );
    neonMaterials.push(signMat);
    const signBoard = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(2.6, 1.0, 0.14)), signMat);
    signBoard.position.set(0, 3.85, 0.4);
    stall.add(signBoard);

    const shopLight = new THREE.PointLight(signAccent, 6.5, 11, 1.7);
    shopLight.position.set(0, 2.6, 1.6);
    stall.add(shopLight);
    accentLights.push({ light: shopLight, baseIntensity: 6.5 });

    group.add(stall);
  };

  // 1. Guild Master Sora's Adventurer Guild Pavilion (North Center)
  buildShopStall(0, -11.4, 0, '#991b1b', 'GUILD', '#fde047', 5.4);
  // 2. Alchemist Mira's Potion Shop (West)
  buildShopStall(-12.2, -1.5, Math.PI / 2, '#047857', 'POTION', '#34d399', 4.6);
  // 3. Master Kenji's Weapon Shop (Northwest)
  buildShopStall(-7.2, -10.5, 0.25, '#b91c1c', 'WEAPON', '#fbbf24', 4.4);
  // 4. Tailor Aria's Armor Shop (Northeast)
  buildShopStall(7.2, -10.5, -0.25, '#5b21b6', 'ARMOR', '#38f6ff', 4.4);
  // 5. Blacksmith Vulcan's Forge (East)
  buildShopStall(12.2, -1.5, -Math.PI / 2, '#9a3412', 'FORGE', '#fb923c', 4.6);

  // --- Fortified Town Perimeter Walls (Visual Safe Zone Barrier!) ---
  const addWallSegment = (x: number, z: number, w: number, d: number, h = 2.6): void => {
    const wall = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(w, h, d)), wallStoneMat);
    wall.position.set(x, h / 2, z);
    wall.castShadow = true;
    wall.receiveShadow = true;
    group.add(wall);

    const cap = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(w + 0.25, 0.28, d + 0.25)), darkStoneMat);
    cap.position.set(x, h + 0.14, z);
    group.add(cap);
  };

  // South, West, East full walls
  addWallSegment(0, 19.5, 42, 1.4);
  addWallSegment(-21, 0, 1.4, 40);
  addWallSegment(21, 0, 1.4, 40);
  // North wall split by the grand Guarded North Gate (x = -4.2..+4.2 open for warp portal!)
  addWallSegment(-12.8, -19.5, 16.8, 1.4);
  addWallSegment(12.8, -19.5, 16.8, 1.4);

  // 4 Corner Watchtowers + 2 Gate Towers
  const towerPositions: ReadonlyArray<readonly [number, number]> = [
    [-21, -19.5],
    [21, -19.5],
    [-21, 19.5],
    [21, 19.5],
    [-4.6, -19.2],
    [4.6, -19.2],
  ];
  for (const [tx, tz] of towerPositions) {
    const tower = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(2.6, 4.8, 2.6)), darkStoneMat);
    tower.position.set(tx, 2.4, tz);
    tower.castShadow = true;
    tower.receiveShadow = true;
    group.add(tower);

    const roof = new THREE.Mesh(
      trackGeo(new THREE.ConeGeometry(2.2, 1.8, 4)),
      trackMat(new THREE.MeshStandardMaterial({ color: '#1e3a8a', roughness: 0.65, flatShading: true })),
    );
    roof.position.set(tx, 5.7, tz);
    roof.rotation.y = Math.PI / 4;
    roof.castShadow = true;
    group.add(roof);
  }

  // North Gate Overhead Archway Beam
  const gateBeam = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(10.4, 0.75, 1.8)), goldTrimMat);
  gateBeam.position.set(0, 4.6, -19.2);
  gateBeam.castShadow = true;
  group.add(gateBeam);

  // Cozy Town Lanterns + Decorative Trees
  const lanternSpots: ReadonlyArray<readonly [number, number]> = [
    [-5.5, 4.5],
    [5.5, 4.5],
    [-5.5, -4.5],
    [5.5, -4.5],
    [-3.6, -15.5],
    [3.6, -15.5],
  ];
  for (const [lx, lz] of lanternSpots) {
    const pole = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.1, 0.14, 2.8, 6)), darkStoneMat);
    pole.position.set(lx, 1.4, lz);
    pole.castShadow = true;
    group.add(pole);

    const lamp = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.45, 0.5, 0.45)), lanternMat);
    lamp.position.set(lx, 2.95, lz);
    group.add(lamp);

    const pt = new THREE.PointLight('#fbbf24', 5.5, 10, 1.8);
    pt.position.set(lx, 3.0, lz);
    group.add(pt);
    accentLights.push({ light: pt, baseIntensity: 5.5 });
  }

  const treeSpots: ReadonlyArray<readonly [number, number, boolean]> = [
    [-16.5, 13.5, true],
    [16.5, 13.5, false],
    [-16.5, 6.0, false],
    [16.5, 6.0, true],
    [-16.5, -14.0, true],
    [16.5, -14.0, true],
    [-9.5, 14.5, false],
    [9.5, 14.5, true],
  ];
  for (const [tx, tz, isSakura] of treeSpots) {
    const trunk = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.24, 0.35, 2.1, 6)), woodMat);
    trunk.position.set(tx, 1.05, tz);
    trunk.castShadow = true;
    group.add(trunk);

    const canopy = new THREE.Mesh(
      trackGeo(new THREE.DodecahedronGeometry(1.45, 0)),
      isSakura ? sakuraMat : foliageMat,
    );
    canopy.position.set(tx, 2.8, tz);
    canopy.castShadow = true;
    canopy.receiveShadow = true;
    group.add(canopy);
  }

  // --- Warp Portals leaving Starter Town (North Gate -> Rift Nexus Field) ---
  for (const portalId of WARP_PORTAL_IDS) {
    const portal = WARP_PORTALS[portalId];
    if (portal.fromMapId !== 'starter_town_00') continue;

    const pGroup = new THREE.Group();
    pGroup.position.set(portal.x, 0, portal.z);

    const portalMat = trackMat(
      new THREE.MeshStandardMaterial({
        color: portal.color,
        emissive: new THREE.Color(portal.color),
        emissiveIntensity: 1.65,
        roughness: 0.2,
        metalness: 0.4,
      }),
    );
    neonMaterials.push(portalMat);

    const outerTorus = new THREE.Mesh(
      trackGeo(new THREE.TorusGeometry(1.85, 0.14, 12, 32)),
      portalMat,
    );
    outerTorus.position.y = 2.1;
    pGroup.add(outerTorus);

    const innerRing = new THREE.Mesh(
      trackGeo(new THREE.TorusGeometry(1.2, 0.08, 10, 28)),
      trackMat(
        new THREE.MeshBasicMaterial({
          color: '#fef08a',
          transparent: true,
          opacity: 0.85,
        }),
      ),
    );
    innerRing.position.y = 2.1;
    pGroup.add(innerRing);

    const beam = new THREE.Mesh(
      trackGeo(new THREE.CylinderGeometry(1.2, 1.6, 4.4, 24, 1, true)),
      trackMat(
        new THREE.MeshBasicMaterial({
          color: portal.color,
          transparent: true,
          opacity: 0.22,
          side: THREE.DoubleSide,
          blending: THREE.AdditiveBlending,
          depthWrite: false,
        }),
      ),
    );
    beam.position.y = 2.2;
    pGroup.add(beam);

    const floorRing = new THREE.Mesh(
      trackGeo(new THREE.RingGeometry(1.4, portal.radius, 36)),
      trackMat(
        new THREE.MeshBasicMaterial({
          color: portal.color,
          transparent: true,
          opacity: 0.72,
          side: THREE.DoubleSide,
          depthWrite: false,
        }),
      ),
    );
    floorRing.rotation.x = -Math.PI / 2;
    floorRing.position.y = 0.08;
    pGroup.add(floorRing);

    const portalLight = new THREE.PointLight(portal.color, 5.5, 14, 1.6);
    portalLight.position.set(0, 2.2, 0);
    pGroup.add(portalLight);
    accentLights.push({ light: portalLight, baseIntensity: 5.5 });

    floatingMeshes.push({ mesh: innerRing, baseY: 2.1, phase: 1.4 });
    group.add(pGroup);
  }

  const townGrass = createInstancedSwayingGrass(MAPS.starter_town_00.bounds, 120, '#5ea350', 11.5, 4.0);
  group.add(townGrass.mesh);
  addReflectiveWetPuddles(
    group,
    [
      { x: 4.5, z: 3.5, r: 1.5, tint: '#1d2d45' },
      { x: -5.2, z: -4.8, r: 1.4, tint: '#1b2b3e' },
    ],
    trackGeo,
    trackMat,
  );
  const townParticles = createAtmosphericParticles(
    MAPS.starter_town_00.bounds,
    '#fef3c7',
    '#93c5fd',
    110,
  );
  group.add(townParticles.points);

  let blend = 0;
  const currentSunOffset = townDay.sunOffset.clone();
  const targetSky = new THREE.Color();
  const targetFog = new THREE.Color();
  const targetSun = new THREE.Color();
  const targetHemiSky = new THREE.Color();
  const targetHemiGround = new THREE.Color();
  let currentBloom = 0.36;

  const update = (
    mode: DayNightMode,
    _fieldEvent: FieldEventId | null,
    dt: number,
    elapsed: number,
    focusX: number,
    focusZ: number,
  ): number => {
    const targetBlend = mode === 'night' ? 1 : 0;
    const lerpSpeed = Math.min(1, dt * 2.5);
    blend += (targetBlend - blend) * lerpSpeed;

    targetSky.copy(townDay.sky).lerp(townNight.sky, blend);
    targetFog.copy(townDay.fog).lerp(townNight.fog, blend);
    const targetFogDensity = THREE.MathUtils.lerp(townDay.fogDensity, townNight.fogDensity, blend);
    targetSun.copy(townDay.sunColor).lerp(townNight.sunColor, blend);
    const targetSunIntensity = THREE.MathUtils.lerp(
      townDay.sunIntensity,
      townNight.sunIntensity,
      blend,
    );
    targetHemiSky.copy(townDay.hemiSky).lerp(townNight.hemiSky, blend);
    targetHemiGround.copy(townDay.hemiGround).lerp(townNight.hemiGround, blend);
    const targetHemiIntensity = THREE.MathUtils.lerp(
      townDay.hemiIntensity,
      townNight.hemiIntensity,
      blend,
    );
    const targetBloom = THREE.MathUtils.lerp(0.34, 0.56, blend);

    skyColor.lerp(targetSky, lerpSpeed);
    fog.color.lerp(targetFog, lerpSpeed);
    fog.density = THREE.MathUtils.lerp(fog.density, targetFogDensity, lerpSpeed);

    sunLight.color.lerp(targetSun, lerpSpeed);
    sunLight.intensity = THREE.MathUtils.lerp(sunLight.intensity, targetSunIntensity, lerpSpeed);
    currentSunOffset.copy(townDay.sunOffset).lerp(townNight.sunOffset, blend);
    updateSnappedSunShadow(sunLight, focusX, focusZ, currentSunOffset);

    hemiLight.color.lerp(targetHemiSky, lerpSpeed);
    hemiLight.groundColor.lerp(targetHemiGround, lerpSpeed);
    hemiLight.intensity = THREE.MathUtils.lerp(hemiLight.intensity, targetHemiIntensity, lerpSpeed);

    const neonIntensity = THREE.MathUtils.lerp(townDay.neonEmissive, townNight.neonEmissive, blend);
    for (const mat of neonMaterials) {
      mat.emissiveIntensity = neonIntensity * (0.95 + Math.sin(elapsed * 5) * 0.05);
    }

    const lIntensity = THREE.MathUtils.lerp(townDay.lanternEmissive, townNight.lanternEmissive, blend);
    for (const mat of lanternMaterials) {
      mat.emissiveIntensity = lIntensity * (0.92 + Math.sin(elapsed * 6.5) * 0.08);
    }

    const pointScale = THREE.MathUtils.lerp(
      townDay.pointLightScale,
      townNight.pointLightScale,
      blend,
    );
    for (let i = 0; i < accentLights.length; i += 1) {
      const entry = accentLights[i];
      if (!entry) continue;
      entry.light.intensity = entry.baseIntensity * pointScale * computeOrganicFlicker(elapsed, i);
    }

    townGrass.update(elapsed);
    townParticles.update(mode, null, dt, elapsed);

    for (const item of floatingMeshes) {
      item.mesh.position.y = item.baseY + Math.sin(elapsed * 2.0 + item.phase) * 0.18;
      item.mesh.rotation.y = elapsed * 0.9 + item.phase;
    }

    currentBloom = THREE.MathUtils.lerp(currentBloom, targetBloom, lerpSpeed);
    return currentBloom;
  };

  const setQuality = (tier: SceneQualityTier): void => {
    townGrass.setQuality(tier);
    townParticles.setQuality(tier);
    const nextSize = tier === 'medium' ? 1024 : 2048;
    if (sunLight.shadow.mapSize.x !== nextSize) {
      sunLight.shadow.map?.dispose();
      sunLight.shadow.map = null;
      configureTightShadowCamera(sunLight, nextSize);
    }
  };

  const dispose = (): void => {
    scene.remove(group, sunLight, sunLight.target, hemiLight);
    townGrass.dispose();
    townParticles.dispose();
    for (const g of geometries) g.dispose();
    for (const m of materials) m.dispose();
    for (const t of textures) t.dispose();
  };

  return { group, sunLight, hemiLight, setQuality, update, dispose };
}

export function buildMapScene(scene: THREE.Scene, mapId: MapId): RiftNexusEnvironment {
  if (mapId === 'starter_town_00') {
    return buildStarterTownScene(scene);
  }
  if (mapId === 'cyber_shrine_02') {
    return buildCyberShrineScene(scene);
  }
  if (mapId === 'scifi_citadel_03') {
    return buildSciFiCitadelScene(scene);
  }
  if (mapId === 'demon_abyss_04') {
    return buildDemonAbyssScene(scene);
  }
  if (mapId === 'retro_arcade_05') {
    return buildRetroArcadeScene(scene);
  }
  if (mapId === 'chaos_rift_arena') {
    return buildChaosRiftArenaScene(scene);
  }
  return buildRiftNexusScene(scene);
}
