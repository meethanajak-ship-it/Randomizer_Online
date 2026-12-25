import { useMemo, useState } from 'react';
import {
  MAPS,
  MONSTERS,
  NPCS,
  NPC_IDS,
  OVERWORLD_MAP_IDS,
  WARP_PORTALS,
  WARP_PORTAL_IDS,
} from '@game/shared';
import type { MapId, SelfState, Vec2, WarpPortalId } from '@game/shared';
import { soundEngine } from '../lib/audio';
import { requestWithAck, type GameClientSocket } from '../lib/socket';

interface WorldMapModalProps {
  readonly socket: GameClientSocket;
  readonly selfState: SelfState;
  readonly playerPos: Vec2;
  readonly onAutoWalkTo: (pos: Vec2, noticeText: string) => void;
  readonly onOpenRiftDungeon: () => void;
  readonly onClose: () => void;
}

interface WorldMapNodeMeta {
  readonly id: MapId;
  readonly icon: string;
  readonly shortName: string;
  readonly levelRange: string;
  readonly themeLabel: string;
  readonly accent: string;
  readonly xPct: number;
  readonly yPct: number;
}

const WORLD_NODES: readonly WorldMapNodeMeta[] = [
  {
    id: 'starter_town_00',
    icon: '🏘️',
    shortName: 'เมืองริฟต์เฮเวน',
    levelRange: 'Safe Zone',
    themeLabel: 'เมืองปลอดภัย • ร้านค้า • เควส',
    accent: '#fbbf24',
    xPct: 16,
    yPct: 74,
  },
  {
    id: 'chaos_rift_arena',
    icon: '🌀',
    shortName: 'ดันเจี้ยนเคออส',
    levelRange: 'LV.10+ (5 เวฟ)',
    themeLabel: 'ดันเจี้ยนส่วนตัว / ปาร์ตี้',
    accent: '#c084fc',
    xPct: 16,
    yPct: 24,
  },
  {
    id: 'rift_nexus_01',
    icon: '🌿',
    shortName: 'ดินแดนแฟนตาซี',
    levelRange: 'LV.1–32',
    themeLabel: 'ทุ่งหญ้ามรกต • 20 มอนสเตอร์',
    accent: '#34d399',
    xPct: 37,
    yPct: 60,
  },
  {
    id: 'cyber_shrine_02',
    icon: '🌸',
    shortName: 'ศาลเจ้าซามูไร',
    levelRange: 'LV.12–42',
    themeLabel: 'ซากุระไซเบอร์ • 20 มอนสเตอร์',
    accent: '#f472b6',
    xPct: 52,
    yPct: 28,
  },
  {
    id: 'scifi_citadel_03',
    icon: '🤖',
    shortName: 'นครไซไฟนีออน',
    levelRange: 'LV.22–50',
    themeLabel: 'มหานครจักรกล • 20 มอนสเตอร์',
    accent: '#38f6ff',
    xPct: 70,
    yPct: 54,
  },
  {
    id: 'demon_abyss_04',
    icon: '👹',
    shortName: 'นครปีศาจโลกันตร์',
    levelRange: 'LV.34–62',
    themeLabel: 'หุบเหวอัคคี • 20 มอนสเตอร์',
    accent: '#ef4444',
    xPct: 86,
    yPct: 26,
  },
  {
    id: 'retro_arcade_05',
    icon: '🕹️',
    shortName: 'อาณาจักรเรโทร 8-บิต',
    levelRange: 'LV.44–72',
    themeLabel: 'มิติพิกเซลกลิตช์ • 20 มอนสเตอร์',
    accent: '#d946ef',
    xPct: 82,
    yPct: 78,
  },
];

const NODE_BY_ID: Readonly<Record<MapId, WorldMapNodeMeta>> = WORLD_NODES.reduce(
  (acc, node) => {
    acc[node.id] = node;
    return acc;
  },
  {} as Record<MapId, WorldMapNodeMeta>,
);

interface RouteEdge {
  readonly from: MapId;
  readonly to: MapId;
  readonly color: string;
  readonly dashed?: boolean;
  readonly label?: string;
}

const WORLD_EDGES: readonly RouteEdge[] = [
  { from: 'starter_town_00', to: 'rift_nexus_01', color: '#34d399' },
  { from: 'rift_nexus_01', to: 'cyber_shrine_02', color: '#f472b6' },
  { from: 'cyber_shrine_02', to: 'scifi_citadel_03', color: '#38f6ff' },
  { from: 'scifi_citadel_03', to: 'demon_abyss_04', color: '#ef4444' },
  { from: 'demon_abyss_04', to: 'retro_arcade_05', color: '#d946ef' },
  {
    from: 'retro_arcade_05',
    to: 'starter_town_00',
    color: '#fbbf24',
    dashed: true,
    label: 'วาร์ปด่วนกลับเมือง',
  },
  {
    from: 'starter_town_00',
    to: 'chaos_rift_arena',
    color: '#c084fc',
    dashed: true,
    label: 'ทางเข้าดันเจี้ยน',
  },
];

/**
 * Finds the shortest portal sequence from `fromMap` to `toMap` using BFS over `WARP_PORTALS`.
 */
function findPortalRoute(fromMap: MapId, toMap: MapId): readonly WarpPortalId[] {
  if (fromMap === toMap) return [];
  const queue: Array<{ mapId: MapId; path: WarpPortalId[] }> = [{ mapId: fromMap, path: [] }];
  const visited = new Set<MapId>([fromMap]);

  while (queue.length > 0) {
    const current = queue.shift();
    if (!current) break;

    for (const portalId of WARP_PORTAL_IDS) {
      const portal = WARP_PORTALS[portalId];
      if (portal.fromMapId !== current.mapId) continue;
      const nextPath = [...current.path, portalId];
      if (portal.targetMapId === toMap) {
        return nextPath;
      }
      if (!visited.has(portal.targetMapId)) {
        visited.add(portal.targetMapId);
        queue.push({ mapId: portal.targetMapId, path: nextPath });
      }
    }
  }
  return [];
}

export function WorldMapModal({
  socket,
  selfState,
  playerPos,
  onAutoWalkTo,
  onOpenRiftDungeon,
  onClose,
}: WorldMapModalProps) {
  const [selectedMapId, setSelectedMapId] = useState<MapId>(selfState.mapId);
  const [traveling, setTraveling] = useState<boolean>(false);
  const [feedback, setFeedback] = useState<string | null>(null);

  const currentMap = MAPS[selfState.mapId];
  const selectedMap = MAPS[selectedMapId];
  const selectedNode = NODE_BY_ID[selectedMapId];

  const routePortals = useMemo(
    () =>
      selectedMapId === 'chaos_rift_arena'
        ? findPortalRoute(selfState.mapId, 'starter_town_00')
        : findPortalRoute(selfState.mapId, selectedMapId),
    [selfState.mapId, selectedMapId],
  );

  const routeMapSet = useMemo(() => {
    const set = new Set<MapId>([selfState.mapId]);
    for (const pid of routePortals) {
      set.add(WARP_PORTALS[pid].targetMapId);
    }
    return set;
  }, [selfState.mapId, routePortals]);

  const currentMapPortals = useMemo(
    () =>
      WARP_PORTAL_IDS.map((id) => WARP_PORTALS[id]).filter((p) => p.fromMapId === selfState.mapId),
    [selfState.mapId],
  );

  const selectedMapPortals = useMemo(
    () =>
      WARP_PORTAL_IDS.map((id) => WARP_PORTALS[id]).filter((p) => p.fromMapId === selectedMapId),
    [selectedMapId],
  );

  const currentMapNpcs = useMemo(
    () => NPC_IDS.map((id) => NPCS[id]).filter((npc) => npc.mapId === selfState.mapId),
    [selfState.mapId],
  );

  const selectedMapNpcs = useMemo(
    () => NPC_IDS.map((id) => NPCS[id]).filter((npc) => npc.mapId === selectedMapId),
    [selectedMapId],
  );

  const selectedMonstersSummary = useMemo(() => {
    const unique = new Set(selectedMap.spawnZones.map((z) => z.monsterId));
    const list = Array.from(unique).map((id) => MONSTERS[id]);
    const bosses = list.filter((m) => m.tier === 'boss' || m.tier === 'miniboss');
    return {
      totalSpecies: list.length,
      bosses,
    };
  }, [selectedMap]);

  const canFastTravel =
    !traveling &&
    selfState.hp > 0 &&
    selfState.mapId !== 'chaos_rift_arena' &&
    selectedMapId !== selfState.mapId &&
    (OVERWORLD_MAP_IDS as readonly MapId[]).includes(selectedMapId);

  const handleFastTravel = async (targetMapId: MapId): Promise<void> => {
    if (traveling) return;
    setTraveling(true);
    setFeedback(null);
    try {
      const res = await requestWithAck<{ mapId: MapId }>((ack) =>
        socket.emit('map:travel', { targetMapId }, ack),
      );
      if (!res.ok) {
        setFeedback(res.error);
      } else {
        soundEngine.play('levelUp');
        onClose();
      }
    } finally {
      setTraveling(false);
    }
  };

  const handleWalkToPortal = (portalId: WarpPortalId): void => {
    const portal = WARP_PORTALS[portalId];
    soundEngine.play('pickup');
    onAutoWalkTo(
      { x: portal.x, z: portal.z },
      `🧭 กำลังเดินไปยังประตูวาร์ป: ${portal.labelTh} (${portal.label})...`,
    );
    onClose();
  };

  const bounds = currentMap.bounds;
  const worldW = Math.max(1, bounds.maxX - bounds.minX);
  const worldH = Math.max(1, bounds.maxZ - bounds.minZ);
  const toRadarPct = (x: number, z: number): { left: number; top: number } => ({
    left: Math.max(4, Math.min(96, ((x - bounds.minX) / worldW) * 100)),
    top: Math.max(6, Math.min(94, ((z - bounds.minZ) / worldH) * 100)),
  });
  const selfRadar = toRadarPct(playerPos.x, playerPos.z);

  const firstStepPortalId = routePortals[0] ?? null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 backdrop-blur-sm p-3 sm:p-4"
      onClick={onClose}
    >
      <div
        className="w-full max-w-5xl max-h-[92vh] flex flex-col rounded-2xl border border-amber-400/55 bg-gradient-to-b from-[#0d1c2b]/98 via-[#091322]/98 to-[#0b0f1e]/98 p-4 sm:p-5 shadow-[0_0_55px_rgba(34,211,238,0.22)] overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-center justify-between gap-3 border-b border-slate-800 pb-3">
          <div>
            <h2 className="text-base sm:text-lg font-black text-amber-300 flex items-center gap-2">
              🗺️ แผนที่โลกพหุจักรวาล (World Map)
            </h2>
            <p className="text-[11px] sm:text-xs text-slate-300 mt-0.5">
              ตำแหน่งปัจจุบัน:{' '}
              <span className="font-bold text-cyan-300">
                {NODE_BY_ID[selfState.mapId].icon} {currentMap.nameTh ?? currentMap.name}
              </span>{' '}
              • เดินทะลุประตู/ขอบถนนเหนือ-ใต้เพื่อข้ามแมป หรือเลือกจุดบนแผนที่เพื่อเดินนำทาง / วาร์ปด่วน
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-xl border border-slate-700 bg-slate-900 px-3 py-1.5 text-xs font-bold text-slate-200 hover:border-cyan-400 hover:text-white cursor-pointer shrink-0"
          >
            ปิด [M]
          </button>
        </div>

        {feedback && (
          <div className="mt-2.5 rounded-xl border border-rose-500/50 bg-rose-500/15 px-3.5 py-2 text-xs font-semibold text-rose-200">
            {feedback}
          </div>
        )}

        {/* Main 2-Column Content */}
        <div className="mt-3.5 flex-1 overflow-y-auto grid grid-cols-1 lg:grid-cols-[1.45fr_1fr] gap-3.5 pr-0.5">
          {/* LEFT: Interactive Multiverse World Map Canvas */}
          <div className="relative min-h-[340px] sm:min-h-[430px] rounded-2xl border border-cyan-500/35 bg-[radial-gradient(ellipse_at_center,rgba(22,42,68,0.9)_0%,rgba(8,14,26,0.98)_75%)] overflow-hidden shadow-inner">
            {/* Subtle Cosmic Grid */}
            <div
              className="pointer-events-none absolute inset-0 opacity-25"
              style={{
                backgroundImage:
                  'linear-gradient(to right, rgba(56,246,255,0.2) 1px, transparent 1px), linear-gradient(to bottom, rgba(217,70,239,0.2) 1px, transparent 1px)',
                backgroundSize: '36px 36px',
              }}
            />

            {/* Connecting Route Lines SVG */}
            <svg
              viewBox="0 0 100 100"
              preserveAspectRatio="none"
              className="pointer-events-none absolute inset-0 h-full w-full"
            >
              {WORLD_EDGES.map((edge) => {
                const a = NODE_BY_ID[edge.from];
                const b = NODE_BY_ID[edge.to];
                const onRoute = routeMapSet.has(edge.from) && routeMapSet.has(edge.to);
                const midX = (a.xPct + b.xPct) / 2;
                const midY = (a.yPct + b.yPct) / 2 + (edge.dashed && edge.from === 'retro_arcade_05' ? 14 : 0);
                const d =
                  edge.from === 'retro_arcade_05'
                    ? `M ${a.xPct} ${a.yPct} Q ${midX} ${Math.min(96, midY)} ${b.xPct} ${b.yPct}`
                    : `M ${a.xPct} ${a.yPct} L ${b.xPct} ${b.yPct}`;

                return (
                  <g key={`${edge.from}_${edge.to}`}>
                    <path
                      d={d}
                      fill="none"
                      stroke={onRoute ? '#38f6ff' : edge.color}
                      strokeOpacity={onRoute ? 0.95 : 0.4}
                      strokeWidth={onRoute ? 1.1 : 0.65}
                      strokeDasharray={edge.dashed ? '2.2 1.8' : undefined}
                    />
                  </g>
                );
              })}
            </svg>

            {/* Compass Rose Label */}
            <div className="pointer-events-none absolute top-3 left-3 rounded-lg border border-slate-700/80 bg-slate-950/75 px-2.5 py-1 text-[10px] font-bold text-slate-300">
              🧭 ทิศเหนือ (↑) ไปโซนเลเวลสูงขึ้น • ทิศใต้ (↓) กลับเมืองเริ่มต้น
            </div>

            {/* Interactive Map Nodes */}
            {WORLD_NODES.map((node) => {
              const isCurrent = selfState.mapId === node.id;
              const isSelected = selectedMapId === node.id;
              const isOnRoute = routeMapSet.has(node.id) && !isCurrent;

              return (
                <button
                  key={node.id}
                  type="button"
                  onClick={() => {
                    soundEngine.play('pickup');
                    setSelectedMapId(node.id);
                    setFeedback(null);
                  }}
                  style={{
                    left: `${node.xPct}%`,
                    top: `${node.yPct}%`,
                    borderColor: isSelected ? '#fde047' : isCurrent ? '#38f6ff' : `${node.accent}90`,
                  }}
                  className={`absolute -translate-x-1/2 -translate-y-1/2 w-[114px] sm:w-[132px] rounded-xl border-2 px-2 py-1.5 text-left transition cursor-pointer backdrop-blur-md ${
                    isSelected
                      ? 'bg-slate-900/95 scale-105 z-20 shadow-[0_0_24px_rgba(251,191,36,0.45)]'
                      : isCurrent
                        ? 'bg-cyan-950/90 z-10 shadow-[0_0_20px_rgba(56,246,255,0.4)]'
                        : isOnRoute
                          ? 'bg-slate-900/90 z-10 ring-1 ring-cyan-400/70'
                          : 'bg-slate-950/85 hover:scale-105 hover:z-10'
                  }`}
                >
                  {isCurrent && (
                    <span className="absolute -top-2.5 left-1/2 -translate-x-1/2 rounded-full bg-cyan-400 px-2 py-0.2 text-[9px] font-black text-slate-950 whitespace-nowrap shadow">
                      📍 คุณอยู่ที่นี่
                    </span>
                  )}
                  <div className="flex items-center gap-1 text-[11px] font-black text-white leading-tight">
                    <span>{node.icon}</span>
                    <span className="truncate">{node.shortName}</span>
                  </div>
                  <div
                    className="mt-0.5 text-[9px] font-bold truncate"
                    style={{ color: node.accent }}
                  >
                    {node.levelRange}
                  </div>
                </button>
              );
            })}

            {/* Bottom Legend */}
            <div className="pointer-events-none absolute bottom-2.5 inset-x-3 flex flex-wrap items-center justify-between gap-2 text-[10px] text-slate-400">
              <span>เส้นทึบ = เดินข้ามประตูวาร์ปไป-กลับได้</span>
              <span>เส้นประ = วาร์ปด่วน / ทางเข้าดันเจี้ยน</span>
            </div>
          </div>

          {/* RIGHT: Zone Inspector + Live Current-Map Mini-Radar */}
          <div className="flex flex-col gap-3">
            {/* Selected Zone Inspector */}
            <div className="rounded-2xl border border-amber-400/40 bg-slate-900/85 p-3.5 space-y-2.5">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <div className="text-sm font-black text-white flex items-center gap-1.5">
                    <span>{selectedNode.icon}</span>
                    <span>{selectedMap.nameTh ?? selectedMap.name}</span>
                  </div>
                  <div className="text-[11px] text-slate-400">{selectedMap.name}</div>
                </div>
                <span
                  className="rounded-lg border px-2 py-0.5 text-[10px] font-black shrink-0"
                  style={{
                    borderColor: `${selectedNode.accent}80`,
                    color: selectedNode.accent,
                    backgroundColor: `${selectedNode.accent}18`,
                  }}
                >
                  {selectedNode.levelRange}
                </span>
              </div>

              <div className="text-[11px] text-slate-300">{selectedNode.themeLabel}</div>

              {/* Bosses or NPCs Preview */}
              {selectedMap.safeZone && selectedMapNpcs.length > 0 ? (
                <div className="rounded-xl border border-emerald-500/30 bg-emerald-950/20 p-2.5">
                  <div className="text-[10px] font-black text-emerald-300 mb-1">
                    🛡️ NPC ในเมือง ({selectedMapNpcs.length} จุดบริการ)
                  </div>
                  <div className="flex flex-wrap gap-1">
                    {selectedMapNpcs.map((npc) => (
                      <span
                        key={npc.id}
                        className="rounded-md border border-slate-700 bg-slate-950/75 px-1.5 py-0.5 text-[10px] text-slate-200"
                      >
                        {npc.nameTh}
                      </span>
                    ))}
                  </div>
                </div>
              ) : selectedMonstersSummary.totalSpecies > 0 ? (
                <div className="rounded-xl border border-rose-500/30 bg-rose-950/20 p-2.5 space-y-1">
                  <div className="text-[10px] font-black text-rose-300">
                    ⚔️ มอนสเตอร์ในแผนที่ ({selectedMonstersSummary.totalSpecies} สายพันธุ์)
                  </div>
                  {selectedMonstersSummary.bosses.length > 0 && (
                    <div className="flex flex-wrap gap-1">
                      {selectedMonstersSummary.bosses.map((boss) => (
                        <span
                          key={boss.id}
                          className={`rounded-md px-1.5 py-0.5 text-[10px] font-bold ${
                            boss.tier === 'boss'
                              ? 'bg-rose-600/35 border border-rose-400/60 text-rose-200'
                              : 'bg-amber-500/25 border border-amber-400/50 text-amber-200'
                          }`}
                        >
                          {boss.tier === 'boss' ? '🔥' : '👑'} {boss.name} (LV.{boss.level})
                        </span>
                      ))}
                    </div>
                  )}
                </div>
              ) : null}

              {/* Route & Travel Action Buttons */}
              {selectedMapId === 'chaos_rift_arena' ? (
                <div className="space-y-1.5 pt-1">
                  {selfState.mapId === 'starter_town_00' ? (
                    <button
                      type="button"
                      onClick={() => {
                        onClose();
                        onOpenRiftDungeon();
                      }}
                      className="w-full rounded-xl bg-gradient-to-r from-fuchsia-600 to-cyan-600 py-2 text-xs font-black text-white hover:brightness-110 cursor-pointer"
                    >
                      🌀 เปิดหน้าต่างเข้าดันเจี้ยน Chaos Rift
                    </button>
                  ) : (
                    <button
                      type="button"
                      disabled={traveling || selfState.hp <= 0 || selfState.mapId === 'chaos_rift_arena'}
                      onClick={() => void handleFastTravel('starter_town_00')}
                      className="w-full rounded-xl bg-gradient-to-r from-amber-500 to-fuchsia-600 py-2 text-xs font-black text-white hover:brightness-110 disabled:opacity-50 cursor-pointer"
                    >
                      🏘️ วาร์ปกลับเมืองเริ่มต้นเพื่อเข้าดันเจี้ยน
                    </button>
                  )}
                </div>
              ) : selectedMapId === selfState.mapId ? (
                <div className="space-y-1.5 pt-1">
                  <div className="text-[11px] font-bold text-cyan-300">
                    🚪 ทางเดินออกไปยังแผนที่ติดกัน ({selectedMapPortals.length} เส้นทาง):
                  </div>
                  <div className="flex flex-col gap-1.5">
                    {selectedMapPortals.map((portal) => (
                      <button
                        key={portal.id}
                        type="button"
                        onClick={() => handleWalkToPortal(portal.id)}
                        className="w-full flex items-center justify-between gap-2 rounded-xl border border-slate-700 bg-slate-950/85 px-3 py-1.5 text-left text-xs font-bold text-white hover:border-cyan-400 hover:bg-slate-800 cursor-pointer"
                      >
                        <span className="truncate">
                          🚶 {portal.z < 0 ? '⬆️ เหนือ:' : '⬇️ ใต้:'} {portal.labelTh}
                        </span>
                        <span className="text-[10px] text-cyan-300 shrink-0">เดินไป →</span>
                      </button>
                    ))}
                  </div>
                </div>
              ) : (
                <div className="space-y-2 pt-1">
                  {routePortals.length > 0 && (
                    <div className="text-[10px] text-slate-400">
                      เส้นทางเดิน:{' '}
                      <span className="text-cyan-200 font-semibold">
                        {routePortals.length} ประตูวาร์ป ({routePortals.map((pid) => NODE_BY_ID[WARP_PORTALS[pid].targetMapId].shortName).join(' → ')})
                      </span>
                    </div>
                  )}
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    {firstStepPortalId && (
                      <button
                        type="button"
                        onClick={() => handleWalkToPortal(firstStepPortalId)}
                        className="rounded-xl border border-emerald-400/65 bg-emerald-500/20 py-2 px-3 text-xs font-black text-emerald-200 hover:bg-emerald-500/30 cursor-pointer"
                      >
                        🚶 เดินไปประตูวาร์ป
                      </button>
                    )}
                    <button
                      type="button"
                      disabled={!canFastTravel}
                      onClick={() => void handleFastTravel(selectedMapId)}
                      className="rounded-xl bg-gradient-to-r from-amber-500 via-fuchsia-600 to-cyan-600 py-2 px-3 text-xs font-black text-white shadow hover:brightness-110 disabled:opacity-45 cursor-pointer"
                    >
                      {traveling ? 'กำลังวาร์ป...' : '🌀 วาร์ปด่วนไปแมปนี้'}
                    </button>
                  </div>
                </div>
              )}
            </div>

            {/* Live Current-Map Mini-Radar (Click any portal or ground point to walk!) */}
            <div className="rounded-2xl border border-cyan-500/35 bg-slate-900/85 p-3.5">
              <div className="flex items-center justify-between gap-2 mb-2">
                <div className="text-xs font-black text-cyan-300">
                  📡 เรดาร์แผนที่ปัจจุบัน ({currentMap.nameTh ?? currentMap.name})
                </div>
                <span className="font-mono text-[10px] text-slate-400">
                  X:{Math.round(playerPos.x)} Z:{Math.round(playerPos.z)}
                </span>
              </div>

              <div
                role="button"
                tabIndex={0}
                title="คลิกจุดใดก็ได้บนเรดาร์เพื่อสั่งตัวละครเดินไปยังตำแหน่งนั้น"
                onClick={(e) => {
                  const rect = e.currentTarget.getBoundingClientRect();
                  const rx = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
                  const rz = Math.max(0, Math.min(1, (e.clientY - rect.top) / rect.height));
                  const targetX = Number((bounds.minX + rx * worldW).toFixed(1));
                  const targetZ = Number((bounds.minZ + rz * worldH).toFixed(1));
                  soundEngine.play('pickup');
                  onAutoWalkTo(
                    { x: targetX, z: targetZ },
                    `🧭 กำลังเดินไปยังพิกัด (${Math.round(targetX)}, ${Math.round(targetZ)})`,
                  );
                  onClose();
                }}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') onClose();
                }}
                className="relative h-36 w-full rounded-xl border border-slate-700 bg-slate-950/90 overflow-hidden cursor-crosshair"
              >
                {/* Center North-South Road Guide */}
                <div className="pointer-events-none absolute inset-y-0 left-1/2 -translate-x-1/2 w-5 bg-amber-400/10 border-x border-amber-300/15" />

                {/* NPC Pins */}
                {currentMapNpcs.map((npc) => {
                  const pos = toRadarPct(npc.x, npc.z);
                  return (
                    <button
                      key={npc.id}
                      type="button"
                      title={`เดินไปหา ${npc.nameTh}`}
                      onClick={(e) => {
                        e.stopPropagation();
                        soundEngine.play('pickup');
                        onAutoWalkTo(
                          { x: npc.x, z: npc.z + 1.8 },
                          `🚶 กำลังเดินไปหา ${npc.nameTh}...`,
                        );
                        onClose();
                      }}
                      style={{ left: `${pos.left}%`, top: `${pos.top}%` }}
                      className="absolute -translate-x-1/2 -translate-y-1/2 h-2.5 w-2.5 rounded-full bg-amber-300 border border-slate-950 hover:scale-150 transition cursor-pointer"
                    />
                  );
                })}

                {/* Portal Exit Pins */}
                {currentMapPortals.map((portal) => {
                  const pos = toRadarPct(portal.x, portal.z);
                  return (
                    <button
                      key={portal.id}
                      type="button"
                      title={`เดินเข้าประตูวาร์ป: ${portal.labelTh}`}
                      onClick={(e) => {
                        e.stopPropagation();
                        handleWalkToPortal(portal.id);
                      }}
                      style={{
                        left: `${pos.left}%`,
                        top: `${pos.top}%`,
                        borderColor: portal.color,
                      }}
                      className="absolute -translate-x-1/2 -translate-y-1/2 rounded-full border-2 bg-slate-950/95 px-2 py-0.5 text-[9px] font-black text-white whitespace-nowrap shadow hover:scale-110 transition cursor-pointer"
                    >
                      🌀 {portal.z < 0 ? '↑' : '↓'} {NODE_BY_ID[portal.targetMapId].shortName}
                    </button>
                  );
                })}

                {/* Live Player Dot */}
                <div
                  style={{ left: `${selfRadar.left}%`, top: `${selfRadar.top}%` }}
                  className="pointer-events-none absolute -translate-x-1/2 -translate-y-1/2"
                >
                  <span className="absolute -inset-1.5 rounded-full bg-cyan-400/50 animate-ping" />
                  <span className="relative block h-3 w-3 rounded-full bg-cyan-300 border-2 border-white shadow" />
                </div>
              </div>

              <p className="mt-1.5 text-[10px] text-slate-400">
                คลิกจุดใดก็ได้บนเรดาร์เพื่อเดินไปทันที • คลิกป้าย <span className="text-cyan-300 font-bold">🌀 ประตูวาร์ป</span> เพื่อเดินข้ามแผนที่อัตโนมัติ
              </p>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
