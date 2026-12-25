import { useState } from 'react';
import { HOTBAR_SLOT_COUNT, ITEMS, JOB_SKILLS, SKILLS } from '@game/shared';
import type { HotbarSlot, ItemId, SelfState, SkillId } from '@game/shared';
import { getItemRarityTier } from '../lib/uiTheme';
import { GameIcon, RarityFrame, RpgBar, RpgPanel } from './ui';

export interface LocalCastBar {
  readonly skillId: SkillId;
  readonly startedAt: number;
  readonly durationMs: number;
}

interface HotbarProps {
  readonly selfState: SelfState;
  readonly localCast: LocalCastBar | null;
  readonly nowTick: number;
  readonly approxServerNow: number;
  readonly onTriggerSlot: (slot: HotbarSlot) => void;
  readonly onSetSlot: (slotIndex: number, slot: HotbarSlot) => void;
  readonly onHide?: () => void;
}

export function Hotbar({
  selfState,
  localCast,
  nowTick,
  approxServerNow,
  onTriggerSlot,
  onSetSlot,
  onHide,
}: HotbarProps) {
  const [editingSlot, setEditingSlot] = useState<number | null>(null);
  const [editMode, setEditMode] = useState<boolean>(false);

  const castElapsed = localCast ? Math.max(0, nowTick - localCast.startedAt) : 0;
  const castRemainingSec = localCast
    ? Math.max(0, (localCast.startedAt + localCast.durationMs - nowTick) / 1000).toFixed(1)
    : '0.0';

  const getInventoryEntry = (itemId: ItemId) =>
    selfState.inventory.find((entry) => entry.itemId === itemId);

  const jobSkillIds = JOB_SKILLS[selfState.job];

  const assignableItems = selfState.inventory.filter((entry) => {
    const eff = ITEMS[entry.itemId].effect.type;
    return (
      entry.quantity > 0 &&
      (eff === 'heal_hp' || eff === 'heal_sp' || eff === 'heal_both' || eff === 'equip')
    );
  });

  const handleAssign = (slot: HotbarSlot): void => {
    if (editingSlot === null) return;
    onSetSlot(editingSlot, slot);
    setEditingSlot(null);
  };

  return (
    <section className="flex flex-col items-center gap-1.5">
      {/* Unified HD-2D Cast Bar with gliding tip spark */}
      {localCast && (
        <RpgPanel variant="hud" corners={false} animate className="w-64 px-3 py-1.5">
          <RpgBar
            mode="cast"
            size="sm"
            value={castElapsed}
            max={Math.max(1, localCast.durationMs)}
            label={`✨ ร่าย ${SKILLS[localCast.skillId].name}`}
            valueText={`${castRemainingSec}s`}
          />
        </RpgPanel>
      )}

      {/* Quick-Assign Popover for Selected Shortcut Slot */}
      {editingSlot !== null && (
        <RpgPanel variant="modal" animate className="w-72 sm:w-80 p-3 text-xs">
          <div className="flex items-center justify-between gap-2 border-b border-[var(--ui-border-gold-dark)]/75 pb-1.5 mb-2">
            <span className="font-display font-bold text-amber-200">
              ตั้งค่าช่องคีย์ลัด <span className="font-pixel text-[var(--ui-accent)]">[{editingSlot + 1}]</span>
            </span>
            <div className="flex items-center gap-1">
              {selfState.hotbar[editingSlot] !== null && (
                <button
                  type="button"
                  onClick={() => handleAssign(null)}
                  className="rounded border border-rose-500/50 bg-rose-500/15 px-2 py-0.5 text-[10px] font-bold text-rose-200 hover:bg-rose-500/30 cursor-pointer"
                >
                  ล้างช่อง
                </button>
              )}
              <button
                type="button"
                onClick={() => setEditingSlot(null)}
                className="rounded border border-slate-700 bg-slate-900 px-2 py-0.5 text-[10px] font-bold text-slate-300 hover:text-white cursor-pointer"
              >
                ปิด
              </button>
            </div>
          </div>

          <div className="space-y-1.5 max-h-56 overflow-y-auto pr-0.5">
            <div className="font-pixel text-[9px] uppercase text-[var(--ui-accent)]">
              สกิลอาชีพ ({jobSkillIds.length})
            </div>
            {jobSkillIds.map((skillId) => {
              const sk = SKILLS[skillId];
              return (
                <button
                  key={skillId}
                  type="button"
                  onClick={() => handleAssign({ kind: 'skill', skillId })}
                  className="w-full flex items-center justify-between gap-2 rounded-lg border border-fuchsia-500/40 bg-fuchsia-950/35 px-2 py-1.5 text-left hover:border-[var(--ui-accent)] hover:bg-fuchsia-900/45 cursor-pointer"
                >
                  <span className="flex items-center gap-2 font-bold text-white truncate">
                    <GameIcon kind="skill" id={skillId} size={20} />
                    <span className="truncate">
                      {sk.name} <span className="text-[10px] text-slate-300">({sk.nameTh})</span>
                    </span>
                  </span>
                  <span className="font-pixel text-[9px] text-sky-300 shrink-0">
                    SP {sk.spCost}
                  </span>
                </button>
              );
            })}

            <div className="font-pixel text-[9px] uppercase text-amber-300 pt-1">
              ยาและอุปกรณ์ในกระเป๋า ({assignableItems.length})
            </div>
            {assignableItems.length === 0 ? (
              <div className="text-[11px] text-slate-500 italic py-1">
                ยังไม่มียาหรืออุปกรณ์ในกระเป๋า
              </div>
            ) : (
              assignableItems.map((entry) => {
                const def = ITEMS[entry.itemId];
                const plus = entry.upgradeLevel > 0 ? `+${entry.upgradeLevel} ` : '';
                return (
                  <button
                    key={entry.itemId}
                    type="button"
                    onClick={() => handleAssign({ kind: 'item', itemId: entry.itemId })}
                    className="w-full flex items-center justify-between gap-2 rounded-lg border border-[var(--ui-border-gold-dark)]/70 bg-slate-900/80 px-2 py-1.5 text-left hover:border-amber-400 cursor-pointer"
                  >
                    <span className="flex items-center gap-2 font-bold text-white truncate">
                      <GameIcon kind="item" id={entry.itemId} size={20} />
                      <span className="truncate">
                        <span className="text-amber-300">{plus}</span>
                        {def.nameTh}
                      </span>
                    </span>
                    <span className="font-pixel text-[9px] text-cyan-300 shrink-0">
                      ×{entry.quantity}
                    </span>
                  </button>
                );
              })
            )}
          </div>
        </RpgPanel>
      )}

      {/* Unified HD-2D 1-9 Shortcut Bar with RarityFrame, GameIcon & Cooldown Sweep */}
      <RpgPanel variant="hud" corners={false} className="p-1.5">
        <div className="flex items-center gap-1">
          {Array.from({ length: HOTBAR_SLOT_COUNT }, (_, idx) => {
            const slot = selfState.hotbar[idx] ?? null;
            const isEditingThis = editingSlot === idx;

            if (slot === null) {
              return (
                <button
                  key={idx}
                  type="button"
                  title={`ช่อง [${idx + 1}] ว่าง — คลิกเพื่อใส่สกิลหรือไอเทม`}
                  onClick={() => setEditingSlot(isEditingThis ? null : idx)}
                  onContextMenu={(e) => {
                    e.preventDefault();
                    setEditingSlot(isEditingThis ? null : idx);
                  }}
                  className="cursor-pointer transition active:scale-95"
                >
                  <RarityFrame
                    rarity="common"
                    hotkey={idx + 1}
                    active={isEditingThis || editMode}
                    className="opacity-70 hover:opacity-100"
                  >
                    <span className="font-pixel text-xs text-slate-500">+</span>
                  </RarityFrame>
                </button>
              );
            }

            if (slot.kind === 'skill') {
              const skill = SKILLS[slot.skillId];
              const cdEndsAt = selfState.skillCooldowns[slot.skillId] ?? 0;
              const cdLeftMs = Math.max(0, cdEndsAt - approxServerNow);
              const cdRatio =
                skill.cooldownMs > 0 && cdLeftMs > 0
                  ? Math.min(1, cdLeftMs / skill.cooldownMs)
                  : 0;
              const onCd = cdLeftMs > 0;
              const noSp = selfState.sp < skill.spCost;
              const disabled = !editMode && (onCd || noSp || selfState.hp <= 0);
              const skillRarity =
                skill.aoeRadius !== undefined || skill.cooldownMs >= 6000 ? 'epic' : 'rare';

              return (
                <button
                  key={idx}
                  type="button"
                  disabled={disabled}
                  title={`[${idx + 1}] ${skill.name} (${skill.nameTh}) • SP ${skill.spCost} • คลิกขวาเพื่อเปลี่ยน`}
                  onClick={() => {
                    if (editMode) setEditingSlot(isEditingThis ? null : idx);
                    else onTriggerSlot(slot);
                  }}
                  onContextMenu={(e) => {
                    e.preventDefault();
                    setEditingSlot(isEditingThis ? null : idx);
                  }}
                  className={`transition ${
                    disabled ? 'opacity-65 cursor-not-allowed' : 'hover:brightness-110 active:scale-95 cursor-pointer'
                  }`}
                >
                  <RarityFrame
                    rarity={skillRarity}
                    hotkey={idx + 1}
                    active={isEditingThis}
                    badgeBottomRight={String(skill.spCost)}
                    cooldownRatio={!editMode ? cdRatio : 0}
                    cooldownLabel={onCd && !editMode ? (cdLeftMs / 1000).toFixed(1) : undefined}
                  >
                    <GameIcon kind="skill" id={slot.skillId} size={26} />
                  </RarityFrame>
                </button>
              );
            }

            const item = ITEMS[slot.itemId];
            const invEntry = getInventoryEntry(slot.itemId);
            const qty = invEntry?.quantity ?? 0;
            const isEquip = item.effect.type === 'equip';
            const isEquipped = invEntry?.equipped === true;
            const upgradeLv = invEntry?.upgradeLevel ?? 0;
            const disabled = !editMode && (qty <= 0 || selfState.hp <= 0);
            const itemRarity = getItemRarityTier(slot.itemId, upgradeLv);

            return (
              <button
                key={idx}
                type="button"
                disabled={disabled}
                title={`[${idx + 1}] ${upgradeLv > 0 ? `+${upgradeLv} ` : ''}${item.name} (${item.nameTh}) • คลิกขวาเพื่อเปลี่ยน`}
                onClick={() => {
                  if (editMode) setEditingSlot(isEditingThis ? null : idx);
                  else onTriggerSlot(slot);
                }}
                onContextMenu={(e) => {
                  e.preventDefault();
                  setEditingSlot(isEditingThis ? null : idx);
                }}
                className={`transition ${
                  disabled ? 'opacity-45 cursor-not-allowed' : 'hover:brightness-110 active:scale-95 cursor-pointer'
                }`}
              >
                <RarityFrame
                  rarity={itemRarity}
                  hotkey={idx + 1}
                  active={isEditingThis}
                  equipped={isEquipped}
                  badgeBottomRight={isEquip ? (upgradeLv > 0 ? `+${upgradeLv}` : 'EQ') : `×${qty}`}
                >
                  <GameIcon kind="item" id={slot.itemId} size={26} />
                </RarityFrame>
              </button>
            );
          })}

          {/* Compact Edit Mode Toggle */}
          <button
            type="button"
            title="โหมดจัดเรียงช่องคีย์ลัด 1–9 (หรือคลิกขวาที่ช่องใดก็ได้)"
            onClick={() => {
              setEditMode((prev) => {
                const next = !prev;
                if (!next) setEditingSlot(null);
                return next;
              });
            }}
            className={`ml-0.5 w-8 h-10 sm:h-11 rounded-lg border flex items-center justify-center text-xs transition cursor-pointer ${
              editMode
                ? 'border-[var(--ui-accent)] bg-[var(--ui-accent-soft)] text-white'
                : 'border-[var(--ui-border-gold-dark)] bg-slate-900/80 text-slate-300 hover:border-[var(--ui-border-gold)] hover:text-amber-200'
            }`}
          >
            ⚙
          </button>

          {onHide && (
            <button
              type="button"
              title="ซ่อนแถบคีย์ลัด 1–9"
              onClick={onHide}
              className="w-7 h-10 sm:h-11 rounded-lg border border-slate-800 bg-slate-900/70 flex items-center justify-center text-[11px] font-bold text-slate-400 hover:text-white hover:border-slate-600 transition cursor-pointer"
            >
              ✕
            </button>
          )}
        </div>
      </RpgPanel>

      {/* Ultra-slim key hint */}
      <div className="hidden md:block rounded-lg border border-[var(--ui-border-gold-dark)]/50 bg-slate-950/70 px-2.5 py-0.5 text-[10px] text-[var(--ui-text-muted)]">
        <span className="font-pixel text-[9px] text-amber-200">1–9</span> คีย์ลัด •{' '}
        <span className="font-pixel text-[9px] text-[var(--ui-accent)]">M</span> แผนที่โลก •{' '}
        <span className="font-pixel text-[9px] text-amber-200">T</span> เทรด •{' '}
        <span className="font-pixel text-[9px] text-amber-200">B</span> ตั้งร้าน •{' '}
        <span className="font-pixel text-[9px] text-amber-200">E</span> เก็บของ •{' '}
        <span className="font-pixel text-[9px] text-amber-200">C/K/I/Q/J</span> •{' '}
        <span className="font-pixel text-[9px] text-amber-200">O</span> ตั้งค่า
      </div>
    </section>
  );
}
