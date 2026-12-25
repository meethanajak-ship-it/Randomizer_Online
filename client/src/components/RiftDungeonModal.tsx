import { useState } from 'react';
import {
  ITEMS,
  RIFT_DURATION_MS,
  RIFT_MAX_WAVES,
  RIFT_TIERS,
  RIFT_TIER_IDS,
} from '@game/shared';
import type { PartyState, RiftStatusSnapshot, RiftTierId, SelfState } from '@game/shared';
import { soundEngine } from '../lib/audio';
import { requestWithAck, type GameClientSocket } from '../lib/socket';

interface RiftDungeonModalProps {
  readonly socket: GameClientSocket;
  readonly selfState: SelfState;
  readonly party: PartyState | null;
  readonly onClose: () => void;
}

export function RiftDungeonModal({
  socket,
  selfState,
  party,
  onClose,
}: RiftDungeonModalProps) {
  const [selectedTier, setSelectedTier] = useState<RiftTierId>('tier_1');
  const [mode, setMode] = useState<'solo' | 'party'>(() => (party ? 'party' : 'solo'));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const inStarterTown = selfState.mapId === 'starter_town_00';
  const isPartyLeader = party !== null && party.leaderId === selfState.characterId;
  const tierDef = RIFT_TIERS[selectedTier];

  const levelOk = selfState.baseLevel >= tierDef.minBaseLevel;
  const goldOk = selfState.gold >= tierDef.entryGoldCost;
  const partyOk = mode === 'solo' || (party !== null && isPartyLeader);
  const canEnter = !busy && inStarterTown && selfState.hp > 0 && levelOk && goldOk && partyOk;

  const handleEnter = async (): Promise<void> => {
    if (!canEnter) return;
    setBusy(true);
    setError(null);
    soundEngine.unlock();
    const res = await requestWithAck<RiftStatusSnapshot>((ack) => {
      socket.emit('rift:enter', { tier: selectedTier, mode }, ack);
    });
    setBusy(false);
    if (!res.ok) {
      setError(res.error);
      return;
    }
    soundEngine.play('warp');
    onClose();
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 backdrop-blur-sm p-4"
      onClick={onClose}
    >
      <div
        className="w-full max-w-3xl max-h-[90vh] flex flex-col rounded-2xl border border-fuchsia-400/55 bg-slate-950/95 p-5 sm:p-6 shadow-[0_0_55px_rgba(192,132,252,0.28)]"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-center justify-between gap-3 border-b border-slate-800 pb-3.5">
          <div>
            <h2 className="text-lg sm:text-xl font-black text-transparent bg-clip-text bg-gradient-to-r from-fuchsia-300 via-cyan-300 to-amber-300">
              🌀 ดันเจี้ยนสุ่ม Chaos Rift (Rift Warden Kael)
            </h2>
            <p className="text-xs text-slate-400 mt-0.5">
              ตะลุย {RIFT_MAX_WAVES} เวฟมอนสเตอร์สุ่ม + บอสเวฟสุดท้าย ภายใน {Math.round(RIFT_DURATION_MS / 60_000)} นาที พร้อมสุ่มกฎ Rift Anomaly ประจำรอบ!
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-xl border border-slate-700 bg-slate-900 px-3.5 py-2 text-xs font-bold text-slate-200 hover:border-fuchsia-400 cursor-pointer shrink-0"
          >
            ปิด [Esc]
          </button>
        </div>

        {/* Mode Selector (Solo vs Party) */}
        <div className="mt-4 grid grid-cols-2 gap-2 rounded-xl border border-slate-800 bg-slate-900/90 p-1">
          <button
            type="button"
            onClick={() => {
              setMode('solo');
              setError(null);
            }}
            className={`rounded-lg py-2 text-xs font-black transition cursor-pointer ${
              mode === 'solo'
                ? 'bg-gradient-to-r from-cyan-500 to-fuchsia-600 text-white shadow'
                : 'text-slate-400 hover:text-white'
            }`}
          >
            ⚔️ ลงคนเดียว (Solo)
          </button>
          <button
            type="button"
            onClick={() => {
              setMode('party');
              setError(null);
            }}
            className={`rounded-lg py-2 text-xs font-black transition cursor-pointer ${
              mode === 'party'
                ? 'bg-gradient-to-r from-emerald-500 to-cyan-600 text-slate-950 shadow'
                : 'text-slate-400 hover:text-white'
            }`}
          >
            👥 ลงพร้อมปาร์ตี้ ({party ? `${party.members.length} คน` : 'ยังไม่มีปาร์ตี้'})
          </button>
        </div>

        {mode === 'party' && (!party || !isPartyLeader) && (
          <div className="mt-2.5 rounded-xl border border-amber-400/45 bg-amber-950/30 px-3.5 py-2 text-xs text-amber-200">
            {!party
              ? '⚠️ คุณยังไม่ได้อยู่ในปาร์ตี้ — สร้างปาร์ตี้ที่หน้าต่างด้านซ้าย [P] หรือสลับเป็นโหมด Solo'
              : '⚠️ เฉพาะหัวหน้าปาร์ตี้เท่านั้นที่สามารถกดเปิดประตูแบบปาร์ตี้ได้ (สมาชิกในเมืองที่เลเวลถึงจะถูกวาร์ปเข้าพร้อมกัน)'}
          </div>
        )}

        {error && (
          <div className="mt-2.5 rounded-xl border border-rose-500/50 bg-rose-500/15 px-3.5 py-2 text-xs font-bold text-rose-200">
            {error}
          </div>
        )}

        {/* 3 Tier Cards */}
        <div className="mt-4 flex-1 overflow-y-auto space-y-2.5 pr-1">
          {RIFT_TIER_IDS.map((tierId) => {
            const def = RIFT_TIERS[tierId];
            const active = selectedTier === tierId;
            const meetsLv = selfState.baseLevel >= def.minBaseLevel;
            const meetsGold = selfState.gold >= def.entryGoldCost;

            return (
              <button
                key={tierId}
                type="button"
                onClick={() => {
                  setSelectedTier(tierId);
                  setError(null);
                }}
                className={`w-full rounded-2xl border p-4 text-left transition cursor-pointer ${
                  active
                    ? 'border-fuchsia-400 bg-fuchsia-950/30 shadow-[0_0_24px_rgba(217,70,239,0.22)]'
                    : 'border-slate-800 bg-slate-900/70 hover:border-slate-600'
                }`}
              >
                <div className="flex items-start justify-between gap-2 flex-wrap">
                  <div>
                    <div className="text-sm font-black text-white flex items-center gap-2 flex-wrap">
                      <span>{def.nameTh}</span>
                      <span className="text-[11px] font-semibold text-slate-400">({def.name})</span>
                      {def.announceServerClear && (
                        <span className="rounded bg-amber-400 px-1.5 py-0.2 text-[9px] font-black text-slate-950">
                          ประกาศทั้งเซิร์ฟ!
                        </span>
                      )}
                    </div>
                    <p className="text-xs text-slate-300 mt-1">{def.description}</p>
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <span
                      className={`rounded-lg border px-2 py-0.5 text-[11px] font-black ${
                        meetsLv
                          ? 'border-cyan-400/50 bg-cyan-950/50 text-cyan-200'
                          : 'border-rose-500/50 bg-rose-950/50 text-rose-300'
                      }`}
                    >
                      LV.{def.minBaseLevel}+
                    </span>
                    <span
                      className={`rounded-lg border px-2 py-0.5 text-[11px] font-black ${
                        meetsGold
                          ? 'border-amber-400/50 bg-amber-950/50 text-amber-300'
                          : 'border-rose-500/50 bg-rose-950/50 text-rose-300'
                      }`}
                    >
                      ค่าเข้า {def.entryGoldCost.toLocaleString()} G
                    </span>
                  </div>
                </div>

                {/* Reward Preview */}
                <div className="mt-2.5 flex flex-wrap items-center gap-1.5 text-[11px]">
                  <span className="rounded-lg border border-amber-400/40 bg-amber-500/15 px-2 py-0.5 font-bold text-amber-200">
                    🪙 +{def.rewardGold.toLocaleString()} G
                  </span>
                  <span className="rounded-lg border border-cyan-400/40 bg-cyan-500/15 px-2 py-0.5 font-bold text-cyan-200">
                    ✨ +{def.rewardBaseExp.toLocaleString()} Base / +{def.rewardJobExp.toLocaleString()} Job EXP
                  </span>
                  {def.rewardItems.map((it) => (
                    <span
                      key={it.itemId}
                      className="rounded-lg border border-slate-700 bg-slate-950 px-2 py-0.5 text-slate-200"
                    >
                      🎁 {ITEMS[it.itemId].nameTh} ×{it.quantity}
                    </span>
                  ))}
                </div>
              </button>
            );
          })}
        </div>

        {/* Footer Confirm Action */}
        <div className="mt-4 pt-3.5 border-t border-slate-800 flex flex-wrap items-center justify-between gap-3">
          <div className="text-xs text-slate-300">
            Gold ปัจจุบัน:{' '}
            <span className="font-mono font-black text-amber-300">
              {selfState.gold.toLocaleString()} G
            </span>{' '}
            • Base LV: <span className="font-mono font-black text-cyan-300">{selfState.baseLevel}</span>
          </div>

          <button
            type="button"
            disabled={!canEnter}
            onClick={() => void handleEnter()}
            className="rounded-xl bg-gradient-to-r from-fuchsia-600 via-purple-600 to-cyan-500 px-6 py-2.5 text-sm font-black text-white shadow-[0_0_25px_rgba(217,70,239,0.45)] hover:brightness-110 disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer"
          >
            {busy
              ? 'กำลังเปิดรอยแยกมิติ...'
              : !levelOk
                ? `🔒 ต้องมี LV.${tierDef.minBaseLevel}+`
                : !goldOk
                  ? `🔒 Gold ไม่พอ (${tierDef.entryGoldCost.toLocaleString()} G)`
                  : `🌀 เปิดประตู ${tierDef.name} (จ่าย ${tierDef.entryGoldCost.toLocaleString()} G)`}
          </button>
        </div>
      </div>
    </div>
  );
}
