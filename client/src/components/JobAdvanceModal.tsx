import { useState } from 'react';
import { ITEMS, JOBS, JOB_IDS, MONSTERS, QUESTS, SKILLS, STAT_KEYS } from '@game/shared';
import type { JobId, SelfState } from '@game/shared';
import { soundEngine } from '../lib/audio';
import { requestWithAck, type GameClientSocket } from '../lib/socket';
import { PixelAvatar } from './PixelAvatar';

interface JobAdvanceModalProps {
  readonly socket: GameClientSocket;
  readonly selfState: SelfState;
  readonly onClose: () => void;
}

function buildLinearChain(jobId: JobId): JobId[] {
  const family = JOBS[jobId].family;
  const startId: JobId = family === 'drifter' ? 'super_novice' : family;
  const chain: JobId[] = ['drifter'];
  if (!chain.includes(startId)) chain.push(startId);
  let cursor: JobId = startId;
  while (JOBS[cursor].advancesTo.length > 0) {
    const next: JobId | undefined = JOBS[cursor].advancesTo[0];
    if (!next) break;
    chain.push(next);
    cursor = next;
  }
  return chain;
}

export function JobAdvanceModal({ socket, selfState, onClose }: JobAdvanceModalProps) {
  const currentJobDef = JOBS[selfState.job];
  const isNoviceBranch = selfState.job === 'drifter';
  const inStarterTown = selfState.mapId === 'starter_town_00';
  const branchOptions = currentJobDef.advancesTo;

  const [selectedTarget, setSelectedTarget] = useState<JobId | null>(
    () => branchOptions[0] ?? null,
  );
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);

  const effectiveTarget: JobId | null =
    selectedTarget && branchOptions.includes(selectedTarget)
      ? selectedTarget
      : (branchOptions[0] ?? null);
  const nextJobDef = effectiveTarget ? JOBS[effectiveTarget] : null;
  const req = nextJobDef?.advanceReq;

  const reqQuestId = req?.requiredQuestId ?? null;
  const reqQuestDef = reqQuestId ? QUESTS[reqQuestId] : null;
  const reqQuestEntry = reqQuestId ? selfState.questProgress?.[reqQuestId] : undefined;
  const reqQuestStatus = reqQuestEntry?.status ?? 'available';
  const reqQuestProgress = reqQuestEntry?.progress ?? 0;
  const reqQuestReadyToClaim =
    reqQuestDef !== null && reqQuestStatus === 'active' && reqQuestProgress >= reqQuestDef.targetCount;
  const questOk = reqQuestId === null || reqQuestStatus === 'claimed';

  const baseOk = req ? selfState.baseLevel >= req.minBaseLevel : false;
  const jobOk = req ? selfState.jobLevel >= req.minJobLevel : false;
  const goldOk = req ? selfState.gold >= req.goldCost : false;
  const canAdvance = effectiveTarget !== null && baseOk && jobOk && goldOk && questOk && !busy;

  const handleAcceptJobQuest = async (): Promise<void> => {
    if (!reqQuestId || busy) return;
    setBusy(true);
    setFeedback(null);
    try {
      const res = await requestWithAck<SelfState>((ack) =>
        socket.emit('quest:accept', { questId: reqQuestId }, ack),
      );
      if (!res.ok) {
        setFeedback(res.error);
      } else {
        soundEngine.play('pickup');
        setFeedback(
          `📜 รับเควส "${QUESTS[reqQuestId].nameTh}" แล้ว! ออกไปกำจัด ${MONSTERS[QUESTS[reqQuestId].targetMonsterId].name} ${QUESTS[reqQuestId].targetCount} ตัว แล้วกลับมาส่งเควสเพื่อเลือกอาชีพ!`,
        );
      }
    } finally {
      setBusy(false);
    }
  };

  const handleClaimJobQuest = async (): Promise<void> => {
    if (!reqQuestId || busy) return;
    setBusy(true);
    setFeedback(null);
    try {
      const res = await requestWithAck<SelfState>((ack) =>
        socket.emit('quest:claim', { questId: reqQuestId }, ack),
      );
      if (!res.ok) {
        setFeedback(res.error);
      } else {
        soundEngine.play('levelUp');
        setFeedback('🎉 ส่งเควสเปลี่ยนอาชีพสำเร็จ! ตอนนี้คุณสามารถเลือก 1 ใน 6 สายอาชีพด้านล่างได้เลย!');
      }
    } finally {
      setBusy(false);
    }
  };

  const handleAdvance = async (): Promise<void> => {
    if (!effectiveTarget || !canAdvance) return;
    setBusy(true);
    setFeedback(null);
    try {
      const res = await requestWithAck<SelfState>((ack) =>
        socket.emit('job:advance', { targetJob: effectiveTarget }, ack),
      );
      if (!res.ok) {
        setFeedback(res.error);
      } else {
        soundEngine.play('levelUp');
        const newDef = JOBS[res.data.job];
        setFeedback(
          `🌟 เปลี่ยนอาชีพเป็น ${newDef.name} (${newDef.nameTh}) สำเร็จ! โหลดสกิลอาชีพใหม่ลงช่อง 1–9 พร้อมรับโบนัสแล้ว!`,
        );
      }
    } finally {
      setBusy(false);
    }
  };

  const handleGmSwitchJob = async (targetJob: JobId): Promise<void> => {
    if (busy || !selfState.isGm || targetJob === selfState.job) return;
    setBusy(true);
    setFeedback(null);
    try {
      const res = await requestWithAck<SelfState>((ack) =>
        socket.emit('job:advance', { targetJob }, ack),
      );
      if (!res.ok) {
        setFeedback(res.error);
      } else {
        soundEngine.play('levelUp');
        const newDef = JOBS[res.data.job];
        setFeedback(
          `👑 [GM] เปลี่ยนอาชีพทันทีเป็น ${newDef.name} (${newDef.nameTh}) พร้อมโหลดสกิลช่อง 1–9 แล้ว!`,
        );
      }
    } finally {
      setBusy(false);
    }
  };

  const linearChain = isNoviceBranch ? [] : buildLinearChain(selfState.job);

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 backdrop-blur-sm p-4"
      onClick={onClose}
    >
      <div
        className="w-full max-w-3xl max-h-[90vh] overflow-y-auto rounded-2xl border border-amber-400/55 bg-slate-950/95 p-5 sm:p-6 shadow-[0_0_55px_rgba(251,191,36,0.22)]"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-center justify-between gap-3 border-b border-slate-800 pb-3.5">
          <div>
            <h2 className="text-lg font-black text-amber-300 flex items-center gap-2">
              ⚔️ ระบบเปลี่ยนอาชีพ (Job Advancement)
            </h2>
            <p className="text-xs text-slate-400 mt-0.5">
              อาชีพปัจจุบัน:{' '}
              <span className="font-bold text-white">
                {currentJobDef.nameTh} ({currentJobDef.name})
              </span>{' '}
              • Base LV.{selfState.baseLevel} / Job LV.{selfState.jobLevel}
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

        {/* GM Instant Free Class Selector (All 18 Multiverse Classes — Zero Restrictions!) */}
        {selfState.isGm && (
          <div className="mt-4 rounded-2xl border-2 border-amber-400/70 bg-gradient-to-br from-amber-950/35 via-slate-900/90 to-fuchsia-950/30 p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <div className="text-xs font-black text-amber-300 flex items-center gap-1.5">
                  👑 สิทธิ์ GM: เลือกเปลี่ยนอาชีพได้ทันทีทุกคลาส (18 อาชีพ)
                </div>
                <p className="text-[11px] text-slate-300 mt-0.5">
                  คลิกอาชีพใดก็ได้เพื่อสลับทันทีโดยไม่ติดเงื่อนไข Base LV / Job LV / เควส / Gold (โหลดสกิลช่อง 1–9 อัตโนมัติ)
                </p>
              </div>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
              {JOB_IDS.map((jid) => {
                const def = JOBS[jid];
                const active = jid === selfState.job;
                return (
                  <button
                    key={jid}
                    type="button"
                    disabled={busy || active}
                    onClick={() => void handleGmSwitchJob(jid)}
                    className={`rounded-xl border p-2 text-left transition flex items-center gap-2 ${
                      active
                        ? 'border-amber-400 bg-amber-500/25 cursor-default'
                        : 'border-slate-700/80 bg-slate-950/80 hover:border-cyan-400 hover:bg-slate-900 cursor-pointer disabled:opacity-45'
                    }`}
                  >
                    <div
                      className="rounded-lg p-1 border border-white/10 shrink-0"
                      style={{ backgroundColor: `${def.palette.primary}30` }}
                    >
                      <PixelAvatar job={jid} size={34} />
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-1">
                        <span className="rounded bg-slate-800 px-1 text-[9px] font-black text-cyan-300 shrink-0">
                          {jid === 'drifter' ? 'เริ่ม' : `C${def.tier}`}
                        </span>
                        <span className="text-[11px] font-black text-white truncate">
                          {def.name}
                        </span>
                      </div>
                      <div className="text-[10px] text-amber-200/90 truncate">{def.nameTh}</div>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {/* Novice Job Change Quest Banner (LV.10 / Job 10 -> Quest -> Choose 1 of 6) */}
        {isNoviceBranch && reqQuestDef && (
          <div
            className={`mt-4 rounded-2xl border p-4 ${
              reqQuestStatus === 'claimed'
                ? 'border-emerald-400/60 bg-emerald-950/25'
                : reqQuestReadyToClaim
                  ? 'border-amber-300 bg-amber-950/35 shadow-[0_0_24px_rgba(251,191,36,0.25)]'
                  : 'border-cyan-400/50 bg-slate-900/85'
            }`}
          >
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-2 flex-wrap">
                  <span className="rounded bg-amber-400 px-2 py-0.5 text-[10px] font-black text-slate-950">
                    เควสเปลี่ยนอาชีพ
                  </span>
                  <h3 className="text-sm font-black text-white">{reqQuestDef.nameTh}</h3>
                  {reqQuestStatus === 'claimed' && (
                    <span className="rounded bg-emerald-500/25 px-2 py-0.5 text-[10px] font-black text-emerald-300">
                      ✅ ผ่านเควสแล้ว — เลือกอาชีพด้านล่างได้เลย!
                    </span>
                  )}
                </div>
                <p className="mt-1 text-xs text-slate-300">{reqQuestDef.description}</p>

                {reqQuestStatus === 'active' && (
                  <div className="mt-2 max-w-md">
                    <div className="flex justify-between text-[11px] font-bold">
                      <span className="text-cyan-200">
                        เป้าหมาย: กำจัด {MONSTERS[reqQuestDef.targetMonsterId].name}
                      </span>
                      <span className="font-mono text-white">
                        {reqQuestProgress} / {reqQuestDef.targetCount}
                      </span>
                    </div>
                    <div className="mt-1 h-2 rounded-full bg-slate-800 overflow-hidden">
                      <div
                        className={`h-full transition-all ${
                          reqQuestReadyToClaim ? 'bg-amber-400' : 'bg-cyan-400'
                        }`}
                        style={{
                          width: `${Math.min(100, Math.round((reqQuestProgress / reqQuestDef.targetCount) * 100))}%`,
                        }}
                      />
                    </div>
                  </div>
                )}
              </div>

              <div className="shrink-0">
                {reqQuestStatus === 'claimed' ? (
                  <span className="inline-block rounded-xl border border-emerald-400/50 bg-emerald-500/15 px-3 py-2 text-xs font-black text-emerald-300">
                    ✅ ปลดล็อก 6 สายแล้ว
                  </span>
                ) : reqQuestReadyToClaim ? (
                  <button
                    type="button"
                    disabled={!inStarterTown || busy}
                    onClick={() => void handleClaimJobQuest()}
                    className={`rounded-xl px-4 py-2 text-xs font-black shadow transition ${
                      inStarterTown
                        ? 'bg-gradient-to-r from-amber-400 to-orange-500 text-slate-950 hover:brightness-110 cursor-pointer animate-pulse'
                        : 'border border-amber-400/40 bg-slate-900 text-amber-300/80 cursor-not-allowed'
                    }`}
                  >
                    {!inStarterTown
                      ? '🏘️ กลับเมืองส่งเควส'
                      : busy
                        ? 'กำลังส่ง...'
                        : '🎁 ส่งเควสเปลี่ยนอาชีพ!'}
                  </button>
                ) : reqQuestStatus === 'active' ? (
                  <span className="inline-block rounded-xl border border-cyan-400/50 bg-cyan-500/15 px-3 py-2 text-xs font-bold text-cyan-200">
                    กำลังทำเควส ({reqQuestProgress}/{reqQuestDef.targetCount})
                  </span>
                ) : (
                  <button
                    type="button"
                    disabled={!inStarterTown || !baseOk || !jobOk || busy}
                    onClick={() => void handleAcceptJobQuest()}
                    className={`rounded-xl px-4 py-2 text-xs font-black transition ${
                      inStarterTown && baseOk && jobOk
                        ? 'bg-gradient-to-r from-amber-400 via-fuchsia-500 to-cyan-500 text-slate-950 shadow hover:brightness-110 cursor-pointer'
                        : 'border border-slate-700 bg-slate-900 text-slate-500 cursor-not-allowed'
                    }`}
                  >
                    {!inStarterTown
                      ? '🏘️ รับในเมืองเริ่มต้น'
                      : baseOk && jobOk
                        ? busy
                          ? 'กำลังรับ...'
                          : '📜 รับเควสเปลี่ยนอาชีพ!'
                        : '🔒 ต้องถึง LV.10 & Job 10'}
                  </button>
                )}
              </div>
            </div>
          </div>
        )}

        {/* Branching Selector (for Rookie Brawler) OR Linear Evolution Track (for Class 1/2/3) */}
        {isNoviceBranch ? (
          <div className="mt-4">
            <div className="text-[11px] font-black uppercase tracking-wider text-amber-300 mb-2">
              เลือกสายอาชีพที่ต้องการเปลี่ยน ({branchOptions.length} สาย)
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
              {branchOptions.map((targetId) => {
                const def = JOBS[targetId];
                const isSelected = effectiveTarget === targetId;
                const tier2 = def.advancesTo[0];
                const tier3 = tier2 ? JOBS[tier2].advancesTo[0] : undefined;
                return (
                  <button
                    key={targetId}
                    type="button"
                    onClick={() => setSelectedTarget(targetId)}
                    className={`rounded-2xl border p-3 text-center transition cursor-pointer flex flex-col items-center ${
                      isSelected
                        ? 'border-amber-400 bg-amber-950/30 shadow-[0_0_24px_rgba(251,191,36,0.22)]'
                        : 'border-slate-800 bg-slate-900/70 hover:border-slate-600'
                    }`}
                  >
                    <div
                      className="rounded-xl p-1.5 border border-white/10"
                      style={{ backgroundColor: `${def.palette.primary}30` }}
                    >
                      <PixelAvatar job={targetId} size={56} />
                    </div>
                    <div className="mt-2 text-xs font-black text-white">{def.name}</div>
                    <div className="text-[10px] text-cyan-300">{def.nameTh}</div>
                    {tier2 && (
                      <div className="mt-1 text-[9px] text-amber-300/85 truncate max-w-full">
                        → {JOBS[tier2].name}
                        {tier3 ? ` → ${JOBS[tier3].name}` : ''}
                      </div>
                    )}
                  </button>
                );
              })}
            </div>
          </div>
        ) : (
          <div className="mt-4">
            <div className="text-[11px] font-black uppercase tracking-wider text-slate-400 mb-2">
              เส้นทางวิวัฒนาการคลาส (Chaos Multiverse Path)
            </div>
            <div
              className={`grid grid-cols-1 gap-3 ${
                linearChain.length >= 4 ? 'sm:grid-cols-4' : 'sm:grid-cols-3'
              }`}
            >
              {linearChain.map((tierJobId) => {
                const def = JOBS[tierJobId];
                const isCurrent = tierJobId === selfState.job;
                const currentIdx = linearChain.indexOf(selfState.job);
                const thisIdx = linearChain.indexOf(tierJobId);
                const isUnlocked = thisIdx <= currentIdx;
                const sigSkill = SKILLS[def.signatureSkill];

                return (
                  <div
                    key={tierJobId}
                    className={`relative rounded-2xl border p-3 flex flex-col items-center text-center transition ${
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
                      {tierJobId === 'drifter'
                        ? 'เริ่มต้น'
                        : isCurrent
                          ? `ปัจจุบัน • C${def.tier}`
                          : `Class ${def.tier}`}
                    </span>

                    <div
                      className="mt-2 rounded-xl p-1.5 border border-white/10"
                      style={{ backgroundColor: `${def.palette.primary}30` }}
                    >
                      <PixelAvatar job={tierJobId} size={56} />
                    </div>

                    <div className="mt-2 text-xs font-black text-white">{def.name}</div>
                    <div className="text-[10px] text-cyan-300">{def.nameTh}</div>

                    {def.advanceReq ? (
                      <div className="mt-1.5 text-[9px] font-mono text-slate-400">
                        LV.{def.advanceReq.minBaseLevel} • Job {def.advanceReq.minJobLevel}
                        {def.advanceReq.goldCost > 0
                          ? ` • ${def.advanceReq.goldCost.toLocaleString()} G`
                          : ' • เควส'}
                      </div>
                    ) : (
                      <div className="mt-1.5 text-[9px] font-mono text-slate-500">LV.1</div>
                    )}

                    <div className="mt-1.5 w-full rounded-lg border border-fuchsia-500/25 bg-fuchsia-950/25 px-1.5 py-1 text-[9px]">
                      <div className="font-bold text-fuchsia-300 truncate">⚡ {sigSkill.name}</div>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {/* Next Advancement Requirements & Rewards */}
        {nextJobDef && req ? (
          <div className="mt-5 rounded-2xl border border-cyan-500/40 bg-slate-900/80 p-4 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="text-sm font-black text-white">
                  อาชีพเป้าหมาย:{' '}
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
              {reqQuestDef ? (
                <div
                  className={`rounded-xl border px-3 py-2 flex items-center justify-between ${
                    questOk
                      ? 'border-emerald-500/45 bg-emerald-950/30 text-emerald-200'
                      : 'border-rose-500/40 bg-rose-950/25 text-rose-200'
                  }`}
                >
                  <span>{questOk ? '✅' : '❌'} เควสเปลี่ยนอาชีพ</span>
                  <span className="font-mono font-black">
                    {questOk ? 'ผ่านแล้ว' : `${reqQuestProgress}/${reqQuestDef.targetCount}`}
                  </span>
                </div>
              ) : (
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
              )}
            </div>

            {/* Bonus Stats & Newly Unlocked Skill */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
              <div className="rounded-xl border border-slate-800 bg-slate-950/75 p-3">
                <div className="text-[11px] font-bold text-cyan-300 mb-1.5">
                  🎁 ของขวัญ & โบนัสพลังถาวร
                </div>
                <div className="flex flex-wrap gap-1.5">
                  <span className="rounded bg-amber-500/20 px-2 py-0.5 font-mono font-bold text-amber-200">
                    +10 Status Pts
                  </span>
                  <span className="rounded bg-cyan-500/20 px-2 py-0.5 font-mono font-bold text-cyan-200">
                    +5 Skill Pts
                  </span>
                  {isNoviceBranch && (
                    <span className="rounded bg-fuchsia-500/25 px-2 py-0.5 font-bold text-fuchsia-200">
                      🎁 +2{' '}
                      {ITEMS[QUESTS.starter_slime_hunt.jobRewardGear[nextJobDef.family].itemId].name}
                    </span>
                  )}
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
                  {isNoviceBranch
                    ? 'รีเซ็ตคืนแต้ม Skill Tree ให้ฟรี + โหลดสกิลอาชีพใหม่ลงช่อง 1–9 อัตโนมัติ'
                    : `HP Factor ×${nextJobDef.hpFactor} • Base ASPD ${nextJobDef.baseAspd} • ความเร็ว ${nextJobDef.moveSpeed}`}
                </div>
              </div>

              <div className="rounded-xl border border-fuchsia-500/35 bg-fuchsia-950/25 p-3">
                <div className="text-[11px] font-bold text-fuchsia-300 mb-1">
                  ⚡ สกิลเด่นประจำอาชีพ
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
                  ? `✨ ยืนยันเปลี่ยนอาชีพเป็น ${nextJobDef.name} (${nextJobDef.nameTh})!`
                  : !baseOk || !jobOk
                    ? `ต้องมี Base LV.${req.minBaseLevel} และ Job LV.${req.minJobLevel} ขึ้นไป`
                    : !questOk
                      ? 'กรุณารับและส่งเควสเปลี่ยนอาชีพด้านบนให้เสร็จก่อน'
                      : 'Gold ไม่เพียงพอ'}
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
