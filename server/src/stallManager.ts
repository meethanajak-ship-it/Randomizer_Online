/**
 * Server-authoritative Personal Player Stall (Vending Shop) Manager.
 * Allows players to set up a live shop right on the map with a floating signboard,
 * sell non-equipped items at custom Gold prices, and execute atomic zero-duplication
 * purchases with instant auto-save for both buyer and seller.
 */
import {
  ITEMS,
  OVERWORLD_MAP_IDS,
  STALL_MAX_ITEMS,
  STALL_TITLE_MAX,
  STALL_TITLE_MIN,
} from '@game/shared';
import type {
  AckResult,
  ItemId,
  MapId,
  PlayerStallDetail,
  PlayerStallSummary,
  SelfState,
  StallItemListing,
} from '@game/shared';
import type { WorldPlayer } from './worldTypes.js';

interface InternalStallSlot {
  slotIndex: number;
  readonly itemId: ItemId;
  quantity: number;
  readonly upgradeLevel: number;
  readonly priceGold: number;
}

interface InternalPlayerStall {
  readonly ownerId: string;
  readonly ownerName: string;
  readonly mapId: MapId;
  readonly title: string;
  readonly slots: InternalStallSlot[];
}

export interface StallHostContext {
  getPlayerWithMap: (characterId: string) => { mapId: MapId; player: WorldPlayer } | null;
  isTrading: (characterId: string) => boolean;
  onStallUpdate: (socketId: string, stall: PlayerStallDetail | null) => void;
  onNotice: (socketId: string, message: string) => void;
  onSyncAndSave: (characterId: string, reason: 'stall') => SelfState | null;
}

const MAX_STALL_UNIT_PRICE = 999_999_999;

function toDetail(stall: InternalPlayerStall): PlayerStallDetail {
  return {
    ownerId: stall.ownerId,
    ownerName: stall.ownerName,
    mapId: stall.mapId,
    title: stall.title,
    items: stall.slots.map((s): StallItemListing => ({
      slotIndex: s.slotIndex,
      itemId: s.itemId,
      quantity: s.quantity,
      upgradeLevel: s.upgradeLevel,
      priceGold: s.priceGold,
    })),
  };
}

export class StallManager {
  private readonly stalls = new Map<string, InternalPlayerStall>();

  constructor(private readonly host: StallHostContext) {}

  hasActiveStall(ownerId: string): boolean {
    return this.stalls.has(ownerId);
  }

  getMapStallSummaries(mapId: MapId): PlayerStallSummary[] {
    const out: PlayerStallSummary[] = [];
    for (const stall of this.stalls.values()) {
      if (stall.mapId !== mapId || stall.slots.length === 0) continue;
      const entry = this.host.getPlayerWithMap(stall.ownerId);
      if (!entry || entry.mapId !== mapId) continue;
      let minPrice = Number.MAX_SAFE_INTEGER;
      for (const s of stall.slots) {
        if (s.priceGold < minPrice) minPrice = s.priceGold;
      }
      out.push({
        ownerId: stall.ownerId,
        ownerName: stall.ownerName,
        title: stall.title,
        x: entry.player.x,
        z: entry.player.z,
        itemCount: stall.slots.length,
        minPrice: minPrice === Number.MAX_SAFE_INTEGER ? 0 : minPrice,
      });
    }
    return out;
  }

  openStall(
    ownerId: string,
    rawTitle: string,
    rawItems: ReadonlyArray<{ itemId: ItemId; quantity: number; priceGold: number }>,
  ): AckResult<PlayerStallDetail> {
    if (this.host.isTrading(ownerId)) {
      return { ok: false, error: 'กรุณาจบการแลกเปลี่ยนก่อนตั้งร้านค้า' };
    }

    const entry = this.host.getPlayerWithMap(ownerId);
    if (!entry) return { ok: false, error: 'ยังไม่เข้าสู่แผนที่' };
    const { mapId, player } = entry;

    if (player.state === 'dead') {
      return { ok: false, error: 'ไม่สามารถตั้งร้านขณะหมดสติได้' };
    }
    if (!(OVERWORLD_MAP_IDS as readonly MapId[]).includes(mapId)) {
      return { ok: false, error: 'ไม่สามารถตั้งร้านค้าภายในดันเจี้ยนได้' };
    }

    const title = rawTitle.replace(/[\r\n\t]+/g, ' ').trim().slice(0, STALL_TITLE_MAX);
    if (title.length < STALL_TITLE_MIN) {
      return { ok: false, error: `กรุณาตั้งชื่อร้านอย่างน้อย ${STALL_TITLE_MIN} ตัวอักษร` };
    }

    if (rawItems.length === 0) {
      return { ok: false, error: 'กรุณาเลือกไอเทมอย่างน้อย 1 ชิ้นเพื่อตั้งขาย' };
    }
    if (rawItems.length > STALL_MAX_ITEMS) {
      return { ok: false, error: `ตั้งขายไอเทมได้สูงสุด ${STALL_MAX_ITEMS} รายการต่อร้าน` };
    }

    const totalRequestedByItem = new Map<ItemId, number>();
    const slots: InternalStallSlot[] = [];

    for (let idx = 0; idx < rawItems.length; idx++) {
      const req = rawItems[idx];
      if (!req) continue;
      const qty = Math.floor(req.quantity);
      const priceGold = Math.floor(req.priceGold);
      if (!Number.isFinite(qty) || qty < 1) {
        return { ok: false, error: 'จำนวนไอเทมที่ตั้งขายต้องมากกว่า 0' };
      }
      if (!Number.isFinite(priceGold) || priceGold < 1 || priceGold > MAX_STALL_UNIT_PRICE) {
        return { ok: false, error: 'ราคาขายต่อชิ้นต้องอยู่ระหว่าง 1 ถึง 999,999,999 Gold' };
      }

      const inv = player.inventory.find((e) => e.itemId === req.itemId);
      if (!inv) {
        return { ok: false, error: `ไม่พบ ${ITEMS[req.itemId].nameTh} ในกระเป๋าของคุณ` };
      }
      if (inv.equipped) {
        return { ok: false, error: `กรุณาถอดสวมใส่ ${ITEMS[req.itemId].nameTh} ก่อนตั้งขาย` };
      }

      const nextTotal = (totalRequestedByItem.get(req.itemId) ?? 0) + qty;
      if (nextTotal > inv.quantity) {
        return { ok: false, error: `จำนวน ${ITEMS[req.itemId].nameTh} ในกระเป๋าไม่เพียงพอ` };
      }
      totalRequestedByItem.set(req.itemId, nextTotal);

      slots.push({
        slotIndex: idx,
        itemId: req.itemId,
        quantity: qty,
        upgradeLevel: inv.upgradeLevel,
        priceGold,
      });
    }

    // Stop player motion/combat so they stand cleanly at their shop stall
    player.moveTarget = null;
    player.moveDir = { dx: 0, dz: 0 };
    player.attackTargetId = null;
    player.pickupTargetId = null;
    player.gatherTargetId = null;
    player.state = 'idle';

    const stall: InternalPlayerStall = {
      ownerId: player.characterId,
      ownerName: player.name,
      mapId,
      title,
      slots,
    };
    this.stalls.set(player.characterId, stall);

    const detail = toDetail(stall);
    this.host.onStallUpdate(player.socketId, detail);
    return { ok: true, data: detail };
  }

  closeStall(ownerId: string, notifyMessage?: string): boolean {
    const existing = this.stalls.get(ownerId);
    if (!existing) return false;
    this.stalls.delete(ownerId);

    const entry = this.host.getPlayerWithMap(ownerId);
    if (entry) {
      this.host.onStallUpdate(entry.player.socketId, null);
      if (notifyMessage) {
        this.host.onNotice(entry.player.socketId, notifyMessage);
      }
    }
    return true;
  }

  viewStall(viewerId: string, ownerId: string): AckResult<PlayerStallDetail> {
    const stall = this.stalls.get(ownerId);
    if (!stall || stall.slots.length === 0) {
      return { ok: false, error: 'ร้านค้านี้ปิดตัวไปแล้วหรือขายหมดแล้ว' };
    }
    const viewer = this.host.getPlayerWithMap(viewerId);
    const owner = this.host.getPlayerWithMap(ownerId);
    if (!viewer || !owner || viewer.mapId !== owner.mapId || stall.mapId !== owner.mapId) {
      return { ok: false, error: 'ร้านค้านี้อยู่คนละแผนที่กับคุณ' };
    }
    return { ok: true, data: toDetail(stall) };
  }

  buyFromStall(
    buyerId: string,
    ownerId: string,
    slotIndex: number,
    rawQuantity: number,
  ): AckResult<{ stall: PlayerStallDetail | null; state: SelfState }> {
    if (buyerId === ownerId) {
      return { ok: false, error: 'ไม่สามารถซื้อสินค้าจากร้านของตัวเองได้' };
    }

    const stall = this.stalls.get(ownerId);
    if (!stall) {
      return { ok: false, error: 'ร้านค้านี้ปิดไปแล้ว' };
    }

    const buyerEntry = this.host.getPlayerWithMap(buyerId);
    const ownerEntry = this.host.getPlayerWithMap(ownerId);
    if (!buyerEntry || !ownerEntry) {
      this.closeStall(ownerId);
      return { ok: false, error: 'เจ้าของร้านออฟไลน์ไปแล้ว' };
    }
    if (buyerEntry.player.state === 'dead') {
      return { ok: false, error: 'ไม่สามารถซื้อสินค้าขณะหมดสติได้' };
    }
    if (buyerEntry.mapId !== ownerEntry.mapId || stall.mapId !== ownerEntry.mapId) {
      return { ok: false, error: 'คุณต้องอยู่ในแผนที่เดียวกับร้านค้าจึงจะซื้อได้' };
    }

    const qty = Math.floor(rawQuantity);
    if (!Number.isFinite(qty) || qty < 1) {
      return { ok: false, error: 'จำนวนที่ต้องการซื้อไม่ถูกต้อง' };
    }

    const slotArrIdx = stall.slots.findIndex((s) => s.slotIndex === slotIndex);
    if (slotArrIdx < 0) {
      return { ok: false, error: 'สินค้าช่องนี้ถูกซื้อไปแล้ว' };
    }
    const slot = stall.slots[slotArrIdx];
    if (!slot || slot.quantity < qty) {
      return { ok: false, error: 'จำนวนสินค้าในร้านเหลือไม่พอตามที่ขอซื้อ' };
    }

    const buyer = buyerEntry.player;
    const seller = ownerEntry.player;
    const totalCost = slot.priceGold * qty;
    if (!Number.isSafeInteger(totalCost) || buyer.gold < totalCost) {
      return {
        ok: false,
        error: `Gold ไม่เพียงพอ (ต้องการ ${totalCost.toLocaleString()} G)`,
      };
    }

    // Re-verify seller still holds the non-equipped item at required quantity
    const sellerInvIdx = seller.inventory.findIndex((e) => e.itemId === slot.itemId);
    const sellerInv = sellerInvIdx >= 0 ? seller.inventory[sellerInvIdx] : undefined;
    if (!sellerInv || sellerInv.equipped || sellerInv.quantity < qty) {
      stall.slots.splice(slotArrIdx, 1);
      if (stall.slots.length === 0) {
        this.closeStall(ownerId, '🏪 ร้านค้าถูกปิดเนื่องจากสต็อกไอเทมเปลี่ยนแปลง');
      } else {
        this.host.onStallUpdate(seller.socketId, toDetail(stall));
      }
      return { ok: false, error: 'สินค้านี้ไม่มีอยู่ในสต็อกของผู้ขายแล้ว' };
    }

    // Atomic Gold & Item transfer
    const carriedUpgrade = sellerInv.upgradeLevel;
    buyer.gold -= totalCost;
    seller.gold += totalCost;

    sellerInv.quantity -= qty;
    if (sellerInv.quantity <= 0) {
      seller.inventory.splice(sellerInvIdx, 1);
    }

    const buyerInv = buyer.inventory.find((e) => e.itemId === slot.itemId);
    if (buyerInv) {
      buyerInv.quantity += qty;
      if (carriedUpgrade > buyerInv.upgradeLevel) {
        buyerInv.upgradeLevel = carriedUpgrade;
      }
    } else {
      buyer.inventory.push({
        itemId: slot.itemId,
        quantity: qty,
        equipped: false,
        upgradeLevel: carriedUpgrade,
      });
    }

    // Update stall stock
    slot.quantity -= qty;
    if (slot.quantity <= 0) {
      stall.slots.splice(slotArrIdx, 1);
    }

    let nextStallDetail: PlayerStallDetail | null = null;
    if (stall.slots.length === 0) {
      this.stalls.delete(ownerId);
      this.host.onStallUpdate(seller.socketId, null);
    } else {
      nextStallDetail = toDetail(stall);
      this.host.onStallUpdate(seller.socketId, nextStallDetail);
    }

    // Immediate sync & auto-save for BOTH buyer and seller
    this.host.onSyncAndSave(seller.characterId, 'stall');
    const buyerState = this.host.onSyncAndSave(buyer.characterId, 'stall');
    if (!buyerState) {
      return { ok: false, error: 'ไม่สามารถอัปเดตสถานะผู้ซื้อได้' };
    }

    const itemDef = ITEMS[slot.itemId];
    const plus = carriedUpgrade > 0 ? `+${carriedUpgrade} ` : '';
    this.host.onNotice(
      seller.socketId,
      `💰 ${buyer.name} ซื้อ ${plus}${itemDef.nameTh} ×${qty} จากร้านของคุณ (+${totalCost.toLocaleString()} G)${
        nextStallDetail === null ? ' • ขายหมดร้านแล้ว!' : ''
      }`,
    );

    return {
      ok: true,
      data: {
        stall: nextStallDetail,
        state: buyerState,
      },
    };
  }
}
