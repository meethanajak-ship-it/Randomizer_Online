import {
  HOTBAR_SLOT_COUNT,
  ITEMS,
  JOBS,
  MODIFIER_KEYS,
  canJobEquip,
  mergeModifiers,
  upgradeBonusForSlot,
} from '@game/shared';
import type {
  EquipSlot,
  HotbarSlot,
  InventoryEntry,
  ItemId,
  ModifierKey,
  Modifiers,
  SelfState,
} from '@game/shared';
import { soundEngine } from '../lib/audio';
import { getItemRarityTier } from '../lib/uiTheme';
import type { GameClientSocket } from '../lib/socket';
import { GameIcon, RarityFrame, RpgPanel } from './ui';
import { PixelAvatar } from './PixelAvatar';

interface InventoryPanelProps {
  readonly socket: GameClientSocket;
  readonly selfState: SelfState;
  readonly onSetHotbarSlot: (slotIndex: number, slot: HotbarSlot) => void;
  readonly onClose: () => void;
}

const SLOT_LABELS: Readonly<Record<EquipSlot, { icon: string; label: string }>> = {
  head: { icon: '🪖', label: 'หมวก' },
  body: { icon: '👕', label: 'เสื้อ' },
  gloves: { icon: '🧤', label: 'ถุงมือ' },
  legs: { icon: '👖', label: 'กางเกง' },
  boots: { icon: '👢', label: 'รองเท้า' },
  main_hand: { icon: '⚔️', label: 'มือขวา' },
  off_hand: { icon: '🛡️', label: 'มือซ้าย' },
  accessory: { icon: '💍', label: 'ประดับ' },
};

const MODIFIER_SHORT: Readonly<Record<ModifierKey, string>> = {
  str: 'STR',
  agi: 'AGI',
  vit: 'VIT',
  int: 'INT',
  dex: 'DEX',
  luk: 'LUK',
  atkFlat: 'ATK',
  matkFlat: 'MATK',
  defFlat: 'DEF',
  atkPct: 'ATK%',
  matkPct: 'MATK%',
  aspdPct: 'ASPD%',
  critFlat: 'CRIT%',
  maxHpPct: 'MaxHP%',
  maxSpPct: 'MaxSP%',
  lifestealPct: 'ดูดเลือด%',
  goldDropPct: 'Gold%',
  expPct: 'EXP%',
  castReductionPct: 'ลดร่าย%',
};

function summarizeBonus(mods: Modifiers): string {
  const parts: string[] = [];
  for (const key of MODIFIER_KEYS) {
    const val = mods[key];
    if (val === undefined || val === 0) continue;
    parts.push(`${MODIFIER_SHORT[key]} ${val > 0 ? '+' : ''}${val}`);
  }
  return parts.join(', ');
}

interface PaperDollSlotSpec {
  readonly key: string;
  readonly icon: string;
  readonly label: string;
  readonly entry: InventoryEntry | null;
}

export function InventoryPanel({
  socket,
  selfState,
  onSetHotbarSlot,
  onClose,
}: InventoryPanelProps) {
  const handleToggleEquip = (itemId: ItemId, currentlyEquipped: boolean): void => {
    soundEngine.play('pickup');
    socket.emit('item:equip', { itemId, equip: !currentlyEquipped });
  };

  const handleUseConsumable = (itemId: ItemId): void => {
    soundEngine.play('heal');
    socket.emit('item:use', { itemId });
  };

  const handleToggleMountItem = (mountId: NonNullable<SelfState['activeMount']>): void => {
    soundEngine.play('pickup');
    socket.emit('mount:toggle', { mountId }, () => {});
  };

  const findEquippedSlot = (slot: Exclude<EquipSlot, 'accessory'>): InventoryEntry | null =>
    selfState.inventory.find((entry) => {
      if (!entry.equipped) return false;
      const eff = ITEMS[entry.itemId].effect;
      return eff.type === 'equip' && eff.slot === slot;
    }) ?? null;

  const equippedAccessories = selfState.inventory.filter((entry) => {
    if (!entry.equipped) return false;
    const eff = ITEMS[entry.itemId].effect;
    return eff.type === 'equip' && eff.slot === 'accessory';
  });

  // 9 Paper-Doll Equipment Slots: 5 Armor + 2 Hands + 2 Accessories
  const armorSlots: readonly PaperDollSlotSpec[] = [
    { key: 'head', icon: '🪖', label: 'หมวก', entry: findEquippedSlot('head') },
    { key: 'body', icon: '👕', label: 'เสื้อ', entry: findEquippedSlot('body') },
    { key: 'gloves', icon: '🧤', label: 'ถุงมือ', entry: findEquippedSlot('gloves') },
    { key: 'legs', icon: '👖', label: 'กางเกง', entry: findEquippedSlot('legs') },
    { key: 'boots', icon: '👢', label: 'รองเท้า', entry: findEquippedSlot('boots') },
  ];

  const weaponAndAccSlots: readonly PaperDollSlotSpec[] = [
    { key: 'main_hand', icon: '⚔️', label: 'อาวุธมือขวา', entry: findEquippedSlot('main_hand') },
    { key: 'off_hand', icon: '🛡️', label: 'อาวุธมือซ้าย', entry: findEquippedSlot('off_hand') },
    { key: 'acc_1', icon: '💍', label: 'ประดับซ้าย', entry: equippedAccessories[0] ?? null },
    { key: 'acc_2', icon: '📿', label: 'ประดับขวา', entry: equippedAccessories[1] ?? null },
  ];

  const equippedTotalCount = [...armorSlots, ...weaponAndAccSlots].filter((s) => s.entry !== null).length;

  const renderPaperDollSlot = (slot: PaperDollSlotSpec) => {
    const entry = slot.entry;
    const def = entry ? ITEMS[entry.itemId] : null;
    const rarity = entry ? getItemRarityTier(entry.itemId, entry.upgradeLevel) : 'common';
    return (
      <button
        key={slot.key}
        type="button"
        disabled={!entry}
        title={
          entry && def
            ? `${slot.label}: ${entry.upgradeLevel > 0 ? `+${entry.upgradeLevel} ` : ''}${def.name} — คลิกเพื่อถอดออก`
            : `${slot.label} (ว่าง)`
        }
        onClick={() => {
          if (entry) handleToggleEquip(entry.itemId, true);
        }}
        className={`rounded-xl border p-2 text-left transition flex items-center gap-2 min-h-[56px] ${
          entry && def
            ? 'border-[var(--ui-border-gold)]/75 bg-cyan-950/35 hover:border-rose-400/70 hover:bg-rose-950/25 cursor-pointer'
            : 'border-dashed border-slate-800 bg-slate-900/50 cursor-default'
        }`}
      >
        {entry ? (
          <RarityFrame
            rarity={rarity}
            size="sm"
            equipped
            badgeBottomRight={entry.upgradeLevel > 0 ? `+${entry.upgradeLevel}` : undefined}
          >
            <GameIcon kind="item" id={entry.itemId} size={22} />
          </RarityFrame>
        ) : (
          <div className="w-9 h-9 rounded-lg border border-dashed border-slate-700 bg-slate-950/70 flex items-center justify-center text-sm opacity-60 shrink-0">
            {slot.icon}
          </div>
        )}
        <div className="min-w-0 flex-1">
          <div className="text-[10px] font-bold text-[var(--ui-text-muted)]">{slot.label}</div>
          <div
            className={`text-[11px] font-bold truncate mt-0.5 ${
              def ? 'text-white' : 'text-slate-600 italic'
            }`}
          >
            {def ? def.name : 'ว่าง'}
          </div>
        </div>
      </button>
    );
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 backdrop-blur-sm p-4"
      onClick={onClose}
    >
      <RpgPanel
        variant="modal"
        animate
        className="w-full max-w-4xl p-5 sm:p-6 max-h-[90vh] flex flex-col"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between gap-3 border-b border-slate-800 pb-3.5">
          <div>
            <h2 className="text-lg font-black text-white flex items-center gap-2 flex-wrap">
              🎒 กระเป๋าและชุดสวมใส่ ({equippedTotalCount}/9 ช่อง)
              <span className="rounded bg-amber-500/20 border border-amber-400/40 px-2 py-0.5 text-xs font-bold text-amber-300">
                {selfState.gold.toLocaleString()} G
              </span>
            </h2>
            <p className="text-xs text-slate-400 mt-0.5">
              ชุด 5 ชิ้น (หมวก/เสื้อ/ถุงมือ/กางเกง/รองเท้า) • อาวุธ 2 มือ (มือขวา/มือซ้าย) • เครื่องประดับ 2 ชิ้น
            </p>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="rounded-xl border border-slate-700 bg-slate-900 px-3.5 py-2 text-xs font-bold text-slate-200 hover:border-cyan-400 cursor-pointer shrink-0"
          >
            ปิด [I]
          </button>
        </div>

        {/* 9-Slot Paper-Doll Equipment Overview */}
        <div className="mt-3.5 rounded-2xl border border-cyan-500/35 bg-slate-900/75 p-3.5 grid grid-cols-1 lg:grid-cols-12 gap-3">
          {/* Character Preview & Combat Totals */}
          <div className="lg:col-span-3 flex lg:flex-col items-center justify-between lg:justify-center gap-3 rounded-xl border border-slate-800 bg-slate-950/75 p-3">
            <PixelAvatar job={selfState.job} size={64} />
            <div className="grid grid-cols-2 gap-x-3 gap-y-1 text-[11px] font-mono w-full">
              <div className="text-slate-400">
                ATK <span className="text-amber-300 font-bold">{selfState.derived.atk}</span>
              </div>
              <div className="text-slate-400">
                MATK <span className="text-fuchsia-300 font-bold">{selfState.derived.matk}</span>
              </div>
              <div className="text-slate-400">
                DEF <span className="text-cyan-300 font-bold">{selfState.derived.def}</span>
              </div>
              <div className="text-slate-400">
                CRIT <span className="text-emerald-300 font-bold">{selfState.derived.crit}%</span>
              </div>
            </div>
          </div>

          {/* 5 Armor + 2 Weapons + 2 Accessories */}
          <div className="lg:col-span-9 space-y-2">
            <div>
              <div className="text-[10px] font-black uppercase tracking-wider text-cyan-300 mb-1">
                ชุดสวมใส่ 5 ชิ้น (คลิกที่ช่องเพื่อถอดออก)
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-5 gap-1.5">
                {armorSlots.map(renderPaperDollSlot)}
              </div>
            </div>
            <div>
              <div className="text-[10px] font-black uppercase tracking-wider text-amber-300 mb-1">
                อาวุธ 2 มือ (มือขวา / มือซ้าย) & เครื่องประดับ 2 ชิ้น
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5">
                {weaponAndAccSlots.map(renderPaperDollSlot)}
              </div>
            </div>
          </div>
        </div>

        {/* Bag Inventory List */}
        <div className="mt-3.5 flex-1 overflow-y-auto pr-1">
          {selfState.inventory.length === 0 ? (
            <p className="text-sm text-slate-500 italic py-10 text-center">
              ยังไม่มีไอเทมในกระเป๋า — ซื้อชุด 5 ชิ้น อาวุธ 2 มือ และประดับได้ที่ร้านค้าในเมืองเริ่มต้น!
            </p>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              {selfState.inventory.map((entry) => {
                const def = ITEMS[entry.itemId];
                const isEquip = def.effect.type === 'equip';
                const isConsumable =
                  def.effect.type === 'heal_hp' ||
                  def.effect.type === 'heal_sp' ||
                  def.effect.type === 'heal_both';
                const canEquipForJob =
                  def.effect.type === 'equip' && canJobEquip(selfState.job, def.effect.jobs);
                const requiredJobName =
                  def.effect.type === 'equip' && def.effect.jobs[0]
                    ? JOBS[def.effect.jobs[0]].nameTh
                    : null;
                const slotMeta =
                  def.effect.type === 'equip' ? SLOT_LABELS[def.effect.slot] : null;

                return (
                  <div
                    key={entry.itemId}
                    className={`rounded-xl border p-3 text-xs flex flex-col justify-between gap-2 ${
                      entry.equipped
                        ? 'border-cyan-400/65 bg-cyan-950/30'
                        : 'border-slate-800 bg-slate-900/70'
                    }`}
                  >
                    <div>
                      <div className="flex items-center justify-between gap-2">
                        <div className="min-w-0">
                          <div className="font-bold text-white truncate flex items-center gap-1.5 flex-wrap">
                            {slotMeta && (
                              <span className="rounded bg-slate-800 border border-slate-700 px-1.5 py-0.2 text-[9px] font-bold text-amber-200">
                                {slotMeta.icon} {slotMeta.label}
                              </span>
                            )}
                            <span>
                              {entry.upgradeLevel > 0 && (
                                <span className="text-amber-300 mr-1">+{entry.upgradeLevel}</span>
                              )}
                              {def.name}
                            </span>
                            {entry.equipped && (
                              <span className="rounded bg-cyan-500/25 px-1.5 py-0.2 text-[9px] font-black text-cyan-200">
                                สวมใส่อยู่
                              </span>
                            )}
                            {isEquip && requiredJobName && (
                              <span
                                className={`rounded px-1.5 py-0.2 text-[9px] font-bold ${
                                  canEquipForJob
                                    ? 'bg-emerald-500/15 border border-emerald-500/35 text-emerald-300'
                                    : 'bg-rose-500/20 border border-rose-500/40 text-rose-300'
                                }`}
                              >
                                {canEquipForJob ? `สาย ${requiredJobName}` : `🔒 เฉพาะ ${requiredJobName}`}
                              </span>
                            )}
                            {def.effect.type === 'mount' && (
                      <div className="flex items-center justify-end gap-1.5 pt-1 border-t border-slate-800/80">
                        <button
                          type="button"
                          disabled={selfState.hp <= 0}
                          onClick={() => {
                            if (def.effect.type === 'mount') {
                              handleToggleMountItem(def.effect.mountId);
                            }
                          }}
                          className={`rounded-lg px-3 py-1 text-[11px] font-black cursor-pointer disabled:opacity-40 ${
                            selfState.activeMount === def.effect.mountId
                              ? 'border border-rose-400/60 bg-rose-500/20 text-rose-200 hover:bg-rose-500/30'
                              : 'bg-emerald-500 text-slate-950 hover:bg-emerald-400'
                          }`}
                        >
                          {selfState.activeMount === def.effect.mountId
                            ? '🐎 ลงจากสัตว์ขี่ [R]'
                            : '🐎 ขึ้นขี่สัตว์ขี่ [R]'}
                        </button>
                      </div>
                    )}

                    {isConsumable && (
                              <span className="rounded bg-emerald-500/15 border border-emerald-500/35 px-1.5 py-0.2 text-[9px] font-bold text-emerald-300">
                                ใช้ได้ทุกอาชีพ
                              </span>
                            )}
                          </div>
                          <div className="text-[11px] text-slate-400">{def.nameTh}</div>
                        </div>
                        <span className="font-mono font-bold text-cyan-300 shrink-0">
                          ×{entry.quantity}
                        </span>
                      </div>
                      <p className="mt-1 text-[11px] text-slate-400">{def.description}</p>
                    </div>

                    {isEquip && def.effect.type === 'equip' && (
                      <div className="flex items-center justify-between gap-2 pt-1 border-t border-slate-800/80">
                        <span className="text-[10px] text-cyan-300 truncate">
                          {summarizeBonus(
                            mergeModifiers(
                              def.effect.bonus,
                              upgradeBonusForSlot(def.effect.slot, entry.upgradeLevel),
                            ),
                          )}
                        </span>
                        <div className="flex items-center gap-1.5 shrink-0">
                          <select
                            aria-label={`ใส่ ${def.name} ลงช่องคีย์ลัด`}
                            value=""
                            onChange={(e) => {
                              const idx = Number.parseInt(e.target.value, 10);
                              if (!Number.isNaN(idx)) {
                                onSetHotbarSlot(idx, { kind: 'item', itemId: entry.itemId });
                              }
                            }}
                            className="rounded-lg border border-slate-700 bg-slate-900 px-1.5 py-1 text-[10px] font-bold text-slate-300 cursor-pointer"
                          >
                            <option value="">ช่อง 1–9</option>
                            {Array.from({ length: HOTBAR_SLOT_COUNT }, (_, i) => (
                              <option key={i} value={i}>
                                ใส่ช่อง [{i + 1}]
                              </option>
                            ))}
                          </select>
                          <button
                            type="button"
                            disabled={!entry.equipped && !canEquipForJob}
                            onClick={() => handleToggleEquip(entry.itemId, entry.equipped)}
                            className={`rounded-lg px-2.5 py-1 text-[11px] font-bold cursor-pointer disabled:opacity-35 disabled:cursor-not-allowed ${
                              entry.equipped
                                ? 'border border-rose-400/50 bg-rose-500/15 text-rose-200 hover:bg-rose-500/25'
                                : 'bg-cyan-600 text-white hover:bg-cyan-500'
                            }`}
                          >
                            {entry.equipped ? 'ถอดออก' : canEquipForJob ? 'สวมใส่' : 'ต่างอาชีพ'}
                          </button>
                        </div>
                      </div>
                    )}

                    {def.effect.type === 'mount' && (
                      <div className="flex items-center justify-end gap-1.5 pt-1 border-t border-slate-800/80">
                        <button
                          type="button"
                          disabled={selfState.hp <= 0}
                          onClick={() => {
                            if (def.effect.type === 'mount') {
                              handleToggleMountItem(def.effect.mountId);
                            }
                          }}
                          className={`rounded-lg px-3 py-1 text-[11px] font-black cursor-pointer disabled:opacity-40 ${
                            selfState.activeMount === def.effect.mountId
                              ? 'border border-rose-400/60 bg-rose-500/20 text-rose-200 hover:bg-rose-500/30'
                              : 'bg-emerald-500 text-slate-950 hover:bg-emerald-400'
                          }`}
                        >
                          {selfState.activeMount === def.effect.mountId
                            ? '🐎 ลงจากสัตว์ขี่ [R]'
                            : '🐎 ขึ้นขี่สัตว์ขี่ [R]'}
                        </button>
                      </div>
                    )}

                    {isConsumable && (
                      <div className="flex items-center justify-end gap-1.5 pt-1 border-t border-slate-800/80">
                        <select
                          aria-label={`ใส่ ${def.name} ลงช่องคีย์ลัด`}
                          value=""
                          onChange={(e) => {
                            const idx = Number.parseInt(e.target.value, 10);
                            if (!Number.isNaN(idx)) {
                              onSetHotbarSlot(idx, { kind: 'item', itemId: entry.itemId });
                            }
                          }}
                          className="rounded-lg border border-slate-700 bg-slate-900 px-1.5 py-1 text-[10px] font-bold text-slate-300 cursor-pointer"
                        >
                          <option value="">ช่อง 1–9</option>
                          {Array.from({ length: HOTBAR_SLOT_COUNT }, (_, i) => (
                            <option key={i} value={i}>
                              ใส่ช่อง [{i + 1}]
                            </option>
                          ))}
                        </select>
                        <button
                          type="button"
                          disabled={selfState.hp <= 0}
                          onClick={() => handleUseConsumable(entry.itemId)}
                          className="rounded-lg border border-amber-400/50 bg-amber-500/20 px-3 py-1 text-[11px] font-bold text-amber-200 hover:bg-amber-500/30 disabled:opacity-40 cursor-pointer"
                        >
                          กดใช้
                        </button>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </RpgPanel>
    </div>
  );
}
