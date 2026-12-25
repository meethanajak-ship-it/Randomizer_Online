import { useState, type FormEvent } from 'react';
import {
  CHARACTER_NAME_PATTERN,
  GAME_TITLE,
  JOBS,
  MAX_CHARACTER_SLOTS,
  SKILLS,
  STARTER_JOB_IDS,
  STAT_KEYS,
} from '@game/shared';
import type { CharacterSummary, CreateCharacterPayload, StarterJobId } from '@game/shared';
import { PixelAvatar } from './PixelAvatar';

export type SocketStatus = 'connecting' | 'connected' | 'disconnected' | 'error';

interface CharacterSelectScreenProps {
  readonly email: string;
  readonly socketStatus: SocketStatus;
  readonly socketError: string | null;
  readonly characters: readonly CharacterSummary[];
  readonly loading: boolean;
  readonly busyCharacterId: string | null;
  readonly onReconnect: () => void;
  readonly onRefresh: () => void;
  readonly onCreateCharacter: (payload: CreateCharacterPayload) => Promise<string | null>;
  readonly onDeleteCharacter: (characterId: string) => Promise<string | null>;
  readonly onSelectCharacter: (characterId: string) => Promise<string | null>;
  readonly onLogout: () => void;
}

const SLOTS = Array.from({ length: MAX_CHARACTER_SLOTS }, (_, index) => index + 1);

const STATUS_BADGE: Readonly<Record<SocketStatus, { label: string; dot: string; text: string }>> = {
  connecting: {
    label: 'กำลังเชื่อมต่อเซิร์ฟเวอร์...',
    dot: 'bg-amber-400 animate-pulse',
    text: 'text-amber-300',
  },
  connected: {
    label: 'เชื่อมต่อเซิร์ฟเวอร์แล้ว (JWT Verified)',
    dot: 'bg-emerald-400',
    text: 'text-emerald-300',
  },
  disconnected: {
    label: 'ขาดการเชื่อมต่อเซิร์ฟเวอร์',
    dot: 'bg-slate-400',
    text: 'text-slate-300',
  },
  error: {
    label: 'เชื่อมต่อเซิร์ฟเวอร์ไม่สำเร็จ',
    dot: 'bg-rose-500',
    text: 'text-rose-300',
  },
};

export function CharacterSelectScreen({
  email,
  socketStatus,
  socketError,
  characters,
  loading,
  busyCharacterId,
  onReconnect,
  onRefresh,
  onCreateCharacter,
  onDeleteCharacter,
  onSelectCharacter,
  onLogout,
}: CharacterSelectScreenProps) {
  const [creatingSlot, setCreatingSlot] = useState<number | null>(null);
  const [newName, setNewName] = useState('');
  const [newJob, setNewJob] = useState<StarterJobId>('drifter');
  const [createError, setCreateError] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);

  const [deletingChar, setDeletingChar] = useState<CharacterSummary | null>(null);
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const [deleting, setDeleting] = useState(false);

  const [actionError, setActionError] = useState<string | null>(null);

  const badge = STATUS_BADGE[socketStatus];
  const isConnected = socketStatus === 'connected';
  const trimmedName = newName.trim();
  const isNameValid = CHARACTER_NAME_PATTERN.test(trimmedName);

  const openCreateModal = (slot: number): void => {
    setCreatingSlot(slot);
    setNewName('');
    setNewJob('drifter');
    setCreateError(null);
  };

  const handleCreateSubmit = async (event: FormEvent<HTMLFormElement>): Promise<void> => {
    event.preventDefault();
    if (creatingSlot === null) return;
    if (!isNameValid) {
      setCreateError('ชื่อตัวละครต้องยาว 3–16 ตัวอักษร (อังกฤษ ไทย ตัวเลข หรือ _ เท่านั้น)');
      return;
    }

    setCreating(true);
    setCreateError(null);
    const err = await onCreateCharacter({
      slot: creatingSlot,
      name: trimmedName,
      job: newJob,
    });
    setCreating(false);

    if (err) {
      setCreateError(err);
    } else {
      setCreatingSlot(null);
    }
  };

  const handleConfirmDelete = async (): Promise<void> => {
    if (!deletingChar) return;
    setDeleting(true);
    setDeleteError(null);
    const err = await onDeleteCharacter(deletingChar.id);
    setDeleting(false);

    if (err) {
      setDeleteError(err);
    } else {
      setDeletingChar(null);
    }
  };

  const handleEnterGame = async (characterId: string): Promise<void> => {
    setActionError(null);
    const err = await onSelectCharacter(characterId);
    if (err) setActionError(err);
  };

  const selectedJobDef = JOBS[newJob];
  const selectedSkill = SKILLS[selectedJobDef.signatureSkill];

  return (
    <div className="min-h-screen flex flex-col">
      {/* Top Bar */}
      <header className="border-b border-slate-800/80 bg-slate-950/80 backdrop-blur-md">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 py-4 flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="text-xl sm:text-2xl font-black tracking-wider text-transparent bg-clip-text bg-gradient-to-r from-amber-300 via-fuchsia-400 to-cyan-300">
              {GAME_TITLE}
            </h1>
            <div className="mt-0.5 flex items-center gap-2 text-xs">
              <span className={`inline-block h-2 w-2 rounded-full ${badge.dot}`} />
              <span className={badge.text}>{badge.label}</span>
            </div>
          </div>

          <div className="flex items-center gap-2.5 flex-wrap">
            <span className="rounded-lg border border-slate-800 bg-slate-900/80 px-3 py-1.5 text-xs text-slate-300">
              {email}
            </span>
            {!isConnected && (
              <button
                type="button"
                onClick={onReconnect}
                className="rounded-lg border border-cyan-500/40 bg-cyan-500/15 px-3 py-1.5 text-xs font-bold text-cyan-200 hover:bg-cyan-500/25 cursor-pointer"
              >
                เชื่อมต่อใหม่
              </button>
            )}
            <button
              type="button"
              onClick={onLogout}
              className="rounded-lg border border-slate-700 bg-slate-900 px-3 py-1.5 text-xs font-semibold text-slate-300 hover:border-rose-500/50 hover:text-rose-200 transition cursor-pointer"
            >
              ออกจากระบบ
            </button>
          </div>
        </div>
      </header>

      {/* Main Content */}
      <main className="flex-1 max-w-6xl w-full mx-auto px-4 sm:px-6 py-8">
        <div className="flex flex-wrap items-end justify-between gap-3 mb-6">
          <div>
            <h2 className="text-2xl font-extrabold text-white">เลือกตัวละคร</h2>
            <p className="text-sm text-slate-400">
              สร้างได้สูงสุด {MAX_CHARACTER_SLOTS} ตัวละครต่อบัญชี เลือกจาก 6 สายอาชีพเริ่มต้น (เปลี่ยนคลาสได้ 3 ขั้น รวม 18 อาชีพ)
            </p>
          </div>
          {isConnected && (
            <button
              type="button"
              onClick={onRefresh}
              disabled={loading}
              className="rounded-lg border border-slate-700 bg-slate-900/90 px-3 py-1.5 text-xs font-semibold text-slate-300 hover:border-cyan-400/50 hover:text-white disabled:opacity-50 cursor-pointer"
            >
              {loading ? 'กำลังโหลด...' : 'รีเฟรชรายชื่อ'}
            </button>
          )}
        </div>

        {socketError && (
          <div className="mb-6 rounded-xl border border-rose-500/40 bg-rose-500/15 px-4 py-3 text-sm text-rose-200">
            <span className="font-bold">ข้อผิดพลาดการเชื่อมต่อ: </span>
            {socketError}
          </div>
        )}

        {actionError && (
          <div className="mb-6 rounded-xl border border-rose-500/40 bg-rose-500/15 px-4 py-3 text-sm text-rose-200">
            {actionError}
          </div>
        )}

        {/* 3 Character Slots */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
          {SLOTS.map((slot) => {
            const character = characters.find((c) => c.slot === slot);

            if (!character) {
              return (
                <div
                  key={slot}
                  className="rounded-2xl border-2 border-dashed border-slate-700/80 bg-slate-950/50 p-6 flex flex-col items-center justify-center min-h-[340px] text-center hover:border-cyan-400/50 transition"
                >
                  <div className="text-xs font-bold uppercase tracking-widest text-slate-500 mb-3">
                    Slot {slot}
                  </div>
                  <div className="h-20 w-20 rounded-2xl border border-slate-800 bg-slate-900/70 flex items-center justify-center text-3xl text-slate-500 mb-4">
                    +
                  </div>
                  <p className="text-sm text-slate-400 mb-5">ช่องว่างสำหรับนักผจญภัยคนใหม่</p>
                  <button
                    type="button"
                    disabled={!isConnected || loading}
                    onClick={() => openCreateModal(slot)}
                    className="rounded-xl bg-gradient-to-r from-fuchsia-600 to-cyan-600 px-5 py-2.5 text-sm font-bold text-white shadow hover:brightness-110 disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer"
                  >
                    + สร้างตัวละครใหม่
                  </button>
                </div>
              );
            }

            const job = JOBS[character.job];
            const isBusy = busyCharacterId === character.id;

            return (
              <article
                key={slot}
                className="rounded-2xl border border-slate-700/80 bg-slate-950/85 backdrop-blur-md p-6 flex flex-col justify-between min-h-[340px] shadow-xl relative overflow-hidden"
              >
                <div
                  className="absolute inset-x-0 top-0 h-1"
                  style={{
                    background: `linear-gradient(90deg, ${job.palette.primary}, ${job.palette.accent})`,
                  }}
                />

                <div>
                  <div className="flex items-center justify-between text-xs text-slate-400 mb-4">
                    <span className="font-bold uppercase tracking-widest">Slot {slot}</span>
                    {character.hasAffix && (
                      <span className="rounded-full border border-fuchsia-400/40 bg-fuchsia-500/15 px-2.5 py-0.5 text-[11px] font-semibold text-fuchsia-300">
                        Chaos Affix
                      </span>
                    )}
                  </div>

                  <div className="flex flex-col items-center text-center">
                    <div
                      className="rounded-2xl p-3 border border-white/10 shadow-inner"
                      style={{
                        background: `radial-gradient(circle, ${job.palette.primary}33 0%, rgba(15,23,42,0.85) 75%)`,
                      }}
                    >
                      <PixelAvatar job={character.job} size={96} />
                    </div>

                    <h3 className="mt-4 text-xl font-black text-white">{character.name}</h3>
                    <p className="text-xs font-semibold text-cyan-300 mt-0.5">
                      {job.name} <span className="text-slate-400">({job.nameTh})</span>
                    </p>

                    <div className="mt-4 w-full grid grid-cols-2 gap-2">
                      <div className="rounded-xl border border-slate-800 bg-slate-900/80 py-2">
                        <div className="text-[11px] text-slate-400">Base LV</div>
                        <div className="text-lg font-black text-amber-300">
                          {character.baseLevel}
                        </div>
                      </div>
                      <div className="rounded-xl border border-slate-800 bg-slate-900/80 py-2">
                        <div className="text-[11px] text-slate-400">Job LV</div>
                        <div className="text-lg font-black text-cyan-300">
                          {character.jobLevel}
                        </div>
                      </div>
                    </div>
                  </div>
                </div>

                <div className="mt-5 flex gap-2">
                  <button
                    type="button"
                    disabled={!isConnected || isBusy}
                    onClick={() => void handleEnterGame(character.id)}
                    className="flex-1 rounded-xl bg-gradient-to-r from-amber-500 via-fuchsia-600 to-cyan-600 py-2.5 text-sm font-black text-white shadow hover:brightness-110 disabled:opacity-50 cursor-pointer"
                  >
                    {isBusy ? 'กำลังเข้าสู่โลก...' : 'เข้าสู่เกม'}
                  </button>
                  <button
                    type="button"
                    disabled={!isConnected || isBusy}
                    onClick={() => {
                      setDeleteError(null);
                      setDeletingChar(character);
                    }}
                    className="rounded-xl border border-rose-500/40 bg-rose-500/10 px-3.5 py-2.5 text-xs font-bold text-rose-300 hover:bg-rose-500/20 disabled:opacity-40 cursor-pointer"
                  >
                    ลบ
                  </button>
                </div>
              </article>
            );
          })}
        </div>
      </main>

      {/* Create Character Modal */}
      {creatingSlot !== null && (
        <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4 overflow-y-auto">
          <div className="w-full max-w-3xl rounded-2xl border border-slate-700 bg-slate-950 p-6 shadow-2xl my-auto">
            <div className="flex items-center justify-between border-b border-slate-800 pb-4">
              <div>
                <h3 className="text-xl font-black text-white">
                  สร้างตัวละครใหม่ (Slot {creatingSlot})
                </h3>
                <p className="text-xs text-slate-400 mt-0.5">
                  ตั้งชื่อและเลือก 1 ใน 6 สายอาชีพเริ่มต้น (เปลี่ยนคลาสได้ถึง Tier 3 สไตล์ RO × MapleStory)
                </p>
              </div>
              <button
                type="button"
                onClick={() => setCreatingSlot(null)}
                className="rounded-lg border border-slate-700 px-3 py-1 text-xs font-bold text-slate-300 hover:text-white cursor-pointer"
              >
                ปิด
              </button>
            </div>

            <form onSubmit={(e) => void handleCreateSubmit(e)} className="mt-5 space-y-5">
              <div>
                <label htmlFor="char-name" className="block text-xs font-bold text-slate-300 mb-1.5">
                  ชื่อตัวละคร (3–16 ตัวอักษร: อังกฤษ ไทย ตัวเลข หรือ _)
                </label>
                <input
                  id="char-name"
                  type="text"
                  maxLength={16}
                  required
                  value={newName}
                  onChange={(e) => setNewName(e.target.value)}
                  placeholder="เช่น NeonBlade99 หรือ ซามูไรมิติ"
                  className="w-full rounded-xl border border-slate-700 bg-slate-900 px-4 py-2.5 text-sm text-white placeholder-slate-500 focus:border-cyan-400 focus:outline-none focus:ring-2 focus:ring-cyan-400/30"
                />
                {newName.length > 0 && !isNameValid && (
                  <p className="mt-1 text-xs text-amber-300">
                    ใช้ได้เฉพาะอักษรอังกฤษ ไทย ตัวเลข และ _ ความยาว 3–16 ตัวอักษร (ห้ามเว้นวรรค)
                  </p>
                )}
              </div>

              {/* 6 Starter Job Cards */}
              <div>
                <div className="text-xs font-bold text-slate-300 mb-2">
                  เลือกสายอาชีพเริ่มต้น ({STARTER_JOB_IDS.length} สาย)
                </div>
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
                  {STARTER_JOB_IDS.map((jobId) => {
                    const job = JOBS[jobId];
                    const active = newJob === jobId;
                    const tier2Id = job.advancesTo[0];
                    const tier3Id = tier2Id ? JOBS[tier2Id].advancesTo[0] : undefined;
                    return (
                      <button
                        key={jobId}
                        type="button"
                        onClick={() => setNewJob(jobId)}
                        className={`rounded-xl border p-2.5 text-center transition cursor-pointer flex flex-col items-center ${
                          active
                            ? 'border-cyan-400 bg-cyan-500/15 shadow-[0_0_20px_rgba(34,211,238,0.2)]'
                            : 'border-slate-800 bg-slate-900/70 hover:border-slate-600'
                        }`}
                      >
                        <PixelAvatar job={jobId} size={52} />
                        <div className="mt-1.5 text-xs font-extrabold text-white">{job.name}</div>
                        <div className="text-[10px] text-slate-400">{job.nameTh}</div>
                        {tier2Id && tier3Id && (
                          <div className="mt-1 text-[9px] text-amber-300/90 truncate max-w-full">
                            → {JOBS[tier2Id].name} → {JOBS[tier3Id].name}
                          </div>
                        )}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Selected Job Details */}
              <div className="rounded-xl border border-slate-800 bg-slate-900/80 p-4 grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <div className="flex items-center gap-3">
                    <PixelAvatar job={newJob} size={52} />
                    <div>
                      <div className="font-black text-white">{selectedJobDef.name}</div>
                      <div className="text-xs text-cyan-300">{selectedJobDef.nameTh}</div>
                    </div>
                  </div>
                  <p className="mt-2.5 text-xs text-slate-400">{selectedJobDef.theme}</p>
                  <div className="mt-3 flex flex-wrap gap-1.5 text-[11px]">
                    <span className="rounded-md bg-slate-800 px-2 py-0.5 text-slate-200">
                      {selectedJobDef.attackKind === 'magic' ? 'โจมตีเวท' : 'โจมตีกายภาพ'}
                    </span>
                    <span className="rounded-md bg-slate-800 px-2 py-0.5 text-slate-200">
                      {selectedJobDef.ranged ? 'ระยะไกล' : 'ระยะประชิด'}
                    </span>
                    <span className="rounded-md bg-slate-800 px-2 py-0.5 text-amber-300">
                      Base ASPD {selectedJobDef.baseAspd}
                    </span>
                  </div>
                  <div className="mt-3 rounded-lg border border-fuchsia-500/25 bg-fuchsia-500/10 p-2.5 text-xs">
                    <div className="font-bold text-fuchsia-300">
                      สกิลประจำอาชีพ: {selectedSkill.name} ({selectedSkill.nameTh})
                    </div>
                    <div className="text-[11px] text-slate-300 mt-0.5">
                      SP {selectedSkill.spCost} • CD {selectedSkill.cooldownMs / 1000}s
                      {selectedSkill.castTimeMs > 0
                        ? ` • Cast ${selectedSkill.castTimeMs / 1000}s`
                        : ' • Instant'}
                    </div>
                  </div>
                </div>

                <div>
                  <div className="text-xs font-bold text-slate-300 mb-2">ค่า Status เริ่มต้น</div>
                  <div className="space-y-1.5">
                    {STAT_KEYS.map((key) => {
                      const val = selectedJobDef.baseStats[key];
                      const pct = Math.min(100, (val / 10) * 100);
                      return (
                        <div key={key} className="flex items-center gap-2 text-xs">
                          <span className="w-9 font-mono font-bold uppercase text-slate-400">
                            {key}
                          </span>
                          <div className="flex-1 h-2 rounded-full bg-slate-800 overflow-hidden">
                            <div
                              className="h-full rounded-full bg-gradient-to-r from-fuchsia-500 to-cyan-400"
                              style={{ width: `${pct}%` }}
                            />
                          </div>
                          <span className="w-6 text-right font-mono font-bold text-white">
                            {val}
                          </span>
                        </div>
                      );
                    })}
                  </div>
                </div>
              </div>

              {createError && (
                <div className="rounded-xl border border-rose-500/40 bg-rose-500/15 px-4 py-2.5 text-xs sm:text-sm text-rose-200">
                  {createError}
                </div>
              )}

              <div className="flex justify-end gap-2.5">
                <button
                  type="button"
                  onClick={() => setCreatingSlot(null)}
                  className="rounded-xl border border-slate-700 px-4 py-2.5 text-sm font-semibold text-slate-300 hover:text-white cursor-pointer"
                >
                  ยกเลิก
                </button>
                <button
                  type="submit"
                  disabled={creating || !isNameValid}
                  className="rounded-xl bg-gradient-to-r from-amber-500 via-fuchsia-600 to-cyan-600 px-6 py-2.5 text-sm font-black text-white shadow hover:brightness-110 disabled:opacity-40 cursor-pointer"
                >
                  {creating ? 'กำลังสร้าง...' : 'ยืนยันสร้างตัวละคร'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Delete Confirmation Modal */}
      {deletingChar && (
        <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="w-full max-w-md rounded-2xl border border-rose-500/40 bg-slate-950 p-6 shadow-2xl">
            <h3 className="text-lg font-black text-rose-300">ยืนยันการลบตัวละคร</h3>
            <p className="mt-2 text-sm text-slate-300">
              คุณต้องการลบตัวละคร <span className="font-bold text-white">{deletingChar.name}</span>{' '}
              (Base LV {deletingChar.baseLevel}) ถาวรใช่หรือไม่? ไอเทมในกระเป๋าทั้งหมดจะถูกลบไปด้วย
            </p>

            {deleteError && (
              <div className="mt-3 rounded-xl border border-rose-500/40 bg-rose-500/15 px-3 py-2 text-xs text-rose-200">
                {deleteError}
              </div>
            )}

            <div className="mt-5 flex justify-end gap-2">
              <button
                type="button"
                disabled={deleting}
                onClick={() => setDeletingChar(null)}
                className="rounded-xl border border-slate-700 px-4 py-2 text-xs font-bold text-slate-300 hover:text-white cursor-pointer"
              >
                ยกเลิก
              </button>
              <button
                type="button"
                disabled={deleting}
                onClick={() => void handleConfirmDelete()}
                className="rounded-xl bg-rose-600 px-4 py-2 text-xs font-black text-white hover:bg-rose-500 disabled:opacity-50 cursor-pointer"
              >
                {deleting ? 'กำลังลบ...' : 'ลบตัวละครถาวร'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
