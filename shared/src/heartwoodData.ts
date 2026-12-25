/**
 * Heartwood Online-inspired Gathering, Crafting, Mounts, Marketplace & Bank tables.
 * Single source of truth for both @game/server and @game/client.
 */
import type {
  CraftRecipeDef,
  CraftRecipeId,
  LifeSkillKey,
  LifeSkillLevels,
  MapId,
  MountDef,
  MountId,
  ResourceNodeDef,
  ResourceNodeKind,
  Vec2,
} from './types.js';

export const MARKET_FEE_RATE = 0.05; // 5% gold sink tax
export const MARKET_MAX_ACTIVE_PER_CHAR = 8;
export const MARKET_MAX_PRICE_GOLD = 100_000_000;
export const BANK_MAX_SLOTS = 24;
export const GATHER_RANGE = 3.2;
export const MAX_LIFE_SKILL_LEVEL = 50;

export const DEFAULT_LIFE_SKILLS: LifeSkillLevels = {
  mining: 1,
  woodcutting: 1,
  herbalism: 1,
  crafting: 1,
};

export const LIFE_SKILL_LABELS: Readonly<
  Record<LifeSkillKey, { readonly icon: string; readonly name: string; readonly nameTh: string }>
> = {
  mining: { icon: '⛏️', name: 'Mining', nameTh: 'ขุดแร่' },
  woodcutting: { icon: '🪓', name: 'Woodcutting', nameTh: 'ตัดไม้' },
  herbalism: { icon: '🌿', name: 'Herbalism', nameTh: 'เก็บสมุนไพร' },
  crafting: { icon: '🔨', name: 'Crafting', nameTh: 'คราฟต์ไอเทม' },
};

// ---------------------------------------------------------------------------
// Mounts (Speed Boost + Visual Mount Sprite)
// ---------------------------------------------------------------------------

export const MOUNTS: Readonly<Record<MountId, MountDef>> = {
  forest_steed: {
    id: 'forest_steed',
    itemId: 'mount_forest_steed',
    name: 'Heartwood Steed',
    nameTh: 'ม้าศึกป่ามรกต (+45% Speed)',
    speedMultiplier: 1.45,
    description: 'ม้าศึกสไตล์ Heartwood วิ่งข้ามแมปไวขึ้น 45% (ลงอัตโนมัติเมื่อเริ่มต่อสู้)',
    palette: { primary: '#92400e', secondary: '#fef3c7', accent: '#34d399' },
  },
  shadow_wolf_mount: {
    id: 'shadow_wolf_mount',
    itemId: 'mount_shadow_wolf',
    name: 'Shadow Dire Wolf',
    nameTh: 'หมาป่าเงาโลกันตร์ (+55% Speed)',
    speedMultiplier: 1.55,
    description: 'หมาป่าเงาความเร็วสูง วิ่งไวขึ้น 55%',
    palette: { primary: '#312e81', secondary: '#1e1b4b', accent: '#c084fc' },
  },
  cyber_hoverbike: {
    id: 'cyber_hoverbike',
    itemId: 'mount_cyber_hoverbike',
    name: 'Neon Hoverbike',
    nameTh: 'โฮเวอร์ไบค์นีออน (+70% Speed)',
    speedMultiplier: 1.7,
    description: 'ยานโฮเวอร์ไบค์ไซเบอร์พังก์สุดล้ำ วิ่งไวสูงสุด +70%!',
    palette: { primary: '#0891b2', secondary: '#0f172a', accent: '#38f6ff' },
  },
};

// ---------------------------------------------------------------------------
// Interactive Gathering Resource Nodes
// ---------------------------------------------------------------------------

export const RESOURCE_NODES: Readonly<Record<ResourceNodeKind, ResourceNodeDef>> = {
  oak_tree: {
    id: 'oak_tree',
    name: 'Heartwood Oak',
    nameTh: 'ต้นโอ๊คฮาร์ตวูด',
    skill: 'woodcutting',
    requiredSkillLevel: 1,
    gatherMs: 2_000,
    respawnMs: 28_000,
    yieldItemId: 'oak_log',
    minQty: 1,
    maxQty: 2,
    color: '#22c55e',
  },
  sakura_tree: {
    id: 'sakura_tree',
    name: 'Sakura Spirit Tree',
    nameTh: 'ต้นซากุระวิญญาณ',
    skill: 'woodcutting',
    requiredSkillLevel: 3,
    gatherMs: 2_300,
    respawnMs: 32_000,
    yieldItemId: 'sakura_log',
    minQty: 1,
    maxQty: 2,
    color: '#f472b6',
  },
  iron_vein: {
    id: 'iron_vein',
    name: 'Iron Ore Vein',
    nameTh: 'สายแร่เหล็กกล้า',
    skill: 'mining',
    requiredSkillLevel: 1,
    gatherMs: 2_200,
    respawnMs: 30_000,
    yieldItemId: 'iron_ore',
    minQty: 1,
    maxQty: 2,
    color: '#94a3b8',
  },
  cyber_crystal: {
    id: 'cyber_crystal',
    name: 'Cyber Crystal Node',
    nameTh: 'ผลึกคริสตัลไซเบอร์',
    skill: 'mining',
    requiredSkillLevel: 5,
    gatherMs: 2_500,
    respawnMs: 38_000,
    yieldItemId: 'cyber_crystal_ore',
    minQty: 1,
    maxQty: 2,
    color: '#38f6ff',
  },
  hell_ore: {
    id: 'hell_ore',
    name: 'Infernal Obsidian Vein',
    nameTh: 'สายแร่โลกันตร์',
    skill: 'mining',
    requiredSkillLevel: 8,
    gatherMs: 2_600,
    respawnMs: 42_000,
    yieldItemId: 'hell_ore_chunk',
    minQty: 1,
    maxQty: 2,
    color: '#f97316',
  },
  moon_herb: {
    id: 'moon_herb',
    name: 'Moonlight Herb',
    nameTh: 'สมุนไพรแสงจันทร์',
    skill: 'herbalism',
    requiredSkillLevel: 1,
    gatherMs: 1_800,
    respawnMs: 25_000,
    yieldItemId: 'moon_herb_leaf',
    minQty: 1,
    maxQty: 3,
    color: '#a7f3d0',
  },
};

export interface MapResourceSpawn {
  readonly kind: ResourceNodeKind;
  readonly pos: Vec2;
}

export const MAP_RESOURCE_SPAWNS: Readonly<Partial<Record<MapId, readonly MapResourceSpawn[]>>> = {
  rift_nexus_01: [
    { kind: 'oak_tree', pos: { x: -12, z: 22 } },
    { kind: 'oak_tree', pos: { x: 12, z: 22 } },
    { kind: 'oak_tree', pos: { x: -24, z: 8 } },
    { kind: 'iron_vein', pos: { x: 24, z: 8 } },
    { kind: 'iron_vein', pos: { x: -12, z: -6 } },
    { kind: 'iron_vein', pos: { x: 14, z: -16 } },
    { kind: 'moon_herb', pos: { x: -6, z: 16 } },
    { kind: 'moon_herb', pos: { x: 8, z: 14 } },
  ],
  cyber_shrine_02: [
    { kind: 'sakura_tree', pos: { x: -14, z: 20 } },
    { kind: 'sakura_tree', pos: { x: 14, z: 20 } },
    { kind: 'sakura_tree', pos: { x: -24, z: -4 } },
    { kind: 'iron_vein', pos: { x: 24, z: -4 } },
    { kind: 'moon_herb', pos: { x: -8, z: 10 } },
    { kind: 'moon_herb', pos: { x: 10, z: 10 } },
  ],
  scifi_citadel_03: [
    { kind: 'cyber_crystal', pos: { x: -14, z: 18 } },
    { kind: 'cyber_crystal', pos: { x: 14, z: 18 } },
    { kind: 'cyber_crystal', pos: { x: -24, z: -6 } },
    { kind: 'cyber_crystal', pos: { x: 24, z: -6 } },
    { kind: 'iron_vein', pos: { x: -10, z: 6 } },
    { kind: 'iron_vein', pos: { x: 10, z: 6 } },
  ],
  demon_abyss_04: [
    { kind: 'hell_ore', pos: { x: -14, z: 18 } },
    { kind: 'hell_ore', pos: { x: 14, z: 18 } },
    { kind: 'hell_ore', pos: { x: -22, z: -8 } },
    { kind: 'hell_ore', pos: { x: 22, z: -8 } },
    { kind: 'moon_herb', pos: { x: 0, z: 12 } },
  ],
  retro_arcade_05: [
    { kind: 'cyber_crystal', pos: { x: -14, z: 16 } },
    { kind: 'cyber_crystal', pos: { x: 14, z: 16 } },
    { kind: 'hell_ore', pos: { x: -20, z: -8 } },
    { kind: 'moon_herb', pos: { x: 20, z: -8 } },
    { kind: 'oak_tree', pos: { x: -10, z: 4 } },
    { kind: 'sakura_tree', pos: { x: 10, z: 4 } },
  ],
};

// ---------------------------------------------------------------------------
// Artisan Crafting Recipes (Heartwood-style Gathering -> Crafting Loop)
// ---------------------------------------------------------------------------

export const CRAFT_RECIPES: Readonly<Record<CraftRecipeId, CraftRecipeDef>> = {
  craft_hi_potion: {
    id: 'craft_hi_potion',
    name: 'Brew Crimson Elixir ×3',
    nameTh: 'ปรุงโพชั่นแดงใหญ่ ×3',
    requiredCraftingLevel: 1,
    goldCost: 30,
    ingredients: [
      { itemId: 'moon_herb_leaf', quantity: 2 },
      { itemId: 'oak_log', quantity: 1 },
    ],
    outputItemId: 'hi_potion',
    outputQuantity: 3,
    description: 'ปรุงยาแดงใหญ่ฟื้น +220 HP จากสมุนไพรแสงจันทร์และไม้โอ๊ค (ใช้ได้ทุกอาชีพ)',
  },
  craft_mana_serum: {
    id: 'craft_mana_serum',
    name: 'Distill Mana Serum ×3',
    nameTh: 'กลั่นเซรั่มมานาควอนตัม ×3',
    requiredCraftingLevel: 1,
    goldCost: 40,
    ingredients: [
      { itemId: 'moon_herb_leaf', quantity: 2 },
      { itemId: 'iron_ore', quantity: 1 },
    ],
    outputItemId: 'mana_serum',
    outputQuantity: 3,
    description: 'กลั่นเซรั่มฟื้น +110 SP จากสมุนไพรและแร่เหล็ก (ใช้ได้ทุกอาชีพ)',
  },
  craft_cyber_ramen: {
    id: 'craft_cyber_ramen',
    name: 'Cook Neon Cyber Ramen ×2',
    nameTh: 'ปรุงราเมงไซเบอร์ ×2',
    requiredCraftingLevel: 2,
    goldCost: 60,
    ingredients: [
      { itemId: 'moon_herb_leaf', quantity: 2 },
      { itemId: 'oak_log', quantity: 2 },
      { itemId: 'slime_core', quantity: 1 },
    ],
    outputItemId: 'cyber_ramen',
    outputQuantity: 2,
    description: 'ราเมงอุ่นๆ ฟื้นทั้ง HP +180 และ SP +80 ใช้ได้ทุกอาชีพ',
  },
  craft_sakura_mochi: {
    id: 'craft_sakura_mochi',
    name: 'Prepare Sakura Bento ×2',
    nameTh: 'จัดชุดเบนโตะซากุระ ×2',
    requiredCraftingLevel: 4,
    goldCost: 120,
    ingredients: [
      { itemId: 'sakura_log', quantity: 2 },
      { itemId: 'moon_herb_leaf', quantity: 3 },
    ],
    outputItemId: 'sakura_mochi',
    outputQuantity: 2,
    description: 'เบนโตะพรีเมียม ฟื้น HP +450 และ SP +200 ใช้ได้ทุกอาชีพ',
  },
  craft_multiverse_elixir: {
    id: 'craft_multiverse_elixir',
    name: 'Synthesize Multiverse Ambrosia ×2',
    nameTh: 'สังเคราะห์น้ำอมฤตพหุจักรวาล ×2',
    requiredCraftingLevel: 6,
    goldCost: 220,
    ingredients: [
      { itemId: 'cyber_crystal_ore', quantity: 2 },
      { itemId: 'hell_ore_chunk', quantity: 1 },
      { itemId: 'moon_herb_leaf', quantity: 4 },
    ],
    outputItemId: 'multiverse_elixir',
    outputQuantity: 2,
    description: 'น้ำอมฤตระดับตำนาน ฟื้น HP +1,200 / SP +500 ทันที',
  },
  craft_chaos_dice: {
    id: 'craft_chaos_dice',
    name: 'Forge Chaos Dice ×1',
    nameTh: 'หลอมลูกเต๋าเคออส ×1',
    requiredCraftingLevel: 3,
    goldCost: 150,
    ingredients: [
      { itemId: 'iron_ore', quantity: 3 },
      { itemId: 'oak_log', quantity: 2 },
      { itemId: 'moon_herb_leaf', quantity: 2 },
    ],
    outputItemId: 'chaos_dice',
    outputQuantity: 1,
    description: 'หลอมลูกเต๋าเคออสด้วยตัวเองเพื่อนำไปทอยสุ่ม Chaos Affix หรือลงขายตลาดกลาง!',
  },
  craft_forest_steed: {
    id: 'craft_forest_steed',
    name: 'Tame Heartwood Steed',
    nameTh: 'สร้างอานม้าศึกป่ามรกต (+45% Speed)',
    requiredCraftingLevel: 1,
    goldCost: 400,
    ingredients: [
      { itemId: 'oak_log', quantity: 4 },
      { itemId: 'iron_ore', quantity: 3 },
      { itemId: 'moon_herb_leaf', quantity: 3 },
    ],
    outputItemId: 'mount_forest_steed',
    outputQuantity: 1,
    description: 'รับสัตว์ขี่ Heartwood Steed กด [R] ขึ้นขี่วิ่งไวขึ้น +45%!',
  },
  craft_shadow_wolf: {
    id: 'craft_shadow_wolf',
    name: 'Bind Shadow Dire Wolf',
    nameTh: 'ปลดล็อกสัตว์ขี่หมาป่าเงา (+55% Speed)',
    requiredCraftingLevel: 4,
    goldCost: 900,
    ingredients: [
      { itemId: 'sakura_log', quantity: 4 },
      { itemId: 'iron_ore', quantity: 4 },
      { itemId: 'hell_ore_chunk', quantity: 2 },
    ],
    outputItemId: 'mount_shadow_wolf',
    outputQuantity: 1,
    description: 'รับสัตว์ขี่ Shadow Dire Wolf กด [R] ขึ้นขี่วิ่งไวขึ้น +55%!',
  },
  craft_cyber_hoverbike: {
    id: 'craft_cyber_hoverbike',
    name: 'Assemble Neon Hoverbike',
    nameTh: 'ประกอบยานโฮเวอร์ไบค์นีออน (+70% Speed)',
    requiredCraftingLevel: 6,
    goldCost: 1_800,
    ingredients: [
      { itemId: 'cyber_crystal_ore', quantity: 5 },
      { itemId: 'hell_ore_chunk', quantity: 3 },
      { itemId: 'cyber_chip', quantity: 3 },
    ],
    outputItemId: 'mount_cyber_hoverbike',
    outputQuantity: 1,
    description: 'รับยานโฮเวอร์ไบค์ไซเบอร์พังก์ กด [R] ขึ้นขี่วิ่งไวสูงสุด +70%!',
  },
};
