import { useEffect, useState } from 'react';
import { ITEMS, MARKET_FEE_RATE, MARKET_MAX_ACTIVE_PER_CHAR } from '@game/shared';
import type { ItemId, MarketListing, SelfState } from '@game/shared';
import { soundEngine } from '../lib/audio';
import { requestWithAck, type GameClientSocket } from '../lib/socket';

interface MarketplaceModalProps {
  readonly socket: GameClientSocket;
  readonly selfState: SelfState;
  readonly onClose: () => void;
}

type MarketTab = 'browse' | 'sell' | 'my_listings';

export function MarketplaceModal({ socket, selfState, onClose }: MarketplaceModalProps) {
  const [tab, setTab] = useState<MarketTab>('browse');
  const [listings, setListings] = useState<MarketListing[]>([]);
  const [loading, setLoading] = useState<boolean>(true);
  const [busy, setBusy] = useState<boolean>(false);
  const [search, setSearch] = useState<string>('');
  const [feedback, setFeedback] = useState<{ kind: 'ok' | 'err'; text: string } | null>(null);

  const [sellItemId, setSellItemId] = useState<ItemId | ''>('');
  const [sellQty, setSellQty] = useState<number>(1);
  const [sellPrice, setSellPrice] = useState<number>(100);

  const loadListings = async (): Promise<void> => {
    setLoading(true);
    const res = await requestWithAck<MarketListing[]>((ack) => socket.emit('market:list', ack));
    setLoading(false);
    if (res.ok) {
      setListings(res.data);
    } else {
      setFeedback({ kind: 'err', text: res.error });
    }
  };

  useEffect(() => {
    void loadListings();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const sellableBagItems = selfState.inventory.filter((e) => !e.equipped && e.quantity > 0);
  const selectedSellEntry =
    sellableBagItems.find((e) => e.itemId === sellItemId) ?? sellableBagItems[0] ?? null;

  const myListings = listings.filter((l) => l.sellerCharacterId === selfState.characterId);
  const browseListings = listings.filter((l) => {
    if (!search.trim()) return true;
    const q = search.trim().toLowerCase();
    const def = ITEMS[l.itemId];
    return (
      def.name.toLowerCase().includes(q) ||
      def.nameTh.toLowerCase().includes(q) ||
      l.sellerName.toLowerCase().includes(q)
    );
  });

  const handleBuy = async (listing: MarketListing): Promise<void> => {
    setBusy(true);
    setFeedback(null);
    const res = await requestWithAck<{ listings: MarketListing[]; state: SelfState }>((ack) =>
      socket.emit('market:buy', { listingId: listing.id }, ack),
    );
    setBusy(false);
    if (!res.ok) {
      setFeedback({ kind: 'err', text: res.error });
    } else {
      soundEngine.play('pickup');
      setListings(res.data.listings);
      setFeedback({
        kind: 'ok',
        text: `ซื้อ ${ITEMS[listing.itemId].nameTh} ×${listing.quantity} จาก ${listing.sellerName} สำเร็จ!`,
      });
    }
  };

  const handleCancel = async (listing: MarketListing): Promise<void> => {
    setBusy(true);
    setFeedback(null);
    const res = await requestWithAck<{ listings: MarketListing[]; state: SelfState }>((ack) =>
      socket.emit('market:cancel', { listingId: listing.id }, ack),
    );
    setBusy(false);
    if (!res.ok) {
      setFeedback({ kind: 'err', text: res.error });
    } else {
      soundEngine.play('pickup');
      setListings(res.data.listings);
      setFeedback({
        kind: 'ok',
        text: `ยกเลิกประกาศขายและรับ ${ITEMS[listing.itemId].nameTh} ×${listing.quantity} คืนเข้ากระเป๋าแล้ว`,
      });
    }
  };

  const handleCreateListing = async (): Promise<void> => {
    if (!selectedSellEntry) return;
    setBusy(true);
    setFeedback(null);
    const qty = Math.max(1, Math.min(selectedSellEntry.quantity, Math.floor(sellQty)));
    const price = Math.max(1, Math.floor(sellPrice));

    const res = await requestWithAck<{ listing: MarketListing; state: SelfState }>((ack) =>
      socket.emit('market:sell', { itemId: selectedSellEntry.itemId, quantity: qty, priceGold: price }, ack),
    );
    setBusy(false);
    if (!res.ok) {
      setFeedback({ kind: 'err', text: res.error });
    } else {
      soundEngine.play('levelUp');
      setListings((prev) => [res.data.listing, ...prev]);
      setFeedback({
        kind: 'ok',
        text: `ลงขาย ${ITEMS[selectedSellEntry.itemId].nameTh} ×${qty} ในราคา ${price.toLocaleString()} G แล้ว!`,
      });
      setTab('my_listings');
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 backdrop-blur-sm p-4"
      onClick={onClose}
    >
      <div
        className="w-full max-w-4xl max-h-[90vh] flex flex-col rounded-2xl border border-amber-400/55 bg-slate-950/95 p-5 sm:p-6 shadow-[0_0_50px_rgba(251,191,36,0.22)]"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-800 pb-3.5">
          <div>
            <h2 className="text-lg sm:text-xl font-black text-amber-300 flex items-center gap-2">
              ⚖️ ตลาดกลางผู้เล่น (Heartwood Marketplace)
              <span className="rounded bg-amber-500/20 border border-amber-400/50 px-2.5 py-0.5 text-xs font-black text-amber-200">
                {selfState.gold.toLocaleString()} G
              </span>
            </h2>
            <p className="text-xs text-slate-400 mt-0.5">
              ซื้อขายวัตถุดิบขุดแร่ ตัดไม้ ยา และอุปกรณ์กับผู้เล่นจริง • ภาษีตลาด {Math.round(MARKET_FEE_RATE * 100)}% • ตั้งขายได้สูงสุด {MARKET_MAX_ACTIVE_PER_CHAR} รายการ
            </p>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={loading}
              onClick={() => void loadListings()}
              className="rounded-xl border border-cyan-500/40 bg-cyan-500/15 px-3 py-2 text-xs font-bold text-cyan-200 hover:bg-cyan-500/25 cursor-pointer"
            >
              🔄 รีเฟรช
            </button>
            <button
              type="button"
              onClick={onClose}
              className="rounded-xl border border-slate-700 bg-slate-900 px-3.5 py-2 text-xs font-bold text-slate-200 hover:border-amber-400 cursor-pointer"
            >
              ปิด [Esc]
            </button>
          </div>
        </div>

        {/* Tabs */}
        <div className="mt-4 grid grid-cols-3 gap-1.5 rounded-xl border border-slate-800 bg-slate-900/90 p-1">
          {(
            [
              { id: 'browse', label: `🛒 ตลาดทั้งหมด (${listings.length})` },
              { id: 'sell', label: '🏷️ ตั้งขายของฉัน' },
              { id: 'my_listings', label: `📋 รายการของฉัน (${myListings.length}/${MARKET_MAX_ACTIVE_PER_CHAR})` },
            ] as const
          ).map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => {
                setTab(item.id);
                setFeedback(null);
              }}
              className={`rounded-lg py-2 text-xs font-black transition cursor-pointer ${
                tab === item.id
                  ? 'bg-gradient-to-r from-amber-500 to-orange-600 text-slate-950 shadow'
                  : 'text-slate-400 hover:text-white'
              }`}
            >
              {item.label}
            </button>
          ))}
        </div>

        {feedback && (
          <div
            className={`mt-3 rounded-xl border px-3.5 py-2 text-xs font-bold ${
              feedback.kind === 'ok'
                ? 'border-emerald-500/45 bg-emerald-500/15 text-emerald-200'
                : 'border-rose-500/45 bg-rose-500/15 text-rose-200'
            }`}
          >
            {feedback.text}
          </div>
        )}

        <div className="mt-4 flex-1 overflow-y-auto pr-1">
          {/* BROWSE TAB */}
          {tab === 'browse' && (
            <div className="space-y-3">
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="🔍 ค้นหาชื่อไอเทม วัตถุดิบ หรือชื่อผู้ขาย..."
                className="w-full rounded-xl border border-slate-700 bg-slate-900 px-3.5 py-2 text-xs text-white placeholder-slate-500 focus:border-amber-400 focus:outline-none select-text"
              />

              {loading ? (
                <p className="py-10 text-center text-xs text-slate-400 animate-pulse">
                  กำลังโหลดกระดานตลาดกลาง...
                </p>
              ) : browseListings.length === 0 ? (
                <p className="py-10 text-center text-xs text-slate-500 italic">
                  ยังไม่มีสินค้าในตลาดกลาง — ลองไปขุดแร่/ตัดไม้แล้วนำมาลงขายเป็นคนแรกได้เลย!
                </p>
              ) : (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
                  {browseListings.map((listing) => {
                    const def = ITEMS[listing.itemId];
                    const isMine = listing.sellerCharacterId === selfState.characterId;
                    const canAfford = selfState.gold >= listing.priceGold;
                    return (
                      <div
                        key={listing.id}
                        className="rounded-xl border border-slate-800 bg-slate-900/75 p-3.5 flex items-center justify-between gap-3"
                      >
                        <div className="min-w-0">
                          <div className="text-xs font-black text-white truncate">
                            {listing.upgradeLevel > 0 && (
                              <span className="text-amber-300 mr-1">+{listing.upgradeLevel}</span>
                            )}
                            {def.name}{' '}
                            <span className="font-mono text-cyan-300">×{listing.quantity}</span>
                          </div>
                          <div className="text-[11px] text-slate-400 truncate">{def.nameTh}</div>
                          <div className="text-[10px] text-slate-500 mt-0.5">
                            ผู้ขาย: <span className="text-amber-200 font-bold">{listing.sellerName}</span>
                          </div>
                        </div>

                        <div className="flex flex-col items-end gap-1.5 shrink-0">
                          <span className="rounded-lg bg-amber-500/20 border border-amber-400/45 px-2 py-0.5 font-mono text-xs font-black text-amber-300">
                            {listing.priceGold.toLocaleString()} G
                          </span>
                          {isMine ? (
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() => void handleCancel(listing)}
                              className="rounded-lg border border-rose-400/50 bg-rose-500/15 px-2.5 py-1 text-[11px] font-bold text-rose-200 hover:bg-rose-500/30 cursor-pointer"
                            >
                              ยกเลิกขาย
                            </button>
                          ) : (
                            <button
                              type="button"
                              disabled={busy || !canAfford}
                              onClick={() => void handleBuy(listing)}
                              className="rounded-lg bg-gradient-to-r from-amber-500 to-orange-600 px-3 py-1 text-[11px] font-black text-slate-950 hover:brightness-110 disabled:opacity-35 cursor-pointer"
                            >
                              {canAfford ? 'ซื้อทันที' : 'Gold ไม่พอ'}
                            </button>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          {/* SELL TAB */}
          {tab === 'sell' && (
            <div className="grid grid-cols-1 md:grid-cols-5 gap-4">
              <div className="md:col-span-3 space-y-2">
                <div className="text-xs font-bold text-slate-300">
                  เลือกไอเทมในกระเป๋าที่ต้องการตั้งขาย ({sellableBagItems.length})
                </div>
                {sellableBagItems.length === 0 ? (
                  <p className="rounded-xl border border-slate-800 bg-slate-900/60 p-6 text-center text-xs text-slate-500 italic">
                    ไม่มีไอเทมที่ตั้งขายได้ (อุปกรณ์ที่สวมใส่อยู่ต้องถอดออกก่อน)
                  </p>
                ) : (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 max-h-72 overflow-y-auto pr-1">
                    {sellableBagItems.map((entry) => {
                      const def = ITEMS[entry.itemId];
                      const active = selectedSellEntry?.itemId === entry.itemId;
                      return (
                        <button
                          key={entry.itemId}
                          type="button"
                          onClick={() => {
                            setSellItemId(entry.itemId);
                            setSellQty(1);
                            setSellPrice(Math.max(25, def.sellPrice * 3));
                          }}
                          className={`rounded-xl border p-2.5 text-left transition cursor-pointer ${
                            active
                              ? 'border-amber-400 bg-amber-950/35'
                              : 'border-slate-800 bg-slate-900/70 hover:border-slate-600'
                          }`}
                        >
                          <div className="flex justify-between gap-2 text-xs font-bold text-white">
                            <span className="truncate">
                              {entry.upgradeLevel > 0 ? `+${entry.upgradeLevel} ` : ''}
                              {def.name}
                            </span>
                            <span className="font-mono text-cyan-300">×{entry.quantity}</span>
                          </div>
                          <div className="text-[10px] text-slate-400 truncate">{def.nameTh}</div>
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>

              <div className="md:col-span-2 rounded-2xl border border-amber-400/40 bg-slate-900/75 p-4 flex flex-col justify-between gap-3">
                {selectedSellEntry ? (
                  <>
                    <div className="space-y-3 text-xs">
                      <div>
                        <div className="text-sm font-black text-white">
                          {selectedSellEntry.upgradeLevel > 0
                            ? `+${selectedSellEntry.upgradeLevel} `
                            : ''}
                          {ITEMS[selectedSellEntry.itemId].name}
                        </div>
                        <div className="text-[11px] text-slate-400">
                          {ITEMS[selectedSellEntry.itemId].nameTh} (มีในกระเป๋า ×{selectedSellEntry.quantity})
                        </div>
                      </div>

                      <div>
                        <label className="block text-[11px] font-bold text-slate-300 mb-1">
                          จำนวนที่ลงขาย (1–{selectedSellEntry.quantity})
                        </label>
                        <input
                          type="number"
                          min={1}
                          max={selectedSellEntry.quantity}
                          value={sellQty}
                          onChange={(e) =>
                            setSellQty(
                              Math.max(
                                1,
                                Math.min(
                                  selectedSellEntry.quantity,
                                  Number.parseInt(e.target.value, 10) || 1,
                                ),
                              ),
                            )
                          }
                          className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-1.5 font-mono text-white select-text"
                        />
                      </div>

                      <div>
                        <label className="block text-[11px] font-bold text-slate-300 mb-1">
                          ราคาขายรวมทั้งหมด (Gold)
                        </label>
                        <input
                          type="number"
                          min={1}
                          max={100_000_000}
                          value={sellPrice}
                          onChange={(e) =>
                            setSellPrice(Math.max(1, Number.parseInt(e.target.value, 10) || 1))
                          }
                          className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-1.5 font-mono text-amber-300 select-text"
                        />
                        <div className="mt-1 text-[10px] text-slate-400">
                          รับสุทธิเมื่อขายออก (หักภาษี 5%):{' '}
                          <span className="font-mono font-bold text-emerald-300">
                            +{Math.max(1, Math.floor(sellPrice * (1 - MARKET_FEE_RATE))).toLocaleString()} G
                          </span>
                        </div>
                      </div>
                    </div>

                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => void handleCreateListing()}
                      className="w-full rounded-xl bg-gradient-to-r from-amber-500 to-orange-600 py-2.5 text-xs font-black text-slate-950 hover:brightness-110 disabled:opacity-40 cursor-pointer"
                    >
                      {busy ? 'กำลังลงประกาศ...' : '🏷️ ยืนยันตั้งขายในตลาดกลาง'}
                    </button>
                  </>
                ) : (
                  <p className="text-xs text-slate-500 italic my-auto text-center">
                    เลือกไอเทมทางซ้ายเพื่อตั้งราคาขาย
                  </p>
                )}
              </div>
            </div>
          )}

          {/* MY LISTINGS TAB */}
          {tab === 'my_listings' && (
            <div className="space-y-2.5">
              {myListings.length === 0 ? (
                <p className="py-10 text-center text-xs text-slate-500 italic">
                  คุณยังไม่มีรายการที่ตั้งขายอยู่ในตลาดกลาง
                </p>
              ) : (
                myListings.map((listing) => {
                  const def = ITEMS[listing.itemId];
                  return (
                    <div
                      key={listing.id}
                      className="rounded-xl border border-slate-800 bg-slate-900/75 p-3.5 flex items-center justify-between gap-3"
                    >
                      <div>
                        <div className="text-xs font-black text-white">
                          {listing.upgradeLevel > 0 ? `+${listing.upgradeLevel} ` : ''}
                          {def.name}{' '}
                          <span className="font-mono text-cyan-300">×{listing.quantity}</span>
                        </div>
                        <div className="text-[11px] text-slate-400">
                          {def.nameTh} • ราคาตั้งขาย{' '}
                          <span className="font-mono font-bold text-amber-300">
                            {listing.priceGold.toLocaleString()} G
                          </span>
                        </div>
                      </div>
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => void handleCancel(listing)}
                        className="rounded-lg border border-rose-400/50 bg-rose-500/15 px-3 py-1.5 text-xs font-bold text-rose-200 hover:bg-rose-500/30 cursor-pointer"
                      >
                        ยกเลิก & รับของคืน
                      </button>
                    </div>
                  );
                })
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
