import { ITEMS, SKILLS } from '@game/shared';
import type { HotbarSlot, SelfState, SkillId } from '@game/shared';

export interface LocalCastBar {
  readonly skillId: SkillId;
  readonly startedAt: number;
  readonly durationMs: number;
}

interface HotbarProps {
  readonly selfState: SelfState;
  readonly localCast: LocalCastBar | null;
  readonly nowTick: number;
  readonly approxServerNow: number;
  readonly onTriggerSlot: (slot: HotbarSlot) => void;
}

export function Hotbar({
  selfState,
  localCast,
  nowTick,
  approxServerNow,
  onTriggerSlot,
}: HotbarProps) {
  const castProgress = localCast
    ? Math.min(
        100,
        Math.round(((nowTick - localCast.startedAt) / Math.max(1, localCast.durationMs)) * 100),
      )
    : 0;
  const castRemainingSec = localCast
    ? Math.max(0, (localCast.startedAt + localCast.durationMs - nowTick) / 1000).toFixed(1)
    : '0.0';

  const getInventoryQty = (itemId: string): number =>
    selfState.inventory.find((entry) => entry.itemId === itemId)?.quantity ?? 0;

  return (
    <section className="pointer-events-auto absolute bottom-4 left-1/2 z-20 -translate-x-1/2 flex flex-col items-center gap-2">
      {localCast && (
        <div className="w-72 rounded-xl border border-fuchsia-400/70 bg-slate-950/90 backdrop-blur-md px-3 py-2 shadow-[0_0_24px_rgba(217,70,239,0.4)]">
          <div className="flex justify-between text-xs font-bold text-fuchsia-200 mb-1">
            <span>ร่าย {SKILLS[localCast.skillId].name}</span>
            <span className="font-mono">{castRemainingSec}s</span>
          </div>
          <div className="h-2.5 rounded-full bg-slate-800 overflow-hidden">
            <div
              className="h-full bg-gradient-to-r from-fuchsia-500 via-cyan-400 to-white transition-all duration-75"
              style={{ width: `${castProgress}%` }}
            />
          </div>
        </div>
      )}

      <div className="flex gap-2 rounded-2xl border border-slate-700/80 bg-slate-950/85 backdrop-blur-md p-2 shadow-2xl">
        {selfState.hotbar.map((slot, idx) => {
          if (slot === null) {
            return (
              <div
                key={idx}
                className="w-24 sm:w-28 rounded-xl border border-slate-800 bg-slate-900/60 px-2.5 py-2 text-left opacity-50"
              >
                <div className="text-[10px] font-mono font-bold text-slate-500">[{idx + 1}]</div>
                <div className="text-[11px] text-slate-600 mt-1">ว่าง</div>
              </div>
            );
          }

          if (slot.kind === 'skill') {
            const skill = SKILLS[slot.skillId];
            const cdEndsAt = selfState.skillCooldowns[slot.skillId] ?? 0;
            const cdLeftMs = Math.max(0, cdEndsAt - approxServerNow);
            const onCd = cdLeftMs > 0;
            const noSp = selfState.sp < skill.spCost;
            const disabled = onCd || noSp || selfState.hp <= 0;

            return (
              <button
                key={idx}
                type="button"
                disabled={disabled}
                onClick={() => onTriggerSlot(slot)}
                className={`relative w-24 sm:w-28 rounded-xl border px-2.5 py-2 text-left transition overflow-hidden ${
                  disabled
                    ? 'border-slate-800 bg-slate-900/80 opacity-65 cursor-not-allowed'
                    : 'border-fuchsia-500/50 bg-fuchsia-950/40 hover:border-fuchsia-400 hover:bg-fuchsia-900/40 active:scale-95 cursor-pointer'
                }`}
              >
                <div className="flex items-center justify-between text-[10px] font-mono">
                  <span className="font-bold text-fuchsia-300">[{idx + 1}]</span>
                  <span className={noSp ? 'text-rose-400 font-bold' : 'text-sky-300'}>
                    SP {skill.spCost}
                  </span>
                </div>
                <div className="text-xs font-extrabold text-white truncate mt-0.5">
                  {skill.name}
                </div>
                <div className="text-[10px] text-slate-400 truncate">
                  {skill.castTimeMs > 0
                    ? `Cast ${(skill.castTimeMs / 1000).toFixed(1)}s`
                    : 'Instant'}
                </div>

                {onCd && (
                  <div className="absolute inset-0 bg-slate-950/75 flex items-center justify-center font-mono text-sm font-black text-amber-300">
                    {(cdLeftMs / 1000).toFixed(1)}s
                  </div>
                )}
              </button>
            );
          }

          const item = ITEMS[slot.itemId];
          const qty = getInventoryQty(slot.itemId);
          const disabled = qty <= 0 || selfState.hp <= 0;
          return (
            <button
              key={idx}
              type="button"
              disabled={disabled}
              onClick={() => onTriggerSlot(slot)}
              className={`relative w-24 sm:w-28 rounded-xl border px-2.5 py-2 text-left transition ${
                disabled
                  ? 'border-slate-800 bg-slate-900/60 opacity-50 cursor-not-allowed'
                  : 'border-amber-500/40 bg-amber-950/30 hover:border-amber-400 hover:bg-amber-900/35 active:scale-95 cursor-pointer'
              }`}
            >
              <div className="flex items-center justify-between text-[10px] font-mono">
                <span className="font-bold text-amber-300">[{idx + 1}]</span>
                <span className="font-bold text-cyan-300">×{qty}</span>
              </div>
              <div className="text-xs font-extrabold text-white truncate mt-0.5">{item.name}</div>
              <div className="text-[10px] text-slate-400 truncate">{item.nameTh}</div>
            </button>
          );
        })}
      </div>

      <div className="hidden sm:block rounded-xl border border-slate-800 bg-slate-950/70 px-3 py-1 text-[11px] text-slate-400">
        คลิกมอนตี • 1–4 สกิล/ยา • E เก็บของ • F ร้านค้า NPC • C สเตตัส • I กระเป๋า • M เสียง
      </div>
    </section>
  );
}
