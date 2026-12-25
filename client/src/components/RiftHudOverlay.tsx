import { ITEMS, RIFT_ANOMALIES, RIFT_TIERS } from '@game/shared';
import type { RiftCompletionEvent, RiftStatusSnapshot } from '@game/shared';

interface RiftHudOverlayProps {
  readonly rift: RiftStatusSnapshot | null;
  readonly result: RiftCompletionEvent | null;
  readonly approxServerNow: number;
  readonly leaving: boolean;
  readonly onLeaveRift: () => void;
  readonly onDismissResult: () => void;
}

function formatClock(ms: number): string {
  const totalSec = Math.max(0, Math.ceil(ms / 1000));
  const min = Math.floor(totalSec / 60);
  const sec = totalSec % 60;
  return `${min}:${sec.toString().padStart(2, '0')}`;
}

export function RiftHudOverlay({
  rift,
  result,
  approxServerNow,
  leaving,
  onLeaveRift,
  onDismissResult,
}: RiftHudOverlayProps) {
  const remainMs = rift ? Math.max(0, rift.expiresAt - approxServerNow) : 0;
  const nextWaveSec =
    rift && rift.nextWaveAt ? Math.max(0, Math.ceil((rift.nextWaveAt - approxServerNow) / 1000)) : 0;

  return (
    <>
      {/* Top-Center Active Chaos Rift Wave HUD */}
      {rift && (
        <div className="pointer-events-auto fixed top-4 left-1/2 z-20 -translate-x-1/2 w-[92vw] max-w-lg rounded-2xl border border-fuchsia-400/70 bg-slate-950/90 backdrop-blur-md px-4 py-2.5 shadow-[0_0_32px_rgba(192,132,252,0.35)]">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 min-w-0">
              <span className="rounded-lg bg-fuchsia-600/80 px-2 py-0.5 text-[11px] font-black text-white shrink-0">
                🌀 WAVE {rift.wave}/{rift.maxWaves}
              </span>
              <span className="text-xs font-black text-white truncate">
                {RIFT_TIERS[rift.tier].nameTh}
              </span>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              <span
                className={`font-mono text-xs font-black ${
                  remainMs <= 45_000 ? 'text-rose-400 animate-pulse' : 'text-cyan-300'
                }`}
              >
                ⏱ {formatClock(remainMs)}
              </span>
              <button
                type="button"
                disabled={leaving}
                onClick={onLeaveRift}
                className="rounded-lg border border-rose-400/50 bg-rose-500/15 px-2.5 py-0.5 text-[10px] font-bold text-rose-200 hover:bg-rose-500/30 disabled:opacity-40 cursor-pointer"
              >
                {leaving ? 'กำลังออก...' : '🚪 ออกดัน'}
              </button>
            </div>
          </div>

          <div className="mt-1.5 flex flex-wrap items-center justify-between gap-2 text-[11px]">
            <div className="flex items-center gap-1.5">
              <span
                className="rounded border px-1.5 py-0.2 text-[10px] font-black"
                style={{
                  borderColor: RIFT_ANOMALIES[rift.anomaly].color,
                  color: RIFT_ANOMALIES[rift.anomaly].color,
                }}
              >
                ⚡ {RIFT_ANOMALIES[rift.anomaly].nameTh}
              </span>
              <span className="text-slate-300 text-[10px] hidden sm:inline">
                {RIFT_ANOMALIES[rift.anomaly].description}
              </span>
            </div>
            <div className="font-mono text-xs font-bold text-amber-300">
              {rift.status === 'preparing' && nextWaveSec > 0
                ? `เวฟถัดไปใน ${nextWaveSec}s...`
                : rift.status === 'cleared'
                  ? '🏆 เคลียร์ครบ 5 เวฟแล้ว!'
                  : rift.status === 'failed'
                    ? '⏰ หมดเวลา'
                    : `เหลือมอน ${rift.monstersRemaining}/${rift.totalWaveMonsters}`}
            </div>
          </div>
        </div>
      )}

      {/* Completion / Failure Celebration Modal */}
      {result && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 backdrop-blur-sm p-4">
          <div
            className={`w-full max-w-md rounded-2xl border-2 bg-slate-950/95 p-6 text-center shadow-2xl ${
              result.cleared
                ? 'border-amber-300 shadow-[0_0_50px_rgba(251,191,36,0.4)]'
                : 'border-rose-500/70 shadow-[0_0_40px_rgba(244,63,94,0.3)]'
            }`}
          >
            <div className="text-3xl mb-1">{result.cleared ? '🏆' : '⏰'}</div>
            <h2
              className={`text-xl font-black ${
                result.cleared ? 'text-amber-300' : 'text-rose-400'
              }`}
            >
              {result.cleared ? 'CHAOS RIFT CLEARED!' : 'CHAOS RIFT สิ้นสุดลงแล้ว'}
            </h2>
            <p className="mt-1.5 text-xs text-slate-300">{result.reason}</p>

            <div className="mt-3 rounded-xl border border-slate-800 bg-slate-900/80 p-3 text-xs space-y-1">
              <div className="flex justify-between">
                <span className="text-slate-400">ดันเจี้ยน:</span>
                <span className="font-bold text-white">{RIFT_TIERS[result.tier].nameTh}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-400">กฎประจำรอบ:</span>
                <span
                  className="font-bold"
                  style={{ color: RIFT_ANOMALIES[result.anomaly].color }}
                >
                  {RIFT_ANOMALIES[result.anomaly].nameTh}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-400">เวฟที่ผ่าน / เวลาที่ใช้:</span>
                <span className="font-mono font-bold text-cyan-300">
                  {result.wavesCleared}/5 เวฟ • {result.durationSec} วินาที
                </span>
              </div>
            </div>

            {result.reward && (
              <div className="mt-3 rounded-xl border border-amber-400/50 bg-amber-950/25 p-3 text-left space-y-1.5">
                <div className="text-[11px] font-black uppercase tracking-wider text-amber-300 text-center">
                  🎁 รางวัลที่ได้รับ (Auto-Saved เข้ากระเป๋าแล้ว)
                </div>
                <div className="flex flex-wrap justify-center gap-1.5 text-xs">
                  <span className="rounded-lg bg-amber-500/20 border border-amber-400/50 px-2.5 py-1 font-black text-amber-200">
                    +{result.reward.gold.toLocaleString()} Gold
                  </span>
                  <span className="rounded-lg bg-cyan-500/20 border border-cyan-400/50 px-2.5 py-1 font-bold text-cyan-200">
                    +{result.reward.baseExp.toLocaleString()} Base EXP
                  </span>
                  <span className="rounded-lg bg-fuchsia-500/20 border border-fuchsia-400/50 px-2.5 py-1 font-bold text-fuchsia-200">
                    +{result.reward.jobExp.toLocaleString()} Job EXP
                  </span>
                </div>
                <div className="flex flex-wrap justify-center gap-1.5 text-[11px] pt-1">
                  {result.reward.items.map((item) => (
                    <span
                      key={item.itemId}
                      className="rounded-lg border border-slate-700 bg-slate-900 px-2 py-0.5 text-slate-200"
                    >
                      📦 {ITEMS[item.itemId].nameTh} ×{item.quantity}
                    </span>
                  ))}
                </div>
              </div>
            )}

            <div className="mt-5 flex gap-2">
              {rift ? (
                <button
                  type="button"
                  disabled={leaving}
                  onClick={onLeaveRift}
                  className="w-full rounded-xl bg-gradient-to-r from-amber-400 via-fuchsia-500 to-cyan-500 py-2.5 text-sm font-black text-slate-950 shadow hover:brightness-110 disabled:opacity-50 cursor-pointer"
                >
                  {leaving ? 'กำลังกลับเมือง...' : '🏘️ กลับเมืองเริ่มต้น (Rift Haven)'}
                </button>
              ) : (
                <button
                  type="button"
                  onClick={onDismissResult}
                  className="w-full rounded-xl bg-cyan-500 py-2.5 text-sm font-black text-slate-950 hover:bg-cyan-400 cursor-pointer"
                >
                  ตกลง
                </button>
              )}
            </div>
          </div>
        </div>
      )}
    </>
  );
}
