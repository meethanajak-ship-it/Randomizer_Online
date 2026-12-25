import { useState } from 'react';
import {
  AFFIXES,
  AFFIX_TIER_COLORS,
  CHAOS_DICE_GOLD_COST,
  CHAOS_DICE_ITEM,
  JOBS,
  MAX_STAT,
  MODIFIER_KEYS,
  STAT_KEYS,
  statRaiseCost,
} from '@game/shared';
import type {
  AffixChoice,
  ChaosAffix,
  DiceResult,
  ModifierKey,
  Modifiers,
  SelfState,
  StatKey,
} from '@game/shared';
import { soundEngine } from '../lib/audio';
import { requestWithAck, type GameClientSocket } from '../lib/socket';
import { PixelAvatar } from './PixelAvatar';
import { RpgPanel } from './ui';

interface StatusChaosModalProps {
  readonly socket: GameClientSocket;
  readonly selfState: SelfState;
  readonly onClose: () => void;
}

const STAT_LABELS: Readonly<Record<StatKey, string>> = {
  str: 'STR (พลังโจมตีกายภาพ)',
  agi: 'AGI (ความไวตี / หลบหลีก)',
  vit: 'VIT (พลังชีวิต / ป้องกัน)',
  int: 'INT (พลังเวท / SP / ฮีล)',
  dex: 'DEX (ความแม่น / ลดร่าย)',
  luk: 'LUK (อัตรา CRIT)',
};

const MODIFIER_LABELS: Readonly<Record<ModifierKey, string>> = {
  str: 'STR',
  agi: 'AGI',
  vit: 'VIT',
  int: 'INT',
  dex: 'DEX',
  luk: 'LUK',
  atkFlat: 'ATK',
  matkFlat: 'MATK',
  defFlat: 'DEF',
  atkPct: 'ATK %',
  matkPct: 'MATK %',
  aspdPct: 'ASPD %',
  critFlat: 'CRIT %',
  maxHpPct: 'Max HP %',
  maxSpPct: 'Max SP %',
  lifestealPct: 'ดูดเลือด %',
  goldDropPct: 'Gold Drop %',
  expPct: 'EXP Bonus %',
  castReductionPct: 'ลดเวลาร่าย %',
};

function formatModifiers(mods: Modifiers): string[] {
  const lines: string[] = [];
  for (const key of MODIFIER_KEYS) {
    const val = mods[key];
    if (val === undefined || val === 0) continue;
    const sign = val > 0 ? '+' : '';
    const isPct = key.endsWith('Pct') || key === 'critFlat';
    lines.push(`${MODIFIER_LABELS[key]} ${sign}${val}${isPct ? '%' : ''}`);
  }
  return lines;
}

function AffixCard({
  title,
  affix,
  emptyText,
}: {
  readonly title: string;
  readonly affix: ChaosAffix | null;
  readonly emptyText: string;
}) {
  if (!affix) {
    return (
      <div className="rounded-xl border border-slate-800 bg-slate-900/70 p-3">
        <div className="text-[11px] font-bold uppercase tracking-wider text-slate-400">{title}</div>
        <p className="mt-2 text-xs text-slate-500 italic">{emptyText}</p>
      </div>
    );
  }

  const def = AFFIXES[affix.affixId];
  const color = AFFIX_TIER_COLORS[affix.tier];
  const lines = formatModifiers(affix.modifiers);

  return (
    <div
      className={`relative rounded-xl border bg-slate-900/85 p-3 overflow-hidden ${
        affix.tier === 'legendary' ? 'ro-legendary-shimmer' : ''
      }`}
      style={{ borderColor: `${color}b0`, boxShadow: `0 0 14px ${color}33` }}
    >
      <div className="flex items-center justify-between gap-2">
        <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
          {title}
        </span>
        <span
          className="rounded px-2 py-0.5 text-[10px] font-black uppercase"
          style={{ backgroundColor: `${color}28`, color }}
        >
          {affix.tier}
        </span>
      </div>
      <div className="mt-1.5 text-sm font-black text-white">
        {def.name} <span className="text-xs font-semibold text-slate-400">({def.nameTh})</span>
      </div>
      <ul className="mt-1.5 space-y-0.5 text-xs text-cyan-200">
        {lines.map((line) => (
          <li key={line}>• {line}</li>
        ))}
      </ul>
    </div>
  );
}

export function StatusChaosModal({ socket, selfState, onClose }: StatusChaosModalProps) {
  const [rolling, setRolling] = useState(false);
  const [resolving, setResolving] = useState(false);
  const [diceError, setDiceError] = useState<string | null>(null);
  const [diceFeedback, setDiceFeedback] = useState<string | null>(null);

  const job = JOBS[selfState.job];
  const diceCount =
    selfState.inventory.find((entry) => entry.itemId === CHAOS_DICE_ITEM)?.quantity ?? 0;
  const canRoll =
    !rolling &&
    selfState.pendingAffix === null &&
    diceCount >= 1 &&
    selfState.gold >= CHAOS_DICE_GOLD_COST;

  const handleAllocate = (stat: StatKey): void => {
    soundEngine.play('pickup');
    socket.emit('stat:allocate', { stat, amount: 1 });
  };

  const handleRollDice = async (): Promise<void> => {
    soundEngine.play('diceRoll');
    setRolling(true);
    setDiceError(null);
    setDiceFeedback(null);
    const res = await requestWithAck<DiceResult>((ack) => {
      socket.emit('dice:roll', ack);
    });
    setRolling(false);
    if (!res.ok) {
      setDiceError(res.error);
    }
  };

  const handleResolveDice = async (choice: AffixChoice): Promise<void> => {
    setResolving(true);
    setDiceError(null);
    const res = await requestWithAck<ChaosAffix | null>((ack) => {
      socket.emit('dice:resolve', { choice }, ack);
    });
    setResolving(false);
    if (!res.ok) {
      setDiceError(res.error);
    } else {
      soundEngine.play(choice === 'replace' ? 'levelUp' : 'pickup');
      setDiceFeedback(
        choice === 'replace'
          ? 'บันทึกพลัง Chaos Affix ใหม่และ Auto-Save เรียบร้อย!'
          : 'คงพลัง Chaos Affix เดิมไว้และ Auto-Save เรียบร้อย!',
      );
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-sm p-4 overflow-y-auto"
      onClick={onClose}
    >
      <RpgPanel
        variant="modal"
        animate
        className="w-full max-w-4xl p-5 sm:p-6 my-auto max-h-[92vh] overflow-y-auto"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--ui-border-gold-dark)]/75 pb-4">
          <div className="flex items-center gap-3">
            <div
              className="rounded-xl p-1.5 border border-[var(--ui-border-gold-dark)]"
              style={{ backgroundColor: `${job.palette.primary}30` }}
            >
              <PixelAvatar job={selfState.job} size={52} />
            </div>
            <div>
              <h2 className="font-display text-xl font-black text-amber-100 flex items-center gap-2">
                {selfState.name}
                <span className="font-pixel rounded bg-amber-500/20 border border-[var(--ui-border-gold)] px-2 py-0.5 text-[11px] font-bold text-amber-200">
                  {selfState.gold.toLocaleString()} G
                </span>
              </h2>
              <p className="text-xs text-cyan-300">
                {job.name} ({job.nameTh}) • Base LV {selfState.baseLevel} / Job LV{' '}
                {selfState.jobLevel}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="rounded-xl border border-slate-700 bg-slate-900 px-4 py-2 text-xs font-bold text-slate-200 hover:border-cyan-400 cursor-pointer"
          >
            ปิดหน้าต่าง [C]
          </button>
        </div>

        <div className="mt-5 grid grid-cols-1 lg:grid-cols-2 gap-5">
          {/* Status 6 Stats + Derived Stats */}
          <section className="rounded-2xl border border-slate-800 bg-slate-900/50 p-4 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-black text-white">Status 6 ค่า</h3>
              <span className="rounded-lg border border-amber-400/40 bg-amber-500/15 px-2.5 py-1 text-xs font-black text-amber-300">
                Points: {selfState.statusPoints}
              </span>
            </div>

            <div className="space-y-2">
              {STAT_KEYS.map((key) => {
                const baseVal = selfState.stats[key];
                const effVal = selfState.derived.effectiveStats[key];
                const bonus = effVal - baseVal;
                const cost = statRaiseCost(baseVal);
                const canUpgrade = baseVal < MAX_STAT && selfState.statusPoints >= cost;

                return (
                  <div
                    key={key}
                    className="flex items-center justify-between gap-2 rounded-xl border border-slate-800 bg-slate-950/75 px-3 py-2"
                  >
                    <div className="min-w-0">
                      <div className="text-xs font-bold text-slate-200 truncate">
                        {STAT_LABELS[key]}
                      </div>
                      <div className="text-[10px] text-slate-500">
                        {baseVal >= MAX_STAT ? 'เต็มเพดาน (99)' : `ใช้ ${cost} พอยต์`}
                      </div>
                    </div>

                    <div className="flex items-center gap-2 shrink-0">
                      <span className="font-mono text-sm font-black text-white">
                        {baseVal}
                        {bonus > 0 && <span className="text-emerald-300 text-xs">+{bonus}</span>}
                      </span>
                      <button
                        type="button"
                        disabled={!canUpgrade}
                        onClick={() => handleAllocate(key)}
                        className="h-7 w-7 rounded-lg bg-gradient-to-r from-fuchsia-600 to-cyan-600 text-sm font-black text-white hover:brightness-110 disabled:opacity-30 disabled:cursor-not-allowed cursor-pointer"
                        title={`อัป ${key.toUpperCase()} (ใช้ ${cost} พอยต์)`}
                      >
                        +
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>

            <div className="border-t border-slate-800 pt-3">
              <h4 className="text-xs font-bold text-slate-400 uppercase mb-2">
                พลังต่อสู้รวม (Derived Stats)
              </h4>
              <div className="grid grid-cols-2 gap-1.5 text-xs">
                <div className="flex justify-between rounded-lg bg-slate-950/70 px-2.5 py-1.5">
                  <span className="text-slate-400">ATK</span>
                  <span className="font-mono font-bold text-white">{selfState.derived.atk}</span>
                </div>
                <div className="flex justify-between rounded-lg bg-slate-950/70 px-2.5 py-1.5">
                  <span className="text-slate-400">MATK</span>
                  <span className="font-mono font-bold text-fuchsia-300">
                    {selfState.derived.matk}
                  </span>
                </div>
                <div className="flex justify-between rounded-lg bg-slate-950/70 px-2.5 py-1.5">
                  <span className="text-slate-400">DEF / MDEF</span>
                  <span className="font-mono font-bold text-white">
                    {selfState.derived.def} / {selfState.derived.mdef}
                  </span>
                </div>
                <div className="flex justify-between rounded-lg bg-slate-950/70 px-2.5 py-1.5">
                  <span className="text-slate-400">HIT / FLEE</span>
                  <span className="font-mono font-bold text-white">
                    {selfState.derived.hit} / {selfState.derived.flee}
                  </span>
                </div>
                <div className="flex justify-between rounded-lg bg-slate-950/70 px-2.5 py-1.5">
                  <span className="text-slate-400">ASPD</span>
                  <span className="font-mono font-bold text-cyan-300">
                    {selfState.derived.aspd}
                  </span>
                </div>
                <div className="flex justify-between rounded-lg bg-slate-950/70 px-2.5 py-1.5">
                  <span className="text-slate-400">CRIT</span>
                  <span className="font-mono font-bold text-amber-300">
                    {selfState.derived.crit}%
                  </span>
                </div>
                {selfState.derived.goldDropPct !== 0 && (
                  <div className="flex justify-between rounded-lg bg-amber-950/40 px-2.5 py-1.5 col-span-2">
                    <span className="text-amber-200">โบนัส Gold Drop</span>
                    <span className="font-mono font-bold text-amber-300">
                      +{selfState.derived.goldDropPct}%
                    </span>
                  </div>
                )}
                {selfState.derived.expPct !== 0 && (
                  <div className="flex justify-between rounded-lg bg-cyan-950/40 px-2.5 py-1.5 col-span-2">
                    <span className="text-cyan-200">โบนัส EXP</span>
                    <span className="font-mono font-bold text-cyan-300">
                      +{selfState.derived.expPct}%
                    </span>
                  </div>
                )}
              </div>
            </div>
          </section>

          {/* Chaos Dice & Affix (Keep / Replace) */}
          <section className="rounded-2xl border border-fuchsia-500/35 bg-slate-900/50 p-4 flex flex-col justify-between gap-4">
            <div className="space-y-3">
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-black text-fuchsia-300">🎲 Chaos Dice & Affix</h3>
                <span className="rounded-lg border border-fuchsia-400/40 bg-fuchsia-500/15 px-2 py-0.5 text-xs font-bold text-fuchsia-200">
                  ลูกเต๋า ×{diceCount}
                </span>
              </div>
              <p className="text-[11px] text-slate-400 leading-relaxed">
                ใช้ <span className="text-fuchsia-300 font-bold">Chaos Dice 1 ชิ้น</span> +{' '}
                <span className="text-amber-300 font-bold">{CHAOS_DICE_GOLD_COST} Gold</span>{' '}
                เพื่อสุ่มพลังติดตัวระดับ Common / Rare / Epic / Legendary แล้วเลือกเก็บของเดิมหรือรับอันใหม่
              </p>

              <AffixCard
                title="พลังปัจจุบัน (Current Affix)"
                affix={selfState.chaosAffix}
                emptyText="ยังไม่มีพลัง Chaos Affix — ล่ามอน Chaos หรือ Mini-Boss เพื่อหา Chaos Dice"
              />

              {selfState.pendingAffix && (
                <div className="rounded-xl border-2 border-fuchsia-400/80 bg-fuchsia-950/35 p-3 space-y-3 shadow-[0_0_24px_rgba(217,70,239,0.25)]">
                  <div className="text-xs font-black text-fuchsia-200 text-center">
                    ✨ ผลทอย Chaos Dice ใหม่! กรุณาเลือก ✨
                  </div>
                  <AffixCard
                    title="พลังใหม่ที่ทอยได้ (New Roll)"
                    affix={selfState.pendingAffix}
                    emptyText=""
                  />
                  <div className="grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      disabled={resolving}
                      onClick={() => void handleResolveDice('keep')}
                      className="rounded-xl border border-slate-600 bg-slate-800 py-2 text-xs font-bold text-slate-200 hover:bg-slate-700 disabled:opacity-50 cursor-pointer"
                    >
                      เก็บของเดิม (Keep)
                    </button>
                    <button
                      type="button"
                      disabled={resolving}
                      onClick={() => void handleResolveDice('replace')}
                      className="rounded-xl bg-gradient-to-r from-amber-500 via-fuchsia-600 to-cyan-600 py-2 text-xs font-black text-white shadow hover:brightness-110 disabled:opacity-50 cursor-pointer"
                    >
                      รับอันใหม่ (Replace)
                    </button>
                  </div>
                </div>
              )}

              {diceError && (
                <div className="rounded-xl border border-rose-500/40 bg-rose-500/15 px-3 py-2 text-xs text-rose-200">
                  {diceError}
                </div>
              )}
              {diceFeedback && (
                <div className="rounded-xl border border-emerald-500/40 bg-emerald-500/15 px-3 py-2 text-xs text-emerald-200">
                  {diceFeedback}
                </div>
              )}
            </div>

            <button
              type="button"
              disabled={!canRoll}
              onClick={() => void handleRollDice()}
              className="w-full rounded-xl bg-gradient-to-r from-fuchsia-600 via-purple-600 to-amber-500 py-3 text-xs sm:text-sm font-black text-white shadow-lg hover:brightness-110 disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer"
            >
              {rolling
                ? 'กำลังทอยลูกเต๋า...'
                : selfState.pendingAffix !== null
                  ? 'กรุณาเลือก Keep หรือ Replace ด้านบนก่อน'
                  : `🎲 ทอย Chaos Dice (1 ลูกเต๋า + ${CHAOS_DICE_GOLD_COST} G)`}
            </button>
          </section>
        </div>
      </RpgPanel>
    </div>
  );
}
