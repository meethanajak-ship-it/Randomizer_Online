import { useCallback, useEffect, useRef, useState } from 'react';
import {
  CHAT_BUBBLE_DURATION_MS,
  ITEMS,
  LIFE_SKILL_LABELS,
  MAPS,
  MONSTERS,
  MOUNTS,
  MUTATIONS,
  NPCS,
  RESOURCE_NODES,
  SKILLS,
  WARP_PORTALS,
} from '@game/shared';
import type {
  BossAoeDetonateEvent,
  CastEvent,
  ChatMessage,
  DamageEvent,
  FieldEventId,
  FieldState,
  GatherProgressEvent,
  GroundDropKind,
  HotbarSlot,
  ItemId,
  JobId,
  LevelUpEvent,
  MapId,
  MonsterId,
  MonsterResist,
  MountId,
  MoveDirIntent,
  MutationType,
  NpcId,
  PartyInviteEvent,
  PartyState,
  PlayerStallDetail,
  PlayerStallSummary,
  ResourceNodeKind,
  RiftCompletionEvent,
  RiftStatusSnapshot,
  SelfState,
  SkillId,
  TradeClosedEvent,
  TradeInviteEvent,
  TradeSessionState,
  Vec2,
  WarpPortalId,
  WorldAnnouncement,
  WorldSnapshot,
} from '@game/shared';
import {
  GameEngine,
  type DayNightMode,
  type ProjectedDrop,
  type ProjectedMonster,
  type ProjectedNpc,
  type ProjectedPlayer,
  type ProjectedPortal,
  type ProjectedResourceNode,
} from '../game/GameEngine';
import { soundEngine } from '../lib/audio';
import { resolveUiFxTier } from '../lib/uiTheme';
import {
  DEFAULT_GAME_SETTINGS,
  DEFAULT_HUD_LAYOUT,
  DEFAULT_UI_VISIBILITY,
  GRAPHICS_PRESETS,
  loadGameSettings,
  saveGameSettings,
  type AudioSettings,
  type GameSettings,
  type GraphicsPreset,
  type GraphicsSettings,
  type HudPanelLayout,
  type UiPanelKey,
  type UiVisibilitySettings,
} from '../lib/settings';
import { requestWithAck, type GameClientSocket } from '../lib/socket';
import { BankModal } from './BankModal';
import { ChatBox } from './ChatBox';
import { CraftingModal } from './CraftingModal';
import { FloatingHudPanel } from './FloatingHudPanel';
import { GmToolsDrawer } from './GmToolsDrawer';
import { Hotbar, type LocalCastBar } from './Hotbar';
import { HudOverlay, type LevelUpBannerState } from './HudOverlay';
import { InventoryPanel } from './InventoryPanel';
import { JobAdvanceModal } from './JobAdvanceModal';
import { MarketplaceModal } from './MarketplaceModal';
import { MinimapPanel, type MinimapData } from './MinimapPanel';
import { NpcShopModal } from './NpcShopModal';
import { PartyPanel } from './PartyPanel';
import { PlayerStallModal } from './PlayerStallModal';
import { QuestMiniTracker, QuestPanel } from './QuestPanel';
import { RiftDungeonModal } from './RiftDungeonModal';
import { RiftHudOverlay } from './RiftHudOverlay';
import { SettingsModal, type AccountInfo } from './SettingsModal';
import { SkillTreeModal } from './SkillTreeModal';
import { StatusChaosModal } from './StatusChaosModal';
import { TradeInviteToast, TradeModal } from './TradeModal';
import { WorldMapModal } from './WorldMapModal';

interface GameWorldScreenProps {
  readonly socket: GameClientSocket;
  readonly selfState: SelfState;
  readonly account: AccountInfo;
  readonly initialSnapshot: WorldSnapshot | null;
  readonly onChangeCharacter: () => void;
  readonly onLogout: () => void;
}

interface OverlayPlayerMeta {
  readonly id: string;
  readonly name: string;
  readonly job: JobId;
  readonly baseLevel: number;
  readonly hp: number;
  readonly maxHp: number;
  readonly sp: number;
  readonly maxSp: number;
  readonly castingSkill: SkillId | null;
  readonly partyId: string | null;
  readonly isGm: boolean;
}

interface OverlayMonsterMeta {
  readonly id: string;
  readonly monsterId: MonsterId;
  readonly mutation: MutationType;
  readonly resist: MonsterResist;
  readonly hp: number;
  readonly maxHp: number;
}

interface OverlayDropMeta {
  readonly id: string;
  readonly kind: GroundDropKind;
  readonly itemId: ItemId | null;
  readonly amount: number;
}

interface OverlayNpcMeta {
  readonly id: NpcId;
  readonly name: string;
  readonly nameTh: string;
}

interface OverlayPortalMeta {
  readonly id: WarpPortalId;
  readonly label: string;
  readonly labelTh: string;
  readonly color: string;
}

interface OverlayResourceMeta {
  readonly id: string;
  readonly kind: ResourceNodeKind;
  readonly depleted: boolean;
}

interface LocalGatherBar {
  readonly kind: ResourceNodeKind;
  readonly startedAt: number;
  readonly durationMs: number;
}

interface ActiveBubble {
  readonly id: string;
  readonly text: string;
  readonly expiresAt: number;
}

interface FloatingDamage {
  readonly id: number;
  readonly text: string;
  readonly screenX: number;
  readonly screenY: number;
  readonly style: 'normal' | 'crit' | 'miss' | 'heal' | 'incoming';
}

const MAX_CHAT_HISTORY = 50;
const DAMAGE_LIFETIME_MS = 920;

const MUTATION_BADGE_CLASS: Readonly<Record<Exclude<MutationType, 'none'>, string>> = {
  golden: 'bg-amber-400/90 text-slate-950',
  giant: 'bg-sky-400/90 text-slate-950',
  berserk: 'bg-rose-500/90 text-white',
  chaos: 'bg-fuchsia-500/90 text-white',
};

function computeDirFromKeys(pressed: ReadonlySet<string>): MoveDirIntent {
  const left = pressed.has('KeyA') || pressed.has('ArrowLeft');
  const right = pressed.has('KeyD') || pressed.has('ArrowRight');
  const up = pressed.has('KeyW') || pressed.has('ArrowUp');
  const down = pressed.has('KeyS') || pressed.has('ArrowDown');

  const dx: -1 | 0 | 1 = left && !right ? -1 : right && !left ? 1 : 0;
  const dz: -1 | 0 | 1 = up && !down ? -1 : down && !up ? 1 : 0;
  return { dx, dz };
}

const HIDDEN_PANEL_CHIPS: ReadonlyArray<{ readonly key: UiPanelKey; readonly label: string }> = [
  { key: 'characterHud', label: '🪪 ตัวละคร' },
  { key: 'topRightBar', label: '🗺️ แถบแมป' },
  { key: 'fieldBanner', label: '🌙 แบนเนอร์' },
  { key: 'minimap', label: '🧭 มินิแมป' },
  { key: 'questTracker', label: '📜 เควส' },
  { key: 'partyPanel', label: '👥 ปาร์ตี้' },
  { key: 'chatBox', label: '💬 แชต' },
  { key: 'hotbar', label: '⚡ Hotbar' },
];

export function GameWorldScreen({
  socket,
  selfState,
  account,
  initialSnapshot,
  onChangeCharacter,
  onLogout,
}: GameWorldScreenProps) {
  const viewportRef = useRef<HTMLDivElement | null>(null);
  const engineRef = useRef<GameEngine | null>(null);
  const playerNodesRef = useRef<Map<string, HTMLDivElement>>(new Map());
  const monsterNodesRef = useRef<Map<string, HTMLDivElement>>(new Map());
  const dropNodesRef = useRef<Map<string, HTMLDivElement>>(new Map());
  const npcNodesRef = useRef<Map<string, HTMLDivElement>>(new Map());
  const portalNodesRef = useRef<Map<string, HTMLDivElement>>(new Map());
  const resourceNodesRef = useRef<Map<string, HTMLDivElement>>(new Map());
  const chatInputRef = useRef<HTMLInputElement | null>(null);

  const pressedKeysRef = useRef<Set<string>>(new Set());
  const lastSentDirRef = useRef<MoveDirIntent>({ dx: 0, dz: 0 });
  const playerMetaKeyRef = useRef<string>('');
  const monsterMetaKeyRef = useRef<string>('');
  const dropMetaKeyRef = useRef<string>('');
  const npcMetaKeyRef = useRef<string>('');
  const portalMetaKeyRef = useRef<string>('');
  const resourceMetaKeyRef = useRef<string>('');
  const lastMapIdRef = useRef<MapId>(selfState.mapId);
  const initialSnapshotRef = useRef<WorldSnapshot | null>(initialSnapshot);
  const selectedMonsterIdRef = useRef<string | null>(null);
  const damageSeqRef = useRef<number>(0);
  const lastSkillVfxAtRef = useRef<Map<string, number>>(new Map());
  const serverClockOffsetRef = useRef<number>(0);
  const seenTelegraphIdsRef = useRef<Set<string>>(new Set());
  const selfPosRef = useRef<Vec2>({
    x: MAPS[selfState.mapId].playerSpawn.x,
    z: MAPS[selfState.mapId].playerSpawn.z,
  });
  const latestSnapshotRef = useRef<WorldSnapshot | null>(initialSnapshot);
  const stallsSigRef = useRef<string>('');
  const minimapCounterRef = useRef<number>(0);

  const [dayNight, setDayNight] = useState<DayNightMode>('day');
  const [settings, setSettings] = useState<GameSettings>(() => {
    const loaded = loadGameSettings();
    soundEngine.applySettings(loaded.audio);
    return loaded;
  });
  const [fps, setFps] = useState<number>(0);
  const [settingsOpen, setSettingsOpen] = useState<boolean>(false);
  const [worldMapOpen, setWorldMapOpen] = useState<boolean>(false);
  const [tradePickerOpen, setTradePickerOpen] = useState<boolean>(false);
  const [tradeSession, setTradeSession] = useState<TradeSessionState | null>(null);
  const [pendingTradeInvite, setPendingTradeInvite] = useState<TradeInviteEvent | null>(null);
  const [stallModalOpen, setStallModalOpen] = useState<boolean>(false);
  const [stallViewOwnerId, setStallViewOwnerId] = useState<string | null>(null);
  const [myStall, setMyStall] = useState<PlayerStallDetail | null>(null);
  const [mapStalls, setMapStalls] = useState<PlayerStallSummary[]>(
    () => initialSnapshot?.stalls ?? [],
  );
  const [minimapData, setMinimapData] = useState<MinimapData>(() => ({
    mapId: selfState.mapId,
    selfPos: {
      x: MAPS[selfState.mapId].playerSpawn.x,
      z: MAPS[selfState.mapId].playerSpawn.z,
    },
    players: [],
    monsters: [],
    stalls: initialSnapshot?.stalls ?? [],
  }));
  const [worldMapPlayerPos, setWorldMapPlayerPos] = useState<Vec2>(() => ({
    x: MAPS[selfState.mapId].playerSpawn.x,
    z: MAPS[selfState.mapId].playerSpawn.z,
  }));
  const [statusModalOpen, setStatusModalOpen] = useState<boolean>(
    () => selfState.pendingAffix !== null,
  );
  const [inventoryOpen, setInventoryOpen] = useState<boolean>(false);
  const [activeShopNpcId, setActiveShopNpcId] = useState<NpcId | null>(null);
  const [skillTreeOpen, setSkillTreeOpen] = useState<boolean>(false);
  const [questOpen, setQuestOpen] = useState<boolean>(false);
  const [jobAdvanceOpen, setJobAdvanceOpen] = useState<boolean>(false);
  const [riftModalOpen, setRiftModalOpen] = useState<boolean>(false);
  const [marketOpen, setMarketOpen] = useState<boolean>(false);
  const [craftingOpen, setCraftingOpen] = useState<boolean>(false);
  const [bankOpen, setBankOpen] = useState<boolean>(false);
  const [riftStatus, setRiftStatus] = useState<RiftStatusSnapshot | null>(
    initialSnapshot?.rift ?? null,
  );
  const [riftResult, setRiftResult] = useState<RiftCompletionEvent | null>(null);
  const [leavingRift, setLeavingRift] = useState<boolean>(false);
  const [gmToolsOpen, setGmToolsOpen] = useState<boolean>(false);
  const [partyState, setPartyState] = useState<PartyState | null>(null);
  const [pendingPartyInvite, setPendingPartyInvite] = useState<PartyInviteEvent | null>(null);
  const [partyPickerOpen, setPartyPickerOpen] = useState<boolean>(false);

  const settingsRef = useRef<GameSettings>(settings);
  settingsRef.current = settings;

  const [playersMeta, setPlayersMeta] = useState<OverlayPlayerMeta[]>([]);
  const [monstersMeta, setMonstersMeta] = useState<OverlayMonsterMeta[]>([]);
  const [dropsMeta, setDropsMeta] = useState<OverlayDropMeta[]>([]);
  const [npcsMeta, setNpcsMeta] = useState<OverlayNpcMeta[]>([]);
  const [portalsMeta, setPortalsMeta] = useState<OverlayPortalMeta[]>([]);
  const [resourcesMeta, setResourcesMeta] = useState<OverlayResourceMeta[]>([]);
  const [localGather, setLocalGather] = useState<LocalGatherBar | null>(null);
  const [selectedMonsterId, setSelectedMonsterId] = useState<string | null>(null);
  const [onlineInMap, setOnlineInMap] = useState<number>(initialSnapshot?.players.length ?? 1);
  const [fieldState, setFieldState] = useState<FieldState | null>(initialSnapshot?.field ?? null);
  const [shiftAnnouncement, setShiftAnnouncement] = useState<FieldEventId | null>(null);
  const [worldAnnouncement, setWorldAnnouncement] = useState<WorldAnnouncement | null>(null);
  const [levelUpBanner, setLevelUpBanner] = useState<LevelUpBannerState | null>(null);
  const [nowTick, setNowTick] = useState<number>(() => Date.now());

  const [localCast, setLocalCast] = useState<LocalCastBar | null>(null);
  const [floatingDamages, setFloatingDamages] = useState<FloatingDamage[]>([]);
  const [chatHistory, setChatHistory] = useState<ChatMessage[]>([]);
  const [activeBubbles, setActiveBubbles] = useState<Record<string, ActiveBubble>>({});
  const [notice, setNotice] = useState<string | null>(null);
  const [webglError, setWebglError] = useState<string | null>(null);

  selectedMonsterIdRef.current = selectedMonsterId;

  const emitMoveDir = useCallback(
    (dir: MoveDirIntent): void => {
      if (lastSentDirRef.current.dx === dir.dx && lastSentDirRef.current.dz === dir.dz) return;
      lastSentDirRef.current = dir;
      if (dir.dx !== 0 || dir.dz !== 0) {
        setSelectedMonsterId(null);
        engineRef.current?.setSelectedMonster(null);
      }
      socket.emit('move:dir', dir);
    },
    [socket],
  );

  const stopKeyboardMovement = useCallback((): void => {
    pressedKeysRef.current.clear();
    emitMoveDir({ dx: 0, dz: 0 });
  }, [emitMoveDir]);

  const updateAudioSettings = useCallback((patch: Partial<AudioSettings>): void => {
    setSettings((prev) => {
      const next: GameSettings = {
        ...prev,
        audio: { ...prev.audio, ...patch },
      };
      soundEngine.applySettings(next.audio);
      saveGameSettings(next);
      return next;
    });
  }, []);

  const updateGraphicsSettings = useCallback((patch: Partial<GraphicsSettings>): void => {
    setSettings((prev) => {
      const next: GameSettings = {
        ...prev,
        graphics: { ...prev.graphics, ...patch },
      };
      engineRef.current?.applyGraphicsSettings(next.graphics);
      saveGameSettings(next);
      return next;
    });
  }, []);

  const applyGraphicsPreset = useCallback((preset: Exclude<GraphicsPreset, 'custom'>): void => {
    const presetValues = GRAPHICS_PRESETS[preset];
    setSettings((prev) => {
      const next: GameSettings = {
        ...prev,
        graphics: {
          ...prev.graphics,
          ...presetValues,
        },
      };
      engineRef.current?.applyGraphicsSettings(next.graphics);
      saveGameSettings(next);
      return next;
    });
  }, []);

  const updateUiSettings = useCallback((patch: Partial<UiVisibilitySettings>): void => {
    setSettings((prev) => {
      const next: GameSettings = {
        ...prev,
        ui: { ...prev.ui, ...patch },
      };
      saveGameSettings(next);
      return next;
    });
  }, []);

  const updateHudLayout = useCallback((panel: UiPanelKey, nextLayout: HudPanelLayout): void => {
    setSettings((prev) => {
      const next: GameSettings = {
        ...prev,
        hudLayout: {
          ...prev.hudLayout,
          [panel]: nextLayout,
        },
      };
      saveGameSettings(next);
      return next;
    });
  }, []);

  const toggleHudLock = useCallback((): void => {
    setSettings((prev) => {
      const nextLocked = !prev.hudLocked;
      const next: GameSettings = {
        ...prev,
        hudLocked: nextLocked,
      };
      saveGameSettings(next);
      setNotice(
        nextLocked
          ? '🔒 ล็อกตำแหน่งและขนาดช่อง UI แล้ว'
          : '🔓 ปลดล็อก UI แล้ว — ชี้เมาส์บนช่อง UI เพื่อลากย้ายหรือย่อ/ขยายขนาด',
      );
      return next;
    });
  }, []);

  const resetHudLayout = useCallback((): void => {
    setSettings((prev) => {
      const next: GameSettings = {
        ...prev,
        hudLayout: DEFAULT_HUD_LAYOUT,
      };
      saveGameSettings(next);
      return next;
    });
    setNotice('↺ รีเซ็ตตำแหน่งและขนาดช่อง UI ทั้งหมดเป็นค่าเริ่มต้นแล้ว');
  }, []);

  const resetAllSettings = useCallback((): void => {
    setSettings(DEFAULT_GAME_SETTINGS);
    soundEngine.applySettings(DEFAULT_GAME_SETTINGS.audio);
    engineRef.current?.applyGraphicsSettings(DEFAULT_GAME_SETTINGS.graphics);
    saveGameSettings(DEFAULT_GAME_SETTINGS);
    setNotice('↺ รีเซ็ตการตั้งค่าเสียง กราฟิก และหน้าต่าง UI เป็นค่าเริ่มต้นแล้ว');
  }, []);

  const closeAllModals = useCallback((): void => {
    setStatusModalOpen(false);
    setInventoryOpen(false);
    setActiveShopNpcId(null);
    setSkillTreeOpen(false);
    setQuestOpen(false);
    setJobAdvanceOpen(false);
    setRiftModalOpen(false);
    setMarketOpen(false);
    setCraftingOpen(false);
    setBankOpen(false);
    setSettingsOpen(false);
    setWorldMapOpen(false);
    setTradePickerOpen(false);
    setStallModalOpen(false);
    setStallViewOwnerId(null);
  }, []);

  const openTradePicker = useCallback((): void => {
    stopKeyboardMovement();
    closeAllModals();
    setTradePickerOpen(true);
  }, [closeAllModals, stopKeyboardMovement]);

  const openStallModal = useCallback(
    (viewOwnerId: string | null = null): void => {
      stopKeyboardMovement();
      closeAllModals();
      setStallViewOwnerId(viewOwnerId);
      setStallModalOpen(true);
    },
    [closeAllModals, stopKeyboardMovement],
  );

  const openWorldMap = useCallback((): void => {
    stopKeyboardMovement();
    closeAllModals();
    setWorldMapPlayerPos({ ...selfPosRef.current });
    setWorldMapOpen(true);
  }, [closeAllModals, stopKeyboardMovement]);

  const handleAutoWalkTo = useCallback(
    (pos: Vec2, noticeText: string): void => {
      stopKeyboardMovement();
      setSelectedMonsterId(null);
      engineRef.current?.setSelectedMonster(null);
      socket.emit('move:to', pos);
      setNotice(noticeText);
    },
    [socket, stopKeyboardMovement],
  );

  const handleToggleMount = useCallback((): void => {
    soundEngine.unlock();
    void requestWithAck<{ activeMount: MountId | null }>((ack) =>
      socket.emit('mount:toggle', {}, ack),
    ).then((res) => {
      if (!res.ok) {
        setNotice(res.error);
      } else {
        soundEngine.play('pickup');
        setNotice(
          res.data.activeMount
            ? `🐎 ขึ้นขี่ ${MOUNTS[res.data.activeMount].nameTh}!`
            : 'ลงจากสัตว์ขี่แล้ว',
        );
      }
    });
  }, [socket]);

  const toggleMute = useCallback((): void => {
    soundEngine.unlock();
    updateAudioSettings({ muted: !settingsRef.current.audio.muted });
  }, [updateAudioSettings]);

  const triggerHotbarSlot = useCallback(
    (slot: HotbarSlot): void => {
      if (!slot || selfState.hp <= 0) return;
      soundEngine.unlock();
      if (slot.kind === 'skill') {
        soundEngine.play('skill');
        socket.emit('skill:use', {
          skillId: slot.skillId,
          targetId: selectedMonsterIdRef.current,
        });
      } else {
        const itemDef = ITEMS[slot.itemId];
        if (itemDef.effect.type === 'equip') {
          const entry = selfState.inventory.find((e) => e.itemId === slot.itemId);
          if (!entry || entry.quantity <= 0) {
            setNotice(`ไม่มี ${itemDef.nameTh} ในกระเป๋า`);
            return;
          }
          soundEngine.play('pickup');
          socket.emit('item:equip', { itemId: slot.itemId, equip: !entry.equipped });
        } else {
          socket.emit('item:use', { itemId: slot.itemId });
        }
      }
    },
    [socket, selfState.hp, selfState.inventory],
  );

  const handleSetHotbarSlot = useCallback(
    (slotIndex: number, slot: HotbarSlot): void => {
      soundEngine.unlock();
      void requestWithAck<SelfState>((ack) =>
        socket.emit('hotbar:set', { slotIndex, slot }, ack),
      ).then((res) => {
        if (!res.ok) {
          setNotice(res.error);
        } else {
          soundEngine.play('pickup');
          if (slot === null) {
            setNotice(`ล้างช่องคีย์ลัด [${slotIndex + 1}] แล้ว`);
          } else if (slot.kind === 'skill') {
            setNotice(`ใส่สกิล ${SKILLS[slot.skillId].name} ลงช่อง [${slotIndex + 1}] แล้ว`);
          } else {
            setNotice(`ใส่ ${ITEMS[slot.itemId].nameTh} ลงช่อง [${slotIndex + 1}] แล้ว`);
          }
        }
      });
    },
    [socket],
  );

  // Mount pure Three.js GameEngine
  useEffect(() => {
    const container = viewportRef.current;
    if (!container) return;

    let engine: GameEngine;
    try {
      engine = new GameEngine(container, selfState.characterId, {
        onMoveTo: (target: Vec2) => {
          pressedKeysRef.current.clear();
          lastSentDirRef.current = { dx: 0, dz: 0 };
          setSelectedMonsterId(null);
          socket.emit('move:to', target);
        },
        onAttackTarget: (monsterId: string) => {
          pressedKeysRef.current.clear();
          lastSentDirRef.current = { dx: 0, dz: 0 };
          setSelectedMonsterId(monsterId);
          socket.emit('attack:target', { monsterId });
        },
        onPickupDrop: (dropId: string) => {
          pressedKeysRef.current.clear();
          lastSentDirRef.current = { dx: 0, dz: 0 };
          socket.emit('drop:pickup', { dropId });
        },
        onInteractNpc: (npcId: NpcId) => {
          pressedKeysRef.current.clear();
          lastSentDirRef.current = { dx: 0, dz: 0 };
          const npc = NPCS[npcId];
          if (engine.getNearbyNpcId() === npcId) {
            soundEngine.play('pickup');
            setStatusModalOpen(false);
            setInventoryOpen(false);
            setSkillTreeOpen(false);
            setJobAdvanceOpen(false);
            setRiftModalOpen(false);
            setMarketOpen(false);
            setCraftingOpen(false);
            setBankOpen(false);
            if (npc.role === 'quest_master') {
              setActiveShopNpcId(null);
              setQuestOpen(true);
            } else if (npc.role === 'rift_warden') {
              setActiveShopNpcId(null);
              setQuestOpen(false);
              setRiftModalOpen(true);
            } else if (npc.role === 'marketplace') {
              setActiveShopNpcId(null);
              setQuestOpen(false);
              setMarketOpen(true);
            } else if (npc.role === 'artisan_crafter') {
              setActiveShopNpcId(null);
              setQuestOpen(false);
              setCraftingOpen(true);
            } else if (npc.role === 'banker') {
              setActiveShopNpcId(null);
              setQuestOpen(false);
              setBankOpen(true);
            } else {
              setQuestOpen(false);
              setActiveShopNpcId(npcId);
            }
          } else {
            socket.emit('move:to', { x: npc.x, z: npc.z + 2.0 });
            setNotice(`กำลังเดินไปหา ${npc.nameTh} — กด F หรือคลิกอีกครั้งเมื่อเข้าใกล้`);
          }
        },
        onGatherNode: (nodeId: string) => {
          pressedKeysRef.current.clear();
          lastSentDirRef.current = { dx: 0, dz: 0 };
          setSelectedMonsterId(null);
          soundEngine.unlock();
          socket.emit('gather:start', { nodeId });
        },
        onUsePortal: (portalId: WarpPortalId) => {
          soundEngine.unlock();
          const nearPortal = engineRef.current?.getNearbyPortalId();
          if (nearPortal === portalId) {
            void requestWithAck<{ mapId: MapId }>((ack) =>
              socket.emit('warp:use', { portalId }, ack),
            ).then((res) => {
              if (!res.ok) setNotice(res.error);
            });
          } else {
            const portal = WARP_PORTALS[portalId];
            socket.emit('move:to', { x: portal.x, z: portal.z });
            setNotice(`กำลังเดินเข้าประตูวาร์ปไปยัง ${portal.label} (${portal.labelTh})...`);
          }
        },
        onFpsUpdate: (nextFps: number) => {
          setFps(nextFps);
        },
        onProjectEntities: (
          projectedPlayers: readonly ProjectedPlayer[],
          projectedMonsters: readonly ProjectedMonster[],
          projectedDrops: readonly ProjectedDrop[],
          projectedNpcs: readonly ProjectedNpc[],
          projectedPortals: readonly ProjectedPortal[],
          projectedResources: readonly ProjectedResourceNode[],
        ) => {
          const pSig = projectedPlayers
            .map(
              (p) =>
                `${p.id}:${p.name}:${p.job}:${p.baseLevel}:${p.hp}/${p.maxHp}:${p.sp}/${p.maxSp}:${p.castingSkill ?? ''}:${p.partyId ?? ''}:${p.isGm ? '1' : '0'}`,
            )
            .join('|');
          if (pSig !== playerMetaKeyRef.current) {
            playerMetaKeyRef.current = pSig;
            setPlayersMeta(
              projectedPlayers.map((p) => ({
                id: p.id,
                name: p.name,
                job: p.job,
                baseLevel: p.baseLevel,
                hp: p.hp,
                maxHp: p.maxHp,
                sp: p.sp,
                maxSp: p.maxSp,
                castingSkill: p.castingSkill,
                partyId: p.partyId,
                isGm: p.isGm,
              })),
            );
          }

          const mSig = projectedMonsters
            .map((m) => `${m.id}:${m.mutation}:${m.resist}:${m.hp}/${m.maxHp}`)
            .join('|');
          if (mSig !== monsterMetaKeyRef.current) {
            monsterMetaKeyRef.current = mSig;
            setMonstersMeta(
              projectedMonsters.map((m) => ({
                id: m.id,
                monsterId: m.monsterId,
                mutation: m.mutation,
                resist: m.resist,
                hp: m.hp,
                maxHp: m.maxHp,
              })),
            );
          }

          const dSig = projectedDrops.map((d) => `${d.id}:${d.amount}`).join('|');
          if (dSig !== dropMetaKeyRef.current) {
            dropMetaKeyRef.current = dSig;
            setDropsMeta(
              projectedDrops.map((d) => ({
                id: d.id,
                kind: d.kind,
                itemId: d.itemId,
                amount: d.amount,
              })),
            );
          }

          const nSig = projectedNpcs.map((n) => n.id).join('|');
          if (nSig !== npcMetaKeyRef.current) {
            npcMetaKeyRef.current = nSig;
            setNpcsMeta(
              projectedNpcs.map((n) => ({
                id: n.id,
                name: n.name,
                nameTh: n.nameTh,
              })),
            );
          }

          const ptSig = projectedPortals.map((pt) => pt.id).join('|');
          if (ptSig !== portalMetaKeyRef.current) {
            portalMetaKeyRef.current = ptSig;
            setPortalsMeta(
              projectedPortals.map((pt) => ({
                id: pt.id,
                label: pt.label,
                labelTh: pt.labelTh,
                color: pt.color,
              })),
            );
          }

          const resSig = projectedResources.map((r) => `${r.id}:${r.depleted ? '1' : '0'}`).join('|');
          if (resSig !== resourceMetaKeyRef.current) {
            resourceMetaKeyRef.current = resSig;
            setResourcesMeta(
              projectedResources.map((r) => ({
                id: r.id,
                kind: r.kind,
                depleted: r.depleted,
              })),
            );
          }

          // Direct 60 FPS DOM transforms (never frame-by-frame React state).
          for (const p of projectedPlayers) {
            const node = playerNodesRef.current.get(p.id);
            if (!node) continue;
            node.style.display = p.visible ? 'flex' : 'none';
            if (p.visible) {
              node.style.transform = `translate3d(${p.screenX.toFixed(1)}px, ${p.screenY.toFixed(1)}px, 0) translate(-50%, -100%)`;
            }
          }
          for (const m of projectedMonsters) {
            const node = monsterNodesRef.current.get(m.id);
            if (!node) continue;
            node.style.display = m.visible ? 'flex' : 'none';
            if (m.visible) {
              node.style.transform = `translate3d(${m.screenX.toFixed(1)}px, ${m.screenY.toFixed(1)}px, 0) translate(-50%, -100%)`;
            }
          }
          for (const d of projectedDrops) {
            const node = dropNodesRef.current.get(d.id);
            if (!node) continue;
            node.style.display = d.visible ? 'flex' : 'none';
            if (d.visible) {
              node.style.transform = `translate3d(${d.screenX.toFixed(1)}px, ${d.screenY.toFixed(1)}px, 0) translate(-50%, -100%)`;
            }
          }
          for (const n of projectedNpcs) {
            const node = npcNodesRef.current.get(n.id);
            if (!node) continue;
            node.style.display = n.visible ? 'flex' : 'none';
            if (n.visible) {
              node.style.transform = `translate3d(${n.screenX.toFixed(1)}px, ${n.screenY.toFixed(1)}px, 0) translate(-50%, -100%)`;
            }
          }
          for (const pt of projectedPortals) {
            const node = portalNodesRef.current.get(pt.id);
            if (!node) continue;
            node.style.display = pt.visible ? 'flex' : 'none';
            if (pt.visible) {
              node.style.transform = `translate3d(${pt.screenX.toFixed(1)}px, ${pt.screenY.toFixed(1)}px, 0) translate(-50%, -100%)`;
            }
          }
          for (const res of projectedResources) {
            const node = resourceNodesRef.current.get(res.id);
            if (!node) continue;
            node.style.display = res.visible && !res.depleted ? 'flex' : 'none';
            if (res.visible && !res.depleted) {
              node.style.transform = `translate3d(${res.screenX.toFixed(1)}px, ${res.screenY.toFixed(1)}px, 0) translate(-50%, -100%)`;
            }
          }
        },
      }, selfState.mapId);
    } catch (err: unknown) {
      setWebglError(err instanceof Error ? err.message : 'ไม่สามารถเริ่มต้น WebGL ได้');
      return;
    }

    engineRef.current = engine;
    engine.applyGraphicsSettings(settingsRef.current.graphics);
    if (initialSnapshotRef.current) {
      engine.pushSnapshot(initialSnapshotRef.current);
      setFieldState(initialSnapshotRef.current.field);
    }

    return () => {
      engine.dispose();
      if (engineRef.current === engine) engineRef.current = null;
    };
  }, [selfState.characterId, socket]);

  useEffect(() => {
    engineRef.current?.setDayNightMode(dayNight);
  }, [dayNight]);

  // Socket subscriptions
  useEffect(() => {
    const handleSnapshot = (snapshot: WorldSnapshot): void => {
      serverClockOffsetRef.current = snapshot.serverTime - Date.now();
      if (snapshot.mapId !== lastMapIdRef.current) {
        lastMapIdRef.current = snapshot.mapId;
        soundEngine.play('warp');
        setSelectedMonsterId(null);
        setActiveShopNpcId(null);
        const destMap = MAPS[snapshot.mapId];
        setNotice(
          destMap.safeZone
            ? `🛡️ เข้าสู่ ${destMap.name} (${destMap.nameTh ?? 'เขตเมืองปลอดภัย'}) — มอนสเตอร์ไม่สามารถเข้ามาในเมืองได้!`
            : `🌀 วาร์ปเข้าสู่ ${destMap.name} (${destMap.nameTh ?? 'พื้นที่นอกเมือง'}) แล้ว!`,
        );
      }
      engineRef.current?.pushSnapshot(snapshot);
      latestSnapshotRef.current = snapshot;
      const selfSnap = snapshot.players.find((p) => p.id === selfState.characterId);
      if (selfSnap) {
        selfPosRef.current = { x: selfSnap.x, z: selfSnap.z };
      }
      const nextStalls = snapshot.stalls ?? [];
      const nextStallSig = nextStalls
        .map((s) => `${s.ownerId}:${s.title}:${s.itemCount}:${s.minPrice}`)
        .join('|');
      if (nextStallSig !== stallsSigRef.current) {
        stallsSigRef.current = nextStallSig;
        setMapStalls(nextStalls);
      }
      setOnlineInMap(snapshot.players.length);
      setRiftStatus(snapshot.rift ?? null);

      // Trigger warning SFX once for each newly spawned Boss AoE telegraph
      const currentTelegraphs = snapshot.telegraphs ?? [];
      const activeIds = new Set<string>();
      for (const t of currentTelegraphs) {
        activeIds.add(t.id);
        if (!seenTelegraphIdsRef.current.has(t.id)) {
          seenTelegraphIdsRef.current.add(t.id);
          soundEngine.play('bossWarn');
          setNotice(`⚠️ บอสกำลังร่าย ${t.skillName} (${t.skillNameTh}) — รีบวิ่งออกจากวงแดง!`);
        }
      }
      for (const prevId of seenTelegraphIdsRef.current) {
        if (!activeIds.has(prevId)) seenTelegraphIdsRef.current.delete(prevId);
      }

      setFieldState((prev) =>
        prev &&
        prev.current === snapshot.field.current &&
        prev.nextShiftAt === snapshot.field.nextShiftAt
          ? prev
          : snapshot.field,
      );
    };

    const handleDamage = (event: DamageEvent): void => {
      const engine = engineRef.current;
      if (!engine) return;

      const involvesSelf =
        event.sourceId === selfState.characterId || event.targetId === selfState.characterId;
      if (involvesSelf) {
        if (event.miss) soundEngine.play('miss');
        else if (event.heal) soundEngine.play('heal');
        else if (event.crit) soundEngine.play('crit');
        else soundEngine.play('hit');
      }

      if (!event.miss) {
        engine.triggerHitFlash(
          event.targetId,
          event.heal ? 'heal' : event.crit ? 'crit' : 'damage',
        );
        if (event.crit && involvesSelf) {
          engine.triggerScreenShake(0.14, 115);
        }
      }

      if (event.skillId !== null) {
        const vfxKey = `${event.sourceId}:${event.skillId}`;
        const nowMs = performance.now();
        const skillDef = SKILLS[event.skillId];
        const minGapMs = skillDef.aoeRadius ? 120 : 25;
        const prevMs = lastSkillVfxAtRef.current.get(vfxKey) ?? 0;
        if (nowMs - prevMs >= minGapMs) {
          lastSkillVfxAtRef.current.set(vfxKey, nowMs);
          engine.triggerSkillVfx(event.skillId, event.sourceId, event.x, event.z);
        } else if (!event.miss) {
          engine.triggerHitSpark(event.x, event.z, event.crit);
        }
      } else if (!event.miss && !event.heal) {
        engine.triggerHitSpark(event.x, event.z, event.crit);
      }

      const pt = engine.projectWorldPoint(event.x, 1.55, event.z);
      if (!pt.visible) return;

      damageSeqRef.current += 1;
      const id = damageSeqRef.current;
      const jitterX = ((id % 5) - 2) * 8;

      let text: string;
      let style: FloatingDamage['style'];
      if (event.miss) {
        text = 'MISS';
        style = 'miss';
      } else if (event.heal) {
        text = `+${event.amount}`;
        style = 'heal';
      } else if (event.targetKind === 'player') {
        text = `-${event.amount}`;
        style = 'incoming';
      } else if (event.crit) {
        text = `${event.amount}!`;
        style = 'crit';
      } else {
        text = `${event.amount}`;
        style = 'normal';
      }

      setFloatingDamages((prev) => [
        ...prev.slice(-24),
        { id, text, screenX: pt.screenX + jitterX, screenY: pt.screenY, style },
      ]);

      window.setTimeout(() => {
        setFloatingDamages((prev) => prev.filter((item) => item.id !== id));
      }, DAMAGE_LIFETIME_MS);
    };

    const handleCastStart = (event: CastEvent): void => {
      engineRef.current?.startCastVfx(event.casterId, event.skillId, event.durationMs);
      if (event.casterId === selfState.characterId) {
        soundEngine.play('castStart');
        setLocalCast({
          skillId: event.skillId,
          startedAt: Date.now(),
          durationMs: event.durationMs,
        });
      }
    };

    const handleCastCancel = (payload: { casterId: string }): void => {
      engineRef.current?.cancelCastVfx(payload.casterId);
      if (payload.casterId === selfState.characterId) setLocalCast(null);
    };

    const handleGatherStart = (event: GatherProgressEvent): void => {
      soundEngine.play('castStart');
      setLocalGather({
        kind: event.kind,
        startedAt: Date.now(),
        durationMs: event.durationMs,
      });
    };

    const handleGatherCancel = (): void => {
      setLocalGather(null);
    };

    const handleLevelUp = (event: LevelUpEvent): void => {
      engineRef.current?.triggerLevelUpPillar(event.x, event.z, event.kind);
      if (event.characterId === selfState.characterId) {
        soundEngine.play('levelUp');
        setLevelUpBanner({ kind: event.kind, level: event.level });
      }
    };

    const handleFieldShift = (nextField: FieldState): void => {
      soundEngine.play('fieldShift');
      setFieldState(nextField);
      engineRef.current?.setFieldEvent(nextField.current);
      setShiftAnnouncement(nextField.current);
    };

    const handleAnnounce = (announcement: WorldAnnouncement): void => {
      if (announcement.kind === 'legendary_affix') {
        soundEngine.play('legendary');
      } else if (announcement.kind === 'boss_defeat') {
        soundEngine.play('levelUp');
      } else {
        soundEngine.play('fieldShift');
      }
      setWorldAnnouncement(announcement);
      setChatHistory((prev) => [
        ...prev.slice(-(MAX_CHAT_HISTORY - 1)),
        {
          id: `sys_${announcement.id}`,
          senderId: 'system',
          senderName: announcement.kind === 'legendary_affix' ? '🌟 LEGENDARY' : '📢 SYSTEM',
          text: announcement.message,
          sentAt: announcement.sentAt,
        },
      ]);
    };

    const handleBossAoeDetonate = (event: BossAoeDetonateEvent): void => {
      engineRef.current?.triggerBossAoeExplosion(event.x, event.z, event.radius);
      soundEngine.play('bossSlam');
    };

    const handlePartyUpdate = (nextParty: PartyState | null): void => {
      setPartyState(nextParty);
    };

    const handlePartyInvite = (invite: PartyInviteEvent): void => {
      soundEngine.play('pickup');
      setPendingPartyInvite(invite);
    };

    const handleTradeInvite = (invite: TradeInviteEvent): void => {
      soundEngine.play('pickup');
      setPendingTradeInvite(invite);
    };

    const handleTradeUpdate = (session: TradeSessionState): void => {
      setPendingTradeInvite(null);
      setTradePickerOpen(false);
      setTradeSession(session);
    };

    const handleTradeClosed = (event: TradeClosedEvent): void => {
      setTradeSession(null);
      if (event.reason === 'completed') soundEngine.play('levelUp');
      setNotice(event.message);
    };

    const handleStallUpdate = (stall: PlayerStallDetail | null): void => {
      setMyStall(stall);
    };

    const handleRiftResult = (result: RiftCompletionEvent): void => {
      soundEngine.play(result.cleared ? 'legendary' : 'bossWarn');
      setRiftResult(result);
    };

    const handleChat = (message: ChatMessage): void => {
      setChatHistory((prev) => [...prev.slice(-(MAX_CHAT_HISTORY - 1)), message]);
      setActiveBubbles((prev) => ({
        ...prev,
        [message.senderId]: {
          id: message.id,
          text: message.text,
          expiresAt: Date.now() + CHAT_BUBBLE_DURATION_MS,
        },
      }));
    };

    const handleNotice = (payload: { message: string }): void => {
      if (payload.message.startsWith('ได้รับ +') || payload.message.startsWith('เก็บไอเทม:')) {
        soundEngine.play('pickup');
      }
      setNotice(payload.message);
    };

    socket.on('world:snapshot', handleSnapshot);
    socket.on('combat:damage', handleDamage);
    socket.on('cast:start', handleCastStart);
    socket.on('cast:cancel', handleCastCancel);
    socket.on('gather:start', handleGatherStart);
    socket.on('gather:cancel', handleGatherCancel);
    socket.on('level:up', handleLevelUp);
    socket.on('field:shift', handleFieldShift);
    socket.on('world:announce', handleAnnounce);
    socket.on('boss:aoe_detonate', handleBossAoeDetonate);
    socket.on('party:update', handlePartyUpdate);
    socket.on('party:invite', handlePartyInvite);
    socket.on('trade:invite', handleTradeInvite);
    socket.on('trade:update', handleTradeUpdate);
    socket.on('trade:closed', handleTradeClosed);
    socket.on('stall:update', handleStallUpdate);
    socket.on('rift:result', handleRiftResult);
    socket.on('chat:message', handleChat);
    socket.on('error:notice', handleNotice);

    return () => {
      socket.off('world:snapshot', handleSnapshot);
      socket.off('combat:damage', handleDamage);
      socket.off('cast:start', handleCastStart);
      socket.off('cast:cancel', handleCastCancel);
      socket.off('gather:start', handleGatherStart);
      socket.off('gather:cancel', handleGatherCancel);
      socket.off('level:up', handleLevelUp);
      socket.off('field:shift', handleFieldShift);
      socket.off('world:announce', handleAnnounce);
      socket.off('boss:aoe_detonate', handleBossAoeDetonate);
      socket.off('party:update', handlePartyUpdate);
      socket.off('party:invite', handlePartyInvite);
      socket.off('trade:invite', handleTradeInvite);
      socket.off('trade:update', handleTradeUpdate);
      socket.off('trade:closed', handleTradeClosed);
      socket.off('stall:update', handleStallUpdate);
      socket.off('rift:result', handleRiftResult);
      socket.off('chat:message', handleChat);
      socket.off('error:notice', handleNotice);
    };
  }, [socket, selfState.characterId]);

  // 10Hz UI ticker (also refreshes Minimap cleanly at 5Hz without 60fps React spam)
  useEffect(() => {
    const timer = window.setInterval(() => {
      const now = Date.now();
      setNowTick(now);
      setLocalCast((prev) => (prev && now < prev.startedAt + prev.durationMs ? prev : null));
      setLocalGather((prev) => (prev && now < prev.startedAt + prev.durationMs ? prev : null));
      setPendingPartyInvite((prev) =>
        prev && now + serverClockOffsetRef.current < prev.expiresAt ? prev : null,
      );
      setPendingTradeInvite((prev) =>
        prev && now + serverClockOffsetRef.current < prev.expiresAt ? prev : null,
      );
      minimapCounterRef.current = (minimapCounterRef.current + 1) % 2;
      if (minimapCounterRef.current === 0 && latestSnapshotRef.current) {
        const snap = latestSnapshotRef.current;
        const selfPartyId =
          snap.players.find((p) => p.id === selfState.characterId)?.partyId ?? null;
        setMinimapData({
          mapId: snap.mapId,
          selfPos: { ...selfPosRef.current },
          players: snap.players.map((p) => ({
            id: p.id,
            name: p.name,
            x: p.x,
            z: p.z,
            isSelf: p.id === selfState.characterId,
            isParty:
              p.id !== selfState.characterId &&
              selfPartyId !== null &&
              p.partyId === selfPartyId,
          })),
          monsters: snap.monsters.map((m) => ({
            id: m.id,
            monsterId: m.monsterId,
            x: m.x,
            z: m.z,
          })),
          stalls: snap.stalls ?? [],
        });
      }
      setActiveBubbles((prev) => {
        let changed = false;
        const next: Record<string, ActiveBubble> = {};
        for (const [senderId, bubble] of Object.entries(prev)) {
          if (bubble.expiresAt > now) next[senderId] = bubble;
          else changed = true;
        }
        return changed ? next : prev;
      });
    }, 100);
    return () => window.clearInterval(timer);
  }, []);

  useEffect(() => {
    if (!shiftAnnouncement) return;
    const t = window.setTimeout(() => setShiftAnnouncement(null), 4_500);
    return () => window.clearTimeout(t);
  }, [shiftAnnouncement]);

  useEffect(() => {
    if (!worldAnnouncement) return;
    const duration = worldAnnouncement.kind === 'legendary_affix' ? 6_500 : 5_000;
    const t = window.setTimeout(() => setWorldAnnouncement(null), duration);
    return () => window.clearTimeout(t);
  }, [worldAnnouncement]);

  useEffect(() => {
    if (!levelUpBanner) return;
    const t = window.setTimeout(() => setLevelUpBanner(null), 3_200);
    return () => window.clearTimeout(t);
  }, [levelUpBanner]);

  useEffect(() => {
    if (!notice) return;
    const t = window.setTimeout(() => setNotice(null), 3_000);
    return () => window.clearTimeout(t);
  }, [notice]);

  // Keyboard shortcuts
  useEffect(() => {
    const isMovementKey = (code: string): boolean =>
      code === 'KeyW' ||
      code === 'KeyA' ||
      code === 'KeyS' ||
      code === 'KeyD' ||
      code === 'ArrowUp' ||
      code === 'ArrowDown' ||
      code === 'ArrowLeft' ||
      code === 'ArrowRight';

    const isTyping = (target: EventTarget | null): boolean => {
      if (!(target instanceof HTMLElement)) return false;
      return target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.isContentEditable;
    };

    const handleKeyDown = (event: KeyboardEvent): void => {
      soundEngine.unlock();
      if (isTyping(event.target)) {
        if (event.key === 'Escape') chatInputRef.current?.blur();
        return;
      }

      if (event.code === 'KeyM') {
        event.preventDefault();
        if (worldMapOpen) {
          setWorldMapOpen(false);
        } else {
          openWorldMap();
        }
        return;
      }

      if (event.code === 'KeyN') {
        event.preventDefault();
        toggleMute();
        return;
      }

      if (event.code === 'KeyT') {
        event.preventDefault();
        if (tradeSession) return;
        if (tradePickerOpen) setTradePickerOpen(false);
        else openTradePicker();
        return;
      }

      if (event.code === 'KeyB') {
        event.preventDefault();
        if (stallModalOpen) setStallModalOpen(false);
        else openStallModal(null);
        return;
      }

      if (event.code === 'KeyR') {
        event.preventDefault();
        handleToggleMount();
        return;
      }

      if (event.code === 'F9') {
        event.preventDefault();
        updateUiSettings({ hudVisible: !settingsRef.current.ui.hudVisible });
        return;
      }

      if (event.code === 'KeyO') {
        event.preventDefault();
        stopKeyboardMovement();
        const nextOpen = !settingsOpen;
        closeAllModals();
        setSettingsOpen(nextOpen);
        return;
      }

      if (event.code === 'KeyC') {
        event.preventDefault();
        stopKeyboardMovement();
        const nextOpen = !statusModalOpen;
        closeAllModals();
        setStatusModalOpen(nextOpen);
        return;
      }

      if (event.code === 'KeyK') {
        event.preventDefault();
        stopKeyboardMovement();
        const nextOpen = !skillTreeOpen;
        closeAllModals();
        setSkillTreeOpen(nextOpen);
        return;
      }

      if (event.code === 'KeyJ') {
        event.preventDefault();
        stopKeyboardMovement();
        const nextOpen = !jobAdvanceOpen;
        closeAllModals();
        setJobAdvanceOpen(nextOpen);
        return;
      }

      if (event.code === 'KeyQ') {
        event.preventDefault();
        stopKeyboardMovement();
        const nextOpen = !questOpen;
        closeAllModals();
        setQuestOpen(nextOpen);
        return;
      }

      if (event.code === 'KeyI') {
        event.preventDefault();
        stopKeyboardMovement();
        const nextOpen = !inventoryOpen;
        closeAllModals();
        setInventoryOpen(nextOpen);
        return;
      }

      if (event.code === 'KeyP') {
        event.preventDefault();
        if (!settingsRef.current.ui.hudVisible || !settingsRef.current.ui.partyPanel) {
          updateUiSettings({ hudVisible: true, partyPanel: true });
        } else {
          setPartyPickerOpen((prev) => !prev);
        }
        return;
      }

      if (event.code === 'KeyF') {
        event.preventDefault();
        if (activeShopNpcId !== null) {
          setActiveShopNpcId(null);
          return;
        }
        const nearNpc = engineRef.current?.getNearbyNpcId();
        if (nearNpc) {
          stopKeyboardMovement();
          soundEngine.play('pickup');
          closeAllModals();
          if (NPCS[nearNpc].role === 'quest_master') {
            setQuestOpen(true);
          } else if (NPCS[nearNpc].role === 'rift_warden') {
            setRiftModalOpen(true);
          } else if (NPCS[nearNpc].role === 'marketplace') {
            setMarketOpen(true);
          } else if (NPCS[nearNpc].role === 'artisan_crafter') {
            setCraftingOpen(true);
          } else if (NPCS[nearNpc].role === 'banker') {
            setBankOpen(true);
          } else {
            setActiveShopNpcId(nearNpc);
          }
          return;
        }
        const nearPortal = engineRef.current?.getNearbyPortalId();
        if (nearPortal) {
          stopKeyboardMovement();
          void requestWithAck<{ mapId: MapId }>((ack) =>
            socket.emit('warp:use', { portalId: nearPortal }, ack),
          ).then((res) => {
            if (!res.ok) setNotice(res.error);
          });
          return;
        }
        setNotice('กรุณาเดินเข้าใกล้ NPC ร้านค้า/กิลด์เควส หรือประตูวาร์ปก่อนกด F');
        return;
      }

      if (event.key === 'Escape') {
        if (
          statusModalOpen ||
          inventoryOpen ||
          activeShopNpcId !== null ||
          skillTreeOpen ||
          questOpen ||
          jobAdvanceOpen ||
          riftModalOpen ||
          marketOpen ||
          craftingOpen ||
          bankOpen ||
          settingsOpen ||
          worldMapOpen ||
          tradePickerOpen ||
          stallModalOpen
        ) {
          closeAllModals();
          return;
        }
        setSelectedMonsterId(null);
        engineRef.current?.setSelectedMonster(null);
        socket.emit('attack:stop');
        return;
      }

      if (
        statusModalOpen ||
        inventoryOpen ||
        activeShopNpcId !== null ||
        skillTreeOpen ||
        questOpen ||
        jobAdvanceOpen ||
        riftModalOpen ||
        marketOpen ||
        craftingOpen ||
        bankOpen ||
        settingsOpen ||
        worldMapOpen ||
        tradePickerOpen ||
        stallModalOpen ||
        tradeSession !== null
      )
        return;

      if (event.code === 'KeyE') {
        event.preventDefault();
        const nearestDrop = engineRef.current?.getNearestDropId();
        if (nearestDrop) socket.emit('drop:pickup', { dropId: nearestDrop });
        return;
      }

      if (event.key === 'Enter') {
        event.preventDefault();
        stopKeyboardMovement();
        if (!settingsRef.current.ui.hudVisible || !settingsRef.current.ui.chatBox) {
          updateUiSettings({ hudVisible: true, chatBox: true });
          window.setTimeout(() => chatInputRef.current?.focus(), 30);
        } else {
          chatInputRef.current?.focus();
        }
        return;
      }

      if (event.key >= '1' && event.key <= '9') {
        const slot = selfState.hotbar[Number.parseInt(event.key, 10) - 1] ?? null;
        if (slot) {
          event.preventDefault();
          triggerHotbarSlot(slot);
        }
        return;
      }

      if (isMovementKey(event.code)) {
        event.preventDefault();
        if (!pressedKeysRef.current.has(event.code)) {
          pressedKeysRef.current.add(event.code);
          emitMoveDir(computeDirFromKeys(pressedKeysRef.current));
        }
      }
    };

    const handleKeyUp = (event: KeyboardEvent): void => {
      if (isMovementKey(event.code) && pressedKeysRef.current.has(event.code)) {
        pressedKeysRef.current.delete(event.code);
        emitMoveDir(computeDirFromKeys(pressedKeysRef.current));
      }
    };

    const handleUnlock = (): void => soundEngine.unlock();

    window.addEventListener('pointerdown', handleUnlock, { passive: true });
    window.addEventListener('keydown', handleKeyDown);
    window.addEventListener('keyup', handleKeyUp);
    window.addEventListener('blur', stopKeyboardMovement);

    return () => {
      window.removeEventListener('pointerdown', handleUnlock);
      window.removeEventListener('keydown', handleKeyDown);
      window.removeEventListener('keyup', handleKeyUp);
      window.removeEventListener('blur', stopKeyboardMovement);
      stopKeyboardMovement();
    };
  }, [
    emitMoveDir,
    stopKeyboardMovement,
    socket,
    selfState.hotbar,
    triggerHotbarSlot,
    statusModalOpen,
    inventoryOpen,
    activeShopNpcId,
    skillTreeOpen,
    questOpen,
    jobAdvanceOpen,
    riftModalOpen,
    marketOpen,
    craftingOpen,
    bankOpen,
    settingsOpen,
    worldMapOpen,
    tradePickerOpen,
    stallModalOpen,
    tradeSession,
    openWorldMap,
    openTradePicker,
    openStallModal,
    closeAllModals,
    handleToggleMount,
    toggleMute,
    updateUiSettings,
  ]);

  const approxServerNow = nowTick + serverClockOffsetRef.current;
  const selectedMonster = selectedMonsterId
    ? monstersMeta.find((m) => m.id === selectedMonsterId) ?? null
    : null;
  const hiddenPanels = HIDDEN_PANEL_CHIPS.filter((chip) => !settings.ui[chip.key]);

  const uiFxTier = resolveUiFxTier(settings.graphics);
  const uiFieldEvent =
    MAPS[selfState.mapId].safeZone || fieldState === null ? 'normal' : fieldState.current;

  return (
    <div
      data-time={dayNight}
      data-field-event={uiFieldEvent}
      data-ui-fx={uiFxTier}
      className="relative h-screen w-screen overflow-hidden bg-[#070611] select-none font-thai"
    >
      {/* Three.js HD-2D Viewport */}
      <div ref={viewportRef} className="absolute inset-0 h-full w-full cursor-crosshair" />

      {webglError && (
        <div className="absolute inset-0 z-50 flex items-center justify-center bg-slate-950/90 p-6">
          <div className="max-w-md rounded-2xl border border-rose-500/40 bg-slate-900 p-6 text-center">
            <h2 className="text-lg font-black text-rose-300">ไม่สามารถเปิดฉาก 3D WebGL ได้</h2>
            <p className="mt-2 text-sm text-slate-300">{webglError}</p>
          </div>
        </div>
      )}

      {/* Floating 3D-Projected Overlays */}
      <div className="pointer-events-none absolute inset-0 z-10 overflow-hidden">
        {settings.graphics.showNameplates && playersMeta.map((player) => {
          const bubble = activeBubbles[player.id];
          const isSelf = player.id === selfState.characterId;
          const isTeammate =
            !isSelf && partyState !== null && player.partyId === partyState.id;
          const pHpPct = Math.min(100, Math.round((player.hp / Math.max(1, player.maxHp)) * 100));
          return (
            <div
              key={player.id}
              ref={(el) => {
                if (el) playerNodesRef.current.set(player.id, el);
                else playerNodesRef.current.delete(player.id);
              }}
              style={{ display: 'none' }}
              className="absolute top-0 left-0 flex-col items-center gap-1 will-change-transform"
            >
              {(() => {
                const stall = mapStalls.find((s) => s.ownerId === player.id);
                if (!stall) return null;
                return (
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      soundEngine.play('pickup');
                      openStallModal(isSelf ? null : stall.ownerId);
                    }}
                    className="pointer-events-auto rounded-lg border-2 border-amber-300 bg-gradient-to-r from-amber-950/95 via-slate-950/95 to-emerald-950/95 px-2.5 py-0.5 text-[11px] font-black text-amber-200 shadow-[0_0_18px_rgba(251,191,36,0.55)] hover:scale-105 transition cursor-pointer whitespace-nowrap"
                  >
                    🏪 {stall.title}{' '}
                    <span className="text-emerald-300 font-mono text-[10px]">
                      ({stall.itemCount})
                    </span>
                  </button>
                );
              })()}
              {bubble && (
                <div className="relative max-w-[220px] rounded-xl border border-white/25 bg-slate-950/90 px-3 py-1.5 text-center text-xs font-medium text-white shadow-[0_4px_18px_rgba(0,0,0,0.65)] break-words">
                  {bubble.text}
                  <span className="absolute -bottom-1.5 left-1/2 h-2.5 w-2.5 -translate-x-1/2 rotate-45 border-r border-b border-white/25 bg-slate-950/90" />
                </div>
              )}
              {player.castingSkill && (
                <div className="rounded-md border border-fuchsia-400/70 bg-fuchsia-950/90 px-2 py-0.5 text-[10px] font-bold text-fuchsia-200 animate-pulse whitespace-nowrap">
                  ร่าย {SKILLS[player.castingSkill].name}...
                </div>
              )}
              <div
                className={`rounded-md border px-2 py-0.5 text-[11px] font-bold whitespace-nowrap shadow ${
                  isSelf
                    ? 'border-amber-300/60 bg-slate-950/85 text-amber-200'
                    : isTeammate
                      ? 'border-emerald-400/75 bg-emerald-950/85 text-emerald-200'
                      : 'border-cyan-400/40 bg-slate-950/80 text-cyan-100'
                }`}
              >
                {player.isGm && (
                  <span className="rounded bg-amber-400 px-1 py-0.2 text-[9px] font-black text-slate-950 mr-1">
                    GM
                  </span>
                )}
                {isTeammate && <span className="text-[9px] text-emerald-300 mr-1">[Party]</span>}
                <span className="text-[10px] text-slate-400 mr-1">LV.{player.baseLevel}</span>
                {player.name}
              </div>
              <div className="h-1 w-14 rounded-full bg-slate-900/90 overflow-hidden border border-black/50">
                <div className="h-full bg-emerald-400" style={{ width: `${pHpPct}%` }} />
              </div>
            </div>
          );
        })}

        {settings.graphics.showNameplates && monstersMeta.map((monster) => {
          const def = MONSTERS[monster.monsterId];
          const mHpPct = Math.min(100, Math.round((monster.hp / Math.max(1, monster.maxHp)) * 100));
          const isWorldBoss = def.tier === 'boss';
          const isMiniBoss = def.tier === 'miniboss';
          const isBoss = isWorldBoss || isMiniBoss;
          const isTargeted = monster.id === selectedMonsterId;
          return (
            <div
              key={monster.id}
              ref={(el) => {
                if (el) monsterNodesRef.current.set(monster.id, el);
                else monsterNodesRef.current.delete(monster.id);
              }}
              style={{ display: 'none' }}
              className="absolute top-0 left-0 flex-col items-center gap-0.5 will-change-transform"
            >
              <div className="flex items-center gap-1 whitespace-nowrap">
                {isWorldBoss && (
                  <span className="rounded bg-gradient-to-r from-rose-600 to-amber-500 px-1.5 py-0.2 text-[9px] font-black uppercase tracking-wider text-white shadow">
                    🔥 WORLD BOSS
                  </span>
                )}
                {isMiniBoss && (
                  <span className="rounded bg-amber-400/90 px-1.5 py-0.2 text-[9px] font-black uppercase tracking-wider text-slate-950 shadow">
                    👑 MINI-BOSS
                  </span>
                )}
                {monster.mutation !== 'none' && (
                  <span
                    className={`rounded px-1.5 py-0.2 text-[9px] font-black uppercase tracking-wider shadow ${
                      MUTATION_BADGE_CLASS[monster.mutation]
                    }`}
                  >
                    {MUTATIONS[monster.mutation].name}
                  </span>
                )}
                {monster.resist !== 'none' && (
                  <span className="rounded bg-purple-950/90 border border-fuchsia-400/60 px-1 py-0.2 text-[9px] font-bold text-fuchsia-200">
                    {monster.resist === 'physical' ? 'ต้านกายภาพ 50%' : 'ต้านเวท 50%'}
                  </span>
                )}
              </div>
              <div
                className={`rounded px-1.5 py-0.2 text-[10px] font-bold whitespace-nowrap shadow ${
                  isTargeted
                    ? 'bg-rose-950/90 text-rose-200 border border-rose-400/70'
                    : isWorldBoss
                      ? 'bg-gradient-to-r from-rose-950/95 to-fuchsia-950/95 text-amber-200 border border-rose-400/80'
                      : isMiniBoss
                        ? 'bg-amber-950/85 text-amber-200 border border-amber-400/50'
                        : 'bg-slate-950/75 text-slate-200'
                }`}
              >
                {isWorldBoss ? '🔥 ' : isMiniBoss ? '👑 ' : ''}
                {def.name} <span className="text-slate-400">LV.{def.level}</span>
              </div>
              <div
                className={`${isWorldBoss ? 'w-28 h-2.5' : isMiniBoss ? 'w-24 h-2' : 'w-14 h-1.5'} rounded-full bg-slate-950/90 overflow-hidden border border-black/60`}
              >
                <div
                  className={`h-full transition-all duration-100 ${
                    isWorldBoss
                      ? 'bg-gradient-to-r from-rose-500 via-fuchsia-500 to-amber-400'
                      : isBoss
                        ? 'bg-amber-400'
                        : 'bg-rose-500'
                  }`}
                  style={{ width: `${mHpPct}%` }}
                />
              </div>
            </div>
          );
        })}

        {dropsMeta.map((drop) => {
          const isDice = drop.itemId === 'chaos_dice';
          const isGold = drop.kind === 'gold';
          const label = isGold
            ? `+${drop.amount.toLocaleString()} G`
            : drop.itemId
              ? `${ITEMS[drop.itemId].name}${drop.amount > 1 ? ` ×${drop.amount}` : ''}`
              : 'Item';
          return (
            <div
              key={drop.id}
              ref={(el) => {
                if (el) dropNodesRef.current.set(drop.id, el);
                else dropNodesRef.current.delete(drop.id);
              }}
              style={{ display: 'none' }}
              className="absolute top-0 left-0 flex-col items-center will-change-transform"
            >
              <div
                className={`rounded-md border px-2 py-0.5 text-[10px] font-black whitespace-nowrap shadow ${
                  isDice
                    ? 'border-fuchsia-400 bg-fuchsia-950/90 text-fuchsia-200'
                    : isGold
                      ? 'border-amber-400/80 bg-amber-950/90 text-amber-200'
                      : 'border-cyan-400/60 bg-slate-950/85 text-cyan-100'
                }`}
              >
                {isDice ? '🎲 ' : isGold ? '🪙 ' : '📦 '}
                {label}
              </div>
            </div>
          );
        })}

        {settings.graphics.showNameplates && npcsMeta.map((npc) => {
          const def = NPCS[npc.id];
          const icon =
            def.role === 'potion_shop'
              ? '🧪'
              : def.role === 'weapon_shop'
                ? '⚔️'
                : def.role === 'armor_shop'
                  ? '🛡️'
                  : def.role === 'blacksmith'
                    ? '⚒️'
                    : def.role === 'quest_master'
                      ? '📜'
                      : def.role === 'rift_warden'
                        ? '🌀'
                        : def.role === 'marketplace'
                          ? '⚖️'
                          : def.role === 'artisan_crafter'
                            ? '🔨'
                            : def.role === 'banker'
                              ? '🏦'
                              : '🏪';
          const badgeClass =
            def.role === 'quest_master'
              ? 'border-amber-300 bg-amber-950/90 text-amber-200 shadow-[0_0_16px_rgba(251,191,36,0.45)]'
              : def.role === 'rift_warden'
                ? 'border-fuchsia-400 bg-fuchsia-950/90 text-fuchsia-200 shadow-[0_0_18px_rgba(217,70,239,0.5)]'
                : def.role === 'marketplace'
                  ? 'border-amber-400 bg-amber-950/90 text-amber-200 shadow-[0_0_16px_rgba(251,191,36,0.45)]'
                  : def.role === 'artisan_crafter'
                    ? 'border-emerald-400 bg-emerald-950/90 text-emerald-200 shadow-[0_0_16px_rgba(52,211,153,0.4)]'
                    : def.role === 'banker'
                      ? 'border-sky-400 bg-sky-950/90 text-sky-200 shadow-[0_0_16px_rgba(56,189,248,0.4)]'
                      : def.role === 'potion_shop'
                ? 'border-emerald-400/80 bg-emerald-950/90 text-emerald-200'
                : def.role === 'weapon_shop'
                  ? 'border-rose-400/80 bg-rose-950/90 text-rose-200'
                  : def.role === 'armor_shop'
                    ? 'border-violet-400/80 bg-violet-950/90 text-violet-200'
                    : 'border-amber-300/80 bg-slate-950/90 text-amber-200';
          return (
            <div
              key={npc.id}
              ref={(el) => {
                if (el) npcNodesRef.current.set(npc.id, el);
                else npcNodesRef.current.delete(npc.id);
              }}
              style={{ display: 'none' }}
              className="absolute top-0 left-0 flex-col items-center gap-0.5 will-change-transform"
            >
              <div className={`rounded-md border px-2.5 py-0.5 text-[11px] font-black whitespace-nowrap ${badgeClass}`}>
                {icon} {npc.nameTh} <span className="text-amber-300/90 font-mono">[คลิก / F]</span>
              </div>
            </div>
          );
        })}

        {settings.graphics.showNameplates && portalsMeta.map((portal) => (
          <div
            key={portal.id}
            ref={(el) => {
              if (el) portalNodesRef.current.set(portal.id, el);
              else portalNodesRef.current.delete(portal.id);
            }}
            style={{ display: 'none' }}
            className="absolute top-0 left-0 flex-col items-center gap-0.5 will-change-transform"
          >
            <div
              className="rounded-xl border bg-slate-950/90 px-3 py-1 text-[11px] font-black text-white whitespace-nowrap shadow-[0_0_18px_rgba(232,121,249,0.45)]"
              style={{ borderColor: portal.color }}
            >
              🌀 วาร์ป → {portal.label} ({portal.labelTh}){' '}
              <span className="text-cyan-300 font-mono">[เดินเข้า / F]</span>
            </div>
          </div>
        ))}

        {settings.graphics.showNameplates && resourcesMeta.map((res) => {
          const def = RESOURCE_NODES[res.kind];
          const skillMeta = LIFE_SKILL_LABELS[def.skill];
          return (
            <div
              key={res.id}
              ref={(el) => {
                if (el) resourceNodesRef.current.set(res.id, el);
                else resourceNodesRef.current.delete(res.id);
              }}
              style={{ display: 'none' }}
              className="absolute top-0 left-0 flex-col items-center will-change-transform"
            >
              <div
                className="rounded-md border bg-slate-950/85 px-2 py-0.5 text-[10px] font-bold text-white whitespace-nowrap shadow"
                style={{ borderColor: def.color }}
              >
                {skillMeta.icon} {def.nameTh}{' '}
                <span className="text-emerald-300 font-mono">[คลิกเก็บ]</span>
              </div>
            </div>
          );
        })}

        {settings.graphics.showDamageNumbers && floatingDamages.map((dmg) => (
          <div
            key={dmg.id}
            style={{ left: dmg.screenX, top: dmg.screenY }}
            className={`animate-float-damage font-pixel absolute font-bold tracking-tight drop-shadow-[0_2px_4px_rgba(0,0,0,0.98)] ${
              dmg.style === 'crit'
                ? 'text-xl text-amber-300'
                : dmg.style === 'heal'
                  ? 'text-base text-emerald-300'
                  : dmg.style === 'incoming'
                    ? 'text-sm text-rose-400'
                    : dmg.style === 'miss'
                      ? 'text-[11px] italic text-slate-300'
                      : 'text-sm text-white'
            }`}
          >
            {dmg.text}
          </div>
        ))}
      </div>

      {/* Modular React UI Overlays */}
      <HudOverlay
        selfState={selfState}
        ui={settings.ui}
        hudLayout={settings.hudLayout}
        hudLocked={settings.hudLocked}
        onlineInMap={onlineInMap}
        monsterCount={monstersMeta.length}
        dayNight={dayNight}
        muted={settings.audio.muted}
        fieldState={fieldState}
        approxServerNow={approxServerNow}
        shiftAnnouncement={shiftAnnouncement}
        worldAnnouncement={worldAnnouncement}
        levelUpBanner={levelUpBanner}
        selectedMonster={selectedMonster}
        notice={notice}
        onUpdateHudLayout={updateHudLayout}
        onToggleHudLock={toggleHudLock}
        onOpenWorldMap={openWorldMap}
        onOpenTrade={openTradePicker}
        onOpenStall={() => openStallModal(null)}
        hasActiveStall={myStall !== null}
        mapStallCount={mapStalls.filter((s) => s.ownerId !== selfState.characterId).length}
        onToggleDayNight={() => setDayNight((prev) => (prev === 'day' ? 'night' : 'day'))}
        onToggleMute={toggleMute}
        onOpenSettings={() => {
          stopKeyboardMovement();
          closeAllModals();
          setSettingsOpen(true);
        }}
        onHidePanel={(panel) => updateUiSettings({ [panel]: false })}
        onHideAllHud={() => updateUiSettings({ hudVisible: false })}
        onOpenStatus={() => {
          stopKeyboardMovement();
          closeAllModals();
          setStatusModalOpen(true);
        }}
        onOpenSkillTree={() => {
          stopKeyboardMovement();
          closeAllModals();
          setSkillTreeOpen(true);
        }}
        onOpenQuests={() => {
          stopKeyboardMovement();
          closeAllModals();
          setQuestOpen(true);
        }}
        onOpenJobAdvance={() => {
          stopKeyboardMovement();
          closeAllModals();
          setJobAdvanceOpen(true);
        }}
        onToggleMount={handleToggleMount}
        onOpenInventory={() => {
          stopKeyboardMovement();
          closeAllModals();
          setInventoryOpen(true);
        }}
        onToggleGmTools={
          selfState.isGm ? () => setGmToolsOpen((prev) => !prev) : undefined
        }
        onChangeCharacter={onChangeCharacter}
        onLogout={onLogout}
        onRespawn={() => socket.emit('player:respawn')}
      />

      {settings.ui.hudVisible && settings.ui.questTracker && (
        <FloatingHudPanel
          panelKey="questTracker"
          label="ติดตามเควส"
          anchorClass={`right-4 ${settings.ui.topRightBar ? 'top-[86px]' : 'top-4'}`}
          transformOrigin="top right"
          layout={settings.hudLayout.questTracker}
          locked={settings.hudLocked}
          onChangeLayout={updateHudLayout}
        >
          <QuestMiniTracker
            selfState={selfState}
            onOpenQuestPanel={() => {
              stopKeyboardMovement();
              closeAllModals();
              setQuestOpen(true);
            }}
            onHide={() => updateUiSettings({ questTracker: false })}
          />
        </FloatingHudPanel>
      )}

      {settings.ui.hudVisible && settings.ui.partyPanel && (
        <FloatingHudPanel
          panelKey="partyPanel"
          label="ปาร์ตี้"
          anchorClass={`left-4 ${settings.ui.characterHud ? 'top-[258px]' : 'top-4'}`}
          transformOrigin="top left"
          layout={settings.hudLayout.partyPanel}
          locked={settings.hudLocked}
          onChangeLayout={updateHudLayout}
        >
          <PartyPanel
            socket={socket}
            selfCharacterId={selfState.characterId}
            party={partyState}
            pendingInvite={pendingPartyInvite}
            onlinePlayers={playersMeta}
            approxServerNow={approxServerNow}
            pickerOpen={partyPickerOpen}
            onTogglePicker={() => setPartyPickerOpen((prev) => !prev)}
            onClearInvite={() => setPendingPartyInvite(null)}
            onNotify={(message) => setNotice(message)}
            onHide={() => updateUiSettings({ partyPanel: false })}
          />
        </FloatingHudPanel>
      )}

      {settings.ui.hudVisible && settings.ui.chatBox && (
        <FloatingHudPanel
          panelKey="chatBox"
          label="แชต"
          anchorClass="bottom-4 left-4"
          transformOrigin="bottom left"
          layout={settings.hudLayout.chatBox}
          locked={settings.hudLocked}
          onChangeLayout={updateHudLayout}
        >
          <ChatBox
            history={chatHistory}
            inputRef={chatInputRef}
            onFocusInput={stopKeyboardMovement}
            onSendMessage={(text) => socket.emit('chat:send', { text })}
            onHide={() => updateUiSettings({ chatBox: false })}
          />
        </FloatingHudPanel>
      )}

      {settings.ui.hudVisible && settings.ui.minimap && (
        <FloatingHudPanel
          panelKey="minimap"
          label="มินิแมป"
          anchorClass="bottom-4 right-4"
          transformOrigin="bottom right"
          layout={settings.hudLayout.minimap}
          locked={settings.hudLocked}
          onChangeLayout={updateHudLayout}
        >
          <MinimapPanel
            data={minimapData}
            onWalkTo={handleAutoWalkTo}
            onOpenWorldMap={openWorldMap}
            onViewStall={(ownerId) => openStallModal(ownerId === selfState.characterId ? null : ownerId)}
            onHide={() => updateUiSettings({ minimap: false })}
          />
        </FloatingHudPanel>
      )}

      {settings.ui.hudVisible && settings.ui.hotbar && (
        <FloatingHudPanel
          panelKey="hotbar"
          label="แถบคีย์ลัด"
          anchorClass="bottom-2.5 left-1/2"
          centerX
          transformOrigin="bottom center"
          layout={settings.hudLayout.hotbar}
          locked={settings.hudLocked}
          onChangeLayout={updateHudLayout}
        >
          <Hotbar
            selfState={selfState}
            localCast={localCast}
            nowTick={nowTick}
            approxServerNow={approxServerNow}
            onTriggerSlot={triggerHotbarSlot}
            onSetSlot={handleSetHotbarSlot}
            onHide={() => updateUiSettings({ hotbar: false })}
          />
        </FloatingHudPanel>
      )}

      {/* Optional Real-time FPS Badge */}
      {settings.graphics.showFps && (
        <div className="pointer-events-none fixed bottom-2 left-2 z-30 rounded-lg border border-emerald-400/50 bg-slate-950/80 px-2 py-0.5 font-mono text-[10px] font-black text-emerald-300 shadow">
          {fps > 0 ? `${fps} FPS` : '-- FPS'}
        </div>
      )}

      {/* Minimal Floating Restore Controls when ALL UI is hidden (Photo / Clean Mode) */}
      {!settings.ui.hudVisible && (
        <div className="pointer-events-auto fixed top-3 right-3 z-30 flex items-center gap-1.5 opacity-60 hover:opacity-100 transition">
          <button
            type="button"
            onClick={() => updateUiSettings({ hudVisible: true })}
            className="rounded-xl border border-cyan-400/70 bg-slate-950/85 backdrop-blur-md px-3 py-1.5 text-xs font-black text-cyan-200 shadow-lg cursor-pointer"
          >
            👁 แสดง UI [F9]
          </button>
          <button
            type="button"
            onClick={() => {
              stopKeyboardMovement();
              closeAllModals();
              setSettingsOpen(true);
            }}
            className="rounded-xl border border-slate-700 bg-slate-950/85 backdrop-blur-md px-2.5 py-1.5 text-xs font-bold text-slate-200 hover:border-cyan-400 shadow-lg cursor-pointer"
          >
            ⚙️
          </button>
        </div>
      )}

      {/* Compact Quick-Restore Dock when individual UI panels are closed */}
      {settings.ui.hudVisible && hiddenPanels.length > 0 && (
        <div
          className={`pointer-events-auto fixed right-4 z-30 max-w-xs rounded-2xl border border-cyan-500/45 bg-slate-950/90 backdrop-blur-md p-2 shadow-2xl ${
            settings.ui.minimap ? 'bottom-[242px]' : 'bottom-4'
          }`}
        >
          <div className="flex items-center justify-between gap-2 px-1 pb-1.5 mb-1.5 border-b border-slate-800 text-[10px]">
            <span className="font-black text-cyan-300">👁 หน้าต่างที่ซ่อนอยู่ ({hiddenPanels.length})</span>
            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={() => updateUiSettings(DEFAULT_UI_VISIBILITY)}
                className="rounded bg-emerald-500/20 border border-emerald-400/50 px-1.5 py-0.5 font-bold text-emerald-200 hover:bg-emerald-500/30 cursor-pointer"
              >
                เปิดหมด
              </button>
              <button
                type="button"
                onClick={() => {
                  stopKeyboardMovement();
                  closeAllModals();
                  setSettingsOpen(true);
                }}
                className="rounded bg-slate-800 border border-slate-700 px-1.5 py-0.5 font-bold text-slate-200 hover:border-cyan-400 cursor-pointer"
              >
                ⚙️
              </button>
            </div>
          </div>
          <div className="flex flex-wrap gap-1">
            {hiddenPanels.map((chip) => (
              <button
                key={chip.key}
                type="button"
                onClick={() => updateUiSettings({ [chip.key]: true })}
                className="rounded-lg border border-slate-700 bg-slate-900 px-2 py-1 text-[10px] font-bold text-slate-200 hover:border-cyan-400 hover:text-cyan-200 cursor-pointer"
              >
                + {chip.label}
              </button>
            ))}
          </div>
        </div>
      )}

      {settingsOpen && (
        <SettingsModal
          selfState={selfState}
          account={account}
          settings={settings}
          fps={fps}
          onUpdateAudio={updateAudioSettings}
          onUpdateGraphics={updateGraphicsSettings}
          onApplyGraphicsPreset={applyGraphicsPreset}
          onUpdateUi={updateUiSettings}
          onToggleHudLock={toggleHudLock}
          onResetHudLayout={resetHudLayout}
          onResetAll={resetAllSettings}
          onChangeCharacter={onChangeCharacter}
          onLogout={onLogout}
          onClose={() => setSettingsOpen(false)}
        />
      )}

      {worldMapOpen && (
        <WorldMapModal
          socket={socket}
          selfState={selfState}
          playerPos={worldMapPlayerPos}
          onAutoWalkTo={handleAutoWalkTo}
          onOpenRiftDungeon={() => {
            closeAllModals();
            setRiftModalOpen(true);
          }}
          onClose={() => setWorldMapOpen(false)}
        />
      )}

      {(tradeSession !== null || tradePickerOpen) && (
        <TradeModal
          socket={socket}
          selfState={selfState}
          session={tradeSession}
          onlinePlayers={playersMeta}
          onNotify={(message) => setNotice(message)}
          onClosePicker={() => setTradePickerOpen(false)}
        />
      )}

      {pendingTradeInvite !== null && tradeSession === null && (
        <TradeInviteToast
          invite={pendingTradeInvite}
          approxServerNow={approxServerNow}
          socket={socket}
          onClear={() => setPendingTradeInvite(null)}
          onNotify={(message) => setNotice(message)}
        />
      )}

      {stallModalOpen && (
        <PlayerStallModal
          socket={socket}
          selfState={selfState}
          myStall={myStall}
          mapStalls={mapStalls}
          initialViewOwnerId={stallViewOwnerId}
          onNotify={(message) => setNotice(message)}
          onClose={() => {
            setStallModalOpen(false);
            setStallViewOwnerId(null);
          }}
        />
      )}

      {statusModalOpen && (
        <StatusChaosModal
          socket={socket}
          selfState={selfState}
          onClose={() => setStatusModalOpen(false)}
        />
      )}

      {inventoryOpen && (
        <InventoryPanel
          socket={socket}
          selfState={selfState}
          onSetHotbarSlot={handleSetHotbarSlot}
          onClose={() => setInventoryOpen(false)}
        />
      )}

      {activeShopNpcId !== null && (
        <NpcShopModal
          socket={socket}
          selfState={selfState}
          npcId={activeShopNpcId}
          onClose={() => setActiveShopNpcId(null)}
        />
      )}

      {skillTreeOpen && (
        <SkillTreeModal
          socket={socket}
          selfState={selfState}
          onSetHotbarSlot={handleSetHotbarSlot}
          onClose={() => setSkillTreeOpen(false)}
        />
      )}

      {questOpen && (
        <QuestPanel
          socket={socket}
          selfState={selfState}
          onClose={() => setQuestOpen(false)}
        />
      )}

      {jobAdvanceOpen && (
        <JobAdvanceModal
          socket={socket}
          selfState={selfState}
          onClose={() => setJobAdvanceOpen(false)}
        />
      )}

      {/* Heartwood Gather Progress Bar */}
      {localGather && (
        <div className="pointer-events-none fixed bottom-24 left-1/2 z-30 -translate-x-1/2 w-64 rounded-xl border border-emerald-400/80 bg-slate-950/92 backdrop-blur-md px-3 py-2 shadow-[0_0_24px_rgba(52,211,153,0.4)]">
          <div className="flex justify-between text-[11px] font-black text-emerald-200 mb-1">
            <span>
              {LIFE_SKILL_LABELS[RESOURCE_NODES[localGather.kind].skill].icon} กำลังเก็บ{' '}
              {RESOURCE_NODES[localGather.kind].nameTh}...
            </span>
            <span className="font-mono">
              {Math.max(0, (localGather.startedAt + localGather.durationMs - nowTick) / 1000).toFixed(1)}s
            </span>
          </div>
          <div className="h-2 rounded-full bg-slate-800 overflow-hidden">
            <div
              className="h-full bg-gradient-to-r from-emerald-500 via-lime-400 to-amber-300 transition-all duration-75"
              style={{
                width: `${Math.min(
                  100,
                  Math.round(((nowTick - localGather.startedAt) / Math.max(1, localGather.durationMs)) * 100),
                )}%`,
              }}
            />
          </div>
        </div>
      )}

      {riftModalOpen && (
        <RiftDungeonModal
          socket={socket}
          selfState={selfState}
          party={partyState}
          onClose={() => setRiftModalOpen(false)}
        />
      )}

      {marketOpen && (
        <MarketplaceModal
          socket={socket}
          selfState={selfState}
          onClose={() => setMarketOpen(false)}
        />
      )}

      {craftingOpen && (
        <CraftingModal
          socket={socket}
          selfState={selfState}
          onClose={() => setCraftingOpen(false)}
        />
      )}

      {bankOpen && (
        <BankModal
          socket={socket}
          selfState={selfState}
          onClose={() => setBankOpen(false)}
        />
      )}

      {(riftStatus !== null || riftResult !== null) && (
        <RiftHudOverlay
          rift={riftStatus}
          result={riftResult}
          approxServerNow={approxServerNow}
          leaving={leavingRift}
          onLeaveRift={() => {
            if (leavingRift) return;
            setLeavingRift(true);
            void requestWithAck<{ mapId: MapId }>((ack) => socket.emit('rift:leave', ack)).then(
              (res) => {
                setLeavingRift(false);
                if (!res.ok) {
                  setNotice(res.error);
                } else {
                  setRiftResult(null);
                  setRiftStatus(null);
                }
              },
            );
          }}
          onDismissResult={() => setRiftResult(null)}
        />
      )}

      {selfState.isGm && gmToolsOpen && (
        <GmToolsDrawer
          currentMapId={selfState.mapId}
          currentJob={selfState.job}
          onRunCommand={(cmd) => socket.emit('chat:send', { text: cmd })}
          onClose={() => setGmToolsOpen(false)}
        />
      )}
    </div>
  );
}
