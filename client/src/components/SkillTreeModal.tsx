import { useState } from 'react';
import {
  HOTBAR_SLOT_COUNT,
  JOBS,
  JOB_SKILLS,
  MODIFIER_KEYS,
  SKILLS,
  SKILL_TREE_NODES,
  getActiveSkillLevel,
  getSkillNodeLevel,
  getSkillTreeForJob,
  skillCooldownForLevel,
  skillPowerMultiplierForLevel,
} from '@game/shared';
import type { HotbarSlot, ModifierKey, Modifiers, SelfState, SkillTreeNodeId } from '@game/shared';
import { soundEngine } from '../lib/audio';
import { requestWithAck, type GameClientSocket } from '../lib/socket';

interface SkillTreeModalProps {
  readonly socket: GameClientSocket;
  readonly selfState: SelfState;
  readonly onSetHotbarSlot: (slotIndex: number, slot: HotbarSlot) => void;
  readonly onClose: () => void;
}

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
  castReductionPct: 'ลดเวลาร่าย%',
};

function formatScaledModifiers(perLevel: Modifiers, level: number): string {
  if (level <= 0) return 'ยังไม่ปลดล็อก';
  const parts: string[] = [];
  for (const key of MODIFIER_KEYS) {
    const val = perLevel[key];
    if (val !== undefined && val !== 0) {
      const total = val * level;
      parts.push(`${MOD_LABELS[key]} ${total > 0 ? `+${total}` : total}`);
    }
  }
  return parts.join(' • ') || '-';
}

export function SkillTreeModal({
  socket,
  selfState,
  onSetHotbarSlot,
  onClose,
}: SkillTreeModalProps) {
  const [busyNode, setBusyNode] = useState<SkillTreeNodeId | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);

  const jobDef = JOBS[selfState.job];
  const nodeIds = getSkillTreeForJob(selfState.job);
  const activeSkills = JOB_SKILLS[selfState.job];
  const masteryLevel = getActiveSkillLevel(selfState.job, selfState.skillLevels);

  const handleUpgrade = async (nodeId: SkillTreeNodeId): Promise<void> => {
    if (busyNode !== null) return;
    setBusyNode(nodeId);
    setFeedback(null);
    try {
      const res = await requestWithAck<SelfState>((ack) =>
        socket.emit('skill:upgrade', { nodeId }, ack),
      );
      if (!res.ok) {
        setFeedback(res.error);
      } else {
        soundEngine.play('skillUp');
        const def = SKILL_TREE_NODES[nodeId];
        const nextLv = getSkillNodeLevel(nodeId, res.data.skillLevels);
        setFeedback(`อัปเกรด ${def.name} (${def.nameTh}) เป็น LV.${nextLv} สำเร็จ!`);
      }
    } finally {
      setBusyNode(null);
    }
  };

  return (
    <div className="fixed inset-0 z-40 flex items-center justify-center bg-black/70 backdrop-blur-sm p-4">
      <div className="w-full max-w-2xl max-h-[88vh] overflow-y-auto rounded-2xl border border-cyan-500/40 bg-slate-950/95 p-5 shadow-[0_0_50px_rgba(6,182,212,0.22)]">
        <div className="flex items-center justify-between gap-3 border-b border-slate-800 pb-3">
          <div>
            <h2 className="text-lg font-black text-white flex items-center gap-2">
              <span>⚡ Skill Tree — {jobDef.name}</span>
              <span className="text-xs font-bold text-cyan-300">({jobDef.nameTh})</span>
            </h2>
            <p className="text-xs text-slate-400 mt-0.5">
              ใช้ Skill Points จากการอัป Job LV เพื่อเสริมพลังสกิลและปลดล็อกพาสซีฟประจำอาชีพ
            </p>
          </div>
          <div className="flex items-center gap-2.5 shrink-0">
            <div className="rounded-xl border border-amber-400/50 bg-amber-500/15 px-3 py-1 text-center">
              <div className="text-[10px] font-bold uppercase text-amber-300">Skill Points</div>
              <div className="font-mono text-base font-black text-white">
                {selfState.skillPoints}
              </div>
            </div>
            <button
              type="button"
              onClick={onClose}
              className="rounded-xl border border-slate-700 bg-slate-900 px-3 py-2 text-xs font-bold text-slate-300 hover:text-white cursor-pointer"
            >
              ปิด [ESC]
            </button>
          </div>
        </div>

        {feedback && (
          <div className="mt-3 rounded-xl border border-cyan-400/40 bg-cyan-500/10 px-3.5 py-2 text-xs font-semibold text-cyan-200">
            {feedback}
          </div>
        )}

        <div className="mt-4 space-y-3">
          {nodeIds.map((nodeId) => {
            const def = SKILL_TREE_NODES[nodeId];
            const currentLv = getSkillNodeLevel(nodeId, selfState.skillLevels);
            const isMax = currentLv >= def.maxLevel;
            const req = def.requires;
            const reqMet =
              !req || getSkillNodeLevel(req.nodeId, selfState.skillLevels) >= req.minLevel;
            const canUpgrade = !isMax && reqMet && selfState.skillPoints >= 1 && busyNode === null;

            const activeSkill = def.skillId ? SKILLS[def.skillId] : null;
            const activeSummary = activeSkill
              ? activeSkill.kind === 'heal'
                ? `พลังฟื้นฟู ×${skillPowerMultiplierForLevel(1, currentLv).toFixed(2)} • CD ${(skillCooldownForLevel(activeSkill.cooldownMs, currentLv) / 1000).toFixed(1)}s`
                : `ตัวคูณดาเมจ ${(skillPowerMultiplierForLevel(activeSkill.damageMultiplier, currentLv) * 100).toFixed(0)}% • CD ${(skillCooldownForLevel(activeSkill.cooldownMs, currentLv) / 1000).toFixed(1)}s`
              : null;

            return (
              <div
                key={nodeId}
                className={`rounded-2xl border p-4 transition ${
                  def.kind === 'active'
                    ? 'border-fuchsia-400/50 bg-fuchsia-950/20'
                    : reqMet
                      ? 'border-cyan-400/40 bg-slate-900/75'
                      : 'border-slate-800 bg-slate-900/40 opacity-75'
                }`}
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span
                        className={`rounded-md px-2 py-0.5 text-[10px] font-black uppercase ${
                          def.kind === 'active'
                            ? 'bg-fuchsia-500/25 text-fuchsia-200 border border-fuchsia-400/40'
                            : 'bg-cyan-500/20 text-cyan-200 border border-cyan-400/40'
                        }`}
                      >
                        {def.kind === 'active' ? 'ACTIVE' : 'PASSIVE'}
                      </span>
                      <h3 className="text-sm font-black text-white">
                        {def.name}{' '}
                        <span className="text-xs font-semibold text-slate-400">({def.nameTh})</span>
                      </h3>
                      <span className="rounded-md bg-slate-800 px-2 py-0.5 font-mono text-xs font-black text-amber-300">
                        LV.{currentLv} / {def.maxLevel}
                      </span>
                    </div>

                    <p className="mt-1.5 text-xs text-slate-300">{def.description}</p>

                    <div className="mt-2 flex flex-wrap items-center gap-2 text-[11px]">
                      <span className="rounded-lg bg-slate-950/80 border border-slate-800 px-2.5 py-1 font-semibold text-emerald-300">
                        ผลปัจจุบัน:{' '}
                        {activeSummary ?? formatScaledModifiers(def.perLevelBonus, currentLv)}
                      </span>
                      {!reqMet && req && (
                        <span className="rounded-lg bg-rose-950/60 border border-rose-500/40 px-2.5 py-1 font-semibold text-rose-200">
                          🔒 ต้องอัป {SKILL_TREE_NODES[req.nodeId].name} ถึง LV.{req.minLevel} ก่อน
                        </span>
                      )}
                    </div>
                  </div>

                  <div className="flex flex-col items-end gap-1.5 shrink-0">
                    <button
                      type="button"
                      disabled={!canUpgrade}
                      onClick={() => void handleUpgrade(nodeId)}
                      className={`rounded-xl px-4 py-2 text-xs font-black transition ${
                        isMax
                          ? 'border border-amber-400/40 bg-amber-500/15 text-amber-300 cursor-default'
                          : canUpgrade
                            ? 'bg-gradient-to-r from-fuchsia-600 to-cyan-600 text-white hover:brightness-110 cursor-pointer shadow'
                            : 'border border-slate-700 bg-slate-900 text-slate-500 cursor-not-allowed'
                      }`}
                    >
                      {isMax
                        ? 'MAX'
                        : busyNode === nodeId
                          ? 'กำลังอัป...'
                          : 'อัปเกรด (-1 SP)'}
                    </button>
                    {def.kind === 'active' && def.skillId && (
                      <select
                        aria-label={`ใส่สกิล ${def.name} ลงช่องคีย์ลัด`}
                        value=""
                        onChange={(e) => {
                          const idx = Number.parseInt(e.target.value, 10);
                          if (!Number.isNaN(idx) && def.skillId) {
                            onSetHotbarSlot(idx, { kind: 'skill', skillId: def.skillId });
                            setFeedback(`ใส่สกิล ${def.name} ลงช่อง [${idx + 1}] แล้ว`);
                          }
                        }}
                        className="rounded-lg border border-fuchsia-400/45 bg-slate-900 px-2 py-1 text-[10px] font-bold text-fuchsia-200 cursor-pointer"
                      >
                        <option value="">ใส่ช่อง 1–9</option>
                        {Array.from({ length: HOTBAR_SLOT_COUNT }, (_, i) => (
                          <option key={i} value={i}>
                            ใส่ช่อง [{i + 1}]
                          </option>
                        ))}
                      </select>
                    )}
                  </div>
                </div>
              </div>
            );
          })}
        </div>

        {/* All 4 Active Job Skills with 1-Click Hotbar 1-9 Assignment */}
        <div className="mt-5 border-t border-slate-800 pt-4">
          <div className="flex items-center justify-between mb-2.5">
            <h3 className="text-xs font-black uppercase tracking-wider text-fuchsia-300">
              ⚔️ สกิลใช้งานทั้งหมดของ {jobDef.name} ({activeSkills.length} สกิล • Mastery LV.{masteryLevel})
            </h3>
            <span className="text-[10px] text-slate-400">เลือกใส่ลงช่องคีย์ลัด 1–9 ได้ทันที</span>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            {activeSkills.map((skillId) => {
              const sk = SKILLS[skillId];
              const cdSec = (skillCooldownForLevel(sk.cooldownMs, masteryLevel) / 1000).toFixed(1);
              return (
                <div
                  key={skillId}
                  className="rounded-xl border border-slate-800 bg-slate-900/75 p-3 flex flex-col justify-between gap-2"
                >
                  <div>
                    <div className="flex items-center justify-between gap-1.5">
                      <span className="text-xs font-black text-white truncate">
                        {sk.name}{' '}
                        <span className="text-[10px] font-semibold text-slate-400">
                          ({sk.nameTh})
                        </span>
                      </span>
                      <span className="font-mono text-[10px] text-sky-300 shrink-0">
                        SP {sk.spCost} • CD {cdSec}s
                      </span>
                    </div>
                    <p className="mt-1 text-[11px] text-slate-400">{sk.description}</p>
                  </div>
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[10px] font-bold text-emerald-300">
                      {sk.kind === 'heal'
                        ? 'ฟื้นฟู HP'
                        : sk.aoeRadius
                          ? `AoE รัศมี ${sk.aoeRadius}m`
                          : sk.hits > 1
                            ? `โจมตี ${sk.hits} ฮิต`
                            : 'เป้าหมายเดี่ยว'}
                    </span>
                    <select
                      aria-label={`ใส่สกิล ${sk.name} ลงช่องคีย์ลัด`}
                      value=""
                      onChange={(e) => {
                        const idx = Number.parseInt(e.target.value, 10);
                        if (!Number.isNaN(idx)) {
                          onSetHotbarSlot(idx, { kind: 'skill', skillId });
                          setFeedback(`ใส่สกิล ${sk.name} ลงช่อง [${idx + 1}] แล้ว`);
                        }
                      }}
                      className="rounded-lg border border-fuchsia-400/45 bg-slate-950 px-2 py-1 text-[10px] font-bold text-fuchsia-200 cursor-pointer"
                    >
                      <option value="">ใส่ช่อง 1–9</option>
                      {Array.from({ length: HOTBAR_SLOT_COUNT }, (_, i) => (
                        <option key={i} value={i}>
                          ใส่ช่อง [{i + 1}]
                        </option>
                      ))}
                    </select>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
}
