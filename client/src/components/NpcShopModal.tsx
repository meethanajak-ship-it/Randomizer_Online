import { useState } from 'react';
import {
  ITEMS,
  JOBS,
  MAX_UPGRADE_LEVEL,
  MODIFIER_KEYS,
  NPCS,
  UPGRADE_SAFE_LEVEL,
  canJobEquip,
  mergeModifiers,
  upgradeBonusForSlot,
  upgradeGoldCost,
  upgradeSuccessRate,
} from '@game/shared';
import type {
  EquipSlot,
  ItemId,
  ModifierKey,
  Modifiers,
  NpcId,
  SelfState,
  SellJunkResult,
  UpgradeResult,
} from '@game/shared';
import { soundEngine } from '../lib/audio';
import { requestWithAck, type GameClientSocket } from '../lib/socket';
import { RpgPanel } from './ui';

interface NpcShopModalProps {
  readonly socket: GameClientSocket;
  readonly selfState: SelfState;
  readonly npcId: NpcId;
  readonly onClose: () => void;
}

type ShopTab = 'buy' | 'sell' | 'upgrade';

const SLOT_BADGE: Readonly<Record<EquipSlot, string>> = {
  head: '🪖 หมวก',
  body: '👕 เสื้อ',
  gloves: '🧤 ถุงมือ',
  legs: '👖 กางเกง',
  boots: '👢 รองเท้า',
  main_hand: '⚔️ มือขวา',
  off_hand: '🛡️ มือซ้าย',
  accessory: '💍 ประดับ',
};

const MOD_LABELS: Readonly<Record<ModifierKey, string>> = {
  str: 'STR',
  agi: 'AGI',
  vit: 'VIT',
  int: 'INT',
  dex: 'DEX',
  luk: 'LUK',
  atkFlat: 'ATK',
  matkFlat: 'MATK',
  defFlat: 'DEF',
  atkPct: 'ATK%',
  matkPct: 'MATK%',
  aspdPct: 'ASPD%',
  critFlat: 'CRIT%',
  maxHpPct: 'MaxHP%',
  maxSpPct: 'MaxSP%',
  lifestealPct: 'ดูดเลือด%',
  goldDropPct: 'Gold%',
  expPct: 'EXP%',
  castReductionPct: 'ลดร่าย%',
};

function formatMods(mods: Modifiers): string {
  const parts: string[] = [];
  for (const key of MODIFIER_KEYS) {
    const val = mods[key];
    if (val === undefined || val === 0) continue;
    parts.push(`${MOD_LABELS[key]} ${val > 0 ? '+' : ''}${val}`);
  }
  return parts.join(', ');
}

export function NpcShopModal({ socket, selfState, npcId, onClose }: NpcShopModalProps) {
  const merchant = NPCS[npcId];
  const canUpgrade = merchant.canUpgrade === true;
  const hasClassEquipment = merchant.shopItems.some((id) => ITEMS[id].effect.type === 'equip');
  const [tab, setTab] = useState<ShopTab>(() => (merchant.role === 'blacksmith' ? 'upgrade' : 'buy'));
  const [filterMyClassOnly, setFilterMyClassOnly] = useState<boolean>(
    () => merchant.role === 'weapon_shop' || merchant.role === 'armor_shop',
  );
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<{ kind: 'ok' | 'err'; text: string } | null>(null);
  const [selectedUpgradeId, setSelectedUpgradeId] = useState<ItemId | null>(() => {
    const firstGear = selfState.inventory.find((entry) => ITEMS[entry.itemId].effect.type === 'equip');
    return firstGear?.itemId ?? null;
  });

  const equipmentEntries = selfState.inventory.filter(
    (entry) => ITEMS[entry.itemId].effect.type === 'equip',
  );
  const junkItems = selfState.inventory.filter(
    (entry) => ITEMS[entry.itemId].category === 'etc' && !entry.equipped,
  );
  const junkTotalGold = junkItems.reduce(
    (sum, entry) => sum + ITEMS[entry.itemId].sellPrice * entry.quantity,
    0,
  );

  const selectedUpgradeEntry =
    equipmentEntries.find((entry) => entry.itemId === selectedUpgradeId) ??
    equipmentEntries[0] ??
    null;

  const handleBuy = async (itemId: ItemId, quantity: number): Promise<void> => {
    setBusy(true);
    setFeedback(null);
    const res = await requestWithAck<SelfState>((ack) => {
      socket.emit('shop:buy', { itemId, quantity }, ack);
    });
    setBusy(false);
    if (!res.ok) {
      setFeedback({ kind: 'err', text: res.error });
    } else {
      soundEngine.play('pickup');
      const def = ITEMS[itemId];
      setFeedback({
        kind: 'ok',
        text: `ซื้อ ${def.name} (${def.nameTh}) ×${quantity} เรียบร้อย! (Auto-Saved)`,
      });
    }
  };

  const handleSell = async (itemId: ItemId, quantity: number): Promise<void> => {
    setBusy(true);
    setFeedback(null);
    const res = await requestWithAck<SelfState>((ack) => {
      socket.emit('shop:sell', { itemId, quantity }, ack);
    });
    setBusy(false);
    if (!res.ok) {
      setFeedback({ kind: 'err', text: res.error });
    } else {
      soundEngine.play('pickup');
      const def = ITEMS[itemId];
      const earned = def.sellPrice * quantity;
      setFeedback({
        kind: 'ok',
        text: `ขาย ${def.name} ×${quantity} ได้รับ +${earned.toLocaleString()} Gold`,
      });
    }
  };

  const handleSellAllJunk = async (): Promise<void> => {
    setBusy(true);
    setFeedback(null);
    const res = await requestWithAck<SellJunkResult>((ack) => {
      socket.emit('shop:sell_junk', ack);
    });
    setBusy(false);
    if (!res.ok) {
      setFeedback({ kind: 'err', text: res.error });
    } else {
      soundEngine.play('pickup');
      setFeedback({
        kind: 'ok',
        text: `ขายขยะทั้งหมด ${res.data.soldCount} ชิ้น ได้รับ +${res.data.earnedGold.toLocaleString()} Gold!`,
      });
    }
  };

  const handleUpgrade = async (itemId: ItemId): Promise<void> => {
    setBusy(true);
    setFeedback(null);
    const res = await requestWithAck<UpgradeResult>((ack) => {
      socket.emit('item:upgrade', { itemId }, ack);
    });
    setBusy(false);
    if (!res.ok) {
      setFeedback({ kind: 'err', text: res.error });
      return;
    }

    const def = ITEMS[itemId];
    if (res.data.success) {
      soundEngine.play('levelUp');
      setFeedback({
        kind: 'ok',
        text: `✨ ตีบวกสำเร็จ! ${def.name} เลื่อนเป็น +${res.data.newLevel} (ใช้ ${res.data.goldSpent.toLocaleString()} G)`,
      });
    } else {
      soundEngine.play('miss');
      setFeedback({
        kind: 'err',
        text: `💥 ตีบวกพลาด! ${def.name} ลดระดับจาก +${res.data.previousLevel} เหลือ +${res.data.newLevel} (ไอเทมไม่แตกหาย)`,
      });
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-sm p-4"
      onClick={onClose}
    >
      <RpgPanel
        variant="modal"
        animate
        className="w-full max-w-4xl p-5 sm:p-6 max-h-[90vh] flex flex-col"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--ui-border-gold-dark)]/75 pb-4">
          <div>
            <h2 className="font-display text-xl font-black text-amber-200 flex items-center gap-2">
              🏪 {merchant.name} ({merchant.nameTh})
              <span className="font-pixel rounded bg-amber-500/20 border border-[var(--ui-border-gold)] px-2.5 py-0.5 text-[11px] text-amber-200">
                {selfState.gold.toLocaleString()} G
              </span>
            </h2>
            <p className="text-xs text-slate-400 mt-0.5">{merchant.description}</p>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="rounded-xl border border-slate-700 bg-slate-900 px-4 py-2 text-xs font-bold text-slate-200 hover:border-amber-400 cursor-pointer"
          >
            ปิดร้านค้า [Esc]
          </button>
        </div>

        {/* Tabs */}
        <div
          className={`mt-4 grid gap-2 rounded-xl bg-slate-900/90 p-1 border border-slate-800 ${
            canUpgrade ? 'grid-cols-3' : 'grid-cols-2'
          }`}
        >
          <button
            type="button"
            onClick={() => {
              setTab('buy');
              setFeedback(null);
            }}
            className={`rounded-lg py-2 text-xs sm:text-sm font-bold transition cursor-pointer ${
              tab === 'buy'
                ? 'bg-gradient-to-r from-amber-500 to-fuchsia-600 text-white shadow'
                : 'text-slate-400 hover:text-white'
            }`}
          >
            🛒 ซื้อไอเทม ({merchant.shopItems.length})
          </button>
          <button
            type="button"
            onClick={() => {
              setTab('sell');
              setFeedback(null);
            }}
            className={`rounded-lg py-2 text-xs sm:text-sm font-bold transition cursor-pointer ${
              tab === 'sell'
                ? 'bg-gradient-to-r from-amber-500 to-fuchsia-600 text-white shadow'
                : 'text-slate-400 hover:text-white'
            }`}
          >
            💰 ขายของ ({selfState.inventory.length})
          </button>
          {canUpgrade && (
            <button
              type="button"
              onClick={() => {
                setTab('upgrade');
                setFeedback(null);
              }}
              className={`rounded-lg py-2 text-xs sm:text-sm font-bold transition cursor-pointer ${
                tab === 'upgrade'
                  ? 'bg-gradient-to-r from-fuchsia-600 to-cyan-600 text-white shadow'
                  : 'text-slate-400 hover:text-white'
              }`}
            >
              ⚒️ ตีบวก (+1 ถึง +10)
            </button>
          )}
        </div>

        {feedback && (
          <div
            className={`mt-3 rounded-xl border px-3.5 py-2 text-xs font-semibold ${
              feedback.kind === 'ok'
                ? 'border-emerald-500/45 bg-emerald-500/15 text-emerald-200'
                : 'border-rose-500/45 bg-rose-500/15 text-rose-200'
            }`}
          >
            {feedback.text}
          </div>
        )}

        {/* Body */}
        <div className="mt-4 flex-1 overflow-y-auto pr-1">
          {/* BUY TAB */}
          {tab === 'buy' && (
            <div className="space-y-3">
              {hasClassEquipment && (
                <div className="rounded-xl border border-cyan-500/35 bg-cyan-950/20 p-2.5 flex flex-wrap items-center justify-between gap-2 text-xs">
                  <div className="text-cyan-200">
                    <span className="font-bold">🔒 กฎอุปกรณ์ประจำอาชีพ:</span>{' '}
                    สวมใส่ได้เฉพาะสาย <span className="font-black text-white">{JOBS[JOBS[selfState.job].family].nameTh}</span> (ยา/ไอเทมใช้งานใช้ได้ทุกอาชีพ)
                  </div>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => setFilterMyClassOnly(true)}
                      className={`rounded-lg px-2.5 py-1 text-[11px] font-bold cursor-pointer ${
                        filterMyClassOnly
                          ? 'bg-cyan-500 text-slate-950'
                          : 'border border-slate-700 bg-slate-900 text-slate-300 hover:text-white'
                      }`}
                    >
                      เฉพาะสายอาชีพฉัน
                    </button>
                    <button
                      type="button"
                      onClick={() => setFilterMyClassOnly(false)}
                      className={`rounded-lg px-2.5 py-1 text-[11px] font-bold cursor-pointer ${
                        !filterMyClassOnly
                          ? 'bg-amber-500 text-slate-950'
                          : 'border border-slate-700 bg-slate-900 text-slate-300 hover:text-white'
                      }`}
                    >
                      แสดงทั้งหมด ({merchant.shopItems.length})
                    </button>
                  </div>
                </div>
              )}

              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                {merchant.shopItems
                  .filter((itemId) => {
                    if (!filterMyClassOnly) return true;
                    const eff = ITEMS[itemId].effect;
                    return eff.type !== 'equip' || canJobEquip(selfState.job, eff.jobs);
                  })
                  .map((itemId) => {
                    const def = ITEMS[itemId];
                    const price = def.buyPrice ?? 0;
                    const owned = selfState.inventory.find((e) => e.itemId === itemId)?.quantity ?? 0;
                    const alreadyOwnedGear = !def.stackable && owned >= 1;
                    const canAfford1 = !busy && !alreadyOwnedGear && selfState.gold >= price;
                    const canAfford5 = !busy && def.stackable && selfState.gold >= price * 5;
                    const isEquip = def.effect.type === 'equip';
                    const isConsumable =
                      def.effect.type === 'heal_hp' ||
                      def.effect.type === 'heal_sp' ||
                      def.effect.type === 'heal_both';
                    const isJobCompatible =
                      def.effect.type !== 'equip' || canJobEquip(selfState.job, def.effect.jobs);
                    const requiredJobName =
                      def.effect.type === 'equip' && def.effect.jobs[0]
                        ? JOBS[def.effect.jobs[0]].nameTh
                        : null;

                    return (
                      <div
                        key={itemId}
                        className={`rounded-xl border p-3.5 flex flex-col justify-between gap-2.5 ${
                          isEquip && !isJobCompatible
                            ? 'border-rose-900/60 bg-slate-900/45 opacity-80'
                            : 'border-slate-800 bg-slate-900/75'
                        }`}
                      >
                        <div>
                          <div className="flex items-start justify-between gap-2">
                            <div>
                              <div className="text-sm font-black text-white flex items-center gap-1.5 flex-wrap">
                                {def.effect.type === 'equip' && (
                                  <span className="rounded bg-slate-800 border border-slate-700 px-1.5 py-0.2 text-[10px] font-bold text-amber-200">
                                    {SLOT_BADGE[def.effect.slot]}
                                  </span>
                                )}
                                <span>{def.name}</span>
                                {owned > 0 && (
                                  <span className="rounded bg-slate-800 px-1.5 py-0.2 text-[10px] font-mono text-cyan-300">
                                    มี ×{owned}
                                  </span>
                                )}
                              </div>
                              <div className="text-xs text-slate-400">{def.nameTh}</div>
                            </div>
                            <span className="rounded-lg bg-amber-500/20 border border-amber-400/40 px-2 py-0.5 text-xs font-black text-amber-300 shrink-0">
                              {price.toLocaleString()} G
                            </span>
                          </div>
                          <p className="mt-1.5 text-xs text-slate-300">{def.description}</p>
                          {def.effect.type === 'equip' && (
                            <div className="mt-1.5 flex flex-wrap items-center gap-1.5 text-[11px]">
                              <span className="rounded bg-cyan-950/60 border border-cyan-500/30 px-2 py-0.5 text-cyan-200">
                                {formatMods(def.effect.bonus)}
                              </span>
                              {requiredJobName && (
                                <span
                                  className={`rounded px-2 py-0.5 font-bold ${
                                    isJobCompatible
                                      ? 'bg-emerald-950/60 border border-emerald-500/40 text-emerald-300'
                                      : 'bg-rose-950/60 border border-rose-500/40 text-rose-300'
                                  }`}
                                >
                                  {isJobCompatible
                                    ? `✅ เฉพาะสาย ${requiredJobName}`
                                    : `🔒 ใส่ไม่ได้ (เฉพาะ ${requiredJobName})`}
                                </span>
                              )}
                            </div>
                          )}
                          {isConsumable && (
                            <div className="mt-1.5 flex flex-wrap items-center gap-1.5 text-[11px]">
                              <span className="rounded bg-emerald-950/60 border border-emerald-500/40 px-2 py-0.5 font-bold text-emerald-300">
                                ✅ ไอเทมใช้งาน ใช้ได้ทุกอาชีพ
                              </span>
                            </div>
                          )}
                        </div>

                        <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-800">
                          {def.stackable && (
                            <button
                              type="button"
                              disabled={!canAfford5}
                              onClick={() => void handleBuy(itemId, 5)}
                              className="rounded-lg border border-amber-400/45 bg-amber-500/15 px-3 py-1.5 text-xs font-bold text-amber-200 hover:bg-amber-500/25 disabled:opacity-35 cursor-pointer"
                            >
                              ซื้อ ×5 ({(price * 5).toLocaleString()} G)
                            </button>
                          )}
                          <button
                            type="button"
                            disabled={!canAfford1}
                            onClick={() => void handleBuy(itemId, 1)}
                            className="rounded-lg bg-gradient-to-r from-amber-500 to-fuchsia-600 px-3.5 py-1.5 text-xs font-black text-white hover:brightness-110 disabled:opacity-35 cursor-pointer"
                          >
                            {alreadyOwnedGear ? 'มีในกระเป๋าแล้ว' : 'ซื้อ ×1'}
                          </button>
                        </div>
                      </div>
                    );
                  })}
              </div>
            </div>
          )}

          {/* SELL TAB */}
          {tab === 'sell' && (
            <div className="space-y-3">
              <div className="rounded-xl border border-amber-500/35 bg-amber-950/25 p-3 flex flex-wrap items-center justify-between gap-2">
                <div className="text-xs text-amber-200">
                  <span className="font-bold">ขายไอเทมขยะ (Etc) ทั้งหมดในคลิกเดียว:</span>{' '}
                  {junkItems.length > 0
                    ? `${junkItems.reduce((s, e) => s + e.quantity, 0)} ชิ้น = +${junkTotalGold.toLocaleString()} Gold`
                    : 'ไม่มีไอเทมขยะในกระเป๋า'}
                </div>
                <button
                  type="button"
                  disabled={busy || junkItems.length === 0}
                  onClick={() => void handleSellAllJunk()}
                  className="rounded-lg bg-amber-500 px-4 py-1.5 text-xs font-black text-slate-950 hover:bg-amber-400 disabled:opacity-35 cursor-pointer"
                >
                  ขายขยะทั้งหมด
                </button>
              </div>

              {selfState.inventory.length === 0 ? (
                <p className="text-sm text-slate-500 italic py-10 text-center">
                  ไม่มีไอเทมในกระเป๋าสำหรับขาย
                </p>
              ) : (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
                  {selfState.inventory.map((entry) => {
                    const def = ITEMS[entry.itemId];
                    return (
                      <div
                        key={entry.itemId}
                        className="rounded-xl border border-slate-800 bg-slate-900/75 p-3 flex items-center justify-between gap-3"
                      >
                        <div className="min-w-0">
                          <div className="text-xs font-bold text-white truncate">
                            {entry.upgradeLevel > 0 && (
                              <span className="text-amber-300 mr-1">+{entry.upgradeLevel}</span>
                            )}
                            {def.name}{' '}
                            <span className="text-cyan-300 font-mono">×{entry.quantity}</span>
                          </div>
                          <div className="text-[11px] text-slate-400">
                            {def.nameTh} • ราคาขาย {def.sellPrice.toLocaleString()} G/ชิ้น
                          </div>
                        </div>

                        {entry.equipped ? (
                          <span className="rounded bg-slate-800 px-2.5 py-1 text-[10px] font-bold text-slate-400 shrink-0">
                            สวมใส่อยู่
                          </span>
                        ) : (
                          <div className="flex gap-1.5 shrink-0">
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() => void handleSell(entry.itemId, 1)}
                              className="rounded-lg border border-amber-400/40 bg-amber-500/15 px-2.5 py-1 text-[11px] font-bold text-amber-200 hover:bg-amber-500/25 disabled:opacity-40 cursor-pointer"
                            >
                              ขาย ×1
                            </button>
                            {entry.quantity > 1 && (
                              <button
                                type="button"
                                disabled={busy}
                                onClick={() => void handleSell(entry.itemId, entry.quantity)}
                                className="rounded-lg bg-amber-500/85 px-2.5 py-1 text-[11px] font-black text-slate-950 hover:bg-amber-400 disabled:opacity-40 cursor-pointer"
                              >
                                ขายหมด
                              </button>
                            )}
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          {/* UPGRADE TAB (+1 to +10) */}
          {tab === 'upgrade' && (
            <div className="grid grid-cols-1 md:grid-cols-5 gap-4">
              {/* Equipment List */}
              <div className="md:col-span-2 space-y-2">
                <div className="text-xs font-bold text-slate-400">
                  เลือกอุปกรณ์ที่ต้องการตีบวก ({equipmentEntries.length})
                </div>
                {equipmentEntries.length === 0 ? (
                  <p className="rounded-xl border border-slate-800 bg-slate-900/50 p-4 text-xs text-slate-500 italic">
                    ยังไม่มีอาวุธ/เกราะในกระเป๋า — ซื้อได้จากแท็บ "ซื้อไอเทม" หรือล่ามอนสเตอร์
                  </p>
                ) : (
                  equipmentEntries.map((entry) => {
                    const def = ITEMS[entry.itemId];
                    const active = selectedUpgradeEntry?.itemId === entry.itemId;
                    return (
                      <button
                        key={entry.itemId}
                        type="button"
                        onClick={() => {
                          setSelectedUpgradeId(entry.itemId);
                          setFeedback(null);
                        }}
                        className={`w-full rounded-xl border p-3 text-left transition cursor-pointer ${
                          active
                            ? 'border-fuchsia-400 bg-fuchsia-950/35 shadow-[0_0_18px_rgba(217,70,239,0.2)]'
                            : 'border-slate-800 bg-slate-900/70 hover:border-slate-600'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-xs font-black text-white">
                            {entry.upgradeLevel > 0 && (
                              <span className="text-amber-300 mr-1">+{entry.upgradeLevel}</span>
                            )}
                            {def.name}
                          </span>
                          {entry.equipped && (
                            <span className="rounded bg-cyan-500/20 px-1.5 py-0.2 text-[9px] font-black text-cyan-200">
                              สวมใส่อยู่
                            </span>
                          )}
                        </div>
                        <div className="text-[11px] text-slate-400 mt-0.5">{def.nameTh}</div>
                      </button>
                    );
                  })
                )}
              </div>

              {/* Upgrade Forge Panel */}
              <div className="md:col-span-3 rounded-2xl border border-fuchsia-500/35 bg-slate-900/70 p-4 flex flex-col justify-between gap-4">
                {selectedUpgradeEntry && ITEMS[selectedUpgradeEntry.itemId].effect.type === 'equip' ? (
                  (() => {
                    const def = ITEMS[selectedUpgradeEntry.itemId];
                    const eff = def.effect;
                    if (eff.type !== 'equip') return null;

                    const lv = selectedUpgradeEntry.upgradeLevel;
                    const isMax = lv >= MAX_UPGRADE_LEVEL;
                    const ratePct = Math.round(upgradeSuccessRate(lv) * 100);
                    const cost = upgradeGoldCost(lv);
                    const curBonus = mergeModifiers(eff.bonus, upgradeBonusForSlot(eff.slot, lv));
                    const nextBonus = isMax
                      ? curBonus
                      : mergeModifiers(eff.bonus, upgradeBonusForSlot(eff.slot, lv + 1));
                    const isSafe = lv < UPGRADE_SAFE_LEVEL;

                    return (
                      <>
                        <div className="space-y-3">
                          <div className="flex items-center justify-between">
                            <div>
                              <div className="text-lg font-black text-white">
                                {lv > 0 && <span className="text-amber-300 mr-1">+{lv}</span>}
                                {def.name}
                              </div>
                              <div className="text-xs text-slate-400">{def.nameTh}</div>
                            </div>
                            <span className="rounded-xl border border-fuchsia-400/50 bg-fuchsia-500/15 px-3 py-1 font-mono text-sm font-black text-fuchsia-200">
                              {isMax ? 'MAX +10' : `+${lv} → +${lv + 1}`}
                            </span>
                          </div>

                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-xs">
                            <div className="rounded-xl border border-slate-800 bg-slate-950/75 p-3">
                              <div className="text-[10px] uppercase text-slate-400 font-bold">
                                พลังปัจจุบัน (+{lv})
                              </div>
                              <div className="mt-1 font-bold text-slate-200">
                                {formatMods(curBonus)}
                              </div>
                            </div>
                            <div className="rounded-xl border border-cyan-500/40 bg-cyan-950/25 p-3">
                              <div className="text-[10px] uppercase text-cyan-300 font-bold">
                                {isMax ? 'ระดับสูงสุดแล้ว' : `พลังเมื่อสำเร็จ (+${lv + 1})`}
                              </div>
                              <div className="mt-1 font-bold text-cyan-200">
                                {formatMods(nextBonus)}
                              </div>
                            </div>
                          </div>

                          {!isMax && (
                            <div className="rounded-xl border border-slate-800 bg-slate-950/80 p-3 flex flex-wrap items-center justify-between gap-2 text-xs">
                              <div>
                                โอกาสสำเร็จ:{' '}
                                <span
                                  className={`font-mono font-black ${
                                    isSafe ? 'text-emerald-300' : 'text-amber-300'
                                  }`}
                                >
                                  {ratePct}%
                                </span>
                                <span className="ml-2 text-[11px] text-slate-400">
                                  {isSafe
                                    ? '(Safe Zone: ปลอดภัย 100%)'
                                    : '(หากพลาดลดระดับ -1 ไม่แตกหาย)'}
                                </span>
                              </div>
                              <div className="font-mono font-black text-amber-300">
                                ค่าตีบวก: {cost.toLocaleString()} G
                              </div>
                            </div>
                          )}
                        </div>

                        <button
                          type="button"
                          disabled={busy || isMax || selfState.gold < cost}
                          onClick={() => void handleUpgrade(selectedUpgradeEntry.itemId)}
                          className="w-full rounded-xl bg-gradient-to-r from-amber-500 via-fuchsia-600 to-cyan-600 py-3 text-sm font-black text-white shadow-lg hover:brightness-110 disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer"
                        >
                          {isMax
                            ? '✨ ตีบวกเต็ม +10 แล้ว ✨'
                            : busy
                              ? 'กำลังตีบวก...'
                              : `⚒️ ตีบวกเป็น +${lv + 1} (ใช้ ${cost.toLocaleString()} G)`}
                        </button>
                      </>
                    );
                  })()
                ) : (
                  <p className="text-xs text-slate-500 italic text-center my-auto">
                    เลือกอาวุธหรือเกราะทางซ้ายเพื่อเริ่มตีบวก (+1 ถึง +10)
                  </p>
                )}
              </div>
            </div>
          )}
        </div>
      </RpgPanel>
    </div>
  );
}
