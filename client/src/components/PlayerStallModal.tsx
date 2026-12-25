import { useEffect, useMemo, useState } from 'react';
import {
  ITEMS,
  STALL_MAX_ITEMS,
  STALL_TITLE_MAX,
} from '@game/shared';
import type {
  ItemId,
  PlayerStallDetail,
  PlayerStallSummary,
  SelfState,
} from '@game/shared';
import { soundEngine } from '../lib/audio';
import { requestWithAck, type GameClientSocket } from '../lib/socket';
import { GameIcon, RpgPanel } from './ui';

interface PlayerStallModalProps {
  readonly socket: GameClientSocket;
  readonly selfState: SelfState;
  readonly myStall: PlayerStallDetail | null;
  readonly mapStalls: readonly PlayerStallSummary[];
  readonly initialViewOwnerId: string | null;
  readonly onNotify: (message: string) => void;
  readonly onClose: () => void;
}

interface DraftStallItem {
  readonly itemId: ItemId;
  readonly quantity: number;
  readonly priceGold: number;
}

type StallTab = 'my_stall' | 'browse';

export function PlayerStallModal({
  socket,
  selfState,
  myStall,
  mapStalls,
  initialViewOwnerId,
  onNotify,
  onClose,
}: PlayerStallModalProps) {
  const [tab, setTab] = useState<StallTab>(initialViewOwnerId ? 'browse' : 'my_stall');
  const [title, setTitle] = useState<string>(
    () => myStall?.title ?? `ร้านของ ${selfState.name}`,
  );
  const [draftItems, setDraftItems] = useState<DraftStallItem[]>([]);
  const [selectedBagItem, setSelectedBagItem] = useState<ItemId | ''>('');
  const [addQty, setAddQty] = useState<string>('1');
  const [addPrice, setAddPrice] = useState<string>('100');

  const [viewedStall, setViewedStall] = useState<PlayerStallDetail | null>(null);
  const [buyQtys, setBuyQtys] = useState<Record<number, number>>({});
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);

  const sellableBag = useMemo(
    () => selfState.inventory.filter((e) => !e.equipped && e.quantity > 0),
    [selfState.inventory],
  );

  const otherStalls = useMemo(
    () => mapStalls.filter((s) => s.ownerId !== selfState.characterId),
    [mapStalls, selfState.characterId],
  );

  const loadStallDetail = async (ownerId: string): Promise<void> => {
    setBusy(true);
    setFeedback(null);
    try {
      const res = await requestWithAck<PlayerStallDetail>((ack) =>
        socket.emit('stall:view', { ownerId }, ack),
      );
      if (!res.ok) {
        setFeedback(res.error);
        setViewedStall(null);
      } else {
        setViewedStall(res.data);
        setTab('browse');
      }
    } finally {
      setBusy(false);
    }
  };

  useEffect(() => {
    if (initialViewOwnerId && initialViewOwnerId !== selfState.characterId) {
      void loadStallDetail(initialViewOwnerId);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initialViewOwnerId]);

  const handleAddDraft = (): void => {
    if (!selectedBagItem) return;
    const inv = sellableBag.find((e) => e.itemId === selectedBagItem);
    if (!inv) return;
    const alreadyDrafted = draftItems
      .filter((d) => d.itemId === selectedBagItem)
      .reduce((acc, d) => acc + d.quantity, 0);
    const maxAvail = inv.quantity - alreadyDrafted;
    const qty = Math.max(1, Math.min(maxAvail, Number.parseInt(addQty, 10) || 1));
    const priceGold = Math.max(1, Number.parseInt(addPrice, 10) || 1);

    if (maxAvail <= 0) {
      setFeedback('จำนวนไอเทมชิ้นนี้ในกระเป๋าถูกวางครบแล้ว');
      return;
    }
    if (draftItems.length >= STALL_MAX_ITEMS) {
      setFeedback(`ตั้งขายได้สูงสุด ${STALL_MAX_ITEMS} รายการต่อร้าน`);
      return;
    }

    setFeedback(null);
    setDraftItems((prev) => [...prev, { itemId: selectedBagItem, quantity: qty, priceGold }]);
    soundEngine.play('pickup');
  };

  const handleOpenStall = async (): Promise<void> => {
    if (busy) return;
    setBusy(true);
    setFeedback(null);
    try {
      const res = await requestWithAck<PlayerStallDetail>((ack) =>
        socket.emit(
          'stall:open',
          {
            title: title.trim(),
            items: draftItems,
          },
          ack,
        ),
      );
      if (!res.ok) {
        setFeedback(res.error);
      } else {
        soundEngine.play('levelUp');
        onNotify(`🏪 เปิดร้านค้า "${res.data.title}" เรียบร้อย! ป้ายร้านแสดงบนหัวให้ผู้เล่นอื่นคลิกซื้อได้ทันที`);
      }
    } finally {
      setBusy(false);
    }
  };

  const handleCloseStall = async (): Promise<void> => {
    if (busy) return;
    setBusy(true);
    setFeedback(null);
    try {
      await requestWithAck<{ closed: true }>((ack) => socket.emit('stall:close', ack));
      onNotify('🏪 ปิดร้านค้าส่วนตัวเรียบร้อยแล้ว');
    } finally {
      setBusy(false);
    }
  };

  const handleBuySlot = async (slotIndex: number, maxQty: number): Promise<void> => {
    if (busy || !viewedStall) return;
    const qty = Math.max(1, Math.min(maxQty, buyQtys[slotIndex] ?? 1));
    setBusy(true);
    setFeedback(null);
    try {
      const res = await requestWithAck<{ stall: PlayerStallDetail | null; state: SelfState }>(
        (ack) =>
          socket.emit(
            'stall:buy',
            { ownerId: viewedStall.ownerId, slotIndex, quantity: qty },
            ack,
          ),
      );
      if (!res.ok) {
        setFeedback(res.error);
      } else {
        soundEngine.play('pickup');
        setViewedStall(res.data.stall);
        onNotify(
          res.data.stall === null
            ? '🛒 ซื้อสินค้าสำเร็จ! ร้านนี้ขายหมดสต็อกแล้ว'
            : '🛒 ซื้อสินค้าจากร้านค้าผู้เล่นสำเร็จ!',
        );
      }
    } finally {
      setBusy(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 backdrop-blur-sm p-3 sm:p-4"
      onClick={onClose}
    >
      <RpgPanel
        variant="modal"
        animate
        className="w-full max-w-3xl max-h-[90vh] flex flex-col p-4 sm:p-5 overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-center justify-between gap-2 border-b border-[var(--ui-border-gold-dark)]/75 pb-3">
          <div>
            <h2 className="font-display text-base sm:text-lg font-black text-amber-200">
              🏪 ร้านค้าผู้เล่นส่วนตัว (Player Vending Stall)
            </h2>
            <p className="text-[11px] text-slate-400">
              ตั้งร้านขายไอเทมบนหัวตัวละครให้ผู้เล่นในแมปคลิกซื้อได้ทันที (ฟรีภาษี 0%) • Gold ของคุณ:{' '}
              <span className="font-mono font-bold text-amber-200">
                {selfState.gold.toLocaleString()} G
              </span>
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-xl border border-slate-700 bg-slate-900 px-3 py-1.5 text-xs font-bold text-slate-300 hover:text-white cursor-pointer"
          >
            ปิด
          </button>
        </div>

        {/* Mode Tabs */}
        <div className="mt-3 grid grid-cols-2 gap-1.5 rounded-xl bg-slate-900 p-1 border border-slate-800">
          <button
            type="button"
            onClick={() => {
              setTab('my_stall');
              setFeedback(null);
            }}
            className={`rounded-lg py-2 text-xs font-black transition cursor-pointer ${
              tab === 'my_stall'
                ? 'bg-gradient-to-r from-amber-500 to-fuchsia-600 text-white shadow'
                : 'text-slate-400 hover:text-white'
            }`}
          >
            🏪 ตั้งร้านของฉัน {myStall ? '(กำลังเปิดขาย)' : ''}
          </button>
          <button
            type="button"
            onClick={() => {
              setTab('browse');
              setFeedback(null);
            }}
            className={`rounded-lg py-2 text-xs font-black transition cursor-pointer ${
              tab === 'browse'
                ? 'bg-gradient-to-r from-cyan-600 to-emerald-600 text-white shadow'
                : 'text-slate-400 hover:text-white'
            }`}
          >
            🛍️ ร้านค้าผู้เล่นในแมป ({otherStalls.length})
          </button>
        </div>

        {feedback && (
          <div className="mt-2.5 rounded-xl border border-rose-500/45 bg-rose-500/15 px-3.5 py-2 text-xs text-rose-200">
            {feedback}
          </div>
        )}

        {/* TAB 1: MY STALL */}
        {tab === 'my_stall' && (
          <div className="mt-3.5 flex-1 overflow-y-auto space-y-3 pr-0.5">
            {myStall ? (
              <div className="rounded-2xl border border-emerald-400/60 bg-emerald-950/20 p-4 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <span className="rounded-full bg-emerald-400 px-2.5 py-0.5 text-[10px] font-black text-slate-950">
                      ● กำลังเปิดขายอยู่บนแผนที่
                    </span>
                    <h3 className="mt-1.5 text-base font-black text-white">🏪 {myStall.title}</h3>
                    <p className="text-[11px] text-slate-300">
                      ผู้เล่นอื่นในแมปสามารถคลิกป้ายร้านบนหัวคุณเพื่อซื้อของได้ทันที (หากเดินขยับตัวร้านจะปิดอัตโนมัติ)
                    </p>
                  </div>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => void handleCloseStall()}
                    className="rounded-xl border border-rose-500/70 bg-rose-600/80 px-4 py-2 text-xs font-black text-white hover:bg-rose-500 cursor-pointer"
                  >
                    ปิดร้านค้า
                  </button>
                </div>

                <div className="space-y-1.5">
                  {myStall.items.map((slot) => {
                    const def = ITEMS[slot.itemId];
                    const plus = slot.upgradeLevel > 0 ? `+${slot.upgradeLevel} ` : '';
                    return (
                      <div
                        key={slot.slotIndex}
                        className="flex items-center justify-between gap-2 rounded-xl border border-slate-800 bg-slate-950/80 px-3 py-2 text-xs"
                      >
                        <div className="font-bold text-white truncate">
                          <span className="text-amber-300">{plus}</span>
                          {def.nameTh}{' '}
                          <span className="text-cyan-300 font-mono">×{slot.quantity}</span>
                        </div>
                        <span className="font-mono font-black text-amber-300 shrink-0">
                          {slot.priceGold.toLocaleString()} G / ชิ้น
                        </span>
                      </div>
                    );
                  })}
                </div>
              </div>
            ) : (
              <div className="space-y-3">
                {/* Shop Name */}
                <div className="rounded-xl border border-slate-800 bg-slate-900/75 p-3">
                  <label className="block text-xs font-bold text-amber-300 mb-1.5">
                    🏷️ ชื่อป้ายร้านค้า (แสดงบนหัวตัวละครในแผนที่)
                  </label>
                  <input
                    type="text"
                    maxLength={STALL_TITLE_MAX}
                    value={title}
                    onChange={(e) => setTitle(e.target.value)}
                    placeholder="เช่น ขายยาถูก / ดาบ+5 ร้อนๆ"
                    className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3.5 py-2 text-sm text-white focus:border-amber-400 focus:outline-none select-text"
                  />
                </div>

                {/* Add Item to Stall */}
                <div className="rounded-xl border border-slate-800 bg-slate-900/75 p-3 space-y-2.5">
                  <div className="text-xs font-black text-cyan-300">
                    ➕ เลือกไอเทมจากกระเป๋ามาวางขาย (สูงสุด {STALL_MAX_ITEMS} รายการ)
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-[1.6fr_0.7fr_1fr_auto] gap-2">
                    <select
                      value={selectedBagItem}
                      onChange={(e) => {
                        const val = e.target.value as ItemId | '';
                        setSelectedBagItem(val);
                        if (val) {
                          setAddPrice(String(Math.max(10, ITEMS[val].sellPrice * 2)));
                          setAddQty('1');
                        }
                      }}
                      className="rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-white focus:border-cyan-400 focus:outline-none"
                    >
                      <option value="">-- เลือกไอเทม (ที่ไม่ได้สวมใส่) --</option>
                      {sellableBag.map((entry) => {
                        const def = ITEMS[entry.itemId];
                        const plus = entry.upgradeLevel > 0 ? `+${entry.upgradeLevel} ` : '';
                        return (
                          <option key={entry.itemId} value={entry.itemId}>
                            {plus}
                            {def.nameTh} (มี ×{entry.quantity})
                          </option>
                        );
                      })}
                    </select>
                    <input
                      type="number"
                      min={1}
                      value={addQty}
                      onChange={(e) => setAddQty(e.target.value)}
                      placeholder="จำนวน"
                      className="rounded-xl border border-slate-700 bg-slate-950 px-2.5 py-2 font-mono text-xs text-white focus:border-cyan-400 focus:outline-none"
                    />
                    <input
                      type="number"
                      min={1}
                      value={addPrice}
                      onChange={(e) => setAddPrice(e.target.value)}
                      placeholder="ราคา/ชิ้น (G)"
                      className="rounded-xl border border-slate-700 bg-slate-950 px-2.5 py-2 font-mono text-xs text-amber-200 focus:border-amber-400 focus:outline-none"
                    />
                    <button
                      type="button"
                      disabled={!selectedBagItem}
                      onClick={handleAddDraft}
                      className="rounded-xl bg-cyan-500 px-3.5 py-2 text-xs font-black text-slate-950 hover:bg-cyan-400 disabled:opacity-40 cursor-pointer"
                    >
                      + วางขาย
                    </button>
                  </div>
                </div>

                {/* Draft List */}
                <div className="rounded-xl border border-slate-800 bg-slate-900/75 p-3 space-y-2">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-black text-white">
                      📋 รายการสินค้าที่จะเปิดขาย ({draftItems.length}/{STALL_MAX_ITEMS})
                    </span>
                    {draftItems.length > 0 && (
                      <button
                        type="button"
                        onClick={() => setDraftItems([])}
                        className="text-[11px] text-rose-300 hover:text-rose-200 cursor-pointer"
                      >
                        ล้างทั้งหมด
                      </button>
                    )}
                  </div>
                  {draftItems.length === 0 ? (
                    <div className="rounded-xl border border-dashed border-slate-700 py-6 text-center text-xs text-slate-500">
                      ยังไม่มีสินค้าในรายการ — เลือกไอเทมด้านบนแล้วกด &quot;+ วางขาย&quot;
                    </div>
                  ) : (
                    <div className="space-y-1.5">
                      {draftItems.map((item, idx) => {
                        const def = ITEMS[item.itemId];
                        return (
                          <div
                            key={`${item.itemId}_${idx}`}
                            className="flex items-center justify-between gap-2 rounded-xl border border-slate-800 bg-slate-950/80 px-3 py-1.5 text-xs"
                          >
                            <span className="font-bold text-white truncate">
                              {def.nameTh}{' '}
                              <span className="text-cyan-300 font-mono">×{item.quantity}</span>
                            </span>
                            <div className="flex items-center gap-2 shrink-0">
                              <span className="font-mono font-bold text-amber-300">
                                {item.priceGold.toLocaleString()} G/ชิ้น
                              </span>
                              <button
                                type="button"
                                onClick={() =>
                                  setDraftItems((prev) => prev.filter((_, i) => i !== idx))
                                }
                                className="rounded px-1.5 py-0.5 text-[10px] text-rose-300 hover:bg-rose-500/20 cursor-pointer"
                              >
                                ลบ
                              </button>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>

                <button
                  type="button"
                  disabled={busy || draftItems.length === 0 || title.trim().length < 2}
                  onClick={() => void handleOpenStall()}
                  className="w-full rounded-xl bg-gradient-to-r from-amber-500 via-fuchsia-600 to-cyan-600 py-3 text-sm font-black text-white shadow-lg hover:brightness-110 disabled:opacity-40 cursor-pointer"
                >
                  {busy ? 'กำลังเปิดร้าน...' : '🏪 เปิดร้านค้าบนแผนที่ทันที!'}
                </button>
              </div>
            )}
          </div>
        )}

        {/* TAB 2: BROWSE OTHER PLAYER STALLS */}
        {tab === 'browse' && (
          <div className="mt-3.5 flex-1 overflow-y-auto grid grid-cols-1 md:grid-cols-[0.95fr_1.35fr] gap-3 pr-0.5">
            {/* Stall List in Current Map */}
            <div className="rounded-2xl border border-slate-800 bg-slate-900/75 p-3 space-y-2">
              <div className="text-xs font-black text-cyan-300">
                🏪 ร้านค้าที่เปิดอยู่ในแมปนี้ ({otherStalls.length})
              </div>
              {otherStalls.length === 0 ? (
                <div className="py-8 text-center text-xs text-slate-500">
                  ยังไม่มีผู้เล่นคนอื่นตั้งร้านในแมปนี้
                </div>
              ) : (
                <div className="space-y-1.5">
                  {otherStalls.map((s) => {
                    const active = viewedStall?.ownerId === s.ownerId;
                    return (
                      <button
                        key={s.ownerId}
                        type="button"
                        onClick={() => void loadStallDetail(s.ownerId)}
                        className={`w-full rounded-xl border p-2.5 text-left transition cursor-pointer ${
                          active
                            ? 'border-amber-400 bg-amber-950/35'
                            : 'border-slate-800 bg-slate-950/80 hover:border-cyan-400/60'
                        }`}
                      >
                        <div className="text-xs font-black text-amber-200 truncate">
                          🏪 {s.title}
                        </div>
                        <div className="mt-0.5 flex items-center justify-between text-[10px] text-slate-400">
                          <span>โดย {s.ownerName}</span>
                          <span className="text-emerald-300 font-mono">
                            {s.itemCount} รายการ • เริ่ม {s.minPrice.toLocaleString()} G
                          </span>
                        </div>
                      </button>
                    );
                  })}
                </div>
              )}
            </div>

            {/* Selected Stall Inventory */}
            <div className="rounded-2xl border border-amber-400/40 bg-slate-900/80 p-3 flex flex-col">
              {!viewedStall ? (
                <div className="flex-1 flex items-center justify-center text-xs text-slate-500 py-10 text-center">
                  เลือกร้านค้าทางซ้าย หรือคลิกป้าย 🏪 บนหัวผู้เล่นในฉากเพื่อดูสินค้า
                </div>
              ) : (
                <>
                  <div className="border-b border-slate-800 pb-2 mb-2.5">
                    <div className="text-sm font-black text-amber-300">🏪 {viewedStall.title}</div>
                    <div className="text-[11px] text-slate-400">
                      เจ้าของร้าน: <span className="text-white font-bold">{viewedStall.ownerName}</span>
                    </div>
                  </div>
                  <div className="space-y-2 flex-1 overflow-y-auto pr-0.5">
                    {viewedStall.items.map((slot) => {
                      const def = ITEMS[slot.itemId];
                      const plus = slot.upgradeLevel > 0 ? `+${slot.upgradeLevel} ` : '';
                      const qty = Math.max(1, Math.min(slot.quantity, buyQtys[slot.slotIndex] ?? 1));
                      const total = qty * slot.priceGold;
                      const canAfford = selfState.gold >= total;
                      return (
                        <div
                          key={slot.slotIndex}
                          className="rounded-xl border border-slate-800 bg-slate-950/85 p-2.5 space-y-1.5"
                        >
                          <div className="flex items-center justify-between gap-2 text-xs">
                            <div className="flex items-center gap-2 min-w-0">
                              <GameIcon kind="item" id={slot.itemId} size={22} />
                              <div className="min-w-0">
                                <div className="font-black text-white truncate">
                                  <span className="text-amber-300">{plus}</span>
                                  {def.nameTh}{' '}
                                  <span className="text-[10px] text-slate-400">({def.name})</span>
                                </div>
                                <div className="text-[10px] text-slate-400">
                                  เหลือ {slot.quantity} ชิ้น •{' '}
                                  <span className="font-pixel text-[9px] text-amber-300">
                                    {slot.priceGold.toLocaleString()} G / ชิ้น
                                  </span>
                                </div>
                              </div>
                            </div>
                            <div className="flex items-center gap-1.5 shrink-0">
                              {slot.quantity > 1 && (
                                <input
                                  type="number"
                                  min={1}
                                  max={slot.quantity}
                                  value={qty}
                                  onChange={(e) => {
                                    const n = Number.parseInt(e.target.value, 10) || 1;
                                    setBuyQtys((prev) => ({
                                      ...prev,
                                      [slot.slotIndex]: Math.max(1, Math.min(slot.quantity, n)),
                                    }));
                                  }}
                                  className="w-14 rounded-lg border border-slate-700 bg-slate-900 px-2 py-1 font-mono text-xs text-white text-center"
                                />
                              )}
                              <button
                                type="button"
                                disabled={busy || !canAfford}
                                onClick={() => void handleBuySlot(slot.slotIndex, slot.quantity)}
                                className="rounded-lg bg-emerald-500 px-3 py-1.5 text-xs font-black text-slate-950 hover:bg-emerald-400 disabled:opacity-40 cursor-pointer"
                              >
                                ซื้อ ({total.toLocaleString()} G)
                              </button>
                            </div>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </>
              )}
            </div>
          </div>
        )}
      </RpgPanel>
    </div>
  );
}
