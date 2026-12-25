import { FIELD_EVENTS, FIELD_SHIFT_WARNING_MS } from '@game/shared';
import type { FieldEventId, FieldState } from '@game/shared';
import { RpgPanel } from './ui';

interface FieldEventBannerProps {
  readonly fieldState: FieldState | null;
  readonly approxServerNow: number;
  readonly announcement: FieldEventId | null;
}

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
        <RpgPanel
          variant="banner"
          corners={false}
          className={`pointer-events-auto w-full pl-4 pr-8 py-2 ${
            isWarning ? 'ring-2 ring-amber-300/80 animate-pulse' : ''
          }`}
        >
          <div className="flex items-center justify-between gap-3">
            <div className="min-w-0">
              <div className="flex items-center gap-1.5 text-xs font-bold tracking-wide">
                <span className="font-pixel text-[9px] uppercase text-[var(--ui-accent)]">
                  CHAOS FIELD
                </span>
                <span className="text-[var(--ui-border-gold)]">•</span>
                <span className="font-display font-bold text-amber-200 truncate">
                  {fieldDef.name}
                </span>
                <span className="text-[11px] text-[var(--ui-text-main)] truncate">
                  ({fieldDef.nameTh})
                </span>
              </div>
              <p className="text-[11px] text-[var(--ui-text-muted)] truncate mt-0.5">
                {fieldDef.description}
              </p>
            </div>
            <div className="text-right shrink-0">
              <div className="text-[9px] text-[var(--ui-text-muted)]">สลับกฎใน</div>
              <div className="font-pixel text-xs font-bold text-[var(--ui-accent)]">
                {formatCountdown(remainingMs)}
              </div>
            </div>
          </div>
        </RpgPanel>
      )}

      {announcement && (
        <div className="pointer-events-none fixed inset-x-0 top-28 z-30 flex justify-center px-4">
          <RpgPanel variant="modal" animate className="px-7 py-3.5 text-center">
            <div className="font-pixel text-[10px] uppercase tracking-widest text-[var(--ui-accent)]">
              ⚡ CHAOS FIELD SHIFT ⚡
            </div>
            <div className="font-display text-lg font-black text-amber-200 mt-0.5">
              {FIELD_EVENTS[announcement].name} —{' '}
              <span className="font-thai text-white">{FIELD_EVENTS[announcement].nameTh}</span>
            </div>
            <div className="text-xs text-[var(--ui-text-muted)] mt-0.5">
              {FIELD_EVENTS[announcement].description}
            </div>
          </RpgPanel>
        </div>
      )}
    </>
  );
}
