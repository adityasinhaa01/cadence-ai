import { useState, FormEvent } from 'react';
import {
  KeyRound,
  ArrowRight,
  ShieldCheck,
  Sun,
  Moon,
  ChevronDown,
  ChevronUp,
} from 'lucide-react';
import type { ThemeMode, UserDTO } from '@cadence/shared';
import { api, setAuthToken } from '../lib/api';
import { CadenceLogo } from './CadenceLogo';

interface DesktopAuthScreenProps {
  theme: ThemeMode;
  onToggleTheme: () => void;
  onAuthenticated: (user: UserDTO, token: string) => void;
}

export function DesktopAuthScreen({
  theme,
  onToggleTheme,
  onAuthenticated,
}: DesktopAuthScreenProps) {
  const [mode, setMode] = useState<'signin' | 'signup'>('signin');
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
    <div className="h-screen w-screen flex flex-col bg-[#FAF9F7] dark:bg-[#0D0D0F] text-zinc-900 dark:text-zinc-100 select-none overflow-y-auto">
      {/* Minimal Desktop Top Bar */}
      <div className="px-6 py-4 flex items-center justify-between shrink-0">
        <div className="flex items-center gap-2.5">
          <CadenceLogo className="w-6 h-6" />
          <span className="text-sm font-semibold tracking-tight">Cadence</span>
        </div>
        <button
          type="button"
          onClick={onToggleTheme}
          className="p-2 rounded-lg border border-stone-200 dark:border-zinc-800 bg-white dark:bg-[#141417] text-zinc-600 dark:text-zinc-300 hover:bg-stone-100 dark:hover:bg-zinc-800 transition cursor-pointer"
          title="Toggle theme"
        >
          {theme === 'dark' ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
        </button>
      </div>

      {/* Centered Auth Card */}
      <div className="flex-1 flex items-center justify-center p-4">
        <div className="w-full max-w-md rounded-2xl border border-stone-200 dark:border-zinc-800 bg-white dark:bg-[#141417] p-6 sm:p-7 shadow-sm space-y-5">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-[#FAF9F7] dark:bg-[#1A1A1E] border border-stone-200 dark:border-zinc-700 flex items-center justify-center shrink-0">
              <CadenceLogo className="w-6 h-6" />
            </div>
            <div>
              <h1 className="text-base font-semibold">
                {mode === 'signin' ? 'Sign in to Cadence' : 'Create your account'}
              </h1>
              <p className="text-xs text-zinc-500 dark:text-zinc-400">
                Desktop Workspace · Synced to your account
              </p>
            </div>
          </div>

          <div className="grid grid-cols-2 p-1 rounded-xl bg-stone-100 dark:bg-[#1A1A1E] border border-stone-200 dark:border-zinc-800">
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
                  className="w-full px-3 py-2 rounded-lg border border-stone-300 dark:border-zinc-700 bg-[#FAF9F7] dark:bg-[#1A1A1E] text-sm outline-none focus:ring-2 focus:ring-zinc-400/40"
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
                className="w-full px-3 py-2 rounded-lg border border-stone-300 dark:border-zinc-700 bg-[#FAF9F7] dark:bg-[#1A1A1E] text-sm outline-none focus:ring-2 focus:ring-zinc-400/40"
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
                className="w-full px-3 py-2 rounded-lg border border-stone-300 dark:border-zinc-700 bg-[#FAF9F7] dark:bg-[#1A1A1E] text-sm outline-none focus:ring-2 focus:ring-zinc-400/40"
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
                    <input
                      type="password"
                      value={geminiApiKey}
                      onChange={(e) => setGeminiApiKey(e.target.value)}
                      placeholder="Gemini API Key"
                      className="w-full px-3 py-1.5 rounded-lg border border-stone-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 text-xs outline-none"
                    />
                    <input
                      type="password"
                      value={firecrawlApiKey}
                      onChange={(e) => setFirecrawlApiKey(e.target.value)}
                      placeholder="Firecrawl API Key"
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
              className="w-full py-2.5 px-4 rounded-xl bg-zinc-900 dark:bg-zinc-100 text-white dark:text-zinc-900 text-sm font-semibold hover:opacity-90 transition flex items-center justify-center gap-2 cursor-pointer disabled:opacity-60"
            >
              <span>
                {submitting
                  ? 'Connecting...'
                  : mode === 'signup'
                  ? 'Create & Open Workspace'
                  : 'Sign In'}
              </span>
              <ArrowRight className="w-4 h-4" />
            </button>
          </form>

          <div className="pt-2 border-t border-stone-200 dark:border-zinc-800 flex items-center gap-2 text-[11px] text-zinc-500 dark:text-zinc-400">
            <ShieldCheck className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
            <span>Native desktop notifications &amp; tray active</span>
          </div>
        </div>
      </div>
    </div>
  );
}
