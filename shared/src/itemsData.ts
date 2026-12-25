/**
 * Complete Item Catalog for RANDOMIZER ONLINE:
 *   - 8 Universal Consumables (usable by ALL classes — HP, SP, and Dual HP+SP recovery)
 *   - Strictly Class-Locked 9-Slot Equipment Sets for all 6 job lines (18 classes):
 *     NO character can equip gear belonging to another class line!
 */
import type { EquipSlot, ItemDef, ItemId, Modifiers, StarterJobId } from './types.js';

const CHAOS_DICE_COST = 100;

function eq(
  id: ItemId,
  name: string,
  nameTh: string,
  slot: EquipSlot,
  jobFamily: StarterJobId,
  buyPrice: number,
  bonus: Modifiers,
  description: string,
): ItemDef {
  return {
    id,
    name,
    nameTh,
    category: 'equipment',
    stackable: false,
    maxStack: 1,
    buyPrice,
    sellPrice: Math.max(40, Math.round(buyPrice * 0.42)),
    cooldownMs: 0,
    effect: {
      type: 'equip',
      slot,
      bonus,
      // Strictly locked to this single class family (Class 1 / 2 / 3 in the same line)
      jobs: [jobFamily],
    },
    description,
  };
}

export const ITEMS: Readonly<Record<ItemId, ItemDef>> = {
  // =========================================================================
  // UNIVERSAL CONSUMABLES (Usable by ALL classes!)
  // =========================================================================
  red_potion: {
    id: 'red_potion',
    name: 'Red Potion',
    nameTh: 'โพชั่นแดง (HP +60)',
    category: 'consumable',
    stackable: true,
    maxStack: 99,
    buyPrice: 20,
    sellPrice: 5,
    cooldownMs: 500,
    effect: { type: 'heal_hp', amount: 60 },
    description: 'ยาฟื้น HP พื้นฐาน ใช้ได้ทุกอาชีพ (+60 HP)',
  },
  hi_potion: {
    id: 'hi_potion',
    name: 'Crimson Elixir',
    nameTh: 'โพชั่นแดงใหญ่ (HP +220)',
    category: 'consumable',
    stackable: true,
    maxStack: 99,
    buyPrice: 75,
    sellPrice: 25,
    cooldownMs: 650,
    effect: { type: 'heal_hp', amount: 220 },
    description: 'ยาแดงเข้มข้น ฟื้นฟู HP 220 ทันที ใช้ได้ทุกอาชีพ',
  },
  mega_potion: {
    id: 'mega_potion',
    name: 'Hyper Nanogel',
    nameTh: 'นาโนเจลฟื้นพลัง (HP +600)',
    category: 'consumable',
    stackable: true,
    maxStack: 99,
    buyPrice: 180,
    sellPrice: 60,
    cooldownMs: 900,
    effect: { type: 'heal_hp', amount: 600 },
    description: 'เจลนาโนระดับสูงสำหรับสู้บอส ฟื้นฟู HP +600 ใช้ได้ทุกอาชีพ',
  },
  energy_drink: {
    id: 'energy_drink',
    name: 'Energy Drink',
    nameTh: 'เอเนอร์จี้ดริงก์ (SP +30)',
    category: 'consumable',
    stackable: true,
    maxStack: 99,
    buyPrice: 30,
    sellPrice: 8,
    cooldownMs: 500,
    effect: { type: 'heal_sp', amount: 30 },
    description: 'เครื่องดื่มนีออนฟื้น SP +30 ใช้ได้ทุกอาชีพ',
  },
  mana_serum: {
    id: 'mana_serum',
    name: 'Quantum Mana Serum',
    nameTh: 'เซรั่มมานาควอนตัม (SP +110)',
    category: 'consumable',
    stackable: true,
    maxStack: 99,
    buyPrice: 90,
    sellPrice: 30,
    cooldownMs: 650,
    effect: { type: 'heal_sp', amount: 110 },
    description: 'เซรั่มมานาความเข้มข้นสูง ฟื้น SP +110 ใช้ได้ทุกอาชีพ',
  },
  cyber_ramen: {
    id: 'cyber_ramen',
    name: 'Neon Cyber Ramen',
    nameTh: 'ราเมงไซเบอร์ (HP+180 / SP+80)',
    category: 'consumable',
    stackable: true,
    maxStack: 99,
    buyPrice: 110,
    sellPrice: 38,
    cooldownMs: 800,
    effect: { type: 'heal_both', hpAmount: 180, spAmount: 80 },
    description: 'ราเมงอุ่นๆ จากร้านในเมือง ฟื้นทั้ง HP +180 และ SP +80 ใช้ได้ทุกอาชีพ',
  },
  sakura_mochi: {
    id: 'sakura_mochi',
    name: 'Sakura Bento',
    nameTh: 'เบนโตะซากุระ (HP+450 / SP+200)',
    category: 'consumable',
    stackable: true,
    maxStack: 99,
    buyPrice: 240,
    sellPrice: 85,
    cooldownMs: 1_000,
    effect: { type: 'heal_both', hpAmount: 450, spAmount: 200 },
    description: 'ชุดอาหารซากุระสุดพรีเมียม ฟื้น HP +450 และ SP +200 ใช้ได้ทุกอาชีพ',
  },
  multiverse_elixir: {
    id: 'multiverse_elixir',
    name: 'Multiverse Ambrosia',
    nameTh: 'น้ำอมฤตพหุจักรวาล (HP+1200 / SP+500)',
    category: 'consumable',
    stackable: true,
    maxStack: 99,
    buyPrice: 450,
    sellPrice: 160,
    cooldownMs: 1_500,
    effect: { type: 'heal_both', hpAmount: 1_200, spAmount: 500 },
    description: 'น้ำอมฤตระดับตำนาน ฟื้น HP +1,200 และ SP +500 ทันที ใช้ได้ทุกอาชีพ',
  },

  // =========================================================================
  // ETC & SPECIAL
  // =========================================================================
  slime_core: {
    id: 'slime_core',
    name: 'Slime Core',
    nameTh: 'แกนสไลม์',
    category: 'etc',
    stackable: true,
    maxStack: 999,
    buyPrice: null,
    sellPrice: 12,
    cooldownMs: 0,
    effect: { type: 'none' },
    description: 'ไอเทมดรอปจากมอนสเตอร์ นำไปขายร้านค้าในเมืองเพื่อรับ Gold',
  },
  cyber_chip: {
    id: 'cyber_chip',
    name: 'Cyber Chip',
    nameTh: 'ไซเบอร์ชิป',
    category: 'etc',
    stackable: true,
    maxStack: 999,
    buyPrice: null,
    sellPrice: 35,
    cooldownMs: 0,
    effect: { type: 'none' },
    description: 'ชิปจักรกลมูลค่าสูง นำไปขายร้านค้าในเมืองเพื่อรับ Gold',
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
    description: `ใช้ร่วมกับ ${CHAOS_DICE_COST} Gold เพื่อทอยสุ่มพลัง Chaos Affix`,
  },

  // =========================================================================
  // HEARTWOOD GATHERING MATERIALS (Tradeable in Marketplace & used for Crafting)
  // =========================================================================
  oak_log: {
    id: 'oak_log',
    name: 'Heartwood Oak Log',
    nameTh: 'ไม้โอ๊คฮาร์ตวูด',
    category: 'etc',
    stackable: true,
    maxStack: 999,
    buyPrice: null,
    sellPrice: 18,
    cooldownMs: 0,
    effect: { type: 'none' },
    description: 'ได้จากการตัดต้นโอ๊ค ใช้คราฟต์ยา/อานม้า หรือลงขายในตลาดกลาง',
  },
  sakura_log: {
    id: 'sakura_log',
    name: 'Sakura Spirit Timber',
    nameTh: 'ไม้ซากุระวิญญาณ',
    category: 'etc',
    stackable: true,
    maxStack: 999,
    buyPrice: null,
    sellPrice: 36,
    cooldownMs: 0,
    effect: { type: 'none' },
    description: 'ไม้ศักดิ์สิทธิ์จากดินแดนซากุระ ใช้คราฟต์เบนโตะและสัตว์ขี่หมาป่าเงา',
  },
  iron_ore: {
    id: 'iron_ore',
    name: 'Raw Iron Ore',
    nameTh: 'แร่เหล็กกล้า',
    category: 'etc',
    stackable: true,
    maxStack: 999,
    buyPrice: null,
    sellPrice: 22,
    cooldownMs: 0,
    effect: { type: 'none' },
    description: 'ได้จากการขุดสายแร่เหล็ก ใช้คราฟต์เซรั่มมานา, Chaos Dice และสัตว์ขี่',
  },
  cyber_crystal_ore: {
    id: 'cyber_crystal_ore',
    name: 'Cyber Crystal',
    nameTh: 'ผลึกคริสตัลไซเบอร์',
    category: 'etc',
    stackable: true,
    maxStack: 999,
    buyPrice: null,
    sellPrice: 65,
    cooldownMs: 0,
    effect: { type: 'none' },
    description: 'แร่คริสตัลพลังงานสูงจากนครไซไฟ ใช้ประกอบโฮเวอร์ไบค์และน้ำอมฤต',
  },
  hell_ore_chunk: {
    id: 'hell_ore_chunk',
    name: 'Infernal Ore',
    nameTh: 'แร่โลกันตร์',
    category: 'etc',
    stackable: true,
    maxStack: 999,
    buyPrice: null,
    sellPrice: 85,
    cooldownMs: 0,
    effect: { type: 'none' },
    description: 'แร่เพลิงหายากจากนครปีศาจ มูลค่าสูงในตลาดกลาง',
  },
  moon_herb_leaf: {
    id: 'moon_herb_leaf',
    name: 'Moonlight Herb',
    nameTh: 'ใบสมุนไพรแสงจันทร์',
    category: 'etc',
    stackable: true,
    maxStack: 999,
    buyPrice: null,
    sellPrice: 16,
    cooldownMs: 0,
    effect: { type: 'none' },
    description: 'สมุนไพรสารพัดประโยชน์ ใช้ปรุงยาฟื้น HP/SP ทุกชนิดที่โต๊ะคราฟต์',
  },

  // =========================================================================
  // MOUNTS (Usable by ALL classes! Press [R] to mount/dismount)
  // =========================================================================
  mount_forest_steed: {
    id: 'mount_forest_steed',
    name: 'Heartwood Steed',
    nameTh: 'สัตว์ขี่: ม้าศึกป่ามรกต (+45% Speed)',
    category: 'special',
    stackable: false,
    maxStack: 1,
    buyPrice: 1_200,
    sellPrice: 400,
    cooldownMs: 0,
    effect: { type: 'mount', mountId: 'forest_steed' },
    description: 'กด [R] หรือคลิกใช้เพื่อขึ้นขี่ม้าศึกป่ามรกต เพิ่มความเร็วเดิน +45% ใช้ได้ทุกอาชีพ',
  },
  mount_shadow_wolf: {
    id: 'mount_shadow_wolf',
    name: 'Shadow Dire Wolf',
    nameTh: 'สัตว์ขี่: หมาป่าเงา (+55% Speed)',
    category: 'special',
    stackable: false,
    maxStack: 1,
    buyPrice: 2_800,
    sellPrice: 950,
    cooldownMs: 0,
    effect: { type: 'mount', mountId: 'shadow_wolf_mount' },
    description: 'กด [R] หรือคลิกใช้เพื่อขึ้นขี่หมาป่าเงา เพิ่มความเร็วเดิน +55% ใช้ได้ทุกอาชีพ',
  },
  mount_cyber_hoverbike: {
    id: 'mount_cyber_hoverbike',
    name: 'Neon Hoverbike',
    nameTh: 'สัตว์ขี่: โฮเวอร์ไบค์นีออน (+70% Speed)',
    category: 'special',
    stackable: false,
    maxStack: 1,
    buyPrice: 5_500,
    sellPrice: 1_800,
    cooldownMs: 0,
    effect: { type: 'mount', mountId: 'cyber_hoverbike' },
    description: 'กด [R] หรือคลิกใช้เพื่อขี่โฮเวอร์ไบค์นีออน ความเร็วสูงสุด +70% ใช้ได้ทุกอาชีพ!',
  },

  // =========================================================================
  // 1. ROOKIE BRAWLER / SUPER BRAWLER / HYPER NOVICE (`drifter` ONLY)
  // =========================================================================
  rift_dagger: eq('rift_dagger', 'Rift Edge', 'มีดรอยแยกนักเลง (มือขวา)', 'main_hand', 'drifter', 220, { atkFlat: 18, matkFlat: 18, expPct: 10 }, 'อาวุธมือขวาเฉพาะสายนักเลงฝึกหัด / Super Brawler'),
  brawler_knuckle: eq('brawler_knuckle', 'Street Knuckle', 'สนับมือเหล็ก (มือซ้าย)', 'off_hand', 'drifter', 280, { atkFlat: 15, defFlat: 6, critFlat: 5 }, 'อาวุธมือซ้ายเฉพาะสายนักเลงฝึกหัด เพิ่ม ATK และ CRIT'),
  brawler_bandana: eq('brawler_bandana', 'Rebel Bandana', 'ผ้าคาดหัวนักเลง (หมวก)', 'head', 'drifter', 200, { defFlat: 5, maxHpPct: 8, agi: 2 }, 'ผ้าคาดหัวเฉพาะสายนักเลงฝึกหัด'),
  brawler_jacket: eq('brawler_jacket', 'Street Rebel Jacket', 'แจ็กเก็ตนักเลง (เสื้อ)', 'body', 'drifter', 380, { defFlat: 10, maxHpPct: 12, str: 2, vit: 2 }, 'เสื้อแจ็กเก็ตเฉพาะสายนักเลงฝึกหัด / Super Brawler'),
  brawler_wraps: eq('brawler_wraps', 'Tape Hand Wraps', 'ผ้าพันมือนักสู้ (ถุงมือ)', 'gloves', 'drifter', 200, { atkFlat: 9, aspdPct: 5, str: 2 }, 'ผ้าพันมือเฉพาะสายนักเลงฝึกหัด'),
  brawler_jeans: eq('brawler_jeans', 'Armored Street Jeans', 'กางเกงยีนส์นักเลง (กางเกง)', 'legs', 'drifter', 220, { defFlat: 6, vit: 2, agi: 2 }, 'กางเกงเฉพาะสายนักเลงฝึกหัด'),
  brawler_sneakers: eq('brawler_sneakers', 'Turbo Sneakers', 'รองเท้าผ้าใบสตรีท (รองเท้า)', 'boots', 'drifter', 200, { defFlat: 4, agi: 3, aspdPct: 5 }, 'รองเท้าเฉพาะสายนักเลงฝึกหัด'),
  brawler_dogtag: eq('brawler_dogtag', 'Rift Dogtag', 'ป้ายห้อยคอนักเลง (ประดับ)', 'accessory', 'drifter', 300, { atkFlat: 10, matkFlat: 10, expPct: 10 }, 'ประดับเฉพาะสายนักเลง เพิ่ม EXP +10%'),
  brawler_charm: eq('brawler_charm', 'Lucky Street Dice', 'พวงกุญแจเต๋าโชคดี (ประดับ)', 'accessory', 'drifter', 320, { critFlat: 6, luk: 4, goldDropPct: 15 }, 'ประดับเฉพาะสายนักเลง เพิ่ม Gold Drop +15%'),

  // =========================================================================
  // 2. SAMURAI KNIGHT / RUNE KNIGHT / DRAGON KNIGHT (`samurai` ONLY)
  // =========================================================================
  ronin_blade: eq('ronin_blade', 'Ronin Katana', 'ดาบโรนิน (มือขวา)', 'main_hand', 'samurai', 240, { atkFlat: 22, vit: 2 }, 'ดาบคาตานะมือขวาเฉพาะสาย Samurai / Rune / Dragon Knight'),
  laser_katana: eq('laser_katana', 'Laser Katana', 'เลเซอร์คาตานะ (มือขวา)', 'main_hand', 'samurai', 650, { atkFlat: 42, aspdPct: 6, str: 3 }, 'ดาบพลาสมามือขวาขั้นสูง เฉพาะสาย Samurai Knight'),
  aegis_buckler: eq('aegis_buckler', 'Dragon Aegis Shield', 'โล่มังกรเอจิส (มือซ้าย)', 'off_hand', 'samurai', 380, { defFlat: 16, vit: 5, maxHpPct: 14 }, 'โล่หนักมือซ้ายเฉพาะสาย Samurai / Rune Knight'),
  samurai_wakizashi: eq('samurai_wakizashi', 'Crimson Wakizashi', 'ดาบสั้นซามูไร (มือซ้าย)', 'off_hand', 'samurai', 440, { atkFlat: 22, aspdPct: 7, critFlat: 5 }, 'ดาบคู่มือซ้ายเฉพาะสาย Samurai Knight'),
  iron_kabuto: eq('iron_kabuto', 'Iron Kabuto', 'หมวกคาบูโตะซามูไร (หมวก)', 'head', 'samurai', 280, { defFlat: 8, maxHpPct: 8, str: 3 }, 'หมวกเหล็กเฉพาะสาย Samurai Knight'),
  samurai_armor: eq('samurai_armor', 'Samurai Armor', 'เกราะซามูไรสีชาด (เสื้อ)', 'body', 'samurai', 500, { defFlat: 15, maxHpPct: 15, vit: 4 }, 'ชุดเกราะลำตัวเฉพาะสาย Samurai Knight'),
  power_gauntlets: eq('power_gauntlets', 'Dragon Gauntlets', 'ถุงมือเหล็กมังกร (ถุงมือ)', 'gloves', 'samurai', 260, { atkFlat: 12, defFlat: 5, str: 3 }, 'ถุงมือเกราะหนักเฉพาะสาย Samurai Knight'),
  ronin_hakama: eq('ronin_hakama', 'Ronin Hakama', 'กางเกงฮากามะเกราะ (กางเกง)', 'legs', 'samurai', 280, { defFlat: 9, vit: 3, maxHpPct: 8 }, 'กางเกงเกราะเฉพาะสาย Samurai Knight'),
  samurai_greaves: eq('samurai_greaves', 'Shogun War Boots', 'รองเท้าศึกโชกุน (รองเท้า)', 'boots', 'samurai', 260, { defFlat: 6, vit: 2, aspdPct: 6 }, 'รองเท้าศึกเฉพาะสาย Samurai Knight'),
  crimson_ring: eq('crimson_ring', 'Crimson Power Ring', 'แหวนโลหิตนักรบ (ประดับ)', 'accessory', 'samurai', 380, { atkFlat: 14, critFlat: 5, str: 3, lifestealPct: 3 }, 'แหวนประดับเฉพาะสาย Samurai Knight ดูดเลือด +3%'),
  samurai_crest: eq('samurai_crest', 'Bushido Clan Crest', 'ตราสัญลักษณ์บูชิโด (ประดับ)', 'accessory', 'samurai', 400, { defFlat: 8, maxHpPct: 10, atkPct: 6 }, 'ตราประจำตระกูลเฉพาะสาย Samurai Knight'),

  // =========================================================================
  // 3. CYBER MAGE / HIGH WIZARD / QUANTUM WARLOCK (`cybermage` ONLY)
  // =========================================================================
  apprentice_wand: eq('apprentice_wand', 'Holo Wand', 'คทาโฮโลแกรม (มือขวา)', 'main_hand', 'cybermage', 240, { matkFlat: 22, int: 3 }, 'คทาเวทมือขวาเฉพาะสาย Cyber Mage / Warlock'),
  plasma_staff: eq('plasma_staff', 'Plasma Staff', 'คทาพลาสมา (มือขวา)', 'main_hand', 'cybermage', 650, { matkFlat: 44, int: 4, castReductionPct: 10 }, 'คทาเวทขั้นสูงเฉพาะสาย Cyber Mage'),
  arcane_grimoire: eq('arcane_grimoire', 'Holo Grimoire', 'ตำราเวทควอนตัม (มือซ้าย)', 'off_hand', 'cybermage', 420, { matkFlat: 22, int: 5, maxSpPct: 14, castReductionPct: 10 }, 'ตำราเวทมือซ้ายเฉพาะสาย Cyber Mage'),
  mage_circlet: eq('mage_circlet', 'Quantum Circlet', 'มงกุฎเวทควอนตัม (หมวก)', 'head', 'cybermage', 280, { defFlat: 5, matkFlat: 10, int: 3, maxSpPct: 8 }, 'รัดเกล้าเวทเฉพาะสาย Cyber Mage'),
  cyber_cloak: eq('cyber_cloak', 'Cyber Cloak', 'ผ้าคลุมไซเบอร์เมจ (เสื้อ)', 'body', 'cybermage', 500, { defFlat: 9, matkFlat: 14, maxSpPct: 18 }, 'ผ้าคลุมเวทเฉพาะสาย Cyber Mage'),
  cyber_gloves: eq('cyber_gloves', 'Cyber Tact-Gloves', 'ถุงมือร่ายเวทไซเบอร์ (ถุงมือ)', 'gloves', 'cybermage', 280, { matkFlat: 12, dex: 3, castReductionPct: 10 }, 'ถุงมือลดเวลาร่ายเฉพาะสาย Cyber Mage'),
  mage_slacks: eq('mage_slacks', 'Arcane Weaver Pants', 'กางเกงผ้าเวทมนตร์ (กางเกง)', 'legs', 'cybermage', 260, { defFlat: 6, int: 3, maxSpPct: 10 }, 'กางเกงเวทเฉพาะสาย Cyber Mage'),
  mage_treads: eq('mage_treads', 'Aether Step Boots', 'รองเท้าเหยียบอากาศ (รองเท้า)', 'boots', 'cybermage', 260, { defFlat: 5, dex: 3, castReductionPct: 6 }, 'รองเท้าเวทเฉพาะสาย Cyber Mage'),
  cyber_amulet: eq('cyber_amulet', 'Quantum Amulet', 'สร้อยคอควอนตัม (ประดับ)', 'accessory', 'cybermage', 380, { matkFlat: 14, int: 4, dex: 3, expPct: 10 }, 'สร้อยคอเฉพาะสาย Cyber Mage'),
  cursed_talisman: eq('cursed_talisman', 'Cursed Talisman', 'ยันต์ต้องสาปมหาเวท (ประดับ)', 'accessory', 'cybermage', 450, { matkFlat: 20, critFlat: 5, matkPct: 8 }, 'ยันต์เสริมพลังเวทสูงสุดเฉพาะสาย Cyber Mage'),

  // =========================================================================
  // 4. NEON GUNNER / CYBER SNIPER / WINDHAWK (`gunner` ONLY)
  // =========================================================================
  arcade_pistol: eq('arcade_pistol', 'Arcade Pistol', 'ปืนอาร์เคด (มือขวา)', 'main_hand', 'gunner', 240, { atkFlat: 20, critFlat: 5, dex: 3 }, 'ปืนมือขวาเฉพาะสาย Neon Gunner / Sniper / Windhawk'),
  neon_blaster: eq('neon_blaster', 'Neon Blaster', 'ปืนเรลกันนีออน (มือขวา)', 'main_hand', 'gunner', 650, { atkFlat: 38, critFlat: 10, aspdPct: 6, dex: 3 }, 'ปืนเรลกันขั้นสูงเฉพาะสาย Neon Gunner'),
  gunner_submachine: eq('gunner_submachine', 'Off-Hand Pulse SMG', 'ปืนกลคู่มือซ้าย (มือซ้าย)', 'off_hand', 'gunner', 420, { atkFlat: 18, aspdPct: 10, critFlat: 6 }, 'ปืนคู่มือซ้ายเฉพาะสาย Neon Gunner'),
  neon_visor: eq('neon_visor', 'Neon Cyber Visor', 'แว่นเล็งนีออน (หมวก)', 'head', 'gunner', 300, { defFlat: 5, critFlat: 8, dex: 4 }, 'แว่นเล็งเป้าเฉพาะสาย Neon Gunner'),
  gunner_coat: eq('gunner_coat', 'Neon Trench Coat', 'โค้ทกันกระสุนนีออน (เสื้อ)', 'body', 'gunner', 480, { defFlat: 10, agi: 3, dex: 4, aspdPct: 5 }, 'เสื้อโค้ทเฉพาะสาย Neon Gunner'),
  gunner_bracers: eq('gunner_bracers', 'Recoil Stabilizers', 'ถุงมือลดแรงถีบ (ถุงมือ)', 'gloves', 'gunner', 260, { atkFlat: 11, dex: 3, critFlat: 5 }, 'ถุงมือยิงแม่นเฉพาะสาย Neon Gunner'),
  tech_greaves: eq('tech_greaves', 'Tech Greaves', 'กางเกงเกราะไซไฟ (กางเกง)', 'legs', 'gunner', 280, { defFlat: 7, agi: 4, dex: 2 }, 'กางเกงเกราะเฉพาะสาย Neon Gunner'),
  hover_boots: eq('hover_boots', 'Neon Hover Boots', 'รองเท้าโฮเวอร์นีออน (รองเท้า)', 'boots', 'gunner', 300, { defFlat: 5, agi: 4, aspdPct: 8 }, 'รองเท้าลอยตัวเฉพาะสาย Neon Gunner'),
  gunner_scope: eq('gunner_scope', 'Holo Sniper Scope', 'ลำกล้องเล็งโฮโลแกรม (ประดับ)', 'accessory', 'gunner', 380, { atkFlat: 12, critFlat: 10, dex: 4 }, 'ประดับเฉพาะสาย Neon Gunner เพิ่ม CRIT +10%'),
  gunner_battery: eq('gunner_battery', 'Overclock Cell', 'แบตเตอรี่โอเวอร์คล็อก (ประดับ)', 'accessory', 'gunner', 380, { aspdPct: 10, atkPct: 6, agi: 3 }, 'ประดับเฉพาะสาย Neon Gunner ยิงไวสุดขีด'),

  // =========================================================================
  // 5. SHADOW THIEF / ASSASSIN CROSS / GUILLOTINE CROSS (`assassin` ONLY)
  // =========================================================================
  shadow_katar: eq('shadow_katar', 'Shadow Katar', 'กาตาร์เงา (มือขวา)', 'main_hand', 'assassin', 240, { atkFlat: 21, critFlat: 7, agi: 3 }, 'กาตาร์มือขวาเฉพาะสาย Shadow Thief / Assassin Cross'),
  night_blade: eq('night_blade', 'Guillotine Fang', 'คมเขี้ยวกิโยติน (มือขวา)', 'main_hand', 'assassin', 650, { atkFlat: 40, critFlat: 12, aspdPct: 8, agi: 4 }, 'อาวุธสังหารขั้นสูงเฉพาะสาย Assassin'),
  shadow_wakizashi: eq('shadow_wakizashi', 'Twin Shadow Blade', 'มีดเงาคู่มือซ้าย (มือซ้าย)', 'off_hand', 'assassin', 420, { atkFlat: 20, aspdPct: 9, critFlat: 8 }, 'มีดคู่มือซ้ายเฉพาะสาย Shadow Thief / Assassin'),
  assassin_hood: eq('assassin_hood', 'Phantom Cowl', 'ฮู้ดเงาสังหาร (หมวก)', 'head', 'assassin', 280, { defFlat: 5, agi: 4, luk: 4, critFlat: 5 }, 'ฮู้ดนินจาเฉพาะสาย Assassin'),
  assassin_garb: eq('assassin_garb', 'Nightlord Suit', 'ชุดรัดรูปจ้าวเงา (เสื้อ)', 'body', 'assassin', 480, { defFlat: 10, agi: 5, critFlat: 6, aspdPct: 5 }, 'ชุดนินจาเฉพาะสาย Assassin'),
  assassin_claws: eq('assassin_claws', 'Venom Grip Gloves', 'ถุงมือกรงเล็บพิษ (ถุงมือ)', 'gloves', 'assassin', 260, { atkFlat: 12, critFlat: 6, lifestealPct: 2 }, 'ถุงมือเฉพาะสาย Assassin'),
  assassin_leggings: eq('assassin_leggings', 'Shadow Stride Pants', 'กางเกงก้าวเงา (กางเกง)', 'legs', 'assassin', 260, { defFlat: 7, agi: 4, luk: 3 }, 'กางเกงเฉพาะสาย Assassin'),
  wind_boots: eq('wind_boots', 'Windstep Boots', 'รองเท้าสายลมเงา (รองเท้า)', 'boots', 'assassin', 280, { defFlat: 5, agi: 5, aspdPct: 8 }, 'รองเท้าเฉพาะสาย Assassin'),
  assassin_fang: eq('assassin_fang', 'Venom Fang Pendant', 'จี้เขี้ยวพิษ (ประดับ)', 'accessory', 'assassin', 380, { atkFlat: 14, critFlat: 8, lifestealPct: 3 }, 'ประดับเฉพาะสาย Assassin ดูดเลือด +3%'),
  assassin_signet: eq('assassin_signet', 'Shadow Guild Ring', 'แหวนสมาคมมือสังหาร (ประดับ)', 'accessory', 'assassin', 380, { agi: 5, luk: 5, aspdPct: 8 }, 'ประดับเฉพาะสาย Assassin'),

  // =========================================================================
  // 6. CYBER ACOLYTE / HIGH PRIEST / ARCH BISHOP (`acolyte` ONLY)
  // =========================================================================
  holy_mace: eq('holy_mace', 'Seraph Mace', 'คทาแสงศักดิ์สิทธิ์ (มือขวา)', 'main_hand', 'acolyte', 240, { matkFlat: 21, int: 3, vit: 2 }, 'คทาแสงมือขวาเฉพาะสาย Cyber Acolyte / Arch Bishop'),
  seraph_staff: eq('seraph_staff', 'Archangel Scepter', 'คทาอัครทูตสวรรค์ (มือขวา)', 'main_hand', 'acolyte', 650, { matkFlat: 42, int: 5, vit: 4, castReductionPct: 10 }, 'คทาศักดิ์สิทธิ์ขั้นสูงเฉพาะสาย Acolyte / Priest'),
  holy_censer: eq('holy_censer', 'Sacred Relic Shield', 'โล่แสงศักดิ์สิทธิ์ (มือซ้าย)', 'off_hand', 'acolyte', 400, { defFlat: 12, matkFlat: 16, vit: 4, maxSpPct: 14 }, 'อุปกรณ์มือซ้ายเฉพาะสาย Cyber Acolyte / Arch Bishop'),
  acolyte_mitre: eq('acolyte_mitre', 'Halo Mitre', 'หมวกสังฆราชแสงทอง (หมวก)', 'head', 'acolyte', 280, { defFlat: 6, int: 4, vit: 3, maxSpPct: 10 }, 'หมวกนักบวชเฉพาะสาย Acolyte'),
  acolyte_robe: eq('acolyte_robe', 'Seraphim Vestment', 'ชุดคลุมเทวทูต (เสื้อ)', 'body', 'acolyte', 480, { defFlat: 12, matkFlat: 12, maxHpPct: 12, maxSpPct: 15 }, 'ชุดคลุมนักบวชเฉพาะสาย Acolyte'),
  acolyte_mitts: eq('acolyte_mitts', 'Blessing Mitts', 'ถุงมืออวยพร (ถุงมือ)', 'gloves', 'acolyte', 260, { matkFlat: 11, int: 3, castReductionPct: 8 }, 'ถุงมือเฉพาะสาย Acolyte'),
  acolyte_trousers: eq('acolyte_trousers', 'Sanctuary Leggings', 'กางเกงวิหารศักดิ์สิทธิ์ (กางเกง)', 'legs', 'acolyte', 260, { defFlat: 8, vit: 4, maxHpPct: 8 }, 'กางเกงเฉพาะสาย Acolyte'),
  acolyte_sandals: eq('acolyte_sandals', 'Pilgrim Sandals', 'รองเท้านักบุญ (รองเท้า)', 'boots', 'acolyte', 260, { defFlat: 5, vit: 3, int: 3, castReductionPct: 6 }, 'รองเท้าเฉพาะสาย Acolyte'),
  holy_rosary: eq('holy_rosary', 'Sacred Rosary', 'สายประคำศักดิ์สิทธิ์ (ประดับ)', 'accessory', 'acolyte', 380, { matkFlat: 14, int: 4, vit: 4, maxSpPct: 12 }, 'ประดับเฉพาะสาย Acolyte'),
  angel_feather: eq('angel_feather', 'Seraph Feather Brooch', 'เข็มกลัดขนนกนางฟ้า (ประดับ)', 'accessory', 'acolyte', 380, { defFlat: 8, maxHpPct: 12, castReductionPct: 10 }, 'ประดับเฉพาะสาย Acolyte'),
};

/** Helper: returns all equippable ItemIds belonging to a specific starter job family. */
export function getClassEquipmentIds(jobFamily: StarterJobId): ItemId[] {
  const result: ItemId[] = [];
  for (const [id, def] of Object.entries(ITEMS)) {
    if (def.effect.type === 'equip' && def.effect.jobs.includes(jobFamily)) {
      result.push(id as ItemId);
    }
  }
  return result;
}
