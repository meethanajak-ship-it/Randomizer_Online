/**
 * Server-authoritative character CRUD and SelfState hydration against Supabase.
 * All writes use the service_role client; clients remain read-only under RLS.
 */
import {
  CHARACTER_NAME_PATTERN,
  DEFAULT_LIFE_SKILLS,
  DEFAULT_MAP_ID,
  JOBS,
  LIFE_SKILL_KEYS,
  MAPS,
  MAX_CHARACTER_SLOTS,
  MAX_LIFE_SKILL_LEVEL,
  MAX_SKILL_LEVEL,
  MAX_UPGRADE_LEVEL,
  MODIFIER_KEYS,
  QUESTS,
  SKILL_TREE_NODES,
  STARTING_GOLD,
  STARTING_ITEMS,
  STARTING_STATUS_POINTS,
  baseExpToNext,
  clamp,
  computeDerivedStats,
  isAffixId,
  isAffixTier,
  isItemId,
  isJobId,
  isMapId,
  isMountId,
  isQuestId,
  isSkillId,
  isSkillTreeNodeId,
  jobExpToNext,
} from '@game/shared';
import type {
  AckResult,
  ChaosAffix,
  CharacterSummary,
  CreateCharacterPayload,
  Hotbar,
  HotbarSlot,
  InventoryEntry,
  ItemId,
  JobId,
  LifeSkillLevels,
  MapId,
  Modifiers,
  MountId,
  QuestProgressMap,
  SelfState,
  SkillLevels,
  Stats,
  Vec2,
} from '@game/shared';
import type { SupabaseAdmin } from './supabase.js';

interface CharacterRow {
  id: string;
  user_id: string;
  slot: number;
  name: string;
  job: string;
  base_level: number;
  job_level: number;
  base_exp: number;
  job_exp: number;
  status_points: number;
  skill_points: number;
  str: number;
  agi: number;
  vit: number;
  int: number;
  dex: number;
  luk: number;
  hp: number;
  sp: number;
  gold: number;
  chaos_affix: unknown;
  pending_affix: unknown;
  hotbar: unknown;
  skill_levels?: unknown;
  quest_progress?: unknown;
  life_skills?: unknown;
  active_mount?: string | null;
  map_id: string;
  pos_x: number;
  pos_z: number;
  last_login_at: string | null;
}

interface InventoryRow {
  item_id: string;
  quantity: number;
  equipped: boolean;
  upgrade_level?: number;
}

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function parseLifeSkills(raw: unknown): LifeSkillLevels {
  const out: LifeSkillLevels = { ...DEFAULT_LIFE_SKILLS };
  if (!isRecord(raw)) return out;
  for (const key of LIFE_SKILL_KEYS) {
    const val = raw[key];
    if (typeof val === 'number' && Number.isFinite(val)) {
      out[key] = clamp(Math.floor(val), 1, MAX_LIFE_SKILL_LEVEL);
    }
  }
  return out;
}

function parseModifiers(raw: unknown): Modifiers {
  if (!isRecord(raw)) return {};
  const result: Modifiers = {};
  for (const key of MODIFIER_KEYS) {
    const val = raw[key];
    if (typeof val === 'number' && Number.isFinite(val)) {
      result[key] = val;
    }
  }
  return result;
}

function parseChaosAffix(raw: unknown): ChaosAffix | null {
  if (!isRecord(raw)) return null;
  const affixId = raw['affixId'];
  const tier = raw['tier'];
  const rolledAt = raw['rolledAt'];
  if (!isAffixId(affixId) || !isAffixTier(tier) || typeof rolledAt !== 'string') {
    return null;
  }
  return {
    affixId,
    tier,
    modifiers: parseModifiers(raw['modifiers']),
    rolledAt,
  };
}

function parseHotbarSlot(raw: unknown): HotbarSlot {
  if (!isRecord(raw)) return null;
  if (raw['kind'] === 'skill' && isSkillId(raw['skillId'])) {
    return { kind: 'skill', skillId: raw['skillId'] };
  }
  if (raw['kind'] === 'item' && isItemId(raw['itemId'])) {
    return { kind: 'item', itemId: raw['itemId'] };
  }
  return null;
}

function parseHotbar(raw: unknown, job: JobId): Hotbar {
  if (!Array.isArray(raw) || (raw.length !== 4 && raw.length !== 9)) {
    return JOBS[job].defaultHotbar;
  }
  return [
    parseHotbarSlot(raw[0]),
    parseHotbarSlot(raw[1]),
    parseHotbarSlot(raw[2]),
    parseHotbarSlot(raw[3]),
    parseHotbarSlot(raw[4]),
    parseHotbarSlot(raw[5]),
    parseHotbarSlot(raw[6]),
    parseHotbarSlot(raw[7]),
    parseHotbarSlot(raw[8]),
  ];
}

function parseSkillLevels(raw: unknown): SkillLevels {
  if (!isRecord(raw)) return {};
  const result: SkillLevels = {};
  for (const [key, val] of Object.entries(raw)) {
    if (!isSkillTreeNodeId(key)) continue;
    if (typeof val !== 'number' || !Number.isFinite(val)) continue;
    const def = SKILL_TREE_NODES[key];
    result[key] = clamp(Math.floor(val), def.baseLevel, Math.min(def.maxLevel, MAX_SKILL_LEVEL));
  }
  return result;
}

function parseQuestProgress(raw: unknown): QuestProgressMap {
  if (!isRecord(raw)) return {};
  const result: QuestProgressMap = {};
  for (const [key, val] of Object.entries(raw)) {
    if (!isQuestId(key) || !isRecord(val)) continue;
    const status = val['status'];
    const progress = val['progress'];
    if ((status !== 'active' && status !== 'claimed') || typeof progress !== 'number') continue;
    const maxTarget = QUESTS[key].targetCount;
    result[key] = {
      status,
      progress: clamp(Math.floor(progress), 0, maxTarget),
    };
  }
  return result;
}

function toSummary(row: CharacterRow): CharacterSummary | null {
  if (!isJobId(row.job)) return null;
  return {
    id: row.id,
    slot: row.slot,
    name: row.name,
    job: row.job,
    baseLevel: row.base_level,
    jobLevel: row.job_level,
    hasAffix: parseChaosAffix(row.chaos_affix) !== null,
  };
}

function parseInventory(rows: readonly InventoryRow[]): InventoryEntry[] {
  const entries: InventoryEntry[] = [];
  for (const row of rows) {
    if (isItemId(row.item_id) && row.quantity > 0) {
      entries.push({
        itemId: row.item_id,
        quantity: row.quantity,
        equipped: row.equipped,
        upgradeLevel: clamp(Math.floor(row.upgrade_level ?? 0), 0, MAX_UPGRADE_LEVEL),
      });
    }
  }
  return entries;
}

export async function listCharacters(
  admin: SupabaseAdmin,
  userId: string,
): Promise<AckResult<CharacterSummary[]>> {
  const { data, error } = await admin
    .from('characters')
    .select('id, slot, name, job, base_level, job_level, chaos_affix')
    .eq('user_id', userId)
    .order('slot', { ascending: true })
    .returns<CharacterRow[]>();

  if (error) {
    console.error('[characterService] listCharacters failed:', error.message);
    return { ok: false, error: 'ไม่สามารถโหลดรายชื่อตัวละครได้' };
  }

  const summaries: CharacterSummary[] = [];
  for (const row of data ?? []) {
    const summary = toSummary(row);
    if (summary) summaries.push(summary);
  }
  return { ok: true, data: summaries };
}

export async function createCharacter(
  admin: SupabaseAdmin,
  userId: string,
  payload: unknown,
): Promise<AckResult<CharacterSummary>> {
  if (!isRecord(payload)) {
    return { ok: false, error: 'ข้อมูลสร้างตัวละครไม่ถูกต้อง' };
  }

  const slot = payload['slot'];
  const rawName = payload['name'];
  const job = payload['job'];

  if (typeof slot !== 'number' || !Number.isInteger(slot) || slot < 1 || slot > MAX_CHARACTER_SLOTS) {
    return { ok: false, error: `ช่องตัวละครต้องอยู่ระหว่าง 1 ถึง ${MAX_CHARACTER_SLOTS}` };
  }
  if (typeof rawName !== 'string') {
    return { ok: false, error: 'กรุณาระบุชื่อตัวละคร' };
  }
  const name = rawName.trim();
  if (!CHARACTER_NAME_PATTERN.test(name)) {
    return {
      ok: false,
      error: 'ชื่อตัวละครต้องยาว 3–16 ตัวอักษร (อังกฤษ ไทย ตัวเลข หรือ _ เท่านั้น)',
    };
  }
  if (job !== 'drifter') {
    return {
      ok: false,
      error: 'ตัวละครใหม่ทุกคนต้องเริ่มต้นที่อาชีพ นักเลงฝึกหัด (Rookie Brawler)',
    };
  }

  const validPayload: CreateCharacterPayload = { slot, name, job };
  const jobDef = JOBS[validPayload.job];
  const derived = computeDerivedStats({
    job: validPayload.job,
    stats: jobDef.baseStats,
    baseLevel: 1,
    affix: null,
    equipped: [],
    fieldEvent: null,
  });
  const spawn = MAPS[DEFAULT_MAP_ID].playerSpawn;

  const { data: created, error: insertError } = await admin
    .from('characters')
    .insert({
      user_id: userId,
      slot: validPayload.slot,
      name: validPayload.name,
      job: validPayload.job,
      base_level: 1,
      job_level: 1,
      base_exp: 0,
      job_exp: 0,
      status_points: STARTING_STATUS_POINTS,
      skill_points: 0,
      str: jobDef.baseStats.str,
      agi: jobDef.baseStats.agi,
      vit: jobDef.baseStats.vit,
      int: jobDef.baseStats.int,
      dex: jobDef.baseStats.dex,
      luk: jobDef.baseStats.luk,
      hp: derived.maxHp,
      sp: derived.maxSp,
      gold: STARTING_GOLD,
      chaos_affix: null,
      pending_affix: null,
      hotbar: jobDef.defaultHotbar,
      skill_levels: {},
      map_id: DEFAULT_MAP_ID,
      pos_x: spawn.x,
      pos_z: spawn.z,
    })
    .select('id, slot, name, job, base_level, job_level, chaos_affix')
    .single<CharacterRow>();

  if (insertError || !created) {
    if (insertError?.code === '23505') {
      const detail = `${insertError.message} ${insertError.details ?? ''}`.toLowerCase();
      if (detail.includes('characters_user_slot_key') || detail.includes('slot')) {
        return { ok: false, error: 'ช่องตัวละครนี้มีตัวละครอยู่แล้ว' };
      }
      return { ok: false, error: 'ชื่อตัวละครนี้ถูกใช้งานแล้ว กรุณาเลือกชื่ออื่น' };
    }
    console.error('[characterService] createCharacter failed:', insertError?.message);
    return { ok: false, error: 'ไม่สามารถสร้างตัวละครได้ กรุณาลองใหม่อีกครั้ง' };
  }

  if (STARTING_ITEMS.length > 0) {
    const starterRows = STARTING_ITEMS.map((item) => ({
      character_id: created.id,
      item_id: item.itemId,
      quantity: item.quantity,
      equipped: false,
    }));
    const { error: invError } = await admin.from('inventories').insert(starterRows);
    if (invError) {
      console.error('[characterService] starter inventory failed:', invError.message);
      await admin.from('characters').delete().eq('id', created.id).eq('user_id', userId);
      return { ok: false, error: 'สร้างไอเทมเริ่มต้นไม่สำเร็จ กรุณาลองใหม่' };
    }
  }

  const summary = toSummary(created);
  if (!summary) {
    return { ok: false, error: 'ข้อมูลตัวละครที่สร้างไม่สมบูรณ์' };
  }
  return { ok: true, data: summary };
}

export async function deleteCharacter(
  admin: SupabaseAdmin,
  userId: string,
  payload: unknown,
): Promise<AckResult<{ characterId: string }>> {
  if (!isRecord(payload) || typeof payload['characterId'] !== 'string') {
    return { ok: false, error: 'รหัสตัวละครไม่ถูกต้อง' };
  }
  const characterId = payload['characterId'];
  if (!UUID_PATTERN.test(characterId)) {
    return { ok: false, error: 'รูปแบบรหัสตัวละครไม่ถูกต้อง' };
  }

  const { data, error } = await admin
    .from('characters')
    .delete()
    .eq('id', characterId)
    .eq('user_id', userId)
    .select('id')
    .maybeSingle<{ id: string }>();

  if (error) {
    console.error('[characterService] deleteCharacter failed:', error.message);
    return { ok: false, error: 'ไม่สามารถลบตัวละครได้' };
  }
  if (!data) {
    return { ok: false, error: 'ไม่พบตัวละครที่ต้องการลบ' };
  }
  return { ok: true, data: { characterId: data.id } };
}

export interface SelectedCharacterResult {
  readonly selfState: SelfState;
  readonly mapId: MapId;
  readonly position: Vec2;
}

export async function selectCharacter(
  admin: SupabaseAdmin,
  userId: string,
  payload: unknown,
  isGm: boolean = false,
): Promise<AckResult<SelectedCharacterResult>> {
  if (!isRecord(payload) || typeof payload['characterId'] !== 'string') {
    return { ok: false, error: 'รหัสตัวละครไม่ถูกต้อง' };
  }
  const characterId = payload['characterId'];
  if (!UUID_PATTERN.test(characterId)) {
    return { ok: false, error: 'รูปแบบรหัสตัวละครไม่ถูกต้อง' };
  }

  const { data: row, error: charError } = await admin
    .from('characters')
    .select('*')
    .eq('id', characterId)
    .eq('user_id', userId)
    .maybeSingle<CharacterRow>();

  if (charError) {
    console.error('[characterService] selectCharacter failed:', charError.message);
    return { ok: false, error: 'ไม่สามารถโหลดข้อมูลตัวละครได้' };
  }
  if (!row || !isJobId(row.job)) {
    return { ok: false, error: 'ไม่พบตัวละครนี้ในบัญชีของคุณ' };
  }

  const { data: invRows, error: invError } = await admin
    .from('inventories')
    .select('item_id, quantity, equipped, upgrade_level')
    .eq('character_id', row.id)
    .returns<InventoryRow[]>();

  if (invError) {
    console.error('[characterService] load inventories failed:', invError.message);
    return { ok: false, error: 'ไม่สามารถโหลดกระเป๋าไอเทมได้' };
  }

  await admin
    .from('characters')
    .update({ last_login_at: new Date().toISOString() })
    .eq('id', row.id)
    .eq('user_id', userId);

  const inventory = parseInventory(invRows ?? []);
  const equipped = inventory
    .filter((entry) => entry.equipped)
    .map((entry) => ({ itemId: entry.itemId, upgradeLevel: entry.upgradeLevel }));

  const stats: Stats = {
    str: row.str,
    agi: row.agi,
    vit: row.vit,
    int: row.int,
    dex: row.dex,
    luk: row.luk,
  };
  const chaosAffix = parseChaosAffix(row.chaos_affix);
  const pendingAffix = parseChaosAffix(row.pending_affix);
  const skillLevels = parseSkillLevels(row.skill_levels);
  const questProgress = parseQuestProgress(row.quest_progress);
  const lifeSkills = parseLifeSkills(row.life_skills);
  const activeMount: MountId | null = isMountId(row.active_mount) ? row.active_mount : null;
  const rawMapId: MapId = isMapId(row.map_id) ? row.map_id : DEFAULT_MAP_ID;
  // Never spawn a reconnecting player inside a transient Chaos Rift instance.
  const mapId: MapId = rawMapId === 'chaos_rift_arena' ? DEFAULT_MAP_ID : rawMapId;
  const safeSpawnPos: Vec2 =
    rawMapId === 'chaos_rift_arena'
      ? { x: MAPS[DEFAULT_MAP_ID].playerSpawn.x, z: MAPS[DEFAULT_MAP_ID].playerSpawn.z }
      : {
          x: Number.isFinite(row.pos_x) ? row.pos_x : MAPS[mapId].playerSpawn.x,
          z: Number.isFinite(row.pos_z) ? row.pos_z : MAPS[mapId].playerSpawn.z,
        };
  const derived = computeDerivedStats({
    job: row.job,
    stats,
    baseLevel: row.base_level,
    affix: chaosAffix,
    equipped,
    fieldEvent: null,
    skillLevels,
  });

  const selfState: SelfState = {
    characterId: row.id,
    name: row.name,
    job: row.job,
    mapId,
    isGm,
    baseLevel: row.base_level,
    jobLevel: row.job_level,
    baseExp: Number(row.base_exp),
    baseExpToNext: baseExpToNext(row.base_level),
    jobExp: Number(row.job_exp),
    jobExpToNext: jobExpToNext(row.job_level),
    statusPoints: row.status_points,
    skillPoints: row.skill_points,
    skillLevels,
    questProgress,
    lifeSkills,
    activeMount,
    stats,
    derived,
    hp: clamp(row.hp, 0, derived.maxHp),
    sp: clamp(row.sp, 0, derived.maxSp),
    gold: Number(row.gold),
    chaosAffix,
    pendingAffix,
    inventory,
    hotbar: parseHotbar(row.hotbar, row.job),
    skillCooldowns: {},
  };

  return {
    ok: true,
    data: {
      selfState,
      mapId,
      position: safeSpawnPos,
    },
  };
}

export async function saveCharacterPosition(
  admin: SupabaseAdmin,
  characterId: string,
  position: Vec2,
): Promise<void> {
  if (!Number.isFinite(position.x) || !Number.isFinite(position.z)) return;
  const { error } = await admin
    .from('characters')
    .update({
      pos_x: Math.round(position.x * 100) / 100,
      pos_z: Math.round(position.z * 100) / 100,
    })
    .eq('id', characterId);

  if (error) {
    console.error(`[characterService] saveCharacterPosition(${characterId}) failed:`, error.message);
  }
}

export interface CharacterPersistPayload {
  readonly characterId: string;
  readonly job: JobId;
  readonly mapId: MapId;
  readonly baseLevel: number;
  readonly jobLevel: number;
  readonly baseExp: number;
  readonly jobExp: number;
  readonly statusPoints: number;
  readonly skillPoints: number;
  readonly skillLevels: SkillLevels;
  readonly questProgress: QuestProgressMap;
  readonly lifeSkills?: LifeSkillLevels;
  readonly activeMount?: MountId | null;
  readonly stats: Stats;
  readonly hp: number;
  readonly sp: number;
  readonly gold: number;
  readonly chaosAffix: ChaosAffix | null;
  readonly pendingAffix: ChaosAffix | null;
  readonly hotbar: Hotbar;
  readonly x: number;
  readonly z: number;
  readonly inventory: readonly InventoryEntry[];
}

export async function saveCharacterFull(
  admin: SupabaseAdmin,
  data: CharacterPersistPayload,
): Promise<void> {
  const coreFields = {
    job: data.job,
    map_id: data.mapId,
    base_level: data.baseLevel,
    job_level: data.jobLevel,
    base_exp: Math.max(0, Math.floor(data.baseExp)),
    job_exp: Math.max(0, Math.floor(data.jobExp)),
    status_points: Math.max(0, Math.floor(data.statusPoints)),
    skill_points: Math.max(0, Math.floor(data.skillPoints)),
    skill_levels: data.skillLevels,
    str: data.stats.str,
    agi: data.stats.agi,
    vit: data.stats.vit,
    int: data.stats.int,
    dex: data.stats.dex,
    luk: data.stats.luk,
    hp: Math.max(0, Math.floor(data.hp)),
    sp: Math.max(0, Math.floor(data.sp)),
    gold: Math.max(0, Math.floor(data.gold)),
    chaos_affix: data.chaosAffix,
    pending_affix: data.pendingAffix,
    hotbar: data.hotbar,
    pos_x: Number.isFinite(data.x) ? Math.round(data.x * 100) / 100 : 0,
    pos_z: Number.isFinite(data.z) ? Math.round(data.z * 100) / 100 : 0,
  };

  let { error: charError } = await admin
    .from('characters')
    .update({
      ...coreFields,
      quest_progress: data.questProgress,
      life_skills: data.lifeSkills ?? DEFAULT_LIFE_SKILLS,
      active_mount: data.activeMount ?? null,
    })
    .eq('id', data.characterId);

  if (
    charError &&
    (charError.message.toLowerCase().includes('quest_progress') ||
      charError.message.toLowerCase().includes('life_skills') ||
      charError.message.toLowerCase().includes('active_mount'))
  ) {
    const fallback = await admin
      .from('characters')
      .update(coreFields)
      .eq('id', data.characterId);
    charError = fallback.error;
  }

  if (charError) {
    console.error(`[characterService] saveCharacterFull(${data.characterId}) char failed:`, charError.message);
  }

  // Sync inventories table with the authoritative in-memory inventory.
  const validItems = data.inventory.filter((entry) => entry.quantity > 0);
  if (validItems.length === 0) {
    const { error: delError } = await admin
      .from('inventories')
      .delete()
      .eq('character_id', data.characterId);
    if (delError) {
      console.error(`[characterService] clear inventory(${data.characterId}) failed:`, delError.message);
    }
    return;
  }

  const upsertRows = validItems.map((entry) => ({
    character_id: data.characterId,
    item_id: entry.itemId,
    quantity: entry.quantity,
    equipped: entry.equipped,
    upgrade_level: clamp(Math.floor(entry.upgradeLevel), 0, MAX_UPGRADE_LEVEL),
  }));
  const { error: upsertError } = await admin
    .from('inventories')
    .upsert(upsertRows, { onConflict: 'character_id,item_id' });
  if (upsertError) {
    console.error(`[characterService] upsert inventory(${data.characterId}) failed:`, upsertError.message);
  }

  const { data: existingRows, error: fetchError } = await admin
    .from('inventories')
    .select('item_id')
    .eq('character_id', data.characterId)
    .returns<Array<{ item_id: string }>>();

  if (!fetchError && existingRows) {
    const activeIds = new Set<string>(validItems.map((entry) => entry.itemId));
    const staleIds = existingRows
      .map((row) => row.item_id)
      .filter((id) => !activeIds.has(id));
    if (staleIds.length > 0) {
      const { error: pruneError } = await admin
        .from('inventories')
        .delete()
        .eq('character_id', data.characterId)
        .in('item_id', staleIds);
      if (pruneError) {
        console.error(`[characterService] prune inventory(${data.characterId}) failed:`, pruneError.message);
      }
    }
  }
}

export async function updateInventoryQuantity(
  admin: SupabaseAdmin,
  characterId: string,
  itemId: ItemId,
  quantity: number,
): Promise<void> {
  if (quantity <= 0) {
    const { error } = await admin
      .from('inventories')
      .delete()
      .eq('character_id', characterId)
      .eq('item_id', itemId);
    if (error) {
      console.error(
        `[characterService] delete inventory(${characterId}, ${itemId}) failed:`,
        error.message,
      );
    }
    return;
  }

  const { error } = await admin
    .from('inventories')
    .upsert(
      { character_id: characterId, item_id: itemId, quantity, equipped: false },
      { onConflict: 'character_id,item_id' },
    );
  if (error) {
    console.error(
      `[characterService] updateInventoryQuantity(${characterId}, ${itemId}) failed:`,
      error.message,
    );
  }
}

export interface AuditLogInput {
  readonly userId: string;
  readonly characterId: string | null;
  readonly action: string;
  readonly goldDelta: number;
  readonly metadata?: Readonly<Record<string, unknown>>;
}

export async function logAuditEvent(
  admin: SupabaseAdmin,
  input: AuditLogInput,
): Promise<void> {
  const { error } = await admin.from('audit_logs').insert({
    user_id: input.userId,
    character_id: input.characterId,
    action: input.action,
    gold_delta: Math.trunc(input.goldDelta),
    metadata: input.metadata ?? {},
  });
  if (error) {
    console.warn(`[audit_logs] insert(${input.action}) skipped/failed:`, error.message);
  }
}

export interface RiftRunRecordInput {
  readonly instanceId: string;
  readonly userId: string;
  readonly characterId: string;
  readonly tier: 'tier_1' | 'tier_2' | 'tier_3';
  readonly anomaly: string;
  readonly partySize: number;
  readonly wavesCleared: number;
  readonly cleared: boolean;
  readonly durationSec: number;
  readonly goldSpent: number;
  readonly goldEarned: number;
}

export async function recordRiftRun(
  admin: SupabaseAdmin,
  input: RiftRunRecordInput,
): Promise<void> {
  const { error } = await admin.from('rift_runs').insert({
    instance_id: input.instanceId,
    user_id: input.userId,
    character_id: input.characterId,
    tier: input.tier,
    anomaly: input.anomaly,
    party_size: Math.max(1, Math.min(4, Math.trunc(input.partySize))),
    waves_cleared: Math.max(0, Math.min(5, Math.trunc(input.wavesCleared))),
    cleared: input.cleared,
    duration_sec: Math.max(0, Math.trunc(input.durationSec)),
    gold_spent: Math.max(0, Math.trunc(input.goldSpent)),
    gold_earned: Math.max(0, Math.trunc(input.goldEarned)),
  });
  if (error) {
    console.warn(`[rift_runs] insert(${input.instanceId}) skipped/failed:`, error.message);
  }
}
