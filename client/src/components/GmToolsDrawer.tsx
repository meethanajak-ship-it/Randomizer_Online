import { useState } from 'react';
import {
  FIELD_EVENTS,
  FIELD_EVENT_IDS,
  ITEMS,
  ITEM_IDS,
  JOBS,
  JOB_IDS,
  MAPS,
  MONSTERS,
  MONSTER_IDS,
  MUTATIONS,
  MUTATION_TYPES,
  OVERWORLD_MAP_IDS,
} from '@game/shared';
import type { FieldEventId, ItemId, JobId, MapId, MonsterId, MutationType } from '@game/shared';
import { RpgPanel } from './ui';

interface GmToolsDrawerProps {
  readonly currentMapId: MapId;
  readonly currentJob: JobId;
  readonly onRunCommand: (command: string) => void;
  readonly onClose: () => void;
}

export function GmToolsDrawer({
  currentMapId,
  currentJob,
  onRunCommand,
  onClose,
}: GmToolsDrawerProps) {
  const [selectedJob, setSelectedJob] = useState<JobId>(currentJob);
  const [selectedItem, setSelectedItem] = useState<ItemId>('chaos_dice');
  const [itemQty, setItemQty] = useState<number>(20);
  const [itemUpgrade, setItemUpgrade] = useState<number>(10);

  const [selectedMonster, setSelectedMonster] = useState<MonsterId>('oni_overlord');
  const [selectedMutation, setSelectedMutation] = useState<MutationType>('chaos');
  const [selectedEvent, setSelectedEvent] = useState<FieldEventId>('blood_moon');
  const [announceText, setAnnounceText] = useState<string>('');

  const itemDef = ITEMS[selectedItem];
  const isEquip = itemDef.effect.type === 'equip';

  return (
    <RpgPanel
      variant="modal"
      animate
      className="pointer-events-auto fixed top-20 right-4 z-40 w-80 max-h-[80vh] overflow-y-auto p-4 text-xs"
    >
      <div className="space-y-3.5">
      <div className="flex items-center justify-between border-b border-slate-800 pb-2">
        <div className="font-black text-amber-300 tracking-wide">👑 GM TEST TOOLS</div>
        <button
          type="button"
          onClick={onClose}
          className="rounded-lg border border-slate-700 bg-slate-900 px-2 py-0.5 text-[11px] font-bold text-slate-300 hover:text-white cursor-pointer"
        >
          ปิด
        </button>
      </div>

      {/* 1-Click God Mode & Utilities */}
      <div className="space-y-1.5">
        <div className="text-[10px] font-black uppercase tracking-wider text-slate-400">
          คำสั่งด่วนตัวละคร
        </div>
        <div className="grid grid-cols-2 gap-1.5">
          <button
            type="button"
            onClick={() => onRunCommand('/god')}
            className="rounded-xl bg-gradient-to-r from-amber-500 to-fuchsia-600 py-2 font-black text-white shadow hover:brightness-110 cursor-pointer"
          >
            ⚡ โหมดเทพ (/god)
          </button>
          <button
            type="button"
            onClick={() => onRunCommand('/heal')}
            className="rounded-xl border border-emerald-400/50 bg-emerald-500/20 py-2 font-black text-emerald-200 hover:bg-emerald-500/30 cursor-pointer"
          >
            ❤️ ฟื้นเต็ม (/heal)
          </button>
          <button
            type="button"
            onClick={() => onRunCommand('/gold 100000')}
            className="rounded-xl border border-amber-400/45 bg-amber-500/15 py-1.5 font-bold text-amber-200 hover:bg-amber-500/25 cursor-pointer"
          >
            💰 +100,000 G
          </button>
          <button
            type="button"
            onClick={() => onRunCommand('/affix legendary')}
            className="rounded-xl border border-fuchsia-400/45 bg-fuchsia-500/15 py-1.5 font-bold text-fuchsia-200 hover:bg-fuchsia-500/25 cursor-pointer"
          >
            🎲 Affix ตำนาน
          </button>
        </div>
      </div>

      {/* Instant Class Switch (/job) */}
      <div className="space-y-1.5 border-t border-slate-800 pt-2.5">
        <div className="text-[10px] font-black uppercase tracking-wider text-slate-400">
          เปลี่ยนอาชีพทดสอบ (/job) — 18 คลาส
        </div>
        <div className="flex gap-1.5">
          <select
            value={selectedJob}
            onChange={(e) => setSelectedJob(e.target.value as JobId)}
            className="flex-1 rounded-lg border border-slate-700 bg-slate-900 px-2 py-1.5 text-white"
          >
            {JOB_IDS.map((jid) => (
              <option key={jid} value={jid}>
                [C{JOBS[jid].tier}] {JOBS[jid].name} ({JOBS[jid].nameTh})
              </option>
            ))}
          </select>
          <button
            type="button"
            onClick={() => onRunCommand(`/job ${selectedJob}`)}
            className="rounded-lg bg-amber-500 px-3 py-1.5 font-black text-slate-950 hover:bg-amber-400 cursor-pointer shrink-0"
          >
            สลับ
          </button>
        </div>
      </div>

      {/* Spawn Items */}
      <div className="space-y-1.5 border-t border-slate-800 pt-2.5">
        <div className="text-[10px] font-black uppercase tracking-wider text-slate-400">
          เสกไอเทม (/give)
        </div>
        <select
          value={selectedItem}
          onChange={(e) => setSelectedItem(e.target.value as ItemId)}
          className="w-full rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-white"
        >
          {ITEM_IDS.map((id) => (
            <option key={id} value={id}>
              {ITEMS[id].name} ({ITEMS[id].nameTh})
            </option>
          ))}
        </select>
        <div className="grid grid-cols-2 gap-1.5">
          {isEquip ? (
            <label className="flex items-center justify-between gap-1 rounded-lg border border-slate-800 bg-slate-900 px-2 py-1 text-slate-300">
              <span>ตีบวก +</span>
              <input
                type="number"
                min={0}
                max={10}
                value={itemUpgrade}
                onChange={(e) => setItemUpgrade(Number(e.target.value) || 0)}
                className="w-12 bg-transparent text-right font-mono font-bold text-amber-300 outline-none"
              />
            </label>
          ) : (
            <label className="flex items-center justify-between gap-1 rounded-lg border border-slate-800 bg-slate-900 px-2 py-1 text-slate-300">
              <span>จำนวน</span>
              <input
                type="number"
                min={1}
                max={itemDef.maxStack}
                value={itemQty}
                onChange={(e) => setItemQty(Number(e.target.value) || 1)}
                className="w-14 bg-transparent text-right font-mono font-bold text-cyan-300 outline-none"
              />
            </label>
          )}
          <button
            type="button"
            onClick={() =>
              onRunCommand(
                isEquip
                  ? `/give ${selectedItem} 1 ${itemUpgrade}`
                  : `/give ${selectedItem} ${itemQty}`,
              )
            }
            className="rounded-lg bg-cyan-600 py-1.5 font-black text-white hover:bg-cyan-500 cursor-pointer"
          >
            🎁 เสกเข้ากระเป๋า
          </button>
        </div>
      </div>

      {/* Spawn Monsters */}
      <div className="space-y-1.5 border-t border-slate-800 pt-2.5">
        <div className="text-[10px] font-black uppercase tracking-wider text-slate-400">
          เสกมอนสเตอร์ (/spawn)
        </div>
        <div className="grid grid-cols-2 gap-1.5">
          <select
            value={selectedMonster}
            onChange={(e) => setSelectedMonster(e.target.value as MonsterId)}
            className="rounded-lg border border-slate-700 bg-slate-900 px-2 py-1.5 text-white"
          >
            {MONSTER_IDS.map((id) => {
              const m = MONSTERS[id];
              const tag = m.tier === 'boss' ? '🔥' : m.tier === 'miniboss' ? '👑' : '👾';
              return (
                <option key={id} value={id}>
                  {tag} {m.name} (LV.{m.level})
                </option>
              );
            })}
          </select>
          <select
            value={selectedMutation}
            onChange={(e) => setSelectedMutation(e.target.value as MutationType)}
            className="rounded-lg border border-slate-700 bg-slate-900 px-2 py-1.5 text-white"
          >
            {MUTATION_TYPES.map((mut) => (
              <option key={mut} value={mut}>
                {MUTATIONS[mut].name}
              </option>
            ))}
          </select>
        </div>
        <div className="grid grid-cols-2 gap-1.5">
          <button
            type="button"
            onClick={() => onRunCommand(`/spawn ${selectedMonster} ${selectedMutation}`)}
            className="rounded-lg bg-rose-600 py-1.5 font-black text-white hover:bg-rose-500 cursor-pointer"
          >
            👹 เสกใกล้ตัว
          </button>
          <button
            type="button"
            onClick={() => onRunCommand('/clear')}
            className="rounded-lg border border-slate-700 bg-slate-900 py-1.5 font-bold text-slate-300 hover:text-white cursor-pointer"
          >
            🧹 ล้างมอนเสก
          </button>
        </div>
      </div>

      {/* Field Shift & Teleport */}
      <div className="space-y-1.5 border-t border-slate-800 pt-2.5">
        <div className="text-[10px] font-black uppercase tracking-wider text-slate-400">
          Chaos Field Shift & วาร์ปแมป
        </div>
        <div className="flex gap-1.5">
          <select
            value={selectedEvent}
            onChange={(e) => setSelectedEvent(e.target.value as FieldEventId)}
            className="flex-1 rounded-lg border border-slate-700 bg-slate-900 px-2 py-1.5 text-white"
          >
            {FIELD_EVENT_IDS.map((ev) => (
              <option key={ev} value={ev}>
                {FIELD_EVENTS[ev].name}
              </option>
            ))}
          </select>
          <button
            type="button"
            onClick={() => onRunCommand(`/event ${selectedEvent}`)}
            className="rounded-lg bg-fuchsia-600 px-3 py-1.5 font-black text-white hover:bg-fuchsia-500 cursor-pointer shrink-0"
          >
            สลับกฎ
          </button>
        </div>
        <div className="grid grid-cols-3 gap-1.5">
          {OVERWORLD_MAP_IDS.map((mapId) => (
            <button
              key={mapId}
              type="button"
              title={MAPS[mapId].nameTh ?? MAPS[mapId].name}
              onClick={() => onRunCommand(`/tp ${mapId}`)}
              className={`rounded-lg border py-1.5 px-1 text-[10px] font-bold cursor-pointer truncate ${
                currentMapId === mapId
                  ? 'border-cyan-400 bg-cyan-500/20 text-cyan-200'
                  : 'border-slate-700 bg-slate-900 text-slate-300 hover:border-cyan-400/60'
              }`}
            >
              {mapId === 'starter_town_00'
                ? '🏘️ เมือง'
                : mapId === 'rift_nexus_01'
                  ? '🌿 แฟนตาซี'
                  : mapId === 'cyber_shrine_02'
                    ? '🌸 ซามูไร'
                    : mapId === 'scifi_citadel_03'
                      ? '🤖 ไซไฟ'
                      : mapId === 'demon_abyss_04'
                        ? '👹 ปีศาจ'
                        : '🕹️ เรโทร'}
            </button>
          ))}
        </div>
      </div>

      {/* Global Announcement */}
      <div className="space-y-1.5 border-t border-slate-800 pt-2.5">
        <div className="text-[10px] font-black uppercase tracking-wider text-slate-400">
          ประกาศทั้งเซิร์ฟ (/announce)
        </div>
        <div className="flex gap-1.5">
          <input
            type="text"
            value={announceText}
            onChange={(e) => setAnnounceText(e.target.value)}
            placeholder="พิมพ์ข้อความประกาศ..."
            className="flex-1 rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-white placeholder-slate-500 outline-none focus:border-amber-400"
          />
          <button
            type="button"
            onClick={() => {
              const txt = announceText.trim();
              if (!txt) return;
              onRunCommand(`/announce ${txt}`);
              setAnnounceText('');
            }}
            className="rounded-lg bg-amber-500 px-3 py-1.5 font-black text-slate-950 hover:bg-amber-400 cursor-pointer shrink-0"
          >
            ส่ง
          </button>
        </div>
      </div>
      </div>
    </RpgPanel>
  );
}
