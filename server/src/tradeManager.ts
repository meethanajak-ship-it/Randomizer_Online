/**
 * Server-authoritative 2-step Direct Player-to-Player Trade Manager.
 * Guarantees atomic item/Gold swaps with zero duplication, anti-bait-and-switch
 * lock reset on any offer modification, and immediate auto-save on both sides.
 */
import { randomUUID } from 'node:crypto';
import {
  ITEMS,
  TRADE_INVITE_TTL_MS,
  TRADE_MAX_ITEMS,
  TRADE_MAX_RANGE,
  distance2D,
} from '@game/shared';
import type {
  AckResult,
  ItemId,
  MapId,
  TradeClosedEvent,
  TradeInviteEvent,
  TradeOfferItem,
  TradeSessionState,
  TradeSideState,
} from '@game/shared';
import type { WorldPlayer } from './worldTypes.js';

interface PendingTradeInvite {
  readonly inviteId: string;
  readonly fromId: string;
  readonly fromName: string;
  readonly toId: string;
  readonly expiresAt: number;
}

interface InternalTradeSide {
  readonly characterId: string;
  readonly name: string;
  items: TradeOfferItem[];
  gold: number;
  locked: boolean;
  confirmed: boolean;
}

interface InternalTradeSession {
  readonly tradeId: string;
  readonly mapId: MapId;
  readonly sideA: InternalTradeSide;
  readonly sideB: InternalTradeSide;
}

export interface TradeHostContext {
  getPlayerWithMap: (characterId: string) => { mapId: MapId; player: WorldPlayer } | null;
  hasActiveStall: (characterId: string) => boolean;
  onTradeInvite: (socketId: string, invite: TradeInviteEvent) => void;
  onTradeUpdate: (socketId: string, session: TradeSessionState) => void;
  onTradeClosed: (socketId: string, event: TradeClosedEvent) => void;
  onSyncAndSave: (characterId: string, reason: 'trade') => void;
}

function toView(session: InternalTradeSession, viewerId: string): TradeSessionState {
  const isA = session.sideA.characterId === viewerId;
  const selfSide = isA ? session.sideA : session.sideB;
  const partnerSide = isA ? session.sideB : session.sideA;

  const cloneSide = (s: InternalTradeSide): TradeSideState => ({
    characterId: s.characterId,
    name: s.name,
    items: s.items.map((it) => ({ ...it })),
    gold: s.gold,
    locked: s.locked,
    confirmed: s.confirmed,
  });

  return {
    tradeId: session.tradeId,
    self: cloneSide(selfSide),
    partner: cloneSide(partnerSide),
  };
}

function transferItems(
  from: WorldPlayer,
  to: WorldPlayer,
  items: readonly TradeOfferItem[],
): void {
  for (const offer of items) {
    const srcIdx = from.inventory.findIndex((e) => e.itemId === offer.itemId);
    if (srcIdx < 0) continue;
    const src = from.inventory[srcIdx];
    if (!src) continue;
    const carriedUpgrade = src.upgradeLevel;
    src.quantity -= offer.quantity;
    if (src.quantity <= 0) {
      from.inventory.splice(srcIdx, 1);
    }

    const dst = to.inventory.find((e) => e.itemId === offer.itemId);
    if (dst) {
      dst.quantity += offer.quantity;
      if (carriedUpgrade > dst.upgradeLevel) {
        dst.upgradeLevel = carriedUpgrade;
      }
    } else {
      to.inventory.push({
        itemId: offer.itemId,
        quantity: offer.quantity,
        equipped: false,
        upgradeLevel: carriedUpgrade,
      });
    }
  }
}

export class TradeManager {
  private readonly invites = new Map<string, PendingTradeInvite>();
  private readonly sessions = new Map<string, InternalTradeSession>();
  private readonly charToTrade = new Map<string, string>();

  constructor(private readonly host: TradeHostContext) {}

  isTrading(characterId: string): boolean {
    return this.charToTrade.has(characterId);
  }

  private pruneExpiredInvites(now: number): void {
    for (const [id, inv] of this.invites.entries()) {
      if (inv.expiresAt <= now) this.invites.delete(id);
    }
  }

  private pushSessionToBoth(session: InternalTradeSession): void {
    const a = this.host.getPlayerWithMap(session.sideA.characterId);
    const b = this.host.getPlayerWithMap(session.sideB.characterId);
    if (a) this.host.onTradeUpdate(a.player.socketId, toView(session, session.sideA.characterId));
    if (b) this.host.onTradeUpdate(b.player.socketId, toView(session, session.sideB.characterId));
  }

  requestTrade(
    fromId: string,
    targetCharacterId: string,
    now: number = Date.now(),
  ): AckResult<{ invitedName: string }> {
    this.pruneExpiredInvites(now);

    if (fromId === targetCharacterId) {
      return { ok: false, error: 'ไม่สามารถแลกเปลี่ยนกับตัวเองได้' };
    }
    if (this.charToTrade.has(fromId)) {
      return { ok: false, error: 'คุณกำลังอยู่ในหน้าต่างแลกเปลี่ยนอยู่แล้ว' };
    }
    if (this.host.hasActiveStall(fromId)) {
      return { ok: false, error: 'กรุณาปิดร้านค้าส่วนตัวก่อนขอแลกเปลี่ยน' };
    }

    const fromEntry = this.host.getPlayerWithMap(fromId);
    const targetEntry = this.host.getPlayerWithMap(targetCharacterId);
    if (!fromEntry || !targetEntry) {
      return { ok: false, error: 'ไม่พบผู้เล่นเป้าหมายออนไลน์อยู่ในขณะนี้' };
    }
    if (fromEntry.player.state === 'dead' || targetEntry.player.state === 'dead') {
      return { ok: false, error: 'ไม่สามารถแลกเปลี่ยนขณะหมดสติได้' };
    }
    if (fromEntry.mapId !== targetEntry.mapId) {
      return { ok: false, error: 'ผู้เล่นเป้าหมายอยู่คนละแผนที่กับคุณ' };
    }
    if (fromEntry.mapId === 'chaos_rift_arena') {
      return { ok: false, error: 'ไม่สามารถแลกเปลี่ยนภายในดันเจี้ยนได้' };
    }
    if (distance2D(fromEntry.player, targetEntry.player) > TRADE_MAX_RANGE) {
      return {
        ok: false,
        error: `ผู้เล่นเป้าหมายอยู่ไกลเกินไป (ต้องอยู่ในระยะ ${TRADE_MAX_RANGE}m)`,
      };
    }
    if (this.charToTrade.has(targetCharacterId)) {
      return { ok: false, error: `${targetEntry.player.name} กำลังแลกเปลี่ยนกับผู้อื่นอยู่` };
    }
    if (this.host.hasActiveStall(targetCharacterId)) {
      return { ok: false, error: `${targetEntry.player.name} กำลังเปิดร้านขายของอยู่` };
    }

    for (const inv of this.invites.values()) {
      if (inv.fromId === fromId && inv.toId === targetCharacterId) {
        return { ok: false, error: `ส่งคำขอแลกเปลี่ยนถึง ${targetEntry.player.name} ไปแล้ว กรุณารอตอบรับ` };
      }
    }

    const inviteId = randomUUID();
    const expiresAt = now + TRADE_INVITE_TTL_MS;
    const pending: PendingTradeInvite = {
      inviteId,
      fromId,
      fromName: fromEntry.player.name,
      toId: targetCharacterId,
      expiresAt,
    };
    this.invites.set(inviteId, pending);

    this.host.onTradeInvite(targetEntry.player.socketId, {
      inviteId,
      fromId,
      fromName: fromEntry.player.name,
      expiresAt,
    });

    return { ok: true, data: { invitedName: targetEntry.player.name } };
  }

  respondInvite(
    responderId: string,
    inviteId: string,
    accept: boolean,
    now: number = Date.now(),
  ): AckResult<TradeSessionState | null> {
    this.pruneExpiredInvites(now);
    const invite = this.invites.get(inviteId);
    if (!invite || invite.toId !== responderId) {
      return { ok: false, error: 'คำขอแลกเปลี่ยนหมดอายุหรือไม่ถูกต้อง' };
    }
    this.invites.delete(inviteId);

    const fromEntry = this.host.getPlayerWithMap(invite.fromId);
    const toEntry = this.host.getPlayerWithMap(responderId);

    if (!accept) {
      if (fromEntry) {
        this.host.onTradeClosed(fromEntry.player.socketId, {
          tradeId: inviteId,
          reason: 'cancelled',
          message: `${toEntry?.player.name ?? 'ผู้เล่นเป้าหมาย'} ปฏิเสธคำขอแลกเปลี่ยน`,
        });
      }
      return { ok: true, data: null };
    }

    if (!fromEntry || !toEntry) {
      return { ok: false, error: 'ผู้เล่นอีกฝ่ายออฟไลน์ไปแล้ว' };
    }
    if (fromEntry.mapId !== toEntry.mapId) {
      return { ok: false, error: 'ผู้เล่นทั้งสองต้องอยู่ในแผนที่เดียวกัน' };
    }
    if (distance2D(fromEntry.player, toEntry.player) > TRADE_MAX_RANGE + 4) {
      return { ok: false, error: 'ระยะห่างระหว่างผู้เล่นไกลเกินไป กรุณาเดินเข้ามาใกล้กัน' };
    }
    if (
      this.charToTrade.has(invite.fromId) ||
      this.charToTrade.has(responderId) ||
      this.host.hasActiveStall(invite.fromId) ||
      this.host.hasActiveStall(responderId)
    ) {
      return { ok: false, error: 'ผู้เล่นกำลังติดการแลกเปลี่ยนหรือเปิดร้านอยู่' };
    }

    const tradeId = randomUUID();
    const session: InternalTradeSession = {
      tradeId,
      mapId: fromEntry.mapId,
      sideA: {
        characterId: fromEntry.player.characterId,
        name: fromEntry.player.name,
        items: [],
        gold: 0,
        locked: false,
        confirmed: false,
      },
      sideB: {
        characterId: toEntry.player.characterId,
        name: toEntry.player.name,
        items: [],
        gold: 0,
        locked: false,
        confirmed: false,
      },
    };

    this.sessions.set(tradeId, session);
    this.charToTrade.set(session.sideA.characterId, tradeId);
    this.charToTrade.set(session.sideB.characterId, tradeId);

    this.pushSessionToBoth(session);
    return { ok: true, data: toView(session, responderId) };
  }

  setOffer(
    characterId: string,
    rawItems: ReadonlyArray<{ itemId: ItemId; quantity: number }>,
    rawGold: number,
  ): AckResult<TradeSessionState> {
    const tradeId = this.charToTrade.get(characterId);
    if (!tradeId) return { ok: false, error: 'ไม่พบการแลกเปลี่ยนที่เปิดอยู่' };
    const session = this.sessions.get(tradeId);
    if (!session) return { ok: false, error: 'การแลกเปลี่ยนสิ้นสุดแล้ว' };

    const entry = this.host.getPlayerWithMap(characterId);
    if (!entry) {
      this.cancelForPlayer(characterId, 'disconnected');
      return { ok: false, error: 'ไม่พบข้อมูลตัวละคร' };
    }
    const player = entry.player;

    const mySide =
      session.sideA.characterId === characterId ? session.sideA : session.sideB;
    if (mySide.locked) {
      return { ok: false, error: 'คุณล็อกข้อเสนอแล้ว ไม่สามารถแก้ไขได้ (ยกเลิกเพื่อเริ่มใหม่)' };
    }

    const gold = Math.floor(rawGold);
    if (!Number.isFinite(gold) || gold < 0 || gold > player.gold) {
      return { ok: false, error: 'จำนวน Gold ไม่ถูกต้องหรือยอดเงินไม่เพียงพอ' };
    }

    const merged = new Map<ItemId, number>();
    for (const item of rawItems) {
      const qty = Math.floor(item.quantity);
      if (!Number.isFinite(qty) || qty <= 0) continue;
      merged.set(item.itemId, (merged.get(item.itemId) ?? 0) + qty);
    }
    if (merged.size > TRADE_MAX_ITEMS) {
      return { ok: false, error: `วางไอเทมแลกเปลี่ยนได้สูงสุด ${TRADE_MAX_ITEMS} ชนิดต่อครั้ง` };
    }

    const validatedItems: TradeOfferItem[] = [];
    for (const [itemId, qty] of merged.entries()) {
      const inv = player.inventory.find((e) => e.itemId === itemId);
      if (!inv || inv.quantity < qty) {
        return { ok: false, error: `ไอเทม ${ITEMS[itemId].nameTh} มีจำนวนไม่เพียงพอ` };
      }
      if (inv.equipped) {
        return {
          ok: false,
          error: `กรุณาถอดสวมใส่ ${ITEMS[itemId].nameTh} ก่อนนำมาแลกเปลี่ยน`,
        };
      }
      validatedItems.push({
        itemId,
        quantity: qty,
        upgradeLevel: inv.upgradeLevel,
      });
    }

    mySide.items = validatedItems;
    mySide.gold = gold;
    // Anti-scam guard — modifying offer resets both locks and confirmations
    session.sideA.locked = false;
    session.sideA.confirmed = false;
    session.sideB.locked = false;
    session.sideB.confirmed = false;

    this.pushSessionToBoth(session);
    return { ok: true, data: toView(session, characterId) };
  }

  lockOffer(characterId: string): AckResult<TradeSessionState> {
    const tradeId = this.charToTrade.get(characterId);
    if (!tradeId) return { ok: false, error: 'ไม่พบการแลกเปลี่ยนที่เปิดอยู่' };
    const session = this.sessions.get(tradeId);
    if (!session) return { ok: false, error: 'การแลกเปลี่ยนสิ้นสุดแล้ว' };

    const mySide =
      session.sideA.characterId === characterId ? session.sideA : session.sideB;
    mySide.locked = true;
    this.pushSessionToBoth(session);
    return { ok: true, data: toView(session, characterId) };
  }

  confirmTrade(
    characterId: string,
  ): AckResult<{ completed: boolean; session: TradeSessionState | null }> {
    const tradeId = this.charToTrade.get(characterId);
    if (!tradeId) return { ok: false, error: 'ไม่พบการแลกเปลี่ยนที่เปิดอยู่' };
    const session = this.sessions.get(tradeId);
    if (!session) return { ok: false, error: 'การแลกเปลี่ยนสิ้นสุดแล้ว' };

    if (!session.sideA.locked || !session.sideB.locked) {
      return { ok: false, error: 'ต้องรอให้ผู้เล่นทั้งสองฝ่ายกด "ล็อกข้อเสนอ" ก่อนยืนยัน' };
    }

    const mySide =
      session.sideA.characterId === characterId ? session.sideA : session.sideB;
    mySide.confirmed = true;

    if (!session.sideA.confirmed || !session.sideB.confirmed) {
      this.pushSessionToBoth(session);
      return { ok: true, data: { completed: false, session: toView(session, characterId) } };
    }

    // Both sides confirmed — execute atomic verification and swap
    const entryA = this.host.getPlayerWithMap(session.sideA.characterId);
    const entryB = this.host.getPlayerWithMap(session.sideB.characterId);
    if (!entryA || !entryB) {
      this.teardownSession(session, 'disconnected', 'การแลกเปลี่ยนถูกยกเลิกเนื่องจากผู้เล่นหลุดการเชื่อมต่อ');
      return { ok: false, error: 'ผู้เล่นอีกฝ่ายหลุดการเชื่อมต่อแล้ว' };
    }
    if (entryA.mapId !== entryB.mapId || entryA.player.state === 'dead' || entryB.player.state === 'dead') {
      this.teardownSession(session, 'error', 'การแลกเปลี่ยนถูกยกเลิกเนื่องจากผู้เล่นเปลี่ยนแมปหรือหมดสติ');
      return { ok: false, error: 'ไม่สามารถทำรายการแลกเปลี่ยนได้' };
    }

    const verifySide = (player: WorldPlayer, side: InternalTradeSide): string | null => {
      if (side.gold < 0 || player.gold < side.gold) {
        return `ยอด Gold ของ ${player.name} ไม่เพียงพอ`;
      }
      for (const offer of side.items) {
        const inv = player.inventory.find((e) => e.itemId === offer.itemId);
        if (!inv || inv.equipped || inv.quantity < offer.quantity) {
          return `ไอเทม ${ITEMS[offer.itemId].nameTh} ของ ${player.name} เปลี่ยนแปลงหรือถูกสวมใส่อยู่`;
        }
      }
      return null;
    };

    const errA = verifySide(entryA.player, session.sideA);
    const errB = verifySide(entryB.player, session.sideB);
    if (errA || errB) {
      const msg = errA ?? errB ?? 'ข้อมูลไอเทมไม่ตรงกัน';
      this.teardownSession(session, 'error', `ยกเลิกการแลกเปลี่ยน: ${msg}`);
      return { ok: false, error: msg };
    }

    // Atomic Gold & Item Swap
    const pA = entryA.player;
    const pB = entryB.player;
    pA.gold = pA.gold - session.sideA.gold + session.sideB.gold;
    pB.gold = pB.gold - session.sideB.gold + session.sideA.gold;

    transferItems(pA, pB, session.sideA.items);
    transferItems(pB, pA, session.sideB.items);

    this.sessions.delete(session.tradeId);
    this.charToTrade.delete(pA.characterId);
    this.charToTrade.delete(pB.characterId);

    // Sync SelfState + immediate DB auto-save for both players
    this.host.onSyncAndSave(pA.characterId, 'trade');
    this.host.onSyncAndSave(pB.characterId, 'trade');

    const doneEvent: TradeClosedEvent = {
      tradeId: session.tradeId,
      reason: 'completed',
      message: `🤝 แลกเปลี่ยนระหว่าง ${pA.name} และ ${pB.name} สำเร็จเรียบร้อย!`,
    };
    this.host.onTradeClosed(pA.socketId, doneEvent);
    this.host.onTradeClosed(pB.socketId, doneEvent);

    return { ok: true, data: { completed: true, session: null } };
  }

  cancelForPlayer(
    characterId: string,
    reason: 'cancelled' | 'disconnected' = 'cancelled',
  ): boolean {
    for (const [invId, inv] of this.invites.entries()) {
      if (inv.fromId === characterId || inv.toId === characterId) {
        this.invites.delete(invId);
      }
    }

    const tradeId = this.charToTrade.get(characterId);
    if (!tradeId) return false;
    const session = this.sessions.get(tradeId);
    if (!session) {
      this.charToTrade.delete(characterId);
      return false;
    }

    const actorName =
      session.sideA.characterId === characterId ? session.sideA.name : session.sideB.name;
    const message =
      reason === 'disconnected'
        ? `${actorName} ออกจากเกมหรือเปลี่ยนแผนที่ การแลกเปลี่ยนจึงถูกยกเลิก`
        : `${actorName} ยกเลิกการแลกเปลี่ยนแล้ว`;
    this.teardownSession(session, reason, message);
    return true;
  }

  private teardownSession(
    session: InternalTradeSession,
    reason: TradeClosedEvent['reason'],
    message: string,
  ): void {
    this.sessions.delete(session.tradeId);
    this.charToTrade.delete(session.sideA.characterId);
    this.charToTrade.delete(session.sideB.characterId);

    const a = this.host.getPlayerWithMap(session.sideA.characterId);
    const b = this.host.getPlayerWithMap(session.sideB.characterId);
    const ev: TradeClosedEvent = { tradeId: session.tradeId, reason, message };
    if (a) this.host.onTradeClosed(a.player.socketId, ev);
    if (b) this.host.onTradeClosed(b.player.socketId, ev);
  }
}
