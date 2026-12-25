import { useEffect, useState } from 'react';
import { BANK_MAX_SLOTS, ITEMS } from '@game/shared';
import type { BankEntry, ItemId, SelfState } from '@game/shared';
import { soundEngine } from '../lib/audio';
import { requestWithAck, type GameClientSocket } from '../lib/socket';

interface BankModalProps {
  readonly socket: GameClientSocket;
  readonly selfState: SelfState;
  readonly onClose: () => void;
}

export function BankModal({ socket, selfState, onClose }: BankModalProps) {
  const [bank, setBank] = useState<BankEntry[]>([]);
  const [loading, setLoading] = useState<boolean>(true);
  const [busy, setBusy] = useState<boolean>(false);
  const [feedback, setFeedback] = useState<{ kind: 'ok' | 'err'; text: string } | null>(null);

  useEffect(() => {
    void requestWithAck<BankEntry[]>((ack) => socket.emit('bank:list', ack)).then((res) => {
      setLoading(false);
      if (res.ok) setBank(res.data);
      else setFeedback({ kind: 'err', text: res.error });
    });
  }, [socket]);

  const depositable = selfState.inventory.filter((e) => !e.equipped && e.quantity > 0);

  const handleDeposit = async (itemId: ItemId, qty: number): Promise<void> => {
    setBusy(true);
    setFeedback(null);
    const res = await requestWithAck<{ bank: BankEntry[]; state: SelfState }>((ack) =>
      socket.emit('bank:deposit', { itemId, quantity: qty }, ack),
    );
    setBusy(false);
    if (!res.ok) {
      setFeedback({ kind: 'err', text: res.error });
    } else {
      soundEngine.play('pickup');
      setBank(res.data.bank);
      setFeedback({ kind: 'ok', text: `ฝาก ${ITEMS[itemId].nameTh} ×${qty} เข้าคลังแล้ว` });
    }
  };

  const handleWithdraw = async (itemId: ItemId, qty: number): Promise<void> => {
    setBusy(true);
    setFeedback(null);
    const res = await requestWithAck<{ bank: BankEntry[]; state: SelfState }>((ack) =>
      socket.emit('bank:withdraw', { itemId, quantity: qty }, ack),
    );
    setBusy(false);
    if (!res.ok) {
      setFeedback({ kind: 'err', text: res.error });
    } else {
      soundEngine.play('pickup');
      setBank(res.data.bank);
      setFeedback({ kind: 'ok', text: `ถอน ${ITEMS[itemId].nameTh} ×${qty} เข้ากระเป๋าแล้ว` });
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 backdrop-blur-sm p-4"
      onClick={onClose}
    >
      <div
        className="w-full max-w-4xl max-h-[88vh] flex flex-col rounded-2xl border border-sky-400/50 bg-slate-950/95 p-5 sm:p-6 shadow-[0_0_50px_rgba(56,189,248,0.22)]"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between gap-3 border-b border-slate-800 pb-3.5">
          <div>
            <h2 className="text-lg sm:text-xl font-black text-sky-300">
              🏦 คลังฝากของในเมือง (Banker Cedric • {bank.length}/{BANK_MAX_SLOTS} ช่อง)
            </h2>
            <p className="text-xs text-slate-400 mt-0.5">
              ฝากเก็บไม้ แร่ สมุนไพร ยา หรืออุปกรณ์สำรองไว้ในคลังส่วนตัวเพื่อไม่ให้กระเป๋าเต็ม
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-xl border border-slate-700 bg-slate-900 px-3.5 py-2 text-xs font-bold text-slate-200 hover:border-sky-400 cursor-pointer"
          >
            ปิด [Esc]
          </button>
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

        <div className="mt-4 flex-1 overflow-hidden grid grid-cols-1 md:grid-cols-2 gap-4">
          {/* Bag -> Deposit */}
          <div className="flex flex-col rounded-xl border border-slate-800 bg-slate-900/55 p-3 overflow-hidden">
            <div className="text-xs font-black text-amber-300 mb-2">
              🎒 กระเป๋าพกพา (กดฝากเข้าคลัง)
            </div>
            <div className="flex-1 overflow-y-auto space-y-2 pr-1">
              {depositable.length === 0 ? (
                <p className="py-8 text-center text-xs text-slate-500 italic">
                  ไม่มีไอเทมที่ฝากได้ (ถอดอุปกรณ์ออกก่อนฝาก)
                </p>
              ) : (
                depositable.map((entry) => {
                  const def = ITEMS[entry.itemId];
                  return (
                    <div
                      key={entry.itemId}
                      className="rounded-lg border border-slate-800 bg-slate-950/80 p-2.5 flex items-center justify-between gap-2 text-xs"
                    >
                      <div className="min-w-0">
                        <div className="font-bold text-white truncate">
                          {entry.upgradeLevel > 0 ? `+${entry.upgradeLevel} ` : ''}
                          {def.name} <span className="font-mono text-cyan-300">×{entry.quantity}</span>
                        </div>
                        <div className="text-[10px] text-slate-400 truncate">{def.nameTh}</div>
                      </div>
                      <div className="flex gap-1 shrink-0">
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => void handleDeposit(entry.itemId, 1)}
                          className="rounded border border-sky-400/50 bg-sky-500/15 px-2 py-1 text-[10px] font-bold text-sky-200 hover:bg-sky-500/30 cursor-pointer"
                        >
                          ฝาก ×1
                        </button>
                        {entry.quantity > 1 && (
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => void handleDeposit(entry.itemId, entry.quantity)}
                            className="rounded bg-sky-500 px-2 py-1 text-[10px] font-black text-slate-950 hover:bg-sky-400 cursor-pointer"
                          >
                            ฝากหมด
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          </div>

          {/* Bank -> Withdraw */}
          <div className="flex flex-col rounded-xl border border-sky-500/30 bg-sky-950/15 p-3 overflow-hidden">
            <div className="text-xs font-black text-sky-300 mb-2">
              🏦 ของในคลังฝาก ({bank.length}/{BANK_MAX_SLOTS})
            </div>
            <div className="flex-1 overflow-y-auto space-y-2 pr-1">
              {loading ? (
                <p className="py-8 text-center text-xs text-slate-400 animate-pulse">กำลังเปิดตู้เซฟ...</p>
              ) : bank.length === 0 ? (
                <p className="py-8 text-center text-xs text-slate-500 italic">คลังฝากของยังว่างอยู่</p>
              ) : (
                bank.map((entry) => {
                  const def = ITEMS[entry.itemId];
                  return (
                    <div
                      key={entry.itemId}
                      className="rounded-lg border border-sky-900/60 bg-slate-950/80 p-2.5 flex items-center justify-between gap-2 text-xs"
                    >
                      <div className="min-w-0">
                        <div className="font-bold text-white truncate">
                          {entry.upgradeLevel > 0 ? `+${entry.upgradeLevel} ` : ''}
                          {def.name} <span className="font-mono text-amber-300">×{entry.quantity}</span>
                        </div>
                        <div className="text-[10px] text-slate-400 truncate">{def.nameTh}</div>
                      </div>
                      <div className="flex gap-1 shrink-0">
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => void handleWithdraw(entry.itemId, 1)}
                          className="rounded border border-emerald-400/50 bg-emerald-500/15 px-2 py-1 text-[10px] font-bold text-emerald-200 hover:bg-emerald-500/30 cursor-pointer"
                        >
                          ถอน ×1
                        </button>
                        {entry.quantity > 1 && (
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => void handleWithdraw(entry.itemId, entry.quantity)}
                            className="rounded bg-emerald-500 px-2 py-1 text-[10px] font-black text-slate-950 hover:bg-emerald-400 cursor-pointer"
                          >
                            ถอนหมด
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
