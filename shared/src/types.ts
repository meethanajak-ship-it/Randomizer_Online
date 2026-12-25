/**
 * Shared type definitions for RANDOMIZER ONLINE.
 * Used by both the authoritative server and the client.
 *
 * World coordinates: gameplay happens on the ground plane (X/Z in Three.js).
 * `Vec2.x` maps to world X and `Vec2.z` maps to world Z.
 */

// ---------------------------------------------------------------------------
// Literal ID registries (runtime arrays + derived union types)
// ---------------------------------------------------------------------------

export const STARTER_JOB_IDS = [
  'drifter',
  'samurai',
  'cybermage',
  'gunner',
  'assassin',
  'acolyte',
] as const;
export type StarterJobId = (typeof STARTER_JOB_IDS)[number];

export const JOB_IDS = [
  // Tier 1 (Starter classes)
  'drifter',
  'samurai',
  'cybermage',
  'gunner',
  'assassin',
  'acolyte',
  // Tier 2 (Base LV >= 15 & Job LV >= 10)
  'super_novice',
  'rune_knight',
  'arch_wizard',
  'sniper',
  'assassin_cross',
  'high_priest',
  // Tier 3 (Base LV >= 40 & Job LV >= 25)
  'hyper_novice',
  'dragon_knight',
  'warlock',
  'windhawk',
  'guillotine_cross',
  'arch_bishop',
] as const;
export type JobId = (typeof JOB_IDS)[number];

export const MONSTER_SPRITE_ARCHETYPES = [
  'slime',
  'goblin',
  'wolf',
  'fairy',
  'skeleton',
  'knight',
  'golem',
  'dragon',
  'samurai',
  'yokai',
  'tengu',
  'oni',
  'drone',
  'mech',
  'cyborg',
  'valkyrie',
  'imp',
  'demon',
  'mimic',
  'emperor',
] as const;
export type MonsterSpriteArchetype = (typeof MONSTER_SPRITE_ARCHETYPES)[number];

export const MONSTER_IDS = [
  // === Map 1: Emerald Fantasy Kingdom (rift_nexus_01) — 20 unique Fantasy monsters ===
  'forest_slime',
  'meadow_rabbit',
  'moss_mushroom',
  'goblin_mage',
  'pixie_wisp',
  'wild_boar',
  'thorn_treant',
  'dire_wolf',
  'bandit_archer',
  'stone_gargoyle',
  'skeleton_swordsman',
  'orc_warrior',
  'harpie_scout',
  'dark_elf_ranger',
  'crystal_elemental',
  'minotaur_brute',
  'wyvern_hatchling',
  'forest_golem_king',
  'lich_lord',
  'elder_dragon',

  // === Map 2: Sakura Samurai Shrine (cyber_shrine_02) — 20 unique Samurai & Yokai monsters ===
  'paper_shikigami',
  'lantern_yokai',
  'tanuki_rogue',
  'bamboo_spirit',
  'umbrella_kasa',
  'kitsune_initiate',
  'ashigaru_spearman',
  'shadow_shinobi',
  'cursed_doll',
  'kappa_brawler',
  'ronin_ghost',
  'crimson_kabuto',
  'komainu_guardian',
  'yuki_onna',
  'blade_dancer_spirit',
  'tengu_warlord',
  'nine_tail_phantom',
  'oni_overlord',
  'shrine_dragon_spirit',
  'shogun_mecha',

  // === Map 3: Neon Sci-Fi Metropolis (scifi_citadel_03) — 20 unique Sci-Fi & Cyberpunk monsters ===
  'nano_beetle',
  'security_probe',
  'neon_drone',
  'holo_panther',
  'laser_turret',
  'mecha_wolf',
  'cyber_punk_raider',
  'plasma_android',
  'chrome_assassin',
  'ion_crawler',
  'exo_trooper',
  'railgun_sniper_bot',
  'quantum_wraith',
  'grav_sentinel',
  'hyper_mantis_mech',
  'reactor_juggernaut',
  'aegis_interceptor',
  'cyber_valkyrie',
  'star_golem',
  'omega_mech',

  // === Map 4: Crimson Demon Abyss (demon_abyss_04) — 20 unique Demon & Infernal monsters ===
  'imp_scout',
  'ash_crawler',
  'hellhound',
  'brimstone_bat',
  'crimson_cultist',
  'magma_slime',
  'succubus_charm',
  'bone_reaper',
  'inferno_hound',
  'obsidian_gargoyle',
  'blood_knight',
  'abyss_warlock',
  'hellfire_elemental',
  'chaos_behemoth',
  'cerberus_alpha',
  'dread_inquisitor',
  'fallen_seraph',
  'balrog_warden',
  'arch_succubus',
  'abyss_demon_lord',

  // === Map 5: 8-Bit Retro Glitch Realm (retro_arcade_05) — 20 unique Retro & Arcade monsters ===
  'pixel_slime',
  'bit_bat',
  'voxel_crab',
  'coin_goblin',
  'tetris_cube',
  'arcade_ghost',
  'chip_knight',
  'glitch_mimic',
  'sprite_wizard',
  'byte_serpent',
  'neon_invader',
  'cartridge_golem',
  'joystick_mech',
  'scanline_phantom',
  'boss_rush_clone',
  'corrupted_hero',
  'hyper_pixel_dragon',
  'glitch_hydra',
  'arcade_overlord',
  'chaos_emperor',
] as const;
export type MonsterId = (typeof MONSTER_IDS)[number];

export const SKILL_IDS = [
  // samurai line
  'iaido_slash',
  'sakura_whirl',
  'dragon_fang',
  'bushido_guard',
  'crimson_drive',
  'dragon_breath',
  // cybermage line
  'plasma_bolt',
  'nova_pulse',
  'glitch_chain',
  'data_barrier',
  'meteor_storm',
  'astral_collapse',
  // gunner line
  'rapid_shot',
  'rail_snipe',
  'plasma_grenade',
  'stim_pack',
  'arrow_storm',
  'orbital_barrage',
  // drifter line
  'nano_heal',
  'rift_strike',
  'chaos_wave',
  'multiverse_burst',
  'chaos_meteor',
  'reality_break',
  // assassin line
  'double_stab',
  'shadow_shuriken',
  'venom_burst',
  'shadow_step',
  'sonic_blow',
  'cross_impact',
  // acolyte line
  'holy_light',
  'divine_heal',
  'magnus_wave',
  'blessing_surge',
  'sanctuary_pulse',
  'judex_nova',
] as const;
export type SkillId = (typeof SKILL_IDS)[number];

export const ITEM_IDS = [
  // Universal Consumables (8 — usable by ALL classes!)
  'red_potion',
  'hi_potion',
  'mega_potion',
  'energy_drink',
  'mana_serum',
  'cyber_ramen',
  'sakura_mochi',
  'multiverse_elixir',
  // Etc & Special
  'slime_core',
  'cyber_chip',
  'chaos_dice',
  // Heartwood Gathering Materials (6 — universal tradeable materials)
  'oak_log',
  'sakura_log',
  'iron_ore',
  'cyber_crystal_ore',
  'hell_ore_chunk',
  'moon_herb_leaf',
  // Mounts (3 — usable by ALL classes!)
  'mount_forest_steed',
  'mount_shadow_wolf',
  'mount_cyber_hoverbike',
  // === 1. Rookie Brawler / Super Brawler / Hyper Novice (drifter) — 9 slots ===
  'rift_dagger',
  'brawler_knuckle',
  'brawler_bandana',
  'brawler_jacket',
  'brawler_wraps',
  'brawler_jeans',
  'brawler_sneakers',
  'brawler_dogtag',
  'brawler_charm',
  // === 2. Samurai Knight / Rune Knight / Dragon Knight (samurai) — 9 slots + high-tier ===
  'ronin_blade',
  'laser_katana',
  'aegis_buckler',
  'samurai_wakizashi',
  'iron_kabuto',
  'samurai_armor',
  'power_gauntlets',
  'ronin_hakama',
  'samurai_greaves',
  'crimson_ring',
  'samurai_crest',
  // === 3. Cyber Mage / High Wizard / Quantum Warlock (cybermage) — 9 slots + high-tier ===
  'apprentice_wand',
  'plasma_staff',
  'arcane_grimoire',
  'mage_circlet',
  'cyber_cloak',
  'cyber_gloves',
  'mage_slacks',
  'mage_treads',
  'cyber_amulet',
  'cursed_talisman',
  // === 4. Neon Gunner / Cyber Sniper / Windhawk (gunner) — 9 slots + high-tier ===
  'arcade_pistol',
  'neon_blaster',
  'gunner_submachine',
  'neon_visor',
  'gunner_coat',
  'gunner_bracers',
  'tech_greaves',
  'hover_boots',
  'gunner_scope',
  'gunner_battery',
  // === 5. Shadow Thief / Assassin Cross / Guillotine Cross (assassin) — 9 slots + high-tier ===
  'shadow_katar',
  'night_blade',
  'shadow_wakizashi',
  'assassin_hood',
  'assassin_garb',
  'assassin_claws',
  'assassin_leggings',
  'wind_boots',
  'assassin_fang',
  'assassin_signet',
  // === 6. Cyber Acolyte / High Priest / Arch Bishop (acolyte) — 9 slots + high-tier ===
  'holy_mace',
  'seraph_staff',
  'holy_censer',
  'acolyte_mitre',
  'acolyte_robe',
  'acolyte_mitts',
  'acolyte_trousers',
  'acolyte_sandals',
  'holy_rosary',
  'angel_feather',
] as const;
export type ItemId = (typeof ITEM_IDS)[number];

export const QUEST_IDS = [
  'starter_slime_hunt',
  'starter_wolf_hunt',
  'starter_boss_trial',
  'job_change_trial',
] as const;
export type QuestId = (typeof QUEST_IDS)[number];

export const NPC_IDS = [
  'npc_potion_alchemist',
  'npc_weapon_dealer',
  'npc_armor_tailor',
  'npc_blacksmith',
  'npc_quest_guild',
  'npc_rift_warden',
  'npc_market_broker',
  'npc_artisan_crafter',
  'npc_town_banker',
  'npc_rift_merchant',
] as const;
export type NpcId = (typeof NPC_IDS)[number];

export type NpcRole =
  | 'potion_shop'
  | 'weapon_shop'
  | 'armor_shop'
  | 'blacksmith'
  | 'quest_master'
  | 'rift_warden'
  | 'marketplace'
  | 'artisan_crafter'
  | 'banker'
  | 'general_shop';

export const LIFE_SKILL_KEYS = ['mining', 'woodcutting', 'herbalism', 'crafting'] as const;
export type LifeSkillKey = (typeof LIFE_SKILL_KEYS)[number];
export type LifeSkillLevels = Record<LifeSkillKey, number>;

export const MOUNT_IDS = ['forest_steed', 'shadow_wolf_mount', 'cyber_hoverbike'] as const;
export type MountId = (typeof MOUNT_IDS)[number];

export const RESOURCE_NODE_KINDS = [
  'oak_tree',
  'sakura_tree',
  'iron_vein',
  'cyber_crystal',
  'hell_ore',
  'moon_herb',
] as const;
export type ResourceNodeKind = (typeof RESOURCE_NODE_KINDS)[number];

export const CRAFT_RECIPE_IDS = [
  'craft_hi_potion',
  'craft_mana_serum',
  'craft_cyber_ramen',
  'craft_sakura_mochi',
  'craft_multiverse_elixir',
  'craft_chaos_dice',
  'craft_forest_steed',
  'craft_shadow_wolf',
  'craft_cyber_hoverbike',
] as const;
export type CraftRecipeId = (typeof CRAFT_RECIPE_IDS)[number];

export const MUTATION_TYPES = ['none', 'golden', 'giant', 'berserk', 'chaos'] as const;
export type MutationType = (typeof MUTATION_TYPES)[number];

export const FIELD_EVENT_IDS = [
  'blood_moon',
  'gold_rush',
  'cyber_overclock',
  'crit_storm',
  'pixel_peace',
] as const;
export type FieldEventId = (typeof FIELD_EVENT_IDS)[number];

export const AFFIX_TIERS = ['common', 'rare', 'epic', 'legendary'] as const;
export type AffixTier = (typeof AFFIX_TIERS)[number];

export const AFFIX_IDS = [
  // common
  'minor_might',
  'minor_swift',
  'minor_vigor',
  'minor_mind',
  'steady_hand',
  'lucky_charm',
  // rare
  'brute_force',
  'arcane_flow',
  'blade_rhythm',
  'keen_eye',
  'coin_magnet',
  // epic
  'vampiric_edge',
  'overclock_core',
  'chrono_scholar',
  'titan_blood',
  // legendary
  'multiverse_avatar',
  'chaos_singularity',
  'midas_rift',
] as const;
export type AffixId = (typeof AFFIX_IDS)[number];

export const STAT_KEYS = ['str', 'agi', 'vit', 'int', 'dex', 'luk'] as const;
export type StatKey = (typeof STAT_KEYS)[number];

export const MAP_IDS = [
  'starter_town_00',
  'rift_nexus_01',
  'cyber_shrine_02',
  'scifi_citadel_03',
  'demon_abyss_04',
  'retro_arcade_05',
  'chaos_rift_arena',
] as const;
export type MapId = (typeof MAP_IDS)[number];

export const OVERWORLD_MAP_IDS = [
  'starter_town_00',
  'rift_nexus_01',
  'cyber_shrine_02',
  'scifi_citadel_03',
  'demon_abyss_04',
  'retro_arcade_05',
] as const;

export const RIFT_TIER_IDS = ['tier_1', 'tier_2', 'tier_3'] as const;
export type RiftTierId = (typeof RIFT_TIER_IDS)[number];

export const RIFT_ANOMALY_IDS = [
  'golden_rift',
  'mutated_surge',
  'overclock_rift',
  'crit_frenzy',
] as const;
export type RiftAnomalyId = (typeof RIFT_ANOMALY_IDS)[number];

export const WARP_PORTAL_IDS = [
  'portal_town_to_nexus',
  'portal_nexus_to_town',
  'portal_nexus_to_shrine',
  'portal_shrine_to_nexus',
  'portal_shrine_to_scifi',
  'portal_scifi_to_shrine',
  'portal_scifi_to_demon',
  'portal_demon_to_scifi',
  'portal_demon_to_retro',
  'portal_retro_to_demon',
  'portal_retro_to_town',
] as const;
export type WarpPortalId = (typeof WARP_PORTAL_IDS)[number];

export const SKILL_TREE_NODE_IDS = [
  // samurai
  'samurai_iaido_mastery',
  'samurai_bushido_edge',
  'samurai_iron_shogun',
  // cybermage
  'cybermage_plasma_mastery',
  'cybermage_overclock_mind',
  'cybermage_mana_conduit',
  // gunner
  'gunner_rapid_mastery',
  'gunner_trigger_discipline',
  'gunner_holo_reflex',
  // drifter
  'drifter_heal_mastery',
  'drifter_rift_adaptability',
  'drifter_nomad_fortune',
  // assassin
  'assassin_shadow_mastery',
  'assassin_lethal_edge',
  'assassin_phantom_step',
  // acolyte
  'acolyte_divine_mastery',
  'acolyte_holy_wisdom',
  'acolyte_sacred_aegis',
] as const;
export type SkillTreeNodeId = (typeof SKILL_TREE_NODE_IDS)[number];
export type SkillLevels = Partial<Record<SkillTreeNodeId, number>>;

/** Every modifier key an affix, equipment piece or buff can provide. */
export const MODIFIER_KEYS = [
  'str',
  'agi',
  'vit',
  'int',
  'dex',
  'luk',
  'atkFlat',
  'matkFlat',
  'defFlat',
  'atkPct',
  'matkPct',
  'aspdPct',
  'critFlat',
  'maxHpPct',
  'maxSpPct',
  'lifestealPct',
  'goldDropPct',
  'expPct',
  'castReductionPct',
] as const;
export type ModifierKey = (typeof MODIFIER_KEYS)[number];

// ---------------------------------------------------------------------------
// Primitive helpers
// ---------------------------------------------------------------------------

export interface Vec2 {
  x: number;
  z: number;
}

export type Stats = Record<StatKey, number>;
export type Modifiers = Partial<Record<ModifierKey, number>>;

export type DamageKind = 'physical' | 'magic';
export type MonsterResist = 'none' | DamageKind;
export type EntityState = 'idle' | 'moving' | 'attacking' | 'casting' | 'dead';
/** Sprite facing for billboards: -1 = left, 1 = right. */
export type Facing = -1 | 1;

// ---------------------------------------------------------------------------
// Persistent models (mirror of supabase/schema.sql, camelCase)
// ---------------------------------------------------------------------------

export interface ChaosAffix {
  affixId: AffixId;
  tier: AffixTier;
  modifiers: Modifiers;
  /** ISO-8601 timestamp set by the server. */
  rolledAt: string;
}

export interface CharacterRecord {
  id: string;
  userId: string;
  slot: number;
  name: string;
  job: JobId;
  baseLevel: number;
  jobLevel: number;
  baseExp: number;
  jobExp: number;
  statusPoints: number;
  skillPoints: number;
  skillLevels: SkillLevels;
  questProgress: QuestProgressMap;
  stats: Stats;
  hp: number;
  sp: number;
  /** Stored as BIGINT; safe in JS up to Number.MAX_SAFE_INTEGER. */
  gold: number;
  chaosAffix: ChaosAffix | null;
  /** Rolled affix awaiting a keep/replace decision. */
  pendingAffix: ChaosAffix | null;
  mapId: MapId;
  posX: number;
  posZ: number;
  lastLoginAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface CharacterSummary {
  id: string;
  slot: number;
  name: string;
  job: JobId;
  baseLevel: number;
  jobLevel: number;
  hasAffix: boolean;
}

export interface InventoryEntry {
  itemId: ItemId;
  quantity: number;
  equipped: boolean;
  /** Equipment upgrade level (+0..+10). Always 0 for non-equipment items. */
  upgradeLevel: number;
}

export interface DerivedStats {
  /** Base stats + all stat modifiers. */
  effectiveStats: Stats;
  maxHp: number;
  maxSp: number;
  atk: number;
  matk: number;
  def: number;
  mdef: number;
  hit: number;
  flee: number;
  /** Critical chance in percent (0-100). */
  crit: number;
  aspd: number;
  attackDelayMs: number;
  /** Multiplier applied to base cast time (0 = instant). */
  castTimeMultiplier: number;
  lifestealPct: number;
  goldDropPct: number;
  expPct: number;
}

// ---------------------------------------------------------------------------
// Static definitions (game data tables)
// ---------------------------------------------------------------------------

export type HotbarSlot =
  | { kind: 'skill'; skillId: SkillId }
  | { kind: 'item'; itemId: ItemId }
  | null;

export type Hotbar = readonly [
  HotbarSlot,
  HotbarSlot,
  HotbarSlot,
  HotbarSlot,
  HotbarSlot,
  HotbarSlot,
  HotbarSlot,
  HotbarSlot,
  HotbarSlot,
];

export type JobTier = 1 | 2 | 3;

export interface JobAdvanceRequirement {
  readonly minBaseLevel: number;
  readonly minJobLevel: number;
  readonly goldCost: number;
  /** Optional quest that must be completed (claimed) before advancing into this job. */
  readonly requiredQuestId?: QuestId;
}

export interface JobDef {
  id: JobId;
  name: string;
  nameTh: string;
  theme: string;
  tier: JobTier;
  family: StarterJobId;
  /** Jobs this class can advance into once requirements are met. */
  advancesTo: readonly JobId[];
  /** Requirements to advance INTO this job (undefined for Tier 1 starter jobs). */
  advanceReq?: JobAdvanceRequirement;
  /** Permanent bonus stats granted when advancing into this job. */
  advanceBonusStats?: Partial<Stats>;
  baseStats: Stats;
  baseAspd: number;
  hpFactor: number;
  spFactor: number;
  attackKind: DamageKind;
  /** Ranged jobs scale physical ATK with DEX instead of STR. */
  ranged: boolean;
  attackRange: number;
  moveSpeed: number;
  signatureSkill: SkillId;
  defaultHotbar: Hotbar;
  /** Placeholder pixel-art palette (hex strings). */
  palette: { primary: string; secondary: string; accent: string };
}

export type MonsterTier = 'passive' | 'aggressive' | 'miniboss' | 'boss';

export interface DropEntry {
  itemId: ItemId;
  /** Base chance 0..1. */
  chance: number;
  /** Rare drops are boosted by the berserk mutation. */
  rare: boolean;
  minQty: number;
  maxQty: number;
}

export interface SpawnZone {
  monsterId: MonsterId;
  center: Vec2;
  radius: number;
  count: number;
}

export interface MapDef {
  id: MapId;
  name: string;
  nameTh?: string;
  /** Safe town zone where monsters can never spawn, enter, or attack. */
  safeZone?: boolean;
  /** Inclusive walkable bounds on the ground plane. */
  bounds: { minX: number; maxX: number; minZ: number; maxZ: number };
  playerSpawn: Vec2;
  spawnZones: readonly SpawnZone[];
}

export interface MonsterDef {
  id: MonsterId;
  name: string;
  nameTh?: string;
  theme?: string;
  tier: MonsterTier;
  spriteArchetype: MonsterSpriteArchetype;
  level: number;
  maxHp: number;
  atkMin: number;
  atkMax: number;
  def: number;
  mdef: number;
  hit: number;
  flee: number;
  aspd: number;
  moveSpeed: number;
  aggroRange: number;
  chaseRange: number;
  attackRange: number;
  baseExp: number;
  jobExp: number;
  goldMin: number;
  goldMax: number;
  drops: readonly DropEntry[];
  respawnMs: number;
  /** Optional themed AoE Telegraph skill for Mini-Bosses and World Bosses. */
  aoeSkillName?: string;
  aoeSkillNameTh?: string;
  aoeRadius?: number;
  /** World-space billboard height before mutation scaling. */
  size: number;
  palette: { primary: string; secondary: string; accent: string };
}

export type SkillKind = 'physical' | 'magic' | 'heal';
export type SkillTarget = 'enemy' | 'self';

export interface SkillDef {
  id: SkillId;
  name: string;
  nameTh: string;
  job: JobId;
  kind: SkillKind;
  target: SkillTarget;
  spCost: number;
  cooldownMs: number;
  /** Base cast time before DEX / affix / field reductions. 0 = instant. */
  castTimeMs: number;
  range: number;
  /** Damage multiplier per hit (ignored for heals). */
  damageMultiplier: number;
  hits: number;
  /** Optional AoE blast radius in meters (hits all monsters within radius). */
  aoeRadius?: number;
  /** Heal base amount (0 for damage skills). Scales with INT. */
  healBase: number;
  description: string;
}

export interface QuestRewardItem {
  readonly itemId: ItemId;
  readonly quantity: number;
  readonly upgradeLevel?: number;
}

export interface QuestDef {
  readonly id: QuestId;
  readonly order: number;
  readonly name: string;
  readonly nameTh: string;
  readonly description: string;
  readonly targetMonsterId: MonsterId;
  readonly targetCount: number;
  readonly prerequisiteQuestId: QuestId | null;
  readonly minBaseLevel?: number;
  readonly minJobLevel?: number;
  readonly requiredJob?: JobId;
  readonly rewardGold: number;
  readonly rewardBaseExp: number;
  readonly rewardJobExp: number;
  /** Class-specific starter/progression equipment reward by starter job family. */
  readonly jobRewardGear: Readonly<Record<StarterJobId, QuestRewardItem>>;
  readonly bonusItems: readonly QuestRewardItem[];
}

export type QuestStatus = 'active' | 'claimed';

export interface QuestProgressEntry {
  status: QuestStatus;
  progress: number;
}

export type QuestProgressMap = Partial<Record<QuestId, QuestProgressEntry>>;

export type EquipSlot =
  | 'head'
  | 'body'
  | 'gloves'
  | 'legs'
  | 'boots'
  | 'main_hand'
  | 'off_hand'
  | 'accessory';
export type ItemCategory = 'consumable' | 'etc' | 'equipment' | 'special';

export type ItemEffect =
  | { type: 'heal_hp'; amount: number }
  | { type: 'heal_sp'; amount: number }
  | { type: 'heal_both'; hpAmount: number; spAmount: number }
  | { type: 'equip'; slot: EquipSlot; bonus: Modifiers; jobs: readonly JobId[] }
  | { type: 'mount'; mountId: MountId }
  | { type: 'reroll_affix' }
  | { type: 'none' };

export interface MountDef {
  readonly id: MountId;
  readonly itemId: ItemId;
  readonly name: string;
  readonly nameTh: string;
  readonly speedMultiplier: number;
  readonly description: string;
  readonly palette: { primary: string; secondary: string; accent: string };
}

export interface ResourceNodeDef {
  readonly id: ResourceNodeKind;
  readonly name: string;
  readonly nameTh: string;
  readonly skill: Exclude<LifeSkillKey, 'crafting'>;
  readonly requiredSkillLevel: number;
  readonly gatherMs: number;
  readonly respawnMs: number;
  readonly yieldItemId: ItemId;
  readonly minQty: number;
  readonly maxQty: number;
  readonly color: string;
}

export interface ResourceNodeSnapshot {
  readonly id: string;
  readonly kind: ResourceNodeKind;
  readonly x: number;
  readonly z: number;
  readonly depletedUntil: number | null;
}

export interface CraftIngredient {
  readonly itemId: ItemId;
  readonly quantity: number;
}

export interface CraftRecipeDef {
  readonly id: CraftRecipeId;
  readonly name: string;
  readonly nameTh: string;
  readonly requiredCraftingLevel: number;
  readonly goldCost: number;
  readonly ingredients: readonly CraftIngredient[];
  readonly outputItemId: ItemId;
  readonly outputQuantity: number;
  readonly description: string;
}

export interface MarketListing {
  readonly id: string;
  readonly sellerCharacterId: string;
  readonly sellerName: string;
  readonly itemId: ItemId;
  readonly quantity: number;
  readonly upgradeLevel: number;
  readonly priceGold: number;
  readonly createdAt: string;
}

export interface BankEntry {
  readonly itemId: ItemId;
  readonly quantity: number;
  readonly upgradeLevel: number;
}

export interface GatherProgressEvent {
  readonly nodeId: string;
  readonly kind: ResourceNodeKind;
  readonly durationMs: number;
  readonly endsAt: number;
}

export interface ItemDef {
  id: ItemId;
  name: string;
  nameTh: string;
  category: ItemCategory;
  stackable: boolean;
  maxStack: number;
  /** Gold price when buying from NPC shop, or null if not sold by NPCs. */
  buyPrice: number | null;
  sellPrice: number;
  /** Item use cooldown (consumables). */
  cooldownMs: number;
  effect: ItemEffect;
  description: string;
}

export interface NpcDef {
  id: NpcId;
  name: string;
  nameTh: string;
  role: NpcRole;
  description: string;
  mapId: MapId;
  x: number;
  z: number;
  shopItems: readonly ItemId[];
  canUpgrade?: boolean;
  palette: { primary: string; secondary: string; accent: string };
}

export interface WarpPortalDef {
  id: WarpPortalId;
  label: string;
  labelTh: string;
  fromMapId: MapId;
  x: number;
  z: number;
  radius: number;
  targetMapId: MapId;
  targetX: number;
  targetZ: number;
  color: string;
}

export interface SkillTreeNodeDef {
  id: SkillTreeNodeId;
  job: JobId;
  kind: 'active' | 'passive';
  skillId?: SkillId;
  name: string;
  nameTh: string;
  description: string;
  maxLevel: number;
  baseLevel: number;
  requires?: { readonly nodeId: SkillTreeNodeId; readonly minLevel: number };
  perLevelBonus: Modifiers;
}

export interface MutationDef {
  id: MutationType;
  name: string;
  /** Spawn weight in percent (all weights sum to 100). */
  weight: number;
  sizeMultiplier: number;
  hpMultiplier: number;
  atkMultiplier: number;
  /** Multiplier on attack delay (< 1 = faster attacks). */
  attackDelayMultiplier: number;
  moveSpeedMultiplier: number;
  expMultiplier: number;
  goldMultiplier: number;
  rareDropMultiplier: number;
  guaranteedDrop: ItemId | null;
  /** Whether this mutation rolls a random physical/magic resistance. */
  randomResist: boolean;
  tint: string;
}

export interface FieldModifiers {
  monsterAtkMultiplier: number;
  expMultiplier: number;
  goldMultiplier: number;
  dropMultiplier: number;
  /** Multiplier on player attack delay (< 1 = faster). */
  playerAttackDelayMultiplier: number;
  castTimeMultiplier: number;
  critBonus: number;
  regenMultiplier: number;
  /** When true, aggressive monsters do not auto-aggro. */
  monstersPassive: boolean;
}

export interface FieldLighting {
  skyTop: string;
  skyBottom: string;
  ambientColor: string;
  ambientIntensity: number;
  sunColor: string;
  sunIntensity: number;
  fogColor: string;
  fogDensity: number;
  bloomStrength: number;
}

export interface FieldEventDef {
  id: FieldEventId;
  name: string;
  nameTh: string;
  description: string;
  modifiers: FieldModifiers;
  lighting: FieldLighting;
}

export interface AffixDef {
  id: AffixId;
  tier: AffixTier;
  name: string;
  nameTh: string;
  modifiers: Modifiers;
}

// ---------------------------------------------------------------------------
// Network snapshots (server -> client, 20Hz)
// ---------------------------------------------------------------------------

export interface EquippedVisuals {
  weapon: ItemId | null;
  offHand: ItemId | null;
  head: ItemId | null;
  armor: ItemId | null;
  /** Highest upgrade level among currently equipped items (drives +7/+10 aura). */
  maxUpgrade: number;
}

export interface PlayerSnapshot {
  id: string;
  name: string;
  job: JobId;
  x: number;
  z: number;
  facing: Facing;
  state: EntityState;
  hp: number;
  maxHp: number;
  sp: number;
  maxSp: number;
  baseLevel: number;
  jobLevel: number;
  castingSkill: SkillId | null;
  /** Server time (ms) when the current cast completes. */
  castEndsAt: number | null;
  affixTier: AffixTier | null;
  equippedVisuals: EquippedVisuals;
  mountId?: MountId | null;
  partyId: string | null;
  isGm: boolean;
}

export interface MonsterSnapshot {
  id: string;
  monsterId: MonsterId;
  mutation: MutationType;
  resist: MonsterResist;
  x: number;
  z: number;
  facing: Facing;
  state: EntityState;
  hp: number;
  maxHp: number;
  targetId: string | null;
  scale: number;
}

export type GroundDropKind = 'gold' | 'item';

export interface GroundDropSnapshot {
  id: string;
  kind: GroundDropKind;
  itemId: ItemId | null;
  amount: number;
  x: number;
  z: number;
  /** Character with loot priority, or null if free for all. */
  ownerId: string | null;
  /** Party sharing loot priority with the killer, if any. */
  ownerPartyId: string | null;
  ownerUntil: number | null;
  expiresAt: number;
}

export interface BossTelegraphSnapshot {
  id: string;
  casterId: string;
  skillName: string;
  skillNameTh: string;
  x: number;
  z: number;
  radius: number;
  startedAt: number;
  detonatesAt: number;
}

export interface FieldState {
  current: FieldEventId;
  startedAt: number;
  nextShiftAt: number;
}

export interface RiftRewardItem {
  readonly itemId: ItemId;
  readonly quantity: number;
}

export interface RiftTierDef {
  readonly id: RiftTierId;
  readonly name: string;
  readonly nameTh: string;
  readonly description: string;
  readonly minBaseLevel: number;
  readonly entryGoldCost: number;
  readonly waveMonsterCount: number;
  readonly extraMutationChance: number;
  readonly wavePool: readonly MonsterId[];
  readonly bossPool: readonly MonsterId[];
  readonly rewardGold: number;
  readonly rewardBaseExp: number;
  readonly rewardJobExp: number;
  readonly rewardItems: readonly RiftRewardItem[];
  readonly announceServerClear: boolean;
}

export interface RiftAnomalyDef {
  readonly id: RiftAnomalyId;
  readonly name: string;
  readonly nameTh: string;
  readonly description: string;
  readonly color: string;
  readonly goldMultiplier: number;
  readonly expMultiplier: number;
  readonly extraMutationBonus: number;
  readonly critBonus: number;
  readonly castTimeMultiplier: number;
  readonly playerAttackDelayMultiplier: number;
}

export type RiftRunStatus = 'preparing' | 'active' | 'cleared' | 'failed';

export interface RiftRewardSummary {
  readonly gold: number;
  readonly baseExp: number;
  readonly jobExp: number;
  readonly items: readonly RiftRewardItem[];
}

export interface RiftStatusSnapshot {
  readonly instanceId: string;
  readonly tier: RiftTierId;
  readonly anomaly: RiftAnomalyId;
  readonly wave: number;
  readonly maxWaves: number;
  readonly monstersRemaining: number;
  readonly totalWaveMonsters: number;
  readonly startedAt: number;
  readonly expiresAt: number;
  readonly nextWaveAt: number | null;
  readonly status: RiftRunStatus;
  readonly rewardSummary: RiftRewardSummary | null;
}

export interface RiftCompletionEvent {
  readonly instanceId: string;
  readonly tier: RiftTierId;
  readonly anomaly: RiftAnomalyId;
  readonly cleared: boolean;
  readonly wavesCleared: number;
  readonly durationSec: number;
  readonly reward: RiftRewardSummary | null;
  readonly reason: string;
}

export interface WorldSnapshot {
  tick: number;
  serverTime: number;
  mapId: MapId;
  players: PlayerSnapshot[];
  monsters: MonsterSnapshot[];
  drops: GroundDropSnapshot[];
  telegraphs: BossTelegraphSnapshot[];
  field: FieldState;
  rift?: RiftStatusSnapshot | null;
  resourceNodes?: ResourceNodeSnapshot[];
  stalls?: PlayerStallSummary[];
}

/** Private state sent only to the owning client. */
export interface SelfState {
  characterId: string;
  name: string;
  job: JobId;
  mapId: MapId;
  isGm: boolean;
  baseLevel: number;
  jobLevel: number;
  baseExp: number;
  baseExpToNext: number;
  jobExp: number;
  jobExpToNext: number;
  statusPoints: number;
  skillPoints: number;
  skillLevels: SkillLevels;
  questProgress: QuestProgressMap;
  lifeSkills?: LifeSkillLevels;
  activeMount?: MountId | null;
  stats: Stats;
  derived: DerivedStats;
  hp: number;
  sp: number;
  gold: number;
  chaosAffix: ChaosAffix | null;
  pendingAffix: ChaosAffix | null;
  inventory: InventoryEntry[];
  hotbar: Hotbar;
  /** Server time (ms) when each skill becomes ready again. */
  skillCooldowns: Partial<Record<SkillId, number>>;
}

// ---------------------------------------------------------------------------
// Socket.io event contracts
// ---------------------------------------------------------------------------

export type AckResult<T> = { ok: true; data: T } | { ok: false; error: string };
export type Ack<T> = (result: AckResult<T>) => void;

export interface SocketAuth {
  /** Supabase access token (JWT). */
  token: string;
}

export interface CreateCharacterPayload {
  slot: number;
  name: string;
  job: JobId;
}

export interface MoveDirIntent {
  dx: -1 | 0 | 1;
  dz: -1 | 0 | 1;
}

export type AffixChoice = 'keep' | 'replace';

export interface DamageEvent {
  sourceId: string;
  targetId: string;
  targetKind: 'player' | 'monster';
  amount: number;
  crit: boolean;
  miss: boolean;
  heal: boolean;
  skillId: SkillId | null;
  x: number;
  z: number;
}

export interface CastEvent {
  casterId: string;
  skillId: SkillId;
  durationMs: number;
  endsAt: number;
}

export interface LevelUpEvent {
  characterId: string;
  kind: 'base' | 'job';
  level: number;
  x: number;
  z: number;
}

export interface DiceResult {
  current: ChaosAffix | null;
  pending: ChaosAffix;
}

export interface UpgradeResult {
  itemId: ItemId;
  success: boolean;
  previousLevel: number;
  newLevel: number;
  goldSpent: number;
  state: SelfState;
}

export interface SellJunkResult {
  soldCount: number;
  earnedGold: number;
  state: SelfState;
}

export interface PartyMemberInfo {
  characterId: string;
  name: string;
  job: JobId;
  baseLevel: number;
  hp: number;
  maxHp: number;
  sp: number;
  maxSp: number;
}

export interface PartyState {
  id: string;
  leaderId: string;
  members: PartyMemberInfo[];
}

export interface PartyInviteEvent {
  inviteId: string;
  partyId: string;
  fromId: string;
  fromName: string;
  expiresAt: number;
}

// ---------------------------------------------------------------------------
// Direct Player-to-Player Trade & Personal Vending Stall Contracts
// ---------------------------------------------------------------------------

export const TRADE_MAX_ITEMS = 8;
export const TRADE_INVITE_TTL_MS = 25_000;
export const TRADE_MAX_RANGE = 18;

export interface TradeOfferItem {
  itemId: ItemId;
  quantity: number;
  upgradeLevel: number;
}

export interface TradeSideState {
  characterId: string;
  name: string;
  items: TradeOfferItem[];
  gold: number;
  locked: boolean;
  confirmed: boolean;
}

export interface TradeSessionState {
  tradeId: string;
  self: TradeSideState;
  partner: TradeSideState;
}

export interface TradeInviteEvent {
  inviteId: string;
  fromId: string;
  fromName: string;
  expiresAt: number;
}

export interface TradeClosedEvent {
  tradeId: string;
  reason: 'completed' | 'cancelled' | 'disconnected' | 'error';
  message: string;
}

export const STALL_MAX_ITEMS = 8;
export const STALL_TITLE_MIN = 2;
export const STALL_TITLE_MAX = 32;

export interface StallItemListing {
  slotIndex: number;
  itemId: ItemId;
  quantity: number;
  upgradeLevel: number;
  priceGold: number;
}

export interface PlayerStallSummary {
  ownerId: string;
  ownerName: string;
  title: string;
  x: number;
  z: number;
  itemCount: number;
  minPrice: number;
}

export interface PlayerStallDetail {
  ownerId: string;
  ownerName: string;
  mapId: MapId;
  title: string;
  items: StallItemListing[];
}

export interface BossAoeDetonateEvent {
  id: string;
  x: number;
  z: number;
  radius: number;
}

export interface ChatMessage {
  id: string;
  senderId: string;
  senderName: string;
  text: string;
  sentAt: number;
}

export type AnnouncementKind = 'boss_spawn' | 'boss_defeat' | 'legendary_affix' | 'system';

export interface WorldAnnouncement {
  id: string;
  kind: AnnouncementKind;
  message: string;
  sentAt: number;
}

export type NoticeCode =
  | 'invalid_intent'
  | 'not_enough_sp'
  | 'not_enough_gold'
  | 'missing_item'
  | 'on_cooldown'
  | 'out_of_range'
  | 'rate_limited'
  | 'server_error';

export interface ClientToServerEvents {
  'character:list': (ack: Ack<CharacterSummary[]>) => void;
  'character:create': (payload: CreateCharacterPayload, ack: Ack<CharacterSummary>) => void;
  'character:delete': (payload: { characterId: string }, ack: Ack<{ characterId: string }>) => void;
  'character:select': (payload: { characterId: string }, ack: Ack<SelfState>) => void;
  'character:deselect': () => void;
  'move:to': (payload: Vec2) => void;
  'move:dir': (payload: MoveDirIntent) => void;
  'attack:target': (payload: { monsterId: string }) => void;
  'attack:stop': () => void;
  'skill:use': (payload: { skillId: SkillId; targetId: string | null }) => void;
  'item:use': (payload: { itemId: ItemId }) => void;
  'item:equip': (payload: { itemId: ItemId; equip: boolean }) => void;
  'item:upgrade': (payload: { itemId: ItemId }, ack: Ack<UpgradeResult>) => void;
  'shop:buy': (payload: { itemId: ItemId; quantity: number }, ack: Ack<SelfState>) => void;
  'shop:sell': (payload: { itemId: ItemId; quantity: number }, ack: Ack<SelfState>) => void;
  'shop:sell_junk': (ack: Ack<SellJunkResult>) => void;
  'drop:pickup': (payload: { dropId: string }) => void;
  'stat:allocate': (payload: { stat: StatKey; amount: number }) => void;
  'dice:roll': (ack: Ack<DiceResult>) => void;
  'dice:resolve': (payload: { choice: AffixChoice }, ack: Ack<ChaosAffix | null>) => void;
  'party:create': (ack: Ack<PartyState>) => void;
  'party:invite': (
    payload: { targetCharacterId: string },
    ack: Ack<{ invitedName: string }>,
  ) => void;
  'party:respond': (
    payload: { inviteId: string; accept: boolean },
    ack: Ack<PartyState | null>,
  ) => void;
  'party:leave': (ack: Ack<{ left: true }>) => void;
  'party:kick': (payload: { targetCharacterId: string }, ack: Ack<PartyState>) => void;
  'warp:use': (payload: { portalId: WarpPortalId }, ack: Ack<{ mapId: MapId }>) => void;
  'map:travel': (payload: { targetMapId: MapId }, ack: Ack<{ mapId: MapId }>) => void;
  'skill:upgrade': (payload: { nodeId: SkillTreeNodeId }, ack: Ack<SelfState>) => void;
  'hotbar:set': (payload: { slotIndex: number; slot: HotbarSlot }, ack: Ack<SelfState>) => void;
  'quest:accept': (payload: { questId: QuestId }, ack: Ack<SelfState>) => void;
  'quest:claim': (payload: { questId: QuestId }, ack: Ack<SelfState>) => void;
  'job:advance': (payload: { targetJob: JobId }, ack: Ack<SelfState>) => void;
  'rift:enter': (
    payload: { tier: RiftTierId; mode: 'solo' | 'party' },
    ack: Ack<RiftStatusSnapshot>,
  ) => void;
  'rift:leave': (ack: Ack<{ mapId: MapId }>) => void;
  'gather:start': (payload: { nodeId: string }) => void;
  'craft:item': (payload: { recipeId: CraftRecipeId }, ack: Ack<SelfState>) => void;
  'mount:toggle': (payload: { mountId?: MountId | null }, ack: Ack<{ activeMount: MountId | null }>) => void;
  'market:list': (ack: Ack<MarketListing[]>) => void;
  'market:sell': (
    payload: { itemId: ItemId; quantity: number; priceGold: number },
    ack: Ack<{ listing: MarketListing; state: SelfState }>,
  ) => void;
  'market:buy': (
    payload: { listingId: string },
    ack: Ack<{ listings: MarketListing[]; state: SelfState }>,
  ) => void;
  'market:cancel': (
    payload: { listingId: string },
    ack: Ack<{ listings: MarketListing[]; state: SelfState }>,
  ) => void;
  'bank:list': (ack: Ack<BankEntry[]>) => void;
  'bank:deposit': (
    payload: { itemId: ItemId; quantity: number },
    ack: Ack<{ bank: BankEntry[]; state: SelfState }>,
  ) => void;
  'bank:withdraw': (
    payload: { itemId: ItemId; quantity: number },
    ack: Ack<{ bank: BankEntry[]; state: SelfState }>,
  ) => void;
  'trade:request': (
    payload: { targetCharacterId: string },
    ack: Ack<{ invitedName: string }>,
  ) => void;
  'trade:respond': (
    payload: { inviteId: string; accept: boolean },
    ack: Ack<TradeSessionState | null>,
  ) => void;
  'trade:set_offer': (
    payload: { items: Array<{ itemId: ItemId; quantity: number }>; gold: number },
    ack: Ack<TradeSessionState>,
  ) => void;
  'trade:lock': (ack: Ack<TradeSessionState>) => void;
  'trade:confirm': (
    ack: Ack<{ completed: boolean; session: TradeSessionState | null }>,
  ) => void;
  'trade:cancel': (ack: Ack<{ cancelled: true }>) => void;
  'stall:open': (
    payload: {
      title: string;
      items: Array<{ itemId: ItemId; quantity: number; priceGold: number }>;
    },
    ack: Ack<PlayerStallDetail>,
  ) => void;
  'stall:close': (ack: Ack<{ closed: true }>) => void;
  'stall:view': (payload: { ownerId: string }, ack: Ack<PlayerStallDetail>) => void;
  'stall:buy': (
    payload: { ownerId: string; slotIndex: number; quantity: number },
    ack: Ack<{ stall: PlayerStallDetail | null; state: SelfState }>,
  ) => void;
  'chat:send': (payload: { text: string }) => void;
  'player:respawn': () => void;
}

export interface ServerToClientEvents {
  'world:snapshot': (snapshot: WorldSnapshot) => void;
  'self:update': (state: SelfState) => void;
  'combat:damage': (event: DamageEvent) => void;
  'cast:start': (event: CastEvent) => void;
  'cast:cancel': (payload: { casterId: string }) => void;
  'gather:start': (event: GatherProgressEvent) => void;
  'gather:cancel': () => void;
  'level:up': (event: LevelUpEvent) => void;
  'field:shift': (field: FieldState) => void;
  'world:announce': (announcement: WorldAnnouncement) => void;
  'chat:message': (message: ChatMessage) => void;
  'party:update': (party: PartyState | null) => void;
  'party:invite': (invite: PartyInviteEvent) => void;
  'trade:invite': (invite: TradeInviteEvent) => void;
  'trade:update': (session: TradeSessionState) => void;
  'trade:closed': (event: TradeClosedEvent) => void;
  'stall:update': (stall: PlayerStallDetail | null) => void;
  'boss:aoe_detonate': (event: BossAoeDetonateEvent) => void;
  'rift:result': (result: RiftCompletionEvent) => void;
  'session:kicked': (payload: { reason: 'duplicate_login' | 'banned' | 'server_shutdown' }) => void;
  'error:notice': (payload: { code: NoticeCode; message: string }) => void;
}

export type InterServerEvents = Record<string, never>;

export interface SocketData {
  userId: string;
  characterId: string | null;
  isGm: boolean;
}

// ---------------------------------------------------------------------------
// Runtime type guards (validate untrusted client input)
// ---------------------------------------------------------------------------

function includes<T extends string>(list: readonly T[], value: unknown): value is T {
  return typeof value === 'string' && (list as readonly string[]).includes(value);
}

export const isStarterJobId = (value: unknown): value is StarterJobId =>
  includes(STARTER_JOB_IDS, value);
export const isJobId = (value: unknown): value is JobId => includes(JOB_IDS, value);
export const isMonsterId = (value: unknown): value is MonsterId => includes(MONSTER_IDS, value);
export const isSkillId = (value: unknown): value is SkillId => includes(SKILL_IDS, value);
export const isItemId = (value: unknown): value is ItemId => includes(ITEM_IDS, value);
export const isNpcId = (value: unknown): value is NpcId => includes(NPC_IDS, value);
export const isMapId = (value: unknown): value is MapId => includes(MAP_IDS, value);
export const isMutationType = (value: unknown): value is MutationType =>
  includes(MUTATION_TYPES, value);
export const isWarpPortalId = (value: unknown): value is WarpPortalId =>
  includes(WARP_PORTAL_IDS, value);
export const isSkillTreeNodeId = (value: unknown): value is SkillTreeNodeId =>
  includes(SKILL_TREE_NODE_IDS, value);
export const isQuestId = (value: unknown): value is QuestId => includes(QUEST_IDS, value);
export const isStatKey = (value: unknown): value is StatKey => includes(STAT_KEYS, value);
export const isFieldEventId = (value: unknown): value is FieldEventId =>
  includes(FIELD_EVENT_IDS, value);
export const isAffixId = (value: unknown): value is AffixId => includes(AFFIX_IDS, value);
export const isAffixTier = (value: unknown): value is AffixTier => includes(AFFIX_TIERS, value);
export const isRiftTierId = (value: unknown): value is RiftTierId =>
  includes(RIFT_TIER_IDS, value);
export const isRiftAnomalyId = (value: unknown): value is RiftAnomalyId =>
  includes(RIFT_ANOMALY_IDS, value);
export const isMountId = (value: unknown): value is MountId => includes(MOUNT_IDS, value);
export const isCraftRecipeId = (value: unknown): value is CraftRecipeId =>
  includes(CRAFT_RECIPE_IDS, value);
export const isResourceNodeKind = (value: unknown): value is ResourceNodeKind =>
  includes(RESOURCE_NODE_KINDS, value);
