import { useEffect, useMemo, useRef, useState } from 'react';
import {
  animate,
  AnimatePresence,
  motion,
  useMotionValue,
  useTransform,
} from 'motion/react';
import {
  Calendar,
  CheckCircle2,
  ChevronRight,
  Clock,
  Code2,
  GitBranch,
  GraduationCap,
  Heart,
  LogOut,
  MessageSquare,
  Settings,
  ShieldCheck,
  X,
} from 'lucide-react';
import type {
  AppSettingsDTO,
  CalendarEventDTO,
  CodingAnalyticsDTO,
  ExamPlanDTO,
  HabitDTO,
  UserDTO,
} from '@cadence/shared';
import { api } from '../lib/api';
import { formatTimeShort } from '../lib/dateUtils';
import { MOTION_SPRING } from '../lib/motion';
import {
  computeTaskSummary,
  shouldCloseDrawerOnRelease,
} from '../lib/taskSummary';

export interface MobileAccountDrawerProps {
  open: boolean;
  onClose: () => void;
  currentUser: UserDTO | null;
  settings: AppSettingsDTO;
  apiConnected: boolean;
  appVersion: string;
  habits: HabitDTO[];
  events: CalendarEventDTO[];
  examPlans: ExamPlanDTO[];
  isAdmin: boolean;
  onOpenModule: (
    module: 'calendar' | 'todo' | 'exam_planner' | 'habit_alarm' | 'admin'
  ) => void;
  onOpenSettings: () => void;
  onOpenDonate: () => void;
  onOpenContact: () => void;
  onSignOut: () => void;
}

let cachedCodingAnalytics: CodingAnalyticsDTO | null = null;
let codingAnalyticsInFlight: Promise<CodingAnalyticsDTO | null> | null = null;

function sumLast7Days(heatmap: Array<{ date: string; count: number }> | undefined): number | null {
  if (!heatmap || heatmap.length === 0) return null;
  const cutoff = new Date();
  cutoff.setDate(cutoff.getDate() - 6);
  const cutoffYmd = cutoff.toISOString().slice(0, 10);
  return heatmap
    .filter((d) => d.date >= cutoffYmd)
    .reduce((acc, d) => acc + (Number.isFinite(d.count) ? d.count : 0), 0);
}

export function MobileAccountDrawer({
  open,
  onClose,
  currentUser,
  settings,
  apiConnected,
  appVersion,
  habits,
  events,
  examPlans,
  isAdmin,
  onOpenModule,
  onOpenSettings,
  onOpenDonate,
  onOpenContact,
  onSignOut,
}: MobileAccountDrawerProps) {
  const [codingPeriod, setCodingPeriod] = useState<'today' | 'week'>('today');
  const [codingAnalytics, setCodingAnalytics] = useState<CodingAnalyticsDTO | null>(
    cachedCodingAnalytics
  );
  const [confirmSignOut, setConfirmSignOut] = useState(false);
  const drawerRef = useRef<HTMLElement | null>(null);
  const drawerWidth = 340;
  const x = useMotionValue(-drawerWidth);
  const backdropOpacity = useTransform(x, [-drawerWidth, 0], [0, 1]);

  useEffect(() => {
    if (open) {
      x.set(-drawerWidth);
      const controls = animate(x, 0, { duration: 0.24, ease: [0.22, 1, 0.36, 1] });
      return () => controls.stop();
    }
  }, [open, x, drawerWidth]);

  const snapDrawer = (shouldClose: boolean) => {
    const actualWidth = drawerRef.current?.offsetWidth || drawerWidth;
    if (shouldClose) {
      animate(x, -actualWidth, {
        duration: 0.2,
        ease: [0.4, 0, 1, 1],
        onComplete: () => onClose(),
      });
    } else {
      animate(x, 0, {
        type: 'spring',
        stiffness: 420,
        damping: 38,
        mass: 0.9,
      });
    }
  };

  // Android / browser back-button dismissal while drawer is open
  useEffect(() => {
    if (!open) {
      setConfirmSignOut(false);
      return;
    }
    const stateTag = { cadenceMobileDrawer: true };
    window.history.pushState(stateTag, '');
    const handlePopState = () => {
      onClose();
    };
    window.addEventListener('popstate', handlePopState);
    return () => {
      window.removeEventListener('popstate', handlePopState);
    };
  }, [open, onClose]);

  // Non-blocking background refresh for detailed coding analytics (cached immediately)
  useEffect(() => {
    if (!open || !currentUser) return;
    if (!settings.leetcodeUsername && !settings.githubUsername) return;

    let cancelled = false;
    if (!codingAnalyticsInFlight) {
      codingAnalyticsInFlight = api
        .getCodingAnalytics()
        .then((res) => {
          cachedCodingAnalytics = res;
          return res;
        })
        .catch(() => cachedCodingAnalytics)
        .finally(() => {
          codingAnalyticsInFlight = null;
        });
    }
    codingAnalyticsInFlight.then((res) => {
      if (!cancelled && res) setCodingAnalytics(res);
    });
    return () => {
      cancelled = true;
    };
  }, [open, currentUser, settings.leetcodeUsername, settings.githubUsername]);

  const lcHabit = useMemo(
    () => habits.find((h) => h.type === 'leetcode') || null,
    [habits]
  );
  const ghHabit = useMemo(
    () => habits.find((h) => h.type === 'github') || null,
    [habits]
  );

  const lcWeekSolved = useMemo(
    () => sumLast7Days(codingAnalytics?.leetcode?.heatmap),
    [codingAnalytics]
  );
  const ghWeekContribs = useMemo(
    () => sumLast7Days(codingAnalytics?.github?.heatmap),
    [codingAnalytics]
  );

  const productivity = useMemo(() => {
    const now = new Date();
    const summary = computeTaskSummary(events, now);

    const nextEvent =
      events
        .filter(
          (e) =>
            e.status !== 'completed' &&
            new Date(e.endTime || e.startTime).getTime() >= now.getTime()
        )
        .sort((a, b) => a.startTime.localeCompare(b.startTime))[0] || null;

    const todayYmd = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(
      2,
      '0'
    )}-${String(now.getDate()).padStart(2, '0')}`;
    const nextExam =
      examPlans
        .filter((p) => p.examDate && p.examDate >= todayYmd)
        .sort((a, b) => a.examDate.localeCompare(b.examDate))[0] || null;

    return {
      ...summary,
      // Use authoritative persisted incomplete count so expired unfinished tasks stay visible.
      remainingTodayCount: summary.todayIncomplete,
      nextEvent,
      nextExam,
    };
  }, [events, examPlans]);

  const navigateAndClose = (
    module: 'calendar' | 'todo' | 'exam_planner' | 'habit_alarm' | 'admin'
  ) => {
    onClose();
    onOpenModule(module);
  };

  return (
    <AnimatePresence>
      {open && (
        <div className="md:hidden fixed inset-0 z-50 flex">
          <motion.div
            style={{ opacity: backdropOpacity }}
            exit={{ opacity: 0, transition: { duration: 0.16 } }}
            className="fixed inset-0 bg-black/55 backdrop-blur-[2px]"
            onClick={() => snapDrawer(true)}
          />
          <motion.aside
            ref={drawerRef}
            style={{
              x,
              paddingTop: 'env(safe-area-inset-top, 0px)',
              paddingBottom: 'env(safe-area-inset-bottom, 0px)',
            }}
            exit={{ x: -drawerWidth, transition: { duration: 0.18, ease: [0.4, 0, 1, 1] } }}
            drag="x"
            dragDirectionLock
            dragConstraints={{ left: -drawerWidth, right: 0 }}
            dragElastic={{ left: 0.04, right: 0 }}
            dragMomentum={false}
            onDragEnd={(_, info) => {
              const actualWidth = drawerRef.current?.offsetWidth || drawerWidth;
              const close = shouldCloseDrawerOnRelease({
                offsetX: info.offset.x,
                velocityX: info.velocity.x,
                drawerWidth: actualWidth,
              });
              snapDrawer(close);
            }}
            onPointerCancel={() => {
              const currentX = x.get();
              const actualWidth = drawerRef.current?.offsetWidth || drawerWidth;
              snapDrawer(currentX <= -actualWidth * 0.35);
            }}
            aria-label="Account Hub & Personal Dashboard"
            className="relative z-10 w-[86vw] max-w-[340px] h-full bg-[var(--bg-sidebar)] border-r border-[var(--border-subtle)] flex flex-col overflow-y-auto overflow-x-hidden shadow-2xl touch-pan-y"
          >
            {/* Top Bar */}
            <div className="px-4 pt-3 pb-2 flex items-center justify-between border-b border-[var(--border-subtle)]">
              <span className="text-[11px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
                Account Hub
              </span>
              <button
                type="button"
                onClick={onClose}
                aria-label="Close Account Hub"
                className="min-w-[40px] min-h-[40px] -mr-2 flex items-center justify-center rounded-lg text-[var(--text-muted)] hover:bg-[var(--bg-elevated)] hover:text-[var(--text-primary)] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-3.5 space-y-4 flex-1">
              {/* 1. Personalized Profile Header */}
              {currentUser && (
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    onOpenSettings();
                  }}
                  className="w-full p-3.5 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] flex flex-col items-center text-center gap-2 hover:bg-[var(--bg-elevated)]/60 transition cursor-pointer"
                >
                  <div className="relative w-12 h-12 rounded-full bg-zinc-900 dark:bg-zinc-200 text-white dark:text-zinc-900 text-sm font-semibold flex items-center justify-center shrink-0">
                    {settings.userInitials || currentUser.initials}
                    <span
                      title={apiConnected ? 'Connected' : 'Offline'}
                      className={`absolute bottom-0 right-0 w-3 h-3 rounded-full border-2 border-[var(--bg-surface)] ${
                        apiConnected ? 'bg-emerald-500' : 'bg-rose-500'
                      }`}
                    />
                  </div>
                  <div className="min-w-0 w-full space-y-0.5">
                    <div className="flex items-center justify-center gap-1.5 flex-wrap">
                      <span className="text-[14px] font-semibold text-[var(--text-primary)]">
                        {currentUser.name}
                      </span>
                      {isAdmin && (
                        <span className="px-1.5 py-0.5 rounded text-[10px] font-medium bg-indigo-500/15 text-indigo-600 dark:text-indigo-400">
                          admin
                        </span>
                      )}
                    </div>
                    <p className="text-[11.5px] text-[var(--text-muted)] break-all leading-snug">
                      {currentUser.email}
                    </p>
                  </div>
                  <span className="text-[11px] font-medium text-[var(--text-secondary)] inline-flex items-center gap-1">
                    Manage profile &amp; preferences
                    <ChevronRight className="w-3 h-3" />
                  </span>
                </button>
              )}

              {/* 2. Coding Activity Dashboard */}
              <section className="space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[11px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
                    Coding Activity
                  </span>
                  <div className="inline-flex rounded-md border border-[var(--border-subtle)] bg-[var(--bg-app)] p-0.5">
                    {(['today', 'week'] as const).map((period) => (
                      <button
                        key={period}
                        type="button"
                        onClick={() => setCodingPeriod(period)}
                        className={`px-2 py-0.5 rounded text-[10.5px] font-medium transition cursor-pointer ${
                          codingPeriod === period
                            ? 'bg-[var(--bg-elevated)] text-[var(--text-primary)]'
                            : 'text-[var(--text-muted)]'
                        }`}
                      >
                        {period === 'today' ? 'Today' : '7 Days'}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-2">
                  {/* LeetCode Card */}
                  <div className="p-2.5 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] space-y-1.5">
                    <div className="flex items-center justify-between">
                      <span className="inline-flex items-center gap-1 text-[11.5px] font-semibold text-[var(--text-primary)]">
                        <Code2 className="w-3.5 h-3.5 text-amber-500" />
                        LeetCode
                      </span>
                      {lcHabit && (
                        <span className="text-[10.5px] font-mono-num text-amber-500">
                          {lcHabit.streak}d
                        </span>
                      )}
                    </div>
                    {settings.leetcodeUsername || lcHabit ? (
                      <div className="space-y-0.5">
                        <div className="text-[17px] font-bold font-mono-num text-[var(--text-primary)] leading-tight">
                          {codingPeriod === 'today'
                            ? lcHabit?.currentCount ?? 0
                            : lcWeekSolved ?? '—'}
                        </div>
                        <div className="text-[10.5px] text-[var(--text-muted)]">
                          {codingPeriod === 'today'
                            ? `Solved today · Goal ${lcHabit?.targetCount ?? 1}`
                            : 'Solved last 7d'}
                        </div>
                        <div className="text-[10.5px] font-mono-num text-[var(--text-secondary)] pt-0.5">
                          Total: {codingAnalytics?.leetcode?.totalSolved ?? '—'}
                        </div>
                      </div>
                    ) : (
                      <button
                        type="button"
                        onClick={() => {
                          onClose();
                          onOpenSettings();
                        }}
                        className="text-[11px] font-medium text-[var(--accent-color)] hover:underline cursor-pointer"
                      >
                        Connect username →
                      </button>
                    )}
                  </div>

                  {/* GitHub Card */}
                  <div className="p-2.5 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] space-y-1.5">
                    <div className="flex items-center justify-between">
                      <span className="inline-flex items-center gap-1 text-[11.5px] font-semibold text-[var(--text-primary)]">
                        <GitBranch className="w-3.5 h-3.5 text-emerald-500" />
                        GitHub
                      </span>
                      {ghHabit && (
                        <span className="text-[10.5px] font-mono-num text-emerald-500">
                          {ghHabit.streak}d
                        </span>
                      )}
                    </div>
                    {settings.githubUsername || ghHabit ? (
                      <div className="space-y-0.5">
                        <div className="text-[17px] font-bold font-mono-num text-[var(--text-primary)] leading-tight">
                          {codingPeriod === 'today'
                            ? ghHabit?.currentCount ?? 0
                            : ghWeekContribs ?? '—'}
                        </div>
                        <div className="text-[10.5px] text-[var(--text-muted)]">
                          {codingPeriod === 'today'
                            ? `Contribs today · Goal ${ghHabit?.targetCount ?? 1}`
                            : 'Contribs last 7d'}
                        </div>
                        <div className="text-[10.5px] font-mono-num text-[var(--text-secondary)] pt-0.5">
                          Year: {codingAnalytics?.github?.totalContributions ?? '—'}
                        </div>
                      </div>
                    ) : (
                      <button
                        type="button"
                        onClick={() => {
                          onClose();
                          onOpenSettings();
                        }}
                        className="text-[11px] font-medium text-[var(--accent-color)] hover:underline cursor-pointer"
                      >
                        Connect username →
                      </button>
                    )}
                  </div>
                </div>
              </section>

              {/* 3. Daily Productivity Summary */}
              <section className="space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-[11px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
                    Today&apos;s Productivity
                  </span>
                  <span className="text-[11px] font-mono-num font-semibold text-[var(--text-primary)]">
                    {productivity.completionPct}%
                  </span>
                </div>

                <div className="p-3 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] space-y-2.5">
                  <div className="h-2 w-full rounded-full bg-[var(--bg-elevated)] overflow-hidden">
                    <motion.div
                      initial={false}
                      animate={{ width: `${productivity.completionPct}%` }}
                      transition={MOTION_SPRING.gentle}
                      className="h-full rounded-full"
                      style={{ backgroundColor: 'var(--accent-color)' }}
                    />
                  </div>

                  <div className="grid grid-cols-3 gap-1.5 text-center">
                    <button
                      type="button"
                      onClick={() => navigateAndClose('todo')}
                      className="p-1.5 rounded-md bg-[var(--bg-app)] hover:bg-[var(--bg-elevated)] cursor-pointer"
                    >
                      <div className="text-[14px] font-bold font-mono-num text-[var(--text-primary)]">
                        {productivity.todayCompleted}/{productivity.todayTotal}
                      </div>
                      <div className="text-[10px] text-[var(--text-muted)]">Today Done</div>
                    </button>
                    <button
                      type="button"
                      onClick={() => navigateAndClose('todo')}
                      className="p-1.5 rounded-md bg-[var(--bg-app)] hover:bg-[var(--bg-elevated)] cursor-pointer"
                    >
                      <div className="text-[14px] font-bold font-mono-num text-[var(--text-primary)]">
                        {productivity.allOutstanding}
                      </div>
                      <div className="text-[10px] text-[var(--text-muted)]">Outstanding</div>
                    </button>
                    <button
                      type="button"
                      onClick={() => navigateAndClose('todo')}
                      className="p-1.5 rounded-md bg-[var(--bg-app)] hover:bg-[var(--bg-elevated)] cursor-pointer"
                    >
                      <div
                        className={`text-[14px] font-bold font-mono-num ${
                          productivity.overdue > 0 ? 'text-rose-500' : 'text-[var(--text-primary)]'
                        }`}
                      >
                        {productivity.overdue}
                      </div>
                      <div className="text-[10px] text-[var(--text-muted)]">Overdue</div>
                    </button>
                  </div>
                </div>
              </section>

              {/* 4. Personal Schedule Overview */}
              <section className="space-y-2">
                <span className="block text-[11px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
                  Schedule Overview
                </span>
                <div className="p-3 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] space-y-2 text-[12px]">
                  <button
                    type="button"
                    onClick={() => navigateAndClose('calendar')}
                    className="w-full flex items-center justify-between text-left cursor-pointer"
                  >
                    <span className="inline-flex items-center gap-1.5 text-[var(--text-secondary)]">
                      <Calendar className="w-3.5 h-3.5" />
                      Today&apos;s Events
                    </span>
                    <span className="font-mono-num font-medium text-[var(--text-primary)]">
                      {productivity.remainingTodayCount} remaining / {productivity.todayTotal}
                    </span>
                  </button>

                  <div className="pt-1.5 border-t border-[var(--border-subtle)]">
                    <div className="text-[10.5px] text-[var(--text-muted)] flex items-center gap-1">
                      <Clock className="w-3 h-3" />
                      Next Scheduled
                    </div>
                    {productivity.nextEvent ? (
                      <div className="mt-0.5 flex items-center justify-between gap-2">
                        <span className="font-medium text-[var(--text-primary)] truncate">
                          {productivity.nextEvent.title}
                        </span>
                        <span className="text-[11px] font-mono-num text-[var(--text-muted)] shrink-0">
                          {formatTimeShort(productivity.nextEvent.startTime)}
                        </span>
                      </div>
                    ) : (
                      <div className="mt-0.5 text-[11.5px] text-[var(--text-muted)] inline-flex items-center gap-1">
                        <CheckCircle2 className="w-3 h-3 text-emerald-500" />
                        No upcoming events today
                      </div>
                    )}
                  </div>

                  {productivity.nextExam && (
                    <button
                      type="button"
                      onClick={() => navigateAndClose('exam_planner')}
                      className="w-full pt-1.5 border-t border-[var(--border-subtle)] flex items-center justify-between gap-2 text-left cursor-pointer"
                    >
                      <span className="inline-flex items-center gap-1.5 text-[11.5px] text-[var(--text-secondary)] truncate">
                        <GraduationCap className="w-3.5 h-3.5 shrink-0" />
                        {productivity.nextExam.subject}
                      </span>
                      <span className="text-[11px] font-mono-num text-amber-500 shrink-0">
                        {productivity.nextExam.examDate}
                      </span>
                    </button>
                  )}
                </div>
              </section>

              {/* 5. Admin Access (strictly rendered only for authorized admins) */}
              {isAdmin && (
                <button
                  type="button"
                  onClick={() => navigateAndClose('admin')}
                  className="w-full min-h-[44px] px-3 py-2 rounded-lg border border-indigo-500/30 bg-indigo-500/10 text-indigo-500 dark:text-indigo-400 text-[12.5px] font-medium flex items-center justify-between cursor-pointer"
                >
                  <span className="inline-flex items-center gap-2">
                    <ShieldCheck className="w-4 h-4" />
                    Admin Console
                  </span>
                  <ChevronRight className="w-4 h-4" />
                </button>
              )}
            </div>

            {/* 6. Account & Support Footer */}
            <div className="mt-auto p-3.5 pt-3 border-t border-[var(--border-subtle)] space-y-2 bg-[var(--bg-sidebar)]">
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    onOpenSettings();
                  }}
                  className="min-h-[42px] px-2.5 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-primary)] text-[12px] font-medium inline-flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  <Settings className="w-3.5 h-3.5" />
                  Settings
                </button>
                <button
                  type="button"
                  onClick={() => {
                    if (!confirmSignOut) {
                      setConfirmSignOut(true);
                      return;
                    }
                    onClose();
                    onSignOut();
                  }}
                  className="min-h-[42px] px-2.5 rounded-lg border border-rose-500/30 bg-rose-500/10 text-rose-500 text-[12px] font-medium inline-flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  <LogOut className="w-3.5 h-3.5" />
                  {confirmSignOut ? 'Confirm?' : 'Sign Out'}
                </button>
              </div>

              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    onOpenDonate();
                  }}
                  className="min-h-[40px] px-2.5 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-secondary)] text-[11.5px] font-medium inline-flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  <Heart className="w-3.5 h-3.5 text-rose-500" />
                  Donate
                </button>
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    onOpenContact();
                  }}
                  className="min-h-[40px] px-2.5 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-secondary)] text-[11.5px] font-medium inline-flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  <MessageSquare className="w-3.5 h-3.5" />
                  Contact
                </button>
              </div>

              <div className="text-center text-[10.5px] font-mono-num text-[var(--text-muted)] pt-0.5">
                Cadence v{appVersion}
              </div>
            </div>
          </motion.aside>
        </div>
      )}
    </AnimatePresence>
  );
}
