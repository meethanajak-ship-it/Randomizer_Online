/**
 * Complete 100-Monster Multiverse Compendium for RANDOMIZER ONLINE.
 * 5 Themed Realms × 20 Completely Unique Monsters per Map (ZERO duplicates across maps):
 *   1. Emerald Fantasy Kingdom (`rift_nexus_01`)       — LV.1..38  (Fantasy)
 *   2. Sakura Samurai Shrine (`cyber_shrine_02`)       — LV.12..45 (Samurai & Yokai)
 *   3. Neon Sci-Fi Metropolis (`scifi_citadel_03`)     — LV.22..52 (Sci-Fi & Cyberpunk)
 *   4. Crimson Demon Abyss (`demon_abyss_04`)          — LV.34..62 (Demon & Infernal)
 *   5. 8-Bit Retro Glitch Realm (`retro_arcade_05`)    — LV.44..72 (Retro 8-Bit Arcade)
 */
import type {
  DropEntry,
  MonsterDef,
  MonsterId,
  MonsterSpriteArchetype,
  MonsterTier,
} from './types.js';

interface CompactMonsterSpec {
  readonly id: MonsterId;
  readonly name: string;
  readonly nameTh: string;
  readonly theme: string;
  readonly tier: MonsterTier;
  readonly spriteArchetype: MonsterSpriteArchetype;
  readonly level: number;
  readonly palette: { primary: string; secondary: string; accent: string };
  readonly aoeSkillName?: string;
  readonly aoeSkillNameTh?: string;
  readonly aoeRadius?: number;
}

function buildDrops(level: number, tier: MonsterTier, theme: string): readonly DropEntry[] {
  const isSciFi = theme.includes('ไซไฟ') || theme.includes('ไซเบอร์') || theme.includes('เรโทร');
  const etcItem = isSciFi ? 'cyber_chip' : 'slime_core';

  if (tier === 'boss') {
    return [
      { itemId: 'chaos_dice', chance: 1.0, rare: false, minQty: 3, maxQty: 6 },
      { itemId: level >= 50 ? 'plasma_staff' : 'laser_katana', chance: 0.45, rare: true, minQty: 1, maxQty: 1 },
      { itemId: level >= 55 ? 'cursed_talisman' : 'samurai_armor', chance: 0.45, rare: true, minQty: 1, maxQty: 1 },
      { itemId: 'red_potion', chance: 1.0, rare: false, minQty: 4, maxQty: 8 },
    ];
  }

  if (tier === 'miniboss') {
    return [
      { itemId: 'chaos_dice', chance: 0.75, rare: false, minQty: 1, maxQty: 3 },
      { itemId: isSciFi ? 'neon_blaster' : 'cursed_talisman', chance: 0.25, rare: true, minQty: 1, maxQty: 1 },
      { itemId: isSciFi ? 'cyber_cloak' : 'samurai_armor', chance: 0.2, rare: true, minQty: 1, maxQty: 1 },
      { itemId: 'red_potion', chance: 0.85, rare: false, minQty: 2, maxQty: 5 },
    ];
  }

  const rareGear: DropEntry =
    level >= 35
      ? { itemId: isSciFi ? 'plasma_staff' : 'laser_katana', chance: 0.025, rare: true, minQty: 1, maxQty: 1 }
      : level >= 18
        ? { itemId: isSciFi ? 'cyber_cloak' : 'samurai_armor', chance: 0.02, rare: true, minQty: 1, maxQty: 1 }
        : { itemId: 'energy_drink', chance: 0.14, rare: false, minQty: 1, maxQty: 1 };

  return [
    { itemId: etcItem, chance: 0.45, rare: false, minQty: 1, maxQty: 2 },
    { itemId: 'red_potion', chance: 0.18, rare: false, minQty: 1, maxQty: 2 },
    rareGear,
    { itemId: 'chaos_dice', chance: Math.min(0.12, 0.008 + level * 0.0018), rare: true, minQty: 1, maxQty: 1 },
  ];
}

function makeMonster(spec: CompactMonsterSpec): MonsterDef {
  const lv = spec.level;
  const isBoss = spec.tier === 'boss';
  const isMini = spec.tier === 'miniboss';
  const isPassive = spec.tier === 'passive';

  const maxHp = isBoss
    ? Math.round(7_500 + lv * lv * 14)
    : isMini
      ? Math.round(1_600 + lv * lv * 7.5)
      : Math.round(45 + lv * 24 + lv * lv * 1.85);

  const atkBase = isBoss
    ? Math.round(35 + lv * 3.8)
    : isMini
      ? Math.round(22 + lv * 2.8)
      : Math.round(4 + lv * 1.85);

  const def = Math.round((isBoss ? 18 : isMini ? 10 : 1) + lv * (isBoss ? 0.9 : 0.65));
  const mdef = Math.round((isBoss ? 16 : isMini ? 8 : 1) + lv * 0.55);

  return {
    id: spec.id,
    name: spec.name,
    nameTh: spec.nameTh,
    theme: spec.theme,
    tier: spec.tier,
    spriteArchetype: spec.spriteArchetype,
    level: lv,
    maxHp,
    atkMin: Math.max(3, Math.round(atkBase * 0.85)),
    atkMax: Math.max(6, Math.round(atkBase * 1.2)),
    def,
    mdef,
    hit: Math.round(10 + lv * 2.2),
    flee: Math.round(2 + lv * 0.9),
    aspd: isBoss ? 158 : isMini ? 154 : isPassive ? 142 : 156,
    moveSpeed: isBoss ? 2.9 : isMini ? 2.6 : isPassive ? 1.9 : 3.2,
    aggroRange: isPassive ? 0 : isBoss ? 9.5 : isMini ? 8.5 : 7.0,
    chaseRange: isBoss ? 20 : isMini ? 17 : 13,
    attackRange: isBoss ? 3.1 : isMini ? 2.5 : 1.7,
    baseExp: isBoss
      ? Math.round(1_200 + lv * 180)
      : isMini
        ? Math.round(380 + lv * 65)
        : Math.round(10 + lv * 14 + lv * lv * 0.35),
    jobExp: isBoss
      ? Math.round(900 + lv * 130)
      : isMini
        ? Math.round(280 + lv * 48)
        : Math.round(7 + lv * 10 + lv * lv * 0.25),
    goldMin: isBoss ? lv * 38 : isMini ? lv * 16 : Math.max(2, Math.round(lv * 2.6)),
    goldMax: isBoss ? lv * 65 : isMini ? lv * 28 : Math.max(6, Math.round(lv * 5.2)),
    drops: buildDrops(lv, spec.tier, spec.theme),
    respawnMs: isBoss ? 300_000 : isMini ? 180_000 : 10_000 + Math.min(12_000, lv * 200),
    aoeSkillName: spec.aoeSkillName,
    aoeSkillNameTh: spec.aoeSkillNameTh,
    aoeRadius: spec.aoeRadius,
    size: isBoss ? 2.95 : isMini ? 2.4 : Math.min(1.75, 1.0 + lv * 0.014),
    palette: spec.palette,
  };
}

const ALL_SPECS: readonly CompactMonsterSpec[] = [
  // =========================================================================
  // MAP 1: EMERALD FANTASY KINGDOM (rift_nexus_01) — 20 Unique Fantasy Types
  // =========================================================================
  { id: 'forest_slime', name: 'Forest Slime', nameTh: 'สไลม์ป่ามรกต', theme: 'แฟนตาซี', tier: 'passive', spriteArchetype: 'slime', level: 1, palette: { primary: '#4ade80', secondary: '#166534', accent: '#ffffff' } },
  { id: 'meadow_rabbit', name: 'Horned Lunatic', nameTh: 'กระต่ายเขาทุ่งหญ้า', theme: 'แฟนตาซี', tier: 'passive', spriteArchetype: 'wolf', level: 2, palette: { primary: '#f8fafc', secondary: '#cbd5e1', accent: '#f472b6' } },
  { id: 'moss_mushroom', name: 'Spore Cap', nameTh: 'เห็ดสปอร์วิเศษ', theme: 'แฟนตาซี', tier: 'passive', spriteArchetype: 'slime', level: 3, palette: { primary: '#f97316', secondary: '#fef3c7', accent: '#ffffff' } },
  { id: 'goblin_mage', name: 'Arcane Goblin', nameTh: 'ก็อบลินจอมเวท', theme: 'แฟนตาซี', tier: 'passive', spriteArchetype: 'goblin', level: 4, palette: { primary: '#65a30d', secondary: '#4c1d95', accent: '#fde047' } },
  { id: 'pixie_wisp', name: 'Emerald Pixie', nameTh: 'ภูตแสงมรกต', theme: 'แฟนตาซี', tier: 'passive', spriteArchetype: 'fairy', level: 5, palette: { primary: '#34d399', secondary: '#065f46', accent: '#fef08a' } },
  { id: 'wild_boar', name: 'Tusk Boar', nameTh: 'หมูป่าเขี้ยวเหล็ก', theme: 'แฟนตาซี', tier: 'passive', spriteArchetype: 'wolf', level: 6, palette: { primary: '#92400e', secondary: '#451a03', accent: '#fde68a' } },
  { id: 'thorn_treant', name: 'Thorn Treant', nameTh: 'ภูตไม้หนาม', theme: 'แฟนตาซี', tier: 'passive', spriteArchetype: 'golem', level: 8, palette: { primary: '#78350f', secondary: '#15803d', accent: '#a3e635' } },
  { id: 'dire_wolf', name: 'Timber Dire Wolf', nameTh: 'หมาป่าเขี้ยวเงิน', theme: 'แฟนตาซี', tier: 'aggressive', spriteArchetype: 'wolf', level: 9, palette: { primary: '#94a3b8', secondary: '#334155', accent: '#38bdf8' } },
  { id: 'bandit_archer', name: 'Forest Bandit', nameTh: 'โจรป่าธนูเงิน', theme: 'แฟนตาซี', tier: 'aggressive', spriteArchetype: 'goblin', level: 10, palette: { primary: '#b45309', secondary: '#1c1917', accent: '#fbbf24' } },
  { id: 'stone_gargoyle', name: 'Ruin Gargoyle', nameTh: 'การ์กอยล์ซากวิหาร', theme: 'แฟนตาซี', tier: 'aggressive', spriteArchetype: 'dragon', level: 11, palette: { primary: '#64748b', secondary: '#1e293b', accent: '#38f6ff' } },
  { id: 'skeleton_swordsman', name: 'Bone Knight', nameTh: 'อัศวินโครงกระดูก', theme: 'แฟนตาซี', tier: 'aggressive', spriteArchetype: 'skeleton', level: 12, palette: { primary: '#e2e8f0', secondary: '#334155', accent: '#ef4444' } },
  { id: 'orc_warrior', name: 'Orc Berserker', nameTh: 'ออร์คนักรบคลั่ง', theme: 'แฟนตาซี', tier: 'aggressive', spriteArchetype: 'knight', level: 13, palette: { primary: '#16a34a', secondary: '#451a03', accent: '#fb923c' } },
  { id: 'harpie_scout', name: 'Sky Harpy', nameTh: 'ฮาร์ปีเวหา', theme: 'แฟนตาซี', tier: 'aggressive', spriteArchetype: 'fairy', level: 14, palette: { primary: '#38bdf8', secondary: '#1e3a8a', accent: '#fde047' } },
  { id: 'dark_elf_ranger', name: 'Dark Elf Blade', nameTh: 'ดาร์กเอลฟ์นักล่า', theme: 'แฟนตาซี', tier: 'aggressive', spriteArchetype: 'knight', level: 15, palette: { primary: '#6d28d9', secondary: '#0f172a', accent: '#e879f9' } },
  { id: 'crystal_elemental', name: 'Mana Elemental', nameTh: 'ภูตผลึกมานา', theme: 'แฟนตาซี', tier: 'aggressive', spriteArchetype: 'golem', level: 16, palette: { primary: '#06b6d4', secondary: '#164e63', accent: '#ffffff' } },
  { id: 'minotaur_brute', name: 'Minotaur Crusher', nameTh: 'มิโนทอร์ขวานยักษ์', theme: 'แฟนตาซี', tier: 'aggressive', spriteArchetype: 'oni', level: 17, palette: { primary: '#7c2d12', secondary: '#27272a', accent: '#fbbf24' } },
  { id: 'wyvern_hatchling', name: 'Emerald Wyvern', nameTh: 'ไวเวิร์นมรกต', theme: 'แฟนตาซี', tier: 'aggressive', spriteArchetype: 'dragon', level: 18, palette: { primary: '#059669', secondary: '#064e3b', accent: '#fde047' } },
  { id: 'forest_golem_king', name: 'Ancient Moss Titan', nameTh: 'ราชันย์โกเล็มโบราณ', theme: 'แฟนตาซี', tier: 'miniboss', spriteArchetype: 'golem', level: 20, palette: { primary: '#4d7c0f', secondary: '#292524', accent: '#34d399' }, aoeSkillName: 'Earthshatter Quake', aoeSkillNameTh: 'แผ่นดินไหวโกเล็มโบราณ', aoeRadius: 4.4 },
  { id: 'lich_lord', name: 'Arch Lich Valen', nameTh: 'มหาจอมเวทลิช', theme: 'แฟนตาซี', tier: 'miniboss', spriteArchetype: 'skeleton', level: 24, palette: { primary: '#7e22ce', secondary: '#09090b', accent: '#38f6ff' }, aoeSkillName: 'Soul Frost Nova', aoeSkillNameTh: 'คลื่นเยือกแข็งแห่งวิญญาณ', aoeRadius: 4.6 },
  { id: 'elder_dragon', name: 'Rift Elder Dragon', nameTh: 'มังกรบรรพกาลแห่งรอยแยก', theme: 'แฟนตาซี', tier: 'boss', spriteArchetype: 'dragon', level: 32, palette: { primary: '#b91c1c', secondary: '#450a0a', accent: '#fbbf24' }, aoeSkillName: 'Rift Dragon Breath', aoeSkillNameTh: 'ลมหายใจมังกรแยกมิติ', aoeRadius: 5.5 },

  // =========================================================================
  // MAP 2: SAKURA SAMURAI SHRINE (cyber_shrine_02) — 20 Unique Samurai/Yokai
  // =========================================================================
  { id: 'paper_shikigami', name: 'Paper Shikigami', nameTh: 'ยันต์กระดาษชิคิงามิ', theme: 'ซามูไร', tier: 'passive', spriteArchetype: 'fairy', level: 12, palette: { primary: '#fef3c7', secondary: '#dc2626', accent: '#fbbf24' } },
  { id: 'lantern_yokai', name: 'Chochin Obake', nameTh: 'ปีศาจโคมไฟกระดาษ', theme: 'ซามูไร', tier: 'passive', spriteArchetype: 'yokai', level: 13, palette: { primary: '#f97316', secondary: '#7c2d12', accent: '#fef08a' } },
  { id: 'tanuki_rogue', name: 'Tanuki Trickster', nameTh: 'ทานูกิจอมซน', theme: 'ซามูไร', tier: 'passive', spriteArchetype: 'wolf', level: 14, palette: { primary: '#a16207', secondary: '#422006', accent: '#4ade80' } },
  { id: 'bamboo_spirit', name: 'Bamboo Kodama', nameTh: 'ภูตไผ่ศักดิ์สิทธิ์', theme: 'ซามูไร', tier: 'passive', spriteArchetype: 'slime', level: 15, palette: { primary: '#22c55e', secondary: '#14532d', accent: '#f9a8d4' } },
  { id: 'umbrella_kasa', name: 'Karakasa Yokai', nameTh: 'ผีร่มตาเดียว', theme: 'ซามูไร', tier: 'aggressive', spriteArchetype: 'yokai', level: 16, palette: { primary: '#e11d48', secondary: '#4c0519', accent: '#fde047' } },
  { id: 'kitsune_initiate', name: 'Sakura Kitsune', nameTh: 'จิ้งจอกซากุระ', theme: 'ซามูไร', tier: 'aggressive', spriteArchetype: 'wolf', level: 17, palette: { primary: '#fbcfe8', secondary: '#be185d', accent: '#fde047' } },
  { id: 'ashigaru_spearman', name: 'Cursed Ashigaru', nameTh: 'พลหอกซามูไรต้องสาป', theme: 'ซามูไร', tier: 'aggressive', spriteArchetype: 'samurai', level: 18, palette: { primary: '#475569', secondary: '#0f172a', accent: '#f43f5e' } },
  { id: 'shadow_shinobi', name: 'Night Shinobi', nameTh: 'นินจาเงาซากุระ', theme: 'ซามูไร', tier: 'aggressive', spriteArchetype: 'samurai', level: 19, palette: { primary: '#312e81', secondary: '#09090b', accent: '#a855f7' } },
  { id: 'cursed_doll', name: 'Shrine Kokeshi', nameTh: 'ตุ๊กตาศาลเจ้าต้องสาป', theme: 'ซามูไร', tier: 'aggressive', spriteArchetype: 'yokai', level: 20, palette: { primary: '#ec4899', secondary: '#1e1b4b', accent: '#ffffff' } },
  { id: 'kappa_brawler', name: 'River Kappa', nameTh: 'กัปปะจอมพลัง', theme: 'ซามูไร', tier: 'aggressive', spriteArchetype: 'goblin', level: 21, palette: { primary: '#10b981', secondary: '#064e3b', accent: '#38bdf8' } },
  { id: 'ronin_ghost', name: 'Tengu Ronin', nameTh: 'โรนินเท็งงุ', theme: 'ซามูไร', tier: 'aggressive', spriteArchetype: 'tengu', level: 22, palette: { primary: '#991b1b', secondary: '#18181b', accent: '#f9a8d4' } },
  { id: 'crimson_kabuto', name: 'Crimson Kabuto', nameTh: 'นักรบเกราะแดง', theme: 'ซามูไร', tier: 'aggressive', spriteArchetype: 'samurai', level: 23, palette: { primary: '#dc2626', secondary: '#27272a', accent: '#fbbf24' } },
  { id: 'komainu_guardian', name: 'Stone Komainu', nameTh: 'สิงโตหินเฝ้าศาลเจ้า', theme: 'ซามูไร', tier: 'aggressive', spriteArchetype: 'golem', level: 24, palette: { primary: '#94a3b8', secondary: '#334155', accent: '#34d399' } },
  { id: 'yuki_onna', name: 'Frost Yuki-Onna', nameTh: 'ปีศาจหิมะยูกิอนนะ', theme: 'ซามูไร', tier: 'aggressive', spriteArchetype: 'fairy', level: 25, palette: { primary: '#bae6fd', secondary: '#0369a1', accent: '#ffffff' } },
  { id: 'blade_dancer_spirit', name: 'Sakura Blade Spirit', nameTh: 'วิญญาณดาบซากุระ', theme: 'ซามูไร', tier: 'aggressive', spriteArchetype: 'samurai', level: 26, palette: { primary: '#f472b6', secondary: '#500724', accent: '#fef08a' } },
  { id: 'tengu_warlord', name: 'Storm Tengu', nameTh: 'ขุนศึกเท็งงุวายุ', theme: 'ซามูไร', tier: 'aggressive', spriteArchetype: 'tengu', level: 27, palette: { primary: '#b91c1c', secondary: '#0f172a', accent: '#38f6ff' } },
  { id: 'nine_tail_phantom', name: 'Nine-Tail Fox', nameTh: 'จิ้งจอกเก้าหางมายา', theme: 'ซามูไร', tier: 'aggressive', spriteArchetype: 'wolf', level: 28, palette: { primary: '#f59e0b', secondary: '#7c2d12', accent: '#fef08a' } },
  { id: 'oni_overlord', name: 'Oni Overlord', nameTh: 'จอมอสูรโอนิ', theme: 'ซามูไร', tier: 'miniboss', spriteArchetype: 'oni', level: 30, palette: { primary: '#c2252b', secondary: '#2b1b1b', accent: '#f5c542' }, aoeSkillName: 'Oni Calamity Slam', aoeSkillNameTh: 'คลื่นอสูรทลายศาลเจ้า', aoeRadius: 4.5 },
  { id: 'shrine_dragon_spirit', name: 'Sakura Ryu', nameTh: 'มังกรเทพซากุระ', theme: 'ซามูไร', tier: 'miniboss', spriteArchetype: 'dragon', level: 35, palette: { primary: '#ec4899', secondary: '#4c1d95', accent: '#fde047' }, aoeSkillName: 'Blossom Tempest', aoeSkillNameTh: 'พายุกลีบซากุระมังกร', aoeRadius: 4.8 },
  { id: 'shogun_mecha', name: 'Shogun Kurogane', nameTh: 'มหาโชกุนคุโรกาเนะ', theme: 'ซามูไร', tier: 'boss', spriteArchetype: 'oni', level: 42, palette: { primary: '#f59e0b', secondary: '#18181b', accent: '#ef4444' }, aoeSkillName: 'Shogun Iaido Nova', aoeSkillNameTh: 'ดาบมหาโชกุนผ่าปฐพี', aoeRadius: 5.6 },

  // =========================================================================
  // MAP 3: NEON SCI-FI METROPOLIS (scifi_citadel_03) — 20 Unique Sci-Fi Types
  // =========================================================================
  { id: 'nano_beetle', name: 'Nano Beetle', nameTh: 'ด้วงนาโนบอท', theme: 'ไซไฟ', tier: 'passive', spriteArchetype: 'slime', level: 22, palette: { primary: '#22d3ee', secondary: '#164e63', accent: '#fde047' } },
  { id: 'security_probe', name: 'Security Probe', nameTh: 'โพรบตรวจการณ์', theme: 'ไซไฟ', tier: 'passive', spriteArchetype: 'drone', level: 23, palette: { primary: '#94a3b8', secondary: '#0f172a', accent: '#38f6ff' } },
  { id: 'neon_drone', name: 'Neon Drone', nameTh: 'โดรนนีออน', theme: 'ไซเบอร์พังก์', tier: 'aggressive', spriteArchetype: 'drone', level: 24, palette: { primary: '#06b6d4', secondary: '#1e1b4b', accent: '#f43f5e' } },
  { id: 'holo_panther', name: 'Holo Panther', nameTh: 'เสือดำโฮโลแกรม', theme: 'ไซเบอร์พังก์', tier: 'aggressive', spriteArchetype: 'wolf', level: 25, palette: { primary: '#a855f7', secondary: '#1e1b4b', accent: '#38f6ff' } },
  { id: 'laser_turret', name: 'Auto Turret MK-IV', nameTh: 'ป้อมปืนเลเซอร์อัตโนมัติ', theme: 'ไซไฟ', tier: 'aggressive', spriteArchetype: 'drone', level: 26, palette: { primary: '#475569', secondary: '#0f172a', accent: '#f97316' } },
  { id: 'mecha_wolf', name: 'Mecha Wolf', nameTh: 'หมาป่าจักรกล', theme: 'ไซไฟ', tier: 'aggressive', spriteArchetype: 'wolf', level: 27, palette: { primary: '#8a93a6', secondary: '#3a3f4b', accent: '#ff4d4d' } },
  { id: 'cyber_punk_raider', name: 'Neon Street Raider', nameTh: 'นักซิ่งไซเบอร์พังก์', theme: 'ไซเบอร์พังก์', tier: 'aggressive', spriteArchetype: 'cyborg', level: 28, palette: { primary: '#ec4899', secondary: '#18181b', accent: '#22d3ee' } },
  { id: 'plasma_android', name: 'Plasma Android', nameTh: 'แอนดรอยด์พลาสมา', theme: 'ไซไฟ', tier: 'aggressive', spriteArchetype: 'cyborg', level: 29, palette: { primary: '#38bdf8', secondary: '#0c4a6e', accent: '#fef08a' } },
  { id: 'chrome_assassin', name: 'Chrome Blade Bot', nameTh: 'หุ่นสังหารโครเมียม', theme: 'ไซเบอร์พังก์', tier: 'aggressive', spriteArchetype: 'cyborg', level: 30, palette: { primary: '#cbd5e1', secondary: '#1e293b', accent: '#e879f9' } },
  { id: 'ion_crawler', name: 'Ion Spider Tank', nameTh: 'รถถังแมงมุมไอออน', theme: 'ไซไฟ', tier: 'aggressive', spriteArchetype: 'mech', level: 31, palette: { primary: '#0284c7', secondary: '#0f172a', accent: '#a3e635' } },
  { id: 'exo_trooper', name: 'Exo-Suit Trooper', nameTh: 'ทหารเกราะเอ็กโซ', theme: 'ไซไฟ', tier: 'aggressive', spriteArchetype: 'mech', level: 32, palette: { primary: '#3b82f6', secondary: '#172554', accent: '#fbbf24' } },
  { id: 'railgun_sniper_bot', name: 'Railgun Recon', nameTh: 'หุ่นสไนเปอร์เรลกัน', theme: 'ไซเบอร์พังก์', tier: 'aggressive', spriteArchetype: 'cyborg', level: 33, palette: { primary: '#14b8a6', secondary: '#134e4a', accent: '#fde047' } },
  { id: 'quantum_wraith', name: 'Quantum AI Wraith', nameTh: 'วิญญาณเอไอควอนตัม', theme: 'ไซไฟ', tier: 'aggressive', spriteArchetype: 'fairy', level: 34, palette: { primary: '#818cf8', secondary: '#1e1b4b', accent: '#38f6ff' } },
  { id: 'grav_sentinel', name: 'Gravity Sentinel', nameTh: 'หุ่นผู้คุมแรงโน้มถ่วง', theme: 'ไซไฟ', tier: 'aggressive', spriteArchetype: 'drone', level: 35, palette: { primary: '#6366f1', secondary: '#0f172a', accent: '#f472b6' } },
  { id: 'hyper_mantis_mech', name: 'Hyper Mantis Mech', nameTh: 'หุ่นตั๊กแตนใบมีดแสง', theme: 'ไซเบอร์พังก์', tier: 'aggressive', spriteArchetype: 'mech', level: 36, palette: { primary: '#10b981', secondary: '#09090b', accent: '#34d399' } },
  { id: 'reactor_juggernaut', name: 'Fusion Juggernaut', nameTh: 'ยักษ์เตาปฏิกรณ์นิวเคลียร์', theme: 'ไซไฟ', tier: 'aggressive', spriteArchetype: 'golem', level: 37, palette: { primary: '#f97316', secondary: '#1c1917', accent: '#38f6ff' } },
  { id: 'aegis_interceptor', name: 'Aegis Interceptor', nameTh: 'ยานสกัดกั้นเอจิส', theme: 'ไซไฟ', tier: 'aggressive', spriteArchetype: 'valkyrie', level: 38, palette: { primary: '#0ea5e9', secondary: '#0f172a', accent: '#ffffff' } },
  { id: 'cyber_valkyrie', name: 'Cyber Valkyrie', nameTh: 'วัลคีรีไซเบอร์', theme: 'ไซเบอร์พังก์', tier: 'miniboss', spriteArchetype: 'valkyrie', level: 40, palette: { primary: '#7c3aed', secondary: '#0f172a', accent: '#38f6ff' }, aoeSkillName: 'Neon Valkyrie Dive', aoeSkillNameTh: 'หอกแสงวัลคีรีไซเบอร์', aoeRadius: 4.8 },
  { id: 'star_golem', name: 'Astral Mecha Golem', nameTh: 'โกเล็มจักรกลดารา', theme: 'ไซไฟ', tier: 'miniboss', spriteArchetype: 'golem', level: 44, palette: { primary: '#0284c7', secondary: '#1e293b', accent: '#fde047' }, aoeSkillName: 'Orbital Gravity Crush', aoeSkillNameTh: 'แรงโน้มถ่วงอวกาศบดขยี้', aoeRadius: 5.0 },
  { id: 'omega_mech', name: 'OMEGA TITAN-09', nameTh: 'โอเมก้า ไททัน-09', theme: 'ไซไฟ', tier: 'boss', spriteArchetype: 'mech', level: 50, palette: { primary: '#06b6d4', secondary: '#09090b', accent: '#f43f5e' }, aoeSkillName: 'Orbital Annihilation', aoeSkillNameTh: 'ปืนใหญ่ดาวเทียมล้างเมือง', aoeRadius: 5.8 },

  // =========================================================================
  // MAP 4: CRIMSON DEMON ABYSS (demon_abyss_04) — 20 Unique Demon Types
  // =========================================================================
  { id: 'imp_scout', name: 'Abyss Imp', nameTh: 'อิมป์สอดแนม', theme: 'ปีศาจ', tier: 'passive', spriteArchetype: 'imp', level: 34, palette: { primary: '#dc2626', secondary: '#450a0a', accent: '#fde047' } },
  { id: 'ash_crawler', name: 'Cinder Ghoul', nameTh: 'กูลเถ้าถ่านอเวจี', theme: 'ปีศาจ', tier: 'passive', spriteArchetype: 'skeleton', level: 35, palette: { primary: '#57534e', secondary: '#1c1917', accent: '#f97316' } },
  { id: 'hellhound', name: 'Hellhound', nameTh: 'สุนัขโลกันตร์', theme: 'ปีศาจ', tier: 'aggressive', spriteArchetype: 'wolf', level: 36, palette: { primary: '#991b1b', secondary: '#18181b', accent: '#fb923c' } },
  { id: 'brimstone_bat', name: 'Brimstone Bat', nameTh: 'ค้างคาวกำมะถัน', theme: 'ปีศาจ', tier: 'aggressive', spriteArchetype: 'fairy', level: 37, palette: { primary: '#7f1d1d', secondary: '#09090b', accent: '#ef4444' } },
  { id: 'crimson_cultist', name: 'Blood Cultist', nameTh: 'สาวกลัทธิโลหิต', theme: 'ปีศาจ', tier: 'aggressive', spriteArchetype: 'goblin', level: 38, palette: { primary: '#be123c', secondary: '#1f2937', accent: '#fda4af' } },
  { id: 'magma_slime', name: 'Magma Ooze', nameTh: 'สไลม์ลาวาเดือด', theme: 'ปีศาจ', tier: 'aggressive', spriteArchetype: 'slime', level: 39, palette: { primary: '#ea580c', secondary: '#7c2d12', accent: '#fef08a' } },
  { id: 'succubus_charm', name: 'Night Succubus', nameTh: 'ซัคคิวบัสราตรี', theme: 'ปีศาจ', tier: 'aggressive', spriteArchetype: 'valkyrie', level: 40, palette: { primary: '#db2777', secondary: '#1e1b4b', accent: '#f43f5e' } },
  { id: 'bone_reaper', name: 'Soul Reaper', nameTh: 'ยมทูตเคียววิญญาณ', theme: 'ปีศาจ', tier: 'aggressive', spriteArchetype: 'skeleton', level: 41, palette: { primary: '#27272a', secondary: '#09090b', accent: '#a855f7' } },
  { id: 'inferno_hound', name: 'Inferno Fang', nameTh: 'หมาป่าเพลิงนรก', theme: 'ปีศาจ', tier: 'aggressive', spriteArchetype: 'wolf', level: 42, palette: { primary: '#f97316', secondary: '#431407', accent: '#fde047' } },
  { id: 'obsidian_gargoyle', name: 'Obsidian Gargoyle', nameTh: 'การ์กอยล์ออบซิเดียน', theme: 'ปีศาจ', tier: 'aggressive', spriteArchetype: 'dragon', level: 43, palette: { primary: '#3f3f46', secondary: '#09090b', accent: '#f43f5e' } },
  { id: 'blood_knight', name: 'Abyss Blood Knight', nameTh: 'อัศวินโลหิตต้องสาป', theme: 'ปีศาจ', tier: 'aggressive', spriteArchetype: 'knight', level: 44, palette: { primary: '#9f1239', secondary: '#09090b', accent: '#fbbf24' } },
  { id: 'abyss_warlock', name: 'Demon Warlock', nameTh: 'จอมเวทปีศาจมืด', theme: 'ปีศาจ', tier: 'aggressive', spriteArchetype: 'imp', level: 45, palette: { primary: '#581c87', secondary: '#09090b', accent: '#f43f5e' } },
  { id: 'hellfire_elemental', name: 'Hellfire Titan', nameTh: 'ภูตเพลิงโลกันตร์', theme: 'ปีศาจ', tier: 'aggressive', spriteArchetype: 'golem', level: 46, palette: { primary: '#ef4444', secondary: '#450a0a', accent: '#fde047' } },
  { id: 'chaos_behemoth', name: 'Abyss Behemoth', nameTh: 'อสูรเบฮีมอธนรก', theme: 'ปีศาจ', tier: 'aggressive', spriteArchetype: 'oni', level: 47, palette: { primary: '#7f1d1d', secondary: '#18181b', accent: '#f97316' } },
  { id: 'cerberus_alpha', name: 'Alpha Cerberus', nameTh: 'เซอร์เบอรัสจ่าฝูง', theme: 'ปีศาจ', tier: 'aggressive', spriteArchetype: 'wolf', level: 48, palette: { primary: '#b91c1c', secondary: '#09090b', accent: '#fde047' } },
  { id: 'dread_inquisitor', name: 'Dread Executioner', nameTh: 'เพชฌฆาตอเวจี', theme: 'ปีศาจ', tier: 'aggressive', spriteArchetype: 'knight', level: 49, palette: { primary: '#4c0519', secondary: '#09090b', accent: '#fb7185' } },
  { id: 'fallen_seraph', name: 'Fallen Seraph', nameTh: 'เทวทูตตกสวรรค์', theme: 'ปีศาจ', tier: 'aggressive', spriteArchetype: 'valkyrie', level: 50, palette: { primary: '#18181b', secondary: '#4c1d95', accent: '#f43f5e' } },
  { id: 'balrog_warden', name: 'Balrog Gatekeeper', nameTh: 'บัลร็อกผู้เฝ้าประตูนรก', theme: 'ปีศาจ', tier: 'miniboss', spriteArchetype: 'demon', level: 53, palette: { primary: '#b91c1c', secondary: '#18181b', accent: '#fb923c' }, aoeSkillName: 'Hellfire Cataclysm', aoeSkillNameTh: 'เพลิงอเวจีล้างผลาญ', aoeRadius: 5.0 },
  { id: 'arch_succubus', name: 'Queen Lilith', nameTh: 'ราชินีปีศาจลิลิธ', theme: 'ปีศาจ', tier: 'miniboss', spriteArchetype: 'valkyrie', level: 56, palette: { primary: '#be185d', secondary: '#09090b', accent: '#e879f9' }, aoeSkillName: 'Crimson Nightmare', aoeSkillNameTh: 'ฝันร้ายโลหิตสีชาด', aoeRadius: 5.2 },
  { id: 'abyss_demon_lord', name: 'Demon Lord Baphomet', nameTh: 'จอมมารบาโฟเม็ตแห่งอเวจี', theme: 'ปีศาจ', tier: 'boss', spriteArchetype: 'demon', level: 62, palette: { primary: '#7f1d1d', secondary: '#09090b', accent: '#fde047' }, aoeSkillName: 'Abyssal Doomsday', aoeSkillNameTh: 'วันพิพากษาแห่งจอมมาร', aoeRadius: 6.0 },

  // =========================================================================
  // MAP 5: 8-BIT RETRO GLITCH REALM (retro_arcade_05) — 20 Unique Retro Types
  // =========================================================================
  { id: 'pixel_slime', name: 'Pixel Slime', nameTh: 'พิกเซลสไลม์ 8-บิต', theme: 'เรโทร', tier: 'passive', spriteArchetype: 'slime', level: 44, palette: { primary: '#5fe36b', secondary: '#2a8f3a', accent: '#ffffff' } },
  { id: 'bit_bat', name: '8-Bit Chiptune Bat', nameTh: 'ค้างคาว 8-บิต', theme: 'เรโทร', tier: 'passive', spriteArchetype: 'fairy', level: 45, palette: { primary: '#a855f7', secondary: '#3b0764', accent: '#38f6ff' } },
  { id: 'voxel_crab', name: 'Voxel Arcade Crab', nameTh: 'ปูว็อกเซลอาร์เคด', theme: 'เรโทร', tier: 'aggressive', spriteArchetype: 'slime', level: 46, palette: { primary: '#f43f5e', secondary: '#881337', accent: '#fde047' } },
  { id: 'coin_goblin', name: 'Bonus Coin Imp', nameTh: 'ก็อบลินเหรียญโบนัส', theme: 'เรโทร', tier: 'aggressive', spriteArchetype: 'goblin', level: 47, palette: { primary: '#facc15', secondary: '#854d0e', accent: '#ffffff' } },
  { id: 'tetris_cube', name: 'Block Crusher', nameTh: 'บล็อกเตตริสมีชีวิต', theme: 'เรโทร', tier: 'aggressive', spriteArchetype: 'golem', level: 48, palette: { primary: '#38bdf8', secondary: '#1d4ed8', accent: '#fde047' } },
  { id: 'arcade_ghost', name: 'Blinky Phantom', nameTh: 'ผีอาร์เคดเขาวงกต', theme: 'เรโทร', tier: 'aggressive', spriteArchetype: 'yokai', level: 49, palette: { primary: '#ef4444', secondary: '#1e1b4b', accent: '#ffffff' } },
  { id: 'chip_knight', name: '16-Bit Paladin', nameTh: 'อัศวิน 16-บิต', theme: 'เรโทร', tier: 'aggressive', spriteArchetype: 'knight', level: 50, palette: { primary: '#3b82f6', secondary: '#1e3a8a', accent: '#facc15' } },
  { id: 'glitch_mimic', name: 'Arcade Mimic', nameTh: 'หีบกลิตช์อาร์เคด', theme: 'เรโทร', tier: 'aggressive', spriteArchetype: 'mimic', level: 51, palette: { primary: '#d946ef', secondary: '#312e81', accent: '#fde047' } },
  { id: 'sprite_wizard', name: 'Pixel Archmage', nameTh: 'จอมเวทพิกเซล', theme: 'เรโทร', tier: 'aggressive', spriteArchetype: 'goblin', level: 52, palette: { primary: '#6366f1', secondary: '#1e1b4b', accent: '#38f6ff' } },
  { id: 'byte_serpent', name: 'Snake Byte', nameTh: 'งูไบต์เรโทร', theme: 'เรโทร', tier: 'aggressive', spriteArchetype: 'dragon', level: 53, palette: { primary: '#22c55e', secondary: '#052e16', accent: '#a3e635' } },
  { id: 'neon_invader', name: 'Space Invader X', nameTh: 'เอเลี่ยนอินเวเดอร์', theme: 'เรโทร', tier: 'aggressive', spriteArchetype: 'drone', level: 54, palette: { primary: '#e879f9', secondary: '#4a044e', accent: '#38f6ff' } },
  { id: 'cartridge_golem', name: 'Cartridge Golem', nameTh: 'โกเล็มตลับเกมยักษ์', theme: 'เรโทร', tier: 'aggressive', spriteArchetype: 'golem', level: 55, palette: { primary: '#94a3b8', secondary: '#334155', accent: '#ef4444' } },
  { id: 'joystick_mech', name: 'Arcade Cabinet Bot', nameTh: 'หุ่นตู้เกมอาร์เคด', theme: 'เรโทร', tier: 'aggressive', spriteArchetype: 'mech', level: 56, palette: { primary: '#f97316', secondary: '#18181b', accent: '#38f6ff' } },
  { id: 'scanline_phantom', name: 'CRT Scanline Ghost', nameTh: 'ภูตจอตู้ CRT', theme: 'เรโทร', tier: 'aggressive', spriteArchetype: 'skeleton', level: 57, palette: { primary: '#22d3ee', secondary: '#09090b', accent: '#f472b6' } },
  { id: 'boss_rush_clone', name: 'Glitch Boss Clone', nameTh: 'ร่างโคลนบอสกลิตช์', theme: 'เรโทร', tier: 'aggressive', spriteArchetype: 'oni', level: 58, palette: { primary: '#a855f7', secondary: '#09090b', accent: '#a3e635' } },
  { id: 'corrupted_hero', name: 'MissingNo Knight', nameTh: 'อัศวินไฟล์เสีย', theme: 'เรโทร', tier: 'aggressive', spriteArchetype: 'knight', level: 59, palette: { primary: '#f43f5e', secondary: '#09090b', accent: '#38f6ff' } },
  { id: 'hyper_pixel_dragon', name: 'Voxel Wyrm', nameTh: 'มังกรว็อกเซลเรืองแสง', theme: 'เรโทร', tier: 'aggressive', spriteArchetype: 'dragon', level: 60, palette: { primary: '#06b6d4', secondary: '#312e81', accent: '#fde047' } },
  { id: 'glitch_hydra', name: 'Glitch Hydra 99', nameTh: 'ไฮดร้ากลิตช์ 99', theme: 'เรโทร', tier: 'miniboss', spriteArchetype: 'dragon', level: 64, palette: { primary: '#d946ef', secondary: '#09090b', accent: '#38f6ff' }, aoeSkillName: 'Buffer Overflow', aoeSkillNameTh: 'คลื่นกลิตช์ล้นระบบ', aoeRadius: 5.2 },
  { id: 'arcade_overlord', name: 'High-Score Warden', nameTh: 'ผู้พิทักษ์สถิติสูงสุด', theme: 'เรโทร', tier: 'miniboss', spriteArchetype: 'mech', level: 68, palette: { primary: '#f59e0b', secondary: '#1e1b4b', accent: '#38f6ff' }, aoeSkillName: 'Game Over Laser', aoeSkillNameTh: 'เลเซอร์เกมโอเวอร์', aoeRadius: 5.4 },
  { id: 'chaos_emperor', name: '8-Bit Chaos Emperor', nameTh: 'จักรพรรดิเคออส 8-บิต', theme: 'เรโทร', tier: 'boss', spriteArchetype: 'emperor', level: 72, palette: { primary: '#a855f7', secondary: '#09090b', accent: '#38f6ff' }, aoeSkillName: 'Pixel Singularity', aoeSkillNameTh: 'หลุมดำ 8-บิตกลืนพหุจักรวาล', aoeRadius: 6.2 },
];

const monstersMap = {} as Record<MonsterId, MonsterDef>;
for (const spec of ALL_SPECS) {
  monstersMap[spec.id] = makeMonster(spec);
}

export const MONSTERS: Readonly<Record<MonsterId, MonsterDef>> = monstersMap;
