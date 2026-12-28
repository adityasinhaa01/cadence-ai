import { useState, useEffect, useRef, FormEvent, ReactNode } from 'react';
import {
  KeyRound,
  ArrowRight,
  ArrowDown,
  ArrowUp,
  ShieldCheck,
  Sun,
  Moon,
  ChevronDown,
  ChevronUp,
  Flame,
  GitBranch,
  CheckCircle2,
  Download,
  Monitor,
  Terminal,
  Laptop,
  Smartphone,
  Heart,
} from 'lucide-react';
import type { UserDTO, ThemeMode } from '@cadence/shared';
import { api, ApiError, setAuthToken } from '../lib/api';
import { CadenceLogo } from './CadenceLogo';
import { DonateModal } from './DonateModal';
import { ForgotPasswordPanel, VerifyEmailPanel } from './AuthOtpPanels';
import { PasswordStrengthBar } from './PasswordStrengthBar';

const RELEASES_URL =
  (import.meta.env.VITE_RELEASES_URL || '').trim() ||
  'https://github.com/adityasinhaa01/cadence-ai/releases/latest';

interface LandingPageProps {
  theme: ThemeMode;
  onToggleTheme: () => void;
  onAuthenticated: (user: UserDTO, token: string) => void;
}

function ScrollReveal({
  children,
  delay = 0,
  className = '',
}: {
  children: ReactNode;
  delay?: number;
  className?: string;
}) {
  const ref = useRef<HTMLDivElement | null>(null);
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (entry.isIntersecting) {
            setVisible(true);
            observer.unobserve(entry.target);
          }
        }
      },
      { threshold: 0.12, rootMargin: '0px 0px -40px 0px' }
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  return (
    <div
      ref={ref}
      className={`transition-[opacity,transform] duration-700 ease-out motion-reduce:transition-none motion-reduce:transform-none ${
        visible ? 'opacity-100 translate-y-0 scale-100' : 'opacity-0 translate-y-10 scale-[0.98]'
      } ${className}`}
      style={{ transitionDelay: `${delay}ms` }}
    >
      {children}
    </div>
  );
}

const HEATMAP_PATTERN = [
  0, 2, 3, 1, 0, 2, 4, 3, 1, 0, 2, 3, 4, 2, 1, 3, 4, 2,
  1, 3, 4, 2, 1, 3, 2, 0, 2, 3, 4, 1, 2, 3, 2, 4, 3, 1,
  2, 0, 2, 4, 3, 1, 2, 3, 4, 2, 1, 0, 3, 4, 2, 1, 3, 4,
  0, 1, 3, 2, 4, 3, 1, 2, 0, 3, 4, 2, 1, 2, 3, 4, 2, 3,
  1, 2, 4, 3, 2, 0, 3, 4, 2, 1, 3, 4, 2, 1, 0, 2, 4, 4,
];
const HEATMAP_GRID = Array.from({ length: 36 * 7 }, (_, i) =>
  HEATMAP_PATTERN[(i * 7 + (i % 5)) % HEATMAP_PATTERN.length]
);

const BAR_HEIGHTS = [38, 62, 48, 76, 54, 88, 68, 94, 72, 85, 64, 96];

export function LandingPage({
  theme,
  onToggleTheme,
  onAuthenticated,
}: LandingPageProps) {
  const [mode, setMode] = useState<'signin' | 'signup' | 'verify' | 'forgot'>('signup');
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
  const [scrollProgress, setScrollProgress] = useState(0);
  const [donateOpen, setDonateOpen] = useState(false);
  const isDesktopApp = Boolean(
    typeof window !== 'undefined' && window.cadenceDesktop?.isElectron
  );

  useEffect(() => {
    const onScroll = () => {
      const doc = document.documentElement;
      const total = doc.scrollHeight - doc.clientHeight;
      if (total <= 0) {
        setScrollProgress(0);
        return;
      }
      setScrollProgress(Math.min(100, Math.max(0, (window.scrollY / total) * 100)));
    };
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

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
    <div className="min-h-screen bg-[#F5F3EE] dark:bg-[#09090B] text-[#141413] dark:text-zinc-100 relative overflow-x-hidden">
      {/* Subtle Top Scroll Progress Line */}
      <div
        className="fixed top-0 left-0 right-0 h-[2px] bg-orange-600 dark:bg-orange-500 z-50 origin-left transition-transform duration-150"
        style={{ transform: `scaleX(${scrollProgress / 100})` }}
      />

      {/* Sticky Top Navigation */}
      <header className="sticky top-0 z-40 backdrop-blur-md bg-[#F5F3EE]/85 dark:bg-[#09090B]/85 border-b border-[#E5E0D8] dark:border-zinc-800/80">
        <div className="w-full px-4 sm:px-8 lg:px-12 py-4 flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <CadenceLogo className="w-7 h-7" />
            <span className="text-base font-semibold tracking-tight">Cadence</span>
          </div>

          <nav className="flex items-center gap-4 sm:gap-6">
            <a
              href="#planner-art"
              className="hidden sm:inline-block text-xs font-medium text-zinc-600 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-100 transition"
            >
              Planner
            </a>
            <a
              href="#charts-art"
              className="hidden sm:inline-block text-xs font-medium text-zinc-600 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-100 transition"
            >
              Analytics
            </a>
            <a
              href="#pipeline-art"
              className="hidden sm:inline-block text-xs font-medium text-zinc-600 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-100 transition"
            >
              Placements
            </a>
            {!isDesktopApp && (
              <a
                href="#download"
                className="hidden sm:inline-flex items-center gap-1.5 text-xs font-medium text-zinc-600 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-100 transition"
              >
                <Download className="w-3.5 h-3.5" />
                <span>Download</span>
              </a>
            )}
            <button
              type="button"
              onClick={() => setDonateOpen(true)}
              className="inline-flex items-center gap-1.5 text-xs font-medium px-2.5 py-1.5 rounded-lg border border-rose-200/80 dark:border-rose-500/30 bg-rose-50/70 dark:bg-rose-500/10 text-rose-600 dark:text-rose-400 hover:bg-rose-100/80 dark:hover:bg-rose-500/20 transition cursor-pointer"
            >
              <Heart className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Donate</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setMode(mode === 'signin' ? 'signup' : 'signin');
                window.scrollTo({ top: 0, behavior: 'smooth' });
              }}
              className="text-xs font-medium px-3 py-1.5 rounded-lg border border-stone-300 dark:border-zinc-700 bg-white dark:bg-[#161619] hover:bg-stone-100 dark:hover:bg-zinc-800 transition cursor-pointer"
            >
              {mode === 'signin' ? 'Create Account' : 'Sign In'}
            </button>
            <button
              type="button"
              onClick={onToggleTheme}
              className="p-2 rounded-lg border border-stone-300 dark:border-zinc-700 bg-white dark:bg-[#161619] text-zinc-600 dark:text-zinc-300 hover:bg-stone-100 dark:hover:bg-zinc-800 transition cursor-pointer"
              title="Toggle theme"
            >
              {theme === 'dark' ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
            </button>
          </nav>
        </div>
      </header>

      <main className="relative z-10 w-full px-4 sm:px-8 lg:px-12">
        {/* Section 1: Hero + Auth Split */}
        <section className="pt-8 pb-14 lg:pt-10 lg:pb-16">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-12 items-center">
            {/* Left: Headline + Context + Visual Preview */}
            <div className="lg:col-span-7 space-y-6 animate-cadence-fade-up">
              <div className="space-y-4">
                <h1 className="font-editorial text-5xl sm:text-6xl lg:text-[4.25rem] font-normal leading-[1.02] text-zinc-900 dark:text-zinc-50">
                  Plan exams. Ship code.{' '}
                  <span className="italic text-orange-600 dark:text-orange-400">
                    Land offers.
                  </span>
                </h1>
                <p className="text-sm sm:text-base text-zinc-600 dark:text-zinc-300 max-w-2xl leading-relaxed">
                  Cadence brings your semester study schedules, coding habits, and
                  internship pipeline into one workspace built for computer science
                  students and freshers. Replace scattered spreadsheets, calendar tabs,
                  and sticky notes with one calm system.
                </p>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-1 text-xs text-zinc-600 dark:text-zinc-400">
                  <div className="flex items-start gap-2">
                    <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5" />
                    <span>Upload syllabus PDFs, PYQs &amp; playlists for AI study blocks</span>
                  </div>
                  <div className="flex items-start gap-2">
                    <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5" />
                    <span>Verify daily LeetCode &amp; GitHub goals with pre-10 PM alarms</span>
                  </div>
                  <div className="flex items-start gap-2">
                    <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5" />
                    <span>Scrape fresher roles by resume skills &amp; sync OAs to calendar</span>
                  </div>
                </div>
              </div>

              {/* Clean Product Preview Card: Agenda + Weekly Momentum */}
              <div className="relative rounded-2xl border border-stone-200 dark:border-zinc-800 bg-white dark:bg-[#141417] p-5 sm:p-6 shadow-sm overflow-hidden">
                <div className="grid grid-cols-1 sm:grid-cols-12 gap-5 items-stretch">
                  {/* Clean Today's Schedule Preview */}
                  <div className="sm:col-span-5 rounded-xl border border-stone-200 dark:border-zinc-800 bg-[#FAF9F7] dark:bg-[#1A1A1E] p-4 flex flex-col justify-between gap-3">
                    <div className="flex items-center justify-between text-[11px] font-mono-num text-zinc-500 dark:text-zinc-400">
                      <span>TODAY&apos;S CADENCE</span>
                      <span>3 BLOCKS</span>
                    </div>
                    <div className="space-y-2">
                      {[
                        { time: '09:00', title: 'OS Process Scheduling', tag: 'Study', bar: 'border-slate-500' },
                        { time: '14:00', title: 'LeetCode: 2 Medium Trees', tag: 'Habit', bar: 'border-emerald-600' },
                        { time: '16:30', title: 'Databricks SDE Intern OA', tag: 'CRM', bar: 'border-amber-600' },
                      ].map((item) => (
                        <div
                          key={item.time}
                          className={`rounded-lg border border-stone-200/80 dark:border-zinc-800 border-l-[3px] ${item.bar} bg-white dark:bg-[#141417] px-3 py-2 transition-colors hover:bg-stone-50 dark:hover:bg-zinc-900`}
                        >
                          <div className="flex items-center justify-between text-[10px] font-mono-num text-zinc-500 dark:text-zinc-400">
                            <span>{item.time}</span>
                            <span>{item.tag}</span>
                          </div>
                          <div className="text-xs font-medium text-zinc-900 dark:text-zinc-100 mt-0.5 truncate">
                            {item.title}
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>

                  {/* Visual Chart + Activity Stats */}
                  <div className="sm:col-span-7 space-y-3.5 flex flex-col justify-between">
                    <div className="rounded-xl border border-stone-200 dark:border-zinc-800 bg-[#FAF9F7] dark:bg-[#1A1A1E] p-4 space-y-3 flex-1 flex flex-col justify-between">
                      <div className="flex items-center justify-between text-xs font-mono-num">
                        <span className="text-zinc-600 dark:text-zinc-400">Weekly Momentum</span>
                        <span className="text-emerald-700 dark:text-emerald-400 font-semibold">
                          +94% Focus
                        </span>
                      </div>
                      <div className="flex items-end gap-1.5 h-24 pt-2">
                        {BAR_HEIGHTS.map((h, i) => (
                          <div
                            key={i}
                            className="flex-1 rounded-t-sm bg-zinc-800/80 dark:bg-zinc-300/80 transition-all duration-300 hover:bg-zinc-900 dark:hover:bg-white"
                            style={{ height: `${h}%` }}
                          />
                        ))}
                      </div>
                    </div>

                    <div className="grid grid-cols-3 gap-2.5">
                      <div className="rounded-xl border border-stone-200 dark:border-zinc-800 bg-[#FAF9F7] dark:bg-[#1A1A1E] p-2.5 text-center">
                        <Flame className="w-4 h-4 text-amber-600 dark:text-amber-400 mx-auto mb-1" />
                        <div className="text-sm font-bold font-mono-num">72d</div>
                        <div className="text-[10px] text-zinc-500 dark:text-zinc-400">LC Streak</div>
                      </div>
                      <div className="rounded-xl border border-stone-200 dark:border-zinc-800 bg-[#FAF9F7] dark:bg-[#1A1A1E] p-2.5 text-center">
                        <GitBranch className="w-4 h-4 text-emerald-600 dark:text-emerald-400 mx-auto mb-1" />
                        <div className="text-sm font-bold font-mono-num">265</div>
                        <div className="text-[10px] text-zinc-500 dark:text-zinc-400">Commits</div>
                      </div>
                      <div className="rounded-xl border border-stone-200 dark:border-zinc-800 bg-[#FAF9F7] dark:bg-[#1A1A1E] p-2.5 text-center">
                        <KeyRound className="w-4 h-4 text-zinc-700 dark:text-zinc-300 mx-auto mb-1" />
                        <div className="text-sm font-bold font-mono-num">BYOK</div>
                        <div className="text-[10px] text-zinc-500 dark:text-zinc-400">Your Keys</div>
                      </div>
                    </div>
                  </div>
                </div>
              </div>

              <div>
                <a
                  href="#planner-art"
                  className="inline-flex items-center gap-2 text-xs font-medium text-zinc-500 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-100 transition"
                >
                  <span>See how it works</span>
                  <ArrowDown className="w-3.5 h-3.5" />
                </a>
              </div>
            </div>

            {/* Right Auth Card */}
            <div
              className="lg:col-span-5 animate-cadence-fade-up"
              style={{ animationDelay: '0.1s' }}
            >
              <div className="rounded-2xl border border-stone-200 dark:border-zinc-800 bg-white dark:bg-[#141417] p-6 sm:p-7 shadow-sm space-y-5">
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
                <div className="grid grid-cols-2 p-1 rounded-xl bg-stone-100 dark:bg-[#1A1A1E] border border-stone-200 dark:border-zinc-800">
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
                </div>

                <div>
                  <h2 className="text-lg font-semibold">
                    {mode === 'signup'
                      ? 'Create your workspace'
                      : 'Sign in to Cadence'}
                  </h2>
                  <p className="text-xs text-zinc-500 dark:text-zinc-400 mt-0.5">
                    {mode === 'signup'
                      ? 'Get your private calendar, planner, coding tracker, and CRM.'
                      : 'Access your saved study blocks, streaks, and applications.'}
                  </p>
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
                        htmlFor="landing-name-input"
                        className="block text-xs font-medium text-zinc-700 dark:text-zinc-300 mb-1"
                      >
                        Full Name
                      </label>
                      <input
                        id="landing-name-input"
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
                      htmlFor="landing-email-input"
                      className="block text-xs font-medium text-zinc-700 dark:text-zinc-300 mb-1"
                    >
                      Email
                    </label>
                    <input
                      id="landing-email-input"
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
                        htmlFor="landing-password-input"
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
                      id="landing-password-input"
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
                          <KeyRound className="w-3.5 h-3.5 text-zinc-500 dark:text-zinc-400" />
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
                          <label htmlFor="landing-gemini-key" className="sr-only">
                            Gemini API Key
                          </label>
                          <input
                            id="landing-gemini-key"
                            type="password"
                            value={geminiApiKey}
                            onChange={(e) => setGeminiApiKey(e.target.value)}
                            placeholder="Gemini API Key"
                            className="w-full px-3 py-1.5 rounded-lg border border-stone-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 text-xs focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-zinc-400/50"
                          />
                          <label htmlFor="landing-firecrawl-key" className="sr-only">
                            Firecrawl API Key
                          </label>
                          <input
                            id="landing-firecrawl-key"
                            type="password"
                            value={firecrawlApiKey}
                            onChange={(e) => setFirecrawlApiKey(e.target.value)}
                            placeholder="Firecrawl API Key"
                            className="w-full px-3 py-1.5 rounded-lg border border-stone-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 text-xs focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-zinc-400/50"
                          />
                          <div className="grid grid-cols-2 gap-2">
                            <div>
                              <label htmlFor="landing-lc-handle" className="sr-only">
                                LeetCode handle
                              </label>
                              <input
                                id="landing-lc-handle"
                                type="text"
                                value={leetcodeUsername}
                                onChange={(e) => setLeetcodeUsername(e.target.value)}
                                placeholder="LeetCode handle"
                                className="w-full px-3 py-1.5 rounded-lg border border-stone-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 text-xs focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-zinc-400/50"
                              />
                            </div>
                            <div>
                              <label htmlFor="landing-gh-handle" className="sr-only">
                                GitHub handle
                              </label>
                              <input
                                id="landing-gh-handle"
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
                    className="w-full py-2.5 px-4 rounded-xl bg-orange-600 hover:bg-orange-500 text-white text-sm font-semibold transition flex items-center justify-center gap-2 cursor-pointer disabled:opacity-60 shadow-sm shadow-orange-600/20"
                  >
                    <span>
                      {submitting
                        ? 'Loading...'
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
                  <span>Isolated per-user storage and private API keys</span>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* Section 2: Visual Calendar & AI Exam Schedule Art */}
        <section id="planner-art" className="py-12 lg:py-14 border-t border-stone-200/80 dark:border-zinc-800/80 space-y-6">
          <ScrollReveal>
            <div className="flex flex-wrap items-end justify-between gap-4">
              <div className="space-y-1.5 max-w-2xl">
                <span className="text-xs font-mono-num text-zinc-500 dark:text-zinc-400">
                  01 · AI STUDY PLANNER
                </span>
                <h2 className="text-2xl sm:text-3xl font-bold tracking-tight">
                  AI Calendar &amp; Study Blocks
                </h2>
                <p className="text-sm text-zinc-600 dark:text-zinc-400">
                  Upload syllabus PDFs, past papers, and lecture playlists so Cadence
                  can schedule realistic study sessions and gap-day revisions side by side.
                </p>
              </div>
            </div>
          </ScrollReveal>

          <ScrollReveal delay={100}>
            <div className="w-full mx-auto rounded-2xl border border-stone-200 dark:border-zinc-800 bg-white dark:bg-[#141417] p-6 sm:p-7 shadow-xs">
              <div className="grid grid-cols-1 sm:grid-cols-5 gap-3.5">
                {[
                  {
                    day: 'MON',
                    blocks: [
                      { t: 'OS Scheduling', h: 'h-24', c: 'bg-slate-500/10 border-slate-500 text-zinc-800 dark:text-zinc-200' },
                      { t: 'LeetCode Trees', h: 'h-16', c: 'bg-emerald-600/10 border-emerald-600 text-zinc-800 dark:text-zinc-200' },
                    ],
                  },
                  {
                    day: 'TUE',
                    blocks: [
                      { t: 'DBMS Revision', h: 'h-20', c: 'bg-stone-500/10 border-stone-500 text-zinc-800 dark:text-zinc-200' },
                      { t: 'Stripe OA', h: 'h-20', c: 'bg-zinc-500/15 border-zinc-500 text-zinc-800 dark:text-zinc-200' },
                    ],
                  },
                  {
                    day: 'WED',
                    blocks: [
                      { t: 'CN Lecture #4', h: 'h-26', c: 'bg-slate-500/10 border-slate-500 text-zinc-800 dark:text-zinc-200' },
                      { t: 'GitHub PR', h: 'h-14', c: 'bg-emerald-600/10 border-emerald-600 text-zinc-800 dark:text-zinc-200' },
                    ],
                  },
                  {
                    day: 'THU',
                    blocks: [
                      { t: 'PYQ Mock Test', h: 'h-24', c: 'bg-amber-600/10 border-amber-600 text-zinc-800 dark:text-zinc-200' },
                      { t: 'Vercel Apply', h: 'h-16', c: 'bg-zinc-500/15 border-zinc-500 text-zinc-800 dark:text-zinc-200' },
                    ],
                  },
                  {
                    day: 'FRI',
                    blocks: [
                      { t: 'Spaced Recall', h: 'h-20', c: 'bg-slate-500/10 border-slate-500 text-zinc-800 dark:text-zinc-200' },
                      { t: 'System Design', h: 'h-20', c: 'bg-emerald-600/10 border-emerald-600 text-zinc-800 dark:text-zinc-200' },
                    ],
                  },
                ].map((col, cIdx) => (
                  <div
                    key={col.day}
                    className="rounded-xl border border-stone-200 dark:border-zinc-800 bg-[#FAF9F7] dark:bg-[#1A1A1E] p-3 space-y-2.5"
                  >
                    <div className="flex items-center justify-between text-[11px] font-mono-num text-zinc-500 dark:text-zinc-400">
                      <span>{col.day}</span>
                    </div>
                    {col.blocks.map((b, bIdx) => (
                      <div
                        key={b.t}
                        className={`${b.h} rounded-lg border-l-4 p-2.5 flex flex-col justify-between transition-colors ${b.c}`}
                        style={{ animationDelay: `${(cIdx + bIdx) * 120}ms` }}
                      >
                        <span className="text-xs font-semibold leading-tight">{b.t}</span>
                        <span className="text-[10px] font-mono-num opacity-70">Scheduled</span>
                      </div>
                    ))}
                  </div>
                ))}
              </div>
            </div>
          </ScrollReveal>
        </section>

        {/* Section 3: Live Coding Charts & Heatmaps Art */}
        <section id="charts-art" className="py-12 lg:py-14 border-t border-stone-200/80 dark:border-zinc-800/80 space-y-6">
          <ScrollReveal>
            <div className="space-y-1.5 max-w-2xl">
              <span className="text-xs font-mono-num text-zinc-500 dark:text-zinc-400">
                02 · CODING TELEMETRY
              </span>
              <h2 className="text-2xl sm:text-3xl font-bold tracking-tight">
                Live Coding Charts &amp; Heatmaps
              </h2>
              <p className="text-sm text-zinc-600 dark:text-zinc-400">
                Track daily LeetCode difficulty progress and GitHub contributions in
                real time, backed by pre-10 PM desktop warning alarms.
              </p>
            </div>
          </ScrollReveal>

          <div className="w-full mx-auto grid grid-cols-1 lg:grid-cols-12 gap-5">
            {/* Donut + Difficulty Bars */}
            <ScrollReveal className="lg:col-span-5">
              <div className="h-full rounded-2xl border border-stone-200 dark:border-zinc-800 bg-white dark:bg-[#141417] p-6 flex flex-col justify-between gap-5">
                <div className="flex items-center justify-between">
                  <div className="relative w-32 h-32 shrink-0">
                    <svg viewBox="0 0 120 120" className="w-full h-full -rotate-90">
                      <circle cx="60" cy="60" r="46" strokeWidth="11" className="stroke-stone-200 dark:stroke-zinc-800" fill="none" />
                      <circle cx="60" cy="60" r="46" strokeWidth="11" strokeDasharray="160 289" strokeLinecap="round" className="stroke-emerald-600 dark:stroke-emerald-500" fill="none" />
                      <circle cx="60" cy="60" r="46" strokeWidth="11" strokeDasharray="85 289" strokeDashoffset="-168" strokeLinecap="round" className="stroke-amber-600 dark:stroke-amber-500" fill="none" />
                      <circle cx="60" cy="60" r="46" strokeWidth="11" strokeDasharray="30 289" strokeDashoffset="-260" strokeLinecap="round" className="stroke-rose-600 dark:stroke-rose-500" fill="none" />
                    </svg>
                    <div className="absolute inset-0 flex flex-col items-center justify-center">
                      <span className="text-2xl font-bold font-mono-num">342</span>
                      <span className="text-[10px] text-zinc-500">SOLVED</span>
                    </div>
                  </div>

                  <div className="flex-1 pl-5 space-y-2.5">
                    {[
                      { label: 'Easy', val: '158', w: 'w-4/5', c: 'bg-emerald-600 dark:bg-emerald-500' },
                      { label: 'Medium', val: '142', w: 'w-3/5', c: 'bg-amber-600 dark:bg-amber-500' },
                      { label: 'Hard', val: '42', w: 'w-1/3', c: 'bg-rose-600 dark:bg-rose-500' },
                    ].map((row) => (
                      <div key={row.label} className="space-y-1">
                        <div className="flex justify-between text-[11px] font-mono-num">
                          <span className="text-zinc-500 dark:text-zinc-400">{row.label}</span>
                          <span className="font-semibold">{row.val}</span>
                        </div>
                        <div className="h-1.5 rounded-full bg-stone-200 dark:bg-zinc-800 overflow-hidden">
                          <div className={`h-full rounded-full ${row.w} ${row.c}`} />
                        </div>
                      </div>
                    ))}
                  </div>
                </div>

                {/* Trend Sparkline SVG */}
                <svg viewBox="0 0 360 56" className="w-full h-12" fill="none">
                  <path
                    d="M0 46 C 45 38, 70 20, 115 28 C 160 36, 195 12, 240 16 C 285 20, 320 6, 360 10"
                    className="stroke-zinc-700 dark:stroke-zinc-300"
                    strokeWidth="2"
                    strokeLinecap="round"
                  />
                  <path
                    d="M0 46 C 45 38, 70 20, 115 28 C 160 36, 195 12, 240 16 C 285 20, 320 6, 360 10 L 360 56 L 0 56 Z"
                    className="fill-zinc-500/10"
                  />
                </svg>
              </div>
            </ScrollReveal>

            {/* Compact 18-Week Contribution Heatmap */}
            <ScrollReveal delay={120} className="lg:col-span-7">
              <div className="h-full rounded-2xl border border-stone-200 dark:border-zinc-800 bg-white dark:bg-[#141417] p-5 flex flex-col justify-between gap-4">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2 text-xs font-semibold">
                    <GitBranch className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
                    <span>Contribution Graph</span>
                  </div>
                  <span className="text-[11px] font-mono-num text-zinc-500 dark:text-zinc-400">
                    36-Week Activity
                  </span>
                </div>

                <div className="overflow-x-auto py-1">
                  <div
                    className="grid gap-1 min-w-[460px]"
                    style={{ gridTemplateColumns: 'repeat(36, minmax(0, 1fr))' }}
                  >
                    {HEATMAP_GRID.map((lvl, idx) => (
                      <div
                        key={idx}
                        className={`aspect-square rounded-[2px] transition-colors ${
                          lvl === 0
                            ? 'bg-stone-200 dark:bg-zinc-800'
                            : lvl === 1
                            ? 'bg-emerald-200 dark:bg-emerald-950'
                            : lvl === 2
                            ? 'bg-emerald-400/80 dark:bg-emerald-800'
                            : lvl === 3
                            ? 'bg-emerald-500/90 dark:bg-emerald-600'
                            : 'bg-emerald-600 dark:bg-emerald-500'
                        }`}
                      />
                    ))}
                  </div>
                </div>

                <div className="flex items-center justify-between text-[11px] font-mono-num text-zinc-500 dark:text-zinc-400">
                  <span>LeetCode + GitHub</span>
                  <span>Pre-10 PM Alarms Armed</span>
                </div>
              </div>
            </ScrollReveal>
          </div>
        </section>

        {/* Section 4: Placement Pipeline & Scraper Flow Art */}
        <section id="pipeline-art" className="py-12 lg:py-14 border-t border-stone-200/80 dark:border-zinc-800/80 space-y-6">
          <ScrollReveal>
            <div className="space-y-1.5 max-w-2xl">
              <span className="text-xs font-mono-num text-zinc-500 dark:text-zinc-400">
                03 · PLACEMENT PIPELINE
              </span>
              <h2 className="text-2xl sm:text-3xl font-bold tracking-tight">
                Job Radar &amp; CRM Pipeline
              </h2>
              <p className="text-sm text-zinc-600 dark:text-zinc-400">
                Match fresher and internship openings against your resume skills, then
                move applications from Saved to Offer with OAs synced to your calendar.
              </p>
            </div>
          </ScrollReveal>

          <ScrollReveal delay={100}>
            <div className="w-full mx-auto rounded-2xl border border-stone-200 dark:border-zinc-800 bg-white dark:bg-[#141417] p-6 sm:p-7 space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
                {[
                  {
                    stage: 'Saved',
                    count: 14,
                    color: 'border-stone-300 dark:border-zinc-700',
                    dot: 'bg-zinc-400',
                    items: [
                      { co: 'Retool', role: 'SDE Intern', meta: '94% Match · Remote' },
                      { co: 'Linear', role: 'Product Eng', meta: '89% Match · New Grad' },
                    ],
                  },
                  {
                    stage: 'Applied',
                    count: 9,
                    color: 'border-stone-300 dark:border-zinc-700',
                    dot: 'bg-slate-500',
                    items: [
                      { co: 'Vercel', role: 'Fullstack Intern', meta: 'Applied 2d ago' },
                      { co: 'Cloudflare', role: 'Systems Intern', meta: 'Applied 4d ago' },
                    ],
                  },
                  {
                    stage: 'OA / Test',
                    count: 4,
                    color: 'border-stone-300 dark:border-zinc-700',
                    dot: 'bg-amber-600 dark:bg-amber-500',
                    items: [
                      { co: 'Databricks', role: 'SWE Intern', meta: '90m HackerRank · Fri' },
                      { co: 'Plaid', role: 'Backend Intern', meta: 'CodeSignal · Sun' },
                    ],
                  },
                  {
                    stage: 'Interview',
                    count: 3,
                    color: 'border-stone-300 dark:border-zinc-700',
                    dot: 'bg-zinc-700 dark:bg-zinc-300',
                    items: [
                      { co: 'Stripe', role: 'Backend Intern', meta: 'Round 1 · Wed 1 PM' },
                      { co: 'Ramp', role: 'Fullstack', meta: 'Tech Screen · Thu' },
                    ],
                  },
                  {
                    stage: 'Offer',
                    count: 1,
                    color: 'border-emerald-600/40 dark:border-emerald-700/60',
                    dot: 'bg-emerald-600 dark:bg-emerald-500',
                    items: [
                      { co: 'Figma', role: 'SWE Intern', meta: 'Offer Received' },
                    ],
                  },
                ].map((col) => (
                  <div
                    key={col.stage}
                    className={`rounded-xl border ${col.color} bg-[#FAF9F7] dark:bg-[#1A1A1E] p-3 space-y-2.5`}
                  >
                    <div className="flex items-center justify-between pb-1 border-b border-stone-200/80 dark:border-zinc-800">
                      <span className="inline-flex items-center gap-1.5 text-xs font-semibold">
                        <span className={`w-1 h-3 rounded-xs ${col.dot}`} />
                        {col.stage}
                      </span>
                      <span className="text-xs font-bold font-mono-num text-zinc-500 dark:text-zinc-400">
                        {col.count}
                      </span>
                    </div>

                    <div className="space-y-2">
                      {col.items.map((item) => (
                        <div
                          key={item.co}
                          className="rounded-lg border border-stone-200/80 dark:border-zinc-800 bg-white dark:bg-[#141417] p-2 space-y-0.5"
                        >
                          <div className="text-[11px] font-semibold text-zinc-900 dark:text-zinc-100">
                            {item.co} · {item.role}
                          </div>
                          <div className="text-[10px] font-mono-num text-zinc-500 dark:text-zinc-400">
                            {item.meta}
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                ))}
              </div>

              {/* Compact Scraper Source Bar */}
              <div className="rounded-xl border border-stone-200 dark:border-zinc-800 bg-[#FAF9F7] dark:bg-[#1A1A1E] px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2 text-[11px] font-mono-num text-zinc-500 dark:text-zinc-400">
                <span>Scrapes LinkedIn, Indeed, WeWorkRemotely, RemoteOK, Ashby, Greenhouse, and Firecrawl</span>
                <span className="text-emerald-700 dark:text-emerald-400 font-medium">
                  1-Click Save to CRM
                </span>
              </div>
            </div>
          </ScrollReveal>
        </section>

        {/* Section 4.5: Desktop & Mobile App Downloads (Web only — hidden inside installed apps) */}
        {!isDesktopApp && (
          <section id="download" className="py-12 lg:py-14 border-t border-stone-200/80 dark:border-zinc-800/80 space-y-6">
            <ScrollReveal>
              <div className="space-y-1.5 max-w-2xl">
                <span className="text-xs font-mono-num text-zinc-500 dark:text-zinc-400">
                  04 · DESKTOP &amp; MOBILE APPS
                </span>
                <h2 className="text-2xl sm:text-3xl font-bold tracking-tight">
                  Download Cadence for Desktop &amp; Android
                </h2>
                <p className="text-sm text-zinc-600 dark:text-zinc-400">
                  Prefer a standalone desktop or Android app? Install Cadence for your
                  device, synced to the exact same cloud account and backend.
                </p>
              </div>
            </ScrollReveal>

            <ScrollReveal delay={100}>
              <div className="w-full mx-auto grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                {[
                  {
                    os: 'Android',
                    ext: 'Android Package (.apk)',
                    arch: 'Android 8.0+ (arm64 / x86_64)',
                    icon: Smartphone,
                  },
                  {
                    os: 'Windows',
                    ext: 'Installer (.exe) & Portable',
                    arch: 'Windows 10 / 11 (x64)',
                    icon: Monitor,
                  },
                  {
                    os: 'macOS',
                    ext: 'Disk Image (.dmg) & .zip',
                    arch: 'Apple Silicon & Intel',
                    icon: Laptop,
                  },
                  {
                    os: 'Linux',
                    ext: 'AppImage & Debian (.deb)',
                    arch: 'Ubuntu, Arch, Fedora (x64)',
                    icon: Terminal,
                  },
                ].map((item) => {
                  const Icon = item.icon;
                  return (
                    <div
                      key={item.os}
                      className="rounded-2xl border border-stone-200 dark:border-zinc-800 bg-white dark:bg-[#141417] p-6 flex flex-col justify-between gap-5 hover:border-stone-300 dark:hover:border-zinc-700 transition"
                    >
                      <div className="space-y-3">
                        <div className="w-10 h-10 rounded-xl bg-[#FAF9F7] dark:bg-[#1A1A1E] border border-stone-200 dark:border-zinc-700 flex items-center justify-center">
                          <Icon className="w-5 h-5 text-zinc-800 dark:text-zinc-200" />
                        </div>
                        <div>
                          <h3 className="text-base font-semibold">{item.os}</h3>
                          <p className="text-xs text-zinc-500 dark:text-zinc-400 mt-0.5">
                            {item.ext}
                          </p>
                          <p className="text-[11px] font-mono-num text-zinc-400 dark:text-zinc-500 mt-1">
                            {item.arch}
                          </p>
                        </div>
                      </div>

                      <a
                        href={RELEASES_URL}
                        target="_blank"
                        rel="noreferrer"
                        className="w-full py-2.5 px-4 rounded-xl bg-zinc-900 dark:bg-zinc-100 text-white dark:text-zinc-900 text-xs font-semibold hover:opacity-90 transition inline-flex items-center justify-center gap-2"
                      >
                        <Download className="w-3.5 h-3.5" />
                        <span>Download for {item.os}</span>
                      </a>
                    </div>
                  );
                })}
              </div>
            </ScrollReveal>
          </section>
        )}

        {/* Section 5: Final Visual CTA */}
        <section className="py-12 lg:py-14 border-t border-stone-200/80 dark:border-zinc-800/80">
          <ScrollReveal>
            <div className="w-full mx-auto rounded-2xl border border-stone-200 dark:border-zinc-800 bg-white dark:bg-[#141417] p-6 sm:p-8 flex flex-col sm:flex-row items-center justify-between gap-6">
              <div className="flex items-center gap-4">
                <div className="w-14 h-14 rounded-2xl bg-[#FAF9F7] dark:bg-[#1A1A1E] border border-stone-200 dark:border-zinc-700 flex items-center justify-center shrink-0">
                  <CadenceLogo className="w-8 h-8" />
                </div>
                <div>
                  <h2 className="text-xl sm:text-2xl font-bold tracking-tight">
                    Ready to organize your semester and placement prep?
                  </h2>
                  <div className="flex items-center gap-2 text-xs text-zinc-500 dark:text-zinc-400 mt-1">
                    <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
                    <span>Private multi-user accounts · Bring your own API keys</span>
                  </div>
                </div>
              </div>

              <div className="flex flex-wrap gap-3 shrink-0">
                <button
                  type="button"
                  onClick={() => {
                    setMode('signup');
                    window.scrollTo({ top: 0, behavior: 'smooth' });
                  }}
                  className="px-6 py-3 rounded-xl bg-zinc-900 dark:bg-zinc-100 text-white dark:text-zinc-900 text-sm font-semibold hover:opacity-90 transition inline-flex items-center gap-2 cursor-pointer"
                >
                  <span>Create Workspace</span>
                  <ArrowUp className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setMode('signin');
                    window.scrollTo({ top: 0, behavior: 'smooth' });
                  }}
                  className="px-6 py-3 rounded-xl border border-stone-300 dark:border-zinc-700 bg-[#FAF9F7] dark:bg-[#1A1A1E] text-sm font-medium hover:bg-stone-100 dark:hover:bg-zinc-800 transition cursor-pointer"
                >
                  Sign In
                </button>
              </div>
            </div>
          </ScrollReveal>
        </section>
      </main>

      <DonateModal open={donateOpen} onClose={() => setDonateOpen(false)} />
    </div>
  );
}
