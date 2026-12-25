import type { ReactNode } from 'react';
import { RARITY_META, type RarityTier } from '../../lib/uiTheme';

interface RarityFrameProps {
  readonly rarity?: RarityTier;
  readonly size?: 'sm' | 'md' | 'lg';
  readonly hotkey?: string | number;
  readonly badgeTopRight?: string;
  readonly badgeBottomRight?: string;
  readonly active?: boolean;
  readonly equipped?: boolean;
  readonly cooldownRatio?: number; // 0..1 remaining cooldown ratio for radial sweep
  readonly cooldownLabel?: string;
  readonly className?: string;
  readonly children: ReactNode;
}

/**
 * Unified HD-2D Rarity Slot Frame (`common` | `rare` | `epic` | `legendary`).
 * Includes diagonal gold shimmer for Legendary items, optional hotkey/upgrade/count badges,
 * and radial Cooldown Sweep overlay for Hotbar skills.
 */
export function RarityFrame({
  rarity = 'common',
  size = 'md',
  hotkey,
  badgeTopRight,
  badgeBottomRight,
  active = false,
  equipped = false,
  cooldownRatio = 0,
  cooldownLabel,
  className = '',
  children,
}: RarityFrameProps) {
  const meta = RARITY_META[rarity];
  const sizeClass =
    size === 'sm'
      ? 'w-9 h-9'
      : size === 'lg'
        ? 'w-12 h-12'
        : 'w-10 h-10 sm:w-11 sm:h-11';

  const sweepDeg = Math.max(0, Math.min(360, cooldownRatio * 360));

  return (
    <div
      style={{
        borderColor: active ? 'var(--ui-accent)' : meta.border,
        backgroundColor: meta.bg,
        boxShadow: active
          ? '0 0 14px var(--ui-glow), inset 0 0 8px var(--ui-accent-soft)'
          : `0 0 10px ${meta.glow}, inset 0 1px 0 rgba(255,255,255,0.16)`,
      }}
      className={`relative ${sizeClass} rounded-lg border-2 flex items-center justify-center overflow-hidden select-none transition ${
        meta.shimmer ? 'ro-legendary-shimmer' : ''
      } ${className}`}
    >
      {/* Inner recessed rim */}
      <div
        className="pointer-events-none absolute inset-[1px] rounded-[6px] border border-black/55"
        aria-hidden="true"
      />

      {/* Icon / Content */}
      <div className="relative z-[1] flex items-center justify-center">{children}</div>

      {/* Hotkey number (Silkscreen pixel font) */}
      {hotkey !== undefined && (
        <span className="pointer-events-none absolute top-0.5 left-1 z-10 font-pixel text-[8px] leading-none text-amber-200 drop-shadow-[0_1px_1px_rgba(0,0,0,0.95)]">
          {hotkey}
        </span>
      )}

      {/* Equipped dot or top-right badge */}
      {equipped ? (
        <span className="pointer-events-none absolute top-0.5 right-0.5 z-10 h-2 w-2 rounded-full bg-cyan-300 ring-1 ring-slate-950 shadow-[0_0_6px_#38f6ff]" />
      ) : badgeTopRight ? (
        <span className="pointer-events-none absolute top-0.5 right-0.5 z-10 font-pixel text-[8px] leading-none text-amber-300 drop-shadow-[0_1px_1px_rgba(0,0,0,0.95)]">
          {badgeTopRight}
        </span>
      ) : null}

      {/* Bottom-right stack count / upgrade / SP cost */}
      {badgeBottomRight && (
        <span className="pointer-events-none absolute bottom-0.5 right-0.5 z-10 rounded bg-slate-950/75 px-0.5 font-pixel text-[8px] leading-none text-cyan-200">
          {badgeBottomRight}
        </span>
      )}

      {/* Radial Cooldown Sweep Overlay */}
      {cooldownRatio > 0 && (
        <div
          className="pointer-events-none absolute inset-0 z-20 flex items-center justify-center"
          style={{
            background: `conic-gradient(rgba(4, 8, 18, 0.84) ${sweepDeg}deg, rgba(4, 8, 18, 0.12) ${sweepDeg}deg)`,
          }}
        >
          {cooldownLabel && (
            <span className="font-pixel text-[10px] font-bold text-amber-300 drop-shadow-[0_1px_2px_rgba(0,0,0,1)]">
              {cooldownLabel}
            </span>
          )}
        </div>
      )}
    </div>
  );
}
