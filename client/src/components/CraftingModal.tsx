import { useState } from 'react';
import {
  CRAFT_RECIPES,
  CRAFT_RECIPE_IDS,
  DEFAULT_LIFE_SKILLS,
  ITEMS,
  LIFE_SKILL_KEYS,
  LIFE_SKILL_LABELS,
  MOUNTS,
  MOUNT_IDS,
} from '@game/shared';
import type { CraftRecipeId, SelfState } from '@game/shared';
import { soundEngine } from '../lib/audio';
import { requestWithAck, type GameClientSocket } from '../lib/socket';

interface CraftingModalProps {
  readonly socket: GameClientSocket;
  readonly selfState: SelfState;
  readonly onClose: () => void;
}

export function CraftingModal({ socket, selfState, onClose }: CraftingModalProps) {
  const [busyId, setBusyId] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{ kind: 'ok' | 'err'; text: string } | null>(null);

  const lifeSkills = selfState.lifeSkills ?? DEFAULT_LIFE_SKILLS;
  const getQty = (itemId: string): number =>
    selfState.inventory.find((e) => e.itemId === itemId)?.quantity ?? 0;

  const handleCraft = async (recipeId: CraftRecipeId): Promise<void> => {
    setBusyId(recipeId);
    setFeedback(null);
    const res = await requestWithAck<SelfState>((ack) =>
      socket.emit('craft:item', { recipeId }, ack),
    );
    setBusyId(null);
    if (!res.ok) {
      setFeedback({ kind: 'err', text: res.error });
    } else {
      soundEngine.play('levelUp');
      const r = CRAFT_RECIPES[recipeId];
      setFeedback({
        kind: 'ok',
        text: `🔨 คราฟต์สำเร็จ! ได้รับ ${ITEMS[r.outputItemId].nameTh} ×${r.outputQuantity} (สกิลคราฟต์เพิ่มขึ้น!)`,
      });
    }
  };

  const handleBuyMount = async (itemId: typeof MOUNTS[keyof typeof MOUNTS]['itemId']): Promise<void> => {
    setBusyId(itemId);
    setFeedback(null);
    const res = await requestWithAck<SelfState>((ack) =>
      socket.emit('shop:buy', { itemId, quantity: 1 }, ack),
    );
    setBusyId(null);
    if (!res.ok) {
      setFeedback({ kind: 'err', text: res.error });
    } else {
      soundEngine.play('levelUp');
      setFeedback({
        kind: 'ok',
        text: `🐎 ซื้อ ${ITEMS[itemId].nameTh} สำเร็จ! กดปุ่ม [R] เพื่อขึ้นขี่ได้เลย!`,
      });
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 backdrop-blur-sm p-4"
      onClick={onClose}
    >
      <div
        className="w-full max-w-4xl max-h-[90vh] flex flex-col rounded-2xl border border-emerald-400/50 bg-slate-950/95 p-5 sm:p-6 shadow-[0_0_50px_rgba(52,211,153,0.2)]"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-800 pb-3.5">
          <div>
            <h2 className="text-lg sm:text-xl font-black text-emerald-300 flex items-center gap-2">
              🔨 โต๊ะคราฟต์ & คอกสัตว์ขี่ (Artisan Rowan)
              <span className="rounded bg-amber-500/20 border border-amber-400/40 px-2.5 py-0.5 text-xs font-black text-amber-200">
                {selfState.gold.toLocaleString()} G
              </span>
            </h2>
            <p className="text-xs text-slate-400 mt-0.5">
              คลิกตัดต้นไม้ 🪓 ขุดแร่ ⛏️ และเก็บสมุนไพร 🌿 นอกเมือง แล้วนำมาคราฟต์ยาใหญ่, Chaos Dice และสัตว์ขี่ที่นี่!
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-xl border border-slate-700 bg-slate-900 px-3.5 py-2 text-xs font-bold text-slate-200 hover:border-emerald-400 cursor-pointer"
          >
            ปิด [Esc]
          </button>
        </div>

        {/* Life Skills Bar */}
        <div className="mt-3.5 grid grid-cols-2 sm:grid-cols-4 gap-2">
          {LIFE_SKILL_KEYS.map((key) => {
            const meta = LIFE_SKILL_LABELS[key];
            return (
              <div
                key={key}
                className="rounded-xl border border-slate-800 bg-slate-900/80 px-3 py-2 flex items-center justify-between text-xs"
              >
                <span className="font-bold text-slate-200">
                  {meta.icon} {meta.nameTh}
                </span>
                <span className="font-mono font-black text-emerald-300">LV.{lifeSkills[key]}</span>
              </div>
            );
          })}
        </div>

        {feedback && (
          <div
            className={`mt-3 rounded-xl border px-3.5 py-2 text-xs font-bold ${
              feedback.kind === 'ok'
                ? 'border-emerald-500/45 bg-emerald-500/15 text-emerald-200'
                : 'border-rose-500/45 bg-rose-500/15 text-rose-200'
            }`}
          >
            {feedback.text}
          </div>
        )}

        <div className="mt-4 flex-1 overflow-y-auto space-y-4 pr-1">
          {/* Quick Direct Buy Mounts */}
          <div>
            <div className="text-xs font-black text-amber-300 mb-2">
              🐎 ซื้อสัตว์ขี่ด่วนด้วย Gold (หรือคราฟต์ประหยัดกว่าด้านล่าง — กด [R] เพื่อขี่/ลง)
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
              {MOUNT_IDS.map((mId) => {
                const m = MOUNTS[mId];
                const itemDef = ITEMS[m.itemId];
                const owned = getQty(m.itemId) > 0;
                const price = itemDef.buyPrice ?? 0;
                return (
                  <div
                    key={mId}
                    className="rounded-xl border border-amber-500/35 bg-amber-950/15 p-3 flex flex-col justify-between gap-2 text-xs"
                  >
                    <div>
                      <div className="font-black text-white">{m.name}</div>
                      <div className="text-[11px] text-amber-200">{m.nameTh}</div>
                    </div>
                    <button
                      type="button"
                      disabled={owned || busyId !== null || selfState.gold < price}
                      onClick={() => void handleBuyMount(m.itemId)}
                      className="w-full rounded-lg bg-amber-500 py-1.5 text-[11px] font-black text-slate-950 hover:bg-amber-400 disabled:opacity-40 cursor-pointer"
                    >
                      {owned ? '✓ มีสัตว์ขี่นี้แล้ว [R]' : `ซื้อ ${price.toLocaleString()} G`}
                    </button>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Crafting Recipes */}
          <div>
            <div className="text-xs font-black text-emerald-300 mb-2">
              🔨 สูตรคราฟต์สายชีวิต ({CRAFT_RECIPE_IDS.length} สูตร)
            </div>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
              {CRAFT_RECIPE_IDS.map((id) => {
                const r = CRAFT_RECIPES[id];
                const lvOk = lifeSkills.crafting >= r.requiredCraftingLevel;
                const goldOk = selfState.gold >= r.goldCost;
                const ingOk = r.ingredients.every((ing) => getQty(ing.itemId) >= ing.quantity);
                const outDef = ITEMS[r.outputItemId];
                const alreadyOwnedUnique = !outDef.stackable && getQty(r.outputItemId) > 0;
                const canCraft = !alreadyOwnedUnique && lvOk && goldOk && ingOk && busyId === null;

                return (
                  <div
                    key={id}
                    className="rounded-xl border border-slate-800 bg-slate-900/75 p-3.5 flex flex-col justify-between gap-2.5 text-xs"
                  >
                    <div>
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <div className="font-black text-white">{r.nameTh}</div>
                          <div className="text-[10px] text-slate-400">{r.name}</div>
                        </div>
                        <span
                          className={`rounded px-1.5 py-0.5 text-[10px] font-bold shrink-0 ${
                            lvOk
                              ? 'bg-emerald-500/20 text-emerald-300'
                              : 'bg-rose-500/20 text-rose-300'
                          }`}
                        >
                          คราฟต์ LV.{r.requiredCraftingLevel}+
                        </span>
                      </div>
                      <p className="text-[11px] text-slate-300 mt-1">{r.description}</p>

                      <div className="mt-2 flex flex-wrap gap-1.5 text-[10px]">
                        {r.ingredients.map((ing) => {
                          const have = getQty(ing.itemId);
                          const enough = have >= ing.quantity;
                          return (
                            <span
                              key={ing.itemId}
                              className={`rounded border px-1.5 py-0.5 font-bold ${
                                enough
                                  ? 'border-emerald-500/40 bg-emerald-950/40 text-emerald-200'
                                  : 'border-rose-500/40 bg-rose-950/40 text-rose-300'
                              }`}
                            >
                              {ITEMS[ing.itemId].nameTh} {have}/{ing.quantity}
                            </span>
                          );
                        })}
                        <span
                          className={`rounded border px-1.5 py-0.5 font-mono font-bold ${
                            goldOk
                              ? 'border-amber-400/40 bg-amber-950/40 text-amber-200'
                              : 'border-rose-500/40 bg-rose-950/40 text-rose-300'
                          }`}
                        >
                          {r.goldCost.toLocaleString()} G
                        </span>
                      </div>
                    </div>

                    <button
                      type="button"
                      disabled={!canCraft}
                      onClick={() => void handleCraft(id)}
                      className="w-full rounded-lg bg-gradient-to-r from-emerald-500 to-cyan-500 py-1.5 text-xs font-black text-slate-950 hover:brightness-110 disabled:opacity-35 cursor-pointer"
                    >
                      {alreadyOwnedUnique
                        ? '✓ มีไอเทมนี้แล้ว'
                        : busyId === id
                          ? 'กำลังคราฟต์...'
                          : '🔨 คราฟต์เลย'}
                    </button>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
