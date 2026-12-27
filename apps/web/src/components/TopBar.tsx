import { useEffect, useRef, useState, FormEvent } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { MOTION_TAP, MOTION_VARIANTS } from '../lib/motion';
import {
  Search,
  Flame,
  GitBranch,
  Settings,
  Plus,
  Menu,
  Download,
  Heart,
  PanelRight,
  ChevronDown,
  LogOut,
  Bell,
  MessageSquare,
  Sun,
  Moon,
} from 'lucide-react';
import type { UserDTO } from '@cadence/shared';
import { CadenceLogo } from './CadenceLogo';

const RELEASES_URL =
  (import.meta.env.VITE_RELEASES_URL || '').trim() ||
  'https://github.com/adityasinhaa01/cadence-ai/releases/latest';

interface TopBarProps {
  onQuickAdd: (text: string) => Promise<string | void>;
  onOpenNewEvent: () => void;
  onOpenSettings: () => void;
  onOpenDonate?: () => void;
  onOpenContact?: () => void;
  onSignOut?: () => void;
  theme?: 'light' | 'dark';
  onToggleTheme?: () => void;
  onToggleRightPanel?: () => void;
  rightPanelOpen?: boolean;
  onOpenCodingNotifications?: () => void;
  hasHabitWarning?: boolean;
  currentUser?: UserDTO | null;
  showWebDownload?: boolean;
  isMobileApp?: boolean;
  apiConnected: boolean;
  leetcodeStreak: number;
  githubStreak: number;
  onToggleMobileNav?: () => void;
}

export function TopBar({
  onQuickAdd,
  onOpenNewEvent,
  onOpenSettings,
  onOpenDonate,
  onOpenContact,
  onSignOut,
  theme = 'dark',
  onToggleTheme,
  onToggleRightPanel,
  rightPanelOpen = false,
  onOpenCodingNotifications,
  hasHabitWarning = false,
  currentUser,
  showWebDownload = false,
  isMobileApp = false,
  apiConnected,
  leetcodeStreak,
  githubStreak,
  onToggleMobileNav,
}: TopBarProps) {
  const [quickText, setQuickText] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [accountMenuOpen, setAccountMenuOpen] = useState(false);
  const inputRef = useRef<HTMLInputElement | null>(null);
  const menuRef = useRef<HTMLDivElement | null>(null);

  const [quickFeedback, setQuickFeedback] = useState<{
    type: 'ok' | 'err';
    msg: string;
  } | null>(null);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        inputRef.current?.focus();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  useEffect(() => {
    if (!accountMenuOpen) return;
    const onClick = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        setAccountMenuOpen(false);
      }
    };
    window.addEventListener('mousedown', onClick);
    return () => window.removeEventListener('mousedown', onClick);
  }, [accountMenuOpen]);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    const trimmed = quickText.trim();
    if (!trimmed || submitting) return;
    setSubmitting(true);
    setQuickFeedback(null);
    try {
      const msg = await onQuickAdd(trimmed);
      setQuickText('');
      if (msg) {
        setQuickFeedback({ type: 'ok', msg });
        setTimeout(() => setQuickFeedback(null), 5000);
      }
    } catch (err) {
      setQuickFeedback({
        type: 'err',
        msg: err instanceof Error ? err.message : 'Quick Add failed',
      });
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <header
      className="min-h-12 shrink-0 border-b border-[var(--border-subtle)] bg-[var(--bg-surface)] dark:bg-[#0c0c0e] px-3 sm:px-4 flex items-center justify-between gap-2 sm:gap-4"
      style={{ paddingTop: 'env(safe-area-inset-top, 0px)' }}
    >
      {/* Brand + Mobile Menu */}
      <div className="flex items-center gap-2 min-w-0">
        {onToggleMobileNav && (
          <button
            type="button"
            onClick={onToggleMobileNav}
            className="md:hidden p-1.5 rounded-md text-[var(--text-secondary)] hover:bg-[var(--bg-elevated)] cursor-pointer"
            aria-label="Open navigation"
          >
            <Menu className="w-4 h-4" />
          </button>
        )}
        <CadenceLogo className="w-5 h-5 shrink-0" />
        <span className="font-semibold text-[14px] tracking-tight text-[var(--text-primary)] truncate">
          Cadence
        </span>
      </div>

      {/* Quick Add / Search Command Bar */}
      <div className="hidden md:flex flex-1 max-w-xl relative">
        <form
          onSubmit={handleSubmit}
          className="w-full flex items-center gap-2 bg-[var(--bg-app)] border border-[var(--border-subtle)] rounded-md px-2.5 py-1 focus-within:border-[var(--text-muted)] transition"
        >
          <Search className="w-3.5 h-3.5 text-[var(--text-muted)] shrink-0" />
          <label htmlFor="quick-add-input" className="sr-only">
            Quick add calendar event
          </label>
          <input
            ref={inputRef}
            id="quick-add-input"
            type="text"
            value={quickText}
            onChange={(e) => setQuickText(e.target.value)}
            placeholder="Add an event or paste a full study schedule…"
            className="w-full bg-transparent text-[13px] text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none"
            disabled={submitting}
          />
          {quickText.trim() ? (
            <button
              type="submit"
              disabled={submitting}
              className="text-[11px] font-medium px-2 py-0.5 rounded text-white cursor-pointer shrink-0"
              style={{ backgroundColor: 'var(--accent-color)' }}
            >
              {submitting ? 'Adding…' : 'Add'}
            </button>
          ) : (
            <kbd className="hidden lg:inline-block px-1.5 py-0.5 text-[10px] font-mono text-[var(--text-muted)] bg-[var(--bg-surface)] border border-[var(--border-subtle)] rounded">
              Ctrl K
            </kbd>
          )}
        </form>
        {quickFeedback && (
          <div
            className={`absolute left-0 right-0 top-full mt-1.5 z-50 px-3 py-1.5 rounded-md text-[12px] font-medium shadow-sm border ${
              quickFeedback.type === 'ok'
                ? 'bg-emerald-50 text-emerald-800 border-emerald-200 dark:bg-[#1c1c1c] dark:text-emerald-300 dark:border-emerald-500/30'
                : 'bg-rose-50 text-rose-800 border-rose-200 dark:bg-[#1c1c1c] dark:text-rose-300 dark:border-rose-500/30'
            }`}
          >
            {quickFeedback.msg}
          </div>
        )}
      </div>

      {/* Right Controls */}
      <div className="flex items-center gap-1.5 sm:gap-2">
        <div
          className="hidden lg:flex items-center gap-2.5 px-2.5 py-1 rounded-md text-[12px] font-mono-num text-[var(--text-secondary)] border border-[var(--border-subtle)] bg-[var(--bg-app)]"
          title="LeetCode & GitHub Streaks"
        >
          <span className="inline-flex items-center gap-1">
            <Flame className="w-3.5 h-3.5 text-amber-500" />
            {leetcodeStreak}d
          </span>
          <span className="text-[var(--border-subtle)]">|</span>
          <span className="inline-flex items-center gap-1">
            <GitBranch className="w-3.5 h-3.5 text-emerald-500" />
            {githubStreak}d
          </span>
        </div>

        <motion.button
          type="button"
          whileTap={MOTION_TAP}
          onClick={onOpenNewEvent}
          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-md text-[12.5px] font-medium text-white hover:opacity-90 transition-opacity cursor-pointer"
          style={{ backgroundColor: 'var(--accent-color)' }}
        >
          <Plus className="w-3.5 h-3.5" />
          <span className="hidden sm:inline">New</span>
        </motion.button>

        {onToggleTheme && (
          <motion.button
            type="button"
            whileTap={MOTION_TAP}
            onClick={onToggleTheme}
            className="p-1.5 rounded-md text-[var(--text-secondary)] hover:bg-[var(--bg-elevated)] hover:text-[var(--text-primary)] transition cursor-pointer"
            title={theme === 'dark' ? 'Switch to Light mode' : 'Switch to Dark mode'}
            aria-label={theme === 'dark' ? 'Switch to Light mode' : 'Switch to Dark mode'}
          >
            {theme === 'dark' ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
          </motion.button>
        )}

        {onOpenCodingNotifications && (
          <button
            type="button"
            onClick={onOpenCodingNotifications}
            className="hidden sm:inline-flex relative p-1.5 rounded-md text-[var(--text-secondary)] hover:bg-[var(--bg-elevated)] hover:text-[var(--text-primary)] transition cursor-pointer"
            title={hasHabitWarning ? 'Habit goal pending' : 'Coding & Habit status'}
            aria-label="Notifications and habit status"
          >
            <Bell className="w-4 h-4" />
            {hasHabitWarning && (
              <span className="absolute top-1 right-1 w-1.5 h-1.5 rounded-full bg-amber-500" />
            )}
          </button>
        )}

        {onToggleRightPanel && (
          <button
            type="button"
            onClick={onToggleRightPanel}
            className={`hidden lg:inline-flex p-1.5 rounded-md transition cursor-pointer ${
              rightPanelOpen
                ? 'bg-[var(--bg-elevated)] text-[var(--text-primary)]'
                : 'text-[var(--text-secondary)] hover:bg-[var(--bg-elevated)] hover:text-[var(--text-primary)]'
            }`}
            title={rightPanelOpen ? 'Hide Today panel' : 'Show Today panel'}
            aria-label="Toggle Today panel"
          >
            <PanelRight className="w-4 h-4" />
          </button>
        )}

        {!isMobileApp && (
          <div className="relative" ref={menuRef}>
            <button
              type="button"
              onClick={() => setAccountMenuOpen((v) => !v)}
              className="inline-flex items-center gap-1.5 pl-1.5 pr-2 py-1 rounded-md border border-[var(--border-subtle)] bg-[var(--bg-app)] hover:bg-[var(--bg-elevated)] transition cursor-pointer"
              aria-label="Account and Settings menu"
            >
              <span className="relative w-5 h-5 rounded-full bg-zinc-900 dark:bg-zinc-200 text-white dark:text-zinc-900 text-[10px] font-semibold flex items-center justify-center">
                {currentUser?.initials || 'U'}
                <span
                  className={`absolute -bottom-0.5 -right-0.5 w-2 h-2 rounded-full border border-[var(--bg-surface)] ${
                    apiConnected ? 'bg-emerald-500' : 'bg-rose-500'
                  }`}
                />
              </span>
              <ChevronDown className="w-3 h-3 text-[var(--text-muted)]" />
            </button>

            <AnimatePresence>
              {accountMenuOpen && (
                <motion.div
                  initial={MOTION_VARIANTS.popover.initial}
                  animate={MOTION_VARIANTS.popover.animate}
                  exit={MOTION_VARIANTS.popover.exit}
                  transition={MOTION_VARIANTS.popover.transition}
                  style={{ transformOrigin: 'top right' }}
                  className="absolute right-0 top-full mt-1.5 w-52 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] shadow-lg py-1 z-50"
                >
                {currentUser && (
                  <div className="px-3 py-2 border-b border-[var(--border-subtle)]">
                    <div className="text-[12.5px] font-semibold text-[var(--text-primary)] truncate">
                      {currentUser.name}
                    </div>
                    <div className="text-[11px] text-[var(--text-muted)] truncate">
                      {currentUser.email}
                    </div>
                  </div>
                )}
                <button
                  type="button"
                  onClick={() => {
                    setAccountMenuOpen(false);
                    onOpenSettings();
                  }}
                  className="w-full px-3 py-1.5 text-left text-[12.5px] text-[var(--text-secondary)] hover:bg-[var(--bg-elevated)] hover:text-[var(--text-primary)] flex items-center gap-2 cursor-pointer"
                >
                  <Settings className="w-3.5 h-3.5" />
                  <span>Settings &amp; Profile</span>
                </button>
                {showWebDownload && (
                  <a
                    href={RELEASES_URL}
                    target="_blank"
                    rel="noreferrer"
                    onClick={() => setAccountMenuOpen(false)}
                    className="w-full px-3 py-1.5 text-left text-[12.5px] text-[var(--text-secondary)] hover:bg-[var(--bg-elevated)] hover:text-[var(--text-primary)] flex items-center gap-2"
                  >
                    <Download className="w-3.5 h-3.5" />
                    <span>Download Apps</span>
                  </a>
                )}
                {onOpenDonate && (
                  <button
                    type="button"
                    onClick={() => {
                      setAccountMenuOpen(false);
                      onOpenDonate();
                    }}
                    className="w-full px-3 py-1.5 text-left text-[12.5px] text-[var(--text-secondary)] hover:bg-[var(--bg-elevated)] hover:text-[var(--text-primary)] flex items-center gap-2 cursor-pointer"
                  >
                    <Heart className="w-3.5 h-3.5 text-rose-500" />
                    <span>Support Cadence</span>
                  </button>
                )}
                {onOpenContact && (
                  <button
                    type="button"
                    onClick={() => {
                      setAccountMenuOpen(false);
                      onOpenContact();
                    }}
                    className="w-full px-3 py-1.5 text-left text-[12.5px] text-[var(--text-secondary)] hover:bg-[var(--bg-elevated)] hover:text-[var(--text-primary)] flex items-center gap-2 cursor-pointer"
                  >
                    <MessageSquare className="w-3.5 h-3.5" />
                    <span>Contact Developer</span>
                  </button>
                )}
                {onSignOut && (
                  <>
                    <div className="my-1 h-px bg-[var(--border-subtle)]" />
                    <button
                      type="button"
                      onClick={() => {
                        setAccountMenuOpen(false);
                        onSignOut();
                      }}
                      className="w-full px-3 py-1.5 text-left text-[12.5px] text-rose-600 dark:text-rose-400 hover:bg-[var(--bg-elevated)] flex items-center gap-2 cursor-pointer"
                    >
                      <LogOut className="w-3.5 h-3.5" />
                      <span>Sign Out</span>
                    </button>
                  </>
                )}
                </motion.div>
              )}
            </AnimatePresence>
          </div>
        )}
      </div>
    </header>
  );
}
