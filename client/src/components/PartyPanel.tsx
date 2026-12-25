import { useState } from 'react';
import {
  JOBS,
  PARTY_EXP_BONUS_PER_MEMBER,
  PARTY_EXP_SHARE_RANGE,
  PARTY_MAX_MEMBERS,
} from '@game/shared';
import type { JobId, PartyInviteEvent, PartyState } from '@game/shared';
import { soundEngine } from '../lib/audio';
import { requestWithAck, type GameClientSocket } from '../lib/socket';

export interface OnlinePlayerSummary {
  readonly id: string;
  readonly name: string;
  readonly job: JobId;
  readonly baseLevel: number;
  readonly hp: number;
  readonly maxHp: number;
  readonly sp: number;
  readonly maxSp: number;
  readonly partyId: string | null;
}

interface PartyPanelProps {
  readonly socket: GameClientSocket;
  readonly selfCharacterId: string;
  readonly party: PartyState | null;
  readonly pendingInvite: PartyInviteEvent | null;
  readonly onlinePlayers: readonly OnlinePlayerSummary[];
  readonly approxServerNow: number;
  readonly pickerOpen: boolean;
  readonly topOffsetClass?: string;
  readonly onTogglePicker: () => void;
  readonly onClearInvite: () => void;
  readonly onNotify: (message: string) => void;
  readonly onHide?: () => void;
}

export function PartyPanel({
  socket,
  selfCharacterId,
  party,
  pendingInvite,
  onlinePlayers,
  approxServerNow,
  pickerOpen,
  topOffsetClass = 'top-[248px]',
  onTogglePicker,
  onClearInvite,
  onNotify,
  onHide,
}: PartyPanelProps) {
  const [busy, setBusy] = useState(false);

  const isLeader = party !== null && party.leaderId === selfCharacterId;
  const partyFull = party !== null && party.members.length >= PARTY_MAX_MEMBERS;
  const canInvite = party === null || (isLeader && !partyFull);

  const onlineById = new Map<string, OnlinePlayerSummary>();
  for (const p of onlinePlayers) {
    onlineById.set(p.id, p);
  }

  const invitablePlayers = onlinePlayers.filter(
    (p) => p.id !== selfCharacterId && p.partyId === null,
  );

  const bonusPct =
    party && party.members.length > 1
      ? Math.round((party.members.length - 1) * PARTY_EXP_BONUS_PER_MEMBER * 100)
      : 0;

  const handleCreate = async (): Promise<void> => {
    if (busy) return;
    setBusy(true);
    try {
      const res = await requestWithAck<PartyState>((ack) => socket.emit('party:create', ack));
      if (!res.ok) {
        onNotify(res.error);
      } else {
        soundEngine.play('pickup');
        onNotify('สร้างปาร์ตี้สำเร็จ! เชิญเพื่อนเพื่อรับโบนัส EXP แชร์');
      }
    } finally {
      setBusy(false);
    }
  };

  const handleInvite = async (targetCharacterId: string): Promise<void> => {
    if (busy) return;
    setBusy(true);
    try {
      const res = await requestWithAck<{ invitedName: string }>((ack) =>
        socket.emit('party:invite', { targetCharacterId }, ack),
      );
      if (!res.ok) {
        onNotify(res.error);
      } else {
        soundEngine.play('pickup');
        onNotify(`ส่งคำเชิญเข้าปาร์ตี้ถึง ${res.data.invitedName} แล้ว`);
      }
    } finally {
      setBusy(false);
    }
  };

  const handleRespond = async (accept: boolean): Promise<void> => {
    if (!pendingInvite || busy) return;
    setBusy(true);
    try {
      const res = await requestWithAck<PartyState | null>((ack) =>
        socket.emit('party:respond', { inviteId: pendingInvite.inviteId, accept }, ack),
      );
      onClearInvite();
      if (!res.ok) {
        onNotify(res.error);
      } else if (accept) {
        soundEngine.play('levelUp');
        onNotify(`เข้าร่วมปาร์ตี้ของ ${pendingInvite.fromName} สำเร็จ!`);
      }
    } finally {
      setBusy(false);
    }
  };

  const handleLeave = async (): Promise<void> => {
    if (busy) return;
    setBusy(true);
    try {
      const res = await requestWithAck<{ left: true }>((ack) => socket.emit('party:leave', ack));
      if (!res.ok) {
        onNotify(res.error);
      } else {
        onNotify('ออกจากปาร์ตี้แล้ว');
      }
    } finally {
      setBusy(false);
    }
  };

  const handleKick = async (targetCharacterId: string, name: string): Promise<void> => {
    if (busy) return;
    setBusy(true);
    try {
      const res = await requestWithAck<PartyState>((ack) =>
        socket.emit('party:kick', { targetCharacterId }, ack),
      );
      if (!res.ok) {
        onNotify(res.error);
      } else {
        onNotify(`นำ ${name} ออกจากปาร์ตี้แล้ว`);
      }
    } finally {
      setBusy(false);
    }
  };

  const inviteRemainSec = pendingInvite
    ? Math.max(0, Math.ceil((pendingInvite.expiresAt - approxServerNow) / 1000))
    : 0;

  return (
    <>
      {/* Left-Side Party HUD below Character HUD */}
      <aside className={`pointer-events-auto absolute ${topOffsetClass} left-4 z-20 w-72 rounded-2xl border border-emerald-500/35 bg-slate-950/80 backdrop-blur-md p-3 shadow-xl`}>
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-1.5 min-w-0">
            <span className="text-xs font-black text-emerald-300">
              👥 ปาร์ตี้ {party ? `(${party.members.length}/${PARTY_MAX_MEMBERS})` : '[P]'}
            </span>
            {bonusPct > 0 && (
              <span className="rounded bg-emerald-500/20 border border-emerald-400/40 px-1.5 py-0.2 text-[9px] font-bold text-emerald-200 whitespace-nowrap">
                +{bonusPct}% EXP
              </span>
            )}
          </div>

          <div className="flex items-center gap-1 shrink-0">
            {canInvite && (
              <button
                type="button"
                disabled={busy}
                onClick={onTogglePicker}
                className="rounded-lg border border-emerald-400/45 bg-emerald-500/15 px-2 py-0.5 text-[10px] font-bold text-emerald-200 hover:bg-emerald-500/25 cursor-pointer disabled:opacity-50"
              >
                {pickerOpen ? 'ปิดรายชื่อ' : '+ เชิญ'}
              </button>
            )}
            {party ? (
              <button
                type="button"
                disabled={busy}
                onClick={() => void handleLeave()}
                className="rounded-lg border border-rose-500/40 bg-rose-500/15 px-2 py-0.5 text-[10px] font-bold text-rose-200 hover:bg-rose-500/25 cursor-pointer disabled:opacity-50"
              >
                ออก
              </button>
            ) : (
              <button
                type="button"
                disabled={busy}
                onClick={() => void handleCreate()}
                className="rounded-lg border border-cyan-400/45 bg-cyan-500/15 px-2 py-0.5 text-[10px] font-bold text-cyan-200 hover:bg-cyan-500/25 cursor-pointer disabled:opacity-50"
              >
                สร้าง
              </button>
            )}
            {onHide && (
              <button
                type="button"
                title="ซ่อนหน้าต่างปาร์ตี้"
                onClick={onHide}
                className="rounded-lg px-1.5 py-0.5 text-[10px] font-bold text-slate-400 hover:bg-slate-800 hover:text-white cursor-pointer"
              >
                ✕
              </button>
            )}
          </div>
        </div>

        {/* Party Members with live 20Hz HP & SP bars */}
        {party ? (
          <div className="mt-2 space-y-1.5">
            {party.members.map((member) => {
              const live = onlineById.get(member.characterId);
              const hp = live ? live.hp : member.hp;
              const maxHp = Math.max(1, live ? live.maxHp : member.maxHp);
              const sp = live ? live.sp : member.sp;
              const maxSp = Math.max(1, live ? live.maxSp : member.maxSp);
              const baseLevel = live ? live.baseLevel : member.baseLevel;
              const hpPct = Math.min(100, Math.round((hp / maxHp) * 100));
              const spPct = Math.min(100, Math.round((sp / maxSp) * 100));
              const memberIsLeader = member.characterId === party.leaderId;
              const isSelf = member.characterId === selfCharacterId;
              const isDead = hp <= 0;

              return (
                <div
                  key={member.characterId}
                  className={`rounded-xl border px-2.5 py-1.5 ${
                    isSelf
                      ? 'border-amber-400/35 bg-amber-500/10'
                      : 'border-slate-700/70 bg-slate-900/75'
                  }`}
                >
                  <div className="flex items-center justify-between gap-1 text-[11px]">
                    <div className="flex items-center gap-1 min-w-0">
                      {memberIsLeader && <span title="หัวหน้าปาร์ตี้">👑</span>}
                      <span className="font-bold text-white truncate">{member.name}</span>
                      <span className="text-[9px] text-cyan-300 shrink-0">
                        LV.{baseLevel} {JOBS[member.job].name.split(' ')[0]}
                      </span>
                    </div>
                    <div className="flex items-center gap-1 shrink-0">
                      <span
                        className={`font-mono text-[10px] ${
                          isDead ? 'text-rose-400 font-black' : 'text-slate-300'
                        }`}
                      >
                        {isDead ? 'หมดสติ' : `${hp}/${maxHp}`}
                      </span>
                      {isLeader && !isSelf && (
                        <button
                          type="button"
                          disabled={busy}
                          title={`เตะ ${member.name} ออกจากปาร์ตี้`}
                          onClick={() => void handleKick(member.characterId, member.name)}
                          className="rounded px-1 text-[10px] text-rose-300 hover:bg-rose-500/25 cursor-pointer"
                        >
                          ✕
                        </button>
                      )}
                    </div>
                  </div>
                  <div className="mt-1 h-1.5 rounded-full bg-slate-800 overflow-hidden">
                    <div
                      className={`h-full transition-all duration-100 ${
                        hpPct <= 25
                          ? 'bg-rose-500'
                          : hpPct <= 55
                            ? 'bg-amber-400'
                            : 'bg-emerald-400'
                      }`}
                      style={{ width: `${hpPct}%` }}
                    />
                  </div>
                  <div className="mt-0.5 h-1 rounded-full bg-slate-800 overflow-hidden">
                    <div
                      className="h-full bg-sky-400 transition-all duration-100"
                      style={{ width: `${spPct}%` }}
                    />
                  </div>
                </div>
              );
            })}
            <p className="text-[10px] text-slate-400">
              แชร์ EXP และสิทธิ์เก็บของในระยะ {PARTY_EXP_SHARE_RANGE}m
            </p>
          </div>
        ) : (
          <p className="mt-1.5 text-[11px] text-slate-400">
            รวมทีมสูงสุด {PARTY_MAX_MEMBERS} คน เพื่อแชร์ EXP (+10%/คน) และดูหลอดเลือดเพื่อน
          </p>
        )}

        {/* Quick-Invite Online Players Picker */}
        {pickerOpen && canInvite && (
          <div className="mt-2.5 border-t border-slate-700/80 pt-2">
            <div className="text-[10px] font-bold text-slate-300 mb-1.5">
              ผู้เล่นว่างในแมป ({invitablePlayers.length})
            </div>
            {invitablePlayers.length === 0 ? (
              <div className="text-[11px] text-slate-500 italic">
                ยังไม่มีผู้เล่นอื่นที่ว่างในแมปนี้
              </div>
            ) : (
              <div className="max-h-32 overflow-y-auto space-y-1 pr-0.5">
                {invitablePlayers.map((candidate) => (
                  <div
                    key={candidate.id}
                    className="flex items-center justify-between gap-2 rounded-lg border border-slate-800 bg-slate-900/80 px-2 py-1 text-[11px]"
                  >
                    <div className="min-w-0 truncate">
                      <span className="font-bold text-white">{candidate.name}</span>{' '}
                      <span className="text-[10px] text-slate-400">LV.{candidate.baseLevel}</span>
                    </div>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => void handleInvite(candidate.id)}
                      className="rounded-md bg-emerald-600/80 px-2 py-0.5 text-[10px] font-bold text-white hover:bg-emerald-500 cursor-pointer shrink-0 disabled:opacity-50"
                    >
                      เชิญ
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
      </aside>

      {/* Incoming Party Invite Toast */}
      {pendingInvite && (
        <div className="pointer-events-auto fixed bottom-28 left-1/2 z-30 -translate-x-1/2 w-80 rounded-2xl border-2 border-emerald-400/75 bg-slate-950/95 backdrop-blur-md p-4 shadow-[0_0_32px_rgba(16,185,129,0.4)]">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-black uppercase tracking-wider text-emerald-300">
              👥 คำเชิญเข้าปาร์ตี้
            </span>
            <span className="font-mono text-[11px] text-slate-400">{inviteRemainSec}s</span>
          </div>
          <p className="mt-1.5 text-sm text-white">
            <span className="font-black text-amber-300">{pendingInvite.fromName}</span>{' '}
            ชวนคุณเข้าร่วมปาร์ตี้
          </p>
          <div className="mt-3 grid grid-cols-2 gap-2">
            <button
              type="button"
              disabled={busy}
              onClick={() => void handleRespond(true)}
              className="rounded-xl bg-emerald-500 py-1.5 text-xs font-black text-slate-950 hover:bg-emerald-400 cursor-pointer disabled:opacity-50"
            >
              เข้าร่วม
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
        </div>
      )}
    </>
  );
}
