import React, { useEffect, useState } from 'react';
import { ArrowRight, Eye, EyeOff, Lock, ShieldCheck } from 'lucide-react';
import { apiFetch, setAuthToken } from '../lib/api.ts';
import { signInWithGoogle } from '../lib/firebase.ts';
import type { UserProfile } from '../types/app.ts';
import { ClayScene3D } from './ClayScene3D.tsx';
import { Avatar, BrandLogo, ClayTilt, HERO_3D_URL, MASCOT_3D_URL } from './ui/Primitives.tsx';

export function AuthScreen({
  initialInviteCode,
  onAuthenticated,
}: {
  initialInviteCode?: string;
  onAuthenticated: (user: UserProfile, token: string) => void;
}) {
  const [mode, setMode] = useState<'login' | 'register' | 'reset'>(initialInviteCode ? 'register' : 'login');
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [requires2fa, setRequires2fa] = useState(false);
  const [inviter, setInviter] = useState<{ fullName: string; username: string; avatarUrl: string | null } | null>(null);

  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');
  const [totpCode, setTotpCode] = useState('');

  const [fullName, setFullName] = useState('');
  const [username, setUsername] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [dateOfBirth, setDateOfBirth] = useState('');
  const [gender, setGender] = useState('');
  const [regPassword, setRegPassword] = useState('');
  const [inviteCode, setInviteCode] = useState(initialInviteCode || '');

  const [resetTarget, setResetTarget] = useState('');
  const [resetCode, setResetCode] = useState('');
  const [resetNewPassword, setResetNewPassword] = useState('');
  const [resetSent, setResetSent] = useState(false);

  useEffect(() => {
    if (!initialInviteCode) return;
    apiFetch<{ inviter: { fullName: string; username: string; avatarUrl: string | null } }>(
      `/api/invite/${encodeURIComponent(initialInviteCode)}`,
    )
      .then((res) => setInviter(res.inviter))
      .catch(() => setInviter(null));
  }, [initialInviteCode]);

  const handleGoogle = async () => {
    setError('');
    setNotice('');
    setLoading(true);
    try {
      const cred = await signInWithGoogle();
      const idToken = await cred.user.getIdToken();
      const res = await apiFetch<{ user: UserProfile; token: string }>('/api/auth/google', {
        method: 'POST',
        body: JSON.stringify({ idToken, inviteCode: inviteCode.trim() }),
      });
      setAuthToken(res.token);
      onAuthenticated(res.user, res.token);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Google sign-in was cancelled or failed.');
    } finally {
      setLoading(false);
    }
  };

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setNotice('');
    setLoading(true);
    try {
      const res = await apiFetch<{ user?: UserProfile; token?: string; requiresTwoFactor?: boolean }>(
        '/api/auth/login',
        {
          method: 'POST',
          body: JSON.stringify({ identifier, password, totpCode: requires2fa ? totpCode : undefined }),
        },
      );
      if (res.requiresTwoFactor) {
        setRequires2fa(true);
        setNotice('Enter the 6-digit code from your authenticator app.');
        return;
      }
      if (res.user && res.token) {
        setAuthToken(res.token);
        onAuthenticated(res.user, res.token);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Sign in failed.');
    } finally {
      setLoading(false);
    }
  };

  const handleRegister = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setNotice('');
    setLoading(true);
    try {
      const res = await apiFetch<{ user: UserProfile; token: string }>('/api/auth/register', {
        method: 'POST',
        body: JSON.stringify({
          fullName,
          username,
          email,
          phone,
          dateOfBirth,
          gender,
          password: regPassword,
          inviteCode: inviteCode.trim(),
        }),
      });
      setAuthToken(res.token);
      onAuthenticated(res.user, res.token);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Registration failed.');
    } finally {
      setLoading(false);
    }
  };

  const handleRequestReset = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setNotice('');
    setLoading(true);
    try {
      const res = await apiFetch<{ message: string }>('/api/auth/request-otp', {
        method: 'POST',
        body: JSON.stringify({ target: resetTarget, purpose: 'password_reset' }),
      });
      setResetSent(true);
      setNotice(res.message);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to send reset code.');
    } finally {
      setLoading(false);
    }
  };

  const handleConfirmReset = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setLoading(true);
    try {
      await apiFetch('/api/auth/reset-password', {
        method: 'POST',
        body: JSON.stringify({ target: resetTarget, code: resetCode, newPassword: resetNewPassword }),
      });
      setMode('login');
      setResetSent(false);
      setNotice('Password updated. You can now sign in.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Password reset failed.');
    } finally {
      setLoading(false);
    }
  };

  const inputClass =
    'clay-pill-input w-full px-4 py-2.5 text-sm rounded-2xl text-[#1E1530] dark:text-[#F4EFFB] placeholder:text-[#9889B3] focus:ring-2 focus:ring-violet-500/30 outline-none transition-all';

  return (
    <div className="relative min-h-screen grid lg:grid-cols-12 p-4 lg:p-6 gap-6 bg-[#F6F2FA] dark:bg-[#100D18] text-[#1E1530] dark:text-[#F4EFFB]">
      <ClayScene3D dark={document.documentElement.classList.contains('dark')} variant="hero" />

      {/* Left 3D claymorphic showcase panel */}
      <div className="relative z-10 hidden lg:flex lg:col-span-6 overflow-hidden rounded-[32px] clay-panel clay-enter-3d p-10 flex-col justify-between">
        <img
          src={HERO_3D_URL}
          alt="3D floating lavender chat bubbles, purple mug, and potted succulent"
          referrerPolicy="no-referrer"
          className="absolute inset-0 w-full h-full object-cover opacity-85 dark:opacity-25 pointer-events-none"
        />
        <div className="absolute inset-0 bg-gradient-to-b from-white/55 via-white/20 to-[#F3ECFB]/90 dark:from-[#171127]/85 dark:via-[#171127]/65 dark:to-[#120D1E]/95 pointer-events-none" />

        <div className="relative z-10 flex items-center gap-3">
          <BrandLogo size={46} />
          <span className="font-display font-bold text-2xl tracking-tight text-[#211734] dark:text-white">
            WeChat
          </span>
        </div>

        <div className="relative z-10 flex items-end justify-between gap-6">
          <div className="max-w-md space-y-4">
            <h1 className="font-display text-4xl font-bold leading-tight tracking-tight text-[#201435] dark:text-white [text-wrap:balance]">
              Conversations, calls, and communities in crisp 3D calm.
            </h1>
            <p className="text-[#5B4D73] dark:text-[#C5B8DD] text-base leading-relaxed">
              Message instantly with optional end-to-end encryption, send voice notes, launch audio and video calls, share stories, and build vibrant groups.
            </p>
            <div className="flex items-center gap-5 text-xs font-medium text-[#6B5A87] dark:text-[#B3A4D0] pt-2">
              <span>Instant messaging</span>
              <span aria-hidden="true">·</span>
              <span>Voice &amp; video calls</span>
              <span aria-hidden="true">·</span>
              <span>Stories &amp; groups</span>
            </div>
          </div>

          <ClayTilt intensity={14} className="shrink-0 hidden xl:block">
            <img
              src={MASCOT_3D_URL}
              alt="WeChat 3D mascot sitting on a purple beanbag"
              referrerPolicy="no-referrer"
              className="clay-float w-48 h-60 object-contain rounded-3xl mix-blend-multiply dark:mix-blend-normal"
            />
          </ClayTilt>
        </div>
      </div>

      {/* Right auth card */}
      <div className="relative z-10 lg:col-span-6 flex items-center justify-center p-2 sm:p-6">
        <div className="clay-panel clay-enter-3d w-full max-w-md rounded-[32px] p-7 sm:p-9">
          <div className="flex items-center gap-2.5 mb-7 lg:hidden">
            <BrandLogo size={40} />
            <span className="font-display font-bold text-xl tracking-tight">WeChat</span>
          </div>

          {inviter && (
            <div className="mb-6 flex items-center gap-3 p-3.5 rounded-2xl bg-[#EFE6FD] dark:bg-violet-950/40">
              <Avatar name={inviter.fullName} src={inviter.avatarUrl} size="sm" />
              <div className="text-sm">
                <span className="font-semibold text-[#5B13C4] dark:text-violet-200">{inviter.fullName}</span>
                <span className="text-[#5E5078] dark:text-violet-300/80"> invited you to join WeChat</span>
              </div>
            </div>
          )}

          <div className="mb-6">
            <h2 className="font-display text-2xl font-bold tracking-tight mb-1.5 text-[#1E1530] dark:text-white">
              {mode === 'login' ? 'Welcome back' : mode === 'register' ? 'Create your account' : 'Reset password'}
            </h2>
            <p className="text-sm text-[#6E6186] dark:text-[#AFA2C8]">
              {mode === 'login'
                ? 'Sign in with Google or your WeChat email or phone number.'
                : mode === 'register'
                  ? 'Join your friends, groups, and live conversations.'
                  : 'Verify your account to set a new password.'}
            </p>
          </div>

          {mode !== 'reset' && (
            <>
              <div className="flex p-1 mb-5 rounded-2xl bg-[#F3EDF9] dark:bg-[#141020]">
                <button
                  type="button"
                  onClick={() => {
                    setMode('login');
                    setError('');
                    setNotice('');
                  }}
                  className={`flex-1 py-2 text-sm font-semibold rounded-xl transition-all whitespace-nowrap ${
                    mode === 'login'
                      ? 'bg-white dark:bg-[#261D3B] text-[#6B15DF] dark:text-white shadow-sm'
                      : 'text-[#75678E] hover:text-[#2D1B4E] dark:hover:text-white'
                  }`}
                >
                  Sign in
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setMode('register');
                    setError('');
                    setNotice('');
                  }}
                  className={`flex-1 py-2 text-sm font-semibold rounded-xl transition-all whitespace-nowrap ${
                    mode === 'register'
                      ? 'bg-white dark:bg-[#261D3B] text-[#6B15DF] dark:text-white shadow-sm'
                      : 'text-[#75678E] hover:text-[#2D1B4E] dark:hover:text-white'
                  }`}
                >
                  Create account
                </button>
              </div>

              <button
                type="button"
                disabled={loading}
                onClick={handleGoogle}
                className="clay-card clay-card-hover w-full mb-5 flex items-center justify-center gap-2.5 py-2.5 px-4 rounded-2xl text-sm font-semibold text-[#231838] dark:text-white disabled:opacity-50"
              >
                <svg className="w-4 h-4 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
                  <path fill="#4285F4" d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z" />
                  <path fill="#34A853" d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z" />
                  <path fill="#FBBC05" d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z" />
                  <path fill="#EA4335" d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z" />
                </svg>
                Continue with Google
              </button>

              <div className="relative mb-5 text-center">
                <div className="absolute inset-0 flex items-center">
                  <div className="w-full border-t border-violet-100 dark:border-violet-500/15" />
                </div>
                <span className="relative px-3 bg-white dark:bg-[#191326] text-xs text-[#8E81A4]">or with email</span>
              </div>
            </>
          )}

          {error && (
            <div role="alert" className="mb-4 px-4 py-2.5 rounded-2xl bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900 text-xs text-red-700 dark:text-red-300">
              {error}
            </div>
          )}
          {notice && (
            <div className="mb-4 px-4 py-2.5 rounded-2xl bg-[#EFE6FD] dark:bg-violet-950/40 text-xs text-[#5B13C4] dark:text-violet-200">
              {notice}
            </div>
          )}

          {mode === 'login' && (
            <form onSubmit={handleLogin} className="space-y-3.5">
              <div>
                <label className="block text-xs font-semibold text-[#5E5078] dark:text-[#AFA2C8] mb-1.5">
                  Email or phone number
                </label>
                <input
                  type="text"
                  required
                  value={identifier}
                  onChange={(e) => setIdentifier(e.target.value)}
                  placeholder="you@example.com or +1 555 0100"
                  className={inputClass}
                />
              </div>
              <div>
                <div className="flex items-center justify-between mb-1.5">
                  <label className="text-xs font-semibold text-[#5E5078] dark:text-[#AFA2C8]">Password</label>
                  <button
                    type="button"
                    onClick={() => {
                      setMode('reset');
                      setError('');
                      setNotice('');
                    }}
                    className="text-xs font-semibold text-[#7C1CFA] dark:text-violet-300 hover:underline"
                  >
                    Forgot password?
                  </button>
                </div>
                <div className="relative">
                  <input
                    type={showPassword ? 'text' : 'password'}
                    required
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="Enter your password"
                    className={`${inputClass} pr-10`}
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((v) => !v)}
                    aria-label={showPassword ? 'Hide password' : 'Show password'}
                    className="absolute right-3 top-1/2 -translate-y-1/2 text-[#8E81A4] hover:text-[#7C1CFA]"
                  >
                    {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
              </div>
              {requires2fa && (
                <div>
                  <label className="block text-xs font-semibold text-[#5E5078] dark:text-[#AFA2C8] mb-1.5 flex items-center gap-1.5">
                    <ShieldCheck className="w-3.5 h-3.5 text-[#7C1CFA]" />
                    Authenticator code
                  </label>
                  <input
                    type="text"
                    required
                    inputMode="numeric"
                    maxLength={6}
                    value={totpCode}
                    onChange={(e) => setTotpCode(e.target.value)}
                    placeholder="123456"
                    className={`${inputClass} font-mono tracking-widest tabular-nums`}
                  />
                </div>
              )}
              <button
                type="submit"
                disabled={loading}
                className="clay-btn-purple w-full py-3 px-4 rounded-full text-sm font-semibold flex items-center justify-center gap-2 disabled:opacity-50 mt-2"
              >
                {loading ? 'Signing in...' : 'Sign in'}
                <ArrowRight className="w-4 h-4" />
              </button>
            </form>
          )}

          {mode === 'register' && (
            <form onSubmit={handleRegister} className="space-y-3">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-[#5E5078] dark:text-[#AFA2C8] mb-1">Full name</label>
                  <input type="text" required value={fullName} onChange={(e) => setFullName(e.target.value)} placeholder="Alex Johnson" className={inputClass} />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-[#5E5078] dark:text-[#AFA2C8] mb-1">Username</label>
                  <input type="text" required value={username} onChange={(e) => setUsername(e.target.value)} placeholder="alexjohnson" className={inputClass} />
                </div>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-[#5E5078] dark:text-[#AFA2C8] mb-1">Email</label>
                  <input type="email" required value={email} onChange={(e) => setEmail(e.target.value)} placeholder="you@example.com" className={inputClass} />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-[#5E5078] dark:text-[#AFA2C8] mb-1">Phone (optional)</label>
                  <input type="tel" value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="+1 555 0100" className={inputClass} />
                </div>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-[#5E5078] dark:text-[#AFA2C8] mb-1">Date of birth</label>
                  <input type="date" value={dateOfBirth} onChange={(e) => setDateOfBirth(e.target.value)} className={inputClass} />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-[#5E5078] dark:text-[#AFA2C8] mb-1">Gender (optional)</label>
                  <select value={gender} onChange={(e) => setGender(e.target.value)} className={inputClass}>
                    <option value="">Prefer not to say</option>
                    <option value="female">Female</option>
                    <option value="male">Male</option>
                    <option value="non-binary">Non-binary</option>
                    <option value="other">Other</option>
                  </select>
                </div>
              </div>
              <div>
                <label className="block text-xs font-semibold text-[#5E5078] dark:text-[#AFA2C8] mb-1">Password</label>
                <input type={showPassword ? 'text' : 'password'} required minLength={8} value={regPassword} onChange={(e) => setRegPassword(e.target.value)} placeholder="At least 8 characters" className={inputClass} />
              </div>
              <div>
                <label className="block text-xs font-semibold text-[#5E5078] dark:text-[#AFA2C8] mb-1">Invitation code (optional)</label>
                <input type="text" value={inviteCode} onChange={(e) => setInviteCode(e.target.value)} placeholder="From a friend's invite link" className={inputClass} />
              </div>
              <button
                type="submit"
                disabled={loading}
                className="clay-btn-purple w-full py-3 px-4 rounded-full text-sm font-semibold flex items-center justify-center gap-2 disabled:opacity-50 mt-2"
              >
                {loading ? 'Creating account...' : 'Create account'}
                <ArrowRight className="w-4 h-4" />
              </button>
            </form>
          )}

          {mode === 'reset' && (
            <form onSubmit={resetSent ? handleConfirmReset : handleRequestReset} className="space-y-3.5">
              <div>
                <label className="block text-xs font-semibold text-[#5E5078] dark:text-[#AFA2C8] mb-1">
                  Email or phone number
                </label>
                <input type="text" required value={resetTarget} onChange={(e) => setResetTarget(e.target.value)} placeholder="you@example.com" className={inputClass} />
              </div>
              {resetSent && (
                <>
                  <div>
                    <label className="block text-xs font-semibold text-[#5E5078] dark:text-[#AFA2C8] mb-1">Verification code</label>
                    <input type="text" required value={resetCode} onChange={(e) => setResetCode(e.target.value)} placeholder="6-digit code" className={`${inputClass} font-mono tabular-nums`} />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-[#5E5078] dark:text-[#AFA2C8] mb-1">New password</label>
                    <input type="password" required minLength={8} value={resetNewPassword} onChange={(e) => setResetNewPassword(e.target.value)} placeholder="At least 8 characters" className={inputClass} />
                  </div>
                </>
              )}
              <button type="submit" disabled={loading} className="clay-btn-purple w-full py-3 px-4 rounded-full text-sm font-semibold">
                {resetSent ? 'Update password' : 'Send reset code'}
              </button>
              <button
                type="button"
                onClick={() => {
                  setMode('login');
                  setResetSent(false);
                  setError('');
                  setNotice('');
                }}
                className="w-full py-2 text-xs font-medium text-[#75678E] hover:text-[#7C1CFA]"
              >
                Back to sign in
              </button>
            </form>
          )}

          <p className="mt-6 flex items-center justify-center gap-1.5 text-xs text-[#8E81A4]">
            <Lock className="w-3.5 h-3.5 text-[#7C1CFA]" />
            Protected sessions, optional 2FA, and browser-based E2EE.
          </p>
        </div>
      </div>
    </div>
  );
}
