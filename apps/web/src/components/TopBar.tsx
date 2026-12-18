import { useState, FormEvent } from 'react';
import {
  Search,
  Flame,
  GitBranch,
  Sun,
  Moon,
  Settings,
  Plus,
  LogOut,
  Menu,
  Download,
  Heart,
} from 'lucide-react';
import { CadenceLogo } from './CadenceLogo';
import type { ThemeMode } from '@cadence/shared';

const RELEASES_URL =
  (import.meta.env.VITE_RELEASES_URL || '').trim() ||
  'https://github.com/adityasinhaa01/cadence-ai/releases/latest';

interface TopBarProps {
  theme: ThemeMode;
  onToggleTheme: () => void;
  onQuickAdd: (text: string) => Promise<void>;
  onOpenNewEvent: () => void;
  onOpenSettings: () => void;
  onOpenDonate?: () => void;
  showWebDownload?: boolean;
  userInitials: string;
  apiConnected: boolean;
  leetcodeStreak: number;
  githubStreak: number;
  onSignOut?: () => void;
  onToggleMobileNav?: () => void;
}

export function TopBar({
  theme,
  onToggleTheme,
  onQuickAdd,
  onOpenNewEvent,
  onOpenSettings,
  onOpenDonate,
  showWebDownload = false,
  userInitials,
  apiConnected,
  leetcodeStreak,
  githubStreak,
  onSignOut,
  onToggleMobileNav,
}: TopBarProps) {
  const [quickText, setQuickText] = useState('');
  const [submitting, setSubmitting] = useState(false);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    const trimmed = quickText.trim();
    if (!trimmed || submitting) return;
    setSubmitting(true);
    try {
      await onQuickAdd(trimmed);
      setQuickText('');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <header className="h-12 shrink-0 border-b border-[#E5E0D8] dark:border-zinc-800/90 bg-[#F5F3EE]/90 dark:bg-[#0C0C0E]/90 backdrop-blur-md px-3 sm:px-5 flex items-center justify-between gap-2 sm:gap-6">
      {/* Brand + Mobile Menu */}
      <div className="flex items-center gap-2 sm:gap-2.5 min-w-0">
        {onToggleMobileNav && (
          <button
            type="button"
            onClick={onToggleMobileNav}
            className="md:hidden p-1.5 rounded-lg text-zinc-600 dark:text-zinc-300 hover:bg-stone-100 dark:hover:bg-zinc-800 cursor-pointer"
            aria-label="Open navigation"
          >
            <Menu className="w-4 h-4" />
          </button>
        )}
        <CadenceLogo className="w-6 h-6 shrink-0" />
        <span className="font-semibold text-[15px] tracking-tight text-zinc-900 dark:text-zinc-100 truncate">
          Cadence
        </span>
      </div>

      {/* Quiet Quick-Add Command Bar */}
      <form
        onSubmit={handleSubmit}
        className="hidden md:flex flex-1 max-w-xl items-center gap-2.5 bg-[#FAF9F7] dark:bg-zinc-900/90 border border-stone-200/90 dark:border-zinc-800 rounded-lg px-3 py-1.5 focus-within:border-zinc-400 dark:focus-within:border-zinc-600 transition"
      >
        <Search className="w-3.5 h-3.5 text-zinc-400 shrink-0" />
        <label htmlFor="quick-add-input" className="sr-only">
          Quick add calendar event
        </label>
        <input
          id="quick-add-input"
          type="text"
          value={quickText}
          onChange={(e) => setQuickText(e.target.value)}
          placeholder='Quick add: "OS revision 2 hrs tomorrow evening"'
          className="w-full bg-transparent text-[13px] rounded text-zinc-800 dark:text-zinc-200 placeholder:text-zinc-400 dark:placeholder:text-zinc-500 focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-zinc-400/50"
          disabled={submitting}
        />
        {quickText.trim() && (
          <button
            type="submit"
            disabled={submitting}
            className="text-[11px] font-medium px-2 py-0.5 rounded bg-zinc-900 text-white dark:bg-zinc-100 dark:text-zinc-900 cursor-pointer shrink-0"
          >
            {submitting ? 'Adding…' : 'Add'}
          </button>
        )}
      </form>

      {/* Right Actions */}
      <div className="flex items-center gap-2">
        {/* Compact Mono Streaks */}
        <div
          className="hidden lg:flex items-center gap-3 px-2.5 py-1 rounded-md text-[12px] font-mono-num text-zinc-600 dark:text-zinc-400 border border-stone-200/80 dark:border-zinc-800 bg-[#FAF9F7] dark:bg-zinc-900/60"
          title="LeetCode & GitHub Streaks"
        >
          <span className="inline-flex items-center gap-1">
            <Flame className="w-3.5 h-3.5 text-amber-500" />
            {leetcodeStreak}d
          </span>
          <span className="text-stone-300 dark:text-zinc-700">|</span>
          <span className="inline-flex items-center gap-1">
            <GitBranch className="w-3.5 h-3.5 text-emerald-500" />
            {githubStreak}d
          </span>
        </div>

        <button
          onClick={onOpenNewEvent}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-[13px] font-medium text-white hover:opacity-90 transition cursor-pointer"
          style={{ backgroundColor: 'var(--accent-color)' }}
        >
          <Plus className="w-3.5 h-3.5" />
          <span className="hidden sm:inline">New</span>
        </button>

        {showWebDownload && (
          <a
            href={RELEASES_URL}
            target="_blank"
            rel="noreferrer"
            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-stone-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 text-zinc-700 dark:text-zinc-200 text-[12px] font-medium hover:bg-stone-100 dark:hover:bg-zinc-800 transition"
            title="Download Desktop or Android app"
          >
            <Download className="w-3.5 h-3.5" />
            <span className="hidden lg:inline">Download</span>
          </a>
        )}

        {onOpenDonate && (
          <button
            type="button"
            onClick={onOpenDonate}
            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-rose-200/80 dark:border-rose-500/30 bg-rose-50/70 dark:bg-rose-500/10 text-rose-600 dark:text-rose-400 text-[12px] font-medium hover:bg-rose-100/80 dark:hover:bg-rose-500/20 transition cursor-pointer"
            title="Support Cadence via UPI"
          >
            <Heart className="w-3.5 h-3.5" />
            <span className="hidden lg:inline">Donate</span>
          </button>
        )}

        <button
          onClick={onToggleTheme}
          className="p-2 rounded-lg text-zinc-500 dark:text-zinc-400 hover:bg-stone-100 dark:hover:bg-zinc-800 transition cursor-pointer"
          title={theme === 'dark' ? 'Switch to Light mode' : 'Switch to Dark mode'}
        >
          {theme === 'dark' ? (
            <Sun className="w-4 h-4" />
          ) : (
            <Moon className="w-4 h-4" />
          )}
        </button>

        <button
          onClick={onOpenSettings}
          className="p-2 rounded-lg text-zinc-500 dark:text-zinc-400 hover:bg-stone-100 dark:hover:bg-zinc-800 transition cursor-pointer"
          title="Settings"
        >
          <Settings className="w-4 h-4" />
        </button>

        <button
          onClick={onOpenSettings}
          className="relative w-7 h-7 rounded-full bg-zinc-900 dark:bg-zinc-100 text-white dark:text-zinc-900 text-[11px] font-semibold flex items-center justify-center cursor-pointer hover:opacity-90 transition"
          title={apiConnected ? 'Connected · Settings' : 'Offline · Settings'}
        >
          {userInitials}
          <span
            className={`absolute -bottom-0.5 -right-0.5 w-2.5 h-2.5 rounded-full border-2 border-white dark:border-[#161618] ${
              apiConnected ? 'bg-emerald-500' : 'bg-rose-500'
            }`}
          />
        </button>

        {onSignOut && (
          <button
            onClick={onSignOut}
            className="p-2 rounded-lg text-zinc-500 dark:text-zinc-400 hover:bg-stone-100 dark:hover:bg-zinc-800 hover:text-rose-600 dark:hover:text-rose-400 transition cursor-pointer"
            title="Sign out"
          >
            <LogOut className="w-4 h-4" />
          </button>
        )}
      </div>
    </header>
  );
}
