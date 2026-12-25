import { useRef, useState, type PointerEvent as ReactPointerEvent, type ReactNode } from 'react';
import {
  DEFAULT_HUD_PANEL_LAYOUT,
  HUD_SCALE_MAX,
  HUD_SCALE_MIN,
  type HudPanelLayout,
  type UiPanelKey,
} from '../lib/settings';

interface FloatingHudPanelProps {
  readonly panelKey: UiPanelKey;
  readonly label: string;
  readonly anchorClass: string;
  readonly centerX?: boolean;
  readonly transformOrigin?: string;
  readonly layout: HudPanelLayout;
  readonly locked: boolean;
  readonly onChangeLayout: (panelKey: UiPanelKey, next: HudPanelLayout) => void;
  readonly children: ReactNode;
}

function clampScale(raw: number): number {
  const clamped = Math.max(HUD_SCALE_MIN, Math.min(HUD_SCALE_MAX, raw));
  return Math.round(clamped * 100) / 100;
}

export function FloatingHudPanel({
  panelKey,
  label,
  anchorClass,
  centerX = false,
  transformOrigin = 'top left',
  layout,
  locked,
  onChangeLayout,
  children,
}: FloatingHudPanelProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const [interaction, setInteraction] = useState<'idle' | 'drag' | 'resize'>('idle');
  const dragOriginRef = useRef<{
    startX: number;
    startY: number;
    baseDx: number;
    baseDy: number;
    baseScale: number;
    baseWidth: number;
  } | null>(null);

  const isCustomized =
    layout.dx !== DEFAULT_HUD_PANEL_LAYOUT.dx ||
    layout.dy !== DEFAULT_HUD_PANEL_LAYOUT.dy ||
    layout.scale !== DEFAULT_HUD_PANEL_LAYOUT.scale;

  const startDrag = (event: ReactPointerEvent<HTMLElement>): void => {
    if (locked || event.button !== 0) return;
    event.preventDefault();
    event.stopPropagation();
    event.currentTarget.setPointerCapture(event.pointerId);
    dragOriginRef.current = {
      startX: event.clientX,
      startY: event.clientY,
      baseDx: layout.dx,
      baseDy: layout.dy,
      baseScale: layout.scale,
      baseWidth: containerRef.current?.offsetWidth ?? 260,
    };
    setInteraction('drag');
  };

  const handleDragMove = (event: ReactPointerEvent<HTMLElement>): void => {
    if (interaction !== 'drag' || !dragOriginRef.current) return;
    event.stopPropagation();
    const { startX, startY, baseDx, baseDy } = dragOriginRef.current;
    const rawDx = Math.round(baseDx + (event.clientX - startX));
    const rawDy = Math.round(baseDy + (event.clientY - startY));
    const maxW = typeof window !== 'undefined' ? window.innerWidth - 60 : 1400;
    const maxH = typeof window !== 'undefined' ? window.innerHeight - 60 : 900;
    onChangeLayout(panelKey, {
      ...layout,
      dx: Math.max(-maxW, Math.min(maxW, rawDx)),
      dy: Math.max(-maxH, Math.min(maxH, rawDy)),
    });
  };

  const endInteraction = (event: ReactPointerEvent<HTMLElement>): void => {
    if (interaction === 'idle') return;
    event.stopPropagation();
    if (event.currentTarget.hasPointerCapture(event.pointerId)) {
      event.currentTarget.releasePointerCapture(event.pointerId);
    }
    dragOriginRef.current = null;
    setInteraction('idle');
  };

  const startResize = (event: ReactPointerEvent<HTMLElement>): void => {
    if (locked || event.button !== 0) return;
    event.preventDefault();
    event.stopPropagation();
    event.currentTarget.setPointerCapture(event.pointerId);
    dragOriginRef.current = {
      startX: event.clientX,
      startY: event.clientY,
      baseDx: layout.dx,
      baseDy: layout.dy,
      baseScale: layout.scale,
      baseWidth: Math.max(160, containerRef.current?.offsetWidth ?? 260),
    };
    setInteraction('resize');
  };

  const handleResizeMove = (event: ReactPointerEvent<HTMLElement>): void => {
    if (interaction !== 'resize' || !dragOriginRef.current) return;
    event.stopPropagation();
    const { startX, startY, baseScale, baseWidth } = dragOriginRef.current;
    const delta = (event.clientX - startX + (event.clientY - startY) * 0.65) / baseWidth;
    const nextScale = clampScale(baseScale + delta);
    if (nextScale !== layout.scale) {
      onChangeLayout(panelKey, { ...layout, scale: nextScale });
    }
  };

  const stepScale = (delta: number): void => {
    onChangeLayout(panelKey, { ...layout, scale: clampScale(layout.scale + delta) });
  };

  const resetPanel = (): void => {
    onChangeLayout(panelKey, DEFAULT_HUD_PANEL_LAYOUT);
  };

  const transformValue = centerX
    ? `translateX(-50%) translate3d(${layout.dx}px, ${layout.dy}px, 0) scale(${layout.scale})`
    : `translate3d(${layout.dx}px, ${layout.dy}px, 0) scale(${layout.scale})`;

  const scalePct = Math.round(layout.scale * 100);

  return (
    <div
      ref={containerRef}
      data-hud-panel={panelKey}
      style={{
        transform: transformValue,
        transformOrigin,
      }}
      onPointerDown={(e) => {
        if (!locked && e.altKey && e.button === 0) {
          startDrag(e);
        }
      }}
      onPointerMove={(e) => {
        if (interaction === 'drag') handleDragMove(e);
      }}
      onPointerUp={(e) => {
        if (interaction === 'drag') endInteraction(e);
      }}
      className={`group/hud pointer-events-auto absolute ${anchorClass} ${
        interaction !== 'idle' ? 'z-30' : 'z-20'
      }`}
    >
      {/* Floating Drag & Scale Bar (visible on hover or while dragging/resizing when unlocked) */}
      {!locked && (
        <div
          onPointerDown={(e) => e.stopPropagation()}
          className={`absolute -top-6 left-1 z-30 flex items-center gap-0.5 rounded-lg border border-cyan-400/55 bg-slate-950/92 px-1.5 py-0.5 text-[10px] shadow-lg transition-opacity duration-150 ${
            interaction !== 'idle'
              ? 'opacity-100'
              : 'opacity-0 group-hover/hud:opacity-100 focus-within:opacity-100'
          }`}
        >
          <button
            type="button"
            title={`ลากเพื่อย้าย "${label}" (หรือกด Alt+ลาก)`}
            onPointerDown={startDrag}
            onPointerMove={handleDragMove}
            onPointerUp={endInteraction}
            onPointerCancel={endInteraction}
            className="flex items-center gap-1 pr-1 font-bold text-cyan-200 hover:text-white cursor-grab active:cursor-grabbing select-none"
          >
            <span>⋮⋮</span>
            <span className="hidden sm:inline max-w-[96px] truncate">{label}</span>
          </button>
          <span className="h-3 w-[1px] bg-slate-700" />
          <button
            type="button"
            title="ย่อขนาดหน้าต่าง"
            onClick={() => stepScale(-0.1)}
            disabled={layout.scale <= HUD_SCALE_MIN}
            className="rounded px-1 font-black text-slate-300 hover:bg-slate-800 hover:text-amber-300 disabled:opacity-35 cursor-pointer"
          >
            −
          </button>
          <span className="font-mono text-[9px] text-amber-200 min-w-[28px] text-center select-none">
            {scalePct}%
          </span>
          <button
            type="button"
            title="ขยายขนาดหน้าต่าง"
            onClick={() => stepScale(0.1)}
            disabled={layout.scale >= HUD_SCALE_MAX}
            className="rounded px-1 font-black text-slate-300 hover:bg-slate-800 hover:text-amber-300 disabled:opacity-35 cursor-pointer"
          >
            +
          </button>
          {isCustomized && (
            <button
              type="button"
              title="รีเซ็ตตำแหน่งและขนาดของหน้าต่างนี้"
              onClick={resetPanel}
              className="rounded px-1 font-bold text-rose-300 hover:bg-rose-500/20 hover:text-rose-200 cursor-pointer"
            >
              ↺
            </button>
          )}
        </div>
      )}

      {/* Wrapped HUD Panel Content */}
      <div
        className={`relative rounded-2xl transition-shadow ${
          interaction !== 'idle' ? 'ring-2 ring-cyan-400/80 shadow-[0_0_24px_rgba(34,211,238,0.35)]' : ''
        }`}
      >
        {children}

        {/* Bottom-Right Diagonal Resize Corner Handle */}
        {!locked && (
          <button
            type="button"
            aria-label={`ปรับขนาด ${label}`}
            title={`ลากมุมนี้เพื่อย่อ/ขยาย "${label}" (${scalePct}%)`}
            onPointerDown={startResize}
            onPointerMove={handleResizeMove}
            onPointerUp={endInteraction}
            onPointerCancel={endInteraction}
            className={`absolute -bottom-1 -right-1 z-30 h-4 w-4 rounded-br-xl flex items-end justify-end p-0.5 text-[9px] leading-none text-cyan-300/90 hover:text-amber-300 cursor-nwse-resize transition-opacity select-none ${
              interaction === 'resize'
                ? 'opacity-100'
                : 'opacity-25 group-hover/hud:opacity-100'
            }`}
          >
            ◢
          </button>
        )}
      </div>
    </div>
  );
}
