import { useState, useEffect, FormEvent } from 'react';
import { motion } from 'motion/react';
import { MOTION_SPRING } from '../lib/motion';
import {
  Terminal,
  RefreshCw,
  BellRing,
  CheckCircle2,
  AlertTriangle,
  Flame,
  GitBranch,
  Plus,
  Trash2,
  Settings,
  Target,
} from 'lucide-react';
import type {
  CodingAnalyticsDTO,
  HabitDTO,
  HeatmapDayDTO,
} from '@cadence/shared';
import { api } from '../lib/api';

function ContributionHeatmap({
  days,
  unitLabel,
}: {
  days: HeatmapDayDTO[];
  unitLabel: string;
}) {
  const weeks: HeatmapDayDTO[][] = [];
  for (let i = 0; i < days.length; i += 7) {
    weeks.push(days.slice(i, i + 7));
  }

  const levelClass = (lvl: number) => {
    switch (lvl) {
      case 1:
        return 'bg-emerald-200 dark:bg-emerald-900/70';
      case 2:
        return 'bg-emerald-400 dark:bg-emerald-700';
      case 3:
        return 'bg-emerald-500 dark:bg-emerald-500';
      case 4:
        return 'bg-emerald-600 dark:bg-emerald-400';
      default:
        return 'bg-stone-200/70 dark:bg-zinc-800';
    }
  };

  return (
    <div className="space-y-2">
      <div className="overflow-x-auto pb-1">
        <div className="inline-flex gap-1">
          {weeks.map((week, wIdx) => (
            <div key={wIdx} className="flex flex-col gap-1">
              {week.map((day) => (
                <div
                  key={day.date}
                  title={`${day.count} ${unitLabel} on ${day.date}`}
                  className={`w-2.5 h-2.5 rounded-[2px] transition-colors hover:ring-1 hover:ring-zinc-400 dark:hover:ring-zinc-500 ${levelClass(
                    day.level
                  )}`}
                />
              ))}
            </div>
          ))}
        </div>
      </div>
      <div className="flex items-center justify-end gap-1.5 text-[10px] text-zinc-400">
        <span>Less</span>
        {[0, 1, 2, 3, 4].map((l) => (
          <span
            key={l}
            className={`w-2.5 h-2.5 rounded-[2px] ${levelClass(l)}`}
          />
        ))}
        <span>More</span>
      </div>
    </div>
  );
}

function buildCustomHeatmapDays(habit: HabitDTO): HeatmapDayDTO[] {
  let parsed: Record<string, number> = {};
  if (habit.historyJson) {
    try {
      parsed = JSON.parse(habit.historyJson) as Record<string, number>;
    } catch {
      parsed = {};
    }
  }

  const now = new Date();
  const pad = (n: number) => String(n).padStart(2, '0');
  const todayKey = `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
  parsed[todayKey] = Math.max(parsed[todayKey] ?? 0, habit.currentCount);

  const target = Math.max(1, habit.targetCount);
  const days: HeatmapDayDTO[] = [];
  for (let offset = 181; offset >= 0; offset--) {
    const d = new Date(now);
    d.setDate(d.getDate() - offset);
    const key = `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
    const count = Number(parsed[key] ?? 0);
    let level: 0 | 1 | 2 | 3 | 4 = 0;
    if (count > 0) {
      const ratio = count / target;
      if (ratio >= 1.5) level = 4;
      else if (ratio >= 1) level = 3;
      else if (ratio >= 0.5) level = 2;
      else level = 1;
    }
    days.push({ date: key, count, level });
  }
  return days;
}

function HabitGoalConfigurator({
  habit,
  title,
  unitSingular,
  unitPlural,
  progressBarClass,
  onRefreshAll,
  onBanner,
}: {
  habit: HabitDTO;
  title: string;
  unitSingular: string;
  unitPlural: string;
  progressBarClass: string;
  onRefreshAll: () => Promise<void>;
  onBanner: (msg: string) => void;
}) {
  const [editing, setEditing] = useState(false);
  const [goalMode, setGoalMode] = useState<'milestone' | 'direct'>(
    habit.goalTotalQuestions > 0 ? 'milestone' : 'direct'
  );
  const [totalGoal, setTotalGoal] = useState(habit.goalTotalQuestions || 150);
  const [totalDays, setTotalDays] = useState(habit.goalDays || 45);
  const [directPerDay, setDirectPerDay] = useState(habit.targetCount || 1);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    setTotalGoal(habit.goalTotalQuestions || 150);
    setTotalDays(habit.goalDays || 45);
    setDirectPerDay(habit.targetCount || 1);
    setGoalMode(habit.goalTotalQuestions > 0 ? 'milestone' : 'direct');
  }, [habit.goalTotalQuestions, habit.goalDays, habit.targetCount]);

  async function handleSave(e: FormEvent) {
    e.preventDefault();
    if (saving) return;
    setSaving(true);
    try {
      if (goalMode === 'milestone') {
        const daily = Math.min(50, Math.max(1, Math.ceil(totalGoal / Math.max(1, totalDays))));
        await api.updateHabit(habit.id, {
          goalTotalQuestions: totalGoal,
          goalDays: totalDays,
          targetCount: daily,
        });
        onBanner(
          `${title} milestone saved: ${totalGoal} ${unitPlural} in ${totalDays} days → ${daily} ${unitSingular}(s)/day.`
        );
      } else {
        await api.updateHabit(habit.id, {
          goalTotalQuestions: 0,
          goalDays: 0,
          targetCount: directPerDay,
        });
        onBanner(`${title} daily target updated to ${directPerDay} ${unitSingular}(s)/day.`);
      }
      setEditing(false);
      await onRefreshAll();
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="pt-2.5 border-t border-stone-200/80 dark:border-zinc-800 space-y-2.5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-1.5 text-[11px] text-zinc-500 dark:text-zinc-400">
          <Target className="w-3.5 h-3.5 text-zinc-400 shrink-0" />
          <span>
            {habit.goalTotalQuestions > 0 && habit.goalDays > 0
              ? `Milestone: ${habit.goalTotalQuestions} ${unitPlural} in ${habit.goalDays}d (${habit.targetCount}/day)`
              : `Daily Target: ${habit.targetCount} ${unitSingular}(s)/day`}
          </span>
        </div>

        <div className="flex items-center gap-1.5">
          {habit.goalTotalQuestions > 0 && (
            <button
              type="button"
              onClick={async () => {
                await api.updateHabit(habit.id, {
                  goalSolvedTotal: habit.goalSolvedTotal + 1,
                });
                await onRefreshAll();
              }}
              className="px-2 py-1 rounded-md text-[11px] font-medium border border-stone-200 dark:border-zinc-700 hover:bg-white dark:hover:bg-zinc-800 cursor-pointer"
            >
              +1 ({habit.goalSolvedTotal}/{habit.goalTotalQuestions})
            </button>
          )}
          <button
            type="button"
            onClick={() => setEditing((v) => !v)}
            className="px-2.5 py-1 rounded-md text-[11px] font-medium border border-stone-200 dark:border-zinc-700 hover:bg-white dark:hover:bg-zinc-800 cursor-pointer"
          >
            {editing ? 'Close' : 'Goal & Planner'}
          </button>
        </div>
      </div>

      {habit.goalTotalQuestions > 0 && (
        <div className="space-y-1">
          <div className="flex justify-between text-[10px] text-zinc-500 dark:text-zinc-400">
            <span>
              Milestone: {habit.goalSolvedTotal} / {habit.goalTotalQuestions} {unitPlural}
            </span>
            <span>
              {Math.min(
                100,
                Math.round((habit.goalSolvedTotal / habit.goalTotalQuestions) * 100)
              )}
              %
            </span>
          </div>
          <div className="w-full h-1.5 rounded-full bg-stone-200/80 dark:bg-zinc-800 overflow-hidden">
            <div
              className={`h-full rounded-full ${progressBarClass} transition-[width] duration-300`}
              style={{
                width: `${Math.min(
                  100,
                  Math.round((habit.goalSolvedTotal / habit.goalTotalQuestions) * 100)
                )}%`,
              }}
            />
          </div>
        </div>
      )}

      {editing && (
        <form
          onSubmit={handleSave}
          className="pt-2.5 border-t border-stone-200/60 dark:border-zinc-800 space-y-2.5"
        >
          <div className="inline-flex rounded-lg bg-stone-200/70 dark:bg-zinc-800 p-0.5">
            <button
              type="button"
              onClick={() => setGoalMode('direct')}
              className={`px-2.5 py-1 rounded-md text-[11px] font-medium cursor-pointer ${
                goalMode === 'direct'
                  ? 'bg-white dark:bg-zinc-900 text-zinc-900 dark:text-zinc-100 shadow-2xs'
                  : 'text-zinc-500 dark:text-zinc-400'
              }`}
            >
              Daily Target
            </button>
            <button
              type="button"
              onClick={() => setGoalMode('milestone')}
              className={`px-2.5 py-1 rounded-md text-[11px] font-medium cursor-pointer ${
                goalMode === 'milestone'
                  ? 'bg-white dark:bg-zinc-900 text-zinc-900 dark:text-zinc-100 shadow-2xs'
                  : 'text-zinc-500 dark:text-zinc-400'
              }`}
            >
              Milestone Planner
            </button>
          </div>

          {goalMode === 'milestone' ? (
            <div className="flex flex-wrap items-end gap-2">
              <div>
                <label className="block text-[10px] font-medium text-zinc-500 dark:text-zinc-400 mb-1">
                  Total {unitPlural}
                </label>
                <input
                  type="number"
                  min={1}
                  max={2000}
                  required
                  value={totalGoal}
                  onChange={(e) => setTotalGoal(Number(e.target.value))}
                  className="w-24 px-2.5 py-1.5 rounded-lg border border-stone-200 dark:border-zinc-700 bg-white dark:bg-[#111113] text-xs"
                />
              </div>
              <div>
                <label className="block text-[10px] font-medium text-zinc-500 dark:text-zinc-400 mb-1">
                  Days
                </label>
                <input
                  type="number"
                  min={1}
                  max={1000}
                  required
                  value={totalDays}
                  onChange={(e) => setTotalDays(Number(e.target.value))}
                  className="w-20 px-2.5 py-1.5 rounded-lg border border-stone-200 dark:border-zinc-700 bg-white dark:bg-[#111113] text-xs"
                />
              </div>
              <div className="px-2.5 py-1.5 rounded-lg bg-amber-50 dark:bg-amber-500/10 text-amber-800 dark:text-amber-300 text-[11px] font-medium">
                {Math.max(1, Math.ceil(totalGoal / Math.max(1, totalDays)))}/day
              </div>
              <button
                type="submit"
                disabled={saving}
                className="px-3 py-1.5 rounded-lg text-[11px] font-semibold text-white cursor-pointer"
                style={{ backgroundColor: 'var(--accent-color)' }}
              >
                {saving ? 'Saving...' : 'Save'}
              </button>
            </div>
          ) : (
            <div className="flex flex-wrap items-end gap-2">
              <div>
                <label className="block text-[10px] font-medium text-zinc-500 dark:text-zinc-400 mb-1">
                  {unitPlural} per Day
                </label>
                <input
                  type="number"
                  min={1}
                  max={50}
                  required
                  value={directPerDay}
                  onChange={(e) => setDirectPerDay(Number(e.target.value))}
                  className="w-24 px-2.5 py-1.5 rounded-lg border border-stone-200 dark:border-zinc-700 bg-white dark:bg-[#111113] text-xs"
                />
              </div>
              <button
                type="submit"
                disabled={saving}
                className="px-3 py-1.5 rounded-lg text-[11px] font-semibold text-white cursor-pointer"
                style={{ backgroundColor: 'var(--accent-color)' }}
              >
                {saving ? 'Saving...' : 'Save Target'}
              </button>
            </div>
          )}
        </form>
      )}
    </div>
  );
}

interface CodingHabitsViewProps {
  habits: HabitDTO[];
  leetcodeUsername: string;
  githubUsername: string;
  habitWarningTime: string;
  onRefreshAll: () => Promise<void>;
  onOpenSettings: () => void;
  onFireNotification: (title: string, body: string) => void;
}

export function CodingHabitsView({
  habits,
  leetcodeUsername,
  githubUsername,
  habitWarningTime,
  onRefreshAll,
  onOpenSettings,
  onFireNotification,
}: CodingHabitsViewProps) {
  const [verifying, setVerifying] = useState(false);
  const [name, setName] = useState('');
  const [targetCount, setTargetCount] = useState(1);
  const [creating, setCreating] = useState(false);
  const [banner, setBanner] = useState<string | null>(null);
  const [analytics, setAnalytics] = useState<CodingAnalyticsDTO | null>(null);
  const [loadingAnalytics, setLoadingAnalytics] = useState(false);
  const [activeTab, setActiveTab] = useState<'overview' | 'leetcode' | 'github' | 'habits'>('overview');

  const loadAnalytics = async () => {
    setLoadingAnalytics(true);
    try {
      const data = await api.getCodingAnalytics();
      setAnalytics(data);
    } catch {
      // ignore transient error
    } finally {
      setLoadingAnalytics(false);
    }
  };

  useEffect(() => {
    loadAnalytics();
  }, [leetcodeUsername, githubUsername]);

  const leetcode = habits.find((h) => h.type === 'leetcode');
  const github = habits.find((h) => h.type === 'github');
  const customHabits = habits.filter((h) => h.type === 'custom');

  async function handleVerifyNow() {
    setVerifying(true);
    setBanner(null);
    try {
      const res = await api.verifyHabits();
      await Promise.all([onRefreshAll(), loadAnalytics()]);
      if (res.alarms.length > 0) {
        for (const a of res.alarms) {
          onFireNotification(a.title, a.body);
        }
        await api.ackAlarms(res.alarms.map((a) => a.id));
        setBanner(`Verified! ${res.alarms.length} warning alarm(s) triggered.`);
      } else {
        setBanner('Verified LeetCode & GitHub activity for today.');
      }
    } catch (err) {
      setBanner(err instanceof Error ? err.message : 'Verification failed');
    } finally {
      setVerifying(false);
    }
  }

  async function handleTestAlarm() {
    try {
      const { alarm } = await api.testHabitAlarm();
      onFireNotification(alarm.title, alarm.body);
      await api.ackAlarms([alarm.id]);
      setBanner(`Triggered native alarm: "${alarm.title}"`);
    } catch (err) {
      setBanner(err instanceof Error ? err.message : 'Alarm test failed');
    }
  }

  async function handleCreateCustom(e: FormEvent) {
    e.preventDefault();
    if (!name.trim() || creating) return;
    setCreating(true);
    try {
      await api.createHabit({
        name: name.trim(),
        targetCount,
        warningTime: habitWarningTime || '22:00',
        alarmEnabled: true,
      });
      setName('');
      setTargetCount(1);
      await onRefreshAll();
    } finally {
      setCreating(false);
    }
  }

  async function handleIncrement(h: HabitDTO) {
    await api.updateHabit(h.id, { currentCount: h.currentCount + 1 });
    await onRefreshAll();
  }

  async function handleToggleAlarm(h: HabitDTO) {
    await api.updateHabit(h.id, { alarmEnabled: !h.alarmEnabled });
    await onRefreshAll();
  }

  async function handleDelete(id: string) {
    await api.deleteHabit(id);
    await onRefreshAll();
  }

  const renderHabitStatusRow = (habit: HabitDTO, username: string) => {
    const met = habit.currentCount >= habit.targetCount;
    const warn = habit.lastStatus === 'warning';
    return (
      <div className="pt-1 flex items-center justify-between gap-2">
        <div className="flex items-center gap-1.5 text-xs font-medium">
          {met ? (
            <span className="inline-flex items-center gap-1 text-emerald-600 dark:text-emerald-400">
              <CheckCircle2 className="w-4 h-4" />
              Goal met ({habit.currentCount}/{habit.targetCount})
            </span>
          ) : warn ? (
            <span className="inline-flex items-center gap-1 text-rose-600 dark:text-rose-400">
              <AlertTriangle className="w-4 h-4" />
              Pre-{habit.warningTime} Alarm Active!
            </span>
          ) : (
            <span className="text-zinc-500 dark:text-zinc-400">
              Pending ({habit.currentCount}/{habit.targetCount}) · Alarm at {habit.warningTime}
            </span>
          )}
        </div>

        {!username && (
          <button
            onClick={onOpenSettings}
            className="inline-flex items-center gap-1 text-[11px] text-indigo-600 dark:text-indigo-400 hover:underline cursor-pointer"
          >
            <Settings className="w-3 h-3" />
            Configure
          </button>
        )}
      </div>
    );
  };

  return (
    <div className="flex-1 overflow-y-auto bg-[var(--bg-app)] p-4 sm:p-6">
      <div className="w-full max-w-6xl mx-auto space-y-5">
        {/* Header */}
        <div className="flex flex-wrap items-center justify-between gap-4 pb-3 border-b border-[var(--border-subtle)]">
          <div>
            <div className="flex items-center gap-2">
              <Terminal
                className="w-5 h-5"
                style={{ color: 'var(--accent-color)' }}
              />
              <h1 className="text-[20px] font-semibold tracking-tight text-[var(--text-primary)]">
                Coding &amp; Habits
              </h1>
            </div>
            <p className="text-[12.5px] text-[var(--text-muted)] mt-0.5">
              Live LeetCode &amp; GitHub verification with pre-{habitWarningTime} warning alarms.
            </p>
          </div>

          <div className="flex items-center gap-2">
            <button
              onClick={handleTestAlarm}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-[12px] font-medium border border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-secondary)] hover:bg-[var(--bg-elevated)] cursor-pointer"
            >
              <BellRing className="w-3.5 h-3.5 text-amber-500" />
              Test Native Alarm
            </button>
            <button
              onClick={handleVerifyNow}
              disabled={verifying}
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-md text-[12px] font-semibold text-white hover:opacity-90 disabled:opacity-50 cursor-pointer"
              style={{ backgroundColor: 'var(--accent-color)' }}
            >
              <RefreshCw
                className={`w-3.5 h-3.5 ${verifying ? 'animate-spin' : ''}`}
              />
              {verifying ? 'Verifying...' : 'Verify Now'}
            </button>
          </div>
        </div>

        {/* 4 Internal Views */}
        <div className="inline-flex flex-wrap rounded-md border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-0.5">
          {(
            [
              { id: 'overview', label: 'Overview' },
              { id: 'leetcode', label: 'LeetCode' },
              { id: 'github', label: 'GitHub' },
              { id: 'habits', label: 'Habits' },
            ] as const
          ).map((t) => {
            const active = activeTab === t.id;
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => setActiveTab(t.id)}
                className={`relative px-3 py-1 rounded text-[12.5px] font-medium cursor-pointer transition-colors ${
                  active
                    ? 'text-[var(--text-primary)]'
                    : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
                }`}
              >
                {active && (
                  <motion.span
                    layoutId="coding-tab-pill"
                    transition={MOTION_SPRING.snappy}
                    className="absolute inset-0 rounded bg-[var(--bg-elevated)]"
                  />
                )}
                <span className="relative z-10">{t.label}</span>
              </button>
            );
          })}
        </div>

        {/* Overview Compact Metrics */}
        {activeTab === 'overview' && (
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
            <div className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-3.5">
              <div className="text-[11px] font-medium text-[var(--text-muted)]">LeetCode Solved</div>
              <div className="text-[20px] font-semibold font-mono-num text-[var(--text-primary)] mt-1">
                {analytics?.leetcode ? analytics.leetcode.totalSolved : '—'}
              </div>
              <div className="text-[11px] text-[var(--text-muted)] mt-0.5">
                {leetcodeUsername ? `@${leetcodeUsername}` : 'Not configured'}
              </div>
            </div>
            <div className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-3.5">
              <div className="text-[11px] font-medium text-[var(--text-muted)]">GitHub (Last Year)</div>
              <div className="text-[20px] font-semibold font-mono-num text-[var(--text-primary)] mt-1">
                {analytics?.github ? analytics.github.totalContributions : '—'}
              </div>
              <div className="text-[11px] text-[var(--text-muted)] mt-0.5">
                {githubUsername ? `@${githubUsername}` : 'Not configured'}
              </div>
            </div>
            <div className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-3.5">
              <div className="text-[11px] font-medium text-[var(--text-muted)]">Current Streaks</div>
              <div className="text-[20px] font-semibold font-mono-num text-[var(--text-primary)] mt-1">
                {leetcode?.streak ?? 0}d / {github?.streak ?? 0}d
              </div>
              <div className="text-[11px] text-[var(--text-muted)] mt-0.5">LeetCode / GitHub</div>
            </div>
            <div className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-3.5">
              <div className="text-[11px] font-medium text-[var(--text-muted)]">Daily Goals Met</div>
              <div className="text-[20px] font-semibold font-mono-num text-[var(--text-primary)] mt-1">
                {habits.filter((h) => h.currentCount >= h.targetCount).length}/{habits.length}
              </div>
              <div className="text-[11px] text-[var(--text-muted)] mt-0.5">Today&apos;s habits</div>
            </div>
          </div>
        )}

        {banner && (
          <div className="px-4 py-2.5 rounded-xl text-xs font-medium bg-indigo-50 text-indigo-800 border border-indigo-200 dark:bg-indigo-500/10 dark:text-indigo-300 dark:border-indigo-500/20">
            {banner}
          </div>
        )}

        {/* Platform Columns: filtered by activeTab */}
        {(activeTab === 'overview' || activeTab === 'leetcode' || activeTab === 'github') && (
        <div className={`grid grid-cols-1 ${activeTab === 'overview' ? 'lg:grid-cols-2' : ''} gap-4 items-start`}>
          {/* Column 1: LeetCode */}
          {(activeTab === 'overview' || activeTab === 'leetcode') && (
          <div className="max-lg:rounded-lg max-lg:border max-lg:border-[var(--border-subtle)] max-lg:bg-[var(--bg-surface)] max-lg:overflow-hidden max-lg:divide-y max-lg:divide-[var(--border-subtle)] lg:space-y-4">
            {leetcode && (
              <div className="lg:rounded-2xl lg:border lg:border-stone-200 lg:dark:border-zinc-800 bg-[#FAF9F7] dark:bg-zinc-900/60 p-5 space-y-3">
                <div className="flex items-start justify-between gap-2">
                  <div className="flex items-center gap-2.5">
                    <div className="w-9 h-9 rounded-xl bg-white dark:bg-zinc-800 border border-stone-200 dark:border-zinc-700 flex items-center justify-center">
                      <Flame className="w-4 h-4 text-amber-500" />
                    </div>
                    <div>
                      <h3 className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">
                        LeetCode Daily
                      </h3>
                      <div className="text-[11px] text-zinc-500 dark:text-zinc-400">
                        {leetcodeUsername ? `@${leetcodeUsername}` : 'Username not set'}
                      </div>
                    </div>
                  </div>

                  <span className="px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-amber-50 text-amber-700 border border-amber-200 dark:bg-amber-500/10 dark:text-amber-300 dark:border-amber-500/20">
                    {leetcode.streak}d streak
                  </span>
                </div>

                <div className="text-xs text-zinc-600 dark:text-zinc-300">
                  {leetcode.lastDetails}
                </div>

                {renderHabitStatusRow(leetcode, leetcodeUsername)}

                <HabitGoalConfigurator
                  habit={leetcode}
                  title="LeetCode"
                  unitSingular="problem"
                  unitPlural="problems"
                  progressBarClass="bg-amber-500"
                  onRefreshAll={onRefreshAll}
                  onBanner={setBanner}
                />
              </div>
            )}

            <div className="lg:rounded-2xl lg:border lg:border-stone-200 lg:dark:border-zinc-800 bg-white dark:bg-zinc-900 p-5 space-y-4">
              <div className="flex items-center justify-between">
                <div>
                  <h2 className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">
                    LeetCode Progress & Heatmap
                  </h2>
                  <p className="text-xs text-zinc-500 dark:text-zinc-400">
                    {analytics?.leetcode
                      ? `@${analytics.leetcode.username} · ${analytics.leetcode.totalSolved} total solved`
                      : loadingAnalytics
                      ? 'Loading LeetCode stats…'
                      : 'Set your LeetCode username in Settings'}
                  </p>
                </div>
                {analytics?.leetcode && (
                  <span className="px-2.5 py-1 rounded-lg text-xs font-mono-num font-semibold bg-[#FAF9F7] dark:bg-zinc-800 border border-stone-200 dark:border-zinc-700">
                    {analytics.leetcode.totalSolved} Solved
                  </span>
                )}
              </div>

              {analytics?.leetcode ? (
                <>
                  <div className="grid grid-cols-3 gap-3">
                    {[
                      {
                        label: 'Easy',
                        solved: analytics.leetcode.easySolved,
                        total: analytics.leetcode.easyTotal,
                        barClass: 'bg-emerald-500',
                        textClass: 'text-emerald-600 dark:text-emerald-400',
                      },
                      {
                        label: 'Medium',
                        solved: analytics.leetcode.mediumSolved,
                        total: analytics.leetcode.mediumTotal,
                        barClass: 'bg-amber-500',
                        textClass: 'text-amber-600 dark:text-amber-400',
                      },
                      {
                        label: 'Hard',
                        solved: analytics.leetcode.hardSolved,
                        total: analytics.leetcode.hardTotal,
                        barClass: 'bg-rose-500',
                        textClass: 'text-rose-600 dark:text-rose-400',
                      },
                    ].map((d) => {
                      const pct = Math.min(
                        100,
                        Math.round((d.solved / Math.max(1, d.total)) * 100)
                      );
                      return (
                        <div
                          key={d.label}
                          className="p-2.5 rounded-xl bg-[#FAF9F7] dark:bg-zinc-950/60 border border-stone-200/80 dark:border-zinc-800 space-y-1.5"
                        >
                          <div className="flex items-center justify-between text-[11px]">
                            <span className={`font-semibold ${d.textClass}`}>
                              {d.label}
                            </span>
                            <span className="font-mono-num text-zinc-700 dark:text-zinc-300 font-medium">
                              {d.solved}
                              <span className="text-zinc-400">/{d.total}</span>
                            </span>
                          </div>
                          <div className="w-full h-1.5 rounded-full bg-stone-200 dark:bg-zinc-800 overflow-hidden">
                            <div
                              className={`h-full rounded-full ${d.barClass}`}
                              style={{ width: `${pct}%` }}
                            />
                          </div>
                        </div>
                      );
                    })}
                  </div>

                  <div className="pt-1">
                    <div className="text-[11px] font-medium text-zinc-500 dark:text-zinc-400 mb-2">
                      Submission Heatmap (Last 6 Months)
                    </div>
                    <ContributionHeatmap
                      days={analytics.leetcode.heatmap}
                      unitLabel="submissions"
                    />
                  </div>
                </>
              ) : (
                <div className="py-8 text-center text-xs text-zinc-400">
                  Configure your LeetCode username in Settings to view your submission heatmap.
                </div>
              )}
            </div>
          </div>
          )}

          {/* Column 2: GitHub */}
          {(activeTab === 'overview' || activeTab === 'github') && (
          <div className="max-lg:rounded-lg max-lg:border max-lg:border-[var(--border-subtle)] max-lg:bg-[var(--bg-surface)] max-lg:overflow-hidden max-lg:divide-y max-lg:divide-[var(--border-subtle)] lg:space-y-4">
            {github && (
              <div className="lg:rounded-2xl lg:border lg:border-stone-200 lg:dark:border-zinc-800 bg-[#FAF9F7] dark:bg-zinc-900/60 p-5 space-y-3">
                <div className="flex items-start justify-between gap-2">
                  <div className="flex items-center gap-2.5">
                    <div className="w-9 h-9 rounded-xl bg-white dark:bg-zinc-800 border border-stone-200 dark:border-zinc-700 flex items-center justify-center">
                      <GitBranch className="w-4 h-4 text-emerald-500" />
                    </div>
                    <div>
                      <h3 className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">
                        GitHub Daily Commits
                      </h3>
                      <div className="text-[11px] text-zinc-500 dark:text-zinc-400">
                        {githubUsername ? `@${githubUsername}` : 'Username not set'}
                      </div>
                    </div>
                  </div>

                  <span className="px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-amber-50 text-amber-700 border border-amber-200 dark:bg-amber-500/10 dark:text-amber-300 dark:border-amber-500/20">
                    {github.streak}d streak
                  </span>
                </div>

                <div className="text-xs text-zinc-600 dark:text-zinc-300">
                  {github.lastDetails}
                </div>

                {renderHabitStatusRow(github, githubUsername)}

                <HabitGoalConfigurator
                  habit={github}
                  title="GitHub"
                  unitSingular="contribution"
                  unitPlural="contributions"
                  progressBarClass="bg-emerald-500"
                  onRefreshAll={onRefreshAll}
                  onBanner={setBanner}
                />
              </div>
            )}

            <div className="lg:rounded-2xl lg:border lg:border-stone-200 lg:dark:border-zinc-800 bg-white dark:bg-zinc-900 p-5 space-y-4">
              <div className="flex items-center justify-between">
                <div>
                  <h2 className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">
                    GitHub Contribution Heatmap
                  </h2>
                  <p className="text-xs text-zinc-500 dark:text-zinc-400">
                    {analytics?.github
                      ? `@${analytics.github.username} · ${analytics.github.totalContributions} contributions (last year)`
                      : loadingAnalytics
                      ? 'Loading GitHub contributions…'
                      : 'Set your GitHub username in Settings'}
                  </p>
                </div>
                {analytics?.github && (
                  <span className="px-2.5 py-1 rounded-lg text-xs font-mono-num font-semibold bg-emerald-50 text-emerald-700 border border-emerald-200/80 dark:bg-emerald-500/10 dark:text-emerald-300 dark:border-emerald-500/20">
                    {analytics.github.totalContributions} Total
                  </span>
                )}
              </div>

              {analytics?.github ? (
                <div className="pt-2">
                  <div className="text-[11px] font-medium text-zinc-500 dark:text-zinc-400 mb-2">
                    Daily Activity (Last 6 Months)
                  </div>
                  <ContributionHeatmap
                    days={analytics.github.heatmap}
                    unitLabel="contributions"
                  />
                </div>
              ) : (
                <div className="py-10 text-center text-xs text-zinc-400">
                  Configure your GitHub username in Settings to view your green contribution graph.
                </div>
              )}
            </div>
          </div>
          )}
        </div>
        )}

        {/* Custom Daily Goals — Add form + Dedicated Card & Heatmap per Custom Goal */}
        {(activeTab === 'overview' || activeTab === 'habits') && (
        <div className="space-y-4">
          <div className="rounded-2xl border border-stone-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 p-5 space-y-3">
            <div>
              <h2 className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">
                Custom Daily Goals
              </h2>
              <p className="text-xs text-zinc-500 dark:text-zinc-400">
                Track additional coding, reading, or interview prep habits with dedicated streak cards and heatmaps.
              </p>
            </div>

            <form onSubmit={handleCreateCustom} className="flex flex-wrap gap-2">
              <label htmlFor="habit-custom-name" className="sr-only">
                Custom goal name
              </label>
              <input
                id="habit-custom-name"
                type="text"
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="e.g., Solve 2 System Design case studies"
                className="flex-1 min-w-[220px] px-3 py-2 rounded-lg border border-stone-200 dark:border-zinc-700 bg-[#FAF9F7] dark:bg-[#111113] text-xs"
              />
              <input
                type="number"
                min={1}
                max={20}
                value={targetCount}
                onChange={(e) => setTargetCount(Number(e.target.value))}
                className="w-20 px-2.5 py-2 rounded-lg border border-stone-200 dark:border-zinc-700 bg-[#FAF9F7] dark:bg-[#111113] text-xs"
                title="Daily target count"
              />
              <button
                type="submit"
                disabled={creating}
                className="inline-flex items-center gap-1 px-3.5 py-2 rounded-lg text-xs font-semibold text-white cursor-pointer"
                style={{ backgroundColor: 'var(--accent-color)' }}
              >
                <Plus className="w-3.5 h-3.5" />
                Add Goal
              </button>
            </form>
          </div>

          {customHabits.length > 0 && (
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
              {customHabits.map((h) => {
                const met = h.currentCount >= h.targetCount;
                const customDays = buildCustomHeatmapDays(h);
                return (
                  <div
                    key={h.id}
                    className="rounded-2xl border border-stone-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 overflow-hidden divide-y divide-stone-200/80 dark:divide-zinc-800"
                  >
                    <div className="p-5 bg-[#FAF9F7] dark:bg-zinc-900/60 space-y-3">
                      <div className="flex items-start justify-between gap-2">
                        <div className="flex items-center gap-2.5 min-w-0">
                          <div className="w-9 h-9 rounded-xl bg-white dark:bg-zinc-800 border border-stone-200 dark:border-zinc-700 flex items-center justify-center shrink-0">
                            <Target className="w-4 h-4 text-indigo-500" />
                          </div>
                          <div className="min-w-0">
                            <h3 className="text-sm font-semibold text-zinc-900 dark:text-zinc-100 truncate">
                              {h.name}
                            </h3>
                            <div className="text-[11px] text-zinc-500 dark:text-zinc-400">
                              Daily Target: {h.targetCount} · Alarm at {h.warningTime}
                            </div>
                          </div>
                        </div>

                        <span className="px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-amber-50 text-amber-700 border border-amber-200 dark:bg-amber-500/10 dark:text-amber-300 dark:border-amber-500/20 shrink-0">
                          {h.streak}d streak
                        </span>
                      </div>

                      <div className="flex items-center justify-between gap-2 pt-1">
                        <div className="text-xs font-medium">
                          {met ? (
                            <span className="inline-flex items-center gap-1 text-emerald-600 dark:text-emerald-400">
                              <CheckCircle2 className="w-4 h-4" />
                              Goal met ({h.currentCount}/{h.targetCount})
                            </span>
                          ) : (
                            <span className="text-zinc-500 dark:text-zinc-400">
                              Progress: {h.currentCount}/{h.targetCount}
                            </span>
                          )}
                        </div>

                        <div className="flex items-center gap-1.5 shrink-0">
                          <button
                            onClick={() => handleIncrement(h)}
                            className={`px-2.5 py-1 rounded-md text-xs font-medium cursor-pointer ${
                              met
                                ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-500/10 dark:text-emerald-300'
                                : 'border border-stone-200 dark:border-zinc-700 bg-white dark:bg-zinc-950 hover:bg-stone-50 dark:hover:bg-zinc-800'
                            }`}
                          >
                            {met ? 'Met ✓ (+1)' : '+1 Done'}
                          </button>
                          <button
                            onClick={() => handleToggleAlarm(h)}
                            className={`p-1.5 rounded-md border text-xs cursor-pointer ${
                              h.alarmEnabled
                                ? 'border-amber-200 text-amber-600 bg-amber-50 dark:bg-amber-500/10 dark:border-amber-500/20'
                                : 'border-stone-200 text-zinc-400 dark:border-zinc-700'
                            }`}
                            title={h.alarmEnabled ? 'Alarm enabled' : 'Alarm muted'}
                          >
                            <BellRing className="w-3.5 h-3.5" />
                          </button>
                          <button
                            onClick={() => handleDelete(h.id)}
                            className="p-1.5 rounded-md text-zinc-400 hover:text-rose-600 cursor-pointer"
                            title="Delete goal"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>
                    </div>

                    <div className="p-5 space-y-2">
                      <div className="text-[11px] font-medium text-zinc-500 dark:text-zinc-400">
                        Activity Heatmap (Last 6 Months)
                      </div>
                      <ContributionHeatmap days={customDays} unitLabel="completions" />
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
        )}
      </div>
    </div>
  );
}
