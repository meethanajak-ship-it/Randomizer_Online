import { useState } from 'react';
import { JOBS, SKILLS, STAT_KEYS } from '@game/shared';
import type { JobId, SelfState } from '@game/shared';
import { soundEngine } from '../lib/audio';
import { requestWithAck, type GameClientSocket } from '../lib/socket';
import { PixelAvatar } from './PixelAvatar';

interface JobAdvanceModalProps {
  readonly socket: GameClientSocket;
  readonly selfState: SelfState;
  readonly onClose: () => void;
}

const TIER_LABEL: Readonly<Record<1 | 2 | 3, string>> = {
  1: 'Class 1 (เริ่มต้น)',
  2: 'Class 2 (คลาสสูง)',
  3: 'Class 3 (ตำนาน)',
};

function buildEvolutionChain(jobId: JobId): JobId[] {
  const family = JOBS[jobId].family;
  const chain: JobId[] = [family];
  let cursor: JobId = family;
  while (JOBS[cursor].advancesTo.length > 0) {
    const next: JobId | undefined = JOBS[cursor].advancesTo[0];
    if (!next) break;
    chain.push(next);
    cursor = next;
  }
  return chain;
}

export function JobAdvanceModal({ socket, selfState, onClose }: JobAdvanceModalProps) {
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);

  const currentJobDef = JOBS[selfState.job];
  const chain = buildEvolutionChain(selfState.job);
  const nextJobId = currentJobDef.advancesTo[0] ?? null;
  const nextJobDef = nextJobId ? JOBS[nextJobId] : null;
  const req = nextJobDef?.advanceReq;

  const baseOk = req ? selfState.baseLevel >= req.minBaseLevel : false;
  const jobOk = req ? selfState.jobLevel >= req.minJobLevel : false;
  const goldOk = req ? selfState.gold >= req.goldCost : false;
  const canAdvance = nextJobId !== null && baseOk && jobOk && goldOk && !busy;

  const handleAdvance = async (): Promise<void> => {
    if (!nextJobId || !canAdvance) return;
    setBusy(true);
    setFeedback(null);
    try {
      const res = await requestWithAck<SelfState>((ack) =>
        socket.emit('job:advance', { targetJob: nextJobId }, ack),
      );
      if (!res.ok) {
        setFeedback(res.error);
      } else {
        soundEngine.play('levelUp');
        const newDef = JOBS[res.data.job];
        setFeedback(
          `🌟 เปลี่ยนอาชีพเป็น ${newDef.name} (${newDef.nameTh}) สำเร็จ! ปลดล็อกสกิลใหม่ ${SKILLS[newDef.signatureSkill].name} และรับ +10 Status / +5 Skill Points!`,
        );
      }
    } finally {
      setBusy(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 backdrop-blur-sm p-4"
      onClick={onClose}
    >
      <div
        className="w-full max-w-2xl max-h-[90vh] overflow-y-auto rounded-2xl border border-amber-400/55 bg-slate-950/95 p-5 sm:p-6 shadow-[0_0_55px_rgba(251,191,36,0.22)]"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-center justify-between gap-3 border-b border-slate-800 pb-3.5">
          <div>
            <h2 className="text-lg font-black text-amber-300 flex items-center gap-2">
              ⚔️ ระบบเปลี่ยนอาชีพ (Job Advancement)
            </h2>
            <p className="text-xs text-slate-400 mt-0.5">
              สายอาชีพปัจจุบัน: <span className="font-bold text-white">{currentJobDef.name}</span> ({currentJobDef.nameTh}) • {TIER_LABEL[currentJobDef.tier]}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-xl border border-slate-700 bg-slate-900 px-3 py-1.5 text-xs font-bold text-slate-300 hover:text-white cursor-pointer"
          >
            ปิด [J]
          </button>
        </div>

        {feedback && (
          <div className="mt-3 rounded-xl border border-emerald-400/50 bg-emerald-500/15 px-3.5 py-2.5 text-xs font-semibold text-emerald-200">
            {feedback}
          </div>
        )}

        {/* 3-Tier Evolution Track */}
        <div className="mt-4">
          <div className="text-[11px] font-black uppercase tracking-wider text-slate-400 mb-2">
            เส้นทางวิวัฒนาการคลาส (RO × MapleStory Path)
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            {chain.map((tierJobId) => {
              const def = JOBS[tierJobId];
              const isCurrent = tierJobId === selfState.job;
              const isUnlocked = def.tier <= currentJobDef.tier;
              const sigSkill = SKILLS[def.signatureSkill];

              return (
                <div
                  key={tierJobId}
                  className={`relative rounded-2xl border p-3.5 flex flex-col items-center text-center transition ${
                    isCurrent
                      ? 'border-amber-400 bg-amber-950/30 shadow-[0_0_24px_rgba(251,191,36,0.22)]'
                      : isUnlocked
                        ? 'border-emerald-500/40 bg-emerald-950/15'
                        : 'border-slate-800 bg-slate-900/60'
                  }`}
                >
                  <span
                    className={`rounded-md px-2 py-0.5 text-[10px] font-black uppercase ${
                      isCurrent
                        ? 'bg-amber-400 text-slate-950'
                        : isUnlocked
                          ? 'bg-emerald-500/25 text-emerald-300'
                          : 'bg-slate-800 text-slate-400'
                    }`}
                  >
                    {isCurrent ? `ปัจจุบัน • C${def.tier}` : `Class ${def.tier}`}
                  </span>

                  <div
                    className="mt-2.5 rounded-xl p-2 border border-white/10"
                    style={{ backgroundColor: `${def.palette.primary}30` }}
                  >
                    <PixelAvatar job={tierJobId} size={64} />
                  </div>

                  <div className="mt-2 text-sm font-black text-white">{def.name}</div>
                  <div className="text-[11px] text-cyan-300">{def.nameTh}</div>

                  {def.advanceReq ? (
                    <div className="mt-2 text-[10px] font-mono text-slate-400">
                      LV.{def.advanceReq.minBaseLevel} • Job {def.advanceReq.minJobLevel} •{' '}
                      {def.advanceReq.goldCost.toLocaleString()} G
                    </div>
                  ) : (
                    <div className="mt-2 text-[10px] font-mono text-slate-500">อาชีพเริ่มต้น</div>
                  )}

                  <div className="mt-2 w-full rounded-lg border border-fuchsia-500/25 bg-fuchsia-950/25 px-2 py-1.5 text-[10px]">
                    <div className="font-bold text-fuchsia-300 truncate">⚡ {sigSkill.name}</div>
                    <div className="text-slate-400 truncate">{sigSkill.nameTh}</div>
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        {/* Next Advancement Requirements & Rewards */}
        {nextJobDef && req ? (
          <div className="mt-5 rounded-2xl border border-cyan-500/40 bg-slate-900/80 p-4 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="text-sm font-black text-white">
                  ขั้นตอนถัดไป: เปลี่ยนเป็น{' '}
                  <span className="text-amber-300">{nextJobDef.name}</span> ({nextJobDef.nameTh})
                </h3>
                <p className="text-[11px] text-slate-400 mt-0.5">{nextJobDef.theme}</p>
              </div>
              <span className="rounded-lg border border-amber-400/50 bg-amber-500/15 px-2.5 py-1 text-xs font-black text-amber-200">
                Class {nextJobDef.tier}
              </span>
            </div>

            {/* Requirement Checklist */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 text-xs">
              <div
                className={`rounded-xl border px-3 py-2 flex items-center justify-between ${
                  baseOk
                    ? 'border-emerald-500/45 bg-emerald-950/30 text-emerald-200'
                    : 'border-rose-500/40 bg-rose-950/25 text-rose-200'
                }`}
              >
                <span>{baseOk ? '✅' : '❌'} Base LV</span>
                <span className="font-mono font-black">
                  {selfState.baseLevel} / {req.minBaseLevel}
                </span>
              </div>
              <div
                className={`rounded-xl border px-3 py-2 flex items-center justify-between ${
                  jobOk
                    ? 'border-emerald-500/45 bg-emerald-950/30 text-emerald-200'
                    : 'border-rose-500/40 bg-rose-950/25 text-rose-200'
                }`}
              >
                <span>{jobOk ? '✅' : '❌'} Job LV</span>
                <span className="font-mono font-black">
                  {selfState.jobLevel} / {req.minJobLevel}
                </span>
              </div>
              <div
                className={`rounded-xl border px-3 py-2 flex items-center justify-between ${
                  goldOk
                    ? 'border-emerald-500/45 bg-emerald-950/30 text-emerald-200'
                    : 'border-rose-500/40 bg-rose-950/25 text-rose-200'
                }`}
              >
                <span>{goldOk ? '✅' : '❌'} Gold</span>
                <span className="font-mono font-black">
                  {selfState.gold.toLocaleString()} / {req.goldCost.toLocaleString()}
                </span>
              </div>
            </div>

            {/* Bonus Stats & Newly Unlocked Skill */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
              <div className="rounded-xl border border-slate-800 bg-slate-950/75 p-3">
                <div className="text-[11px] font-bold text-cyan-300 mb-1.5">
                  🎁 โบนัสพลังถาวรที่จะได้รับ
                </div>
                <div className="flex flex-wrap gap-1.5">
                  <span className="rounded bg-amber-500/20 px-2 py-0.5 font-mono font-bold text-amber-200">
                    +10 Status Pts
                  </span>
                  <span className="rounded bg-cyan-500/20 px-2 py-0.5 font-mono font-bold text-cyan-200">
                    +5 Skill Pts
                  </span>
                  {nextJobDef.advanceBonusStats &&
                    STAT_KEYS.map((key) => {
                      const val = nextJobDef.advanceBonusStats?.[key];
                      if (!val) return null;
                      return (
                        <span
                          key={key}
                          className="rounded bg-slate-800 px-2 py-0.5 font-mono font-bold text-emerald-300 uppercase"
                        >
                          +{val} {key}
                        </span>
                      );
                    })}
                </div>
                <div className="mt-2 text-[11px] text-slate-400">
                  HP Factor ×{nextJobDef.hpFactor} • Base ASPD {nextJobDef.baseAspd} • ความเร็ว{' '}
                  {nextJobDef.moveSpeed}
                </div>
              </div>

              <div className="rounded-xl border border-fuchsia-500/35 bg-fuchsia-950/25 p-3">
                <div className="text-[11px] font-bold text-fuchsia-300 mb-1">
                  ⚡ สกิลใหม่ที่จะปลดล็อก
                </div>
                {(() => {
                  const sk = SKILLS[nextJobDef.signatureSkill];
                  return (
                    <>
                      <div className="font-black text-white">
                        {sk.name}{' '}
                        <span className="text-[11px] font-normal text-slate-300">
                          ({sk.nameTh})
                        </span>
                      </div>
                      <p className="mt-1 text-[11px] text-slate-300">{sk.description}</p>
                      <div className="mt-1.5 text-[10px] font-mono text-sky-300">
                        SP {sk.spCost} • CD {sk.cooldownMs / 1000}s
                        {sk.aoeRadius ? ` • AoE ${sk.aoeRadius}m` : ''}
                        {sk.hits > 1 ? ` • ${sk.hits} Hits` : ''}
                      </div>
                    </>
                  );
                })()}
              </div>
            </div>

            <button
              type="button"
              disabled={!canAdvance}
              onClick={() => void handleAdvance()}
              className={`w-full rounded-xl py-3 text-sm font-black transition ${
                canAdvance
                  ? 'bg-gradient-to-r from-amber-400 via-fuchsia-500 to-cyan-500 text-slate-950 shadow-[0_0_25px_rgba(251,191,36,0.45)] hover:brightness-110 cursor-pointer'
                  : 'border border-slate-700 bg-slate-900 text-slate-500 cursor-not-allowed'
              }`}
            >
              {busy
                ? 'กำลังเปลี่ยนอาชีพ...'
                : canAdvance
                  ? `✨ เปลี่ยนอาชีพเป็น ${nextJobDef.name} (${nextJobDef.nameTh})!`
                  : 'ยังไม่ครบเงื่อนไข Base LV / Job LV / Gold'}
            </button>
          </div>
        ) : (
          <div className="mt-5 rounded-2xl border border-amber-400/50 bg-gradient-to-r from-amber-950/40 via-fuchsia-950/40 to-cyan-950/40 p-5 text-center">
            <div className="text-2xl mb-1">👑</div>
            <div className="text-base font-black text-amber-300">
              คุณบรรลุคลาสสูงสุด Tier 3 แล้ว!
            </div>
            <p className="mt-1 text-xs text-slate-300">
              {currentJobDef.name} ({currentJobDef.nameTh}) ปลดล็อกสกิลทั้งหมดของสายอาชีพเรียบร้อยแล้ว
            </p>
          </div>
        )}
      </div>
    </div>
  );
}
