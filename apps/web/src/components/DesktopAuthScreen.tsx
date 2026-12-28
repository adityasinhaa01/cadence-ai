import { useState, FormEvent } from 'react';
import {
  KeyRound,
  ArrowRight,
  ShieldCheck,
  Sun,
  Moon,
  ChevronDown,
  ChevronUp,
  Calendar,
  Terminal,
  Briefcase,
  BellRing,
  Flame,
  GitBranch,
} from 'lucide-react';
import type { ThemeMode, UserDTO } from '@cadence/shared';
import { api, ApiError, setAuthToken } from '../lib/api';
import { CadenceLogo } from './CadenceLogo';
import { ForgotPasswordPanel, VerifyEmailPanel } from './AuthOtpPanels';
import { PasswordStrengthBar } from './PasswordStrengthBar';

interface DesktopAuthScreenProps {
  theme: ThemeMode;
  isMobile?: boolean;
  onToggleTheme: () => void;
  onAuthenticated: (user: UserDTO, token: string) => void;
}

const DESKTOP_HIGHLIGHTS = [
  {
    icon: Calendar,
    title: 'AI Study & Exam Planner',
    desc: 'Weighted blocks from syllabus PDFs, PYQs, and YouTube playlists.',
  },
  {
    icon: Terminal,
    title: 'LeetCode & GitHub Telemetry',
    desc: 'Live difficulty breakdown, streaks, and 182-day heatmaps.',
  },
  {
    icon: BellRing,
    title: 'Native OS Habit Alarms',
    desc: 'Pre-10 PM desktop reminders when daily targets are incomplete.',
  },
  {
    icon: Briefcase,
    title: 'Placement CRM & Job Radar',
    desc: 'Sync OAs and interviews straight to your calendar.',
  },
];

export function DesktopAuthScreen({
  theme,
  isMobile = false,
  onToggleTheme,
  onAuthenticated,
}: DesktopAuthScreenProps) {
  const [mode, setMode] = useState<'signin' | 'signup' | 'verify' | 'forgot'>('signin');
  const [verifyEmailAddr, setVerifyEmailAddr] = useState('');
  const [verifyCooldown, setVerifyCooldown] = useState(60);
  const [verifyExistingNotice, setVerifyExistingNotice] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showKeys, setShowKeys] = useState(false);
  const [geminiApiKey, setGeminiApiKey] = useState('');
  const [firecrawlApiKey, setFirecrawlApiKey] = useState('');
  const [leetcodeUsername, setLeetcodeUsername] = useState('');
  const [githubUsername, setGithubUsername] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    if (submitting) return;
    setError(null);
    setNotice(null);
    setSubmitting(true);

    try {
      if (mode === 'signup') {
        const res = await api.signUp({
          name: name.trim(),
          email: email.trim(),
          password,
          geminiApiKey: geminiApiKey.trim() || undefined,
          firecrawlApiKey: firecrawlApiKey.trim() || undefined,
          leetcodeUsername: leetcodeUsername.trim() || undefined,
          githubUsername: githubUsername.trim() || undefined,
        });
        if ('requiresVerification' in res) {
          setVerifyEmailAddr(res.email);
          setVerifyCooldown(res.resendCooldownSeconds || 60);
          setVerifyExistingNotice(false);
          setMode('verify');
          return;
        }
        setAuthToken(res.token);
        onAuthenticated(res.user, res.token);
      } else {
        const res = await api.signIn({
          email: email.trim(),
          password,
        });
        setAuthToken(res.token);
        onAuthenticated(res.user, res.token);
      }
    } catch (err) {
      if (err instanceof ApiError && err.code === 'EMAIL_NOT_VERIFIED') {
        const targetEmail = err.email || email.trim();
        setVerifyEmailAddr(targetEmail);
        setVerifyExistingNotice(true);
        setVerifyCooldown(0);
        setMode('verify');
        return;
      }
      setError(
        err instanceof Error ? err.message : 'Authentication failed. Please try again.'
      );
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="min-h-screen w-full grid grid-cols-1 lg:grid-cols-12 bg-[#FAF9F7] dark:bg-[#0D0D0F] text-zinc-900 dark:text-zinc-100 select-none overflow-y-auto">
      {/* Left Brand & Workspace Overview Panel */}
      <div className="hidden lg:flex lg:col-span-6 xl:col-span-7 flex-col justify-between p-10 xl:p-14 border-r border-stone-200 dark:border-zinc-800/80 bg-white/60 dark:bg-[#111114]">
        <div className="flex items-center gap-3">
          <CadenceLogo className="w-8 h-8" />
          <span className="text-lg font-semibold tracking-tight">Cadence</span>
        </div>

        <div className="space-y-8 max-w-xl">
          <div className="space-y-3">
            <h1 className="text-3xl xl:text-4xl font-bold tracking-tight leading-[1.12]">
              Your calm desktop workspace for exams, coding streaks, and placements.
            </h1>
            <p className="text-sm text-zinc-600 dark:text-zinc-400 leading-relaxed">
              Sign in to sync your schedules, LeetCode &amp; GitHub progress, and
              placement applications with native desktop notifications and tray support.
            </p>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            {DESKTOP_HIGHLIGHTS.map((item, idx) => {
              const Icon = item.icon;
              return (
                <div
                  key={item.title}
                  style={{ animationDelay: `${idx * 80}ms` }}
                  className="animate-cadence-fade-up rounded-xl border border-stone-200 dark:border-zinc-800 bg-white dark:bg-[#16161A] p-4 space-y-2"
                >
                  <div className="w-8 h-8 rounded-lg bg-[#FAF9F7] dark:bg-[#1E1E24] border border-stone-200 dark:border-zinc-700 flex items-center justify-center">
                    <Icon className="w-4 h-4 text-zinc-700 dark:text-zinc-200" />
                  </div>
                  <div className="text-xs font-semibold">{item.title}</div>
                  <div className="text-[11px] text-zinc-500 dark:text-zinc-400 leading-relaxed">
                    {item.desc}
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        <div className="flex items-center justify-between text-xs font-mono-num text-zinc-500 dark:text-zinc-400">
          <div className="flex items-center gap-4">
            <span className="inline-flex items-center gap-1.5">
              <Flame className="w-3.5 h-3.5 text-amber-500" />
              LeetCode Verified
            </span>
            <span className="inline-flex items-center gap-1.5">
              <GitBranch className="w-3.5 h-3.5 text-emerald-500" />
              GitHub Synced
            </span>
          </div>
          <span>{isMobile ? 'Android App' : 'Desktop App'}</span>
        </div>
      </div>

      {/* Right Sign-In / Sign-Up Column */}
      <div className="lg:col-span-6 xl:col-span-5 flex flex-col justify-between p-5 sm:p-10 gap-5">
        <div className="flex items-center justify-between">
          <div className="flex lg:hidden items-center gap-2.5">
            <CadenceLogo className="w-7 h-7 animate-cadence-float" />
            <div>
              <span className="text-sm font-semibold tracking-tight block leading-none">
                Cadence
              </span>
              <span className="text-[10px] text-zinc-500 dark:text-zinc-400 font-mono-num">
                {isMobile ? 'Android Workspace' : 'Desktop Workspace'}
              </span>
            </div>
          </div>
          <div className="ml-auto">
            <button
              type="button"
              onClick={onToggleTheme}
              className="p-2 rounded-lg border border-stone-200 dark:border-zinc-800 bg-white dark:bg-[#141417] text-zinc-600 dark:text-zinc-300 hover:bg-stone-100 dark:hover:bg-zinc-800 transition cursor-pointer"
              title="Toggle theme"
            >
              {theme === 'dark' ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
            </button>
          </div>
        </div>

        {/* Mobile Hero Showcase (visible below lg breakpoint) */}
        <div className="lg:hidden space-y-4 animate-cadence-fade-up">
          <div className="rounded-2xl border border-stone-200 dark:border-zinc-800/90 bg-white/80 dark:bg-[#141417] p-4 space-y-3 overflow-hidden relative">
            <div className="flex items-center justify-between gap-3">
              <div className="space-y-1">
                <div className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 text-[10px] font-medium">
                  <ShieldCheck className="w-3 h-3" />
                  Live Cloud Sync
                </div>
                <h1 className="text-lg font-bold tracking-tight leading-snug">
                  Plan exams. Ship code. Land offers.
                </h1>
              </div>
              <div className="relative shrink-0 w-12 h-12 rounded-2xl border border-stone-200 dark:border-zinc-800 bg-[#FAF9F7] dark:bg-[#1A1A20] flex items-center justify-center animate-cadence-ring">
                <CadenceLogo className="w-7 h-7 animate-cadence-float" />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2">
              {DESKTOP_HIGHLIGHTS.map((item, idx) => {
                const Icon = item.icon;
                return (
                  <div
                    key={item.title}
                    style={{ animationDelay: `${(idx + 1) * 70}ms` }}
                    className="animate-cadence-fade-up rounded-xl border border-stone-200/80 dark:border-zinc-800 bg-[#FAF9F7] dark:bg-[#18181D] p-2.5 flex items-start gap-2 transition-transform active:scale-[0.98]"
                  >
                    <Icon className="w-3.5 h-3.5 mt-0.5 shrink-0 text-zinc-700 dark:text-zinc-300" />
                    <span className="text-[11px] font-medium leading-tight text-zinc-800 dark:text-zinc-200">
                      {item.title}
                    </span>
                  </div>
                );
              })}
            </div>
          </div>
        </div>

        <div className="my-auto py-1 sm:py-6 flex items-center justify-center">
          <div
            style={{ animationDelay: '120ms' }}
            className="animate-cadence-fade-up w-full max-w-md rounded-2xl border border-stone-200 dark:border-zinc-800 bg-white dark:bg-[#141417] p-5 sm:p-7 shadow-sm space-y-5"
          >
            {mode === 'verify' ? (
              <VerifyEmailPanel
                email={verifyEmailAddr}
                initialPassword={verifyExistingNotice ? password : ''}
                initialCooldownSeconds={verifyCooldown}
                existingUserNotice={verifyExistingNotice}
                onVerified={onAuthenticated}
                onVerifiedNeedsSignIn={(msg) => {
                  setMode('signin');
                  setError(null);
                  setNotice(msg);
                }}
                onChangeEmail={() => {
                  setMode('signup');
                  setError(null);
                }}
              />
            ) : mode === 'forgot' ? (
              <ForgotPasswordPanel
                initialEmail={email}
                onBackToSignIn={(msg) => {
                  setMode('signin');
                  setError(null);
                  setPassword('');
                  if (msg) setNotice(msg);
                }}
              />
            ) : (
            <>
            <div>
              <h2 className="text-lg font-semibold">
                {mode === 'signin' ? 'Sign in to Cadence' : 'Create your account'}
              </h2>
              <p className="text-xs text-zinc-500 dark:text-zinc-400 mt-0.5">
                {mode === 'signin'
                  ? 'Sign in to open your Cadence workspace.'
                  : 'Set up your private workspace with email verification.'}
              </p>
            </div>

            <div className="grid grid-cols-2 p-1 rounded-xl bg-stone-100 dark:bg-[#1A1A1E] border border-stone-200 dark:border-zinc-800">
              <button
                type="button"
                onClick={() => {
                  setMode('signin');
                  setError(null);
                  setNotice(null);
                }}
                className={`py-2 text-xs font-semibold rounded-lg transition cursor-pointer ${
                  mode === 'signin'
                    ? 'bg-white dark:bg-zinc-800 text-zinc-900 dark:text-zinc-100 shadow-xs'
                    : 'text-zinc-500 hover:text-zinc-800 dark:hover:text-zinc-300'
                }`}
              >
                Sign In
              </button>
              <button
                type="button"
                onClick={() => {
                  setMode('signup');
                  setError(null);
                  setNotice(null);
                }}
                className={`py-2 text-xs font-semibold rounded-lg transition cursor-pointer ${
                  mode === 'signup'
                    ? 'bg-white dark:bg-zinc-800 text-zinc-900 dark:text-zinc-100 shadow-xs'
                    : 'text-zinc-500 hover:text-zinc-800 dark:hover:text-zinc-300'
                }`}
              >
                Create Account
              </button>
            </div>

            {notice && (
              <div
                role="status"
                className="rounded-xl border border-emerald-200 dark:border-emerald-900/60 bg-emerald-50 dark:bg-emerald-950/30 px-3.5 py-2.5 text-xs text-emerald-700 dark:text-emerald-300"
              >
                {notice}
              </div>
            )}

            {error && (
              <div
                role="alert"
                className="rounded-xl border border-rose-200 dark:border-rose-900/60 bg-rose-50 dark:bg-rose-950/40 px-3.5 py-2.5 text-xs text-rose-700 dark:text-rose-300"
              >
                {error}
              </div>
            )}

            <form onSubmit={handleSubmit} className="space-y-3.5">
              {mode === 'signup' && (
                <div>
                  <label
                    htmlFor="auth-name-input"
                    className="block text-xs font-medium text-zinc-700 dark:text-zinc-300 mb-1"
                  >
                    Full Name
                  </label>
                  <input
                    id="auth-name-input"
                    type="text"
                    required
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder="Aditya Sinha"
                    className="w-full px-3 py-2 rounded-lg border border-stone-300 dark:border-zinc-700 bg-[#FAF9F7] dark:bg-[#1A1A1E] text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-zinc-400/50"
                  />
                </div>
              )}

              <div>
                <label
                  htmlFor="auth-email-input"
                  className="block text-xs font-medium text-zinc-700 dark:text-zinc-300 mb-1"
                >
                  Email
                </label>
                <input
                  id="auth-email-input"
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="you@university.edu"
                  className="w-full px-3 py-2 rounded-lg border border-stone-300 dark:border-zinc-700 bg-[#FAF9F7] dark:bg-[#1A1A1E] text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-zinc-400/50"
                />
              </div>

              <div>
                <div className="flex items-center justify-between mb-1">
                  <label
                    htmlFor="auth-password-input"
                    className="block text-xs font-medium text-zinc-700 dark:text-zinc-300"
                  >
                    Password
                  </label>
                  {mode === 'signin' && (
                    <button
                      type="button"
                      onClick={() => {
                        setError(null);
                        setNotice(null);
                        setMode('forgot');
                      }}
                      className="text-[11px] font-medium text-emerald-600 dark:text-emerald-400 hover:underline cursor-pointer"
                    >
                      Forgot password?
                    </button>
                  )}
                </div>
                <input
                  id="auth-password-input"
                  type="password"
                  required
                  autoComplete={mode === 'signup' ? 'new-password' : 'current-password'}
                  minLength={mode === 'signup' ? 8 : 1}
                  maxLength={128}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder={mode === 'signup' ? 'At least 8 characters' : 'Your password'}
                  className="w-full px-3 py-2 rounded-lg border border-stone-300 dark:border-zinc-700 bg-[#FAF9F7] dark:bg-[#1A1A1E] text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-zinc-400/50"
                />
                {mode === 'signup' && <PasswordStrengthBar password={password} />}
              </div>

              {mode === 'signup' && (
                <div className="pt-1">
                  <button
                    type="button"
                    onClick={() => setShowKeys((v) => !v)}
                    className="w-full flex items-center justify-between text-xs font-medium text-zinc-600 dark:text-zinc-300 hover:text-zinc-900 dark:hover:text-white py-1.5 cursor-pointer"
                  >
                    <span className="inline-flex items-center gap-1.5">
                      <KeyRound className="w-3.5 h-3.5 text-zinc-500" />
                      API Keys &amp; Handles (Optional)
                    </span>
                    {showKeys ? (
                      <ChevronUp className="w-3.5 h-3.5" />
                    ) : (
                      <ChevronDown className="w-3.5 h-3.5" />
                    )}
                  </button>

                  {showKeys && (
                    <div className="mt-2 space-y-2.5 p-3 rounded-xl border border-stone-200 dark:border-zinc-700 bg-[#FAF9F7] dark:bg-[#1A1A1E]">
                      <label htmlFor="auth-gemini-key" className="sr-only">
                        Gemini API Key
                      </label>
                      <input
                        id="auth-gemini-key"
                        type="password"
                        value={geminiApiKey}
                        onChange={(e) => setGeminiApiKey(e.target.value)}
                        placeholder="Gemini API Key"
                        className="w-full px-3 py-1.5 rounded-lg border border-stone-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 text-xs focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-zinc-400/50"
                      />
                      <label htmlFor="auth-firecrawl-key" className="sr-only">
                        Firecrawl API Key
                      </label>
                      <input
                        id="auth-firecrawl-key"
                        type="password"
                        value={firecrawlApiKey}
                        onChange={(e) => setFirecrawlApiKey(e.target.value)}
                        placeholder="Firecrawl API Key"
                        className="w-full px-3 py-1.5 rounded-lg border border-stone-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 text-xs focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-zinc-400/50"
                      />
                      <div className="grid grid-cols-2 gap-2">
                        <div>
                          <label htmlFor="auth-lc-handle" className="sr-only">
                            LeetCode handle
                          </label>
                          <input
                            id="auth-lc-handle"
                            type="text"
                            value={leetcodeUsername}
                            onChange={(e) => setLeetcodeUsername(e.target.value)}
                            placeholder="LeetCode handle"
                            className="w-full px-3 py-1.5 rounded-lg border border-stone-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 text-xs focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-zinc-400/50"
                          />
                        </div>
                        <div>
                          <label htmlFor="auth-gh-handle" className="sr-only">
                            GitHub handle
                          </label>
                          <input
                            id="auth-gh-handle"
                            type="text"
                            value={githubUsername}
                            onChange={(e) => setGithubUsername(e.target.value)}
                            placeholder="GitHub handle"
                            className="w-full px-3 py-1.5 rounded-lg border border-stone-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 text-xs focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-zinc-400/50"
                          />
                        </div>
                      </div>
                    </div>
                  )}
                </div>
              )}

              <button
                type="submit"
                disabled={submitting}
                className="w-full py-2.5 px-4 rounded-xl bg-zinc-900 dark:bg-zinc-100 text-white dark:text-zinc-900 text-sm font-semibold hover:opacity-90 transition flex items-center justify-center gap-2 cursor-pointer disabled:opacity-60"
              >
                <span>
                  {submitting
                    ? 'Connecting...'
                    : mode === 'signup'
                    ? 'Send Verification Code'
                    : 'Sign In'}
                </span>
                <ArrowRight className="w-4 h-4" />
              </button>
            </form>
            </>
            )}

            <div className="pt-2 border-t border-stone-200 dark:border-zinc-800 flex items-center gap-2 text-[11px] text-zinc-500 dark:text-zinc-400">
              <ShieldCheck className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
              <span>
                {isMobile
                  ? 'Synced to your Cadence cloud workspace'
                  : 'Native desktop notifications & tray active'}
              </span>
            </div>
          </div>
        </div>

        <div className="text-center text-[11px] text-zinc-400 dark:text-zinc-600">
          {isMobile ? 'Cadence Android' : 'Cadence Desktop'} · Private Multi-User Workspace
        </div>
      </div>
    </div>
  );
}
