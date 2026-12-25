import {
  AFFIXES,
  AFFIX_TIER_COLORS,
  DEATH_EXP_PENALTY,
  DEFAULT_MAP_ID,
  GAME_TITLE,
  JOBS,
  MAPS,
  MONSTERS,
  MUTATIONS,
  OVERWORLD_MAP_IDS,
} from '@game/shared';
import type {
  FieldEventId,
  FieldState,
  MapId,
  MonsterId,
  MonsterResist,
  MutationType,
  SelfState,
  WorldAnnouncement,
} from '@game/shared';
import type { DayNightMode } from '../game/GameEngine';
import type {
  HudLayoutMap,
  HudPanelLayout,
  UiPanelKey,
  UiVisibilitySettings,
} from '../lib/settings';
import { FieldEventBanner } from './FieldEventBanner';
import { FloatingHudPanel } from './FloatingHudPanel';
import { PixelAvatar } from './PixelAvatar';

export interface TargetMonsterInfo {
  readonly id: string;
  readonly monsterId: MonsterId;
  readonly mutation: MutationType;
  readonly resist: MonsterResist;
  readonly hp: number;
  readonly maxHp: number;
}

export interface LevelUpBannerState {
  readonly kind: 'base' | 'job';
  readonly level: number;
}

interface HudOverlayProps {
  readonly selfState: SelfState;
  readonly ui: UiVisibilitySettings;
  readonly hudLayout: HudLayoutMap;
  readonly hudLocked: boolean;
  readonly onlineInMap: number;
  readonly monsterCount: number;
  readonly dayNight: DayNightMode;
  readonly muted: boolean;
  readonly fieldState: FieldState | null;
  readonly approxServerNow: number;
  readonly shiftAnnouncement: FieldEventId | null;
  readonly worldAnnouncement: WorldAnnouncement | null;
  readonly levelUpBanner: LevelUpBannerState | null;
  readonly selectedMonster: TargetMonsterInfo | null;
  readonly notice: string | null;
  readonly onUpdateHudLayout: (panel: UiPanelKey, next: HudPanelLayout) => void;
  readonly onToggleHudLock: () => void;
  readonly onOpenWorldMap: () => void;
  readonly onOpenTrade: () => void;
  readonly onOpenStall: () => void;
  readonly hasActiveStall: boolean;
  readonly mapStallCount: number;
  readonly onToggleDayNight: () => void;
  readonly onToggleMute: () => void;
  readonly onOpenSettings: () => void;
  readonly onHidePanel: (panel: UiPanelKey) => void;
  readonly onHideAllHud: () => void;
  readonly onOpenStatus: () => void;
  readonly onOpenInventory: () => void;
  readonly onOpenSkillTree: () => void;
  readonly onOpenQuests: () => void;
  readonly onOpenJobAdvance: () => void;
  readonly onToggleMount: () => void;
  readonly onToggleGmTools?: () => void;
  readonly onChangeCharacter: () => void;
  readonly onLogout: () => void;
  readonly onRespawn: () => void;
}

const WORLD_ROUTE_SHORT: Readonly<Record<MapId, string>> = {
  starter_town_00: '🏘️ เมือง',
  rift_nexus_01: '🌿 แฟนตาซี',
  cyber_shrine_02: '🌸 ซามูไร',
  scifi_citadel_03: '🤖 ไซไฟ',
  demon_abyss_04: '👹 ปีศาจ',
  retro_arcade_05: '🕹️ เรโทร',
  chaos_rift_arena: '🌀 ดันเจี้ยน',
};

const MUTATION_BADGE_CLASS: Readonly<Record<Exclude<MutationType, 'none'>, string>> = {
  golden: 'bg-amber-400/90 text-slate-950',
  giant: 'bg-sky-400/90 text-slate-950',
  berserk: 'bg-rose-500/90 text-white',
  chaos: 'bg-fuchsia-500/90 text-white',
};

export function HudOverlay({
  selfState,
  ui,
  hudLayout,
  hudLocked,
  onlineInMap,
  monsterCount,
  dayNight,
  muted,
  fieldState,
  approxServerNow,
  shiftAnnouncement,
  worldAnnouncement,
  levelUpBanner,
  selectedMonster,
  notice,
  onUpdateHudLayout,
  onToggleHudLock,
  onOpenWorldMap,
  onOpenTrade,
  onOpenStall,
  hasActiveStall,
  mapStallCount,
  onToggleDayNight,
  onToggleMute,
  onOpenSettings,
  onHidePanel,
  onHideAllHud,
  onOpenStatus,
  onOpenInventory,
  onOpenSkillTree,
  onOpenQuests,
  onOpenJobAdvance,
  onToggleMount,
  onToggleGmTools,
  onChangeCharacter,
  onLogout,
  onRespawn,
}: HudOverlayProps) {
  const job = JOBS[selfState.job];
  const map = MAPS[selfState.mapId ?? DEFAULT_MAP_ID];
  const hpPct = Math.min(100, Math.round((selfState.hp / Math.max(1, selfState.derived.maxHp)) * 100));
  const spPct = Math.min(100, Math.round((selfState.sp / Math.max(1, selfState.derived.maxSp)) * 100));
  const baseExpPct =
    selfState.baseExpToNext > 0
      ? Math.min(100, Math.round((selfState.baseExp / selfState.baseExpToNext) * 100))
      : 100;
  const jobExpPct =
    selfState.jobExpToNext > 0
      ? Math.min(100, Math.round((selfState.jobExp / selfState.jobExpToNext) * 100))
      : 100;
  const hasStatusAlert = selfState.statusPoints > 0 || selfState.pendingAffix !== null;
  const hasQuestReady = Object.values(selfState.questProgress ?? {}).some(
    (entry) => entry?.status === 'active' && entry.progress > 0,
  );
  const hasNoQuestsStarted = Object.keys(selfState.questProgress ?? {}).length === 0;
  const nextJobId = job.advancesTo[0] ?? null;
  const nextJobReq = nextJobId ? JOBS[nextJobId].advanceReq : undefined;
  const isNovice = selfState.job === 'drifter';
  const jobQuestEntry = selfState.questProgress?.job_change_trial;
  const noviceLevelMet = selfState.baseLevel >= 10 && selfState.jobLevel >= 10;
  const reqQuestMet =
    !nextJobReq?.requiredQuestId ||
    selfState.questProgress?.[nextJobReq.requiredQuestId]?.status === 'claimed';
  const canAdvanceJob =
    nextJobReq !== undefined &&
    selfState.baseLevel >= nextJobReq.minBaseLevel &&
    selfState.jobLevel >= nextJobReq.minJobLevel &&
    selfState.gold >= nextJobReq.goldCost &&
    reqQuestMet;
  const noviceQuestActionReady =
    isNovice &&
    noviceLevelMet &&
    (jobQuestEntry === undefined ||
      (jobQuestEntry.status === 'active' && jobQuestEntry.progress >= 5));

  return (
    <>
      {/* Top-Center: Safe Zone Banner OR Chaos Field Shift Banner (Draggable & Resizable) */}
      {ui.hudVisible && ui.fieldBanner && map.id !== 'chaos_rift_arena' && (
        <FloatingHudPanel
          panelKey="fieldBanner"
          label="แบนเนอร์แมป"
          anchorClass="top-4 left-1/2"
          centerX
          transformOrigin="top center"
          layout={hudLayout.fieldBanner}
          locked={hudLocked}
          onChangeLayout={onUpdateHudLayout}
        >
          <div className="relative">
            {map.safeZone ? (
              <div className="rounded-2xl border border-emerald-400/60 bg-slate-950/85 backdrop-blur-md pl-4 pr-8 py-2 text-center shadow-[0_0_24px_rgba(16,185,129,0.28)] whitespace-nowrap">
                <div className="text-xs font-black text-emerald-300 tracking-wide">
                  🛡️ {map.nameTh ?? map.name} — เขตเมืองปลอดภัย (Safe Zone)
                </div>
                <div className="text-[10px] text-slate-300 mt-0.5">
                  ห้ามมอนสเตอร์เข้า • ฟื้นฟู HP/SP ไว 3× • เดินออกประตูเหนือไปล่ามอน หรือกด [M] เปิดแผนที่โลก
                </div>
              </div>
            ) : (
              <div className="pr-5">
                <FieldEventBanner
                  fieldState={fieldState}
                  approxServerNow={approxServerNow}
                  announcement={shiftAnnouncement}
                />
              </div>
            )}
            <button
              type="button"
              title="ซ่อนแบนเนอร์ด้านบน"
              onClick={() => onHidePanel('fieldBanner')}
              className="absolute top-1.5 right-2 rounded px-1 py-0.5 text-[10px] font-bold text-slate-400 hover:bg-slate-800 hover:text-white cursor-pointer"
            >
              ✕
            </button>
          </div>
        </FloatingHudPanel>
      )}

      {/* Target Monster Bar */}
      {selectedMonster && (
      <div className="pointer-events-none absolute top-[82px] left-1/2 z-20 -translate-x-1/2 flex flex-col items-center w-full max-w-md px-4">
        {(() => {
          const monDef = MONSTERS[selectedMonster.monsterId];
          const isWorldBoss = monDef.tier === 'boss';
          const isMiniBoss = monDef.tier === 'miniboss';
          return (
            <div
              className={`pointer-events-auto w-80 rounded-xl border bg-slate-950/85 backdrop-blur-md px-3.5 py-2 shadow-xl ${
                isWorldBoss
                  ? 'border-rose-400/80 shadow-[0_0_24px_rgba(244,63,94,0.35)]'
                  : isMiniBoss
                    ? 'border-amber-400/70'
                    : 'border-rose-500/50'
              }`}
            >
              <div className="flex items-center justify-between gap-2 text-xs">
                <div className="flex items-center gap-1.5 min-w-0">
                  {isWorldBoss && (
                    <span className="rounded bg-rose-600 px-1.5 py-0.2 text-[9px] font-black text-white shrink-0">
                      BOSS
                    </span>
                  )}
                  {isMiniBoss && (
                    <span className="rounded bg-amber-400 px-1.5 py-0.2 text-[9px] font-black text-slate-950 shrink-0">
                      MINI
                    </span>
                  )}
                  <span className="font-black text-white truncate">{monDef.name}</span>
                  <span className="text-[10px] text-slate-400 shrink-0">LV.{monDef.level}</span>
                  {monDef.theme && (
                    <span className="rounded bg-slate-800 px-1 py-0.2 text-[9px] text-cyan-300 shrink-0">
                      {monDef.theme}
                    </span>
                  )}
                  {selectedMonster.mutation !== 'none' && (
                    <span
                      className={`rounded px-1.5 py-0.2 text-[9px] font-black uppercase shrink-0 ${
                        MUTATION_BADGE_CLASS[selectedMonster.mutation]
                      }`}
                    >
                      {MUTATIONS[selectedMonster.mutation].name}
                    </span>
                  )}
                </div>
                <span className="font-mono text-[11px] font-bold text-rose-200 shrink-0">
                  {selectedMonster.hp.toLocaleString()} / {selectedMonster.maxHp.toLocaleString()}
                </span>
              </div>
              <div className="mt-1.5 h-2 rounded-full bg-slate-800 overflow-hidden">
                <div
                  className={`h-full transition-all duration-100 ${
                    isWorldBoss
                      ? 'bg-gradient-to-r from-rose-600 via-fuchsia-500 to-amber-400'
                      : 'bg-gradient-to-r from-rose-600 to-amber-400'
                  }`}
                  style={{
                    width: `${Math.min(100, Math.round((selectedMonster.hp / Math.max(1, selectedMonster.maxHp)) * 100))}%`,
                  }}
                />
              </div>
            </div>
          );
        })()}
      </div>
      )}

      {/* Map-Wide Boss / Server-Wide Legendary Announcement Banner */}
      {worldAnnouncement && (
        <div className="pointer-events-none fixed inset-x-0 top-24 z-30 flex justify-center px-4">
          {worldAnnouncement.kind === 'legendary_affix' ? (
            <div className="rounded-2xl border-2 border-amber-300 bg-gradient-to-r from-amber-950/95 via-fuchsia-950/95 to-amber-950/95 backdrop-blur-md px-7 py-3 text-center shadow-[0_0_45px_rgba(251,191,36,0.65)] animate-pulse">
              <div className="text-[11px] font-black uppercase tracking-[0.2em] text-amber-300">
                🌟 LEGENDARY CHAOS AFFIX 🌟
              </div>
              <div className="mt-0.5 text-base font-black text-white drop-shadow">
                {worldAnnouncement.message}
              </div>
            </div>
          ) : (
            <div className="rounded-2xl border-2 border-amber-400/80 bg-slate-950/92 backdrop-blur-md px-6 py-2.5 text-center shadow-[0_0_32px_rgba(251,191,36,0.45)]">
              <div className="text-sm font-black text-amber-200">{worldAnnouncement.message}</div>
            </div>
          )}
        </div>
      )}

      {/* Level Up Toast */}
      {levelUpBanner && (
        <div className="pointer-events-none fixed inset-x-0 top-44 z-30 flex justify-center px-4">
          <div
            className={`rounded-2xl border-2 bg-slate-950/90 backdrop-blur-md px-7 py-3 text-center shadow-2xl ${
              levelUpBanner.kind === 'base'
                ? 'border-amber-300 text-amber-200 shadow-[0_0_40px_rgba(251,191,36,0.5)]'
                : 'border-cyan-300 text-cyan-200 shadow-[0_0_40px_rgba(56,189,248,0.5)]'
            }`}
          >
            <div className="text-lg font-black tracking-wider">
              {levelUpBanner.kind === 'base' ? '✨ BASE LEVEL UP! ✨' : '⚡ JOB LEVEL UP! ⚡'}
            </div>
            <div className="text-xs font-bold text-white mt-0.5">
              {levelUpBanner.kind === 'base'
                ? `Base LV ${levelUpBanner.level} • ฟื้นฟู HP/SP เต็ม + ได้รับ Status Points!`
                : `Job LV ${levelUpBanner.level} • ได้รับ Skill Point +1!`}
            </div>
          </div>
        </div>
      )}

      {/* Top-Left Character HUD (Draggable & Resizable) */}
      {ui.hudVisible && ui.characterHud && (
      <FloatingHudPanel
        panelKey="characterHud"
        label="ตัวละคร"
        anchorClass="top-4 left-4"
        transformOrigin="top left"
        layout={hudLayout.characterHud}
        locked={hudLocked}
        onChangeLayout={onUpdateHudLayout}
      >
      <aside className="w-72 rounded-2xl border border-slate-700/80 bg-slate-950/80 backdrop-blur-md p-3.5 shadow-xl">
        <div className="flex items-center gap-3">
          <div
            className="rounded-xl p-1.5 border border-white/10 shrink-0"
            style={{ backgroundColor: `${job.palette.primary}30` }}
          >
            <PixelAvatar job={selfState.job} size={46} />
          </div>
          <div className="min-w-0 flex-1">
            <div className="flex items-center justify-between gap-1.5">
              <h2 className="text-sm font-black text-white truncate flex items-center gap-1">
                {selfState.isGm && (
                  <span className="rounded bg-amber-400 px-1 py-0.2 text-[9px] font-black text-slate-950 shrink-0">
                    GM
                  </span>
                )}
                <span className="truncate">{selfState.name}</span>
              </h2>
              <div className="flex items-center gap-1 shrink-0">
                <span className="rounded bg-amber-500/20 border border-amber-400/40 px-1.5 py-0.5 text-[10px] font-bold text-amber-300">
                  {selfState.gold.toLocaleString()} G
                </span>
                <button
                  type="button"
                  title="ซ่อนหน้าต่างตัวละคร"
                  onClick={() => onHidePanel('characterHud')}
                  className="rounded px-1 py-0.5 text-[10px] font-bold text-slate-400 hover:bg-slate-800 hover:text-white cursor-pointer"
                >
                  ✕
                </button>
              </div>
            </div>
            <div className="text-[11px] text-cyan-300 truncate flex items-center gap-1">
              <span className="rounded bg-cyan-500/20 border border-cyan-400/40 px-1 text-[9px] font-black text-cyan-200 shrink-0">
                {isNovice ? 'ฝึกหัด' : `C${job.tier}`}
              </span>
              <span className="truncate">
                {isNovice ? job.nameTh : job.name} • LV {selfState.baseLevel}/{selfState.jobLevel}
              </span>
            </div>
            {selfState.chaosAffix ? (
              <div
                className="text-[10px] font-bold truncate"
                style={{ color: AFFIX_TIER_COLORS[selfState.chaosAffix.tier] }}
              >
                🎲 {AFFIXES[selfState.chaosAffix.affixId].name} ({selfState.chaosAffix.tier})
              </div>
            ) : (
              <div className="text-[10px] text-slate-400 font-mono">
                ASPD {selfState.derived.aspd} • CRIT {selfState.derived.crit}%
              </div>
            )}
          </div>
        </div>

        <div className="mt-2.5 space-y-1.5">
          <div>
            <div className="flex justify-between text-[10px] font-bold">
              <span className="text-emerald-300">HP</span>
              <span className="font-mono text-slate-200">
                {selfState.hp} / {selfState.derived.maxHp}
              </span>
            </div>
            <div className="h-2 rounded-full bg-slate-800 overflow-hidden">
              <div className="h-full bg-emerald-500 transition-all" style={{ width: `${hpPct}%` }} />
            </div>
          </div>
          <div>
            <div className="flex justify-between text-[10px] font-bold">
              <span className="text-sky-300">SP</span>
              <span className="font-mono text-slate-200">
                {selfState.sp} / {selfState.derived.maxSp}
              </span>
            </div>
            <div className="h-2 rounded-full bg-slate-800 overflow-hidden">
              <div className="h-full bg-sky-500 transition-all" style={{ width: `${spPct}%` }} />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-2 pt-0.5">
            <div>
              <div className="flex justify-between text-[9px] text-amber-200">
                <span>Base EXP</span>
                <span>{baseExpPct}%</span>
              </div>
              <div className="h-1.5 rounded-full bg-slate-800 overflow-hidden">
                <div className="h-full bg-amber-400 transition-all" style={{ width: `${baseExpPct}%` }} />
              </div>
            </div>
            <div>
              <div className="flex justify-between text-[9px] text-cyan-200">
                <span>Job EXP</span>
                <span>{jobExpPct}%</span>
              </div>
              <div className="h-1.5 rounded-full bg-slate-800 overflow-hidden">
                <div className="h-full bg-cyan-400 transition-all" style={{ width: `${jobExpPct}%` }} />
              </div>
            </div>
          </div>
        </div>

        <div className="mt-3 grid grid-cols-4 gap-1">
          <button
            type="button"
            onClick={onOpenStatus}
            className="relative rounded-xl border border-fuchsia-400/50 bg-fuchsia-500/15 py-1.5 text-[10px] font-black text-fuchsia-200 hover:bg-fuchsia-500/25 transition cursor-pointer flex items-center justify-center gap-0.5"
          >
            <span>Status</span>
            {hasStatusAlert && (
              <span className="inline-flex h-1.5 w-1.5 rounded-full bg-amber-400 animate-ping" />
            )}
          </button>
          <button
            type="button"
            onClick={onOpenSkillTree}
            className="relative rounded-xl border border-amber-400/50 bg-amber-500/15 py-1.5 text-[10px] font-black text-amber-200 hover:bg-amber-500/25 transition cursor-pointer flex items-center justify-center gap-0.5"
          >
            <span>Skill</span>
            {selfState.skillPoints > 0 && (
              <span className="inline-flex h-1.5 w-1.5 rounded-full bg-cyan-300 animate-ping" />
            )}
          </button>
          <button
            type="button"
            onClick={onOpenQuests}
            className="relative rounded-xl border border-emerald-400/50 bg-emerald-500/15 py-1.5 text-[10px] font-black text-emerald-200 hover:bg-emerald-500/25 transition cursor-pointer flex items-center justify-center gap-0.5"
          >
            <span>เควส</span>
            {(hasQuestReady || hasNoQuestsStarted) && (
              <span className="inline-flex h-1.5 w-1.5 rounded-full bg-amber-300 animate-ping" />
            )}
          </button>
          <button
            type="button"
            onClick={onOpenInventory}
            className="rounded-xl border border-cyan-400/50 bg-cyan-500/15 py-1.5 text-[10px] font-black text-cyan-200 hover:bg-cyan-500/25 transition cursor-pointer"
          >
            กระเป๋า
          </button>
        </div>

        <div className="mt-1.5 flex items-center gap-1.5">
          <button
            type="button"
            onClick={onOpenJobAdvance}
            className={`flex-1 rounded-xl border py-1.5 px-2 text-[10px] font-black transition cursor-pointer flex items-center justify-center gap-1 truncate ${
              canAdvanceJob || noviceQuestActionReady
                ? 'border-amber-300 bg-gradient-to-r from-amber-500/35 via-fuchsia-500/35 to-cyan-500/35 text-amber-200 shadow-[0_0_16px_rgba(251,191,36,0.35)] animate-pulse'
                : nextJobId === null
                  ? 'border-amber-500/40 bg-amber-950/25 text-amber-300/90 hover:bg-amber-950/40'
                  : 'border-slate-700/80 bg-slate-900/75 text-slate-300 hover:border-amber-400/60 hover:text-amber-200'
            }`}
          >
            <span className="truncate">
              {isNovice
                ? canAdvanceJob
                  ? '✨ เปลี่ยนอาชีพ (6 สาย)! [J]'
                  : noviceLevelMet
                    ? jobQuestEntry?.status === 'active'
                      ? jobQuestEntry.progress >= 5
                        ? '🎁 ส่งเควสอาชีพ! [J]'
                        : `📜 เควสอาชีพ (${jobQuestEntry.progress}/5)`
                      : '📜 รับเควสอาชีพ! [J]'
                    : '⚔️ อาชีพ [J] (LV.10/10)'
                : canAdvanceJob
                  ? `✨ เลื่อนคลาส ${nextJobId ? JOBS[nextJobId].name : ''}! [J]`
                  : nextJobId === null
                    ? `👑 C3 ${job.name} [J]`
                    : `⚔️ อาชีพ [J] (LV.${nextJobReq?.minBaseLevel ?? 25})`}
            </span>
          </button>

          <button
            type="button"
            onClick={onToggleMount}
            title="ขึ้น/ลงสัตว์ขี่เพิ่มความเร็วเคลื่อนที่ [R]"
            className={`rounded-xl border px-2.5 py-1.5 text-[10px] font-black transition cursor-pointer shrink-0 ${
              selfState.activeMount
                ? 'border-emerald-400 bg-emerald-500/25 text-emerald-200 shadow-[0_0_12px_rgba(52,211,153,0.35)]'
                : 'border-slate-700/80 bg-slate-900/80 text-slate-300 hover:border-emerald-400/60 hover:text-emerald-200'
            }`}
          >
            {selfState.activeMount ? '🐎 ขี่อยู่' : '🐎 [R]'}
          </button>
        </div>
      </aside>
      </FloatingHudPanel>
      )}

      {/* Top-Right Map Info, World Map, Audio, Day/Night, Settings & Actions (Draggable & Resizable) */}
      {ui.hudVisible && ui.topRightBar && (
      <FloatingHudPanel
        panelKey="topRightBar"
        label="แถบแผนที่และเมนู"
        anchorClass="top-4 right-4"
        transformOrigin="top right"
        layout={hudLayout.topRightBar}
        locked={hudLocked}
        onChangeLayout={onUpdateHudLayout}
      >
        <div className="rounded-2xl border border-slate-700/80 bg-slate-950/80 backdrop-blur-md px-3.5 py-2.5 shadow-xl flex items-center gap-2 flex-wrap justify-end">
          <div className="text-right">
            <div className="text-xs font-black tracking-wider text-transparent bg-clip-text bg-gradient-to-r from-amber-300 via-fuchsia-400 to-cyan-300">
              {GAME_TITLE}
            </div>
            <div className="text-[11px] text-slate-300">
              {map.nameTh ?? map.name} • <span className="text-emerald-300">{onlineInMap} ออนไลน์</span>
              {map.safeZone ? (
                <>
                  {' '}• <span className="text-emerald-300 font-bold">🛡️ Safe Zone</span>
                </>
              ) : (
                <>
                  {' '}• <span className="text-rose-300">{monsterCount} มอน</span>
                </>
              )}
            </div>
            <button
              type="button"
              onClick={onOpenWorldMap}
              title="คลิกเพื่อเปิดแผนที่โลก (World Map) [M]"
              className="mt-1 hidden lg:inline-flex items-center justify-end gap-1 text-[9px] hover:brightness-125 transition cursor-pointer"
            >
              {OVERWORLD_MAP_IDS.map((mid, idx) => (
                <span key={mid} className="inline-flex items-center gap-1">
                  <span
                    className={`rounded px-1.5 py-0.2 font-bold ${
                      mid === map.id
                        ? 'bg-cyan-500/30 border border-cyan-400/70 text-cyan-200'
                        : 'text-slate-400 hover:text-amber-200'
                    }`}
                  >
                    {WORLD_ROUTE_SHORT[mid]}
                  </span>
                  {idx < OVERWORLD_MAP_IDS.length - 1 && <span className="text-slate-600">→</span>}
                </span>
              ))}
            </button>
          </div>

          <button
            type="button"
            onClick={onOpenWorldMap}
            title="เปิดแผนที่โลก & เส้นทางเดินไปแมปอื่น [M]"
            className="rounded-xl border border-amber-400/70 bg-amber-500/20 px-2.5 py-1.5 text-xs font-black text-amber-200 hover:bg-amber-500/35 cursor-pointer shadow-[0_0_12px_rgba(251,191,36,0.25)]"
          >
            🗺️ แผนที่ [M]
          </button>

          <button
            type="button"
            onClick={onOpenTrade}
            title="แลกเปลี่ยนไอเทมและ Gold กับผู้เล่นอื่น [T]"
            className="rounded-xl border border-fuchsia-400/65 bg-fuchsia-500/20 px-2.5 py-1.5 text-xs font-black text-fuchsia-200 hover:bg-fuchsia-500/35 cursor-pointer"
          >
            🤝 เทรด [T]
          </button>

          <button
            type="button"
            onClick={onOpenStall}
            title="ตั้งร้านค้าขายของให้ผู้เล่นอื่น หรือดูร้านค้าในแมป [B]"
            className={`rounded-xl border px-2.5 py-1.5 text-xs font-black transition cursor-pointer ${
              hasActiveStall
                ? 'border-emerald-400 bg-emerald-500/25 text-emerald-200 shadow-[0_0_12px_rgba(52,211,153,0.35)] animate-pulse'
                : 'border-amber-400/60 bg-amber-500/15 text-amber-200 hover:bg-amber-500/30'
            }`}
          >
            🏪 {hasActiveStall ? 'กำลังขาย' : 'ตั้งร้าน [B]'}
            {mapStallCount > 0 && !hasActiveStall ? ` (${mapStallCount})` : ''}
          </button>

          {selfState.isGm && onToggleGmTools && (
            <button
              type="button"
              onClick={onToggleGmTools}
              className="rounded-xl border border-amber-400/75 bg-amber-500/20 px-2.5 py-1.5 text-xs font-black text-amber-200 hover:bg-amber-500/35 cursor-pointer shadow-[0_0_12px_rgba(251,191,36,0.3)]"
            >
              👑 GM
            </button>
          )}

          <button
            type="button"
            onClick={onToggleHudLock}
            title={hudLocked ? 'ปลดล็อกเพื่อลากย้ายและย่อ/ขยายช่อง UI' : 'ล็อกตำแหน่งและขนาดช่อง UI'}
            className={`rounded-xl border px-2 py-1.5 text-xs font-bold transition cursor-pointer ${
              hudLocked
                ? 'border-amber-400/55 bg-amber-500/15 text-amber-200 hover:bg-amber-500/25'
                : 'border-emerald-400/55 bg-emerald-500/15 text-emerald-200 hover:bg-emerald-500/25'
            }`}
          >
            {hudLocked ? '🔒' : '🔓'}
          </button>

          <button
            type="button"
            onClick={onOpenSettings}
            title="ตั้งค่าเกม: เสียง / กราฟิก / UI / ดู UID [O]"
            className="rounded-xl border border-cyan-400/60 bg-cyan-500/20 px-2.5 py-1.5 text-xs font-black text-cyan-200 hover:bg-cyan-500/35 cursor-pointer"
          >
            ⚙️ ตั้งค่า
          </button>

          <button
            type="button"
            onClick={onHideAllHud}
            title="ซ่อนหน้าต่าง UI ทั้งหมด [F9]"
            className="rounded-xl border border-fuchsia-400/50 bg-fuchsia-500/15 px-2.5 py-1.5 text-xs font-bold text-fuchsia-200 hover:bg-fuchsia-500/25 cursor-pointer"
          >
            👁 ซ่อน UI
          </button>

          <button
            type="button"
            onClick={onToggleMute}
            aria-label={muted ? 'เปิดเสียง SFX' : 'ปิดเสียง SFX'}
            title="เปิด/ปิดเสียง SFX [N]"
            className={`rounded-xl border px-2.5 py-1.5 text-xs font-bold transition cursor-pointer ${
              muted
                ? 'border-rose-500/40 bg-rose-500/15 text-rose-200 hover:bg-rose-500/25'
                : 'border-emerald-400/50 bg-emerald-500/15 text-emerald-200 hover:bg-emerald-500/25'
            }`}
          >
            {muted ? '🔇' : '🔊'}
          </button>

          <button
            type="button"
            onClick={onToggleDayNight}
            title="สลับกลางวัน/กลางคืน"
            className={`rounded-xl border px-2.5 py-1.5 text-xs font-bold transition cursor-pointer ${
              dayNight === 'day'
                ? 'border-amber-400/50 bg-amber-500/20 text-amber-200 hover:bg-amber-500/30'
                : 'border-indigo-400/50 bg-indigo-500/25 text-indigo-200 hover:bg-indigo-500/35'
            }`}
          >
            {dayNight === 'day' ? '☀️' : '🌙'}
          </button>

          <button
            type="button"
            onClick={onChangeCharacter}
            className="rounded-xl border border-cyan-500/40 bg-cyan-500/15 px-2.5 py-1.5 text-xs font-bold text-cyan-200 hover:bg-cyan-500/25 cursor-pointer"
          >
            เปลี่ยนตัว
          </button>
          <button
            type="button"
            onClick={onLogout}
            className="rounded-xl border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-xs font-semibold text-slate-300 hover:border-rose-500/50 hover:text-rose-200 cursor-pointer"
          >
            ออก
          </button>
          <button
            type="button"
            title="ซ่อนแถบเมนูขวาบน"
            onClick={() => onHidePanel('topRightBar')}
            className="rounded-lg px-1.5 py-1 text-xs font-bold text-slate-400 hover:bg-slate-800 hover:text-white cursor-pointer"
          >
            ✕
          </button>
        </div>
      </FloatingHudPanel>
      )}

      {notice && (
        <div className="pointer-events-none fixed top-20 right-4 z-30 rounded-xl border border-amber-400/50 bg-slate-950/90 px-3.5 py-2 text-xs font-semibold text-amber-200 shadow-lg">
          {notice}
        </div>
      )}

      {/* Death / Respawn Modal */}
      {selfState.hp <= 0 && (
        <div className="fixed inset-0 z-40 flex items-center justify-center bg-black/70 backdrop-blur-sm p-4">
          <div className="max-w-sm w-full rounded-2xl border border-rose-500/50 bg-slate-950/95 p-6 text-center shadow-2xl">
            <h2 className="text-2xl font-black text-rose-400">คุณพ่ายแพ้ในการต่อสู้</h2>
            <p className="mt-2 text-sm text-slate-300">
              สูญเสีย Base EXP {Math.round(DEATH_EXP_PENALTY * 100)}% (ไม่ลดเลเวล)
            </p>
            <p className="mt-1 text-xs text-slate-400">
              กดปุ่มด้านล่างเพื่อฟื้นคืนชีพที่ลาน Rift Nexus (HP 50%) พร้อม Auto-Save
            </p>
            <button
              type="button"
              onClick={onRespawn}
              className="mt-5 w-full rounded-xl bg-gradient-to-r from-amber-500 via-fuchsia-600 to-cyan-600 py-3 text-sm font-black text-white shadow hover:brightness-110 cursor-pointer"
            >
              ฟื้นคืนชีพที่ Rift Nexus
            </button>
          </div>
        </div>
      )}
    </>
  );
}
