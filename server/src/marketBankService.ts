/**
 * MarketBankService: Heartwood Online-inspired Player-Driven Marketplace (5% fee,
 * atomic CAS purchase/cancel, offline seller Gold payout, audit_logs) and
 * Town Bank Storage (24 slots in starter_town_00).
 */
import {
  BANK_MAX_SLOTS,
  DEFAULT_MAP_ID,
  ITEMS,
  MARKET_FEE_RATE,
  MARKET_MAX_ACTIVE_PER_CHAR,
  MARKET_MAX_PRICE_GOLD,
  isItemId,
} from '@game/shared';
import type {
  AckResult,
  BankEntry,
  ItemId,
  MarketListing,
  SelfState,
} from '@game/shared';
import {
  logAuditEvent,
  saveCharacterFull,
  type CharacterPersistPayload,
} from './characterService.js';
import type { SupabaseAdmin } from './supabase.js';
import type { WorldPlayer } from './worldTypes.js';

interface MarketListingRow {
  id: string;
  seller_user_id: string;
  seller_character_id: string;
  seller_name: string;
  item_id: string;
  quantity: number;
  upgrade_level: number;
  price_gold: number;
  status: string;
  created_at: string;
}

interface BankRow {
  item_id: string;
  quantity: number;
  upgrade_level: number;
}

function toMarketListing(row: MarketListingRow): MarketListing | null {
  if (!isItemId(row.item_id)) return null;
  return {
    id: row.id,
    sellerCharacterId: row.seller_character_id,
    sellerName: row.seller_name,
    itemId: row.item_id,
    quantity: row.quantity,
    upgradeLevel: row.upgrade_level ?? 0,
    priceGold: Number(row.price_gold),
    createdAt: row.created_at,
  };
}

function addItemToPlayerInventory(
  player: WorldPlayer,
  itemId: ItemId,
  quantity: number,
  upgradeLevel: number,
): boolean {
  const def = ITEMS[itemId];
  const existing = player.inventory.find((entry) => entry.itemId === itemId);
  if (existing) {
    if (!def.stackable) {
      return false;
    }
    existing.quantity = Math.min(def.maxStack, existing.quantity + quantity);
    return true;
  }
  player.inventory.push({
    itemId,
    quantity: Math.min(def.maxStack, quantity),
    equipped: false,
    upgradeLevel: def.effect.type === 'equip' ? upgradeLevel : 0,
  });
  return true;
}

// ===========================================================================
// PLAYER-DRIVEN MARKETPLACE
// ===========================================================================

export async function listMarketListings(
  admin: SupabaseAdmin,
): Promise<AckResult<MarketListing[]>> {
  const { data, error } = await admin
    .from('market_listings')
    .select('id, seller_user_id, seller_character_id, seller_name, item_id, quantity, upgrade_level, price_gold, status, created_at')
    .eq('status', 'active')
    .order('created_at', { ascending: false })
    .limit(60)
    .returns<MarketListingRow[]>();

  if (error) {
    console.warn('[market] listMarketListings failed:', error.message);
    return {
      ok: false,
      error: 'ยังไม่ได้สร้างตารางตลาดกลาง (market_listings) ใน Supabase — กรุณารัน SQL Migration ก่อน',
    };
  }

  const out: MarketListing[] = [];
  for (const row of data ?? []) {
    const parsed = toMarketListing(row);
    if (parsed) out.push(parsed);
  }
  return { ok: true, data: out };
}

export async function createMarketListing(
  admin: SupabaseAdmin,
  player: WorldPlayer,
  inStarterTown: boolean,
  itemId: ItemId,
  quantity: number,
  priceGold: number,
  buildPersist: () => CharacterPersistPayload,
  buildSelfState: () => SelfState,
): Promise<AckResult<{ listing: MarketListing; state: SelfState }>> {
  if (!inStarterTown) {
    return { ok: false, error: 'ต้องอยู่ที่ตลาดกลางในเมืองเริ่มต้น (Rift Haven Town) เท่านั้น' };
  }
  if (!Number.isInteger(quantity) || quantity < 1 || quantity > 999) {
    return { ok: false, error: 'จำนวนไอเทมที่ตั้งขายไม่ถูกต้อง' };
  }
  if (!Number.isInteger(priceGold) || priceGold < 1 || priceGold > MARKET_MAX_PRICE_GOLD) {
    return { ok: false, error: `ราคาขายต้องอยู่ระหว่าง 1 ถึง ${MARKET_MAX_PRICE_GOLD.toLocaleString()} Gold` };
  }

  const idx = player.inventory.findIndex((entry) => entry.itemId === itemId);
  const entry = idx >= 0 ? player.inventory[idx] : undefined;
  if (!entry || entry.quantity < quantity) {
    return { ok: false, error: 'ไอเทมในกระเป๋าไม่เพียงพอสำหรับตั้งขาย' };
  }
  if (entry.equipped) {
    return { ok: false, error: 'กรุณาถอดอุปกรณ์ออกก่อนนำไปตั้งขายในตลาดกลาง' };
  }

  // Enforce per-character active listing cap
  const { count, error: countError } = await admin
    .from('market_listings')
    .select('id', { count: 'exact', head: true })
    .eq('seller_character_id', player.characterId)
    .eq('status', 'active');

  if (countError) {
    return { ok: false, error: 'ระบบตลาดกลางยังไม่พร้อมใช้งาน (กรุณารัน SQL Migration)' };
  }
  if ((count ?? 0) >= MARKET_MAX_ACTIVE_PER_CHAR) {
    return {
      ok: false,
      error: `ตั้งขายพร้อมกันได้สูงสุด ${MARKET_MAX_ACTIVE_PER_CHAR} รายการต่อตัวละคร`,
    };
  }

  const upgradeLevel = entry.upgradeLevel;

  // Atomic deduction from inventory BEFORE inserting listing
  entry.quantity -= quantity;
  if (entry.quantity <= 0) {
    player.inventory.splice(idx, 1);
  }

  const { data: inserted, error: insertError } = await admin
    .from('market_listings')
    .insert({
      seller_user_id: player.userId,
      seller_character_id: player.characterId,
      seller_name: player.name,
      item_id: itemId,
      quantity,
      upgrade_level: upgradeLevel,
      price_gold: priceGold,
      status: 'active',
    })
    .select('id, seller_user_id, seller_character_id, seller_name, item_id, quantity, upgrade_level, price_gold, status, created_at')
    .single<MarketListingRow>();

  if (insertError || !inserted) {
    // Rollback in-memory inventory cleanly
    addItemToPlayerInventory(player, itemId, quantity, upgradeLevel);
    console.error('[market] createMarketListing failed:', insertError?.message);
    return { ok: false, error: 'ไม่สามารถลงประกาศขายได้ กรุณาลองใหม่' };
  }

  const listing = toMarketListing(inserted);
  if (!listing) {
    return { ok: false, error: 'ข้อมูลรายการขายไม่สมบูรณ์' };
  }

  await saveCharacterFull(admin, buildPersist());
  void logAuditEvent(admin, {
    userId: player.userId,
    characterId: player.characterId,
    action: 'market_list',
    goldDelta: 0,
    metadata: { listingId: listing.id, itemId, quantity, upgradeLevel, priceGold },
  });

  return { ok: true, data: { listing, state: buildSelfState() } };
}

export async function buyMarketListing(
  admin: SupabaseAdmin,
  buyer: WorldPlayer,
  inStarterTown: boolean,
  listingId: string,
  creditOnlineSeller: (sellerCharacterId: string, netGold: number, itemName: string) => boolean,
  buildPersist: () => CharacterPersistPayload,
  buildSelfState: () => SelfState,
): Promise<AckResult<{ listings: MarketListing[]; state: SelfState }>> {
  if (!inStarterTown) {
    return { ok: false, error: 'ต้องอยู่ที่ตลาดกลางในเมืองเริ่มต้น (Rift Haven Town) เท่านั้น' };
  }

  const { data: row, error: fetchError } = await admin
    .from('market_listings')
    .select('id, seller_user_id, seller_character_id, seller_name, item_id, quantity, upgrade_level, price_gold, status, created_at')
    .eq('id', listingId)
    .maybeSingle<MarketListingRow>();

  if (fetchError || !row || row.status !== 'active' || !isItemId(row.item_id)) {
    return { ok: false, error: 'รายการนี้ถูกซื้อไปแล้วหรือถูกยกเลิกแล้ว' };
  }

  if (row.seller_character_id === buyer.characterId) {
    return { ok: false, error: 'ไม่สามารถซื้อสินค้าที่ตัวเองลงขายไว้ได้ (กดยกเลิกเพื่อรับคืนแทน)' };
  }

  const price = Number(row.price_gold);
  if (buyer.gold < price) {
    return { ok: false, error: `Gold ไม่พอ (ต้องการ ${price.toLocaleString()} G)` };
  }

  const def = ITEMS[row.item_id];
  if (!def.stackable && buyer.inventory.some((e) => e.itemId === row.item_id && e.quantity > 0)) {
    return { ok: false, error: `คุณมี ${def.nameTh} อยู่ในกระเป๋าแล้ว ไม่สามารถซื้อซ้ำได้` };
  }

  // Atomic CAS lock: only one buyer can flip active -> sold
  const { data: locked, error: lockError } = await admin
    .from('market_listings')
    .update({ status: 'sold', buyer_character_id: buyer.characterId })
    .eq('id', listingId)
    .eq('status', 'active')
    .select('id')
    .maybeSingle<{ id: string }>();

  if (lockError || !locked) {
    return { ok: false, error: 'มีผู้เล่นอื่นซื้อสินค้านี้ตัดหน้าไปแล้ว!' };
  }

  // Deduct buyer Gold & grant item
  buyer.gold -= price;
  addItemToPlayerInventory(buyer, row.item_id, row.quantity, row.upgrade_level ?? 0);
  await saveCharacterFull(admin, buildPersist());

  // Credit seller (minus 5% marketplace fee)
  const netGold = Math.max(1, Math.floor(price * (1 - MARKET_FEE_RATE)));
  const creditedOnline = creditOnlineSeller(row.seller_character_id, netGold, def.nameTh);
  if (!creditedOnline) {
    // Seller is offline: credit Gold directly in PostgreSQL
    const { data: sellerRow } = await admin
      .from('characters')
      .select('gold')
      .eq('id', row.seller_character_id)
      .maybeSingle<{ gold: number }>();
    if (sellerRow) {
      await admin
        .from('characters')
        .update({ gold: Number(sellerRow.gold) + netGold })
        .eq('id', row.seller_character_id);
    }
  }

  void logAuditEvent(admin, {
    userId: buyer.userId,
    characterId: buyer.characterId,
    action: 'market_buy',
    goldDelta: -price,
    metadata: { listingId, itemId: row.item_id, quantity: row.quantity, sellerId: row.seller_character_id },
  });
  void logAuditEvent(admin, {
    userId: row.seller_user_id,
    characterId: row.seller_character_id,
    action: 'market_sell_payout',
    goldDelta: netGold,
    metadata: { listingId, grossGold: price, feeGold: price - netGold, buyerId: buyer.characterId },
  });

  const refreshed = await listMarketListings(admin);
  return {
    ok: true,
    data: {
      listings: refreshed.ok ? refreshed.data : [],
      state: buildSelfState(),
    },
  };
}

export async function cancelMarketListing(
  admin: SupabaseAdmin,
  seller: WorldPlayer,
  listingId: string,
  buildPersist: () => CharacterPersistPayload,
  buildSelfState: () => SelfState,
): Promise<AckResult<{ listings: MarketListing[]; state: SelfState }>> {
  const { data: cancelled, error } = await admin
    .from('market_listings')
    .update({ status: 'cancelled' })
    .eq('id', listingId)
    .eq('seller_character_id', seller.characterId)
    .eq('status', 'active')
    .select('id, seller_user_id, seller_character_id, seller_name, item_id, quantity, upgrade_level, price_gold, status, created_at')
    .maybeSingle<MarketListingRow>();

  if (error || !cancelled || !isItemId(cancelled.item_id)) {
    return { ok: false, error: 'ไม่สามารถยกเลิกได้ (สินค้าอาจถูกซื้อออกไปแล้ว)' };
  }

  addItemToPlayerInventory(seller, cancelled.item_id, cancelled.quantity, cancelled.upgrade_level ?? 0);
  await saveCharacterFull(admin, buildPersist());

  const refreshed = await listMarketListings(admin);
  return {
    ok: true,
    data: {
      listings: refreshed.ok ? refreshed.data : [],
      state: buildSelfState(),
    },
  };
}

// ===========================================================================
// TOWN BANK STORAGE (24 Slots — Starter Town Only)
// ===========================================================================

export async function listBankItems(
  admin: SupabaseAdmin,
  characterId: string,
): Promise<AckResult<BankEntry[]>> {
  const { data, error } = await admin
    .from('bank_storage')
    .select('item_id, quantity, upgrade_level')
    .eq('character_id', characterId)
    .order('created_at', { ascending: true })
    .returns<BankRow[]>();

  if (error) {
    console.warn('[bank] listBankItems failed:', error.message);
    return {
      ok: false,
      error: 'ยังไม่ได้สร้างตารางคลังฝากของ (bank_storage) ใน Supabase — กรุณารัน SQL Migration ก่อน',
    };
  }

  const out: BankEntry[] = [];
  for (const row of data ?? []) {
    if (!isItemId(row.item_id) || row.quantity <= 0) continue;
    out.push({
      itemId: row.item_id,
      quantity: row.quantity,
      upgradeLevel: row.upgrade_level ?? 0,
    });
  }
  return { ok: true, data: out };
}

export async function depositToBank(
  admin: SupabaseAdmin,
  player: WorldPlayer,
  inStarterTown: boolean,
  itemId: ItemId,
  quantity: number,
  buildPersist: () => CharacterPersistPayload,
  buildSelfState: () => SelfState,
): Promise<AckResult<{ bank: BankEntry[]; state: SelfState }>> {
  if (!inStarterTown) {
    return { ok: false, error: `ต้องอยู่ในเมืองเริ่มต้น (${DEFAULT_MAP_ID}) เท่านั้นจึงจะฝากของได้` };
  }
  if (!Number.isInteger(quantity) || quantity < 1 || quantity > 999) {
    return { ok: false, error: 'จำนวนไอเทมที่ฝากไม่ถูกต้อง' };
  }

  const idx = player.inventory.findIndex((entry) => entry.itemId === itemId);
  const invEntry = idx >= 0 ? player.inventory[idx] : undefined;
  if (!invEntry || invEntry.quantity < quantity) {
    return { ok: false, error: 'ไอเทมในกระเป๋าไม่เพียงพอ' };
  }
  if (invEntry.equipped) {
    return { ok: false, error: 'กรุณาถอดอุปกรณ์ออกก่อนฝากเข้าคลัง' };
  }

  const currentBankRes = await listBankItems(admin, player.characterId);
  if (!currentBankRes.ok) return currentBankRes;

  const existingBank = currentBankRes.data.find((e) => e.itemId === itemId);
  const def = ITEMS[itemId];
  if (!existingBank && currentBankRes.data.length >= BANK_MAX_SLOTS) {
    return { ok: false, error: `คลังฝากของเต็มแล้ว (สูงสุด ${BANK_MAX_SLOTS} ช่อง)` };
  }
  if (existingBank && !def.stackable) {
    return { ok: false, error: `มี ${def.nameTh} อยู่ในคลังแล้ว ไม่สามารถฝากซ้ำได้` };
  }

  const nextBankQty = Math.min(def.maxStack, (existingBank?.quantity ?? 0) + quantity);
  const upgradeLevel = invEntry.upgradeLevel;

  // Deduct from bag & upsert bank
  invEntry.quantity -= quantity;
  if (invEntry.quantity <= 0) {
    player.inventory.splice(idx, 1);
  }

  const { error: upsertErr } = await admin.from('bank_storage').upsert(
    {
      character_id: player.characterId,
      item_id: itemId,
      quantity: nextBankQty,
      upgrade_level: def.effect.type === 'equip' ? upgradeLevel : 0,
    },
    { onConflict: 'character_id,item_id' },
  );

  if (upsertErr) {
    addItemToPlayerInventory(player, itemId, quantity, upgradeLevel);
    return { ok: false, error: 'ฝากไอเทมไม่สำเร็จ กรุณาลองใหม่' };
  }

  await saveCharacterFull(admin, buildPersist());
  const refreshed = await listBankItems(admin, player.characterId);
  return {
    ok: true,
    data: {
      bank: refreshed.ok ? refreshed.data : [],
      state: buildSelfState(),
    },
  };
}

export async function withdrawFromBank(
  admin: SupabaseAdmin,
  player: WorldPlayer,
  inStarterTown: boolean,
  itemId: ItemId,
  quantity: number,
  buildPersist: () => CharacterPersistPayload,
  buildSelfState: () => SelfState,
): Promise<AckResult<{ bank: BankEntry[]; state: SelfState }>> {
  if (!inStarterTown) {
    return { ok: false, error: 'ต้องอยู่ในเมืองเริ่มต้นเท่านั้นจึงจะถอนของจากคลังได้' };
  }
  if (!Number.isInteger(quantity) || quantity < 1 || quantity > 999) {
    return { ok: false, error: 'จำนวนไอเทมที่ถอนไม่ถูกต้อง' };
  }

  const currentBankRes = await listBankItems(admin, player.characterId);
  if (!currentBankRes.ok) return currentBankRes;

  const bankEntry = currentBankRes.data.find((e) => e.itemId === itemId);
  if (!bankEntry || bankEntry.quantity < quantity) {
    return { ok: false, error: 'จำนวนไอเทมในคลังไม่เพียงพอ' };
  }

  const def = ITEMS[itemId];
  if (!def.stackable && player.inventory.some((e) => e.itemId === itemId && e.quantity > 0)) {
    return { ok: false, error: `คุณมี ${def.nameTh} อยู่ในกระเป๋าแล้ว` };
  }

  const remainBankQty = bankEntry.quantity - quantity;
  if (remainBankQty <= 0) {
    const { error: delErr } = await admin
      .from('bank_storage')
      .delete()
      .eq('character_id', player.characterId)
      .eq('item_id', itemId);
    if (delErr) return { ok: false, error: 'ถอนไอเทมไม่สำเร็จ กรุณาลองใหม่' };
  } else {
    const { error: updErr } = await admin
      .from('bank_storage')
      .update({ quantity: remainBankQty })
      .eq('character_id', player.characterId)
      .eq('item_id', itemId);
    if (updErr) return { ok: false, error: 'ถอนไอเทมไม่สำเร็จ กรุณาลองใหม่' };
  }

  addItemToPlayerInventory(player, itemId, quantity, bankEntry.upgradeLevel);
  await saveCharacterFull(admin, buildPersist());

  const refreshed = await listBankItems(admin, player.characterId);
  return {
    ok: true,
    data: {
      bank: refreshed.ok ? refreshed.data : [],
      state: buildSelfState(),
    },
  };
}
