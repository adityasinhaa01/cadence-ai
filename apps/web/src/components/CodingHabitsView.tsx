import { useState, useEffect, FormEvent } from 'react';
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
  // Group flat days into columns of 7 days (weeks)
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
  const [editingLcGoal, setEditingLcGoal] = useState(false);
  const [goalMode, setGoalMode] = useState<'milestone' | 'direct'>(
    leetcode && leetcode.goalTotalQuestions > 0 ? 'milestone' : 'milestone'
  );
  const [totalQs, setTotalQs] = useState(leetcode?.goalTotalQuestions || 150);
  const [totalDays, setTotalDays] = useState(leetcode?.goalDays || 45);
  const [directPerDay, setDirectPerDay] = useState(leetcode?.targetCount || 2);
  const [savingGoal, setSavingGoal] = useState(false);

  async function handleSaveLcGoal(e: FormEvent) {
    e.preventDefault();
    if (!leetcode || savingGoal) return;
    setSavingGoal(true);
    setBanner(null);
    try {
      if (goalMode === 'milestone') {
        const daily = Math.min(50, Math.max(1, Math.ceil(totalQs / Math.max(1, totalDays))));
        await api.updateHabit(leetcode.id, {
          goalTotalQuestions: totalQs,
          goalDays: totalDays,
          targetCount: daily,
        });
        setBanner(
          `LeetCode milestone saved: ${totalQs} questions in ${totalDays} days → ${daily} problem(s)/day.`
        );
      } else {
        await api.updateHabit(leetcode.id, {
          goalTotalQuestions: 0,
          goalDays: 0,
          targetCount: directPerDay,
        });
        setBanner(`LeetCode daily target updated to ${directPerDay} problem(s)/day.`);
      }
      setEditingLcGoal(false);
      await onRefreshAll();
    } finally {
      setSavingGoal(false);
    }
  }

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

  const github = habits.find((h) => h.type === 'github');
  const customHabits = habits.filter((h) => h.type === 'custom');

  return (
    <div className="flex-1 overflow-y-auto bg-white dark:bg-[#111113] p-4 sm:p-6 lg:p-8">
      <div className="w-full space-y-6">
        {/* Header */}
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <div className="flex items-center gap-2">
              <Terminal
                className="w-5 h-5"
                style={{ color: 'var(--accent-color)' }}
              />
              <h1 className="text-lg font-semibold text-zinc-900 dark:text-zinc-100">
                Verified Coding & Habit Alarms
              </h1>
            </div>
            <p className="text-xs text-zinc-500 dark:text-zinc-400 mt-0.5">
              Live LeetCode & GitHub verification with pre-{habitWarningTime} native desktop warning alarms.
            </p>
          </div>

          <div className="flex items-center gap-2">
            <button
              onClick={handleTestAlarm}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium border border-stone-200 dark:border-zinc-800 hover:bg-[#FAF9F7] dark:hover:bg-stone-900 cursor-pointer"
            >
              <BellRing className="w-3.5 h-3.5 text-amber-500" />
              Test Native Alarm
            </button>
            <button
              onClick={handleVerifyNow}
              disabled={verifying}
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg text-xs font-semibold text-white shadow-xs hover:opacity-90 disabled:opacity-50 cursor-pointer"
              style={{ backgroundColor: 'var(--accent-color)' }}
            >
              <RefreshCw
                className={`w-3.5 h-3.5 ${verifying ? 'animate-spin' : ''}`}
              />
              {verifying ? 'Verifying...' : 'Verify Now'}
            </button>
          </div>
        </div>

        {banner && (
          <div className="px-4 py-2.5 rounded-xl text-xs font-medium bg-indigo-50 text-indigo-800 border border-indigo-200 dark:bg-indigo-500/10 dark:text-indigo-300 dark:border-indigo-500/20">
            {banner}
          </div>
        )}

        {/* LeetCode & GitHub Cards */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {[
            {
              habit: leetcode,
              label: 'LeetCode Daily',
              username: leetcodeUsername,
              icon: Flame,
              iconColor: 'text-amber-500',
            },
            {
              habit: github,
              label: 'GitHub Daily Commits',
              username: githubUsername,
              icon: GitBranch,
              iconColor: 'text-emerald-500',
            },
          ].map(({ habit, label, username, icon: Icon, iconColor }) => {
            if (!habit) return null;
            const met = habit.currentCount >= habit.targetCount;
            const warn = habit.lastStatus === 'warning';

            return (
              <div
                key={habit.id}
                className="rounded-2xl border border-stone-200 dark:border-zinc-800 bg-[#FAF9F7] dark:bg-zinc-900/60 p-5 space-y-3"
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="flex items-center gap-2.5">
                    <div className="w-9 h-9 rounded-xl bg-white dark:bg-zinc-800 border border-stone-200 dark:border-zinc-700 flex items-center justify-center">
                      <Icon className={`w-4 h-4 ${iconColor}`} />
                    </div>
                    <div>
                      <h3 className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">
                        {label}
                      </h3>
                      <div className="text-[11px] text-zinc-500 dark:text-zinc-400">
                        {username ? `@${username}` : 'Username not set'}
                      </div>
                    </div>
                  </div>

                  <span className="px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-amber-50 text-amber-700 border border-amber-200 dark:bg-amber-500/10 dark:text-amber-300 dark:border-amber-500/20">
                    {habit.streak}d streak
                  </span>
                </div>

                <div className="text-xs text-zinc-600 dark:text-zinc-300">
                  {habit.lastDetails}
                </div>

                <div className="pt-1 flex items-center justify-between">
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
              </div>
            );
          })}
        </div>

        {/* LeetCode Difficulty Breakdown & Heatmaps */}
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          {/* LeetCode Complete Graph */}
          <div className="rounded-2xl border border-stone-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 p-5 space-y-4">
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

            {analytics?.leetcode && (
              <>
                {/* Easy / Medium / Hard Bars */}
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

                {/* Submission Heatmap */}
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
            )}
          </div>

          {/* GitHub Contribution Heatmap */}
          <div className="rounded-2xl border border-stone-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 p-5 space-y-4">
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

        {/* LeetCode Goal / Milestone Planner */}
        {leetcode && (
          <div className="rounded-2xl border border-stone-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2">
                <Target className="w-4 h-4 text-amber-500" />
                <div>
                  <h2 className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">
                    LeetCode Goal & Milestone Planner
                  </h2>
                  <p className="text-xs text-zinc-500 dark:text-zinc-400">
                    {leetcode.goalTotalQuestions > 0 && leetcode.goalDays > 0
                      ? `Milestone: ${leetcode.goalTotalQuestions} problems in ${leetcode.goalDays} days (${leetcode.targetCount}/day avg)`
                      : `Daily Target: ${leetcode.targetCount} problem(s)/day`}
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-2">
                {leetcode.goalTotalQuestions > 0 && (
                  <button
                    type="button"
                    onClick={async () => {
                      await api.updateHabit(leetcode.id, {
                        goalSolvedTotal: leetcode.goalSolvedTotal + 1,
                      });
                      await onRefreshAll();
                    }}
                    className="px-2.5 py-1.5 rounded-lg text-xs font-medium border border-stone-200 dark:border-zinc-700 hover:bg-[#FAF9F7] dark:hover:bg-stone-800 cursor-pointer"
                  >
                    +1 Milestone Progress ({leetcode.goalSolvedTotal}/{leetcode.goalTotalQuestions})
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setEditingLcGoal((v) => !v)}
                  className="px-3 py-1.5 rounded-lg text-xs font-medium border border-stone-200 dark:border-zinc-700 hover:bg-[#FAF9F7] dark:hover:bg-stone-800 cursor-pointer"
                >
                  {editingLcGoal ? 'Close' : 'Configure Goal'}
                </button>
              </div>
            </div>

            {leetcode.goalTotalQuestions > 0 && (
              <div className="space-y-1">
                <div className="flex justify-between text-[11px] text-zinc-500 dark:text-zinc-400">
                  <span>
                    Milestone Progress: {leetcode.goalSolvedTotal} /{' '}
                    {leetcode.goalTotalQuestions} solved
                  </span>
                  <span>
                    {Math.min(
                      100,
                      Math.round(
                        (leetcode.goalSolvedTotal / leetcode.goalTotalQuestions) *
                          100
                      )
                    )}
                    %
                  </span>
                </div>
                <div className="w-full h-1.5 rounded-full bg-stone-100 dark:bg-zinc-800 overflow-hidden">
                  <div
                    className="h-full rounded-full bg-amber-500 transition-[width] duration-300"
                    style={{
                      width: `${Math.min(
                        100,
                        Math.round(
                          (leetcode.goalSolvedTotal /
                            leetcode.goalTotalQuestions) *
                            100
                        )
                      )}%`,
                    }}
                  />
                </div>
              </div>
            )}

            {editingLcGoal && (
              <form
                onSubmit={handleSaveLcGoal}
                className="pt-3 border-t border-stone-100 dark:border-zinc-800 space-y-3"
              >
                <div className="inline-flex rounded-lg bg-stone-100 dark:bg-zinc-800 p-1">
                  <button
                    type="button"
                    onClick={() => setGoalMode('milestone')}
                    className={`px-3 py-1 rounded-md text-xs font-medium cursor-pointer ${
                      goalMode === 'milestone'
                        ? 'bg-white dark:bg-zinc-900 text-zinc-900 dark:text-zinc-100 shadow-2xs'
                        : 'text-zinc-500 dark:text-zinc-400'
                    }`}
                  >
                    Milestone (Questions ÷ Days)
                  </button>
                  <button
                    type="button"
                    onClick={() => setGoalMode('direct')}
                    className={`px-3 py-1 rounded-md text-xs font-medium cursor-pointer ${
                      goalMode === 'direct'
                        ? 'bg-white dark:bg-zinc-900 text-zinc-900 dark:text-zinc-100 shadow-2xs'
                        : 'text-zinc-500 dark:text-zinc-400'
                    }`}
                  >
                    Direct Problems / Day
                  </button>
                </div>

                {goalMode === 'milestone' ? (
                  <div className="flex flex-wrap items-end gap-3">
                    <div>
                      <label className="block text-[11px] font-medium text-zinc-600 dark:text-zinc-400 mb-1">
                        Total Questions to Solve
                      </label>
                      <input
                        type="number"
                        min={1}
                        max={2000}
                        required
                        value={totalQs}
                        onChange={(e) => setTotalQs(Number(e.target.value))}
                        className="w-36 px-3 py-1.5 rounded-lg border border-stone-200 dark:border-zinc-700 bg-[#FAF9F7] dark:bg-[#111113] text-xs"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-medium text-zinc-600 dark:text-zinc-400 mb-1">
                        Days in Hand
                      </label>
                      <input
                        type="number"
                        min={1}
                        max={1000}
                        required
                        value={totalDays}
                        onChange={(e) => setTotalDays(Number(e.target.value))}
                        className="w-32 px-3 py-1.5 rounded-lg border border-stone-200 dark:border-zinc-700 bg-[#FAF9F7] dark:bg-[#111113] text-xs"
                      />
                    </div>
                    <div className="px-3 py-1.5 rounded-lg bg-amber-50 dark:bg-amber-500/10 text-amber-800 dark:text-amber-300 text-xs font-medium">
                      Avg:{' '}
                      {Math.max(
                        1,
                        Math.ceil(totalQs / Math.max(1, totalDays))
                      )}{' '}
                      problems / day
                    </div>
                    <button
                      type="submit"
                      disabled={savingGoal}
                      className="px-4 py-1.5 rounded-lg text-xs font-semibold text-white cursor-pointer"
                      style={{ backgroundColor: 'var(--accent-color)' }}
                    >
                      {savingGoal ? 'Saving...' : 'Save Milestone'}
                    </button>
                  </div>
                ) : (
                  <div className="flex flex-wrap items-end gap-3">
                    <div>
                      <label className="block text-[11px] font-medium text-zinc-600 dark:text-zinc-400 mb-1">
                        Problems per Day
                      </label>
                      <input
                        type="number"
                        min={1}
                        max={50}
                        required
                        value={directPerDay}
                        onChange={(e) =>
                          setDirectPerDay(Number(e.target.value))
                        }
                        className="w-32 px-3 py-1.5 rounded-lg border border-stone-200 dark:border-zinc-700 bg-[#FAF9F7] dark:bg-[#111113] text-xs"
                      />
                    </div>
                    <button
                      type="submit"
                      disabled={savingGoal}
                      className="px-4 py-1.5 rounded-lg text-xs font-semibold text-white cursor-pointer"
                      style={{ backgroundColor: 'var(--accent-color)' }}
                    >
                      {savingGoal ? 'Saving...' : 'Save Daily Target'}
                    </button>
                  </div>
                )}
              </form>
            )}
          </div>
        )}

        {/* Custom Daily Goals */}
        <div className="rounded-2xl border border-stone-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">
                Custom Daily Goals
              </h2>
              <p className="text-xs text-zinc-500 dark:text-zinc-400">
                Track additional coding, reading, or interview prep habits with pre-{habitWarningTime} alarms.
              </p>
            </div>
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

          {customHabits.length === 0 ? (
            <p className="text-xs text-zinc-400 py-2">
              No custom goals yet. Add one above!
            </p>
          ) : (
            <div className="space-y-2">
              {customHabits.map((h) => {
                const met = h.currentCount >= h.targetCount;
                return (
                  <div
                    key={h.id}
                    className="px-3.5 py-2.5 rounded-xl border border-stone-200/80 dark:border-zinc-800 flex items-center justify-between gap-3"
                  >
                    <div className="min-w-0">
                      <div className="text-xs font-semibold text-zinc-800 dark:text-zinc-100 truncate">
                        {h.name}
                      </div>
                      <div className="text-[11px] text-zinc-500 dark:text-zinc-400">
                        Progress: {h.currentCount}/{h.targetCount} · Streak: {h.streak}d
                      </div>
                    </div>

                    <div className="flex items-center gap-2 shrink-0">
                      <button
                        onClick={() => handleIncrement(h)}
                        className={`px-2.5 py-1 rounded-md text-xs font-medium cursor-pointer ${
                          met
                            ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-500/10 dark:text-emerald-300'
                            : 'border border-stone-200 dark:border-zinc-700 hover:bg-[#FAF9F7] dark:hover:bg-stone-800'
                        }`}
                      >
                        {met ? 'Met ✓' : '+1 Done'}
                      </button>
                      <button
                        onClick={() => handleToggleAlarm(h)}
                        className={`p-1.5 rounded-md border text-xs cursor-pointer ${
                          h.alarmEnabled
                            ? 'border-amber-200 text-amber-600 bg-amber-50 dark:bg-amber-500/10 dark:border-amber-500/20'
                            : 'border-stone-200 text-zinc-400 dark:border-zinc-700'
                        }`}
                        title={
                          h.alarmEnabled ? 'Alarm enabled' : 'Alarm muted'
                        }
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
                );
              })}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
