/**
 * Pure game formulas for RANDOMIZER ONLINE.
 *
 * Every random function receives an injectable `Rng` so the server stays the
 * single source of randomness (and so formulas are deterministic in tests).
 * The client may use non-random helpers for UI previews only; the server
 * result is always authoritative.
 */
import {
  AFFIXES,
  AFFIX_TIER_WEIGHTS,
  BOSS_AOE_DAMAGE_MULTIPLIER,
  CHAOS_RESIST_DAMAGE_FACTOR,
  CRIT_DAMAGE_MULTIPLIER,
  FIELD_EVENTS,
  ITEMS,
  JOBS,
  JOB_SKILLS,
  JOB_SKILL_TREE,
  MAX_ASPD,
  MAX_BASE_LEVEL,
  MAX_HIT_CHANCE,
  MAX_JOB_LEVEL,
  MAX_SKILL_LEVEL,
  MAX_STAT,
  MAX_UPGRADE_LEVEL,
  MIN_HIT_CHANCE,
  MONSTERS,
  MUTATIONS,
  PARTY_EXP_BONUS_PER_MEMBER,
  SKILL_TREE_NODES,
  UPGRADE_SAFE_LEVEL,
} from './gameData.js';
import {
  AFFIX_IDS,
  AFFIX_TIERS,
  FIELD_EVENT_IDS,
  MODIFIER_KEYS,
  MUTATION_TYPES,
} from './types.js';
import type {
  AffixTier,
  ChaosAffix,
  DamageKind,
  DerivedStats,
  EquipSlot,
  FieldEventId,
  FieldModifiers,
  ItemId,
  JobId,
  MonsterDef,
  MonsterId,
  MonsterResist,
  Modifiers,
  MutationType,
  SkillId,
  SkillLevels,
  SkillTreeNodeId,
  StatKey,
  Stats,
  Vec2,
} from './types.js';

/** Returns a float in [0, 1). */
export type Rng = () => number;

// ---------------------------------------------------------------------------
// Generic helpers
// ---------------------------------------------------------------------------

export function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

export function distance2D(a: Vec2, b: Vec2): number {
  return Math.hypot(a.x - b.x, a.z - b.z);
}

/** Inclusive integer in [min, max]. */
export function randomInt(min: number, max: number, rng: Rng): number {
  const lo = Math.ceil(Math.min(min, max));
  const hi = Math.floor(Math.max(min, max));
  return lo + Math.floor(rng() * (hi - lo + 1));
}

export function randomFloat(min: number, max: number, rng: Rng): number {
  return min + rng() * (max - min);
}

export function chance(probability: number, rng: Rng): boolean {
  return rng() < probability;
}

export interface Weighted<T> {
  readonly value: T;
  readonly weight: number;
}

/** Picks one entry proportionally to its weight. Throws on empty/zero tables. */
export function weightedPick<T>(entries: readonly Weighted<T>[], rng: Rng): T {
  let total = 0;
  for (const entry of entries) {
    if (entry.weight > 0) total += entry.weight;
  }
  if (total <= 0) {
    throw new Error('weightedPick: table has no positive weights');
  }
  let roll = rng() * total;
  let fallback: T | undefined;
  for (const entry of entries) {
    if (entry.weight <= 0) continue;
    fallback = entry.value;
    roll -= entry.weight;
    if (roll < 0) return entry.value;
  }
  // Floating point edge case: return the last positive-weight entry.
  if (fallback === undefined) {
    throw new Error('weightedPick: unreachable');
  }
  return fallback;
}

export function pickOne<T>(list: readonly T[], rng: Rng): T {
  const item = list[Math.floor(rng() * list.length)];
  if (item === undefined) {
    throw new Error('pickOne: empty list');
  }
  return item;
}

// ---------------------------------------------------------------------------
// Progression (Base / Job level, status points)
// ---------------------------------------------------------------------------

/** EXP needed to go from `level` to `level + 1`. Returns 0 at max level. */
export function baseExpToNext(level: number): number {
  if (level >= MAX_BASE_LEVEL) return 0;
  return Math.floor(20 * Math.pow(level, 1.9) + 30);
}

/** Job EXP needed to go from `level` to `level + 1`. Returns 0 at max level. */
export function jobExpToNext(level: number): number {
  if (level >= MAX_JOB_LEVEL) return 0;
  return Math.floor(15 * Math.pow(level, 1.85) + 20);
}

/** Status points granted when reaching `newLevel`. */
export function statPointsForLevel(newLevel: number): number {
  return Math.floor(newLevel / 5) + 3;
}

/** Status points required to raise a stat from `current` to `current + 1` (RO style). */
export function statRaiseCost(current: number): number {
  return Math.floor((current - 1) / 10) + 2;
}

/** Total cost to raise a stat by `amount`. Returns null if it would exceed MAX_STAT. */
export function statRaiseTotalCost(current: number, amount: number): number | null {
  if (!Number.isInteger(amount) || amount < 1 || current + amount > MAX_STAT) return null;
  let total = 0;
  for (let value = current; value < current + amount; value += 1) {
    total += statRaiseCost(value);
  }
  return total;
}

export interface ExpGainResult {
  level: number;
  exp: number;
  levelsGained: number;
}

/** Applies gained EXP, rolling over multiple level-ups. Excess EXP at max level is dropped. */
export function applyExpGain(
  level: number,
  exp: number,
  gained: number,
  toNext: (level: number) => number,
  maxLevel: number,
): ExpGainResult {
  let currentLevel = level;
  let currentExp = exp + Math.max(0, Math.floor(gained));
  let levelsGained = 0;
  while (currentLevel < maxLevel) {
    const need = toNext(currentLevel);
    if (need <= 0 || currentExp < need) break;
    currentExp -= need;
    currentLevel += 1;
    levelsGained += 1;
  }
  if (currentLevel >= maxLevel) currentExp = 0;
  return { level: currentLevel, exp: currentExp, levelsGained };
}

// ---------------------------------------------------------------------------
// Modifiers & derived stats
// ---------------------------------------------------------------------------

/** Sums multiple modifier sets key-by-key. */
export function mergeModifiers(...sets: readonly Modifiers[]): Modifiers {
  const result: Modifiers = {};
  for (const set of sets) {
    for (const key of MODIFIER_KEYS) {
      const value = set[key];
      if (value !== undefined && value !== 0) {
        result[key] = (result[key] ?? 0) + value;
      }
    }
  }
  return result;
}

export interface EquippedItemInput {
  readonly itemId: ItemId;
  readonly upgradeLevel: number;
}

/** Bonus modifiers granted solely by an item's upgrade level (+1..+10). */
export function upgradeBonusForSlot(slot: EquipSlot, upgradeLevel: number): Modifiers {
  const lv = clamp(Math.floor(upgradeLevel), 0, MAX_UPGRADE_LEVEL);
  if (lv <= 0) return {};
  switch (slot) {
    case 'main_hand':
      return { atkFlat: lv * 6, matkFlat: lv * 6 };
    case 'off_hand':
      return { atkFlat: lv * 3, matkFlat: lv * 3, defFlat: lv * 3 };
    case 'head':
    case 'body':
    case 'legs':
      return { defFlat: lv * 3, maxHpPct: lv * 2 };
    case 'gloves':
      return { atkFlat: lv * 2, matkFlat: lv * 2, critFlat: lv };
    case 'boots':
      return { defFlat: lv * 2, agi: lv, aspdPct: lv };
    case 'accessory':
      return { atkFlat: lv * 2, matkFlat: lv * 2, critFlat: lv };
  }
}

/** True if `job` (or its starter family) is allowed to equip an item. */
export function canJobEquip(job: JobId, allowedJobs: readonly JobId[]): boolean {
  return allowedJobs.includes(job) || allowedJobs.includes(JOBS[job].family);
}

/** True if `job` has unlocked `skillId` (including inherited lower-tier skills). */
export function canJobUseSkill(job: JobId, skillId: SkillId): boolean {
  return JOB_SKILLS[job].includes(skillId);
}

/** Returns the 3 Skill Tree nodes belonging to `job`'s class line. */
export function getSkillTreeForJob(job: JobId): readonly SkillTreeNodeId[] {
  return JOB_SKILL_TREE[JOBS[job].family];
}

/** Collects base + upgrade equip bonuses for the given equipped items. */
export function equipmentModifiers(
  equipped: readonly (ItemId | EquippedItemInput)[],
  job: JobId,
): Modifiers {
  const sets: Modifiers[] = [];
  for (const entry of equipped) {
    const itemId = typeof entry === 'string' ? entry : entry.itemId;
    const upgradeLevel = typeof entry === 'string' ? 0 : entry.upgradeLevel;
    const effect = ITEMS[itemId].effect;
    if (effect.type === 'equip' && canJobEquip(job, effect.jobs)) {
      sets.push(effect.bonus);
      if (upgradeLevel > 0) {
        sets.push(upgradeBonusForSlot(effect.slot, upgradeLevel));
      }
    }
  }
  return mergeModifiers(...sets);
}

const UPGRADE_RATES: readonly number[] = [
  1.0, // +0 -> +1
  1.0, // +1 -> +2
  1.0, // +2 -> +3
  1.0, // +3 -> +4 (Safe Zone)
  0.8, // +4 -> +5
  0.65, // +5 -> +6
  0.5, // +6 -> +7
  0.35, // +7 -> +8
  0.25, // +8 -> +9
  0.15, // +9 -> +10
];

/** Success probability in [0, 1] for upgrading from `currentLevel` to `currentLevel + 1`. */
export function upgradeSuccessRate(currentLevel: number): number {
  const lv = Math.floor(currentLevel);
  if (lv < 0 || lv >= MAX_UPGRADE_LEVEL) return 0;
  return UPGRADE_RATES[lv] ?? 0;
}

/** Gold required to attempt an upgrade from `currentLevel` to `currentLevel + 1`. */
export function upgradeGoldCost(currentLevel: number): number {
  const lv = clamp(Math.floor(currentLevel), 0, MAX_UPGRADE_LEVEL - 1);
  return (lv + 1) * 150;
}

/**
 * Authoritative equipment upgrade roll (+0..+10).
 * +0..+3 (resulting +1..+4) is 100% safe.
 * On failure at +4 or higher, downgrades by -1 (items never break).
 */
export function rollUpgrade(
  currentLevel: number,
  rng: Rng,
): { success: boolean; newLevel: number } {
  const lv = clamp(Math.floor(currentLevel), 0, MAX_UPGRADE_LEVEL);
  if (lv >= MAX_UPGRADE_LEVEL) {
    return { success: false, newLevel: MAX_UPGRADE_LEVEL };
  }
  const rate = upgradeSuccessRate(lv);
  if (chance(rate, rng)) {
    return { success: true, newLevel: lv + 1 };
  }
  const newLevel = lv >= UPGRADE_SAFE_LEVEL ? Math.max(0, lv - 1) : lv;
  return { success: false, newLevel };
}

export function aspdToDelayMs(aspd: number): number {
  return (200 - clamp(aspd, 0, MAX_ASPD)) * 20;
}

export function delayMsToAspd(delayMs: number): number {
  return 200 - delayMs / 20;
}

/** Raw ASPD from job base + AGI/DEX (before % bonuses). */
export function computeBaseAspd(baseAspd: number, agi: number, dex: number): number {
  const reduction = clamp((agi * 4 + dex) / 1000, 0, 0.9);
  return clamp(200 - (200 - baseAspd) * (1 - reduction), 0, MAX_ASPD);
}

export function getSkillNodeLevel(
  nodeId: SkillTreeNodeId,
  skillLevels: SkillLevels | undefined,
): number {
  const def = SKILL_TREE_NODES[nodeId];
  const raw = skillLevels?.[nodeId];
  if (typeof raw !== 'number' || !Number.isFinite(raw)) {
    return def.baseLevel;
  }
  return clamp(Math.floor(raw), def.baseLevel, def.maxLevel);
}

export function getActiveSkillLevel(job: JobId, skillLevels: SkillLevels | undefined): number {
  const activeNodeId = getSkillTreeForJob(job).find(
    (nodeId) => SKILL_TREE_NODES[nodeId].kind === 'active',
  );
  if (!activeNodeId) return 1;
  return getSkillNodeLevel(activeNodeId, skillLevels);
}

/** Scales an active skill's damage or heal multiplier by its Skill Tree level (LV.1..5). */
export function skillPowerMultiplierForLevel(baseMultiplier: number, level: number): number {
  const lv = clamp(Math.floor(level), 1, MAX_SKILL_LEVEL);
  return baseMultiplier * (1 + (lv - 1) * 0.18);
}

/** Scales an active skill's cooldown down by 6% per level above LV.1. */
export function skillCooldownForLevel(baseCooldownMs: number, level: number): number {
  const lv = clamp(Math.floor(level), 1, MAX_SKILL_LEVEL);
  return Math.max(500, Math.round(baseCooldownMs * (1 - (lv - 1) * 0.06)));
}

/** Collects passive modifiers from the job's Skill Tree nodes. */
export function skillTreeModifiers(
  job: JobId,
  skillLevels: SkillLevels | undefined,
): Modifiers {
  const sets: Modifiers[] = [];
  for (const nodeId of getSkillTreeForJob(job)) {
    const def = SKILL_TREE_NODES[nodeId];
    if (def.kind !== 'passive') continue;
    const lv = getSkillNodeLevel(nodeId, skillLevels);
    if (lv <= 0) continue;
    const scaled: Modifiers = {};
    for (const key of MODIFIER_KEYS) {
      const val = def.perLevelBonus[key];
      if (val !== undefined && val !== 0) {
        scaled[key] = val * lv;
      }
    }
    sets.push(scaled);
  }
  return mergeModifiers(...sets);
}

export interface DerivedStatsInput {
  job: JobId;
  stats: Stats;
  baseLevel: number;
  affix: ChaosAffix | null;
  equipped: readonly (ItemId | EquippedItemInput)[];
  fieldEvent: FieldEventId | null;
  skillLevels?: SkillLevels;
}

export function computeDerivedStats(input: DerivedStatsInput): DerivedStats {
  const jobDef = JOBS[input.job];
  const field: FieldModifiers | null = input.fieldEvent
    ? FIELD_EVENTS[input.fieldEvent].modifiers
    : null;
  const mods = mergeModifiers(
    input.affix ? input.affix.modifiers : {},
    equipmentModifiers(input.equipped, input.job),
    skillTreeModifiers(input.job, input.skillLevels),
  );
  const m = (key: keyof Modifiers): number => mods[key] ?? 0;

  const stat = (key: StatKey): number => Math.max(1, input.stats[key] + m(key));
  const effectiveStats: Stats = {
    str: stat('str'),
    agi: stat('agi'),
    vit: stat('vit'),
    int: stat('int'),
    dex: stat('dex'),
    luk: stat('luk'),
  };
  const { str, agi, vit, int, dex, luk } = effectiveStats;
  const lv = input.baseLevel;

  const maxHp = Math.max(
    1,
    Math.floor((35 + lv * 8 * jobDef.hpFactor) * (1 + vit / 100) * (1 + m('maxHpPct') / 100)),
  );
  const maxSp = Math.max(
    1,
    Math.floor((10 + lv * 2 * jobDef.spFactor) * (1 + int / 100) * (1 + m('maxSpPct') / 100)),
  );

  const primary = jobDef.ranged && jobDef.attackKind === 'physical' ? dex : str;
  const secondary = jobDef.ranged && jobDef.attackKind === 'physical' ? str : dex;
  const atkRaw =
    primary +
    Math.floor(primary / 10) ** 2 +
    Math.floor(secondary / 5) +
    Math.floor(luk / 5) +
    Math.floor(lv / 4) +
    m('atkFlat');
  const atk = Math.max(1, Math.floor(atkRaw * (1 + m('atkPct') / 100)));

  const matkRaw = int + Math.floor(int / 7) ** 2 + Math.floor(dex / 5) + Math.floor(lv / 4) + m('matkFlat');
  const matk = Math.max(1, Math.floor(matkRaw * (1 + m('matkPct') / 100)));

  const def = Math.max(0, Math.floor(vit / 2) + m('defFlat'));
  const mdef = Math.max(0, Math.floor(int / 2) + Math.floor(vit / 5));
  const hit = lv + dex;
  const flee = lv + agi;
  const crit = clamp(1 + luk * 0.3 + m('critFlat') + (field?.critBonus ?? 0), 0, 100);

  const rawAspd = computeBaseAspd(jobDef.baseAspd, agi, dex);
  const fieldDelay = field?.playerAttackDelayMultiplier ?? 1;
  const delayMs = Math.max(
    aspdToDelayMs(MAX_ASPD),
    (aspdToDelayMs(rawAspd) / (1 + Math.max(-50, m('aspdPct')) / 100)) * fieldDelay,
  );
  const aspd = Math.round(delayMsToAspd(delayMs) * 10) / 10;

  const castTimeMultiplier = clamp(
    (1 - dex / 150) * (1 - m('castReductionPct') / 100) * (field?.castTimeMultiplier ?? 1),
    0,
    1,
  );

  return {
    effectiveStats,
    maxHp,
    maxSp,
    atk,
    matk,
    def,
    mdef,
    hit,
    flee,
    crit: Math.round(crit * 10) / 10,
    aspd,
    attackDelayMs: Math.round(delayMs),
    castTimeMultiplier,
    lifestealPct: m('lifestealPct'),
    goldDropPct: m('goldDropPct'),
    expPct: m('expPct'),
  };
}

/** Final cast time in ms for a skill, given the caster's derived multiplier. */
export function computeCastTimeMs(baseCastMs: number, castTimeMultiplier: number): number {
  return Math.max(0, Math.round(baseCastMs * castTimeMultiplier));
}

// ---------------------------------------------------------------------------
// Combat
// ---------------------------------------------------------------------------

export function hitChancePercent(attackerHit: number, defenderFlee: number): number {
  return clamp(80 + attackerHit - defenderFlee, MIN_HIT_CHANCE, MAX_HIT_CHANCE);
}

export function rollHit(attackerHit: number, defenderFlee: number, rng: Rng): boolean {
  return rng() * 100 < hitChancePercent(attackerHit, defenderFlee);
}

export function rollCrit(critPercent: number, rng: Rng): boolean {
  return rng() * 100 < clamp(critPercent, 0, 100);
}

export interface PhysicalDamageInput {
  atk: number;
  defenderDef: number;
  skillMultiplier: number;
  crit: boolean;
}

/** Physical damage with ±10% variance. Crits ignore DEF and deal x1.4. */
export function calcPhysicalDamage(input: PhysicalDamageInput, rng: Rng): number {
  const variance = randomFloat(0.9, 1.1, rng);
  const raw = input.atk * input.skillMultiplier * variance;
  const damage = input.crit ? raw * CRIT_DAMAGE_MULTIPLIER : raw - input.defenderDef;
  return Math.max(1, Math.floor(damage));
}

export interface MagicDamageInput {
  matk: number;
  defenderMdef: number;
  skillMultiplier: number;
}

/** Magic damage with ±10% variance; never misses or crits. */
export function calcMagicDamage(input: MagicDamageInput, rng: Rng): number {
  const variance = randomFloat(0.9, 1.1, rng);
  return Math.max(1, Math.floor(input.matk * input.skillMultiplier * variance - input.defenderMdef));
}

/** Reduces damage when a chaos-mutated monster resists the incoming damage kind. */
export function applyResistance(damage: number, kind: DamageKind, resist: MonsterResist): number {
  if (resist === kind) return Math.max(1, Math.floor(damage * CHAOS_RESIST_DAMAGE_FACTOR));
  return damage;
}

/** Heal amount for heal skills. */
export function calcHealAmount(healBase: number, int: number, baseLevel: number): number {
  return Math.floor(healBase + int * 4 + baseLevel * 2);
}

export interface MonsterAttackInput {
  monsterId: MonsterId;
  mutation: MutationType;
  fieldEvent: FieldEventId | null;
  defenderDef: number;
}

export function calcMonsterDamage(input: MonsterAttackInput, rng: Rng): number {
  const def = MONSTERS[input.monsterId];
  const mutation = MUTATIONS[input.mutation];
  const fieldMult = input.fieldEvent ? FIELD_EVENTS[input.fieldEvent].modifiers.monsterAtkMultiplier : 1;
  const raw = randomInt(def.atkMin, def.atkMax, rng) * mutation.atkMultiplier * fieldMult;
  return Math.max(1, Math.floor(raw - input.defenderDef));
}

/** Heavy telegraphed AoE damage dealt by Mini-Bosses to players caught inside the red ring. */
export function calcBossAoeDamage(input: MonsterAttackInput, rng: Rng): number {
  const def = MONSTERS[input.monsterId];
  const mutation = MUTATIONS[input.mutation];
  const fieldMult = input.fieldEvent ? FIELD_EVENTS[input.fieldEvent].modifiers.monsterAtkMultiplier : 1;
  const raw =
    randomInt(def.atkMin, def.atkMax, rng) *
    mutation.atkMultiplier *
    fieldMult *
    BOSS_AOE_DAMAGE_MULTIPLIER;
  return Math.max(1, Math.floor(raw - input.defenderDef * 0.8));
}

/** Effective stats of a spawned monster instance after mutation. */
export function monsterInstanceStats(
  monsterId: MonsterId,
  mutation: MutationType,
): { maxHp: number; attackDelayMs: number; moveSpeed: number; scale: number } {
  const def = MONSTERS[monsterId];
  const mut = MUTATIONS[mutation];
  return {
    maxHp: Math.floor(def.maxHp * mut.hpMultiplier),
    attackDelayMs: Math.round(aspdToDelayMs(def.aspd) * mut.attackDelayMultiplier),
    moveSpeed: def.moveSpeed * mut.moveSpeedMultiplier,
    scale: def.size * mut.sizeMultiplier,
  };
}

// ---------------------------------------------------------------------------
// Randomizer gimmicks (server-only usage)
// ---------------------------------------------------------------------------

/** Mutated Monsters: 17% total mutation chance driven by MUTATIONS weights. */
export function rollMutation(rng: Rng): MutationType {
  return weightedPick(
    MUTATION_TYPES.map((id) => ({ value: id, weight: MUTATIONS[id].weight })),
    rng,
  );
}

/** Chaos mutation resist: 50/50 physical or magic. */
export function rollChaosResist(rng: Rng): DamageKind {
  return rng() < 0.5 ? 'physical' : 'magic';
}

/** Chaos Field Shift: picks a new field event, never repeating the current one. */
export function rollFieldEvent(current: FieldEventId | null, rng: Rng): FieldEventId {
  const options = FIELD_EVENT_IDS.filter((id) => id !== current);
  return pickOne(options, rng);
}

export function rollAffixTier(rng: Rng): AffixTier {
  return weightedPick(
    AFFIX_TIERS.map((tier) => ({ value: tier, weight: AFFIX_TIER_WEIGHTS[tier] })),
    rng,
  );
}

/** Chaos Dice: rolls a tier, then a uniform affix within that tier. */
export function rollAffix(rng: Rng, rolledAt: string): ChaosAffix {
  const tier = rollAffixTier(rng);
  const pool = AFFIX_IDS.filter((id) => AFFIXES[id].tier === tier);
  const affixId = pickOne(pool, rng);
  return {
    affixId,
    tier,
    modifiers: { ...AFFIXES[affixId].modifiers },
    rolledAt,
  };
}

export interface DropRoll {
  itemId: ItemId;
  quantity: number;
}

export function rollDrops(
  monster: MonsterDef,
  mutation: MutationType,
  fieldEvent: FieldEventId | null,
  rng: Rng,
): DropRoll[] {
  const mut = MUTATIONS[mutation];
  const fieldMult = fieldEvent ? FIELD_EVENTS[fieldEvent].modifiers.dropMultiplier : 1;
  const drops: DropRoll[] = [];
  for (const entry of monster.drops) {
    const p = clamp(entry.chance * fieldMult * (entry.rare ? mut.rareDropMultiplier : 1), 0, 1);
    if (chance(p, rng)) {
      drops.push({ itemId: entry.itemId, quantity: randomInt(entry.minQty, entry.maxQty, rng) });
    }
  }
  if (mut.guaranteedDrop !== null && !drops.some((d) => d.itemId === mut.guaranteedDrop)) {
    drops.push({ itemId: mut.guaranteedDrop, quantity: 1 });
  }
  return drops;
}

export function rollGold(
  monster: MonsterDef,
  mutation: MutationType,
  fieldEvent: FieldEventId | null,
  goldDropPct: number,
  rng: Rng,
): number {
  const fieldMult = fieldEvent ? FIELD_EVENTS[fieldEvent].modifiers.goldMultiplier : 1;
  const base = randomInt(monster.goldMin, monster.goldMax, rng);
  return Math.max(0, Math.floor(base * MUTATIONS[mutation].goldMultiplier * fieldMult * (1 + goldDropPct / 100)));
}

export function computeExpReward(
  monster: MonsterDef,
  mutation: MutationType,
  fieldEvent: FieldEventId | null,
  expPct: number,
): { base: number; job: number } {
  const fieldMult = fieldEvent ? FIELD_EVENTS[fieldEvent].modifiers.expMultiplier : 1;
  const mult = MUTATIONS[mutation].expMultiplier * fieldMult * (1 + expPct / 100);
  return {
    base: Math.floor(monster.baseExp * mult),
    job: Math.floor(monster.jobExp * mult),
  };
}

/**
 * Splits monster Base & Job EXP among `eligibleCount` living party members within
 * share range, adding +10% bonus EXP per extra member so grouping is rewarding.
 */
export function computePartyExpShare(
  baseExp: number,
  jobExp: number,
  eligibleCount: number,
): { base: number; job: number } {
  const count = Math.max(1, Math.floor(eligibleCount));
  if (count <= 1) {
    return { base: Math.max(0, Math.floor(baseExp)), job: Math.max(0, Math.floor(jobExp)) };
  }
  const bonusMult = 1 + (count - 1) * PARTY_EXP_BONUS_PER_MEMBER;
  return {
    base: Math.max(1, Math.floor((baseExp * bonusMult) / count)),
    job: Math.max(1, Math.floor((jobExp * bonusMult) / count)),
  };
}
