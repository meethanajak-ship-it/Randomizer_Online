/**
 * ShopService (Phase 6): server-authoritative NPC Rift Merchant trading
 * (buy potions/gear, sell items, sell all junk) and equipment upgrading (+1..+10)
 * with proximity validation, immediate Auto-Save, and +10 map announcements.
 */
import {
  ITEMS,
  MAX_UPGRADE_LEVEL,
  NPCS,
  NPC_INTERACT_RANGE,
  distance2D,
  rollUpgrade,
  upgradeGoldCost,
} from '@game/shared';
import type {
  AckResult,
  ItemId,
  SelfState,
  SellJunkResult,
  UpgradeResult,
} from '@game/shared';
import type { WorldContext, WorldPlayer } from './worldTypes.js';

const MERCHANT_INTERACT_TOLERANCE = 1.5;

export class ShopService {
  private isNearMerchant(ctx: WorldContext, player: WorldPlayer): boolean {
    const npc = NPCS.npc_rift_merchant;
    if (npc.mapId !== ctx.mapId) return false;
    return distance2D(player, npc) <= NPC_INTERACT_RANGE + MERCHANT_INTERACT_TOLERANCE;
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
    if (!this.isNearMerchant(ctx, player)) {
      return { ok: false, error: 'กรุณาเดินเข้าใกล้พ่อค้าข้ามมิติ (Rift Merchant) ก่อน' };
    }
    if (!Number.isInteger(quantity) || quantity < 1 || quantity > 99) {
      return { ok: false, error: 'จำนวนที่ต้องการซื้อไม่ถูกต้อง' };
    }

    const npc = NPCS.npc_rift_merchant;
    const def = ITEMS[itemId];
    if (!npc.shopItems.includes(itemId) || def.buyPrice === null) {
      return { ok: false, error: 'ร้านค้าไม่ได้จำหน่ายไอเทมนี้' };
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
    if (!this.isNearMerchant(ctx, player)) {
      return { ok: false, error: 'กรุณาเดินเข้าใกล้พ่อค้าข้ามมิติ (Rift Merchant) ก่อน' };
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
    if (!this.isNearMerchant(ctx, player)) {
      return { ok: false, error: 'กรุณาเดินเข้าใกล้พ่อค้าข้ามมิติ (Rift Merchant) ก่อน' };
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
    if (!this.isNearMerchant(ctx, player)) {
      return { ok: false, error: 'กรุณาเดินเข้าใกล้พ่อค้าข้ามมิติ (Rift Merchant) ก่อน' };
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
