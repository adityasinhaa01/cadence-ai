import { useState, useEffect, useRef, FormEvent, ReactNode } from 'react';
import {
  Calendar,
  Sparkles,
  Terminal,
  Briefcase,
  Search,
  KeyRound,
  ArrowRight,
  ArrowDown,
  ArrowUp,
  CheckCircle2,
  ShieldCheck,
  Sun,
  Moon,
  ChevronDown,
  ChevronUp,
  Flame,
  GitBranch,
  Clock,
} from 'lucide-react';
import type { UserDTO, ThemeMode } from '@cadence/shared';
import { api, setAuthToken } from '../lib/api';
import { CadenceLogo } from './CadenceLogo';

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
      className={`transition-all duration-700 ease-out ${
        visible ? 'opacity-100 translate-y-0' : 'opacity-0 translate-y-8'
      } ${className}`}
      style={{ transitionDelay: `${delay}ms` }}
    >
      {children}
    </div>
  );
}

const FEATURES = [
  {
    icon: Calendar,
    title: 'Minimal Calendar & NLP Quick-Add',
    desc: 'Day, Week, Month, and Pipeline views with side-by-side overlap layout and natural-language scheduling.',
    accent: 'text-blue-600 dark:text-blue-400 bg-blue-500/10',
  },
  {
    icon: Sparkles,
    title: 'AI Exam & Syllabus Planner',
    desc: 'Upload syllabus PDFs, PYQs, YouTube playlists, and exam timetables to generate weighted study & revision blocks.',
    accent: 'text-indigo-600 dark:text-indigo-400 bg-indigo-500/10',
  },
  {
    icon: Terminal,
    title: 'Verified Coding & Habit Alarms',
    desc: 'Live LeetCode difficulty graphs, GitHub contribution heatmaps, milestone goals, and pre-10 PM warnings.',
    accent: 'text-emerald-600 dark:text-emerald-400 bg-emerald-500/10',
  },
  {
    icon: Briefcase,
    title: 'Internship & Placement CRM',
    desc: 'Track Saved → Applied → OA → Interview → Offer with deadlines automatically synced to your calendar.',
    accent: 'text-violet-600 dark:text-violet-400 bg-violet-500/10',
  },
  {
    icon: Search,
    title: 'Resume-Matched Job Scraper',
    desc: 'Extract resume skills with Gemini and discover fresher/intern roles via JobSpy, ATS feeds, and Firecrawl.',
    accent: 'text-amber-600 dark:text-amber-400 bg-amber-500/10',
  },
  {
    icon: KeyRound,
    title: 'Private BYOK Accounts',
    desc: 'Every user gets an isolated workspace with their own Gemini and Firecrawl API keys.',
    accent: 'text-rose-600 dark:text-rose-400 bg-rose-500/10',
  },
];

const WORKFLOW_STEPS = [
  {
    step: '01',
    title: 'Upload & Plan',
    subtitle: 'Turn raw syllabi into realistic blocks',
    desc: 'Drop in your syllabus PDFs, previous year questions, YouTube lecture playlists, and exam timetable. Gemini maps out study + spaced-repetition slots without overbooking.',
  },
  {
    step: '02',
    title: 'Verify & Track',
    subtitle: 'Protect your daily coding momentum',
    desc: 'Connect LeetCode and GitHub to monitor problem difficulty breakdowns, contribution heatmaps, and custom daily targets with pre-10 PM desktop alarms.',
  },
  {
    step: '03',
    title: 'Discover & Apply',
    subtitle: 'From resume match to offer letter',
    desc: 'Extract your skills, scrape fresher and internship openings across global & Indian boards, and save roles straight into your CRM and Calendar.',
  },
];

const PREVIEW_HEATMAP = [
  0, 1, 2, 0, 3, 2, 1,
  1, 3, 4, 2, 1, 0, 2,
  2, 1, 0, 3, 4, 3, 2,
  0, 2, 3, 4, 2, 1, 3,
  1, 2, 4, 3, 2, 4, 3,
];

export function LandingPage({
  theme,
  onToggleTheme,
  onAuthenticated,
}: LandingPageProps) {
  const [mode, setMode] = useState<'signin' | 'signup'>('signup');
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
    setSubmitting(true);

    try {
      const res =
        mode === 'signup'
          ? await api.signUp({
              name: name.trim(),
              email: email.trim(),
              password,
              geminiApiKey: geminiApiKey.trim() || undefined,
              firecrawlApiKey: firecrawlApiKey.trim() || undefined,
              leetcodeUsername: leetcodeUsername.trim() || undefined,
              githubUsername: githubUsername.trim() || undefined,
            })
          : await api.signIn({
              email: email.trim(),
              password,
            });

      setAuthToken(res.token);
      onAuthenticated(res.user, res.token);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Authentication failed. Please try again.'
      );
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="min-h-screen bg-[#FAF9F7] dark:bg-[#0B0B0E] text-zinc-900 dark:text-zinc-100 relative overflow-x-hidden">
      {/* Top Scroll Progress Bar */}
      <div
        className="fixed top-0 left-0 h-[2px] bg-indigo-500 z-50 transition-all duration-150"
        style={{ width: `${scrollProgress}%` }}
      />

      {/* Subtle animated ambient backdrop */}
      <div
        aria-hidden="true"
        className="pointer-events-none fixed inset-0 overflow-hidden"
      >
        <div className="absolute -top-40 -left-32 w-[28rem] h-[28rem] rounded-full bg-indigo-500/15 dark:bg-indigo-500/20 blur-3xl animate-cadence-float" />
        <div
          className="absolute top-24 -right-24 w-[28rem] h-[28rem] rounded-full bg-emerald-500/12 dark:bg-emerald-500/15 blur-3xl animate-cadence-float"
          style={{ animationDelay: '2s' }}
        />
      </div>

      {/* Sticky Top Navigation */}
      <header className="sticky top-0 z-40 backdrop-blur-md bg-[#FAF9F7]/80 dark:bg-[#0B0B0E]/80 border-b border-stone-200/70 dark:border-zinc-800/70">
        <div className="w-full px-4 sm:px-8 lg:px-12 py-4 flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <CadenceLogo className="w-7 h-7" />
            <span className="text-base font-semibold tracking-tight">Cadence</span>
          </div>

          <nav className="flex items-center gap-4 sm:gap-6">
            <a
              href="#modules"
              className="hidden sm:inline-block text-xs font-medium text-zinc-600 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-100 transition"
            >
              Modules
            </a>
            <a
              href="#workflow"
              className="hidden sm:inline-block text-xs font-medium text-zinc-600 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-100 transition"
            >
              Workflow
            </a>
            <a
              href="#privacy"
              className="hidden sm:inline-block text-xs font-medium text-zinc-600 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-100 transition"
            >
              Privacy
            </a>
            <button
              type="button"
              onClick={() => {
                setMode(mode === 'signin' ? 'signup' : 'signin');
                window.scrollTo({ top: 0, behavior: 'smooth' });
              }}
              className="text-xs font-medium px-3 py-1.5 rounded-lg border border-stone-200 dark:border-zinc-700 bg-white dark:bg-[#141418] hover:bg-stone-100 dark:hover:bg-zinc-800 transition cursor-pointer"
            >
              {mode === 'signin' ? 'Create Account' : 'Sign In'}
            </button>
            <button
              type="button"
              onClick={onToggleTheme}
              className="p-2 rounded-lg border border-stone-200 dark:border-zinc-700 bg-white dark:bg-[#141418] text-zinc-600 dark:text-zinc-300 hover:bg-stone-100 dark:hover:bg-zinc-800 transition cursor-pointer"
              title="Toggle theme"
            >
              {theme === 'dark' ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
            </button>
          </nav>
        </div>
      </header>

      <main className="relative z-10 w-full px-4 sm:px-8 lg:px-12">
        {/* Section 1: Hero + Auth Split */}
        <section className="min-h-[calc(100vh-72px)] flex flex-col justify-center py-10 lg:py-16">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-12 items-center">
            {/* Left Hero Column */}
            <div className="lg:col-span-7 space-y-7 animate-cadence-fade-up">
              <h1 className="text-4xl sm:text-5xl lg:text-6xl font-bold tracking-tight leading-[1.08]">
                One calm workspace for{' '}
                <span className="text-indigo-600 dark:text-indigo-400">
                  exams, coding streaks
                </span>
                , and placements.
              </h1>

              <p className="text-sm sm:text-base text-zinc-600 dark:text-zinc-400 max-w-2xl leading-relaxed">
                Plan entire semesters from syllabus PDFs and YouTube playlists, track
                LeetCode &amp; GitHub heatmaps, manage internship OAs, and scrape
                fresher roles — all inside your own private account with your own
                Gemini &amp; Firecrawl API keys.
              </p>

              {/* Live Workspace Snapshot Card */}
              <div className="rounded-2xl border border-stone-200 dark:border-zinc-700/80 bg-white dark:bg-[#141418] p-5 shadow-sm space-y-4">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-semibold text-zinc-800 dark:text-zinc-100">
                    Live Workspace Snapshot
                  </span>
                  <span className="font-mono-num text-[11px] text-emerald-600 dark:text-emerald-400 flex items-center gap-1">
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    Synced &amp; Isolated Per User
                  </span>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div className="rounded-xl border border-stone-200 dark:border-zinc-800 bg-[#FAF9F7] dark:bg-[#1B1B21] p-3 space-y-1.5">
                    <div className="text-[11px] text-zinc-500 dark:text-zinc-400">
                      AI Exam Planner
                    </div>
                    <div className="text-xs font-semibold text-zinc-900 dark:text-zinc-100">
                      OS &amp; DBMS Prep
                    </div>
                    <div className="h-1.5 rounded-full bg-stone-200 dark:bg-zinc-800 overflow-hidden">
                      <div className="h-full w-3/4 bg-indigo-500 rounded-full" />
                    </div>
                    <div className="text-[10px] font-mono-num text-zinc-500 dark:text-zinc-400">
                      PYQs + Playlist Scheduled
                    </div>
                  </div>

                  <div className="rounded-xl border border-stone-200 dark:border-zinc-800 bg-[#FAF9F7] dark:bg-[#1B1B21] p-3 space-y-2">
                    <div className="text-[11px] text-zinc-500 dark:text-zinc-400">
                      Coding Heatmap
                    </div>
                    <div className="grid grid-cols-7 gap-1 w-fit">
                      {PREVIEW_HEATMAP.map((lvl, idx) => (
                        <span
                          key={idx}
                          className={`w-2.5 h-2.5 rounded-[2px] ${
                            lvl === 0
                              ? 'bg-stone-200 dark:bg-zinc-700'
                              : lvl === 1
                              ? 'bg-emerald-300 dark:bg-emerald-900'
                              : lvl === 2
                              ? 'bg-emerald-400 dark:bg-emerald-700'
                              : lvl === 3
                              ? 'bg-emerald-500'
                              : 'bg-emerald-600 dark:bg-emerald-400'
                          }`}
                        />
                      ))}
                    </div>
                    <div className="text-[10px] font-mono-num text-zinc-500 dark:text-zinc-400">
                      LeetCode + GitHub Verified
                    </div>
                  </div>

                  <div className="rounded-xl border border-stone-200 dark:border-zinc-800 bg-[#FAF9F7] dark:bg-[#1B1B21] p-3 space-y-1.5">
                    <div className="text-[11px] text-zinc-500 dark:text-zinc-400">
                      Placement CRM
                    </div>
                    <div className="text-xs font-semibold text-zinc-900 dark:text-zinc-100">
                      Stripe · Databricks
                    </div>
                    <div className="flex flex-wrap gap-1 text-[10px] font-mono-num text-indigo-600 dark:text-indigo-300">
                      <span>OA Synced</span>
                      <span>·</span>
                      <span className="text-amber-600 dark:text-amber-300">94% Match</span>
                    </div>
                  </div>
                </div>
              </div>

              <div className="pt-2">
                <a
                  href="#modules"
                  className="inline-flex items-center gap-2 text-xs font-medium text-zinc-500 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-100 transition"
                >
                  <span>Scroll to explore modules &amp; workflow</span>
                  <ArrowDown className="w-3.5 h-3.5 animate-bounce" />
                </a>
              </div>
            </div>

            {/* Right Auth Card */}
            <div
              className="lg:col-span-5 animate-cadence-fade-up"
              style={{ animationDelay: '0.1s' }}
            >
              <div className="rounded-2xl border border-stone-200 dark:border-zinc-700/80 bg-white dark:bg-[#141418] p-6 sm:p-7 shadow-lg space-y-5">
                <div className="grid grid-cols-2 p-1 rounded-xl bg-stone-100 dark:bg-[#1B1B21] border border-stone-200 dark:border-zinc-800">
                  <button
                    type="button"
                    onClick={() => {
                      setMode('signup');
                      setError(null);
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
                      ? 'Create your Cadence workspace'
                      : 'Welcome back to Cadence'}
                  </h2>
                  <p className="text-xs text-zinc-500 dark:text-zinc-400 mt-0.5">
                    {mode === 'signup'
                      ? 'Sign up to get your private calendar, planner, CRM, and API key vault.'
                      : 'Sign in to access your saved plans, streaks, and job feed.'}
                  </p>
                </div>

                {error && (
                  <div className="rounded-xl border border-rose-200 dark:border-rose-900/60 bg-rose-50 dark:bg-rose-950/40 px-3.5 py-2.5 text-xs text-rose-700 dark:text-rose-300">
                    {error}
                  </div>
                )}

                <form onSubmit={handleSubmit} className="space-y-3.5">
                  {mode === 'signup' && (
                    <div>
                      <label className="block text-xs font-medium text-zinc-700 dark:text-zinc-300 mb-1">
                        Full Name
                      </label>
                      <input
                        type="text"
                        required
                        value={name}
                        onChange={(e) => setName(e.target.value)}
                        placeholder="Aditya Sinha"
                        className="w-full px-3 py-2 rounded-lg border border-stone-300 dark:border-zinc-700 bg-[#FAF9F7] dark:bg-[#1B1B21] text-sm outline-none focus:ring-2 focus:ring-indigo-500/40"
                      />
                    </div>
                  )}

                  <div>
                    <label className="block text-xs font-medium text-zinc-700 dark:text-zinc-300 mb-1">
                      Email
                    </label>
                    <input
                      type="email"
                      required
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      placeholder="you@university.edu"
                      className="w-full px-3 py-2 rounded-lg border border-stone-300 dark:border-zinc-700 bg-[#FAF9F7] dark:bg-[#1B1B21] text-sm outline-none focus:ring-2 focus:ring-indigo-500/40"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-medium text-zinc-700 dark:text-zinc-300 mb-1">
                      Password
                    </label>
                    <input
                      type="password"
                      required
                      minLength={mode === 'signup' ? 6 : 1}
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder={mode === 'signup' ? 'At least 6 characters' : 'Your password'}
                      className="w-full px-3 py-2 rounded-lg border border-stone-300 dark:border-zinc-700 bg-[#FAF9F7] dark:bg-[#1B1B21] text-sm outline-none focus:ring-2 focus:ring-indigo-500/40"
                    />
                  </div>

                  {mode === 'signup' && (
                    <div className="pt-1">
                      <button
                        type="button"
                        onClick={() => setShowKeys((v) => !v)}
                        className="w-full flex items-center justify-between text-xs font-medium text-zinc-600 dark:text-zinc-300 hover:text-zinc-900 dark:hover:text-white py-1.5 cursor-pointer"
                      >
                        <span className="inline-flex items-center gap-1.5">
                          <KeyRound className="w-3.5 h-3.5 text-indigo-500" />
                          Optional: Add Gemini, Firecrawl &amp; Coding handles
                        </span>
                        {showKeys ? (
                          <ChevronUp className="w-3.5 h-3.5" />
                        ) : (
                          <ChevronDown className="w-3.5 h-3.5" />
                        )}
                      </button>

                      {showKeys && (
                        <div className="mt-2 space-y-2.5 p-3 rounded-xl border border-stone-200 dark:border-zinc-700 bg-[#FAF9F7] dark:bg-[#1B1B21]">
                          <input
                            type="password"
                            value={geminiApiKey}
                            onChange={(e) => setGeminiApiKey(e.target.value)}
                            placeholder="Gemini API Key (optional)"
                            className="w-full px-3 py-1.5 rounded-lg border border-stone-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 text-xs outline-none"
                          />
                          <input
                            type="password"
                            value={firecrawlApiKey}
                            onChange={(e) => setFirecrawlApiKey(e.target.value)}
                            placeholder="Firecrawl API Key (optional)"
                            className="w-full px-3 py-1.5 rounded-lg border border-stone-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 text-xs outline-none"
                          />
                          <div className="grid grid-cols-2 gap-2">
                            <input
                              type="text"
                              value={leetcodeUsername}
                              onChange={(e) => setLeetcodeUsername(e.target.value)}
                              placeholder="LeetCode handle"
                              className="w-full px-3 py-1.5 rounded-lg border border-stone-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 text-xs outline-none"
                            />
                            <input
                              type="text"
                              value={githubUsername}
                              onChange={(e) => setGithubUsername(e.target.value)}
                              placeholder="GitHub handle"
                              className="w-full px-3 py-1.5 rounded-lg border border-stone-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 text-xs outline-none"
                            />
                          </div>
                        </div>
                      )}
                    </div>
                  )}

                  <button
                    type="submit"
                    disabled={submitting}
                    className="w-full py-2.5 px-4 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-sm font-semibold shadow-sm shadow-indigo-500/25 transition flex items-center justify-center gap-2 cursor-pointer disabled:opacity-60"
                  >
                    <span>
                      {submitting
                        ? mode === 'signup'
                          ? 'Creating workspace...'
                          : 'Signing in...'
                        : mode === 'signup'
                        ? 'Launch My Workspace'
                        : 'Sign In to Workspace'}
                    </span>
                    <ArrowRight className="w-4 h-4" />
                  </button>
                </form>

                <div className="pt-2 border-t border-stone-200 dark:border-zinc-800 flex items-center gap-2 text-[11px] text-zinc-500 dark:text-zinc-400">
                  <ShieldCheck className="w-4 h-4 text-emerald-500 shrink-0" />
                  <span>
                    Your Gemini &amp; Firecrawl keys stay isolated in your own account.
                  </span>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* Section 2: Modules Bento Grid (Scroll Reveal) */}
        <section id="modules" className="py-20 border-t border-stone-200/70 dark:border-zinc-800/70 space-y-10">
          <ScrollReveal>
            <div className="max-w-2xl space-y-2">
              <p className="text-xs font-mono-num uppercase tracking-wider text-indigo-600 dark:text-indigo-400">
                Integrated Modules
              </p>
              <h2 className="text-2xl sm:text-4xl font-bold tracking-tight">
                Every workflow in one place, zero context switching
              </h2>
              <p className="text-sm text-zinc-600 dark:text-zinc-400">
                Built so your calendar, exam prep, daily coding goals, internship
                applications, and fresher job feeds stay automatically connected.
              </p>
            </div>
          </ScrollReveal>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
            {FEATURES.map((f, idx) => {
              const Icon = f.icon;
              return (
                <ScrollReveal key={f.title} delay={idx * 70}>
                  <div className="h-full rounded-2xl border border-stone-200 dark:border-zinc-800 bg-white dark:bg-[#141418] p-6 hover:-translate-y-1 hover:border-indigo-500/40 hover:shadow-md transition-all duration-300">
                    <div
                      className={`w-10 h-10 rounded-xl flex items-center justify-center mb-4 ${f.accent}`}
                    >
                      <Icon className="w-5 h-5" />
                    </div>
                    <h3 className="text-base font-semibold mb-2">{f.title}</h3>
                    <p className="text-xs sm:text-sm text-zinc-600 dark:text-zinc-400 leading-relaxed">
                      {f.desc}
                    </p>
                  </div>
                </ScrollReveal>
              );
            })}
          </div>
        </section>

        {/* Section 3: How Your Day Flows (3-Step Scroll Section) */}
        <section id="workflow" className="py-20 border-t border-stone-200/70 dark:border-zinc-800/70 space-y-12">
          <ScrollReveal>
            <div className="max-w-2xl space-y-2">
              <p className="text-xs font-mono-num uppercase tracking-wider text-emerald-600 dark:text-emerald-400">
                Daily Rhythm
              </p>
              <h2 className="text-2xl sm:text-4xl font-bold tracking-tight">
                From syllabus upload to offer letter
              </h2>
            </div>
          </ScrollReveal>

          <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
            {WORKFLOW_STEPS.map((item, idx) => (
              <ScrollReveal key={item.step} delay={idx * 100}>
                <div className="h-full rounded-2xl border border-stone-200 dark:border-zinc-800 bg-white dark:bg-[#141418] p-6 space-y-4">
                  <div className="flex items-center justify-between">
                    <span className="text-2xl font-bold font-mono-num text-indigo-600 dark:text-indigo-400">
                      {item.step}
                    </span>
                    <span className="text-xs font-medium text-zinc-500 dark:text-zinc-400">
                      {item.title}
                    </span>
                  </div>
                  <h3 className="text-base font-semibold">{item.subtitle}</h3>
                  <p className="text-xs sm:text-sm text-zinc-600 dark:text-zinc-400 leading-relaxed">
                    {item.desc}
                  </p>
                </div>
              </ScrollReveal>
            ))}
          </div>
        </section>

        {/* Section 4: Live Analytics & Privacy Highlight + Bottom CTA */}
        <section id="privacy" className="py-20 border-t border-stone-200/70 dark:border-zinc-800/70 space-y-10">
          <ScrollReveal>
            <div className="rounded-3xl border border-stone-200 dark:border-zinc-700/80 bg-white dark:bg-[#141418] p-8 sm:p-10 grid grid-cols-1 lg:grid-cols-12 gap-8 items-center">
              <div className="lg:col-span-7 space-y-4">
                <p className="text-xs font-mono-num uppercase tracking-wider text-indigo-600 dark:text-indigo-400">
                  Private Multi-User Architecture
                </p>
                <h2 className="text-2xl sm:text-3xl font-bold tracking-tight">
                  Your data, your streaks, your own API keys.
                </h2>
                <p className="text-sm text-zinc-600 dark:text-zinc-400 leading-relaxed max-w-xl">
                  Each account stores its own Gemini and Firecrawl keys, calendars,
                  habit targets, CRM pipeline, and scraped jobs — completely isolated
                  from other users.
                </p>
                <div className="flex flex-wrap items-center gap-6 pt-2 text-xs font-mono-num text-zinc-600 dark:text-zinc-300">
                  <span className="inline-flex items-center gap-1.5">
                    <Flame className="w-4 h-4 text-amber-500" />
                    LeetCode Difficulty &amp; Heatmap
                  </span>
                  <span className="inline-flex items-center gap-1.5">
                    <GitBranch className="w-4 h-4 text-emerald-500" />
                    GitHub Contribution Grid
                  </span>
                  <span className="inline-flex items-center gap-1.5">
                    <Clock className="w-4 h-4 text-indigo-500" />
                    Pre-10 PM Habit Alarms
                  </span>
                </div>
              </div>

              <div className="lg:col-span-5 flex flex-col sm:flex-row lg:flex-col gap-3 lg:items-end justify-center">
                <button
                  type="button"
                  onClick={() => {
                    setMode('signup');
                    window.scrollTo({ top: 0, behavior: 'smooth' });
                  }}
                  className="px-6 py-3 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-sm font-semibold shadow-sm shadow-indigo-500/25 transition inline-flex items-center justify-center gap-2 cursor-pointer"
                >
                  <span>Create Your Free Workspace</span>
                  <ArrowUp className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setMode('signin');
                    window.scrollTo({ top: 0, behavior: 'smooth' });
                  }}
                  className="px-6 py-3 rounded-xl border border-stone-300 dark:border-zinc-700 bg-[#FAF9F7] dark:bg-[#1B1B21] text-sm font-medium hover:bg-stone-100 dark:hover:bg-zinc-800 transition cursor-pointer"
                >
                  Already have an account? Sign In
                </button>
              </div>
            </div>
          </ScrollReveal>
        </section>
      </main>
    </div>
  );
}
