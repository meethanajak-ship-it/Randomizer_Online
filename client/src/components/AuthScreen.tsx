import { useEffect, useState, type FormEvent } from 'react';
import { GAME_TITLE } from '@game/shared';
import { supabase } from '../lib/supabase';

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

function ClockworkGearSvg({ className }: { readonly className: string }) {
  return (
    <svg viewBox="0 0 100 100" fill="none" className={className} aria-hidden="true">
      <path
        d="M44 6h12l2.6 10.2a34 34 0 0 1 8.8 3.6l9.1-5.4 8.5 8.5-5.4 9.1a34 34 0 0 1 3.6 8.8L94 44v12l-10.2 2.6a34 34 0 0 1-3.6 8.8l5.4 9.1-8.5 8.5-9.1-5.4a34 34 0 0 1-8.8 3.6L56 94H44l-2.6-10.2a34 34 0 0 1-8.8-3.6l-9.1 5.4-8.5-8.5 5.4-9.1a34 34 0 0 1-3.6-8.8L6 56V44l10.2-2.6a34 34 0 0 1 3.6-8.8l-5.4-9.1 8.5-8.5 9.1 5.4a34 34 0 0 1 8.8-3.6L44 6Z"
        stroke="currentColor"
        strokeWidth="3.5"
        strokeLinejoin="round"
        fill="rgba(201,150,59,0.08)"
      />
      <circle cx="50" cy="50" r="22" stroke="currentColor" strokeWidth="3" />
      <circle cx="50" cy="50" r="9" stroke="currentColor" strokeWidth="2.5" />
      <line x1="50" y1="28" x2="50" y2="41" stroke="currentColor" strokeWidth="2.5" />
      <line x1="50" y1="59" x2="50" y2="72" stroke="currentColor" strokeWidth="2.5" />
      <line x1="28" y1="50" x2="41" y2="50" stroke="currentColor" strokeWidth="2.5" />
      <line x1="59" y1="50" x2="72" y2="50" stroke="currentColor" strokeWidth="2.5" />
    </svg>
  );
}

function CornerOrnament({ flipX = false, flipY = false }: { readonly flipX?: boolean; readonly flipY?: boolean }) {
  const transform = `scale(${flipX ? -1 : 1}, ${flipY ? -1 : 1})`;
  return (
    <svg
      viewBox="0 0 28 28"
      fill="none"
      className="h-7 w-7 pointer-events-none select-none"
      style={{ transform }}
      aria-hidden="true"
    >
      <path d="M2 24V4a2 2 0 0 1 2-2h20" stroke="#f5d076" strokeWidth="2.5" strokeLinecap="square" />
      <path d="M6 18V8a2 2 0 0 1 2-2h10" stroke="#b97f2a" strokeWidth="1.5" strokeLinecap="square" />
      <rect x="3" y="3" width="4" height="4" fill="#ffe699" />
      <circle cx="11" cy="11" r="1.6" fill="#22f2ff" />
    </svg>
  );
}

const REMEMBER_ID_STORAGE_KEY = 'ro_remembered_login_id';

function loadRememberedEmail(): string {
  if (typeof window === 'undefined') return '';
  try {
    return window.localStorage.getItem(REMEMBER_ID_STORAGE_KEY) ?? '';
  } catch {
    return '';
  }
}

function saveRememberedEmail(email: string): void {
  if (typeof window === 'undefined') return;
  try {
    const trimmed = email.trim();
    if (trimmed) {
      window.localStorage.setItem(REMEMBER_ID_STORAGE_KEY, trimmed);
    } else {
      window.localStorage.removeItem(REMEMBER_ID_STORAGE_KEY);
    }
  } catch {
    // Ignore storage quota or private-mode errors
  }
}

function clearRememberedEmail(): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.removeItem(REMEMBER_ID_STORAGE_KEY);
  } catch {
    // Ignore storage errors
  }
}

function EyeToggleIcon({ visible }: { readonly visible: boolean }) {
  if (visible) {
    return (
      <svg viewBox="0 0 24 24" fill="none" className="h-4.5 w-4.5" aria-hidden="true">
        <path
          d="M2.5 12s3.5-6.5 9.5-6.5S21.5 12 21.5 12s-3.5 6.5-9.5 6.5S2.5 12 2.5 12Z"
          stroke="currentColor"
          strokeWidth="1.9"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        <circle cx="12" cy="12" r="3" stroke="currentColor" strokeWidth="1.9" />
      </svg>
    );
  }
  return (
    <svg viewBox="0 0 24 24" fill="none" className="h-4.5 w-4.5" aria-hidden="true">
      <path
        d="M3 3l18 18M10.6 10.6a2.8 2.8 0 0 0 3.8 3.8M9.4 5.7A10.6 10.6 0 0 1 12 5.5c6 0 9.5 6.5 9.5 6.5a17.6 17.6 0 0 1-3.3 4.1M6.4 6.4A17.8 17.8 0 0 0 2.5 12s3.5 6.5 9.5 6.5a10.4 10.4 0 0 0 3.7-.7"
        stroke="currentColor"
        strokeWidth="1.9"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

export function AuthScreen({ kickedReason, onClearKicked, onAuthSuccess }: AuthScreenProps) {
  const [mode, setMode] = useState<AuthMode>('login');
  const [email, setEmail] = useState<string>(() => loadRememberedEmail());
  const [rememberId, setRememberId] = useState<boolean>(() => loadRememberedEmail().length > 0);
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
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
    setShowPassword(false);
    setShowConfirmPassword(false);
    setErrorMessage(null);
    setInfoMessage(null);
  };

  const handleEmailChange = (nextEmail: string): void => {
    setEmail(nextEmail);
    if (rememberId) {
      saveRememberedEmail(nextEmail);
    }
  };

  const handleToggleRememberId = (checked: boolean): void => {
    setRememberId(checked);
    if (checked) {
      saveRememberedEmail(email);
    } else {
      clearRememberedEmail();
    }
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

    if (rememberId) {
      saveRememberedEmail(trimmedEmail);
    } else {
      clearRememberedEmail();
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
    <div className="relative min-h-screen overflow-hidden bg-gradient-to-b from-[#060b16] via-[#0c1629] to-[#150b24] flex items-center justify-center px-4 py-6">
      {/* Multiverse Backdrop: Nebula Aura, Clockwork Gears, Glitch Shards & Synthwave Grid */}
      <div className="pointer-events-none fixed inset-0 overflow-hidden select-none" aria-hidden="true">
        {/* Radial Dimensional Glows */}
        <div className="absolute -top-24 left-1/2 -translate-x-1/2 h-[420px] w-[780px] rounded-full bg-[radial-gradient(ellipse_at_center,rgba(34,242,255,0.18)_0%,rgba(255,43,214,0.12)_45%,transparent_75%)] blur-2xl" />
        <div className="absolute top-[16%] left-[8%] h-72 w-72 rounded-full bg-[#ff2bd6]/12 blur-3xl" />
        <div className="absolute top-[18%] right-[8%] h-72 w-72 rounded-full bg-[#22f2ff]/12 blur-3xl" />
        <div className="absolute bottom-[10%] left-1/2 -translate-x-1/2 h-64 w-[620px] rounded-full bg-[#d99b38]/10 blur-3xl" />

        {/* Subtle Rotating Brass Clockwork Gears */}
        <ClockworkGearSvg className="ro-gear-spin absolute -top-14 -left-16 h-64 w-64 text-[#c9963b]/15" />
        <ClockworkGearSvg className="ro-gear-spin-rev absolute top-28 left-24 h-36 w-36 text-[#f5d076]/12" />
        <ClockworkGearSvg className="ro-gear-spin-rev absolute -top-10 -right-20 h-72 w-72 text-[#c9963b]/14" />
        <ClockworkGearSvg className="ro-gear-spin absolute bottom-16 right-16 h-44 w-44 text-[#f5d076]/10" />

        {/* Floating Pixel Glitch Shards & Bars (matching the logo's dimensional rifts) */}
        <div className="ro-shard-pulse absolute top-[14%] left-[14%] h-7 w-14 border border-[#ff2bd6]/60 bg-gradient-to-br from-[#22f2ff]/25 to-[#ff2bd6]/25 shadow-[0_0_16px_rgba(255,43,214,0.35)]" />
        <div
          className="ro-shard-pulse absolute top-[22%] right-[13%] h-6 w-12 border border-[#22f2ff]/60 bg-gradient-to-br from-[#ff2bd6]/25 to-[#22f2ff]/25 shadow-[0_0_16px_rgba(34,242,255,0.35)]"
          style={{ animationDelay: '1.8s' }}
        />
        <div
          className="ro-shard-pulse absolute bottom-[26%] left-[10%] h-4 w-9 border border-[#22f2ff]/50 bg-[#22f2ff]/15"
          style={{ animationDelay: '3.1s' }}
        />
        <div
          className="ro-shard-pulse absolute bottom-[22%] right-[11%] h-5 w-11 border border-[#ff2bd6]/50 bg-[#ff2bd6]/15"
          style={{ animationDelay: '0.9s' }}
        />

        {/* Crisp Pixel Glitch Dashes */}
        <div className="absolute top-[28%] left-[22%] h-[3px] w-10 bg-[#22f2ff]/45 shadow-[0_0_8px_#22f2ff]" />
        <div className="absolute top-[30%] left-[25%] h-[2px] w-6 bg-[#ff2bd6]/55" />
        <div className="absolute top-[24%] right-[21%] h-[3px] w-12 bg-[#ff2bd6]/45 shadow-[0_0_8px_#ff2bd6]" />
        <div className="absolute top-[26%] right-[19%] h-[2px] w-7 bg-[#22f2ff]/55" />

        {/* Retro Synthwave Perspective Floor Grid (echoing the logo's right rift portal) */}
        <div className="absolute inset-x-[-20%] bottom-[-40px] h-[36vh] overflow-hidden opacity-75">
          <div className="ro-synth-grid h-full w-full" />
        </div>
        <div className="absolute inset-x-0 bottom-0 h-28 bg-gradient-to-t from-[#060913] via-[#060913]/65 to-transparent" />
      </div>

      {/* Main Centered Column: Logo + Ornate Clockwork-Cyber Login Frame */}
      <div className="relative z-10 w-full max-w-2xl flex flex-col items-center gap-3 sm:gap-4">
        {/* Game Logo (Transparent Pixel-Art PNG) */}
        <header className="relative w-full flex flex-col items-center text-center select-none">
          <h1 className="sr-only">{GAME_TITLE}</h1>
          <div className="pointer-events-none absolute inset-x-10 top-1/2 -translate-y-1/2 h-36 rounded-full bg-[radial-gradient(ellipse_at_center,rgba(245,208,118,0.22)_0%,rgba(34,242,255,0.16)_45%,rgba(255,43,214,0.12)_70%,transparent_100%)] blur-2xl" />
          <img
            src="/assets/logo.png"
            alt={GAME_TITLE}
            draggable={false}
            className="ro-logo-float relative z-10 w-full max-w-[560px] h-auto object-contain pointer-events-none drop-shadow-[0_12px_26px_rgba(0,0,0,0.82)]"
          />
        </header>

        {/* Login Frame: Ornate Brass Border + Deep Clockwork Teal Body + Neon Glitch Edge Ticks */}
        <div className="relative w-full max-w-[448px]">
          {/* Subtle Neon Glitch Side Accents */}
          <div
            className="pointer-events-none absolute -left-2.5 top-10 h-14 w-[3px] bg-gradient-to-b from-transparent via-[#ff2bd6] to-[#22f2ff] shadow-[0_0_10px_#ff2bd6]"
            aria-hidden="true"
          />
          <div
            className="pointer-events-none absolute -left-4 top-16 h-6 w-[2px] bg-[#22f2ff]/80"
            aria-hidden="true"
          />
          <div
            className="pointer-events-none absolute -right-2.5 bottom-12 h-14 w-[3px] bg-gradient-to-b from-[#22f2ff] via-[#ff2bd6] to-transparent shadow-[0_0_10px_#22f2ff]"
            aria-hidden="true"
          />
          <div
            className="pointer-events-none absolute -right-4 bottom-20 h-6 w-[2px] bg-[#ff2bd6]/80"
            aria-hidden="true"
          />

          {/* Outer Brass Rim */}
          <div className="relative rounded-2xl p-[2px] bg-gradient-to-b from-[#ffe28a] via-[#b87f29] to-[#6a4414] shadow-[0_20px_50px_rgba(0,0,0,0.8),0_0_32px_rgba(34,242,255,0.12)]">
            {/* Inner Deep Outline & Clockwork Teal Surface */}
            <section className="relative rounded-[14px] border border-[#241409] bg-gradient-to-b from-[#102837]/95 via-[#0a1b28]/96 to-[#0b1322]/98 backdrop-blur-md p-6 sm:p-7 overflow-hidden">
              {/* Top Ornate Brass Trim Highlight */}
              <div
                className="pointer-events-none absolute inset-x-8 top-0 h-[2px] bg-gradient-to-r from-transparent via-[#ffe596]/80 to-transparent"
                aria-hidden="true"
              />
              {/* Bottom Cyan/Magenta Rift Trim */}
              <div
                className="pointer-events-none absolute inset-x-10 bottom-0 h-[2px] bg-gradient-to-r from-transparent via-[#22f2ff]/60 via-50% to-transparent"
                aria-hidden="true"
              />

              {/* 4 Ornate Steampunk Corner Brackets */}
              <div className="absolute top-1.5 left-1.5">
                <CornerOrnament />
              </div>
              <div className="absolute top-1.5 right-1.5">
                <CornerOrnament flipX />
              </div>
              <div className="absolute bottom-1.5 left-1.5">
                <CornerOrnament flipY />
              </div>
              <div className="absolute bottom-1.5 right-1.5">
                <CornerOrnament flipX flipY />
              </div>

              {kickedReason && (
                <div
                  role="alert"
                  className="mb-5 rounded-xl border border-[#f5d076]/55 bg-[#4a2b0d]/55 px-4 py-3 text-sm text-[#fde6a6] flex items-start justify-between gap-3 shadow-inner"
                >
                  <div>
                    <div className="font-bold text-[#ffe28a]">การเชื่อมต่อถูกตัด</div>
                    <p className="mt-0.5 text-xs sm:text-sm text-[#f7dca0]/90">
                      {formatKickMessage(kickedReason)}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={onClearKicked}
                    className="text-[#ffe28a] hover:text-white text-xs font-bold shrink-0 cursor-pointer"
                  >
                    ปิด
                  </button>
                </div>
              )}

              {/* Mode Tabs: Styled like the Royal Teal & Burgundy Ribbon Banner */}
              <div className="grid grid-cols-2 gap-1.5 rounded-xl bg-[#061019]/90 p-1.5 border border-[#7c5622]/75 shadow-[inset_0_2px_8px_rgba(0,0,0,0.75)]">
                <button
                  type="button"
                  onClick={() => switchMode('login')}
                  className={`relative rounded-lg py-2.5 text-sm font-extrabold tracking-wide transition cursor-pointer ${
                    mode === 'login'
                      ? 'bg-gradient-to-b from-[#1a485c] via-[#123344] to-[#0c2330] text-[#ffe596] border border-[#e3b252]/80 shadow-[0_0_16px_rgba(34,242,255,0.22),inset_0_1px_0_rgba(255,235,168,0.45)]'
                      : 'text-[#8ea9bc] hover:text-[#f5d076] border border-transparent'
                  }`}
                >
                  เข้าสู่ระบบ
                  {mode === 'login' && (
                    <span className="pointer-events-none absolute inset-x-4 bottom-0 h-[2px] bg-gradient-to-r from-[#ff2bd6] via-[#22f2ff] to-[#ff2bd6]" />
                  )}
                </button>
                <button
                  type="button"
                  onClick={() => switchMode('register')}
                  className={`relative rounded-lg py-2.5 text-sm font-extrabold tracking-wide transition cursor-pointer ${
                    mode === 'register'
                      ? 'bg-gradient-to-b from-[#6e1f3a] via-[#4f162b] to-[#360e1e] text-[#ffe596] border border-[#e3b252]/80 shadow-[0_0_16px_rgba(255,43,214,0.25),inset_0_1px_0_rgba(255,235,168,0.45)]'
                      : 'text-[#8ea9bc] hover:text-[#f5d076] border border-transparent'
                  }`}
                >
                  สมัครสมาชิก
                  {mode === 'register' && (
                    <span className="pointer-events-none absolute inset-x-4 bottom-0 h-[2px] bg-gradient-to-r from-[#22f2ff] via-[#ff2bd6] to-[#22f2ff]" />
                  )}
                </button>
              </div>

              <form onSubmit={(e) => void handleSubmit(e)} className="mt-5 space-y-4">
                <div>
                  <label
                    htmlFor="auth-email"
                    className="flex items-center gap-1.5 text-xs font-bold tracking-wide text-[#f0cc78] mb-1.5"
                  >
                    <span className="inline-block h-1.5 w-1.5 rotate-45 bg-[#22f2ff] shadow-[0_0_6px_#22f2ff]" />
                    อีเมล / ID (Email)
                  </label>
                  <input
                    id="auth-email"
                    type="email"
                    autoComplete="username"
                    required
                    value={email}
                    onChange={(e) => handleEmailChange(e.target.value)}
                    placeholder="player@example.com"
                    className="w-full rounded-xl border border-[#7c5723]/80 bg-[#06111b]/90 px-4 py-2.5 text-sm text-[#f4f8fc] placeholder-[#5a758a] shadow-[inset_0_2px_6px_rgba(0,0,0,0.65)] transition focus:border-[#22f2ff] focus:outline-none focus:ring-2 focus:ring-[#22f2ff]/30 focus:shadow-[inset_0_2px_6px_rgba(0,0,0,0.65),0_0_14px_rgba(34,242,255,0.2)]"
                  />
                  <label
                    htmlFor="auth-remember-id"
                    className="mt-2 inline-flex items-center gap-2 cursor-pointer select-none group"
                  >
                    <span className="relative flex h-4 w-4 items-center justify-center">
                      <input
                        id="auth-remember-id"
                        type="checkbox"
                        checked={rememberId}
                        onChange={(e) => handleToggleRememberId(e.target.checked)}
                        className="peer sr-only"
                      />
                      <span className="h-4 w-4 rounded border border-[#9c7130] bg-[#06111b] shadow-[inset_0_1px_3px_rgba(0,0,0,0.75)] transition peer-checked:border-[#22f2ff] peer-checked:bg-[#103647] peer-focus-visible:ring-2 peer-focus-visible:ring-[#22f2ff]/50" />
                      <svg
                        viewBox="0 0 12 12"
                        fill="none"
                        className="pointer-events-none absolute h-3 w-3 text-[#ffe596] opacity-0 transition peer-checked:opacity-100"
                        aria-hidden="true"
                      >
                        <path
                          d="M2.2 6.2 4.8 8.8 9.8 3.3"
                          stroke="currentColor"
                          strokeWidth="2"
                          strokeLinecap="round"
                          strokeLinejoin="round"
                        />
                      </svg>
                    </span>
                    <span className="text-xs font-semibold text-[#c5d7e5] group-hover:text-[#ffe596] transition">
                      จดจำ ID (อีเมล)
                    </span>
                  </label>
                </div>

                <div>
                  <label
                    htmlFor="auth-password"
                    className="flex items-center gap-1.5 text-xs font-bold tracking-wide text-[#f0cc78] mb-1.5"
                  >
                    <span className="inline-block h-1.5 w-1.5 rotate-45 bg-[#ff2bd6] shadow-[0_0_6px_#ff2bd6]" />
                    รหัสผ่าน (Password)
                  </label>
                  <div className="relative">
                    <input
                      id="auth-password"
                      type={showPassword ? 'text' : 'password'}
                      autoComplete={mode === 'login' ? 'off' : 'new-password'}
                      required
                      minLength={6}
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder="อย่างน้อย 6 ตัวอักษร"
                      className="w-full rounded-xl border border-[#7c5723]/80 bg-[#06111b]/90 pl-4 pr-11 py-2.5 text-sm text-[#f4f8fc] placeholder-[#5a758a] shadow-[inset_0_2px_6px_rgba(0,0,0,0.65)] transition focus:border-[#22f2ff] focus:outline-none focus:ring-2 focus:ring-[#22f2ff]/30 focus:shadow-[inset_0_2px_6px_rgba(0,0,0,0.65),0_0_14px_rgba(34,242,255,0.2)]"
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword((prev) => !prev)}
                      aria-label={showPassword ? 'ซ่อนรหัสผ่าน' : 'แสดงรหัสผ่าน'}
                      title={showPassword ? 'ซ่อนรหัสผ่าน' : 'แสดงรหัสผ่าน'}
                      className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded-lg p-1.5 text-[#c9a45c] hover:text-[#22f2ff] hover:bg-[#112c3d]/70 transition cursor-pointer"
                    >
                      <EyeToggleIcon visible={showPassword} />
                    </button>
                  </div>
                </div>

                {mode === 'register' && (
                  <div>
                    <label
                      htmlFor="auth-confirm-password"
                      className="flex items-center gap-1.5 text-xs font-bold tracking-wide text-[#f0cc78] mb-1.5"
                    >
                      <span className="inline-block h-1.5 w-1.5 rotate-45 bg-[#f5d076] shadow-[0_0_6px_#f5d076]" />
                      ยืนยันรหัสผ่าน (Confirm Password)
                    </label>
                    <div className="relative">
                      <input
                        id="auth-confirm-password"
                        type={showConfirmPassword ? 'text' : 'password'}
                        autoComplete="new-password"
                        required
                        minLength={6}
                        value={confirmPassword}
                        onChange={(e) => setConfirmPassword(e.target.value)}
                        placeholder="กรอกรหัสผ่านอีกครั้ง"
                        className="w-full rounded-xl border border-[#7c5723]/80 bg-[#06111b]/90 pl-4 pr-11 py-2.5 text-sm text-[#f4f8fc] placeholder-[#5a758a] shadow-[inset_0_2px_6px_rgba(0,0,0,0.65)] transition focus:border-[#22f2ff] focus:outline-none focus:ring-2 focus:ring-[#22f2ff]/30 focus:shadow-[inset_0_2px_6px_rgba(0,0,0,0.65),0_0_14px_rgba(34,242,255,0.2)]"
                      />
                      <button
                        type="button"
                        onClick={() => setShowConfirmPassword((prev) => !prev)}
                        aria-label={showConfirmPassword ? 'ซ่อนยืนยันรหัสผ่าน' : 'แสดงยืนยันรหัสผ่าน'}
                        title={showConfirmPassword ? 'ซ่อนยืนยันรหัสผ่าน' : 'แสดงยืนยันรหัสผ่าน'}
                        className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded-lg p-1.5 text-[#c9a45c] hover:text-[#22f2ff] hover:bg-[#112c3d]/70 transition cursor-pointer"
                      >
                        <EyeToggleIcon visible={showConfirmPassword} />
                      </button>
                    </div>
                  </div>
                )}

                {errorMessage && (
                  <div
                    role="alert"
                    className="rounded-xl border border-[#ff2bd6]/55 bg-[#420d26]/70 px-4 py-2.5 text-xs sm:text-sm text-[#ffd1ec]"
                  >
                    {errorMessage}
                  </div>
                )}

                {infoMessage && (
                  <div className="rounded-xl border border-[#22f2ff]/55 bg-[#0c3242]/75 px-4 py-2.5 text-xs sm:text-sm text-[#c7f9ff]">
                    {infoMessage}
                  </div>
                )}

                {/* Ornate Burnished Gold CTA Button (matching the RANDOMIZER metallic gold lettering) */}
                <button
                  type="submit"
                  disabled={submitting || googleLoading}
                  className="group relative w-full overflow-hidden rounded-xl border-2 border-[#ffe8a3] bg-gradient-to-b from-[#ffe494] via-[#d79a35] to-[#9b5e16] py-3 text-sm font-black tracking-wide text-[#211104] shadow-[0_6px_22px_rgba(215,154,53,0.35),inset_0_2px_0_rgba(255,250,224,0.75),inset_0_-2px_0_rgba(79,42,8,0.65)] transition hover:brightness-110 hover:shadow-[0_0_24px_rgba(34,242,255,0.38),0_6px_22px_rgba(215,154,53,0.45)] active:scale-[0.99] disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer"
                >
                  <span className="relative z-10 drop-shadow-[0_1px_0_rgba(255,245,204,0.65)]">
                    {submitting
                      ? 'กำลังเปิดประตูมิติ...'
                      : mode === 'login'
                        ? 'เข้าสู่ประตูมิติ (Login)'
                        : 'สร้างบัญชีนักผจญภัย (Register)'}
                  </span>
                </button>
              </form>

              {/* Ornate Brass Divider */}
              <div className="mt-5">
                <div className="flex items-center gap-3">
                  <div className="h-[1px] flex-1 bg-gradient-to-r from-transparent via-[#9c6f2e]/80 to-[#f5d076]/70" />
                  <span className="text-[11px] font-bold tracking-wide text-[#c8b28a] whitespace-nowrap">
                    หรือเข้าสู่ระบบด่วนด้วย
                  </span>
                  <div className="h-[1px] flex-1 bg-gradient-to-l from-transparent via-[#9c6f2e]/80 to-[#f5d076]/70" />
                </div>

                <button
                  type="button"
                  disabled={submitting || googleLoading}
                  onClick={() => void handleGoogleLogin()}
                  className="mt-3.5 w-full flex items-center justify-center gap-2.5 rounded-xl border border-[#8e672b]/85 bg-gradient-to-b from-[#132c3d] to-[#0a1a26] py-2.5 text-sm font-bold text-[#f3ebd8] shadow-[inset_0_1px_0_rgba(245,208,118,0.22)] transition hover:border-[#22f2ff]/80 hover:text-white hover:shadow-[0_0_18px_rgba(34,242,255,0.22)] active:scale-[0.99] cursor-pointer disabled:opacity-50"
                >
                  <svg viewBox="0 0 24 24" className="h-4 w-4 shrink-0" aria-hidden="true">
                    <path
                      fill="#EA4335"
                      d="M12 10.2v3.9h5.4c-.2 1.3-1.5 3.8-5.4 3.8-3.3 0-5.9-2.7-5.9-6s2.6-6 5.9-6c1.9 0 3.1.8 3.8 1.5l2.6-2.5C16.7 3.4 14.6 2.5 12 2.5 6.8 2.5 2.5 6.8 2.5 12s4.3 9.5 9.5 9.5c5.5 0 9.1-3.9 9.1-9.3 0-.6-.1-1.1-.2-1.6H12Z"
                    />
                    <path
                      fill="#34A853"
                      d="M3.6 7.3 6.8 9.7C7.7 7.4 9.7 6 12 6c1.9 0 3.1.8 3.8 1.5l2.6-2.5C16.7 3.4 14.6 2.5 12 2.5c-3.7 0-6.9 2.1-8.4 4.8Z"
                    />
                    <path
                      fill="#FBBC05"
                      d="M12 21.5c2.5 0 4.7-.8 6.3-2.3l-3-2.4c-.8.6-1.9 1.1-3.3 1.1-3.8 0-5.1-2.5-5.4-3.7l-3.2 2.4c1.6 3 4.8 4.9 8.6 4.9Z"
                    />
                    <path
                      fill="#4285F4"
                      d="M21.1 12.2c0-.6-.1-1.1-.2-1.6H12v3.9h5.4c-.3 1.2-1 2.2-2.1 2.9l3 2.4c1.8-1.6 2.8-4.1 2.8-7.6Z"
                    />
                  </svg>
                  <span>
                    {googleLoading ? 'กำลังเชื่อมต่อไปยัง Google...' : 'เข้าสู่ระบบด้วย Google'}
                  </span>
                </button>
              </div>

              <p className="mt-5 text-center text-[11px] text-[#7d9ab0]">
                เชื่อมต่ออย่างปลอดภัยด้วย Supabase Auth (Email & Google OAuth) • จำกัด 1 เซสชันต่อบัญชี
              </p>
            </section>
          </div>
        </div>
      </div>
    </div>
  );
}
