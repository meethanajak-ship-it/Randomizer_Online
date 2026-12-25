import { useEffect, useState } from 'react';

export type RpgBarMode = 'hp' | 'sp' | 'exp' | 'cast' | 'boss';

interface RpgBarProps {
  readonly mode: RpgBarMode;
  readonly value: number;
  readonly max: number;
  readonly label?: string;
  readonly valueText?: string;
  readonly size?: 'xs' | 'sm' | 'md' | 'lg';
  readonly accentColor?: 'amber' | 'cyan';
  readonly className?: string;
}

/**
 * Unified HD-2D RPG Resource Bar with beveled border, top gloss highlight,
 * Trailing Damage Effect (delayed white/gold drain bar on HP/Boss loss),
 * 10-segment dividers for EXP, gliding spark for Cast, and Enrage pulse for Boss (<40%).
 */
export function RpgBar({
  mode,
  value,
  max,
  label,
  valueText,
  size = 'sm',
  accentColor = 'amber',
  className = '',
}: RpgBarProps) {
  const safeMax = Math.max(1, max);
  const pct = Math.max(0, Math.min(100, (value / safeMax) * 100));
  const [trailPct, setTrailPct] = useState<number>(pct);

  useEffect(() => {
    if (mode !== 'hp' && mode !== 'boss') {
      setTrailPct(pct);
      return;
    }
    if (pct >= trailPct) {
      setTrailPct(pct);
      return;
    }
    const timer = window.setTimeout(() => setTrailPct(pct), 220);
    return () => window.clearTimeout(timer);
  }, [pct, trailPct, mode]);

  const isBossEnraged = mode === 'boss' && pct > 0 && pct < 40;

  const heightClass =
    size === 'xs'
      ? 'h-1.5'
      : size === 'sm'
        ? 'h-2.5'
        : size === 'md'
          ? 'h-3'
          : 'h-4';

  const fillStyle = (() => {
    switch (mode) {
      case 'hp':
        return pct <= 25
          ? 'linear-gradient(90deg, #b91c1c 0%, #ef4444 65%, #fca5a5 100%)'
          : pct <= 55
            ? 'linear-gradient(90deg, #b45309 0%, #f59e0b 65%, #fde047 100%)'
            : 'linear-gradient(90deg, #047857 0%, #10b981 65%, #6ee7b7 100%)';
      case 'sp':
        return 'linear-gradient(90deg, #1d4ed8 0%, #0ea5e9 65%, #7dd3fc 100%)';
      case 'exp':
        return accentColor === 'cyan'
          ? 'linear-gradient(90deg, #0284c7 0%, #22d3ee 65%, #bae6fd 100%)'
          : 'linear-gradient(90deg, #b45309 0%, #f59e0b 65%, #fef08a 100%)';
      case 'cast':
        return 'linear-gradient(90deg, #9333ea 0%, #d946ef 55%, #38f6ff 100%)';
      case 'boss':
        return isBossEnraged
          ? 'linear-gradient(90deg, #9f1239 0%, #f43f5e 50%, #fbbf24 100%)'
          : 'linear-gradient(90deg, #be123c 0%, #e11d48 60%, #fb923c 100%)';
    }
  })();

  return (
    <div className={className}>
      {(label || valueText) && (
        <div className="flex items-center justify-between gap-2 mb-0.5 leading-none">
          {label && (
            <span className="text-[10px] font-bold tracking-wide text-[var(--ui-text-muted)]">
              {label}
            </span>
          )}
          {valueText && (
            <span className="font-pixel text-[9px] text-[var(--ui-text-main)] shrink-0">
              {valueText}
            </span>
          )}
        </div>
      )}

      <div
        className={`relative w-full ${heightClass} rounded-full border border-[#7c5b25]/85 bg-[#050b14] overflow-hidden shadow-[inset_0_2px_4px_rgba(0,0,0,0.85)] ${
          isBossEnraged ? 'ro-boss-enrage border-rose-400' : ''
        }`}
      >
        {/* Trailing Damage Bar (HP & Boss) */}
        {(mode === 'hp' || mode === 'boss') && trailPct > pct && (
          <div
            className="absolute inset-y-0 left-0 bg-gradient-to-r from-amber-200/90 to-white/95 transition-all duration-500 ease-out"
            style={{ width: `${trailPct}%` }}
          />
        )}

        {/* Active Fill */}
        <div
          className="relative h-full transition-all duration-150 ease-out"
          style={{
            width: `${pct}%`,
            background: fillStyle,
          }}
        >
          {/* Top beveled gloss highlight */}
          <div className="pointer-events-none absolute inset-x-0 top-0 h-[42%] bg-gradient-to-b from-white/40 to-transparent" />

          {/* Gliding bright spark at the tip of Cast bar */}
          {mode === 'cast' && pct > 2 && pct < 100 && (
            <span className="pointer-events-none absolute right-0 top-1/2 -translate-y-1/2 h-full w-2 bg-white shadow-[0_0_10px_#ffffff,0_0_14px_#38f6ff]" />
          )}
        </div>

        {/* 10-Segment Dividers for EXP bars */}
        {mode === 'exp' && (
          <div
            className="pointer-events-none absolute inset-0 grid grid-cols-10"
            aria-hidden="true"
          >
            {Array.from({ length: 10 }, (_, idx) => (
              <div
                key={idx}
                className={idx < 9 ? 'border-r border-black/55 h-full' : 'h-full'}
              />
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
