import { useState } from 'react';
import { GAME_TITLE, JOBS } from '@game/shared';
import type { SelfState } from '@game/shared';
import { soundEngine } from '../lib/audio';
import {
  DEFAULT_GAME_SETTINGS,
  DEFAULT_UI_VISIBILITY,
  GRAPHICS_PRESETS,
  type AudioSettings,
  type GameSettings,
  type GraphicsPreset,
  type GraphicsSettings,
  type ResolutionScale,
  type UiPanelKey,
  type UiVisibilitySettings,
} from '../lib/settings';

export interface AccountInfo {
  readonly userId: string;
  readonly email: string | null;
  readonly provider: string;
}

interface SettingsModalProps {
  readonly selfState: SelfState;
  readonly account: AccountInfo;
  readonly settings: GameSettings;
  readonly fps: number;
  readonly onUpdateAudio: (patch: Partial<AudioSettings>) => void;
  readonly onUpdateGraphics: (patch: Partial<GraphicsSettings>) => void;
  readonly onApplyGraphicsPreset: (preset: Exclude<GraphicsPreset, 'custom'>) => void;
  readonly onUpdateUi: (patch: Partial<UiVisibilitySettings>) => void;
  readonly onToggleHudLock: () => void;
  readonly onResetHudLayout: () => void;
  readonly onResetAll: () => void;
  readonly onChangeCharacter: () => void;
  readonly onLogout: () => void;
  readonly onClose: () => void;
}

type SettingsTab = 'audio' | 'graphics' | 'ui' | 'account';

const UI_PANEL_ITEMS: ReadonlyArray<{
  readonly key: UiPanelKey;
  readonly icon: string;
  readonly label: string;
  readonly desc: string;
}> = [
  {
    key: 'characterHud',
    icon: '🪪',
    label: 'หน้าต่างตัวละคร (ซ้ายบน)',
    desc: 'หลอด HP / SP / EXP, ปุ่ม Status, Skill, เควส, กระเป๋า',
  },
  {
    key: 'topRightBar',
    icon: '🗺️',
    label: 'แถบแมปและเมนูหลัก (ขวาบน)',
    desc: 'ชื่อแผนที่, เส้นทางโลก, ปุ่มเสียง, กลางวัน/กลางคืน, ตั้งค่า',
  },
  {
    key: 'fieldBanner',
    icon: '🌙',
    label: 'แบนเนอร์ Chaos Field / Safe Zone (กลางบน)',
    desc: 'แถบแจ้งเตือนอีเวนต์แมปและเขตปลอดภัยเมืองเริ่มต้น',
  },
  {
    key: 'minimap',
    icon: '🧭',
    label: 'มินิแมปเรดาร์ (ขวาล่าง/ขวา)',
    desc: 'แสดงตำแหน่งตัวละครแบบเรียลไทม์, ประตูวาร์ป, NPC, ร้านค้าผู้เล่น และมอนสเตอร์',
  },
  {
    key: 'questTracker',
    icon: '📜',
    label: 'หน้าต่างติดตามเควส (ขวาบน)',
    desc: 'แสดงความคืบหน้าเควสปัจจุบันแบบย่อ',
  },
  {
    key: 'partyPanel',
    icon: '👥',
    label: 'หน้าต่างปาร์ตี้ (ด้านซ้าย)',
    desc: 'รายชื่อและหลอด HP/SP สมาชิกปาร์ตี้',
  },
  {
    key: 'chatBox',
    icon: '💬',
    label: 'กล่องแชต (ซ้ายล่าง)',
    desc: 'ประวัติแชตและช่องพิมพ์ข้อความ / คำสั่ง GM',
  },
  {
    key: 'hotbar',
    icon: '⚡',
    label: 'แถบคีย์ลัดสกิล 1–9 (ล่างกลาง)',
    desc: 'ปุ่มสกิล ไอเทม และ Cast Bar',
  },
];

const RESOLUTION_OPTIONS: ReadonlyArray<{ readonly scale: ResolutionScale; readonly label: string }> = [
  { scale: 0.75, label: '0.75× (ประหยัดเครื่อง)' },
  { scale: 1, label: '1.0× (มาตรฐาน)' },
  { scale: 1.5, label: '1.5× (คมชัด HD)' },
  { scale: 2, label: '2.0× (คมชัดสูงสุด)' },
];

function ToggleRow({
  label,
  description,
  checked,
  onChange,
}: {
  readonly label: string;
  readonly description: string;
  readonly checked: boolean;
  readonly onChange: (next: boolean) => void;
}) {
  return (
    <button
      type="button"
      onClick={() => onChange(!checked)}
      className={`w-full rounded-xl border p-3 text-left transition flex items-center justify-between gap-3 cursor-pointer ${
        checked
          ? 'border-cyan-500/45 bg-cyan-950/20 hover:bg-cyan-950/30'
          : 'border-slate-800 bg-slate-900/60 hover:border-slate-700'
      }`}
    >
      <div className="min-w-0">
        <div className="text-xs font-bold text-white">{label}</div>
        <div className="text-[11px] text-slate-400 mt-0.5">{description}</div>
      </div>
      <span
        className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors ${
          checked ? 'bg-cyan-500' : 'bg-slate-700'
        }`}
      >
        <span
          className={`inline-block h-4 w-4 transform rounded-full bg-white shadow transition-transform ${
            checked ? 'translate-x-6' : 'translate-x-1'
          }`}
        />
      </span>
    </button>
  );
}

export function SettingsModal({
  selfState,
  account,
  settings,
  fps,
  onUpdateAudio,
  onUpdateGraphics,
  onApplyGraphicsPreset,
  onUpdateUi,
  onToggleHudLock,
  onResetHudLayout,
  onResetAll,
  onChangeCharacter,
  onLogout,
  onClose,
}: SettingsModalProps) {
  const [tab, setTab] = useState<SettingsTab>('audio');
  const [copiedField, setCopiedField] = useState<'uid' | 'charId' | null>(null);

  const handleCopy = (value: string, field: 'uid' | 'charId'): void => {
    void navigator.clipboard?.writeText(value).catch(() => {
      // Fallback ignored if clipboard permission unavailable
    });
    soundEngine.play('pickup');
    setCopiedField(field);
    window.setTimeout(() => {
      setCopiedField((prev) => (prev === field ? null : prev));
    }, 2000);
  };

  const providerLabel =
    account.provider === 'google'
      ? 'Google Account (Gmail)'
      : account.provider === 'email'
        ? 'Email & Password'
        : account.provider;

  const jobDef = JOBS[selfState.job];

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 backdrop-blur-sm p-4"
      onClick={onClose}
    >
      <div
        className="w-full max-w-3xl max-h-[90vh] flex flex-col rounded-2xl border border-cyan-400/45 bg-slate-950/95 p-5 sm:p-6 shadow-[0_0_50px_rgba(34,211,238,0.2)]"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-center justify-between gap-3 border-b border-slate-800 pb-3.5">
          <div>
            <h2 className="text-lg sm:text-xl font-black text-white flex items-center gap-2">
              ⚙️ การตั้งค่าเกม ({GAME_TITLE})
            </h2>
            <p className="text-xs text-slate-400 mt-0.5">
              ปรับระดับเสียง, กราฟิก HD-2D, เปิด/ปิดหน้าต่าง UI ทุกชิ้น และตรวจสอบ UID บัญชีของคุณ (บันทึกอัตโนมัติ)
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-xl border border-slate-700 bg-slate-900 px-3.5 py-2 text-xs font-bold text-slate-200 hover:border-cyan-400 cursor-pointer shrink-0"
          >
            ปิด [O / Esc]
          </button>
        </div>

        {/* Navigation Tabs */}
        <div className="mt-4 grid grid-cols-2 sm:grid-cols-4 gap-1.5 rounded-xl border border-slate-800 bg-slate-900/90 p-1">
          {(
            [
              { id: 'audio', label: '🔊 เสียง' },
              { id: 'graphics', label: '🎨 กราฟิก' },
              { id: 'ui', label: '🖥️ หน้าต่าง UI' },
              { id: 'account', label: '👤 บัญชี & UID' },
            ] as const
          ).map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => setTab(item.id)}
              className={`rounded-lg py-2 text-xs font-black transition cursor-pointer ${
                tab === item.id
                  ? 'bg-gradient-to-r from-cyan-500 to-fuchsia-600 text-white shadow'
                  : 'text-slate-400 hover:text-white'
              }`}
            >
              {item.label}
            </button>
          ))}
        </div>

        {/* Body */}
        <div className="mt-4 flex-1 overflow-y-auto pr-1 space-y-3">
          {/* AUDIO TAB */}
          {tab === 'audio' && (
            <div className="space-y-3">
              <ToggleRow
                label="🔇 ปิดเสียงทั้งหมดในเกม (Mute All) [M]"
                description="ปิดหรือเปิดเสียงเอฟเฟกต์ทั้งหมดในเกมชั่วคราวโดยไม่ล้างระดับเสียงที่ตั้งไว้"
                checked={settings.audio.muted}
                onChange={(next) => onUpdateAudio({ muted: next })}
              />

              {(
                [
                  {
                    key: 'masterVolume',
                    label: '🎚️ ระดับเสียงหลัก (Master Volume)',
                    desc: 'ควบคุมความดังรวมของทุกเสียงในเกม',
                    testKind: 'pickup',
                  },
                  {
                    key: 'combatVolume',
                    label: '⚔️ เสียงการต่อสู้ & สกิล (Combat SFX)',
                    desc: 'เสียงฟัน, คริติคอล, ร่ายเวท, สกิลอาชีพ, เสียงเตือนบอส',
                    testKind: 'crit',
                  },
                  {
                    key: 'uiVolume',
                    label: '🎒 เสียงไอเทม & ระบบ UI (UI / Items)',
                    desc: 'เสียงเก็บของ, ดื่มยาฮีล, ทอย Chaos Dice, วาร์ป, อัปสกิล',
                    testKind: 'heal',
                  },
                  {
                    key: 'eventVolume',
                    label: '✨ เสียงอีเวนต์ & เลเวลอัป (Events / Fanfare)',
                    desc: 'เสียงเลเวลอัป, ประกาศ Legendary Affix, Chaos Field Shift',
                    testKind: 'levelUp',
                  },
                ] as const
              ).map((ch) => {
                const value = settings.audio[ch.key];
                return (
                  <div
                    key={ch.key}
                    className="rounded-xl border border-slate-800 bg-slate-900/70 p-3.5"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div>
                        <div className="text-xs font-bold text-white">{ch.label}</div>
                        <div className="text-[11px] text-slate-400">{ch.desc}</div>
                      </div>
                      <div className="flex items-center gap-2 shrink-0">
                        <span className="font-mono text-xs font-black text-cyan-300 w-10 text-right">
                          {value}%
                        </span>
                        <button
                          type="button"
                          onClick={() => {
                            soundEngine.unlock();
                            if (settings.audio.muted) {
                              onUpdateAudio({ muted: false });
                            }
                            soundEngine.play(ch.testKind);
                          }}
                          className="rounded-lg border border-cyan-400/50 bg-cyan-500/15 px-2.5 py-1 text-[10px] font-bold text-cyan-200 hover:bg-cyan-500/25 cursor-pointer"
                        >
                          🔊 ทดสอบ
                        </button>
                      </div>
                    </div>
                    <input
                      type="range"
                      min={0}
                      max={100}
                      step={5}
                      value={value}
                      onChange={(e) => {
                        const nextVal = Number.parseInt(e.target.value, 10);
                        onUpdateAudio({ [ch.key]: nextVal });
                      }}
                      className="mt-2.5 w-full accent-cyan-400 cursor-pointer"
                    />
                  </div>
                );
              })}
            </div>
          )}

          {/* GRAPHICS TAB */}
          {tab === 'graphics' && (
            <div className="space-y-3">
              {/* Visual & Camera Style (HD-2D vs Heartwood Online Classic Top-Down) */}
              <div className="rounded-xl border border-emerald-400/45 bg-emerald-950/20 p-3.5">
                <div className="text-xs font-black text-emerald-300 mb-2">
                  🎥 สไตล์มุมกล้อง & ภาพกราฟิก (Visual Style)
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  {(
                    [
                      {
                        id: 'hd2d',
                        label: '✨ HD-2D Octopath (มุมเฉียง + DoF)',
                        sub: 'มุมกล้องเฉียงแบบ Octopath Traveler พร้อม Tilt-Shift หน้าชัดหลังเบลอ',
                      },
                      {
                        id: 'heartwood',
                        label: '🌲 Heartwood Classic (มุมสูงพิกเซลคมชัด)',
                        sub: 'มุมกล้อง Top-Down แบบ Heartwood Online ภาพพิกเซลคมกริบสีสดใส อ่านง่ายสุดๆ',
                      },
                    ] as const
                  ).map((mode) => {
                    const active = settings.graphics.cameraStyle === mode.id;
                    return (
                      <button
                        key={mode.id}
                        type="button"
                        onClick={() => onUpdateGraphics({ cameraStyle: mode.id })}
                        className={`rounded-xl border p-2.5 text-left transition cursor-pointer ${
                          active
                            ? 'border-emerald-400 bg-emerald-500/20 shadow-[0_0_16px_rgba(52,211,153,0.25)]'
                            : 'border-slate-700/80 bg-slate-950/70 hover:border-slate-500'
                        }`}
                      >
                        <div className="text-xs font-black text-white">{mode.label}</div>
                        <div className="text-[10px] text-slate-300 mt-0.5">{mode.sub}</div>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Presets */}
              <div className="rounded-xl border border-slate-800 bg-slate-900/70 p-3.5">
                <div className="flex items-center justify-between gap-2 mb-2.5">
                  <div>
                    <div className="text-xs font-bold text-white">⚡ ระดับกราฟิกสำเร็จรูป (Preset)</div>
                    <div className="text-[11px] text-slate-400">
                      ปรับความละเอียด เงา Bloom และ Tilt-Shift ให้เหมาะกับสเปกเครื่องของคุณทันที
                    </div>
                  </div>
                  <span className="rounded-lg border border-emerald-400/40 bg-emerald-950/40 px-2.5 py-1 font-mono text-xs font-black text-emerald-300">
                    {fps > 0 ? `${fps} FPS` : '-- FPS'}
                  </span>
                </div>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                  {(
                    [
                      { id: 'low', label: 'ต่ำ (Low)', sub: 'ลื่นสุด • ปิดเงา/Bloom' },
                      { id: 'medium', label: 'กลาง (Medium)', sub: 'สมดุล • ปิด DoF' },
                      { id: 'high', label: 'สูง (High)', sub: 'HD-2D แนะนำ' },
                      { id: 'ultra', label: 'สูงสุด (Ultra)', sub: '2× Pixel Ratio' },
                    ] as const
                  ).map((p) => {
                    const active = settings.graphics.preset === p.id;
                    return (
                      <button
                        key={p.id}
                        type="button"
                        onClick={() => onApplyGraphicsPreset(p.id)}
                        className={`rounded-xl border p-2.5 text-left transition cursor-pointer ${
                          active
                            ? 'border-cyan-400 bg-cyan-500/20 shadow-[0_0_16px_rgba(34,211,238,0.25)]'
                            : 'border-slate-700/80 bg-slate-950/70 hover:border-slate-500'
                        }`}
                      >
                        <div className="text-xs font-black text-white">{p.label}</div>
                        <div className="text-[10px] text-slate-400 mt-0.5">{p.sub}</div>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Resolution Scale */}
              <div className="rounded-xl border border-slate-800 bg-slate-900/70 p-3.5">
                <div className="text-xs font-bold text-white mb-2">
                  📐 ความละเอียดภาพ 3D (Resolution Scale)
                </div>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5">
                  {RESOLUTION_OPTIONS.map((opt) => {
                    const active = settings.graphics.resolutionScale === opt.scale;
                    return (
                      <button
                        key={opt.scale}
                        type="button"
                        onClick={() =>
                          onUpdateGraphics({
                            resolutionScale: opt.scale,
                            preset: 'custom',
                          })
                        }
                        className={`rounded-lg border py-1.5 px-2 text-[11px] font-bold transition cursor-pointer ${
                          active
                            ? 'border-amber-400 bg-amber-500/20 text-amber-200'
                            : 'border-slate-700 bg-slate-950/70 text-slate-300 hover:border-slate-500'
                        }`}
                      >
                        {opt.label}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Detailed Graphics Switches */}
              <div className="rounded-xl border border-cyan-400/40 bg-cyan-950/20 p-3.5 flex flex-wrap items-center justify-between gap-2">
                <div>
                  <div className="text-xs font-black text-cyan-200">
                    📐 ย้ายตำแหน่ง & ปรับขนาดช่อง UI อิสระ (Drag & Resize)
                  </div>
                  <div className="text-[11px] text-slate-300 mt-0.5">
                    ชี้เมาส์บนช่อง UI ใดก็ได้แล้วลากแถบ <span className="text-cyan-300 font-bold">⋮⋮ ย้าย</span> (หรือ Alt+ลาก) และลากมุมขวาล่าง <span className="text-amber-300 font-bold">◢</span> / กด <span className="font-mono text-amber-200">− / +</span> เพื่อย่อ-ขยายขนาด (65%–145%)
                  </div>
                </div>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={onToggleHudLock}
                    className={`rounded-lg border px-3 py-1.5 text-[11px] font-black cursor-pointer ${
                      settings.hudLocked
                        ? 'border-amber-400/70 bg-amber-500/20 text-amber-200 hover:bg-amber-500/30'
                        : 'border-emerald-400/70 bg-emerald-500/20 text-emerald-200 hover:bg-emerald-500/30'
                    }`}
                  >
                    {settings.hudLocked ? '🔒 ล็อกตำแหน่งอยู่ (กดเพื่อปลดล็อก)' : '🔓 กำลังเปิดให้ย้าย/ปรับขนาด'}
                  </button>
                  <button
                    type="button"
                    onClick={onResetHudLayout}
                    className="rounded-lg border border-slate-700 bg-slate-900 px-3 py-1.5 text-[11px] font-bold text-slate-200 hover:border-amber-400 hover:text-amber-200 cursor-pointer"
                  >
                    ↺ รีเซ็ตตำแหน่ง & ขนาด
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <ToggleRow
                  label="🌑 เงาเรียลไทม์ (Real-time Shadows)"
                  description="เงาตกกระทบของตัวละคร มอนสเตอร์ และสิ่งก่อสร้าง"
                  checked={settings.graphics.shadows}
                  onChange={(next) => onUpdateGraphics({ shadows: next, preset: 'custom' })}
                />
                <ToggleRow
                  label="✨ แสงฟุ้ง HD-2D (UnrealBloom)"
                  description="เอฟเฟกต์แสงนีออน สกิล และเสาแสงเลเวลอัป"
                  checked={settings.graphics.bloom}
                  onChange={(next) => onUpdateGraphics({ bloom: next, preset: 'custom' })}
                />
                <ToggleRow
                  label="📷 หน้าชัดหลังเบลอ (Tilt-Shift DoF)"
                  description="เอฟเฟกต์ภาพจำลอง Diorama แบบ Octopath Traveler"
                  checked={settings.graphics.tiltShift}
                  onChange={(next) => onUpdateGraphics({ tiltShift: next, preset: 'custom' })}
                />
                <ToggleRow
                  label="💥 ตัวเลขดาเมจเด้ง (Damage Numbers)"
                  description="แสดงตัวเลขความเสียหาย / CRIT / ฮีล ลอยบนหน้าจอ"
                  checked={settings.graphics.showDamageNumbers}
                  onChange={(next) => onUpdateGraphics({ showDamageNumbers: next })}
                />
                <ToggleRow
                  label="🏷️ ป้ายชื่อ & หลอดเลือดบนหัว (Nameplates)"
                  description="แสดงชื่อตัวละคร มอนสเตอร์ NPC และประตูวาร์ปในฉาก"
                  checked={settings.graphics.showNameplates}
                  onChange={(next) => onUpdateGraphics({ showNameplates: next })}
                />
                <ToggleRow
                  label="📊 แสดงตัวเลข FPS บนหน้าจอ"
                  description="แสดงเฟรมเรตเรียลไทม์มุมซ้ายล่างของจอ"
                  checked={settings.graphics.showFps}
                  onChange={(next) => onUpdateGraphics({ showFps: next })}
                />
              </div>

              <div className="text-[11px] text-slate-500">
                * Preset ปัจจุบัน:{' '}
                <span className="font-mono text-slate-300 uppercase">
                  {settings.graphics.preset === 'custom'
                    ? 'CUSTOM'
                    : GRAPHICS_PRESETS[settings.graphics.preset].preset}
                </span>
              </div>
            </div>
          )}

          {/* UI PANELS TAB */}
          {tab === 'ui' && (
            <div className="space-y-3">
              <div className="rounded-xl border border-amber-400/40 bg-amber-950/20 p-3.5 flex flex-wrap items-center justify-between gap-2">
                <div>
                  <div className="text-xs font-black text-amber-200">
                    👁️ ควบคุมหน้าต่าง UI ทั้งหมดบนหน้าจอ
                  </div>
                  <div className="text-[11px] text-slate-300 mt-0.5">
                    กดปุ่ม <kbd className="rounded bg-slate-800 px-1.5 py-0.5 font-mono text-cyan-300">F9</kbd> เพื่อซ่อน/แสดง UI ทั้งหมดในคลิกเดียว (เหมาะสำหรับถ่ายภาพหรือเล่นจอโล่ง)
                  </div>
                </div>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => {
                      onUpdateUi({ hudVisible: false });
                      onClose();
                    }}
                    className="rounded-lg border border-fuchsia-400/60 bg-fuchsia-500/20 px-3 py-1.5 text-[11px] font-black text-fuchsia-200 hover:bg-fuchsia-500/30 cursor-pointer"
                  >
                    📸 ซ่อน UI ทั้งหมด [F9]
                  </button>
                  <button
                    type="button"
                    onClick={() => onUpdateUi(DEFAULT_UI_VISIBILITY)}
                    className="rounded-lg bg-emerald-500 px-3 py-1.5 text-[11px] font-black text-slate-950 hover:bg-emerald-400 cursor-pointer"
                  >
                    👁 แสดงทั้งหมด
                  </button>
                </div>
              </div>

              <div className="rounded-xl border border-cyan-400/40 bg-cyan-950/20 p-3.5 flex flex-wrap items-center justify-between gap-2">
                <div>
                  <div className="text-xs font-black text-cyan-200">
                    📐 ย้ายตำแหน่ง & ปรับขนาดช่อง UI อิสระ (Drag & Resize)
                  </div>
                  <div className="text-[11px] text-slate-300 mt-0.5">
                    ชี้เมาส์บนช่อง UI ใดก็ได้แล้วลากแถบ <span className="text-cyan-300 font-bold">⋮⋮ ย้าย</span> (หรือ Alt+ลาก) และลากมุมขวาล่าง <span className="text-amber-300 font-bold">◢</span> / กด <span className="font-mono text-amber-200">− / +</span> เพื่อย่อ-ขยายขนาด (65%–145%)
                  </div>
                </div>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={onToggleHudLock}
                    className={`rounded-lg border px-3 py-1.5 text-[11px] font-black cursor-pointer ${
                      settings.hudLocked
                        ? 'border-amber-400/70 bg-amber-500/20 text-amber-200 hover:bg-amber-500/30'
                        : 'border-emerald-400/70 bg-emerald-500/20 text-emerald-200 hover:bg-emerald-500/30'
                    }`}
                  >
                    {settings.hudLocked ? '🔒 ล็อกตำแหน่งอยู่ (กดเพื่อปลดล็อก)' : '🔓 กำลังเปิดให้ย้าย/ปรับขนาด'}
                  </button>
                  <button
                    type="button"
                    onClick={onResetHudLayout}
                    className="rounded-lg border border-slate-700 bg-slate-900 px-3 py-1.5 text-[11px] font-bold text-slate-200 hover:border-amber-400 hover:text-amber-200 cursor-pointer"
                  >
                    ↺ รีเซ็ตตำแหน่ง & ขนาด
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                {UI_PANEL_ITEMS.map((panel) => (
                  <ToggleRow
                    key={panel.key}
                    label={`${panel.icon} ${panel.label}`}
                    description={panel.desc}
                    checked={settings.ui.hudVisible && settings.ui[panel.key]}
                    onChange={(next) =>
                      onUpdateUi({
                        hudVisible: true,
                        [panel.key]: next,
                      })
                    }
                  />
                ))}
              </div>
            </div>
          )}

          {/* ACCOUNT & UID TAB */}
          {tab === 'account' && (
            <div className="space-y-3">
              {/* Primary UID Card */}
              <div className="rounded-2xl border border-cyan-400/50 bg-gradient-to-br from-cyan-950/35 via-slate-900/90 to-fuchsia-950/30 p-4 space-y-3">
                <div className="flex items-center justify-between gap-2 flex-wrap">
                  <div className="text-xs font-black uppercase tracking-wider text-cyan-300">
                    🆔 รหัสบัญชีที่ผูกกับเกม (Account UID)
                  </div>
                  <span
                    className={`rounded-full px-2.5 py-0.5 text-[10px] font-black ${
                      selfState.isGm
                        ? 'bg-amber-400 text-slate-950'
                        : 'bg-emerald-500/20 border border-emerald-400/50 text-emerald-300'
                    }`}
                  >
                    {selfState.isGm ? '👑 GAME MASTER (GM)' : '✓ บัญชีผู้เล่นปกติ'}
                  </span>
                </div>

                <div className="rounded-xl border border-slate-700 bg-slate-950/90 px-3.5 py-2.5 flex items-center justify-between gap-2">
                  <code className="font-mono text-xs sm:text-sm text-amber-200 break-all select-text">
                    {account.userId}
                  </code>
                  <button
                    type="button"
                    onClick={() => handleCopy(account.userId, 'uid')}
                    className="rounded-lg bg-cyan-500 px-3 py-1.5 text-[11px] font-black text-slate-950 hover:bg-cyan-400 cursor-pointer shrink-0"
                  >
                    {copiedField === 'uid' ? '✓ คัดลอกแล้ว!' : '📋 คัดลอก UID'}
                  </button>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-xs">
                  <div className="rounded-xl border border-slate-800 bg-slate-950/75 p-3">
                    <div className="text-[10px] font-bold uppercase text-slate-400">
                      อีเมลที่ผูกอยู่ (Linked Email)
                    </div>
                    <div className="mt-1 font-semibold text-white break-all select-text">
                      {account.email ?? 'ไม่ระบุอีเมล'}
                    </div>
                  </div>
                  <div className="rounded-xl border border-slate-800 bg-slate-950/75 p-3">
                    <div className="text-[10px] font-bold uppercase text-slate-400">
                      ช่องทางเข้าสู่ระบบ (Auth Provider)
                    </div>
                    <div className="mt-1 font-semibold text-cyan-200">{providerLabel}</div>
                  </div>
                </div>
              </div>

              {/* Active Character Info */}
              <div className="rounded-xl border border-slate-800 bg-slate-900/75 p-4 space-y-2.5">
                <div className="text-xs font-black text-amber-300">
                  ⚔️ ข้อมูลตัวละครปัจจุบัน
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs">
                  <div className="rounded-lg border border-slate-800 bg-slate-950/70 px-3 py-2">
                    <span className="text-slate-400">ชื่อตัวละคร: </span>
                    <span className="font-bold text-white">{selfState.name}</span>
                  </div>
                  <div className="rounded-lg border border-slate-800 bg-slate-950/70 px-3 py-2">
                    <span className="text-slate-400">อาชีพ / เลเวล: </span>
                    <span className="font-bold text-cyan-200">
                      {jobDef.nameTh} (LV.{selfState.baseLevel} / Job {selfState.jobLevel})
                    </span>
                  </div>
                </div>
                <div className="rounded-lg border border-slate-800 bg-slate-950/70 px-3 py-2 flex items-center justify-between gap-2 text-xs">
                  <div className="min-w-0">
                    <span className="text-slate-400 mr-1">Character ID:</span>
                    <code className="font-mono text-[11px] text-slate-200 break-all select-text">
                      {selfState.characterId}
                    </code>
                  </div>
                  <button
                    type="button"
                    onClick={() => handleCopy(selfState.characterId, 'charId')}
                    className="rounded-md border border-slate-700 bg-slate-900 px-2.5 py-1 text-[10px] font-bold text-slate-200 hover:border-cyan-400 cursor-pointer shrink-0"
                  >
                    {copiedField === 'charId' ? '✓ คัดลอกแล้ว' : 'คัดลอก'}
                  </button>
                </div>
              </div>

              {/* Account Session Actions */}
              <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                <button
                  type="button"
                  onClick={onResetAll}
                  className="rounded-xl border border-slate-700 bg-slate-900 px-3.5 py-2 text-xs font-bold text-slate-300 hover:border-amber-400 hover:text-amber-200 cursor-pointer"
                >
                  ↺ รีเซ็ตการตั้งค่าทั้งหมดเป็นค่าเริ่มต้น
                </button>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      onClose();
                      onChangeCharacter();
                    }}
                    className="rounded-xl border border-cyan-500/45 bg-cyan-500/15 px-4 py-2 text-xs font-bold text-cyan-200 hover:bg-cyan-500/25 cursor-pointer"
                  >
                    เปลี่ยนตัวละคร
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      onClose();
                      onLogout();
                    }}
                    className="rounded-xl border border-rose-500/50 bg-rose-500/20 px-4 py-2 text-xs font-bold text-rose-200 hover:bg-rose-500/30 cursor-pointer"
                  >
                    ออกจากระบบ
                  </button>
                </div>
              </div>
            </div>
          )}
        </div>

        {/* Footer Reset Button on non-account tabs */}
        {tab !== 'account' && (
          <div className="mt-4 pt-3 border-t border-slate-800 flex items-center justify-between gap-2 text-[11px] text-slate-400">
            <span>
              คีย์ลัด: <strong className="text-amber-300">M</strong> แผนที่โลก •{' '}
              <strong className="text-cyan-300">O</strong> ตั้งค่า •{' '}
              <strong className="text-cyan-300">F9</strong> ซ่อน UI •{' '}
              <strong className="text-cyan-300">N</strong> ปิด/เปิดเสียง
            </span>
            <button
              type="button"
              onClick={() => {
                onUpdateAudio(DEFAULT_GAME_SETTINGS.audio);
                onUpdateGraphics(DEFAULT_GAME_SETTINGS.graphics);
                onUpdateUi(DEFAULT_UI_VISIBILITY);
              }}
              className="rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1 text-[11px] font-bold text-slate-300 hover:text-amber-200 hover:border-amber-400 cursor-pointer shrink-0"
            >
              ↺ ค่าเริ่มต้น
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
