import { useState } from 'react';
import { HOTBAR_SLOT_COUNT, ITEMS, JOB_SKILLS, SKILLS } from '@game/shared';
import type { HotbarSlot, ItemId, SelfState, SkillId } from '@game/shared';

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

const SKILL_ICON: Readonly<Record<SkillId, string>> = {
  // samurai line
  iaido_slash: '⚔️',
  sakura_whirl: '🌸',
  dragon_fang: '🐉',
  bushido_guard: '❤️‍🔥',
  crimson_drive: '🔥',
  dragon_breath: '☄️',
  // cybermage line
  plasma_bolt: '⚡',
  nova_pulse: '💥',
  glitch_chain: '⛓️',
  data_barrier: '💠',
  meteor_storm: '🌠',
  astral_collapse: '🌌',
  // gunner line
  rapid_shot: '🔫',
  rail_snipe: '🎯',
  plasma_grenade: '💣',
  stim_pack: '💉',
  arrow_storm: '🏹',
  orbital_barrage: '🛰️',
  // drifter line
  nano_heal: '💚',
  rift_strike: '🌀',
  chaos_wave: '🌊',
  multiverse_burst: '✨',
  chaos_meteor: '🎲',
  reality_break: '🪐',
  // assassin line
  double_stab: '🗡️',
  shadow_shuriken: '🥷',
  venom_burst: '☠️',
  shadow_step: '💨',
  sonic_blow: '⚡',
  cross_impact: '❌',
  // acolyte line
  holy_light: '✝️',
  divine_heal: '💖',
  magnus_wave: '🌟',
  blessing_surge: '🕊️',
  sanctuary_pulse: '⛪',
  judex_nova: '☀️',
};

function getItemIcon(itemId: ItemId): string {
  switch (itemId) {
    case 'red_potion':
      return '🧪';
    case 'hi_potion':
      return '🩸';
    case 'mega_potion':
      return '💉';
    case 'energy_drink':
      return '🔋';
    case 'mana_serum':
      return '💠';
    case 'cyber_ramen':
      return '🍜';
    case 'sakura_mochi':
      return '🍱';
    case 'multiverse_elixir':
      return '🏺';
    case 'slime_core':
      return '🟢';
    case 'cyber_chip':
      return '💾';
    case 'chaos_dice':
      return '🎲';
    case 'oak_log':
    case 'sakura_log':
      return '🪵';
    case 'iron_ore':
    case 'hell_ore_chunk':
      return '🪨';
    case 'cyber_crystal_ore':
      return '💎';
    case 'moon_herb_leaf':
      return '🌿';
    case 'mount_forest_steed':
      return '🐎';
    case 'mount_shadow_wolf':
      return '🐺';
    case 'mount_cyber_hoverbike':
      return '🏍️';
    case 'neon_visor':
      return '🕶️';
    case 'arcane_grimoire':
      return '📖';
    case 'arcade_pistol':
    case 'neon_blaster':
    case 'gunner_submachine':
      return '🔫';
    case 'apprentice_wand':
    case 'plasma_staff':
    case 'seraph_staff':
      return '🪄';
    case 'holy_mace':
      return '✝️';
    case 'cursed_talisman':
      return '🧿';
    case 'cyber_amulet':
    case 'holy_rosary':
      return '📿';
    default: {
      const eff = ITEMS[itemId].effect;
      if (eff.type !== 'equip') return '📦';
      switch (eff.slot) {
        case 'head':
          return '🪖';
        case 'body':
          return '👕';
        case 'gloves':
          return '🧤';
        case 'legs':
          return '👖';
        case 'boots':
          return '👢';
        case 'main_hand':
          return '⚔️';
        case 'off_hand':
          return '🛡️';
        case 'accessory':
          return '💍';
      }
    }
  }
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

  const castProgress = localCast
    ? Math.min(
        100,
        Math.round(((nowTick - localCast.startedAt) / Math.max(1, localCast.durationMs)) * 100),
      )
    : 0;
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
    <section className="pointer-events-auto absolute bottom-2.5 left-1/2 z-20 -translate-x-1/2 flex flex-col items-center gap-1.5">
      {/* Compact Cast Bar */}
      {localCast && (
        <div className="w-60 rounded-lg border border-fuchsia-400/70 bg-slate-950/90 backdrop-blur-md px-2.5 py-1.5 shadow-[0_0_20px_rgba(217,70,239,0.4)]">
          <div className="flex justify-between text-[11px] font-bold text-fuchsia-200 mb-1">
            <span>ร่าย {SKILLS[localCast.skillId].name}</span>
            <span className="font-mono">{castRemainingSec}s</span>
          </div>
          <div className="h-2 rounded-full bg-slate-800 overflow-hidden">
            <div
              className="h-full bg-gradient-to-r from-fuchsia-500 via-cyan-400 to-white transition-all duration-75"
              style={{ width: `${castProgress}%` }}
            />
          </div>
        </div>
      )}

      {/* Quick-Assign Popover for Selected Shortcut Slot */}
      {editingSlot !== null && (
        <div className="w-72 sm:w-80 rounded-xl border border-cyan-400/60 bg-slate-950/95 backdrop-blur-md p-2.5 shadow-2xl text-xs">
          <div className="flex items-center justify-between gap-2 border-b border-slate-800 pb-1.5 mb-2">
            <span className="font-black text-cyan-300">
              ตั้งค่าช่องคีย์ลัด [{editingSlot + 1}]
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
            <div className="text-[10px] font-bold uppercase text-fuchsia-300">
              สกิลอาชีพ ({jobSkillIds.length})
            </div>
            {jobSkillIds.map((skillId) => {
              const sk = SKILLS[skillId];
              return (
                <button
                  key={skillId}
                  type="button"
                  onClick={() => handleAssign({ kind: 'skill', skillId })}
                  className="w-full flex items-center justify-between gap-2 rounded-lg border border-fuchsia-500/40 bg-fuchsia-950/35 px-2.5 py-1.5 text-left hover:bg-fuchsia-900/45 cursor-pointer"
                >
                  <span className="font-bold text-white truncate">
                    {SKILL_ICON[skillId]} {sk.name}{' '}
                    <span className="text-[10px] text-slate-300">({sk.nameTh})</span>
                    {sk.aoeRadius ? (
                      <span className="ml-1 rounded bg-rose-500/25 px-1 text-[9px] text-rose-200">
                        AoE
                      </span>
                    ) : null}
                  </span>
                  <span className="text-[10px] font-mono text-sky-300 shrink-0">
                    SP {sk.spCost}
                  </span>
                </button>
              );
            })}

            <div className="text-[10px] font-bold uppercase text-amber-300 pt-1">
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
                    className="w-full flex items-center justify-between gap-2 rounded-lg border border-slate-700/80 bg-slate-900/80 px-2.5 py-1.5 text-left hover:border-amber-400/60 hover:bg-slate-800 cursor-pointer"
                  >
                    <span className="font-bold text-white truncate">
                      {getItemIcon(entry.itemId)}{' '}
                      <span className="text-amber-300">{plus}</span>
                      {def.name}{' '}
                      <span className="text-[10px] text-slate-400">({def.nameTh})</span>
                    </span>
                    <span className="text-[10px] font-mono text-cyan-300 shrink-0">
                      ×{entry.quantity}
                    </span>
                  </button>
                );
              })
            )}
          </div>
        </div>
      )}

      {/* Compact 1-9 Shortcut Bar */}
      <div className="flex items-center gap-1 rounded-xl border border-slate-700/80 bg-slate-950/85 backdrop-blur-md p-1.5 shadow-2xl">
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
                className={`relative w-10 h-10 sm:w-11 sm:h-11 rounded-lg border flex items-center justify-center transition cursor-pointer ${
                  isEditingThis
                    ? 'border-cyan-400 bg-cyan-500/20 text-cyan-200 ring-1 ring-cyan-400'
                    : editMode
                      ? 'border-dashed border-cyan-400/60 bg-slate-900/75 text-cyan-300 hover:bg-cyan-500/15'
                      : 'border-slate-800 bg-slate-900/55 text-slate-600 hover:border-slate-600 hover:text-slate-300'
                }`}
              >
                <span className="absolute top-0.5 left-1 text-[9px] font-mono font-bold text-slate-500">
                  {idx + 1}
                </span>
                <span className="text-xs font-bold">+</span>
              </button>
            );
          }

          if (slot.kind === 'skill') {
            const skill = SKILLS[slot.skillId];
            const cdEndsAt = selfState.skillCooldowns[slot.skillId] ?? 0;
            const cdLeftMs = Math.max(0, cdEndsAt - approxServerNow);
            const onCd = cdLeftMs > 0;
            const noSp = selfState.sp < skill.spCost;
            const disabled = !editMode && (onCd || noSp || selfState.hp <= 0);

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
                className={`relative w-10 h-10 sm:w-11 sm:h-11 rounded-lg border flex flex-col items-center justify-center transition overflow-hidden ${
                  isEditingThis
                    ? 'border-cyan-400 bg-fuchsia-950/60 ring-1 ring-cyan-400 cursor-pointer'
                    : disabled
                      ? 'border-slate-800 bg-slate-900/80 opacity-60 cursor-not-allowed'
                      : 'border-fuchsia-500/55 bg-fuchsia-950/45 hover:border-fuchsia-300 hover:bg-fuchsia-900/50 active:scale-95 cursor-pointer'
                }`}
              >
                <span className="absolute top-0.5 left-1 text-[9px] font-mono font-bold text-fuchsia-300">
                  {idx + 1}
                </span>
                <span className="text-base leading-none">{SKILL_ICON[slot.skillId]}</span>
                <span
                  className={`absolute bottom-0.5 right-1 text-[8px] font-mono font-bold ${
                    noSp ? 'text-rose-400' : 'text-sky-300'
                  }`}
                >
                  {skill.spCost}
                </span>

                {onCd && !editMode && (
                  <div className="absolute inset-0 bg-slate-950/80 flex items-center justify-center font-mono text-[11px] font-black text-amber-300">
                    {(cdLeftMs / 1000).toFixed(1)}
                  </div>
                )}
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
              className={`relative w-10 h-10 sm:w-11 sm:h-11 rounded-lg border flex flex-col items-center justify-center transition ${
                isEditingThis
                  ? 'border-cyan-400 bg-amber-950/50 ring-1 ring-cyan-400 cursor-pointer'
                  : disabled
                    ? 'border-slate-800 bg-slate-900/60 opacity-45 cursor-not-allowed'
                    : isEquipped
                      ? 'border-cyan-400 bg-cyan-950/55 hover:bg-cyan-900/50 active:scale-95 cursor-pointer'
                      : 'border-amber-500/45 bg-amber-950/35 hover:border-amber-300 hover:bg-amber-900/40 active:scale-95 cursor-pointer'
              }`}
            >
              <span className="absolute top-0.5 left-1 text-[9px] font-mono font-bold text-amber-300">
                {idx + 1}
              </span>
              {isEquipped && (
                <span className="absolute top-0.5 right-1 h-1.5 w-1.5 rounded-full bg-cyan-300" />
              )}
              <span className="text-base leading-none">{getItemIcon(slot.itemId)}</span>
              <span className="absolute bottom-0.5 right-1 text-[8px] font-mono font-bold text-cyan-200">
                {isEquip ? (upgradeLv > 0 ? `+${upgradeLv}` : 'EQ') : `×${qty}`}
              </span>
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
              ? 'border-cyan-400 bg-cyan-500/25 text-cyan-200'
              : 'border-slate-700/80 bg-slate-900/80 text-slate-400 hover:text-white hover:border-slate-500'
          }`}
        >
          ⚙
        </button>

        {onHide && (
          <button
            type="button"
            title="ซ่อนแถบคีย์ลัด 1–9"
            onClick={onHide}
            className="w-7 h-10 sm:h-11 rounded-lg border border-slate-800 bg-slate-900/70 flex items-center justify-center text-[11px] font-bold text-slate-500 hover:text-white hover:border-slate-600 transition cursor-pointer"
          >
            ✕
          </button>
        )}
      </div>

      {/* Ultra-slim key hint */}
      <div className="hidden md:block rounded-lg bg-slate-950/65 px-2.5 py-0.5 text-[10px] text-slate-400">
        1–9 คีย์ลัด • J อาชีพ • Q เควส • E เก็บของ • F NPC/วาร์ป • C สเตตัส • K สกิล • I กระเป๋า • O ตั้งค่า • F9 ซ่อน UI
      </div>
    </section>
  );
}
