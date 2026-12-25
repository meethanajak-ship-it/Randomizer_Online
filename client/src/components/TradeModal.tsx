import { useEffect, useMemo, useState } from 'react';
import { ITEMS, TRADE_MAX_ITEMS, TRADE_MAX_RANGE } from '@game/shared';
import type {
  ItemId,
  SelfState,
  TradeInviteEvent,
  TradeSessionState,
} from '@game/shared';
import { soundEngine } from '../lib/audio';
import { requestWithAck, type GameClientSocket } from '../lib/socket';
import { GameIcon, RpgPanel } from './ui';

export interface TradeCandidatePlayer {
  readonly id: string;
  readonly name: string;
  readonly baseLevel: number;
}

interface TradeModalProps {
  readonly socket: GameClientSocket;
  readonly selfState: SelfState;
  readonly session: TradeSessionState | null;
  readonly onlinePlayers: readonly TradeCandidatePlayer[];
  readonly onNotify: (message: string) => void;
  readonly onClosePicker: () => void;
}

export function TradeModal({
  socket,
  selfState,
  session,
  onlinePlayers,
  onNotify,
  onClosePicker,
}: TradeModalProps) {
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [goldInput, setGoldInput] = useState<string>('0');

  useEffect(() => {
    if (session) {
      setGoldInput(String(session.self.gold));
    } else {
      setGoldInput('0');
    }
  }, [session?.tradeId, session?.self.gold]);

  const tradableBag = useMemo(
    () => selfState.inventory.filter((e) => !e.equipped && e.quantity > 0),
    [selfState.inventory],
  );

  const nearbyCandidates = useMemo(
    () => onlinePlayers.filter((p) => p.id !== selfState.characterId),
    [onlinePlayers, selfState.characterId],
  );

  const handleRequestTrade = async (targetId: string): Promise<void> => {
    if (busy) return;
    setBusy(true);
    setFeedback(null);
    try {
      const res = await requestWithAck<{ invitedName: string }>((ack) =>
        socket.emit('trade:request', { targetCharacterId: targetId }, ack),
      );
      if (!res.ok) {
        setFeedback(res.error);
      } else {
        soundEngine.play('pickup');
        onNotify(`🤝 ส่งคำขอแลกเปลี่ยนถึง ${res.data.invitedName} แล้ว รออีกฝ่ายตอบรับ...`);
        onClosePicker();
      }
    } finally {
      setBusy(false);
    }
  };

  const pushOffer = async (
    nextItems: ReadonlyArray<{ itemId: ItemId; quantity: number }>,
    nextGold: number,
  ): Promise<void> => {
    if (busy || !session || session.self.locked) return;
    setBusy(true);
    setFeedback(null);
    try {
      const res = await requestWithAck<TradeSessionState>((ack) =>
        socket.emit(
          'trade:set_offer',
          {
            items: nextItems.map((it) => ({ itemId: it.itemId, quantity: it.quantity })),
            gold: Math.max(0, Math.min(selfState.gold, Math.floor(nextGold))),
          },
          ack,
        ),
      );
      if (!res.ok) setFeedback(res.error);
      else soundEngine.play('pickup');
    } finally {
      setBusy(false);
    }
  };

  const handleAdjustItem = (itemId: ItemId, delta: number): void => {
    if (!session || session.self.locked) return;
    const inv = tradableBag.find((e) => e.itemId === itemId);
    const maxQty = inv?.quantity ?? 0;
    const current = session.self.items.find((i) => i.itemId === itemId)?.quantity ?? 0;
    const nextQty = Math.max(0, Math.min(maxQty, current + delta));
    const filtered = session.self.items
      .filter((i) => i.itemId !== itemId)
      .map((i) => ({ itemId: i.itemId, quantity: i.quantity }));
    if (nextQty > 0) {
      if (filtered.length >= TRADE_MAX_ITEMS) {
        setFeedback(`วางไอเทมแลกเปลี่ยนได้สูงสุด ${TRADE_MAX_ITEMS} ชนิดต่อครั้ง`);
        return;
      }
      filtered.push({ itemId, quantity: nextQty });
    }
    void pushOffer(filtered, session.self.gold);
  };

  const handleApplyGold = (): void => {
    if (!session || session.self.locked) return;
    const parsed = Number.parseInt(goldInput.replace(/[^0-9]/g, ''), 10);
    const cleanGold = Number.isFinite(parsed) ? Math.max(0, Math.min(selfState.gold, parsed)) : 0;
    setGoldInput(String(cleanGold));
    void pushOffer(
      session.self.items.map((i) => ({ itemId: i.itemId, quantity: i.quantity })),
      cleanGold,
    );
  };

  const handleLock = async (): Promise<void> => {
    if (busy || !session || session.self.locked) return;
    setBusy(true);
    setFeedback(null);
    try {
      const res = await requestWithAck<TradeSessionState>((ack) => socket.emit('trade:lock', ack));
      if (!res.ok) setFeedback(res.error);
      else soundEngine.play('pickup');
    } finally {
      setBusy(false);
    }
  };

  const handleConfirm = async (): Promise<void> => {
    if (busy || !session || !session.self.locked || !session.partner.locked) return;
    setBusy(true);
    setFeedback(null);
    try {
      const res = await requestWithAck<{ completed: boolean; session: TradeSessionState | null }>(
        (ack) => socket.emit('trade:confirm', ack),
      );
      if (!res.ok) setFeedback(res.error);
      else if (res.data.completed) soundEngine.play('levelUp');
      else soundEngine.play('pickup');
    } finally {
      setBusy(false);
    }
  };

  const handleCancel = async (): Promise<void> => {
    if (busy) return;
    setBusy(true);
    try {
      await requestWithAck<{ cancelled: true }>((ack) => socket.emit('trade:cancel', ack));
    } finally {
      setBusy(false);
    }
  };

  // Mode A: Partner Picker (when no active trade session yet)
  if (!session) {
    return (
      <div
        className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-sm p-4"
        onClick={onClosePicker}
      >
      <RpgPanel
        variant="modal"
        animate
        className="w-full max-w-md p-5"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between gap-2 border-b border-[var(--ui-border-gold-dark)]/75 pb-3">
          <div>
            <h2 className="font-display text-base font-black text-amber-200">
              🤝 แลกเปลี่ยนไอเทม & เงิน (Player Trade)
            </h2>
              <p className="text-[11px] text-slate-400 mt-0.5">
                เลือกผู้เล่นที่อยู่ในแมปเดียวกัน (ระยะไม่เกิน {TRADE_MAX_RANGE}m) เพื่อส่งคำขอแลกเปลี่ยน
              </p>
            </div>
            <button
              type="button"
              onClick={onClosePicker}
              className="rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1 text-xs font-bold text-slate-300 hover:text-white cursor-pointer"
            >
              ปิด
            </button>
          </div>

          {feedback && (
            <div className="mt-3 rounded-xl border border-rose-500/45 bg-rose-500/15 px-3 py-2 text-xs text-rose-200">
              {feedback}
            </div>
          )}

          <div className="mt-3 max-h-72 overflow-y-auto space-y-2 pr-0.5">
            {nearbyCandidates.length === 0 ? (
              <div className="rounded-xl border border-slate-800 bg-slate-900/60 p-5 text-center text-xs text-slate-400">
                ยังไม่มีผู้เล่นคนอื่นออนไลน์อยู่ในแผนที่นี้
              </div>
            ) : (
              nearbyCandidates.map((p) => (
                <div
                  key={p.id}
                  className="flex items-center justify-between gap-2 rounded-xl border border-slate-800 bg-slate-900/80 px-3.5 py-2.5"
                >
                  <div className="min-w-0">
                    <div className="text-sm font-black text-white truncate">{p.name}</div>
                    <div className="text-[10px] text-cyan-300">Base LV.{p.baseLevel}</div>
                  </div>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => void handleRequestTrade(p.id)}
                    className="rounded-xl bg-gradient-to-r from-amber-500 to-fuchsia-600 px-3 py-1.5 text-xs font-black text-white hover:brightness-110 disabled:opacity-50 cursor-pointer shrink-0"
                  >
                    🤝 ขอแลกเปลี่ยน
                  </button>
                </div>
              ))
            )}
          </div>
        </RpgPanel>
      </div>
    );
  }

  // Mode B: Active 2-Step Secure Trade Window
  const bothLocked = session.self.locked && session.partner.locked;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 backdrop-blur-sm p-3 sm:p-4">
      <RpgPanel variant="modal" animate className="w-full max-w-4xl max-h-[92vh] flex flex-col p-4 sm:p-5 overflow-hidden">
        {/* Header */}
        <div className="flex items-center justify-between gap-2 border-b border-slate-800 pb-3">
          <div>
            <h2 className="text-base sm:text-lg font-black text-amber-300">
              🤝 แลกเปลี่ยนกับ {session.partner.name}
            </h2>
            <p className="text-[11px] text-slate-400">
              1. วางไอเทมและ Gold → 2. กด &quot;ล็อกข้อเสนอ&quot; ทั้งสองฝ่าย → 3. ตรวจสอบของอีกฝ่ายแล้วกด &quot;ยืนยันแลกเปลี่ยน&quot;
            </p>
          </div>
          <button
            type="button"
            disabled={busy}
            onClick={() => void handleCancel()}
            className="rounded-xl border border-rose-500/60 bg-rose-500/15 px-3 py-1.5 text-xs font-bold text-rose-200 hover:bg-rose-500/30 cursor-pointer"
          >
            ✕ ยกเลิกการแลกเปลี่ยน
          </button>
        </div>

        {feedback && (
          <div className="mt-2.5 rounded-xl border border-rose-500/50 bg-rose-500/15 px-3.5 py-2 text-xs text-rose-200">
            {feedback}
          </div>
        )}

        {/* Main 3-Panel Grid: Bag | Your Offer | Partner Offer */}
        <div className="mt-3.5 flex-1 overflow-y-auto grid grid-cols-1 lg:grid-cols-3 gap-3 pr-0.5">
          {/* Bag Picker */}
          <div className="rounded-2xl border border-slate-800 bg-slate-900/75 p-3 flex flex-col">
            <div className="text-xs font-black text-cyan-300 mb-2">
              🎒 กระเป๋าของคุณ (เฉพาะไอเทมที่ไม่ได้สวมใส่)
            </div>
            <div className="flex-1 max-h-72 overflow-y-auto space-y-1.5 pr-0.5">
              {tradableBag.length === 0 ? (
                <div className="text-xs text-slate-500 italic py-4 text-center">
                  ไม่มีไอเทมที่พร้อมแลกเปลี่ยนในกระเป๋า
                </div>
              ) : (
                tradableBag.map((entry) => {
                  const def = ITEMS[entry.itemId];
                  const offered =
                    session.self.items.find((i) => i.itemId === entry.itemId)?.quantity ?? 0;
                  const remain = entry.quantity - offered;
                  const plus = entry.upgradeLevel > 0 ? `+${entry.upgradeLevel} ` : '';
                  return (
                    <div
                      key={entry.itemId}
                      className="flex items-center justify-between gap-2 rounded-xl border border-slate-800 bg-slate-950/75 px-2.5 py-1.5 text-xs"
                    >
                      <div className="flex items-center gap-2 min-w-0">
                        <GameIcon kind="item" id={entry.itemId} size={20} />
                        <div className="min-w-0">
                          <div className="font-bold text-white truncate">
                            <span className="text-amber-300">{plus}</span>
                            {def.nameTh}
                          </div>
                          <div className="text-[10px] text-slate-400">
                            คงเหลือ {remain}/{entry.quantity}
                          </div>
                        </div>
                      </div>
                      <div className="flex items-center gap-1 shrink-0">
                        <button
                          type="button"
                          disabled={busy || session.self.locked || remain <= 0}
                          onClick={() => handleAdjustItem(entry.itemId, 1)}
                          className="rounded-lg border border-cyan-400/50 bg-cyan-500/20 px-2 py-0.5 text-[11px] font-black text-cyan-200 hover:bg-cyan-500/35 disabled:opacity-35 cursor-pointer"
                        >
                          +1
                        </button>
                        {remain > 1 && (
                          <button
                            type="button"
                            disabled={busy || session.self.locked}
                            onClick={() => handleAdjustItem(entry.itemId, remain)}
                            className="rounded-lg border border-amber-400/50 bg-amber-500/20 px-1.5 py-0.5 text-[10px] font-bold text-amber-200 hover:bg-amber-500/35 disabled:opacity-35 cursor-pointer"
                          >
                            หมด
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          </div>

          {/* Your Offer */}
          <div
            className={`rounded-2xl border p-3 flex flex-col justify-between ${
              session.self.locked
                ? 'border-emerald-400/75 bg-emerald-950/20'
                : 'border-cyan-500/45 bg-slate-900/80'
            }`}
          >
            <div>
              <div className="flex items-center justify-between gap-2 mb-2">
                <span className="text-xs font-black text-white">
                  📦 ข้อเสนอของคุณ ({session.self.items.length}/{TRADE_MAX_ITEMS})
                </span>
                <span
                  className={`rounded-full px-2 py-0.5 text-[10px] font-black ${
                    session.self.confirmed
                      ? 'bg-emerald-500 text-slate-950'
                      : session.self.locked
                        ? 'bg-amber-400 text-slate-950'
                        : 'bg-slate-800 text-slate-300'
                  }`}
                >
                  {session.self.confirmed
                    ? '✓ ยืนยันแล้ว'
                    : session.self.locked
                      ? '🔒 ล็อกแล้ว'
                      : 'กำลังเลือก'}
                </span>
              </div>

              <div className="min-h-[140px] max-h-48 overflow-y-auto space-y-1.5 pr-0.5">
                {session.self.items.length === 0 ? (
                  <div className="rounded-xl border border-dashed border-slate-700 py-8 text-center text-[11px] text-slate-500">
                    ยังไม่ได้วางไอเทม
                  </div>
                ) : (
                  session.self.items.map((item) => {
                    const def = ITEMS[item.itemId];
                    const plus = item.upgradeLevel > 0 ? `+${item.upgradeLevel} ` : '';
                    return (
                      <div
                        key={item.itemId}
                        className="flex items-center justify-between gap-2 rounded-xl border border-slate-700/80 bg-slate-950/80 px-2.5 py-1.5 text-xs"
                      >
                        <span className="font-bold text-white truncate">
                          <span className="text-amber-300">{plus}</span>
                          {def.nameTh} <span className="text-cyan-300 font-mono">×{item.quantity}</span>
                        </span>
                        {!session.self.locked && (
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => handleAdjustItem(item.itemId, -item.quantity)}
                            className="rounded px-1.5 py-0.5 text-[10px] font-bold text-rose-300 hover:bg-rose-500/20 cursor-pointer"
                          >
                            นำออก
                          </button>
                        )}
                      </div>
                    );
                  })
                )}
              </div>
            </div>

            {/* Your Gold Input */}
            <div className="mt-3 pt-2.5 border-t border-slate-800">
              <div className="flex justify-between text-[11px] mb-1">
                <span className="font-bold text-amber-300">💰 เสนอ Gold</span>
                <span className="text-slate-400 font-mono">
                  มี {selfState.gold.toLocaleString()} G
                </span>
              </div>
              <div className="flex gap-1.5">
                <input
                  type="number"
                  min={0}
                  max={selfState.gold}
                  disabled={session.self.locked || busy}
                  value={goldInput}
                  onChange={(e) => setGoldInput(e.target.value)}
                  className="flex-1 rounded-xl border border-slate-700 bg-slate-950 px-3 py-1.5 font-mono text-xs text-amber-200 focus:border-amber-400 focus:outline-none disabled:opacity-55"
                />
                <button
                  type="button"
                  disabled={session.self.locked || busy}
                  onClick={handleApplyGold}
                  className="rounded-xl border border-amber-400/60 bg-amber-500/20 px-3 py-1.5 text-xs font-black text-amber-200 hover:bg-amber-500/35 disabled:opacity-40 cursor-pointer"
                >
                  ตั้งยอด
                </button>
              </div>
            </div>
          </div>

          {/* Partner Offer */}
          <div
            className={`rounded-2xl border p-3 flex flex-col justify-between ${
              session.partner.locked
                ? 'border-emerald-400/75 bg-emerald-950/20'
                : 'border-fuchsia-500/45 bg-slate-900/80'
            }`}
          >
            <div>
              <div className="flex items-center justify-between gap-2 mb-2">
                <span className="text-xs font-black text-fuchsia-200 truncate">
                  🎁 ของจาก {session.partner.name}
                </span>
                <span
                  className={`rounded-full px-2 py-0.5 text-[10px] font-black shrink-0 ${
                    session.partner.confirmed
                      ? 'bg-emerald-500 text-slate-950'
                      : session.partner.locked
                        ? 'bg-amber-400 text-slate-950'
                        : 'bg-slate-800 text-slate-300'
                  }`}
                >
                  {session.partner.confirmed
                    ? '✓ ยืนยันแล้ว'
                    : session.partner.locked
                      ? '🔒 ล็อกแล้ว'
                      : 'กำลังเลือก'}
                </span>
              </div>

              <div className="min-h-[140px] max-h-48 overflow-y-auto space-y-1.5 pr-0.5">
                {session.partner.items.length === 0 ? (
                  <div className="rounded-xl border border-dashed border-slate-700 py-8 text-center text-[11px] text-slate-500">
                    อีกฝ่ายยังไม่ได้วางไอเทม
                  </div>
                ) : (
                  session.partner.items.map((item) => {
                    const def = ITEMS[item.itemId];
                    const plus = item.upgradeLevel > 0 ? `+${item.upgradeLevel} ` : '';
                    return (
                      <div
                        key={item.itemId}
                        className="flex items-center justify-between gap-2 rounded-xl border border-fuchsia-500/35 bg-slate-950/80 px-2.5 py-1.5 text-xs"
                      >
                        <span className="font-bold text-white truncate">
                          <span className="text-amber-300">{plus}</span>
                          {def.nameTh}
                        </span>
                        <span className="text-fuchsia-300 font-mono font-bold shrink-0">
                          ×{item.quantity}
                        </span>
                      </div>
                    );
                  })
                )}
              </div>
            </div>

            <div className="mt-3 pt-2.5 border-t border-slate-800 flex items-center justify-between">
              <span className="text-xs font-bold text-amber-300">💰 Gold ที่จะได้รับ</span>
              <span className="font-mono text-base font-black text-amber-200">
                {session.partner.gold.toLocaleString()} G
              </span>
            </div>
          </div>
        </div>

        {/* Bottom 2-Step Action Bar */}
        <div className="mt-3.5 pt-3 border-t border-slate-800 flex flex-wrap items-center justify-between gap-2">
          <span className="text-[11px] text-slate-400">
            🛡️ ระบบปลอดภัย 2 ชั้น: หากฝ่ายใดเปลี่ยนไอเทมหรือยอด Gold สถานะล็อกจะถูกรีเซ็ตทันที
          </span>
          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={busy || session.self.locked}
              onClick={() => void handleLock()}
              className={`rounded-xl px-4 py-2 text-xs font-black transition cursor-pointer disabled:opacity-45 ${
                session.self.locked
                  ? 'border border-emerald-400/60 bg-emerald-950/40 text-emerald-300'
                  : 'border border-amber-400 bg-amber-500/25 text-amber-200 hover:bg-amber-500/40'
              }`}
            >
              {session.self.locked ? '🔒 ล็อกข้อเสนอแล้ว' : '1. 🔒 ล็อกข้อเสนอ'}
            </button>

            <button
              type="button"
              disabled={busy || !bothLocked || session.self.confirmed}
              onClick={() => void handleConfirm()}
              className="rounded-xl bg-gradient-to-r from-emerald-500 to-cyan-500 px-5 py-2 text-xs font-black text-slate-950 shadow-lg hover:brightness-110 disabled:opacity-40 cursor-pointer"
            >
              {session.self.confirmed
                ? '⏳ รออีกฝ่ายยืนยัน...'
                : '2. ✅ ยืนยันแลกเปลี่ยน'}
            </button>
          </div>
        </div>
      </RpgPanel>
    </div>
  );
}

interface TradeInviteToastProps {
  readonly invite: TradeInviteEvent;
  readonly approxServerNow: number;
  readonly socket: GameClientSocket;
  readonly onClear: () => void;
  readonly onNotify: (message: string) => void;
}

export function TradeInviteToast({
  invite,
  approxServerNow,
  socket,
  onClear,
  onNotify,
}: TradeInviteToastProps) {
  const [busy, setBusy] = useState(false);
  const remainSec = Math.max(0, Math.ceil((invite.expiresAt - approxServerNow) / 1000));

  const handleRespond = async (accept: boolean): Promise<void> => {
    if (busy) return;
    setBusy(true);
    try {
      const res = await requestWithAck<TradeSessionState | null>((ack) =>
        socket.emit('trade:respond', { inviteId: invite.inviteId, accept }, ack),
      );
      onClear();
      if (!res.ok) onNotify(res.error);
      else if (accept) soundEngine.play('pickup');
    } finally {
      setBusy(false);
    }
  };

  return (
    <RpgPanel
      variant="modal"
      animate
      className="pointer-events-auto fixed bottom-32 left-1/2 z-40 -translate-x-1/2 w-80 p-4"
    >
      <div className="flex items-center justify-between gap-2">
        <span className="text-xs font-black uppercase tracking-wider text-amber-300">
          🤝 คำขอแลกเปลี่ยน (Trade)
        </span>
        <span className="font-mono text-[11px] text-slate-400">{remainSec}s</span>
      </div>
      <p className="mt-1.5 text-sm text-white">
        <span className="font-black text-cyan-300">{invite.fromName}</span>{' '}
        ขอแลกเปลี่ยนไอเทม/เงินกับคุณ
      </p>
      <div className="mt-3 grid grid-cols-2 gap-2">
        <button
          type="button"
          disabled={busy}
          onClick={() => void handleRespond(true)}
          className="rounded-xl bg-amber-400 py-1.5 text-xs font-black text-slate-950 hover:bg-amber-300 cursor-pointer disabled:opacity-50"
        >
          ตกลงแลกเปลี่ยน
        </button>
        <button
          type="button"
          disabled={busy}
          onClick={() => void handleRespond(false)}
          className="rounded-xl border border-slate-700 bg-slate-900 py-1.5 text-xs font-bold text-slate-300 hover:border-rose-500/50 hover:text-rose-200 cursor-pointer disabled:opacity-50"
        >
          ปฏิเสธ
        </button>
      </div>
    </RpgPanel>
  );
}
