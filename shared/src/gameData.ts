/**
 * Static game data for RANDOMIZER ONLINE ("Chaos Multiverse").
 * All balance numbers live here so the server and client stay in sync.
 */
import type {
  AffixDef,
  AffixId,
  AffixTier,
  FieldEventDef,
  FieldEventId,
  ItemDef,
  ItemId,
  JobDef,
  JobId,
  MapDef,
  MapId,
  MonsterDef,
  MonsterId,
  MutationDef,
  MutationType,
  NpcDef,
  NpcId,
  QuestDef,
  QuestId,
  SkillDef,
  SkillId,
  SkillTreeNodeDef,
  SkillTreeNodeId,
  WarpPortalDef,
  WarpPortalId,
} from './types.js';

// ---------------------------------------------------------------------------
// Core constants
// ---------------------------------------------------------------------------

export const GAME_TITLE = 'RANDOMIZER ONLINE';
export const GAME_SLUG = 'randomizer-online';

export const SERVER_PORT = 3001;
export const CLIENT_PORT = 5173;

/** Authoritative simulation rate. */
export const TICK_RATE = 20;
export const TICK_MS = 1000 / TICK_RATE;

/** Client renders remote entities this far in the past for smooth interpolation. */
export const INTERPOLATION_DELAY_MS = 100;

export const AUTO_SAVE_INTERVAL_MS = 60_000;
export const FIELD_SHIFT_INTERVAL_MS = 5 * 60_000;
/** Countdown banner is shown this long before the next field shift. */
export const FIELD_SHIFT_WARNING_MS = 30_000;

export const MAX_CHARACTER_SLOTS = 3;
export const MAX_BASE_LEVEL = 99;
export const MAX_JOB_LEVEL = 50;
export const MAX_STAT = 99;
export const STARTING_STATUS_POINTS = 5;
export const STARTING_GOLD = 50;

export const STARTING_ITEMS: readonly { readonly itemId: ItemId; readonly quantity: number }[] = [
  { itemId: 'red_potion', quantity: 5 },
  { itemId: 'energy_drink', quantity: 3 },
];

export const CHAOS_DICE_GOLD_COST = 100;
export const CHAOS_DICE_ITEM: ItemId = 'chaos_dice';

export const MAX_UPGRADE_LEVEL = 10;
export const UPGRADE_SAFE_LEVEL = 4;
export const NPC_INTERACT_RANGE = 5.0;

/** Phase 7: Party & Boss AoE Telegraph constants. */
export const PARTY_MAX_MEMBERS = 4;
export const PARTY_EXP_SHARE_RANGE = 18;
export const PARTY_EXP_BONUS_PER_MEMBER = 0.1;
export const PARTY_INVITE_TTL_MS = 30_000;

export const BOSS_AOE_TELEGRAPH_MS = 1_800;
export const BOSS_AOE_RADIUS = 4.2;
export const BOSS_AOE_COOLDOWN_MS = 9_500;
export const BOSS_AOE_DAMAGE_MULTIPLIER = 2.15;
export const BOSS_AOE_SKILL_NAME = 'Oni Calamity Slam';
export const BOSS_AOE_SKILL_NAME_TH = 'คลื่นอสูรทลายมิติ';

/** Phase 8: Warp Portals, Skill Tree & GM constants. */
export const MAX_SKILL_LEVEL = 5;
export const WARP_COOLDOWN_MS = 2_500;
export const GM_MAX_EXTRA_SPAWNS = 20;
export const HOTBAR_SLOT_COUNT = 9;

/** Damage factor applied when a chaos-mutated monster resists the incoming damage kind (50% resistance). */
export const CHAOS_RESIST_DAMAGE_FACTOR = 0.5;
export const CRIT_DAMAGE_MULTIPLIER = 1.4;
export const MIN_HIT_CHANCE = 5;
export const MAX_HIT_CHANCE = 95;
export const MAX_ASPD = 190;

export const CHAT_MAX_LENGTH = 120;
export const CHAT_BUBBLE_DURATION_MS = 5_000;
export const CHAT_RATE_LIMIT_MS = 700;

export const DROP_LOOT_PRIORITY_MS = 10_000;
export const DROP_LIFETIME_MS = 60_000;
export const PICKUP_RANGE = 1.5;

export const RESPAWN_HP_RATIO = 0.5;
/** Fraction of base EXP lost on death (RO-style penalty). */
export const DEATH_EXP_PENALTY = 0.01;

/** Shared with the DB CHECK constraint in supabase/schema.sql. */
export const CHARACTER_NAME_PATTERN = /^[A-Za-z0-9_\u0E00-\u0E7F]{3,16}$/;

// ---------------------------------------------------------------------------
// Maps
// ---------------------------------------------------------------------------

export const MAPS: Readonly<Record<MapId, MapDef>> = {
  rift_nexus_01: {
    id: 'rift_nexus_01',
    name: 'Rift Nexus',
    bounds: { minX: -40, maxX: 40, minZ: -40, maxZ: 40 },
    playerSpawn: { x: 0, z: 0 },
    spawnZones: [
      { monsterId: 'pixel_slime', center: { x: -18, z: 14 }, radius: 12, count: 10 },
      { monsterId: 'mecha_wolf', center: { x: 20, z: -16 }, radius: 10, count: 6 },
      { monsterId: 'oni_overlord', center: { x: 26, z: 26 }, radius: 4, count: 1 },
    ],
  },
  cyber_shrine_02: {
    id: 'cyber_shrine_02',
    name: 'Cyber Sakura Shrine',
    bounds: { minX: -36, maxX: 36, minZ: -36, maxZ: 36 },
    playerSpawn: { x: 0, z: 20 },
    spawnZones: [
      { monsterId: 'pixel_slime', center: { x: -16, z: 10 }, radius: 10, count: 6 },
      { monsterId: 'mecha_wolf', center: { x: 16, z: 4 }, radius: 12, count: 8 },
      { monsterId: 'oni_overlord', center: { x: 0, z: -16 }, radius: 7, count: 2 },
    ],
  },
};

export const DEFAULT_MAP_ID: MapId = 'rift_nexus_01';

// ---------------------------------------------------------------------------
// Warp Portals (Phase 8)
// ---------------------------------------------------------------------------

export const WARP_PORTALS: Readonly<Record<WarpPortalId, WarpPortalDef>> = {
  portal_nexus_to_shrine: {
    id: 'portal_nexus_to_shrine',
    label: 'Cyber Sakura Shrine',
    labelTh: 'ศาลเจ้าซากุระไซเบอร์',
    fromMapId: 'rift_nexus_01',
    x: 0,
    z: -26,
    radius: 2.3,
    targetMapId: 'cyber_shrine_02',
    targetX: 0,
    targetZ: 21,
    color: '#e879f9',
  },
  portal_shrine_to_nexus: {
    id: 'portal_shrine_to_nexus',
    label: 'Rift Nexus',
    labelTh: 'ลานริฟต์ เน็กซัส',
    fromMapId: 'cyber_shrine_02',
    x: 0,
    z: 26,
    radius: 2.3,
    targetMapId: 'rift_nexus_01',
    targetX: 0,
    targetZ: -21,
    color: '#38f6ff',
  },
};

// ---------------------------------------------------------------------------
// NPCs
// ---------------------------------------------------------------------------

export const NPCS: Readonly<Record<NpcId, NpcDef>> = {
  npc_rift_merchant: {
    id: 'npc_rift_merchant',
    name: 'Rift Merchant',
    nameTh: 'พ่อค้าข้ามมิติ',
    mapId: 'rift_nexus_01',
    x: -5.5,
    z: -2.5,
    shopItems: [
      'red_potion',
      'energy_drink',
      'laser_katana',
      'plasma_staff',
      'neon_blaster',
      'samurai_armor',
      'cyber_cloak',
    ],
  },
};

// ---------------------------------------------------------------------------
// Jobs
// ---------------------------------------------------------------------------

export const JOBS: Readonly<Record<JobId, JobDef>> = {
  drifter: {
    id: 'drifter',
    name: 'Rift Drifter',
    nameTh: 'ริฟต์ ดริฟเตอร์',
    theme: 'Fantasy wanderer who slipped through the multiverse rift',
    baseStats: { str: 5, agi: 5, vit: 5, int: 5, dex: 5, luk: 5 },
    baseAspd: 152,
    hpFactor: 1.0,
    spFactor: 1.0,
    attackKind: 'physical',
    ranged: false,
    attackRange: 1.6,
    moveSpeed: 5,
    signatureSkill: 'nano_heal',
    defaultHotbar: [
      { kind: 'skill', skillId: 'rift_strike' },
      { kind: 'skill', skillId: 'chaos_wave' },
      { kind: 'skill', skillId: 'multiverse_burst' },
      { kind: 'skill', skillId: 'nano_heal' },
      { kind: 'item', itemId: 'red_potion' },
      { kind: 'item', itemId: 'energy_drink' },
      null,
      null,
      null,
    ],
    palette: { primary: '#3f7d4e', secondary: '#c9a66b', accent: '#7fd6ff' },
  },
  samurai: {
    id: 'samurai',
    name: 'Samurai Knight',
    nameTh: 'ซามูไร ไนท์',
    theme: 'Armored blade master from a feudal timeline',
    baseStats: { str: 9, agi: 6, vit: 7, int: 1, dex: 5, luk: 2 },
    baseAspd: 150,
    hpFactor: 1.3,
    spFactor: 0.7,
    attackKind: 'physical',
    ranged: false,
    attackRange: 1.8,
    moveSpeed: 5,
    signatureSkill: 'iaido_slash',
    defaultHotbar: [
      { kind: 'skill', skillId: 'iaido_slash' },
      { kind: 'skill', skillId: 'sakura_whirl' },
      { kind: 'skill', skillId: 'dragon_fang' },
      { kind: 'skill', skillId: 'bushido_guard' },
      { kind: 'item', itemId: 'red_potion' },
      { kind: 'item', itemId: 'energy_drink' },
      null,
      null,
      null,
    ],
    palette: { primary: '#b3262e', secondary: '#1d1d24', accent: '#f2d16b' },
  },
  cybermage: {
    id: 'cybermage',
    name: 'Cyber Mage',
    nameTh: 'ไซเบอร์ เมจ',
    theme: 'Netrunner who compiles spells from neon code',
    baseStats: { str: 1, agi: 4, vit: 3, int: 10, dex: 9, luk: 3 },
    baseAspd: 140,
    hpFactor: 0.75,
    spFactor: 1.6,
    attackKind: 'magic',
    ranged: true,
    attackRange: 8,
    moveSpeed: 5,
    signatureSkill: 'plasma_bolt',
    defaultHotbar: [
      { kind: 'skill', skillId: 'plasma_bolt' },
      { kind: 'skill', skillId: 'nova_pulse' },
      { kind: 'skill', skillId: 'glitch_chain' },
      { kind: 'skill', skillId: 'data_barrier' },
      { kind: 'item', itemId: 'red_potion' },
      { kind: 'item', itemId: 'energy_drink' },
      null,
      null,
      null,
    ],
    palette: { primary: '#5b2bd9', secondary: '#141433', accent: '#ff3df2' },
  },
  gunner: {
    id: 'gunner',
    name: 'Neon Gunner',
    nameTh: 'นีออน กันเนอร์',
    theme: 'Sci-fi gunslinger with a retro arcade blaster',
    baseStats: { str: 3, agi: 8, vit: 4, int: 2, dex: 10, luk: 3 },
    baseAspd: 155,
    hpFactor: 0.9,
    spFactor: 1.0,
    attackKind: 'physical',
    ranged: true,
    attackRange: 9,
    moveSpeed: 5.2,
    signatureSkill: 'rapid_shot',
    defaultHotbar: [
      { kind: 'skill', skillId: 'rapid_shot' },
      { kind: 'skill', skillId: 'rail_snipe' },
      { kind: 'skill', skillId: 'plasma_grenade' },
      { kind: 'skill', skillId: 'stim_pack' },
      { kind: 'item', itemId: 'red_potion' },
      { kind: 'item', itemId: 'energy_drink' },
      null,
      null,
      null,
    ],
    palette: { primary: '#0fb7c9', secondary: '#23232b', accent: '#ffe14d' },
  },
};

// ---------------------------------------------------------------------------
// Monsters
// ---------------------------------------------------------------------------

export const MONSTERS: Readonly<Record<MonsterId, MonsterDef>> = {
  pixel_slime: {
    id: 'pixel_slime',
    name: 'Pixel Slime',
    tier: 'passive',
    level: 1,
    maxHp: 60,
    atkMin: 4,
    atkMax: 7,
    def: 0,
    mdef: 0,
    hit: 10,
    flee: 2,
    aspd: 140,
    moveSpeed: 1.6,
    aggroRange: 0,
    chaseRange: 8,
    attackRange: 1.2,
    baseExp: 12,
    jobExp: 8,
    goldMin: 2,
    goldMax: 6,
    drops: [
      { itemId: 'slime_core', chance: 0.5, rare: false, minQty: 1, maxQty: 2 },
      { itemId: 'red_potion', chance: 0.15, rare: false, minQty: 1, maxQty: 1 },
      { itemId: 'chaos_dice', chance: 0.005, rare: true, minQty: 1, maxQty: 1 },
    ],
    respawnMs: 8_000,
    size: 1.0,
    palette: { primary: '#5fe36b', secondary: '#2a8f3a', accent: '#ffffff' },
  },
  mecha_wolf: {
    id: 'mecha_wolf',
    name: 'Mecha Wolf',
    tier: 'aggressive',
    level: 8,
    maxHp: 320,
    atkMin: 18,
    atkMax: 26,
    def: 6,
    mdef: 2,
    hit: 30,
    flee: 18,
    aspd: 160,
    moveSpeed: 3.6,
    aggroRange: 7,
    chaseRange: 14,
    attackRange: 1.5,
    baseExp: 65,
    jobExp: 45,
    goldMin: 12,
    goldMax: 28,
    drops: [
      { itemId: 'cyber_chip', chance: 0.4, rare: false, minQty: 1, maxQty: 2 },
      { itemId: 'energy_drink', chance: 0.12, rare: false, minQty: 1, maxQty: 1 },
      { itemId: 'laser_katana', chance: 0.01, rare: true, minQty: 1, maxQty: 1 },
      { itemId: 'chaos_dice', chance: 0.02, rare: true, minQty: 1, maxQty: 1 },
    ],
    respawnMs: 15_000,
    size: 1.4,
    palette: { primary: '#8a93a6', secondary: '#3a3f4b', accent: '#ff4d4d' },
  },
  oni_overlord: {
    id: 'oni_overlord',
    name: 'Oni Overlord',
    tier: 'miniboss',
    level: 20,
    maxHp: 4_000,
    atkMin: 55,
    atkMax: 80,
    def: 20,
    mdef: 15,
    hit: 60,
    flee: 25,
    aspd: 150,
    moveSpeed: 2.4,
    aggroRange: 8,
    chaseRange: 16,
    attackRange: 2.4,
    baseExp: 900,
    jobExp: 650,
    goldMin: 200,
    goldMax: 400,
    drops: [
      { itemId: 'cursed_talisman', chance: 0.35, rare: true, minQty: 1, maxQty: 1 },
      { itemId: 'laser_katana', chance: 0.1, rare: true, minQty: 1, maxQty: 1 },
      { itemId: 'chaos_dice', chance: 0.6, rare: false, minQty: 1, maxQty: 2 },
      { itemId: 'red_potion', chance: 0.8, rare: false, minQty: 2, maxQty: 4 },
    ],
    respawnMs: 180_000,
    size: 2.6,
    palette: { primary: '#c2252b', secondary: '#2b1b1b', accent: '#f5c542' },
  },
};

// ---------------------------------------------------------------------------
// Skills
// ---------------------------------------------------------------------------

export const SKILLS: Readonly<Record<SkillId, SkillDef>> = {
  // --- Samurai Knight ---
  iaido_slash: {
    id: 'iaido_slash',
    name: 'Iaido Slash',
    nameTh: 'ไออิโด สแลช',
    job: 'samurai',
    kind: 'physical',
    target: 'enemy',
    spCost: 12,
    cooldownMs: 4_000,
    castTimeMs: 0,
    range: 2.2,
    damageMultiplier: 2.2,
    hits: 1,
    healBase: 0,
    description: 'ชักดาบฟันฉับพลัน สร้างความเสียหาย 220% ATK',
  },
  sakura_whirl: {
    id: 'sakura_whirl',
    name: 'Sakura Whirl',
    nameTh: 'พายุซากุระ',
    job: 'samurai',
    kind: 'physical',
    target: 'enemy',
    spCost: 18,
    cooldownMs: 6_000,
    castTimeMs: 0,
    range: 3.2,
    damageMultiplier: 1.75,
    hits: 1,
    aoeRadius: 3.6,
    healBase: 0,
    description: 'หมุนดาบพายุกลีบซากุระ AoE รอบตัว (3.6m) สร้างความเสียหาย 175% ATK',
  },
  dragon_fang: {
    id: 'dragon_fang',
    name: 'Dragon Fang',
    nameTh: 'เขี้ยวมังกรทะลวง',
    job: 'samurai',
    kind: 'physical',
    target: 'enemy',
    spCost: 22,
    cooldownMs: 7_000,
    castTimeMs: 0,
    range: 2.8,
    damageMultiplier: 1.65,
    hits: 2,
    healBase: 0,
    description: 'แทงดาบต่อเนื่อง 2 ครั้งสุดแรง (165% × 2 ATK)',
  },
  bushido_guard: {
    id: 'bushido_guard',
    name: 'Bushido Vigor',
    nameTh: 'จิตวิญญาณบูชิโด',
    job: 'samurai',
    kind: 'heal',
    target: 'self',
    spCost: 16,
    cooldownMs: 9_000,
    castTimeMs: 0,
    range: 0,
    damageMultiplier: 0,
    hits: 1,
    healBase: 65,
    description: 'รวบรวมลมปราณนักรบ ฟื้นฟู HP ทันที',
  },

  // --- Cyber Mage ---
  plasma_bolt: {
    id: 'plasma_bolt',
    name: 'Plasma Bolt',
    nameTh: 'พลาสมา โบลต์',
    job: 'cybermage',
    kind: 'magic',
    target: 'enemy',
    spCost: 18,
    cooldownMs: 2_500,
    castTimeMs: 1_500,
    range: 9,
    damageMultiplier: 2.8,
    hits: 1,
    healBase: 0,
    description: 'ร่ายสายฟ้าพลาสมาเดี่ยว 280% MATK (ไม่ติด Miss)',
  },
  nova_pulse: {
    id: 'nova_pulse',
    name: 'Nova Pulse',
    nameTh: 'คลื่นโนวาไซเบอร์',
    job: 'cybermage',
    kind: 'magic',
    target: 'enemy',
    spCost: 24,
    cooldownMs: 6_500,
    castTimeMs: 1_200,
    range: 9,
    damageMultiplier: 2.1,
    hits: 1,
    aoeRadius: 4.0,
    healBase: 0,
    description: 'ระเบิดคลื่นเวทไซเบอร์ AoE (4.0m) รอบเป้าหมาย 210% MATK',
  },
  glitch_chain: {
    id: 'glitch_chain',
    name: 'Glitch Chain',
    nameTh: 'โซ่กลิตช์สายฟ้า',
    job: 'cybermage',
    kind: 'magic',
    target: 'enemy',
    spCost: 22,
    cooldownMs: 5_000,
    castTimeMs: 800,
    range: 9,
    damageMultiplier: 1.1,
    hits: 3,
    healBase: 0,
    description: 'ยิงคลื่นข้อมูลต่อเนื่อง 3 ฮิต (110% × 3 MATK)',
  },
  data_barrier: {
    id: 'data_barrier',
    name: 'Data Mend',
    nameTh: 'ซ่อมแซมโค้ดชีวิต',
    job: 'cybermage',
    kind: 'heal',
    target: 'self',
    spCost: 18,
    cooldownMs: 8_000,
    castTimeMs: 500,
    range: 0,
    damageMultiplier: 0,
    hits: 1,
    healBase: 50,
    description: 'คอมไพล์โค้ดฟื้นฟู HP ตนเอง (แรงตามค่า INT)',
  },

  // --- Neon Gunner ---
  rapid_shot: {
    id: 'rapid_shot',
    name: 'Rapid Shot',
    nameTh: 'แรพิด ช็อต',
    job: 'gunner',
    kind: 'physical',
    target: 'enemy',
    spCost: 14,
    cooldownMs: 3_500,
    castTimeMs: 0,
    range: 9,
    damageMultiplier: 0.9,
    hits: 3,
    healBase: 0,
    description: 'ยิงกระสุนนีออนรัว 3 นัด (90% × 3 ATK)',
  },
  rail_snipe: {
    id: 'rail_snipe',
    name: 'Railgun Snipe',
    nameTh: 'เรลกันสไนป์',
    job: 'gunner',
    kind: 'physical',
    target: 'enemy',
    spCost: 22,
    cooldownMs: 6_500,
    castTimeMs: 900,
    range: 11,
    damageMultiplier: 3.1,
    hits: 1,
    healBase: 0,
    description: 'ชาร์จยิงเรลกันระยะไกลพิเศษ (11m) สร้างความเสียหาย 310% ATK',
  },
  plasma_grenade: {
    id: 'plasma_grenade',
    name: 'Neon Grenade',
    nameTh: 'ระเบิดนีออน',
    job: 'gunner',
    kind: 'physical',
    target: 'enemy',
    spCost: 20,
    cooldownMs: 6_000,
    castTimeMs: 0,
    range: 9,
    damageMultiplier: 1.9,
    hits: 1,
    aoeRadius: 3.8,
    healBase: 0,
    description: 'ปาระเบิดพลาสมา AoE (3.8m) โดนมอนหลายตัว 190% ATK',
  },
  stim_pack: {
    id: 'stim_pack',
    name: 'Cyber Stim',
    nameTh: 'เข็มกระตุ้นไซเบอร์',
    job: 'gunner',
    kind: 'heal',
    target: 'self',
    spCost: 14,
    cooldownMs: 8_000,
    castTimeMs: 0,
    range: 0,
    damageMultiplier: 0,
    hits: 1,
    healBase: 55,
    description: 'ฉีดยากระตุ้นฟื้นฟู HP ทันทีโดยไม่ต้องร่าย',
  },

  // --- Rift Drifter ---
  nano_heal: {
    id: 'nano_heal',
    name: 'Nano Heal',
    nameTh: 'นาโน ฮีล',
    job: 'drifter',
    kind: 'heal',
    target: 'self',
    spCost: 15,
    cooldownMs: 6_000,
    castTimeMs: 500,
    range: 0,
    damageMultiplier: 0,
    hits: 1,
    healBase: 45,
    description: 'ปล่อยนาโนบอตฟื้นฟู HP ตนเอง (แรงตามค่า INT และ Base LV)',
  },
  rift_strike: {
    id: 'rift_strike',
    name: 'Rift Strike',
    nameTh: 'ฟาดรอยแยกมิติ',
    job: 'drifter',
    kind: 'physical',
    target: 'enemy',
    spCost: 10,
    cooldownMs: 3_500,
    castTimeMs: 0,
    range: 2.4,
    damageMultiplier: 2.0,
    hits: 1,
    healBase: 0,
    description: 'ฟันด้วยพลังงานรอยแยกมิติ 200% ATK',
  },
  chaos_wave: {
    id: 'chaos_wave',
    name: 'Chaos Wave',
    nameTh: 'คลื่นเคออส',
    job: 'drifter',
    kind: 'magic',
    target: 'enemy',
    spCost: 18,
    cooldownMs: 6_000,
    castTimeMs: 600,
    range: 5.5,
    damageMultiplier: 1.8,
    hits: 1,
    aoeRadius: 3.8,
    healBase: 0,
    description: 'ปล่อยคลื่นเวทเคออส AoE (3.8m) สร้างความเสียหาย 180% MATK',
  },
  multiverse_burst: {
    id: 'multiverse_burst',
    name: 'Multiverse Burst',
    nameTh: 'ระเบิดพหุจักรวาล',
    job: 'drifter',
    kind: 'physical',
    target: 'enemy',
    spCost: 20,
    cooldownMs: 6_000,
    castTimeMs: 0,
    range: 7,
    damageMultiplier: 1.05,
    hits: 3,
    healBase: 0,
    description: 'ยิงคลื่นพลังงานข้ามมิติ 3 ฮิต (105% × 3 ATK)',
  },
};

export const JOB_SKILLS: Readonly<Record<JobId, readonly SkillId[]>> = {
  samurai: ['iaido_slash', 'sakura_whirl', 'dragon_fang', 'bushido_guard'],
  cybermage: ['plasma_bolt', 'nova_pulse', 'glitch_chain', 'data_barrier'],
  gunner: ['rapid_shot', 'rail_snipe', 'plasma_grenade', 'stim_pack'],
  drifter: ['rift_strike', 'chaos_wave', 'multiverse_burst', 'nano_heal'],
};

// ---------------------------------------------------------------------------
// Skill Tree (Phase 8 — uses skill_points)
// ---------------------------------------------------------------------------

export const SKILL_TREE_NODES: Readonly<Record<SkillTreeNodeId, SkillTreeNodeDef>> = {
  // Samurai
  samurai_iaido_mastery: {
    id: 'samurai_iaido_mastery',
    job: 'samurai',
    kind: 'active',
    skillId: 'iaido_slash',
    name: 'Iaido Mastery',
    nameTh: 'ชักดาบขั้นสูง',
    description: 'เพิ่มพลังสกิล Iaido Slash +18% และลดคูลดาวน์ -6% ต่อเลเวล',
    maxLevel: MAX_SKILL_LEVEL,
    baseLevel: 1,
    perLevelBonus: {},
  },
  samurai_bushido_edge: {
    id: 'samurai_bushido_edge',
    job: 'samurai',
    kind: 'passive',
    name: 'Bushido Edge',
    nameTh: 'คมดาบบูชิโด',
    description: 'พาสซีฟ: เพิ่ม ATK +4% และ CRIT +2% ต่อเลเวล',
    maxLevel: MAX_SKILL_LEVEL,
    baseLevel: 0,
    requires: { nodeId: 'samurai_iaido_mastery', minLevel: 2 },
    perLevelBonus: { atkPct: 4, critFlat: 2 },
  },
  samurai_iron_shogun: {
    id: 'samurai_iron_shogun',
    job: 'samurai',
    kind: 'passive',
    name: 'Iron Shogun',
    nameTh: 'กายาโชกุนเหล็ก',
    description: 'พาสซีฟ: เพิ่ม Max HP +5% และ DEF +4 ต่อเลเวล',
    maxLevel: MAX_SKILL_LEVEL,
    baseLevel: 0,
    requires: { nodeId: 'samurai_iaido_mastery', minLevel: 2 },
    perLevelBonus: { maxHpPct: 5, defFlat: 4 },
  },

  // Cyber Mage
  cybermage_plasma_mastery: {
    id: 'cybermage_plasma_mastery',
    job: 'cybermage',
    kind: 'active',
    skillId: 'plasma_bolt',
    name: 'Plasma Overload',
    nameTh: 'พลาสมาโอเวอร์โหลด',
    description: 'เพิ่มพลังสกิล Plasma Bolt +18% และลดคูลดาวน์ -6% ต่อเลเวล',
    maxLevel: MAX_SKILL_LEVEL,
    baseLevel: 1,
    perLevelBonus: {},
  },
  cybermage_overclock_mind: {
    id: 'cybermage_overclock_mind',
    job: 'cybermage',
    kind: 'passive',
    name: 'Overclock Mind',
    nameTh: 'สมองโอเวอร์คล็อก',
    description: 'พาสซีฟ: เพิ่ม MATK +5% และลดเวลาร่ายเวท -4% ต่อเลเวล',
    maxLevel: MAX_SKILL_LEVEL,
    baseLevel: 0,
    requires: { nodeId: 'cybermage_plasma_mastery', minLevel: 2 },
    perLevelBonus: { matkPct: 5, castReductionPct: 4 },
  },
  cybermage_mana_conduit: {
    id: 'cybermage_mana_conduit',
    job: 'cybermage',
    kind: 'passive',
    name: 'Mana Conduit',
    nameTh: 'ท่อนำพลังงานเวท',
    description: 'พาสซีฟ: เพิ่ม Max SP +8% และ MATK +5 ต่อเลเวล',
    maxLevel: MAX_SKILL_LEVEL,
    baseLevel: 0,
    requires: { nodeId: 'cybermage_plasma_mastery', minLevel: 2 },
    perLevelBonus: { maxSpPct: 8, matkFlat: 5 },
  },

  // Neon Gunner
  gunner_rapid_mastery: {
    id: 'gunner_rapid_mastery',
    job: 'gunner',
    kind: 'active',
    skillId: 'rapid_shot',
    name: 'Rapid Fire Mastery',
    nameTh: 'ยิงรัวขั้นเทพ',
    description: 'เพิ่มพลังสกิล Rapid Shot +18% และลดคูลดาวน์ -6% ต่อเลเวล',
    maxLevel: MAX_SKILL_LEVEL,
    baseLevel: 1,
    perLevelBonus: {},
  },
  gunner_trigger_discipline: {
    id: 'gunner_trigger_discipline',
    job: 'gunner',
    kind: 'passive',
    name: 'Trigger Discipline',
    nameTh: 'ไกปืนไร้ปรานี',
    description: 'พาสซีฟ: เพิ่ม ASPD +4% และ CRIT +3% ต่อเลเวล',
    maxLevel: MAX_SKILL_LEVEL,
    baseLevel: 0,
    requires: { nodeId: 'gunner_rapid_mastery', minLevel: 2 },
    perLevelBonus: { aspdPct: 4, critFlat: 3 },
  },
  gunner_holo_reflex: {
    id: 'gunner_holo_reflex',
    job: 'gunner',
    kind: 'passive',
    name: 'Holo Reflex',
    nameTh: 'ปฏิกิริยาโฮโลแกรม',
    description: 'พาสซีฟ: เพิ่ม AGI +2 และ LUK +2 ต่อเลเวล',
    maxLevel: MAX_SKILL_LEVEL,
    baseLevel: 0,
    requires: { nodeId: 'gunner_rapid_mastery', minLevel: 2 },
    perLevelBonus: { agi: 2, luk: 2 },
  },

  // Rift Drifter
  drifter_heal_mastery: {
    id: 'drifter_heal_mastery',
    job: 'drifter',
    kind: 'active',
    skillId: 'nano_heal',
    name: 'Nano Surge',
    nameTh: 'นาโนฟื้นฟูขั้นสูง',
    description: 'เพิ่มพลังฟื้นฟู Nano Heal +18% และลดคูลดาวน์ -6% ต่อเลเวล',
    maxLevel: MAX_SKILL_LEVEL,
    baseLevel: 1,
    perLevelBonus: {},
  },
  drifter_rift_adaptability: {
    id: 'drifter_rift_adaptability',
    job: 'drifter',
    kind: 'passive',
    name: 'Rift Adaptability',
    nameTh: 'ปรับตัวข้ามมิติ',
    description: 'พาสซีฟ: เพิ่ม ATK +4, MATK +4 และโบนัส EXP +5% ต่อเลเวล',
    maxLevel: MAX_SKILL_LEVEL,
    baseLevel: 0,
    requires: { nodeId: 'drifter_heal_mastery', minLevel: 2 },
    perLevelBonus: { atkFlat: 4, matkFlat: 4, expPct: 5 },
  },
  drifter_nomad_fortune: {
    id: 'drifter_nomad_fortune',
    job: 'drifter',
    kind: 'passive',
    name: 'Nomad Fortune',
    nameTh: 'โชคลาภนักพเนจร',
    description: 'พาสซีฟ: เพิ่ม Max HP +5% และโบนัส Gold Drop +8% ต่อเลเวล',
    maxLevel: MAX_SKILL_LEVEL,
    baseLevel: 0,
    requires: { nodeId: 'drifter_heal_mastery', minLevel: 2 },
    perLevelBonus: { maxHpPct: 5, goldDropPct: 8 },
  },
};

export const JOB_SKILL_TREE: Readonly<Record<JobId, readonly SkillTreeNodeId[]>> = {
  samurai: ['samurai_iaido_mastery', 'samurai_bushido_edge', 'samurai_iron_shogun'],
  cybermage: ['cybermage_plasma_mastery', 'cybermage_overclock_mind', 'cybermage_mana_conduit'],
  gunner: ['gunner_rapid_mastery', 'gunner_trigger_discipline', 'gunner_holo_reflex'],
  drifter: ['drifter_heal_mastery', 'drifter_rift_adaptability', 'drifter_nomad_fortune'],
};

// ---------------------------------------------------------------------------
// Items
// ---------------------------------------------------------------------------

export const ITEMS: Readonly<Record<ItemId, ItemDef>> = {
  red_potion: {
    id: 'red_potion',
    name: 'Red Potion',
    nameTh: 'โพชั่นแดง',
    category: 'consumable',
    stackable: true,
    maxStack: 99,
    buyPrice: 20,
    sellPrice: 5,
    cooldownMs: 500,
    effect: { type: 'heal_hp', amount: 60 },
    description: 'Restores 60 HP.',
  },
  energy_drink: {
    id: 'energy_drink',
    name: 'Energy Drink',
    nameTh: 'เอเนอร์จี้ดริงก์',
    category: 'consumable',
    stackable: true,
    maxStack: 99,
    buyPrice: 30,
    sellPrice: 8,
    cooldownMs: 500,
    effect: { type: 'heal_sp', amount: 30 },
    description: 'Neon-flavored can that restores 30 SP.',
  },
  slime_core: {
    id: 'slime_core',
    name: 'Slime Core',
    nameTh: 'แกนสไลม์',
    category: 'etc',
    stackable: true,
    maxStack: 999,
    buyPrice: null,
    sellPrice: 10,
    cooldownMs: 0,
    effect: { type: 'none' },
    description: 'A wobbly 8-bit gel core. Sell to the Rift Merchant for Gold.',
  },
  cyber_chip: {
    id: 'cyber_chip',
    name: 'Cyber Chip',
    nameTh: 'ไซเบอร์ชิป',
    category: 'etc',
    stackable: true,
    maxStack: 999,
    buyPrice: null,
    sellPrice: 30,
    cooldownMs: 0,
    effect: { type: 'none' },
    description: 'Salvaged processor from a mecha beast. Sell for Gold.',
  },
  cursed_talisman: {
    id: 'cursed_talisman',
    name: 'Cursed Talisman',
    nameTh: 'ยันต์ต้องสาป',
    category: 'equipment',
    stackable: false,
    maxStack: 1,
    buyPrice: null,
    sellPrice: 250,
    cooldownMs: 0,
    effect: {
      type: 'equip',
      slot: 'accessory',
      bonus: { matkFlat: 15, critFlat: 5, maxHpPct: -5 },
      jobs: ['drifter', 'samurai', 'cybermage', 'gunner'],
    },
    description: 'Oni charm granting power at the cost of vitality.',
  },
  laser_katana: {
    id: 'laser_katana',
    name: 'Laser Katana',
    nameTh: 'เลเซอร์คาตานะ',
    category: 'equipment',
    stackable: false,
    maxStack: 1,
    buyPrice: 600,
    sellPrice: 250,
    cooldownMs: 0,
    effect: {
      type: 'equip',
      slot: 'weapon',
      bonus: { atkFlat: 35, aspdPct: 5 },
      jobs: ['samurai', 'drifter'],
    },
    description: 'A plasma-edged blade forged where two timelines collided.',
  },
  plasma_staff: {
    id: 'plasma_staff',
    name: 'Plasma Staff',
    nameTh: 'คทาพลาสมา',
    category: 'equipment',
    stackable: false,
    maxStack: 1,
    buyPrice: 600,
    sellPrice: 250,
    cooldownMs: 0,
    effect: {
      type: 'equip',
      slot: 'weapon',
      bonus: { matkFlat: 32, castReductionPct: 5 },
      jobs: ['cybermage', 'drifter'],
    },
    description: 'Neon-core staff amplifying spell damage and casting speed.',
  },
  neon_blaster: {
    id: 'neon_blaster',
    name: 'Neon Blaster',
    nameTh: 'ปืนนีออนบลาสเตอร์',
    category: 'equipment',
    stackable: false,
    maxStack: 1,
    buyPrice: 600,
    sellPrice: 250,
    cooldownMs: 0,
    effect: {
      type: 'equip',
      slot: 'weapon',
      bonus: { atkFlat: 30, critFlat: 5 },
      jobs: ['gunner', 'drifter'],
    },
    description: 'High-precision arcade rail pistol with lethal critical output.',
  },
  samurai_armor: {
    id: 'samurai_armor',
    name: 'Samurai Armor',
    nameTh: 'เกราะซามูไร',
    category: 'equipment',
    stackable: false,
    maxStack: 1,
    buyPrice: 500,
    sellPrice: 200,
    cooldownMs: 0,
    effect: {
      type: 'equip',
      slot: 'armor',
      bonus: { defFlat: 12, maxHpPct: 12 },
      jobs: ['drifter', 'samurai', 'cybermage', 'gunner'],
    },
    description: 'Crimson-and-gold lacquered armor boosting defense and HP.',
  },
  cyber_cloak: {
    id: 'cyber_cloak',
    name: 'Cyber Cloak',
    nameTh: 'ผ้าคลุมไซเบอร์',
    category: 'equipment',
    stackable: false,
    maxStack: 1,
    buyPrice: 500,
    sellPrice: 200,
    cooldownMs: 0,
    effect: {
      type: 'equip',
      slot: 'armor',
      bonus: { defFlat: 8, matkFlat: 10, maxSpPct: 15 },
      jobs: ['drifter', 'samurai', 'cybermage', 'gunner'],
    },
    description: 'Holo-woven mantle enhancing defense, MATK, and Max SP.',
  },
  chaos_dice: {
    id: 'chaos_dice',
    name: 'Chaos Dice',
    nameTh: 'ลูกเต๋าเคออส',
    category: 'special',
    stackable: true,
    maxStack: 99,
    buyPrice: null,
    sellPrice: 50,
    cooldownMs: 0,
    effect: { type: 'reroll_affix' },
    description: `Roll with ${CHAOS_DICE_GOLD_COST} Gold to gain a random Chaos Affix.`,
  },
  ronin_blade: {
    id: 'ronin_blade',
    name: 'Ronin Katana',
    nameTh: 'ดาบโรนินเริ่มต้น',
    category: 'equipment',
    stackable: false,
    maxStack: 1,
    buyPrice: null,
    sellPrice: 120,
    cooldownMs: 0,
    effect: {
      type: 'equip',
      slot: 'weapon',
      bonus: { atkFlat: 18, vit: 2 },
      jobs: ['samurai'],
    },
    description: 'ดาบคาตานะประจำอาชีพ Samurai Knight จากเควสเริ่มต้น',
  },
  apprentice_wand: {
    id: 'apprentice_wand',
    name: 'Holo Wand',
    nameTh: 'คทาโฮโลแกรมเริ่มต้น',
    category: 'equipment',
    stackable: false,
    maxStack: 1,
    buyPrice: null,
    sellPrice: 120,
    cooldownMs: 0,
    effect: {
      type: 'equip',
      slot: 'weapon',
      bonus: { matkFlat: 18, int: 2 },
      jobs: ['cybermage'],
    },
    description: 'คทาเวทไซเบอร์ประจำอาชีพ Cyber Mage จากเควสเริ่มต้น',
  },
  arcade_pistol: {
    id: 'arcade_pistol',
    name: 'Arcade Pistol',
    nameTh: 'ปืนอาร์เคดเริ่มต้น',
    category: 'equipment',
    stackable: false,
    maxStack: 1,
    buyPrice: null,
    sellPrice: 120,
    cooldownMs: 0,
    effect: {
      type: 'equip',
      slot: 'weapon',
      bonus: { atkFlat: 16, critFlat: 4, dex: 2 },
      jobs: ['gunner'],
    },
    description: 'ปืนพกนีออนประจำอาชีพ Neon Gunner จากเควสเริ่มต้น',
  },
  rift_dagger: {
    id: 'rift_dagger',
    name: 'Rift Edge',
    nameTh: 'มีดรอยแยกเริ่มต้น',
    category: 'equipment',
    stackable: false,
    maxStack: 1,
    buyPrice: null,
    sellPrice: 120,
    cooldownMs: 0,
    effect: {
      type: 'equip',
      slot: 'weapon',
      bonus: { atkFlat: 14, matkFlat: 14, expPct: 10 },
      jobs: ['drifter'],
    },
    description: 'มีดพหุจักรวาลประจำอาชีพ Rift Drifter เพิ่มโบนัส EXP +10%',
  },
};

// ---------------------------------------------------------------------------
// Quests (Starter & Class-Specific Gear Progression)
// ---------------------------------------------------------------------------

export const QUESTS: Readonly<Record<QuestId, QuestDef>> = {
  starter_slime_hunt: {
    id: 'starter_slime_hunt',
    order: 1,
    name: 'Rift Initiation',
    nameTh: 'บททดสอบนักผจญภัยหน้าใหม่',
    description: 'กำจัด Pixel Slime จำนวน 5 ตัว เพื่อรับอาวุธเริ่มต้นประจำอาชีพ (+2 ฟรี!)',
    targetMonsterId: 'pixel_slime',
    targetCount: 5,
    prerequisiteQuestId: null,
    rewardGold: 200,
    rewardBaseExp: 150,
    rewardJobExp: 100,
    jobRewardGear: {
      samurai: { itemId: 'ronin_blade', quantity: 1, upgradeLevel: 2 },
      cybermage: { itemId: 'apprentice_wand', quantity: 1, upgradeLevel: 2 },
      gunner: { itemId: 'arcade_pistol', quantity: 1, upgradeLevel: 2 },
      drifter: { itemId: 'rift_dagger', quantity: 1, upgradeLevel: 2 },
    },
    bonusItems: [{ itemId: 'red_potion', quantity: 5 }],
  },
  starter_wolf_hunt: {
    id: 'starter_wolf_hunt',
    order: 2,
    name: 'Mecha Wolf Purge',
    nameTh: 'ล่าหมาป่าจักรกล',
    description: 'กำจัด Mecha Wolf จำนวน 5 ตัว เพื่อรับชุดเกราะประจำสายอาชีพ (+2) และลูกเต๋าเคออส',
    targetMonsterId: 'mecha_wolf',
    targetCount: 5,
    prerequisiteQuestId: 'starter_slime_hunt',
    rewardGold: 500,
    rewardBaseExp: 400,
    rewardJobExp: 250,
    jobRewardGear: {
      samurai: { itemId: 'samurai_armor', quantity: 1, upgradeLevel: 2 },
      cybermage: { itemId: 'cyber_cloak', quantity: 1, upgradeLevel: 2 },
      gunner: { itemId: 'cyber_cloak', quantity: 1, upgradeLevel: 2 },
      drifter: { itemId: 'samurai_armor', quantity: 1, upgradeLevel: 2 },
    },
    bonusItems: [
      { itemId: 'chaos_dice', quantity: 2 },
      { itemId: 'energy_drink', quantity: 5 },
    ],
  },
  starter_boss_trial: {
    id: 'starter_boss_trial',
    order: 3,
    name: 'Trial of the Oni',
    nameTh: 'ปราบอสูรแห่งรอยแยก',
    description: 'ปราบบอส Oni Overlord จำนวน 1 ตัว เพื่อรับอาวุธ/เครื่องประดับระดับสูงประจำอาชีพ (+3!)',
    targetMonsterId: 'oni_overlord',
    targetCount: 1,
    prerequisiteQuestId: 'starter_wolf_hunt',
    rewardGold: 1_500,
    rewardBaseExp: 1_000,
    rewardJobExp: 650,
    jobRewardGear: {
      samurai: { itemId: 'laser_katana', quantity: 1, upgradeLevel: 3 },
      cybermage: { itemId: 'plasma_staff', quantity: 1, upgradeLevel: 3 },
      gunner: { itemId: 'neon_blaster', quantity: 1, upgradeLevel: 3 },
      drifter: { itemId: 'cursed_talisman', quantity: 1, upgradeLevel: 3 },
    },
    bonusItems: [{ itemId: 'chaos_dice', quantity: 5 }],
  },
};

// ---------------------------------------------------------------------------
// Mutated Monsters (17% total)
// ---------------------------------------------------------------------------

export const MUTATIONS: Readonly<Record<MutationType, MutationDef>> = {
  none: {
    id: 'none',
    name: 'Normal',
    weight: 83,
    sizeMultiplier: 1,
    hpMultiplier: 1,
    atkMultiplier: 1,
    attackDelayMultiplier: 1,
    moveSpeedMultiplier: 1,
    expMultiplier: 1,
    goldMultiplier: 1,
    rareDropMultiplier: 1,
    guaranteedDrop: null,
    randomResist: false,
    tint: '#ffffff',
  },
  golden: {
    id: 'golden',
    name: 'Golden',
    weight: 5,
    sizeMultiplier: 1,
    hpMultiplier: 1.2,
    atkMultiplier: 1,
    attackDelayMultiplier: 1,
    moveSpeedMultiplier: 1,
    expMultiplier: 1,
    goldMultiplier: 5,
    rareDropMultiplier: 1,
    guaranteedDrop: null,
    randomResist: false,
    tint: '#ffd84a',
  },
  giant: {
    id: 'giant',
    name: 'Giant',
    weight: 5,
    sizeMultiplier: 1.6,
    hpMultiplier: 2.5,
    atkMultiplier: 1.3,
    attackDelayMultiplier: 1.15,
    moveSpeedMultiplier: 0.85,
    expMultiplier: 3,
    goldMultiplier: 1.5,
    rareDropMultiplier: 1,
    guaranteedDrop: null,
    randomResist: false,
    tint: '#9fd3ff',
  },
  berserk: {
    id: 'berserk',
    name: 'Berserk',
    weight: 5,
    sizeMultiplier: 1.1,
    hpMultiplier: 1.3,
    atkMultiplier: 1.5,
    attackDelayMultiplier: 0.6,
    moveSpeedMultiplier: 1.3,
    expMultiplier: 1.5,
    goldMultiplier: 1,
    rareDropMultiplier: 2,
    guaranteedDrop: null,
    randomResist: false,
    tint: '#ff5a4a',
  },
  chaos: {
    id: 'chaos',
    name: 'Chaos',
    weight: 2,
    sizeMultiplier: 1.25,
    hpMultiplier: 2,
    atkMultiplier: 1.4,
    attackDelayMultiplier: 0.85,
    moveSpeedMultiplier: 1.1,
    expMultiplier: 4,
    goldMultiplier: 2,
    rareDropMultiplier: 1,
    guaranteedDrop: 'chaos_dice',
    randomResist: true,
    tint: '#c45cff',
  },
};

// ---------------------------------------------------------------------------
// Chaos Field Shift (every 5 minutes)
// ---------------------------------------------------------------------------

export const FIELD_EVENTS: Readonly<Record<FieldEventId, FieldEventDef>> = {
  blood_moon: {
    id: 'blood_moon',
    name: 'Blood Moon',
    nameTh: 'จันทร์สีเลือด',
    description: 'Monsters hit 30% harder, but grant 50% more EXP.',
    modifiers: {
      monsterAtkMultiplier: 1.3,
      expMultiplier: 1.5,
      goldMultiplier: 1,
      dropMultiplier: 1,
      playerAttackDelayMultiplier: 1,
      castTimeMultiplier: 1,
      critBonus: 0,
      regenMultiplier: 1,
      monstersPassive: false,
    },
    lighting: {
      skyTop: '#2a0408',
      skyBottom: '#7a1018',
      ambientColor: '#ff6b6b',
      ambientIntensity: 0.35,
      sunColor: '#ff3b3b',
      sunIntensity: 1.1,
      fogColor: '#4a0a10',
      fogDensity: 0.022,
      bloomStrength: 0.9,
    },
  },
  gold_rush: {
    id: 'gold_rush',
    name: 'Gold Rush',
    nameTh: 'ตื่นทอง',
    description: 'All Gold drops are doubled.',
    modifiers: {
      monsterAtkMultiplier: 1,
      expMultiplier: 1,
      goldMultiplier: 2,
      dropMultiplier: 1,
      playerAttackDelayMultiplier: 1,
      castTimeMultiplier: 1,
      critBonus: 0,
      regenMultiplier: 1,
      monstersPassive: false,
    },
    lighting: {
      skyTop: '#ffb347',
      skyBottom: '#fff1b8',
      ambientColor: '#ffe39a',
      ambientIntensity: 0.6,
      sunColor: '#ffd166',
      sunIntensity: 1.6,
      fogColor: '#f7d488',
      fogDensity: 0.012,
      bloomStrength: 0.7,
    },
  },
  cyber_overclock: {
    id: 'cyber_overclock',
    name: 'Cyber Overclock',
    nameTh: 'ไซเบอร์โอเวอร์คล็อก',
    description: 'Players attack 20% faster and cast 30% faster.',
    modifiers: {
      monsterAtkMultiplier: 1,
      expMultiplier: 1,
      goldMultiplier: 1,
      dropMultiplier: 1,
      playerAttackDelayMultiplier: 0.8,
      castTimeMultiplier: 0.7,
      critBonus: 0,
      regenMultiplier: 1,
      monstersPassive: false,
    },
    lighting: {
      skyTop: '#0b0630',
      skyBottom: '#1f0b5c',
      ambientColor: '#5ef2ff',
      ambientIntensity: 0.45,
      sunColor: '#ff3df2',
      sunIntensity: 1.2,
      fogColor: '#160a3d',
      fogDensity: 0.018,
      bloomStrength: 1.2,
    },
  },
  crit_storm: {
    id: 'crit_storm',
    name: 'Crit Storm',
    nameTh: 'พายุคริติคอล',
    description: 'Everyone gains +25 CRIT.',
    modifiers: {
      monsterAtkMultiplier: 1,
      expMultiplier: 1,
      goldMultiplier: 1,
      dropMultiplier: 1,
      playerAttackDelayMultiplier: 1,
      castTimeMultiplier: 1,
      critBonus: 25,
      regenMultiplier: 1,
      monstersPassive: false,
    },
    lighting: {
      skyTop: '#1b1035',
      skyBottom: '#4b2a7a',
      ambientColor: '#b98cff',
      ambientIntensity: 0.45,
      sunColor: '#e6d1ff',
      sunIntensity: 1.3,
      fogColor: '#2e1a52',
      fogDensity: 0.016,
      bloomStrength: 1.0,
    },
  },
  pixel_peace: {
    id: 'pixel_peace',
    name: 'Pixel Peace',
    nameTh: 'พิกเซลสงบสุข',
    description: 'Monsters will not aggro. HP/SP regeneration is doubled.',
    modifiers: {
      monsterAtkMultiplier: 1,
      expMultiplier: 1,
      goldMultiplier: 1,
      dropMultiplier: 1,
      playerAttackDelayMultiplier: 1,
      castTimeMultiplier: 1,
      critBonus: 0,
      regenMultiplier: 2,
      monstersPassive: true,
    },
    lighting: {
      skyTop: '#8fd3ff',
      skyBottom: '#ffe4f2',
      ambientColor: '#ffffff',
      ambientIntensity: 0.7,
      sunColor: '#fff6e0',
      sunIntensity: 1.4,
      fogColor: '#e8f4ff',
      fogDensity: 0.01,
      bloomStrength: 0.5,
    },
  },
};

// ---------------------------------------------------------------------------
// Chaos Dice & Affix
// ---------------------------------------------------------------------------

/** Tier weights in percent (sum = 100). */
export const AFFIX_TIER_WEIGHTS: Readonly<Record<AffixTier, number>> = {
  common: 60,
  rare: 28,
  epic: 10,
  legendary: 2,
};

export const AFFIX_TIER_COLORS: Readonly<Record<AffixTier, string>> = {
  common: '#c8c8c8',
  rare: '#4da3ff',
  epic: '#b45cff',
  legendary: '#ffb02e',
};

export const AFFIXES: Readonly<Record<AffixId, AffixDef>> = {
  minor_might: { id: 'minor_might', tier: 'common', name: 'Minor Might', nameTh: 'พลังเล็กน้อย', modifiers: { str: 3 } },
  minor_swift: { id: 'minor_swift', tier: 'common', name: 'Minor Swiftness', nameTh: 'ว่องไวเล็กน้อย', modifiers: { agi: 3 } },
  minor_vigor: { id: 'minor_vigor', tier: 'common', name: 'Minor Vigor', nameTh: 'อึดเล็กน้อย', modifiers: { vit: 3 } },
  minor_mind: { id: 'minor_mind', tier: 'common', name: 'Minor Mind', nameTh: 'ปัญญาเล็กน้อย', modifiers: { int: 3 } },
  steady_hand: { id: 'steady_hand', tier: 'common', name: 'Steady Hand', nameTh: 'มือนิ่ง', modifiers: { dex: 3 } },
  lucky_charm: { id: 'lucky_charm', tier: 'common', name: 'Lucky Charm', nameTh: 'เครื่องรางนำโชค', modifiers: { luk: 3 } },
  brute_force: { id: 'brute_force', tier: 'rare', name: 'Brute Force', nameTh: 'พลังดิบ', modifiers: { atkPct: 10 } },
  arcane_flow: { id: 'arcane_flow', tier: 'rare', name: 'Arcane Flow', nameTh: 'กระแสเวท', modifiers: { matkPct: 10 } },
  blade_rhythm: { id: 'blade_rhythm', tier: 'rare', name: 'Blade Rhythm', nameTh: 'จังหวะดาบ', modifiers: { aspdPct: 8 } },
  keen_eye: { id: 'keen_eye', tier: 'rare', name: 'Keen Eye', nameTh: 'ตาเหยี่ยว', modifiers: { critFlat: 8 } },
  coin_magnet: { id: 'coin_magnet', tier: 'rare', name: 'Coin Magnet', nameTh: 'แม่เหล็กดูดทอง', modifiers: { goldDropPct: 25 } },
  vampiric_edge: { id: 'vampiric_edge', tier: 'epic', name: 'Vampiric Edge', nameTh: 'คมดาบแวมไพร์', modifiers: { lifestealPct: 4, atkPct: 5 } },
  overclock_core: { id: 'overclock_core', tier: 'epic', name: 'Overclock Core', nameTh: 'แกนโอเวอร์คล็อก', modifiers: { aspdPct: 15, castReductionPct: 10 } },
  chrono_scholar: { id: 'chrono_scholar', tier: 'epic', name: 'Chrono Scholar', nameTh: 'ปราชญ์กาลเวลา', modifiers: { expPct: 20, castReductionPct: 15 } },
  titan_blood: { id: 'titan_blood', tier: 'epic', name: 'Titan Blood', nameTh: 'สายเลือดไททัน', modifiers: { maxHpPct: 20, vit: 5 } },
  multiverse_avatar: {
    id: 'multiverse_avatar',
    tier: 'legendary',
    name: 'Multiverse Avatar',
    nameTh: 'อวตารพหุจักรวาล',
    modifiers: { str: 8, agi: 8, vit: 8, int: 8, dex: 8, luk: 8 },
  },
  chaos_singularity: {
    id: 'chaos_singularity',
    tier: 'legendary',
    name: 'Chaos Singularity',
    nameTh: 'ภาวะเอกฐานเคออส',
    modifiers: { atkPct: 25, matkPct: 25, critFlat: 15 },
  },
  midas_rift: {
    id: 'midas_rift',
    tier: 'legendary',
    name: 'Midas Rift',
    nameTh: 'รอยแยกไมดาส',
    modifiers: { goldDropPct: 100, expPct: 30 },
  },
};
