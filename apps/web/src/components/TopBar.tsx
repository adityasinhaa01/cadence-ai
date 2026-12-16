import { useState, FormEvent } from 'react';
import {
  Zap,
  Flame,
  GitBranch,
  Sun,
  Moon,
  Bell,
  CheckCircle2,
  Settings,
  Plus,
} from 'lucide-react';
import { CadenceLogo } from './CadenceLogo';
import type { ThemeMode } from '@cadence/shared';

interface TopBarProps {
  theme: ThemeMode;
  onToggleTheme: () => void;
  onQuickAdd: (text: string) => Promise<void>;
  onOpenNewEvent: () => void;
  onOpenSettings: () => void;
  userInitials: string;
  apiConnected: boolean;
  leetcodeStreak: number;
  githubStreak: number;
}

export function TopBar({
  theme,
  onToggleTheme,
  onQuickAdd,
  onOpenNewEvent,
  onOpenSettings,
  userInitials,
  apiConnected,
  leetcodeStreak,
  githubStreak,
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
    <header className="h-14 shrink-0 border-b border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950 px-4 flex items-center justify-between gap-4">
      {/* Brand */}
      <div className="flex items-center gap-2.5 min-w-[140px]">
        <CadenceLogo className="w-7 h-7" />
        <span className="font-semibold text-[15px] tracking-tight text-slate-900 dark:text-slate-100">
          Cadence
        </span>
      </div>

      {/* NLP Quick Add */}
      <form
        onSubmit={handleSubmit}
        className="flex-1 max-w-2xl flex items-center gap-2 bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg px-3 py-1.5 focus-within:ring-2 focus-within:ring-indigo-500/30 focus-within:border-indigo-500/60 transition"
      >
        <Zap className="w-4 h-4 text-slate-400 shrink-0" />
        <input
          type="text"
          value={quickText}
          onChange={(e) => setQuickText(e.target.value)}
          placeholder='Quick add: "OS revision 2 hrs tomorrow evening" or "LeetCode 3 problems daily"...'
          className="w-full bg-transparent text-xs sm:text-[13px] text-slate-800 dark:text-slate-200 placeholder:text-slate-400 focus:outline-none"
          disabled={submitting}
        />
        <span className="hidden sm:inline-flex items-center px-1.5 py-0.5 text-[10px] font-medium rounded border border-slate-200 dark:border-slate-700 text-slate-500 dark:text-slate-400 bg-white dark:bg-slate-800">
          NLP
        </span>
        <button
          type="submit"
          disabled={submitting || !quickText.trim()}
          className="hidden sm:inline-flex items-center px-1.5 py-0.5 text-[10px] font-medium rounded border border-slate-200 dark:border-slate-700 text-slate-500 dark:text-slate-400 bg-white dark:bg-slate-800 hover:text-slate-800 dark:hover:text-slate-200 disabled:opacity-50 cursor-pointer"
        >
          {submitting ? '...' : 'Enter'}
        </button>
      </form>

      {/* Status & Controls */}
      <div className="flex items-center gap-2">
        <button
          onClick={onOpenNewEvent}
          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-medium text-white shadow-xs hover:opacity-90 transition cursor-pointer"
          style={{ backgroundColor: 'var(--accent-color)' }}
          title="Create event"
        >
          <Plus className="w-3.5 h-3.5" />
          <span className="hidden md:inline">New</span>
        </button>

        {/* Streak Pills */}
        <div
          className="hidden xl:flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-medium bg-amber-50 text-amber-700 border border-amber-200/80 dark:bg-amber-500/10 dark:text-amber-300 dark:border-amber-500/20"
          title="LeetCode Daily Streak"
        >
          <Flame className="w-3.5 h-3.5 text-amber-500" />
          <span>{leetcodeStreak}d streak</span>
        </div>

        <div
          className="hidden xl:flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-medium bg-slate-100 text-slate-700 border border-slate-200 dark:bg-slate-800 dark:text-slate-300 dark:border-slate-700"
          title="GitHub Daily Streak"
        >
          <GitBranch className="w-3.5 h-3.5 text-slate-500 dark:text-slate-400" />
          <span>{githubStreak}d streak</span>
        </div>

        {/* Light / Dark Toggle */}
        <button
          onClick={onToggleTheme}
          className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-medium border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 transition cursor-pointer"
          title="Toggle Light / Dark theme"
        >
          {theme === 'dark' ? (
            <Moon className="w-3.5 h-3.5 text-indigo-400" />
          ) : (
            <Sun className="w-3.5 h-3.5 text-amber-500" />
          )}
          <span className="hidden lg:inline">
            {theme === 'dark' ? 'Dark' : 'Light'}
          </span>
        </button>

        {/* Notification Bell */}
        <button
          onClick={onOpenSettings}
          className="p-1.5 rounded-lg text-slate-500 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 transition cursor-pointer"
          title="Alarms & Notifications"
        >
          <Bell className="w-4 h-4" />
        </button>

        {/* Sync Status */}
        <div
          className={`hidden md:flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-medium border ${
            apiConnected
              ? 'bg-emerald-50 text-emerald-700 border-emerald-200/80 dark:bg-emerald-500/10 dark:text-emerald-300 dark:border-emerald-500/20'
              : 'bg-rose-50 text-rose-700 border-rose-200/80 dark:bg-rose-500/10 dark:text-rose-300 dark:border-rose-500/20'
          }`}
        >
          <CheckCircle2 className="w-3.5 h-3.5" />
          <span>{apiConnected ? 'Sync: Active' : 'Offline'}</span>
        </div>

        {/* Settings & Avatar */}
        <button
          onClick={onOpenSettings}
          className="p-1.5 rounded-lg text-slate-500 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 transition cursor-pointer"
          title="Settings"
        >
          <Settings className="w-4 h-4" />
        </button>

        <button
          onClick={onOpenSettings}
          className="w-7 h-7 rounded-full bg-slate-900 dark:bg-slate-200 text-white dark:text-slate-900 text-xs font-semibold flex items-center justify-center cursor-pointer hover:opacity-90 transition"
          title="Profile & Settings"
        >
          {userInitials}
        </button>
      </div>
    </header>
  );
}
