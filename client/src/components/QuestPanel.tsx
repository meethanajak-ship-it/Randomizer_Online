import { useState } from 'react';
import { ITEMS, JOBS, MONSTERS, QUESTS, QUEST_IDS } from '@game/shared';
import type { QuestId, SelfState } from '@game/shared';
import { soundEngine } from '../lib/audio';
import { requestWithAck, type GameClientSocket } from '../lib/socket';
import { RpgPanel } from './ui';

interface QuestPanelProps {
  readonly socket: GameClientSocket;
  readonly selfState: SelfState;
  readonly onClose: () => void;
}

export function QuestPanel({ socket, selfState, onClose }: QuestPanelProps) {
  const [busyQuest, setBusyQuest] = useState<QuestId | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);

  const jobDef = JOBS[selfState.job];
  const inStarterTown = selfState.mapId === 'starter_town_00';

  const handleAccept = async (questId: QuestId): Promise<void> => {
    if (busyQuest !== null) return;
    setBusyQuest(questId);
    setFeedback(null);
    try {
      const res = await requestWithAck<SelfState>((ack) =>
        socket.emit('quest:accept', { questId }, ack),
      );
      if (!res.ok) {
        setFeedback(res.error);
      } else {
        soundEngine.play('pickup');
        setFeedback(`รับเควส "${QUESTS[questId].nameTh}" แล้ว! ออกไปล่ามอนสเตอร์ตามเป้าหมายได้เลย`);
      }
    } finally {
      setBusyQuest(null);
    }
  };

  const handleClaim = async (questId: QuestId): Promise<void> => {
    if (busyQuest !== null) return;
    setBusyQuest(questId);
    setFeedback(null);
    try {
      const res = await requestWithAck<SelfState>((ack) =>
        socket.emit('quest:claim', { questId }, ack),
      );
      if (!res.ok) {
        setFeedback(res.error);
      } else {
        soundEngine.play('levelUp');
        const gear = QUESTS[questId].jobRewardGear[JOBS[selfState.job].family];
        const gearDef = ITEMS[gear.itemId];
        const plus = gear.upgradeLevel ? `+${gear.upgradeLevel} ` : '';
        setFeedback(
          `🎉 รับรางวัลสำเร็จ! ได้รับ ${plus}${gearDef.name} (${gearDef.nameTh}) ประจำอาชีพ ${jobDef.name} เข้ากระเป๋า [I] แล้ว!`,
        );
      }
    } finally {
      setBusyQuest(null);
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
        className="w-full max-w-2xl max-h-[88vh] flex flex-col p-5"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between gap-3 border-b border-[var(--ui-border-gold-dark)]/75 pb-3">
          <div>
            <h2 className="font-display text-lg font-bold text-amber-200 flex items-center gap-2">
              📜 กิลด์เควส (Guild Master Sora) — {jobDef.nameTh}
            </h2>
            <p className="text-xs text-slate-400 mt-0.5">
              รับเควสกับ Guild Master ในเมืองเริ่มต้น แล้วออกประตูเหนือไปล่ามอนสเตอร์นอกเมืองเพื่อรับรางวัล!
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-xl border border-slate-700 bg-slate-900 px-3 py-1.5 text-xs font-bold text-slate-300 hover:text-white cursor-pointer"
          >
            ปิด [Q]
          </button>
        </div>

        {!inStarterTown && (
          <div className="mt-3 rounded-xl border border-amber-400/50 bg-amber-950/35 px-3.5 py-2 text-xs font-semibold text-amber-200">
            🏘️ คุณกำลังอยู่นอกเมือง — สามารถดูความคืบหน้าเควสได้จากที่นี่ และเดินเข้าประตูวาร์ปสีทองกลับเข้าเมืองเริ่มต้น (Rift Haven) เพื่อรับหรือส่งเควสกับ Guild Master Sora!
          </div>
        )}

        {feedback && (
          <div className="mt-3 rounded-xl border border-emerald-400/50 bg-emerald-500/15 px-3.5 py-2 text-xs font-semibold text-emerald-200">
            {feedback}
          </div>
        )}

        <div className="mt-4 flex-1 overflow-y-auto space-y-3 pr-1">
          {QUEST_IDS.map((questId) => {
            const def = QUESTS[questId];
            const entry = selfState.questProgress?.[questId];
            const status = entry?.status ?? 'available';
            const progress = entry?.progress ?? 0;
            const isComplete = status === 'active' && progress >= def.targetCount;
            const preDone =
              def.prerequisiteQuestId === null ||
              selfState.questProgress?.[def.prerequisiteQuestId]?.status === 'claimed';
            const levelMet =
              (def.minBaseLevel === undefined || selfState.baseLevel >= def.minBaseLevel) &&
              (def.minJobLevel === undefined || selfState.jobLevel >= def.minJobLevel);
            const jobMet = def.requiredJob === undefined || selfState.job === def.requiredJob;
            if (def.requiredJob !== undefined && !jobMet && status === 'available') {
              return null;
            }
            const locked = status === 'available' && (!preDone || !levelMet || !jobMet);

            const classGear = def.jobRewardGear[JOBS[selfState.job].family];
            const classGearDef = ITEMS[classGear.itemId];
            const plusTag = classGear.upgradeLevel ? `+${classGear.upgradeLevel} ` : '';
            const pct = Math.min(100, Math.round((progress / def.targetCount) * 100));

            return (
              <div
                key={questId}
                className={`rounded-2xl border p-4 transition ${
                  status === 'claimed'
                    ? 'border-emerald-500/35 bg-emerald-950/15 opacity-75'
                    : isComplete
                      ? 'border-amber-300 bg-amber-950/30 shadow-[0_0_24px_rgba(251,191,36,0.2)]'
                      : status === 'active'
                        ? 'border-cyan-400/55 bg-slate-900/85'
                        : locked
                          ? 'border-slate-800 bg-slate-900/40 opacity-60'
                          : 'border-slate-700 bg-slate-900/80'
                }`}
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span
                        className={`rounded px-1.5 py-0.5 font-mono text-[10px] font-bold ${
                          questId === 'job_change_trial'
                            ? 'bg-amber-400 text-slate-950'
                            : 'bg-slate-800 text-amber-300'
                        }`}
                      >
                        {questId === 'job_change_trial' ? '⚔️ เควสเปลี่ยนอาชีพ' : `บทที่ ${def.order}`}
                      </span>
                      <h3 className="text-sm font-black text-white">
                        {def.nameTh}{' '}
                        <span className="text-xs font-semibold text-slate-400">({def.name})</span>
                      </h3>
                      {status === 'claimed' && (
                        <span className="rounded bg-emerald-500/25 px-2 py-0.5 text-[10px] font-black text-emerald-300">
                          ✓ สำเร็จแล้ว
                        </span>
                      )}
                      {isComplete && (
                        <span className="rounded bg-amber-400 px-2 py-0.5 text-[10px] font-black text-slate-950 animate-pulse">
                          พร้อมรับรางวัล!
                        </span>
                      )}
                    </div>

                    <p className="mt-1 text-xs text-slate-300">{def.description}</p>

                    {/* Target Progress Bar */}
                    <div className="mt-2.5">
                      <div className="flex justify-between text-[11px] font-bold">
                        <span className="text-cyan-200">
                          เป้าหมาย: กำจัด {MONSTERS[def.targetMonsterId].name}
                        </span>
                        <span className="font-mono text-white">
                          {status === 'claimed' ? def.targetCount : progress} / {def.targetCount}
                        </span>
                      </div>
                      <div className="mt-1 h-2 rounded-full bg-slate-800 overflow-hidden">
                        <div
                          className={`h-full transition-all ${
                            status === 'claimed' || isComplete ? 'bg-amber-400' : 'bg-cyan-400'
                          }`}
                          style={{ width: `${status === 'claimed' ? 100 : pct}%` }}
                        />
                      </div>
                    </div>

                    {/* Rewards Showcase */}
                    <div className="mt-3 flex flex-wrap items-center gap-1.5 text-[11px]">
                      <span className="rounded-lg border border-amber-400/60 bg-amber-500/15 px-2.5 py-1 font-black text-amber-200">
                        🎁 อาชีพ {jobDef.name}: {plusTag}
                        {classGearDef.name} ({classGearDef.nameTh})
                      </span>
                      <span className="rounded-lg border border-slate-700 bg-slate-950 px-2 py-1 font-bold text-amber-300">
                        +{def.rewardGold.toLocaleString()} G
                      </span>
                      <span className="rounded-lg border border-slate-700 bg-slate-950 px-2 py-1 font-bold text-cyan-300">
                        +{def.rewardBaseExp} Base / +{def.rewardJobExp} Job EXP
                      </span>
                      {def.bonusItems.map((b) => (
                        <span
                          key={b.itemId}
                          className="rounded-lg border border-slate-700 bg-slate-950 px-2 py-1 text-slate-200"
                        >
                          {ITEMS[b.itemId].nameTh} ×{b.quantity}
                        </span>
                      ))}
                    </div>
                  </div>

                  <div className="shrink-0">
                    {status === 'claimed' ? (
                      <span className="inline-block rounded-xl border border-emerald-500/40 bg-emerald-500/10 px-3 py-2 text-xs font-black text-emerald-300">
                        รับแล้ว
                      </span>
                    ) : isComplete ? (
                      <button
                        type="button"
                        disabled={!inStarterTown || busyQuest !== null}
                        onClick={() => void handleClaim(questId)}
                        className={`rounded-xl px-4 py-2 text-xs font-black shadow transition ${
                          inStarterTown
                            ? 'bg-gradient-to-r from-amber-400 to-orange-500 text-slate-950 hover:brightness-110 cursor-pointer'
                            : 'border border-amber-400/40 bg-slate-900 text-amber-300/80 cursor-not-allowed'
                        }`}
                      >
                        {!inStarterTown
                          ? '🏘️ กลับเมืองส่งเควส'
                          : busyQuest === questId
                            ? 'กำลังรับ...'
                            : '🎁 รับรางวัล'}
                      </button>
                    ) : status === 'active' ? (
                      <span className="inline-block rounded-xl border border-cyan-500/40 bg-cyan-500/15 px-3 py-2 text-xs font-bold text-cyan-200">
                        กำลังทำ...
                      </span>
                    ) : (
                      <button
                        type="button"
                        disabled={!inStarterTown || locked || busyQuest !== null}
                        onClick={() => void handleAccept(questId)}
                        className={`rounded-xl px-4 py-2 text-xs font-black transition ${
                          !inStarterTown || locked
                            ? 'border border-slate-800 bg-slate-900 text-slate-500 cursor-not-allowed'
                            : 'bg-gradient-to-r from-fuchsia-600 to-cyan-600 text-white hover:brightness-110 cursor-pointer'
                        }`}
                      >
                        {!inStarterTown
                          ? '🏘️ รับในเมือง'
                          : locked
                            ? !levelMet && def.minBaseLevel && def.minJobLevel
                              ? `🔒 LV.${def.minBaseLevel}/Job ${def.minJobLevel}`
                              : '🔒 ล็อกอยู่'
                            : busyQuest === questId
                              ? 'กำลังรับ...'
                              : 'รับเควส'}
                      </button>
                    )}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      </RpgPanel>
    </div>
  );
}

interface QuestMiniTrackerProps {
  readonly selfState: SelfState;
  readonly onOpenQuestPanel: () => void;
  readonly onHide?: () => void;
}

/** Compact non-intrusive tracker under Top-Right HUD showing active quest progress. */
export function QuestMiniTracker({
  selfState,
  onOpenQuestPanel,
  onHide,
}: QuestMiniTrackerProps) {
  const progressMap = selfState.questProgress ?? {};

  // Find active quest first
  const activeId = QUEST_IDS.find((id) => progressMap[id]?.status === 'active') ?? null;
  // Or find next available quest not yet claimed (respecting LV/Job/Class requirements)
  const nextAvailableId =
    activeId === null
      ? QUEST_IDS.find((id) => {
          const entry = progressMap[id];
          if (entry) return false;
          const q = QUESTS[id];
          if (q.requiredJob !== undefined && selfState.job !== q.requiredJob) return false;
          if (q.minBaseLevel !== undefined && selfState.baseLevel < q.minBaseLevel) return false;
          if (q.minJobLevel !== undefined && selfState.jobLevel < q.minJobLevel) return false;
          const pre = q.prerequisiteQuestId;
          return pre === null || progressMap[pre]?.status === 'claimed';
        }) ?? null
      : null;

  if (!activeId && !nextAvailableId) return null;

  if (activeId) {
    const def = QUESTS[activeId];
    const progress = progressMap[activeId]?.progress ?? 0;
    const ready = progress >= def.targetCount;
    return (
      <RpgPanel
        variant="hud"
        corners={false}
        className={`pointer-events-auto px-3 py-2 text-left max-w-[270px] ${
          ready ? 'ring-2 ring-amber-300/80 animate-pulse' : ''
        }`}
      >
        <div className="flex items-start gap-2">
          <button
            type="button"
            onClick={onOpenQuestPanel}
            className="min-w-0 flex-1 text-left cursor-pointer"
          >
            <div className="flex items-center justify-between gap-2 text-[11px] font-black">
              <span className="truncate text-amber-200">📜 {def.nameTh}</span>
              <span className="font-pixel text-[9px] text-[var(--ui-accent)] shrink-0">
                {progress}/{def.targetCount}
              </span>
            </div>
            <div className="text-[10px] text-[var(--ui-text-muted)] mt-0.5 truncate">
              {ready
                ? '🎁 สำเร็จแล้ว! คลิกเพื่อรับอุปกรณ์ประจำอาชีพ'
                : `ล่า ${MONSTERS[def.targetMonsterId].name} • รางวัล ${ITEMS[def.jobRewardGear[JOBS[selfState.job].family].itemId].name}`}
            </div>
          </button>
          {onHide && (
            <button
              type="button"
              title="ซ่อนหน้าต่างติดตามเควส"
              onClick={onHide}
              className="rounded px-1 py-0.5 text-[10px] font-bold text-slate-400 hover:bg-slate-800 hover:text-white cursor-pointer shrink-0"
            >
              ✕
            </button>
          )}
        </div>
      </RpgPanel>
    );
  }

  const nextDef = nextAvailableId ? QUESTS[nextAvailableId] : null;
  if (!nextDef) return null;
  return (
    <RpgPanel variant="hud" corners={false} className="pointer-events-auto px-3 py-1.5 text-left max-w-[270px]">
      <div className="flex items-start gap-2">
        <button
          type="button"
          onClick={onOpenQuestPanel}
          className="min-w-0 flex-1 text-left cursor-pointer"
        >
          <div className="text-[11px] font-black text-amber-200">
            📜 เควสใหม่พร้อมรับ! <span className="font-pixel text-[9px] text-[var(--ui-accent)]">[Q]</span>
          </div>
          <div className="text-[10px] text-[var(--ui-text-muted)] truncate">
            {nextDef.nameTh} → รับ {ITEMS[nextDef.jobRewardGear[JOBS[selfState.job].family].itemId].name}
          </div>
        </button>
        {onHide && (
          <button
            type="button"
            title="ซ่อนหน้าต่างติดตามเควส"
            onClick={onHide}
            className="rounded px-1 py-0.5 text-[10px] font-bold text-slate-400 hover:bg-slate-800 hover:text-white cursor-pointer shrink-0"
          >
            ✕
          </button>
        )}
      </div>
    </RpgPanel>
  );
}
