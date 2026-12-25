import type { HTMLAttributes, ReactNode } from 'react';

export type RpgPanelVariant = 'hud' | 'modal' | 'banner' | 'danger';

interface RpgPanelProps extends HTMLAttributes<HTMLDivElement> {
  readonly variant?: RpgPanelVariant;
  readonly corners?: boolean;
  readonly animate?: boolean;
  readonly children: ReactNode;
}

function PixelCorner({
  flipX = false,
  flipY = false,
}: {
  readonly flipX?: boolean;
  readonly flipY?: boolean;
}) {
  return (
    <svg
      viewBox="0 0 18 18"
      fill="none"
      className="h-4 w-4 pointer-events-none select-none"
      style={{ transform: `scale(${flipX ? -1 : 1}, ${flipY ? -1 : 1})` }}
      aria-hidden="true"
    >
      <path d="M1.5 15V2.5h12.5" stroke="var(--ui-border-gold)" strokeWidth="2" strokeLinecap="square" />
      <rect x="2" y="2" width="3" height="3" fill="#ffe7a3" />
      <rect x="6.5" y="6.5" width="2" height="2" fill="var(--ui-accent)" />
    </svg>
  );
}

/**
 * Standard Unified HD-2D RPG Panel.
 * Translucent dark surface synced to scene lighting (--ui-bg, --ui-accent, --ui-glow),
 * antique double gold border, pixel-fantasy corner filigree, and optional 150ms entrance.
 */
export function RpgPanel({
  variant = 'hud',
  corners = true,
  animate = false,
  className = '',
  style,
  children,
  ...rest
}: RpgPanelProps) {
  const isModal = variant === 'modal';
  const isDanger = variant === 'danger';

  const outerBorder = isDanger
    ? 'rgba(244, 63, 94, 0.78)'
    : 'var(--ui-border-gold)';

  const boxShadow = isDanger
    ? '0 16px 40px rgba(0, 0, 0, 0.72), 0 0 26px rgba(244, 63, 94, 0.32), inset 0 1px 0 rgba(255, 200, 210, 0.25)'
    : isModal
      ? '0 24px 60px rgba(0, 0, 0, 0.8), 0 0 32px var(--ui-glow), inset 0 1px 0 rgba(255, 236, 179, 0.28)'
      : '0 12px 30px rgba(0, 0, 0, 0.62), 0 0 18px var(--ui-glow), inset 0 1px 0 rgba(255, 236, 179, 0.22)';

  return (
    <div
      {...rest}
      style={{
        borderColor: outerBorder,
        boxShadow,
        ...style,
      }}
      className={`relative rounded-2xl border ${
        isModal ? 'rpg-panel-elevated' : 'rpg-panel-surface'
      } ${animate ? 'ro-panel-enter' : ''} ${className}`}
    >
      {/* Inner dark antique rim */}
      <div
        className="pointer-events-none absolute inset-[2px] rounded-[13px] border border-[#2a1c0c]/90"
        aria-hidden="true"
      />
      {/* Top & bottom scene-synced neon energy hairlines */}
      <div
        className="pointer-events-none absolute inset-x-6 top-0 h-[1.5px] opacity-80"
        style={{
          background:
            'linear-gradient(90deg, transparent 0%, var(--ui-accent) 50%, transparent 100%)',
        }}
        aria-hidden="true"
      />
      <div
        className="pointer-events-none absolute inset-x-10 bottom-0 h-[1px] opacity-55"
        style={{
          background:
            'linear-gradient(90deg, transparent 0%, var(--ui-border-gold) 50%, transparent 100%)',
        }}
        aria-hidden="true"
      />

      {corners && (
        <>
          <div className="pointer-events-none absolute top-1 left-1 z-10">
            <PixelCorner />
          </div>
          <div className="pointer-events-none absolute top-1 right-1 z-10">
            <PixelCorner flipX />
          </div>
          <div className="pointer-events-none absolute bottom-1 left-1 z-10">
            <PixelCorner flipY />
          </div>
          <div className="pointer-events-none absolute bottom-1 right-1 z-10">
            <PixelCorner flipX flipY />
          </div>
        </>
      )}

      <div className="relative z-[1]">{children}</div>
    </div>
  );
}
