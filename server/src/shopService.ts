/**
 * ShopService: server-authoritative multi-NPC trading (potion shop, weapon shop,
 * armor shop, blacksmith, and field outpost merchant) with proximity validation,
 * immediate Auto-Save, and +10 map announcements.
 */
import {
  ITEMS,
  MAX_UPGRADE_LEVEL,
  NPCS,
  NPC_IDS,
  NPC_INTERACT_RANGE,
  distance2D,
  rollUpgrade,
  upgradeGoldCost,
} from '@game/shared';
import type {
  AckResult,
  ItemId,
  NpcDef,
  SelfState,
  SellJunkResult,
  UpgradeResult,
} from '@game/shared';
import type { WorldContext, WorldPlayer } from './worldTypes.js';

const MERCHANT_INTERACT_TOLERANCE = 0.5;

export class ShopService {
  private getNearbyNpcs(ctx: WorldContext, player: WorldPlayer): NpcDef[] {
    const maxDist = NPC_INTERACT_RANGE + MERCHANT_INTERACT_TOLERANCE;
    const found: NpcDef[] = [];
    for (const id of NPC_IDS) {
      const npc = NPCS[id];
      if (npc.mapId !== ctx.mapId) continue;
      if (distance2D(player, npc) <= maxDist) {
        found.push(npc);
      }
    }
    return found;
  }

  private isNearAnyShopNpc(ctx: WorldContext, player: WorldPlayer): boolean {
    return this.getNearbyNpcs(ctx, player).some((npc) => npc.role !== 'quest_master');
  }

  private findNearbySellerForItem(
    ctx: WorldContext,
    player: WorldPlayer,
    itemId: ItemId,
  ): NpcDef | null {
    for (const npc of this.getNearbyNpcs(ctx, player)) {
      if (npc.role !== 'quest_master' && npc.shopItems.includes(itemId)) {
        return npc;
      }
    }
    return null;
  }

  private isNearBlacksmith(ctx: WorldContext, player: WorldPlayer): boolean {
    return this.getNearbyNpcs(ctx, player).some((npc) => npc.canUpgrade === true);
  }

  buyItem(
    ctx: WorldContext,
    player: WorldPlayer,
    itemId: ItemId,
    quantity: number,
  ): AckResult<SelfState> {
    if (player.state === 'dead') {
      return { ok: false, error: 'ไม่สามารถซื้อของขณะหมดสติได้' };
    }
    if (!this.isNearAnyShopNpc(ctx, player)) {
      return { ok: false, error: 'กรุณาเดินเข้าใกล้ NPC ร้านค้าในเมืองก่อน' };
    }
    if (!Number.isInteger(quantity) || quantity < 1 || quantity > 99) {
      return { ok: false, error: 'จำนวนที่ต้องการซื้อไม่ถูกต้อง' };
    }

    const seller = this.findNearbySellerForItem(ctx, player, itemId);
    const def = ITEMS[itemId];
    if (!seller || def.buyPrice === null) {
      return {
        ok: false,
        error: 'NPC ร้านนี้ไม่ได้จำหน่ายไอเทมนี้ กรุณาไปที่ร้านขายยา/อาวุธ/เกราะที่ตรงประเภท',
      };
    }

    if (!def.stackable && quantity > 1) {
      return { ok: false, error: 'อุปกรณ์ชนิดนี้ซื้อได้ทีละ 1 ชิ้นเท่านั้น' };
    }

    const existing = player.inventory.find((entry) => entry.itemId === itemId);
    if (!def.stackable && existing && existing.quantity >= 1) {
      return { ok: false, error: `คุณมี ${def.name} (${def.nameTh}) อยู่ในกระเป๋าแล้ว` };
    }
    if (existing && existing.quantity + quantity > def.maxStack) {
      return { ok: false, error: `กระเป๋าเก็บ ${def.nameTh} ได้สูงสุด ${def.maxStack} ชิ้น` };
    }

    const totalCost = def.buyPrice * quantity;
    if (player.gold < totalCost) {
      return {
        ok: false,
        error: `Gold ไม่เพียงพอ (ต้องใช้ ${totalCost.toLocaleString()} G)`,
      };
    }

    player.gold -= totalCost;
    if (existing) {
      existing.quantity += quantity;
    } else {
      player.inventory.push({
        itemId,
        quantity,
        equipped: false,
        upgradeLevel: 0,
      });
    }

    ctx.callbacks.onSaveCharacter?.(ctx.toPersistPayload(player), 'shop');
    const state = ctx.toSelfState(player);
    ctx.callbacks.onSelfUpdate?.(player.socketId, state);
    return { ok: true, data: state };
  }

  sellItem(
    ctx: WorldContext,
    player: WorldPlayer,
    itemId: ItemId,
    quantity: number,
  ): AckResult<SelfState> {
    if (player.state === 'dead') {
      return { ok: false, error: 'ไม่สามารถขายของขณะหมดสติได้' };
    }
    if (!this.isNearAnyShopNpc(ctx, player)) {
      return { ok: false, error: 'กรุณาเดินเข้าใกล้ NPC ร้านค้าในเมืองก่อน' };
    }
    if (!Number.isInteger(quantity) || quantity < 1 || quantity > 999) {
      return { ok: false, error: 'จำนวนที่ต้องการขายไม่ถูกต้อง' };
    }

    const idx = player.inventory.findIndex((entry) => entry.itemId === itemId);
    const entry = idx >= 0 ? player.inventory[idx] : undefined;
    if (!entry || entry.quantity < quantity) {
      return { ok: false, error: 'จำนวนไอเทมในกระเป๋าไม่พอสำหรับขาย' };
    }
    if (entry.equipped) {
      return { ok: false, error: 'กรุณาถอดอุปกรณ์ออกก่อนทำการขาย' };
    }

    const def = ITEMS[itemId];
    const earned = def.sellPrice * quantity;

    entry.quantity -= quantity;
    if (entry.quantity <= 0) {
      player.inventory.splice(idx, 1);
    }
    player.gold += earned;

    ctx.callbacks.onSaveCharacter?.(ctx.toPersistPayload(player), 'shop');
    const state = ctx.toSelfState(player);
    ctx.callbacks.onSelfUpdate?.(player.socketId, state);
    return { ok: true, data: state };
  }

  sellAllJunk(ctx: WorldContext, player: WorldPlayer): AckResult<SellJunkResult> {
    if (player.state === 'dead') {
      return { ok: false, error: 'ไม่สามารถขายของขณะหมดสติได้' };
    }
    if (!this.isNearAnyShopNpc(ctx, player)) {
      return { ok: false, error: 'กรุณาเดินเข้าใกล้ NPC ร้านค้าในเมืองก่อน' };
    }

    let soldCount = 0;
    let earnedGold = 0;
    const kept = [];

    for (const entry of player.inventory) {
      const def = ITEMS[entry.itemId];
      if (def.category === 'etc' && !entry.equipped && entry.quantity > 0) {
        soldCount += entry.quantity;
        earnedGold += def.sellPrice * entry.quantity;
      } else {
        kept.push(entry);
      }
    }

    if (soldCount === 0) {
      return { ok: false, error: 'ไม่มีไอเทมขยะ (Etc) สำหรับขายในกระเป๋า' };
    }

    player.inventory = kept;
    player.gold += earnedGold;

    ctx.callbacks.onSaveCharacter?.(ctx.toPersistPayload(player), 'shop');
    const state = ctx.toSelfState(player);
    ctx.callbacks.onSelfUpdate?.(player.socketId, state);
    return {
      ok: true,
      data: { soldCount, earnedGold, state },
    };
  }

  upgradeItem(
    ctx: WorldContext,
    player: WorldPlayer,
    itemId: ItemId,
    now: number,
  ): AckResult<UpgradeResult> {
    if (player.state === 'dead') {
      return { ok: false, error: 'ไม่สามารถตีบวกขณะหมดสติได้' };
    }
    if (!this.isNearBlacksmith(ctx, player)) {
      return {
        ok: false,
        error: 'กรุณาเดินเข้าใกล้ช่างตีบวก (Blacksmith Vulcan) ในเมืองเริ่มต้นก่อน',
      };
    }

    const entry = player.inventory.find((item) => item.itemId === itemId && item.quantity > 0);
    if (!entry) {
      return { ok: false, error: 'ไม่พบอุปกรณ์นี้ในกระเป๋า' };
    }

    const def = ITEMS[itemId];
    if (def.effect.type !== 'equip') {
      return { ok: false, error: 'ไอเทมนี้ไม่สามารถตีบวกได้' };
    }

    const previousLevel = entry.upgradeLevel;
    if (previousLevel >= MAX_UPGRADE_LEVEL) {
      return { ok: false, error: `${def.name} ตีบวกเต็มระดับ +${MAX_UPGRADE_LEVEL} แล้ว!` };
    }

    const goldSpent = upgradeGoldCost(previousLevel);
    if (player.gold < goldSpent) {
      return {
        ok: false,
        error: `Gold ไม่พอสำหรับตีบวก (ต้องการ ${goldSpent.toLocaleString()} G)`,
      };
    }

    player.gold -= goldSpent;
    const roll = rollUpgrade(previousLevel, ctx.rng);
    entry.upgradeLevel = roll.newLevel;

    ctx.recomputeDerived(player);
    ctx.callbacks.onSaveCharacter?.(ctx.toPersistPayload(player), 'shop');

    if (roll.success && roll.newLevel === MAX_UPGRADE_LEVEL) {
      ctx.announce(
        'system',
        `✨ ${player.name} ตีบวก ${def.name} (+${MAX_UPGRADE_LEVEL}) สำเร็จทั้งจักรวาล!`,
        now,
      );
    }

    const state = ctx.toSelfState(player);
    ctx.callbacks.onSelfUpdate?.(player.socketId, state);
    return {
      ok: true,
      data: {
        itemId,
        success: roll.success,
        previousLevel,
        newLevel: roll.newLevel,
        goldSpent,
        state,
      },
    };
  }
}
