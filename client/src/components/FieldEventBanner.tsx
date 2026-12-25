import { FIELD_EVENTS, FIELD_SHIFT_WARNING_MS } from '@game/shared';
import type { FieldEventId, FieldState } from '@game/shared';

interface FieldEventBannerProps {
  readonly fieldState: FieldState | null;
  readonly approxServerNow: number;
  readonly announcement: FieldEventId | null;
}

const FIELD_ACCENT_CLASS: Readonly<Record<FieldEventId, string>> = {
  blood_moon: 'border-rose-500/60 bg-rose-950/80 text-rose-200',
  gold_rush: 'border-amber-400/60 bg-amber-950/80 text-amber-200',
  cyber_overclock: 'border-fuchsia-400/60 bg-fuchsia-950/80 text-fuchsia-200',
  crit_storm: 'border-violet-400/60 bg-violet-950/80 text-violet-200',
  pixel_peace: 'border-sky-400/60 bg-sky-950/80 text-sky-200',
};

function formatCountdown(ms: number): string {
  const totalSec = Math.max(0, Math.ceil(ms / 1000));
  const m = Math.floor(totalSec / 60);
  const s = totalSec % 60;
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

export function FieldEventBanner({
  fieldState,
  approxServerNow,
  announcement,
}: FieldEventBannerProps) {
  const fieldDef = fieldState ? FIELD_EVENTS[fieldState.current] : null;
  const remainingMs = fieldState ? Math.max(0, fieldState.nextShiftAt - approxServerNow) : 0;
  const isWarning = fieldState !== null && remainingMs <= FIELD_SHIFT_WARNING_MS;

  return (
    <>
      {fieldDef && fieldState && (
        <div
          className={`pointer-events-auto w-full rounded-2xl border backdrop-blur-md px-4 py-2 shadow-xl flex items-center justify-between gap-3 ${
            FIELD_ACCENT_CLASS[fieldState.current]
          } ${isWarning ? 'ring-2 ring-amber-300/80 animate-pulse' : ''}`}
        >
          <div className="min-w-0">
            <div className="flex items-center gap-1.5 text-xs font-black tracking-wide">
              <span className="uppercase opacity-75 text-[10px]">CHAOS FIELD</span>
              <span>•</span>
              <span className="truncate">
                {fieldDef.name} ({fieldDef.nameTh})
              </span>
            </div>
            <p className="text-[11px] opacity-90 truncate">{fieldDef.description}</p>
          </div>
          <div className="text-right shrink-0">
            <div className="text-[9px] uppercase opacity-75">สลับกฎใน</div>
            <div className="font-mono text-sm font-black">{formatCountdown(remainingMs)}</div>
          </div>
        </div>
      )}

      {announcement && (
        <div className="pointer-events-none fixed inset-x-0 top-28 z-30 flex justify-center px-4">
          <div className="rounded-2xl border border-fuchsia-400/70 bg-slate-950/90 backdrop-blur-md px-6 py-3 text-center shadow-[0_0_35px_rgba(217,70,239,0.45)]">
            <div className="text-[11px] font-black uppercase tracking-widest text-fuchsia-300">
              ⚡ CHAOS FIELD SHIFT ⚡
            </div>
            <div className="text-lg font-black text-white mt-0.5">
              {FIELD_EVENTS[announcement].name} — {FIELD_EVENTS[announcement].nameTh}
            </div>
            <div className="text-xs text-slate-300 mt-0.5">
              {FIELD_EVENTS[announcement].description}
            </div>
          </div>
        </div>
      )}
    </>
  );
}
