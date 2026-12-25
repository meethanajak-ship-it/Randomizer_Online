/**
 * Dedicated HD-2D Low-Poly Diorama builders for the 3 additional themed realms:
 *   1. Neon Sci-Fi Metropolis (`scifi_citadel_03`) — metallic cyber grid, holo towers, plasma conduits
 *   2. Crimson Demon Abyss (`demon_abyss_04`) — obsidian rock, glowing lava rivers, hellfire spires
 *   3. 8-Bit Retro Glitch Realm (`retro_arcade_05`) — synthwave grid, floating voxel blocks, warp pipes
 */
import * as THREE from 'three';
import { FIELD_EVENTS, MAPS, WARP_PORTALS, WARP_PORTAL_IDS } from '@game/shared';
import type { FieldEventId, MapId } from '@game/shared';
import type { DayNightMode, RiftNexusEnvironment, SceneQualityTier } from './SceneBuilder';
import {
  addReflectiveWetPuddles,
  computeOrganicFlicker,
  configureTightShadowCamera,
  createAtmosphericParticles,
  updateSnappedSunShadow,
} from './sceneAtmosphere';

interface RealmLightingPreset {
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
  readonly pointLightScale: number;
}

function createTiledGridTexture(
  bg: string,
  cellA: string,
  cellB: string,
  lineColor: string,
  repeat = 22,
): THREE.CanvasTexture {
  const size = 64;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, size, size);
    for (let y = 0; y < size; y += 16) {
      for (let x = 0; x < size; x += 16) {
        ctx.fillStyle = ((x + y) / 16) % 2 === 0 ? cellA : cellB;
        ctx.fillRect(x + 1, y + 1, 14, 14);
      }
    }
    ctx.strokeStyle = lineColor;
    ctx.lineWidth = 2;
    for (let i = 0; i <= size; i += 16) {
      ctx.beginPath();
      ctx.moveTo(i, 0);
      ctx.lineTo(i, size);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(0, i);
      ctx.lineTo(size, i);
      ctx.stroke();
    }
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeat, repeat);
  tex.magFilter = THREE.NearestFilter;
  tex.minFilter = THREE.NearestFilter;
  tex.generateMipmaps = false;
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createThemedRealmBase(
  scene: THREE.Scene,
  mapId: MapId,
  dayPreset: RealmLightingPreset,
  nightPreset: RealmLightingPreset,
  groundTex: THREE.CanvasTexture,
  plinthColor: string,
  populateDecor: (ctx: {
    group: THREE.Group;
    trackGeo: <T extends THREE.BufferGeometry>(g: T) => T;
    trackMat: <T extends THREE.Material>(m: T) => T;
    neonMaterials: THREE.MeshStandardMaterial[];
    accentLights: Array<{ light: THREE.PointLight; baseIntensity: number }>;
    floatingMeshes: Array<{ mesh: THREE.Mesh; baseY: number; phase: number }>;
  }) => void,
): RiftNexusEnvironment {
  const group = new THREE.Group();
  scene.add(group);

  const geometries: THREE.BufferGeometry[] = [];
  const materials: THREE.Material[] = [];
  const textures: THREE.Texture[] = [groundTex];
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

  const hemiLight = new THREE.HemisphereLight(
    dayPreset.hemiSky.getHex(),
    dayPreset.hemiGround.getHex(),
    dayPreset.hemiIntensity,
  );
  scene.add(hemiLight);

  const sunLight = new THREE.DirectionalLight(dayPreset.sunColor.getHex(), dayPreset.sunIntensity);
  sunLight.position.copy(dayPreset.sunOffset);
  sunLight.castShadow = true;
  configureTightShadowCamera(sunLight, 2048);
  scene.add(sunLight);
  scene.add(sunLight.target);

  const skyColor = dayPreset.sky.clone();
  const fog = new THREE.FogExp2(dayPreset.fog.getHex(), dayPreset.fogDensity);
  scene.background = skyColor;
  scene.fog = fog;

  const bounds = MAPS[mapId].bounds;
  const mapW = bounds.maxX - bounds.minX;
  const mapD = bounds.maxZ - bounds.minZ;

  const ground = new THREE.Mesh(
    trackGeo(new THREE.PlaneGeometry(mapW + 8, mapD + 8)),
    trackMat(new THREE.MeshStandardMaterial({ map: groundTex, roughness: 0.85, metalness: 0.12 })),
  );
  ground.rotation.x = -Math.PI / 2;
  ground.receiveShadow = true;
  group.add(ground);

  const plinth = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(mapW + 9, 5, mapD + 9)),
    trackMat(new THREE.MeshStandardMaterial({ color: plinthColor, roughness: 0.9, flatShading: true })),
  );
  plinth.position.y = -2.52;
  group.add(plinth);

  populateDecor({
    group,
    trackGeo,
    trackMat,
    neonMaterials,
    accentLights,
    floatingMeshes,
  });

  // Render all Warp Portals originating from this map
  for (const portalId of WARP_PORTAL_IDS) {
    const portal = WARP_PORTALS[portalId];
    if (portal.fromMapId !== mapId) continue;

    const pGroup = new THREE.Group();
    pGroup.position.set(portal.x, 0, portal.z);

    const portalMat = trackMat(
      new THREE.MeshStandardMaterial({
        color: portal.color,
        emissive: new THREE.Color(portal.color),
        emissiveIntensity: 1.75,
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
          color: '#ffffff',
          transparent: true,
          opacity: 0.82,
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

    floatingMeshes.push({ mesh: innerRing, baseY: 2.1, phase: 1.5 });
    group.add(pGroup);
  }

  addReflectiveWetPuddles(
    group,
    [
      { x: 7.5, z: -8.0, r: 2.0, tint: '#16243a' },
      { x: -8.0, z: 7.5, r: 1.9, tint: '#231633' },
    ],
    trackGeo,
    trackMat,
  );
  const realmParticles = createAtmosphericParticles(
    MAPS[mapId].bounds,
    dayPreset.sunColor.getStyle(),
    nightPreset.sunColor.getStyle(),
    150,
  );
  group.add(realmParticles.points);

  let blend = 0;
  const currentSunOffset = dayPreset.sunOffset.clone();
  const targetSky = new THREE.Color();
  const targetFog = new THREE.Color();
  const targetSun = new THREE.Color();
  const targetHemiSky = new THREE.Color();
  const targetHemiGround = new THREE.Color();
  const fieldSkyScratch = new THREE.Color();
  const fieldFogScratch = new THREE.Color();
  const fieldSunScratch = new THREE.Color();
  const fieldAmbientScratch = new THREE.Color();
  let currentBloom = 0.55;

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

    targetSky.copy(dayPreset.sky).lerp(nightPreset.sky, blend);
    targetFog.copy(dayPreset.fog).lerp(nightPreset.fog, blend);
    let targetFogDensity = THREE.MathUtils.lerp(dayPreset.fogDensity, nightPreset.fogDensity, blend);
    targetSun.copy(dayPreset.sunColor).lerp(nightPreset.sunColor, blend);
    let targetSunIntensity = THREE.MathUtils.lerp(dayPreset.sunIntensity, nightPreset.sunIntensity, blend);
    targetHemiSky.copy(dayPreset.hemiSky).lerp(nightPreset.hemiSky, blend);
    targetHemiGround.copy(dayPreset.hemiGround).lerp(nightPreset.hemiGround, blend);
    const targetHemiIntensity = THREE.MathUtils.lerp(dayPreset.hemiIntensity, nightPreset.hemiIntensity, blend);
    let targetBloom = THREE.MathUtils.lerp(0.52, 0.82, blend);

    if (fieldEvent !== null) {
      const fl = FIELD_EVENTS[fieldEvent].lighting;
      fieldSkyScratch.set(fl.skyBottom);
      fieldFogScratch.set(fl.fogColor);
      fieldSunScratch.set(fl.sunColor);
      fieldAmbientScratch.set(fl.ambientColor);
      const inf = 0.45;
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
    currentSunOffset.copy(dayPreset.sunOffset).lerp(nightPreset.sunOffset, blend);
    updateSnappedSunShadow(sunLight, focusX, focusZ, currentSunOffset);

    hemiLight.color.lerp(targetHemiSky, lerpSpeed);
    hemiLight.groundColor.lerp(targetHemiGround, lerpSpeed);
    hemiLight.intensity = THREE.MathUtils.lerp(hemiLight.intensity, targetHemiIntensity, lerpSpeed);

    const neonIntensity = THREE.MathUtils.lerp(dayPreset.neonEmissive, nightPreset.neonEmissive, blend);
    for (const mat of neonMaterials) {
      mat.emissiveIntensity = neonIntensity * (0.94 + Math.sin(elapsed * 6) * 0.06);
    }

    const pointScale = THREE.MathUtils.lerp(dayPreset.pointLightScale, nightPreset.pointLightScale, blend);
    for (let i = 0; i < accentLights.length; i += 1) {
      const entry = accentLights[i];
      if (!entry) continue;
      entry.light.intensity = entry.baseIntensity * pointScale * computeOrganicFlicker(elapsed, i);
    }

    realmParticles.update(mode, fieldEvent, dt, elapsed);

    for (const item of floatingMeshes) {
      item.mesh.position.y = item.baseY + Math.sin(elapsed * 2.1 + item.phase) * 0.25;
      item.mesh.rotation.y = elapsed * 1.1 + item.phase;
    }

    currentBloom = THREE.MathUtils.lerp(currentBloom, targetBloom, lerpSpeed);
    return currentBloom;
  };

  const setQuality = (tier: SceneQualityTier): void => {
    realmParticles.setQuality(tier);
    const nextSize = tier === 'medium' ? 1024 : 2048;
    if (sunLight.shadow.mapSize.x !== nextSize) {
      sunLight.shadow.map?.dispose();
      sunLight.shadow.map = null;
      configureTightShadowCamera(sunLight, nextSize);
    }
  };

  const dispose = (): void => {
    scene.remove(group, sunLight, sunLight.target, hemiLight);
    realmParticles.dispose();
    for (const g of geometries) g.dispose();
    for (const m of materials) m.dispose();
    for (const t of textures) t.dispose();
  };

  return { group, sunLight, hemiLight, setQuality, update, dispose };
}

/** Map 3: Neon Sci-Fi Metropolis (`scifi_citadel_03`) */
export function buildSciFiCitadelScene(scene: THREE.Scene): RiftNexusEnvironment {
  const groundTex = createTiledGridTexture('#0b1224', '#16233d', '#111b30', '#1e4e6e', 24);
  return createThemedRealmBase(
    scene,
    'scifi_citadel_03',
    {
      sky: new THREE.Color('#0d2240'),
      fog: new THREE.Color('#132d52'),
      fogDensity: 0.011,
      sunColor: new THREE.Color('#bae6fd'),
      sunIntensity: 1.9,
      sunOffset: new THREE.Vector3(24, 34, 18),
      hemiSky: new THREE.Color('#38bdf8'),
      hemiGround: new THREE.Color('#1e1b4b'),
      hemiIntensity: 0.9,
      neonEmissive: 1.45,
      pointLightScale: 0.75,
    },
    {
      sky: new THREE.Color('#040714'),
      fog: new THREE.Color('#081029'),
      fogDensity: 0.016,
      sunColor: new THREE.Color('#60a5fa'),
      sunIntensity: 1.1,
      sunOffset: new THREE.Vector3(-20, 28, 16),
      hemiSky: new THREE.Color('#312e81'),
      hemiGround: new THREE.Color('#09090b'),
      hemiIntensity: 0.65,
      neonEmissive: 2.35,
      pointLightScale: 1.0,
    },
    groundTex,
    '#0b1120',
    ({ group, trackGeo, trackMat, neonMaterials, accentLights, floatingMeshes }) => {
      const steelMat = trackMat(
        new THREE.MeshStandardMaterial({ color: '#1e293b', roughness: 0.35, metalness: 0.7 }),
      );
      const cyanMat = trackMat(
        new THREE.MeshStandardMaterial({
          color: '#22d3ee',
          emissive: new THREE.Color('#06b6d4'),
          emissiveIntensity: 1.5,
          roughness: 0.2,
        }),
      );
      const magentaMat = trackMat(
        new THREE.MeshStandardMaterial({
          color: '#e879f9',
          emissive: new THREE.Color('#c026d3'),
          emissiveIntensity: 1.4,
          roughness: 0.2,
        }),
      );
      neonMaterials.push(cyanMat, magentaMat);

      // Glowing central highway strip running South -> North
      const highway = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(5.5, 0.06, 68)), steelMat);
      highway.position.set(0, 0.03, 0);
      highway.receiveShadow = true;
      group.add(highway);

      for (const sx of [-2.9, 2.9]) {
        const rail = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.18, 0.09, 68)), cyanMat);
        rail.position.set(sx, 0.06, 0);
        group.add(rail);
      }

      // Perimeter futuristic skyscrapers & holo-pylons
      const towers: ReadonlyArray<readonly [number, number, number, boolean]> = [
        [-38, -28, 12, true],
        [38, -28, 14, false],
        [-39, 0, 10, false],
        [39, 0, 11, true],
        [-38, 26, 9, true],
        [38, 26, 10, false],
        [-18, -36, 13, false],
        [18, -36, 12, true],
      ];
      for (const [tx, tz, h, isCyan] of towers) {
        const body = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(4.5, h, 4.5)), steelMat);
        body.position.set(tx, h / 2, tz);
        body.castShadow = true;
        body.receiveShadow = true;
        group.add(body);

        const strip = new THREE.Mesh(
          trackGeo(new THREE.BoxGeometry(4.7, 0.35, 4.7)),
          isCyan ? cyanMat : magentaMat,
        );
        strip.position.set(tx, h - 1.2, tz);
        group.add(strip);
      }

      // Central floating Quantum Reactor Core
      const coreRing = new THREE.Mesh(trackGeo(new THREE.TorusGeometry(2.6, 0.16, 10, 28)), cyanMat);
      coreRing.position.set(0, 4.5, 0);
      group.add(coreRing);
      floatingMeshes.push({ mesh: coreRing, baseY: 4.5, phase: 0 });

      const coreLight = new THREE.PointLight('#22d3ee', 14, 22, 1.6);
      coreLight.position.set(0, 4.5, 0);
      group.add(coreLight);
      accentLights.push({ light: coreLight, baseIntensity: 14 });
    },
  );
}

/** Map 4: Crimson Demon Abyss (`demon_abyss_04`) */
export function buildDemonAbyssScene(scene: THREE.Scene): RiftNexusEnvironment {
  const groundTex = createTiledGridTexture('#180a0c', '#291217', '#210e12', '#7f1d1d', 22);
  return createThemedRealmBase(
    scene,
    'demon_abyss_04',
    {
      sky: new THREE.Color('#2d0910'),
      fog: new THREE.Color('#3b0c14'),
      fogDensity: 0.0135,
      sunColor: new THREE.Color('#fca5a5'),
      sunIntensity: 1.75,
      sunOffset: new THREE.Vector3(22, 30, 16),
      hemiSky: new THREE.Color('#b91c1c'),
      hemiGround: new THREE.Color('#1c0a0a'),
      hemiIntensity: 0.85,
      neonEmissive: 1.6,
      pointLightScale: 0.85,
    },
    {
      sky: new THREE.Color('#120306'),
      fog: new THREE.Color('#1f050a'),
      fogDensity: 0.0175,
      sunColor: new THREE.Color('#ef4444'),
      sunIntensity: 1.15,
      sunOffset: new THREE.Vector3(-18, 26, 16),
      hemiSky: new THREE.Color('#7f1d1d'),
      hemiGround: new THREE.Color('#090304'),
      hemiIntensity: 0.65,
      neonEmissive: 2.4,
      pointLightScale: 1.0,
    },
    groundTex,
    '#140608',
    ({ group, trackGeo, trackMat, neonMaterials, accentLights, floatingMeshes }) => {
      const obsidianMat = trackMat(
        new THREE.MeshStandardMaterial({ color: '#271a20', roughness: 0.85, flatShading: true }),
      );
      const lavaMat = trackMat(
        new THREE.MeshStandardMaterial({
          color: '#f97316',
          emissive: new THREE.Color('#ea580c'),
          emissiveIntensity: 1.7,
          roughness: 0.25,
        }),
      );
      const bloodRuneMat = trackMat(
        new THREE.MeshStandardMaterial({
          color: '#f43f5e',
          emissive: new THREE.Color('#dc2626'),
          emissiveIntensity: 1.6,
          roughness: 0.2,
        }),
      );
      neonMaterials.push(lavaMat, bloodRuneMat);

      // Glowing lava pools along East/West abyss borders
      for (const [lx, lz, w, d] of [
        [-38, 12, 6, 18],
        [38, -12, 6, 18],
        [-38, -20, 6, 14],
        [38, 16, 6, 14],
      ] as ReadonlyArray<readonly [number, number, number, number]>) {
        const pool = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(w, 0.08, d)), lavaMat);
        pool.position.set(lx, 0.04, lz);
        group.add(pool);
      }

      // Jagged Obsidian Demon Spires & Hellfire Braziers
      const spires: ReadonlyArray<readonly [number, number, number]> = [
        [-28, -32, 9],
        [28, -32, 10],
        [-34, 0, 8],
        [34, 0, 8],
        [-26, 28, 7],
        [26, 28, 7],
        [-10, -18, 6.5],
        [10, -18, 6.5],
      ];
      for (const [sx, sz, h] of spires) {
        const spire = new THREE.Mesh(trackGeo(new THREE.ConeGeometry(1.7, h, 5)), obsidianMat);
        spire.position.set(sx, h / 2, sz);
        spire.castShadow = true;
        spire.receiveShadow = true;
        group.add(spire);

        const flame = new THREE.Mesh(trackGeo(new THREE.OctahedronGeometry(0.65, 0)), lavaMat);
        flame.position.set(sx, h + 0.8, sz);
        group.add(flame);
        floatingMeshes.push({ mesh: flame, baseY: h + 0.8, phase: sx * 0.2 });
      }

      // Central Demonic Pentagram Seal
      const seal = new THREE.Mesh(trackGeo(new THREE.RingGeometry(4.2, 4.9, 6)), bloodRuneMat);
      seal.rotation.x = -Math.PI / 2;
      seal.position.set(0, 0.06, 0);
      group.add(seal);

      const hellLight = new THREE.PointLight('#f97316', 14, 22, 1.6);
      hellLight.position.set(0, 4.0, 0);
      group.add(hellLight);
      accentLights.push({ light: hellLight, baseIntensity: 14 });
    },
  );
}

/** Map 5: 8-Bit Retro Glitch Realm (`retro_arcade_05`) */
export function buildRetroArcadeScene(scene: THREE.Scene): RiftNexusEnvironment {
  const groundTex = createTiledGridTexture('#120624', '#1d0d38', '#170a2e', '#d946ef', 24);
  return createThemedRealmBase(
    scene,
    'retro_arcade_05',
    {
      sky: new THREE.Color('#1f0a3d'),
      fog: new THREE.Color('#2b0f54'),
      fogDensity: 0.0115,
      sunColor: new THREE.Color('#fde047'),
      sunIntensity: 1.95,
      sunOffset: new THREE.Vector3(24, 34, 18),
      hemiSky: new THREE.Color('#e879f9'),
      hemiGround: new THREE.Color('#1e1b4b'),
      hemiIntensity: 0.92,
      neonEmissive: 1.55,
      pointLightScale: 0.8,
    },
    {
      sky: new THREE.Color('#090214'),
      fog: new THREE.Color('#140529'),
      fogDensity: 0.0155,
      sunColor: new THREE.Color('#38f6ff'),
      sunIntensity: 1.2,
      sunOffset: new THREE.Vector3(-20, 28, 16),
      hemiSky: new THREE.Color('#7c3aed'),
      hemiGround: new THREE.Color('#09090b'),
      hemiIntensity: 0.72,
      neonEmissive: 2.35,
      pointLightScale: 1.0,
    },
    groundTex,
    '#140626',
    ({ group, trackGeo, trackMat, neonMaterials, accentLights, floatingMeshes }) => {
      const cyanBlock = trackMat(
        new THREE.MeshStandardMaterial({
          color: '#06b6d4',
          emissive: new THREE.Color('#0891b2'),
          emissiveIntensity: 1.2,
          roughness: 0.3,
        }),
      );
      const goldBlock = trackMat(
        new THREE.MeshStandardMaterial({
          color: '#facc15',
          emissive: new THREE.Color('#eab308'),
          emissiveIntensity: 1.35,
          roughness: 0.3,
        }),
      );
      const pipeGreen = trackMat(
        new THREE.MeshStandardMaterial({ color: '#22c55e', roughness: 0.45, flatShading: true }),
      );
      neonMaterials.push(cyanBlock, goldBlock);

      // Classic Retro Warp Pipes around corners
      for (const [px, pz] of [
        [-32, 22],
        [32, 22],
        [-32, -22],
        [32, -22],
      ] as ReadonlyArray<readonly [number, number]>) {
        const stem = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(1.3, 1.3, 3.2, 12)), pipeGreen);
        stem.position.set(px, 1.6, pz);
        stem.castShadow = true;
        group.add(stem);
        const lip = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(1.65, 1.65, 0.75, 12)), pipeGreen);
        lip.position.set(px, 3.4, pz);
        lip.castShadow = true;
        group.add(lip);
      }

      // Floating Question-Mark Gold Voxel Cubes & Neon Tetris Blocks
      const cubes: ReadonlyArray<readonly [number, number, number, boolean]> = [
        [-14, 4.2, 14, true],
        [14, 4.2, 14, false],
        [-18, 4.8, -14, false],
        [18, 4.8, -14, true],
        [0, 5.2, 0, true],
        [-36, 5.0, 0, false],
        [36, 5.0, 0, true],
      ];
      for (const [cx, cy, cz, isGold] of cubes) {
        const cube = new THREE.Mesh(
          trackGeo(new THREE.BoxGeometry(2.0, 2.0, 2.0)),
          isGold ? goldBlock : cyanBlock,
        );
        cube.position.set(cx, cy, cz);
        cube.castShadow = true;
        group.add(cube);
        floatingMeshes.push({ mesh: cube, baseY: cy, phase: cx * 0.15 + cz * 0.1 });
      }

      const arcadeLight = new THREE.PointLight('#d946ef', 15, 24, 1.6);
      arcadeLight.position.set(0, 5.2, 0);
      group.add(arcadeLight);
      accentLights.push({ light: arcadeLight, baseIntensity: 15 });
    },
  );
}

/**
 * Instanced Dungeon Map: Chaos Rift Arena (`chaos_rift_arena`)
 * Drop-in Art Pass paths:
 *   - client/public/assets/maps/chaos_rift_floor.png
 *   - client/public/assets/models/rift_obelisk.glb
 */
export function buildChaosRiftArenaScene(scene: THREE.Scene): RiftNexusEnvironment {
  const groundTex = createTiledGridTexture('#0b0720', '#181038', '#120b2c', '#a855f7', 16);
  return createThemedRealmBase(
    scene,
    'chaos_rift_arena',
    {
      sky: new THREE.Color('#13072b'),
      fog: new THREE.Color('#1d0c3d'),
      fogDensity: 0.013,
      sunColor: new THREE.Color('#e9d5ff'),
      sunIntensity: 1.85,
      sunOffset: new THREE.Vector3(18, 30, 14),
      hemiSky: new THREE.Color('#c084fc'),
      hemiGround: new THREE.Color('#1e1b4b'),
      hemiIntensity: 0.9,
      neonEmissive: 1.8,
      pointLightScale: 0.9,
    },
    {
      sky: new THREE.Color('#060211'),
      fog: new THREE.Color('#0d0521'),
      fogDensity: 0.017,
      sunColor: new THREE.Color('#38f6ff'),
      sunIntensity: 1.25,
      sunOffset: new THREE.Vector3(-18, 26, 14),
      hemiSky: new THREE.Color('#7c3aed'),
      hemiGround: new THREE.Color('#09090b'),
      hemiIntensity: 0.72,
      neonEmissive: 2.5,
      pointLightScale: 1.0,
    },
    groundTex,
    '#0b051c',
    ({ group, trackGeo, trackMat, neonMaterials, accentLights, floatingMeshes }) => {
      const obsidianMat = trackMat(
        new THREE.MeshStandardMaterial({ color: '#1e1b4b', roughness: 0.75, flatShading: true }),
      );
      const riftCyanMat = trackMat(
        new THREE.MeshStandardMaterial({
          color: '#38f6ff',
          emissive: new THREE.Color('#06b6d4'),
          emissiveIntensity: 1.8,
          roughness: 0.2,
        }),
      );
      const riftVioletMat = trackMat(
        new THREE.MeshStandardMaterial({
          color: '#d946ef',
          emissive: new THREE.Color('#a21caf'),
          emissiveIntensity: 1.7,
          roughness: 0.2,
        }),
      );
      const goldRuneMat = trackMat(
        new THREE.MeshStandardMaterial({
          color: '#fbbf24',
          emissive: new THREE.Color('#f59e0b'),
          emissiveIntensity: 1.4,
          roughness: 0.25,
        }),
      );
      neonMaterials.push(riftCyanMat, riftVioletMat, goldRuneMat);

      // Concentric glowing dimensional summoning rings on the arena floor
      const innerRing = new THREE.Mesh(trackGeo(new THREE.RingGeometry(4.2, 4.7, 32)), riftCyanMat);
      innerRing.rotation.x = -Math.PI / 2;
      innerRing.position.set(0, 0.06, 0);
      group.add(innerRing);

      const outerRing = new THREE.Mesh(trackGeo(new THREE.RingGeometry(15.2, 16.0, 8)), riftVioletMat);
      outerRing.rotation.x = -Math.PI / 2;
      outerRing.position.set(0, 0.06, 0);
      group.add(outerRing);

      // 8 Octagonal Rift Obelisks & floating dimensional crystals around perimeter
      for (let i = 0; i < 8; i += 1) {
        const angle = (i / 8) * Math.PI * 2 + Math.PI / 8;
        const ox = Math.cos(angle) * 16.8;
        const oz = Math.sin(angle) * 16.8;

        const pillar = new THREE.Mesh(
          trackGeo(new THREE.CylinderGeometry(0.65, 1.1, 6.2, 6)),
          obsidianMat,
        );
        pillar.position.set(ox, 3.1, oz);
        pillar.castShadow = true;
        pillar.receiveShadow = true;
        group.add(pillar);

        const crystal = new THREE.Mesh(
          trackGeo(new THREE.OctahedronGeometry(0.85, 0)),
          i % 2 === 0 ? riftCyanMat : riftVioletMat,
        );
        crystal.position.set(ox, 7.2, oz);
        group.add(crystal);
        floatingMeshes.push({ mesh: crystal, baseY: 7.2, phase: i * 0.85 });
      }

      // Floating Multiverse Rift Core high above center North
      const core = new THREE.Mesh(trackGeo(new THREE.IcosahedronGeometry(1.4, 0)), goldRuneMat);
      core.position.set(0, 9.5, -14);
      group.add(core);
      floatingMeshes.push({ mesh: core, baseY: 9.5, phase: 0.4 });

      const centerLight = new THREE.PointLight('#a855f7', 16, 28, 1.5);
      centerLight.position.set(0, 6.0, 0);
      group.add(centerLight);
      accentLights.push({ light: centerLight, baseIntensity: 16 });

      const northLight = new THREE.PointLight('#38f6ff', 12, 22, 1.6);
      northLight.position.set(0, 5.5, -12);
      group.add(northLight);
      accentLights.push({ light: northLight, baseIntensity: 12 });
    },
  );
}
