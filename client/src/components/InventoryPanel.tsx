import {
  HOTBAR_SLOT_COUNT,
  ITEMS,
  MODIFIER_KEYS,
  canJobEquip,
  mergeModifiers,
  upgradeBonusForSlot,
} from '@game/shared';
import type { HotbarSlot, ItemId, ModifierKey, Modifiers, SelfState } from '@game/shared';
import { soundEngine } from '../lib/audio';
import type { GameClientSocket } from '../lib/socket';

interface InventoryPanelProps {
  readonly socket: GameClientSocket;
  readonly selfState: SelfState;
  readonly onSetHotbarSlot: (slotIndex: number, slot: HotbarSlot) => void;
  readonly onClose: () => void;
}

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

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-sm p-4"
      onClick={onClose}
    >
      <div
        className="w-full max-w-2xl rounded-2xl border border-slate-700 bg-slate-950/95 p-5 sm:p-6 shadow-2xl max-h-[88vh] flex flex-col"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between gap-3 border-b border-slate-800 pb-4">
          <div>
            <h2 className="text-lg font-black text-white flex items-center gap-2">
              🎒 กระเป๋าและอุปกรณ์ ({selfState.inventory.length})
              <span className="rounded bg-amber-500/20 border border-amber-400/40 px-2 py-0.5 text-xs font-bold text-amber-300">
                {selfState.gold.toLocaleString()} G
              </span>
            </h2>
            <p className="text-xs text-slate-400 mt-0.5">
              กดใช้ยา สวมใส่อาวุธ/เครื่องประดับ หรือตรวจสอบไอเทมที่ดรอปจากมอนสเตอร์
            </p>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="rounded-xl border border-slate-700 bg-slate-900 px-3.5 py-2 text-xs font-bold text-slate-200 hover:border-cyan-400 cursor-pointer"
          >
            ปิด [I]
          </button>
        </div>

        <div className="mt-4 flex-1 overflow-y-auto pr-1">
          {selfState.inventory.length === 0 ? (
            <p className="text-sm text-slate-500 italic py-12 text-center">
              ยังไม่มีไอเทมในกระเป๋า — ออกล่ามอนสเตอร์แล้วเก็บของดรอปบนพื้น!
            </p>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {selfState.inventory.map((entry) => {
                const def = ITEMS[entry.itemId];
                const isEquip = def.effect.type === 'equip';
                const isConsumable =
                  def.effect.type === 'heal_hp' || def.effect.type === 'heal_sp';
                const canEquipForJob =
                  def.effect.type === 'equip' && canJobEquip(selfState.job, def.effect.jobs);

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
                          <div className="font-bold text-white truncate flex items-center gap-1.5">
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
                          </div>
                          <div className="text-[11px] text-slate-400">{def.nameTh}</div>
                        </div>
                        <span className="font-mono font-bold text-cyan-300 shrink-0">
                          ×{entry.quantity}
                        </span>
                      </div>
                      <p className="mt-1.5 text-[11px] text-slate-400">{def.description}</p>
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
      </div>
    </div>
  );
}
