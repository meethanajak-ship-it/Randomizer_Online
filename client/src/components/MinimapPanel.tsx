import { useMemo } from 'react';
import {
  MAPS,
  MONSTERS,
  NPCS,
  NPC_IDS,
  WARP_PORTALS,
  WARP_PORTAL_IDS,
} from '@game/shared';
import type {
  MapId,
  MonsterId,
  PlayerStallSummary,
  Vec2,
} from '@game/shared';
import { soundEngine } from '../lib/audio';
import { RpgPanel } from './ui';

export interface MinimapPlayerDot {
  readonly id: string;
  readonly name: string;
  readonly x: number;
  readonly z: number;
  readonly isSelf: boolean;
  readonly isParty: boolean;
}

export interface MinimapMonsterDot {
  readonly id: string;
  readonly monsterId: MonsterId;
  readonly x: number;
  readonly z: number;
}

export interface MinimapData {
  readonly mapId: MapId;
  readonly selfPos: Vec2;
  readonly players: readonly MinimapPlayerDot[];
  readonly monsters: readonly MinimapMonsterDot[];
  readonly stalls: readonly PlayerStallSummary[];
}

interface MinimapPanelProps {
  readonly data: MinimapData;
  readonly onWalkTo: (pos: Vec2, noticeText: string) => void;
  readonly onOpenWorldMap: () => void;
  readonly onViewStall: (ownerId: string) => void;
  readonly onHide?: () => void;
}

export function MinimapPanel({
  data,
  onWalkTo,
  onOpenWorldMap,
  onViewStall,
  onHide,
}: MinimapPanelProps) {
  const mapDef = MAPS[data.mapId];
  const bounds = mapDef.bounds;
  const worldW = Math.max(1, bounds.maxX - bounds.minX);
  const worldH = Math.max(1, bounds.maxZ - bounds.minZ);

  const toPct = (x: number, z: number): { left: number; top: number } => ({
    left: Math.max(4, Math.min(96, ((x - bounds.minX) / worldW) * 100)),
    top: Math.max(5, Math.min(95, ((z - bounds.minZ) / worldH) * 100)),
  });

  const portals = useMemo(
    () =>
      WARP_PORTAL_IDS.map((id) => WARP_PORTALS[id]).filter((p) => p.fromMapId === data.mapId),
    [data.mapId],
  );

  const npcs = useMemo(
    () => NPC_IDS.map((id) => NPCS[id]).filter((n) => n.mapId === data.mapId),
    [data.mapId],
  );

  const selfPct = toPct(data.selfPos.x, data.selfPos.z);

  return (
    <RpgPanel variant="hud" className="w-48 sm:w-52 p-2.5">
      {/* Antique Compass / Radar Header */}
      <div className="flex items-center justify-between gap-1 pb-1.5 mb-1.5 border-b border-[var(--ui-border-gold-dark)]/75">
        <div className="min-w-0">
          <div className="font-display text-[11px] font-bold text-amber-200 truncate">
            🧭 {mapDef.nameTh ?? mapDef.name}
          </div>
          <div className="font-pixel text-[9px] text-[var(--ui-text-muted)]">
            X:{Math.round(data.selfPos.x)} Z:{Math.round(data.selfPos.z)}
            {data.stalls.length > 0 && (
              <span className="ml-1.5 text-amber-300">🏪{data.stalls.length}</span>
            )}
          </div>
        </div>
        <div className="flex items-center gap-1 shrink-0">
          <button
            type="button"
            onClick={onOpenWorldMap}
            title="เปิดแผนที่โลก [M]"
            className="rounded-md border border-[var(--ui-border-gold)] bg-amber-500/20 px-1.5 py-0.5 text-[9px] font-black text-amber-200 hover:bg-amber-500/35 cursor-pointer"
          >
            🗺️ โลก
          </button>
          {onHide && (
            <button
              type="button"
              title="ซ่อนมินิแมป"
              onClick={onHide}
              className="rounded px-1 py-0.5 text-[10px] font-bold text-[var(--ui-text-muted)] hover:bg-slate-800 hover:text-white cursor-pointer"
            >
              ✕
            </button>
          )}
        </div>
      </div>

      {/* Live Antique Compass Radar Area */}
      <div
        role="button"
        tabIndex={0}
        title="คลิกบนมินิแมปเพื่อเดินไปยังตำแหน่งนั้นทันที"
        onClick={(e) => {
          const rect = e.currentTarget.getBoundingClientRect();
          const rx = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
          const rz = Math.max(0, Math.min(1, (e.clientY - rect.top) / rect.height));
          const tx = Number((bounds.minX + rx * worldW).toFixed(1));
          const tz = Number((bounds.minZ + rz * worldH).toFixed(1));
          soundEngine.play('pickup');
          onWalkTo({ x: tx, z: tz }, `🧭 กำลังเดินไปยังพิกัด (${Math.round(tx)}, ${Math.round(tz)})`);
        }}
        onKeyDown={(e) => {
          if (e.key === 'Enter') onOpenWorldMap();
        }}
        className={`relative h-36 w-full rounded-xl border-2 overflow-hidden cursor-crosshair shadow-[inset_0_0_22px_rgba(0,0,0,0.85)] ${
          mapDef.safeZone
            ? 'border-emerald-400/55 bg-[radial-gradient(ellipse_at_center,rgba(14,45,42,0.92)_0%,rgba(5,12,18,0.98)_85%)]'
            : 'border-[var(--ui-border-gold-dark)] bg-[radial-gradient(ellipse_at_center,rgba(18,30,52,0.92)_0%,rgba(6,10,20,0.98)_85%)]'
        }`}
      >
        {/* Subtle Antique Radar Rings & Crosshair */}
        <div
          className="pointer-events-none absolute inset-0 opacity-20"
          style={{
            backgroundImage:
              'radial-gradient(circle at center, transparent 28%, rgba(212,166,82,0.45) 29%, transparent 30%, transparent 62%, rgba(212,166,82,0.35) 63%, transparent 64%), linear-gradient(to right, rgba(148,163,184,0.28) 1px, transparent 1px), linear-gradient(to bottom, rgba(148,163,184,0.28) 1px, transparent 1px)',
            backgroundSize: '100% 100%, 24px 24px, 24px 24px',
          }}
        />

        {/* North-South Road Indicator */}
        {portals.length > 0 && (
          <div className="pointer-events-none absolute inset-y-0 left-1/2 -translate-x-1/2 w-3 bg-amber-300/10 border-x border-amber-300/15" />
        )}

        {/* Compass Letters */}
        <span className="pointer-events-none absolute top-0.5 left-1/2 -translate-x-1/2 font-display text-[9px] font-black text-amber-300/90">
          N
        </span>
        <span className="pointer-events-none absolute bottom-0.5 left-1/2 -translate-x-1/2 font-display text-[8px] font-bold text-slate-400/80">
          S
        </span>
        <span className="pointer-events-none absolute left-1 top-1/2 -translate-y-1/2 font-display text-[8px] font-bold text-slate-500/75">
          W
        </span>
        <span className="pointer-events-none absolute right-1 top-1/2 -translate-y-1/2 font-display text-[8px] font-bold text-slate-500/75">
          E
        </span>

        {/* Monsters & Bosses */}
        {data.monsters.map((m) => {
          const def = MONSTERS[m.monsterId];
          const pos = toPct(m.x, m.z);
          const isBoss = def.tier === 'boss';
          const isMini = def.tier === 'miniboss';
          return (
            <span
              key={m.id}
              title={`${def.name} (LV.${def.level})`}
              style={{ left: `${pos.left}%`, top: `${pos.top}%` }}
              className={`pointer-events-none absolute -translate-x-1/2 -translate-y-1/2 rounded-full ${
                isBoss
                  ? 'h-2.5 w-2.5 bg-rose-500 ring-2 ring-amber-300/90 shadow-[0_0_8px_#f43f5e]'
                  : isMini
                    ? 'h-2 w-2 bg-amber-400 ring-1 ring-rose-500'
                    : 'h-1.5 w-1.5 bg-rose-400/75'
              }`}
            />
          );
        })}

        {/* NPCs */}
        {npcs.map((npc) => {
          const pos = toPct(npc.x, npc.z);
          return (
            <button
              key={npc.id}
              type="button"
              title={`เดินไปหา ${npc.nameTh}`}
              onClick={(e) => {
                e.stopPropagation();
                soundEngine.play('pickup');
                onWalkTo({ x: npc.x, z: npc.z + 1.8 }, `🚶 กำลังเดินไปหา ${npc.nameTh}...`);
              }}
              style={{ left: `${pos.left}%`, top: `${pos.top}%` }}
              className="absolute -translate-x-1/2 -translate-y-1/2 h-2 w-2 rounded-[2px] bg-amber-300 border border-slate-950 hover:scale-150 transition cursor-pointer"
            />
          );
        })}

        {/* Warp Portals */}
        {portals.map((portal) => {
          const pos = toPct(portal.x, portal.z);
          return (
            <button
              key={portal.id}
              type="button"
              title={`เดินไปประตูวาร์ป: ${portal.labelTh}`}
              onClick={(e) => {
                e.stopPropagation();
                soundEngine.play('pickup');
                onWalkTo(
                  { x: portal.x, z: portal.z },
                  `🌀 กำลังเดินไปยังประตูวาร์ป: ${portal.labelTh}...`,
                );
              }}
              style={{
                left: `${pos.left}%`,
                top: `${pos.top}%`,
                borderColor: portal.color,
              }}
              className="absolute -translate-x-1/2 -translate-y-1/2 h-3.5 w-3.5 rounded-full border-2 bg-slate-950/90 shadow-[0_0_8px_rgba(56,246,255,0.65)] hover:scale-125 transition cursor-pointer flex items-center justify-center text-[7px] font-black text-white"
            >
              {portal.z < 0 ? '↑' : '↓'}
            </button>
          );
        })}

        {/* Player Stalls */}
        {data.stalls.map((stall) => {
          const pos = toPct(stall.x, stall.z);
          return (
            <button
              key={`stall_${stall.ownerId}`}
              type="button"
              title={`🏪 ร้าน "${stall.title}" (${stall.ownerName}) — คลิกเพื่อดูสินค้า`}
              onClick={(e) => {
                e.stopPropagation();
                soundEngine.play('pickup');
                onViewStall(stall.ownerId);
              }}
              style={{ left: `${pos.left}%`, top: `${pos.top}%` }}
              className="absolute -translate-x-1/2 -translate-y-1/2 h-3 w-3 rotate-45 rounded-[2px] bg-amber-400 border border-slate-950 shadow-[0_0_8px_#fbbf24] hover:scale-125 transition cursor-pointer"
            />
          );
        })}

        {/* Other Players & Party Members */}
        {data.players.map((p) => {
          if (p.isSelf) return null;
          const pos = toPct(p.x, p.z);
          return (
            <span
              key={p.id}
              title={p.isParty ? `เพื่อนปาร์ตี้: ${p.name}` : p.name}
              style={{ left: `${pos.left}%`, top: `${pos.top}%` }}
              className={`pointer-events-none absolute -translate-x-1/2 -translate-y-1/2 h-2 w-2 rounded-full border border-slate-950 ${
                p.isParty ? 'bg-emerald-400 shadow-[0_0_6px_#34d399]' : 'bg-sky-300'
              }`}
            />
          );
        })}

        {/* Self Player Marker (Bright Pulsing Cyan-White Dot) */}
        <div
          style={{ left: `${selfPct.left}%`, top: `${selfPct.top}%` }}
          className="pointer-events-none absolute -translate-x-1/2 -translate-y-1/2 z-10"
        >
          <span className="absolute -inset-1.5 rounded-full bg-cyan-400/55 animate-ping" />
          <span className="relative block h-2.5 w-2.5 rounded-full bg-cyan-300 border-2 border-white shadow-[0_0_8px_#22d3ee]" />
        </div>
      </div>

      {/* Ultra-compact Legend */}
      <div className="mt-1.5 flex items-center justify-between gap-1 text-[8px] text-slate-400 px-0.5">
        <span className="flex items-center gap-0.5">
          <span className="inline-block h-1.5 w-1.5 rounded-full bg-cyan-300" />
          คุณ
        </span>
        <span className="flex items-center gap-0.5">
          <span className="inline-block h-1.5 w-1.5 rounded-full bg-emerald-400" />
          ปาร์ตี้
        </span>
        <span className="flex items-center gap-0.5">
          <span className="inline-block h-1.5 w-1.5 rounded-[1px] bg-amber-300" />
          NPC/ร้าน
        </span>
        <span className="flex items-center gap-0.5">
          <span className="inline-block h-1.5 w-1.5 rounded-full bg-rose-400" />
          มอน
        </span>
      </div>
    </RpgPanel>
  );
}
