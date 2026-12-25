import { useEffect, useState, type FormEvent } from 'react';
import { GAME_TITLE, JOBS, JOB_IDS } from '@game/shared';
import { supabase } from '../lib/supabase';
import { PixelAvatar } from './PixelAvatar';

export type KickedReason = 'duplicate_login' | 'banned' | 'server_shutdown' | null;

interface AuthScreenProps {
  readonly kickedReason: KickedReason;
  readonly onClearKicked: () => void;
  readonly onAuthSuccess: () => void;
}

type AuthMode = 'login' | 'register';

function formatKickMessage(reason: Exclude<KickedReason, null>): string {
  switch (reason) {
    case 'duplicate_login':
      return 'บัญชีนี้ถูกเข้าสู่ระบบจากแท็บหรืออุปกรณ์อื่น เซสชันเดิมจึงถูกตัดการเชื่อมต่อ';
    case 'banned':
      return 'บัญชีนี้ถูกระงับการใช้งานชั่วคราว';
    case 'server_shutdown':
      return 'เซิร์ฟเวอร์กำลังรีสตาร์ตหรือปิดปรับปรุง กรุณาเข้าสู่ระบบใหม่อีกครั้ง';
  }
}

function translateAuthError(message: string): string {
  const lower = message.toLowerCase();
  if (lower.includes('invalid login credentials')) {
    return 'อีเมลหรือรหัสผ่านไม่ถูกต้อง';
  }
  if (lower.includes('email not confirmed')) {
    return 'กรุณายืนยันอีเมลจากลิงก์ในกล่องข้อความก่อนเข้าสู่ระบบ';
  }
  if (lower.includes('user already registered')) {
    return 'อีเมลนี้ถูกสมัครใช้งานไปแล้ว กรุณาเข้าสู่ระบบ';
  }
  if (lower.includes('password should be at least')) {
    return 'รหัสผ่านต้องมีอย่างน้อย 6 ตัวอักษร';
  }
  if (lower.includes('provider is not enabled') || lower.includes('unsupported provider')) {
    return 'ยังไม่ได้เปิดใช้งาน Google Login ใน Supabase (ไปที่ Supabase Dashboard → Authentication → Providers → เปิด Google แล้วใส่ Client ID/Secret)';
  }
  if (lower.includes('redirect_uri_mismatch') || lower.includes('redirect url')) {
    return 'URL Redirect ของ Google OAuth ไม่ตรงกัน (กรุณาเพิ่ม Callback URL ของ Supabase ใน Google Cloud และเพิ่ม http://localhost:5173 ใน Supabase URL Configuration)';
  }
  if (lower.includes('access_denied')) {
    return 'คุณยกเลิกการเข้าสู่ระบบด้วย Google';
  }
  return message;
}

function readOAuthErrorFromUrl(): string | null {
  if (typeof window === 'undefined') return null;
  const searchParams = new URLSearchParams(window.location.search);
  const hashRaw = window.location.hash.startsWith('#') ? window.location.hash.slice(1) : '';
  const hashParams = new URLSearchParams(hashRaw);
  const raw =
    searchParams.get('error_description') ??
    hashParams.get('error_description') ??
    searchParams.get('error') ??
    hashParams.get('error');
  if (!raw) return null;
  window.history.replaceState({}, document.title, window.location.pathname);
  return translateAuthError(raw.replace(/\+/g, ' '));
}

export function AuthScreen({ kickedReason, onClearKicked, onAuthSuccess }: AuthScreenProps) {
  const [mode, setMode] = useState<AuthMode>('login');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [googleLoading, setGoogleLoading] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(() => readOAuthErrorFromUrl());
  const [infoMessage, setInfoMessage] = useState<string | null>(null);

  useEffect(() => {
    const urlError = readOAuthErrorFromUrl();
    if (urlError) {
      setErrorMessage(urlError);
    }
  }, []);

  const handleGoogleLogin = async (): Promise<void> => {
    if (!supabase || submitting || googleLoading) return;
    setErrorMessage(null);
    setInfoMessage(null);
    setGoogleLoading(true);
    try {
      const { data, error } = await supabase.auth.signInWithOAuth({
        provider: 'google',
        options: {
          redirectTo: `${window.location.origin}/`,
          queryParams: {
            prompt: 'select_account',
          },
        },
      });
      if (error) {
        setErrorMessage(translateAuthError(error.message));
        setGoogleLoading(false);
        return;
      }
      if (data.url) {
        window.location.assign(data.url);
      }
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'ไม่สามารถเริ่ม Google Login ได้';
      setErrorMessage(translateAuthError(msg));
      setGoogleLoading(false);
    }
  };

  const switchMode = (nextMode: AuthMode): void => {
    setMode(nextMode);
    setErrorMessage(null);
    setInfoMessage(null);
  };

  const handleSubmit = async (event: FormEvent<HTMLFormElement>): Promise<void> => {
    event.preventDefault();
    if (!supabase) return;

    setErrorMessage(null);
    setInfoMessage(null);

    const trimmedEmail = email.trim();
    if (!trimmedEmail || !password) {
      setErrorMessage('กรุณากรอกอีเมลและรหัสผ่านให้ครบถ้วน');
      return;
    }

    if (mode === 'register') {
      if (password.length < 6) {
        setErrorMessage('รหัสผ่านต้องมีอย่างน้อย 6 ตัวอักษร');
        return;
      }
      if (password !== confirmPassword) {
        setErrorMessage('รหัสผ่านและยืนยันรหัสผ่านไม่ตรงกัน');
        return;
      }
    }

    setSubmitting(true);
    try {
      if (mode === 'login') {
        const { error } = await supabase.auth.signInWithPassword({
          email: trimmedEmail,
          password,
        });
        if (error) {
          setErrorMessage(translateAuthError(error.message));
          return;
        }
        onClearKicked();
        onAuthSuccess();
      } else {
        const { data, error } = await supabase.auth.signUp({
          email: trimmedEmail,
          password,
        });
        if (error) {
          setErrorMessage(translateAuthError(error.message));
          return;
        }
        onClearKicked();
        if (data.session) {
          onAuthSuccess();
        } else {
          setInfoMessage(
            'สมัครสมาชิกสำเร็จ! กรุณาตรวจสอบอีเมลเพื่อกดยืนยันบัญชีก่อนเข้าสู่ระบบ',
          );
          setMode('login');
          setPassword('');
          setConfirmPassword('');
        }
      }
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'ไม่สามารถเชื่อมต่อ Supabase Auth ได้';
      setErrorMessage(msg);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen flex items-center justify-center p-4">
      <div className="w-full max-w-4xl grid grid-cols-1 lg:grid-cols-5 gap-6 items-stretch">
        {/* Left Chaos Multiverse Hero Banner */}
        <section className="lg:col-span-2 rounded-2xl border border-fuchsia-500/30 bg-slate-950/75 backdrop-blur-md p-6 flex flex-col justify-between shadow-[0_0_40px_rgba(168,85,247,0.15)]">
          <div>
            <div className="inline-flex items-center gap-2 rounded-full border border-cyan-400/40 bg-cyan-500/10 px-3 py-1 text-xs font-semibold tracking-wider text-cyan-300 uppercase">
              Chaos Multiverse HD-2D
            </div>
            <h1 className="mt-4 text-3xl font-black tracking-wider text-transparent bg-clip-text bg-gradient-to-r from-amber-300 via-fuchsia-400 to-cyan-300">
              {GAME_TITLE}
            </h1>
            <p className="mt-2 text-sm text-slate-300 leading-relaxed">
              โลกออนไลน์ที่รวมแฟนตาซี ซามูไร ไซเบอร์พังก์ ไซไฟ และเรโทรเข้าด้วยกัน
              ออกล่ามอนสเตอร์กลายพันธุ์และทอย Chaos Dice เปลี่ยนชะตาแบบเรียลไทม์
            </p>
          </div>

          <div className="mt-6">
            <p className="text-xs font-semibold uppercase tracking-widest text-slate-400 mb-3">
              4 อาชีพข้ามมิติ
            </p>
            <div className="grid grid-cols-2 gap-2.5">
              {JOB_IDS.map((jobId) => {
                const job = JOBS[jobId];
                return (
                  <div
                    key={jobId}
                    className="rounded-xl border border-slate-800 bg-slate-900/80 p-2.5 flex items-center gap-2.5"
                  >
                    <div
                      className="rounded-lg p-1 shrink-0 border border-white/10"
                      style={{ backgroundColor: `${job.palette.primary}22` }}
                    >
                      <PixelAvatar job={jobId} size={36} />
                    </div>
                    <div className="min-w-0">
                      <div className="text-xs font-bold text-slate-100 truncate">{job.name}</div>
                      <div className="text-[11px] text-slate-400 truncate">{job.nameTh}</div>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </section>

        {/* Right Auth Card */}
        <section className="lg:col-span-3 rounded-2xl border border-slate-700/70 bg-slate-950/85 backdrop-blur-md p-6 sm:p-8 shadow-2xl flex flex-col justify-center">
          {kickedReason && (
            <div
              role="alert"
              className="mb-5 rounded-xl border border-amber-400/50 bg-amber-500/15 px-4 py-3 text-sm text-amber-200 flex items-start justify-between gap-3"
            >
              <div>
                <div className="font-bold text-amber-300">การเชื่อมต่อถูกตัด</div>
                <p className="mt-0.5 text-xs sm:text-sm">{formatKickMessage(kickedReason)}</p>
              </div>
              <button
                type="button"
                onClick={onClearKicked}
                className="text-amber-300 hover:text-amber-100 text-xs font-semibold shrink-0 cursor-pointer"
              >
                ปิด
              </button>
            </div>
          )}

          {/* Mode Tabs */}
          <div className="grid grid-cols-2 gap-1.5 rounded-xl bg-slate-900/90 p-1 border border-slate-800">
            <button
              type="button"
              onClick={() => switchMode('login')}
              className={`rounded-lg py-2.5 text-sm font-bold transition cursor-pointer ${
                mode === 'login'
                  ? 'bg-gradient-to-r from-fuchsia-600 to-cyan-600 text-white shadow'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              เข้าสู่ระบบ
            </button>
            <button
              type="button"
              onClick={() => switchMode('register')}
              className={`rounded-lg py-2.5 text-sm font-bold transition cursor-pointer ${
                mode === 'register'
                  ? 'bg-gradient-to-r from-fuchsia-600 to-cyan-600 text-white shadow'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              สมัครสมาชิก
            </button>
          </div>

          <form onSubmit={(e) => void handleSubmit(e)} className="mt-6 space-y-4">
            <div>
              <label htmlFor="auth-email" className="block text-xs font-semibold text-slate-300 mb-1.5">
                อีเมล (Email)
              </label>
              <input
                id="auth-email"
                type="email"
                autoComplete="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="player@example.com"
                className="w-full rounded-xl border border-slate-700 bg-slate-900/90 px-4 py-2.5 text-sm text-white placeholder-slate-500 focus:border-cyan-400 focus:outline-none focus:ring-2 focus:ring-cyan-400/30"
              />
            </div>

            <div>
              <label
                htmlFor="auth-password"
                className="block text-xs font-semibold text-slate-300 mb-1.5"
              >
                รหัสผ่าน (Password)
              </label>
              <input
                id="auth-password"
                type="password"
                autoComplete={mode === 'login' ? 'current-password' : 'new-password'}
                required
                minLength={6}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="อย่างน้อย 6 ตัวอักษร"
                className="w-full rounded-xl border border-slate-700 bg-slate-900/90 px-4 py-2.5 text-sm text-white placeholder-slate-500 focus:border-cyan-400 focus:outline-none focus:ring-2 focus:ring-cyan-400/30"
              />
            </div>

            {mode === 'register' && (
              <div>
                <label
                  htmlFor="auth-confirm-password"
                  className="block text-xs font-semibold text-slate-300 mb-1.5"
                >
                  ยืนยันรหัสผ่าน (Confirm Password)
                </label>
                <input
                  id="auth-confirm-password"
                  type="password"
                  autoComplete="new-password"
                  required
                  minLength={6}
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  placeholder="กรอกรหัสผ่านอีกครั้ง"
                  className="w-full rounded-xl border border-slate-700 bg-slate-900/90 px-4 py-2.5 text-sm text-white placeholder-slate-500 focus:border-cyan-400 focus:outline-none focus:ring-2 focus:ring-cyan-400/30"
                />
              </div>
            )}

            {errorMessage && (
              <div
                role="alert"
                className="rounded-xl border border-rose-500/40 bg-rose-500/15 px-4 py-2.5 text-xs sm:text-sm text-rose-200"
              >
                {errorMessage}
              </div>
            )}

            {infoMessage && (
              <div className="rounded-xl border border-emerald-500/40 bg-emerald-500/15 px-4 py-2.5 text-xs sm:text-sm text-emerald-200">
                {infoMessage}
              </div>
            )}

            <button
              type="submit"
              disabled={submitting || googleLoading}
              className="w-full rounded-xl bg-gradient-to-r from-amber-500 via-fuchsia-600 to-cyan-600 py-3 text-sm font-black tracking-wide text-white shadow-lg shadow-fuchsia-950/50 hover:brightness-110 active:scale-[0.99] transition disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer"
            >
              {submitting
                ? 'กำลังดำเนินการ...'
                : mode === 'login'
                  ? 'เข้าสู่ประตูมิติ (Login)'
                  : 'สร้างบัญชีนักผจญภัย (Register)'}
            </button>
          </form>

          {/* Phase 8: Google OAuth */}
          <div className="mt-5">
            <div className="relative flex items-center justify-center">
              <div className="w-full border-t border-slate-800" />
              <span className="bg-slate-950 px-3 text-[11px] font-semibold text-slate-400 whitespace-nowrap">
                หรือเข้าสู่ระบบด่วนด้วย
              </span>
              <div className="w-full border-t border-slate-800" />
            </div>

            <button
              type="button"
              disabled={submitting || googleLoading}
              onClick={() => void handleGoogleLogin()}
              className="mt-3 w-full flex items-center justify-center gap-2.5 rounded-xl border border-slate-700 bg-slate-900/90 py-2.5 text-sm font-bold text-slate-100 hover:border-amber-400/60 hover:bg-slate-800 transition cursor-pointer disabled:opacity-50"
            >
              <span className="text-base font-black text-amber-300">G</span>
              <span>
                {googleLoading ? 'กำลังเชื่อมต่อไปยัง Google...' : 'เข้าสู่ระบบด้วย Google'}
              </span>
            </button>
          </div>

          <p className="mt-5 text-center text-[11px] text-slate-500">
            เชื่อมต่ออย่างปลอดภัยด้วย Supabase Auth (Email & Google OAuth) • จำกัด 1 เซสชันต่อบัญชี
          </p>
        </section>
      </div>
    </div>
  );
}
