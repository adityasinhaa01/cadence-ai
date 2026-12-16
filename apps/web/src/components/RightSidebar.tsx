import {
  X,
  BellRing,
  GraduationCap,
  Briefcase,
  Search,
  CheckCircle2,
  PanelRightOpen,
} from 'lucide-react';
import type {
  ApplicationDTO,
  CalendarEventDTO,
  ExamPlanDTO,
  HabitDTO,
  ScrapedJobDTO,
} from '@cadence/shared';
import { isSameDay, formatTimeShort } from '../lib/dateUtils';
import type { ActiveModule } from './LeftSidebar';

interface RightSidebarProps {
  collapsed: boolean;
  onToggleCollapse: () => void;
  events: CalendarEventDTO[];
  examPlans: ExamPlanDTO[];
  habits: HabitDTO[];
  applications: ApplicationDTO[];
  jobs: ScrapedJobDTO[];
  onRebalanceExam: (planId: string) => Promise<void>;
  onSaveJobToCrm: (jobId: string) => Promise<void>;
  onScheduleJobApply: (jobId: string) => Promise<void>;
  onNavigateModule: (m: ActiveModule) => void;
}

export function RightSidebar({
  collapsed,
  onToggleCollapse,
  events,
  examPlans,
  habits,
  applications,
  jobs,
  onRebalanceExam,
  onSaveJobToCrm,
  onScheduleJobApply,
  onNavigateModule,
}: RightSidebarProps) {
  if (collapsed) {
    return (
      <aside className="w-10 shrink-0 border-l border-slate-200 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-950 flex flex-col items-center py-3">
        <button
          onClick={onToggleCollapse}
          className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-200/70 dark:hover:bg-slate-800 cursor-pointer"
          title="Show Today & Module Insights"
        >
          <PanelRightOpen className="w-4 h-4" />
        </button>
      </aside>
    );
  }

  const today = new Date();
  const todayEvents = events
    .filter((e) => isSameDay(new Date(e.startTime), today))
    .sort((a, b) => a.startTime.localeCompare(b.startTime));

  return (
    <aside className="w-76 shrink-0 border-l border-slate-200 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-950 flex flex-col overflow-y-auto">
      {/* Header */}
      <div className="px-4 py-3 flex items-start justify-between border-b border-slate-200/70 dark:border-slate-800/70">
        <div>
          <h2 className="text-[13px] font-semibold text-slate-900 dark:text-slate-100">
            Today & Module Insights
          </h2>
          <p className="text-[11px] text-slate-400 dark:text-slate-500">
            {today.toLocaleDateString('en-US', {
              weekday: 'long',
              month: 'short',
              day: 'numeric',
            })}
          </p>
        </div>
        <button
          onClick={onToggleCollapse}
          className="p-1 rounded-md text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-200/60 dark:hover:bg-slate-800 cursor-pointer"
          title="Collapse panel"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      <div className="p-3 space-y-3">
        {/* Today's Agenda */}
        <div className="rounded-xl border border-slate-200/90 dark:border-slate-800 bg-white dark:bg-slate-900 p-3 shadow-2xs">
          <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-400 dark:text-slate-500 mb-2">
            Today&apos;s Schedule ({todayEvents.length})
          </div>
          {todayEvents.length === 0 ? (
            <p className="text-xs text-slate-500 dark:text-slate-400">
              No events scheduled today. Use Quick Add above to block time.
            </p>
          ) : (
            <ul className="space-y-1.5">
              {todayEvents.slice(0, 4).map((e) => (
                <li
                  key={e.id}
                  className="text-xs flex items-center justify-between gap-2 text-slate-700 dark:text-slate-300"
                >
                  <span className="truncate font-medium">{e.title}</span>
                  <span className="text-[11px] text-slate-400 shrink-0">
                    {formatTimeShort(e.startTime)}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </div>

        {/* Habit Alarms Card */}
        <div className="rounded-xl border border-slate-200/90 dark:border-slate-800 bg-white dark:bg-slate-900 p-3 shadow-2xs space-y-2">
          <div className="flex items-center justify-between">
            <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
              <BellRing className="w-3.5 h-3.5 text-amber-500" />
              Habit Alarms
            </span>
            <button
              onClick={() => onNavigateModule('habit_alarm')}
              className="text-[11px] text-indigo-600 dark:text-indigo-400 hover:underline cursor-pointer"
            >
              Open
            </button>
          </div>
          {(() => {
            const lc = habits.find((h) => h.type === 'leetcode');
            const gh = habits.find((h) => h.type === 'github');
            const anyWarning = habits.some((h) => h.lastStatus === 'warning');
            const allMet =
              habits.length > 0 &&
              habits.every((h) => h.currentCount >= h.targetCount);
            return (
              <div className="text-xs space-y-1 text-slate-600 dark:text-slate-300">
                <div>
                  <span className="font-semibold text-slate-800 dark:text-slate-100">
                    LeetCode:
                  </span>{' '}
                  {lc ? `${lc.currentCount}/${lc.targetCount} (${lc.streak}d)` : '—'}
                </div>
                <div>
                  <span className="font-semibold text-slate-800 dark:text-slate-100">
                    GitHub:
                  </span>{' '}
                  {gh ? `${gh.currentCount}/${gh.targetCount} (${gh.streak}d)` : '—'}
                </div>
                <div
                  className={`pt-1 flex items-center gap-1 font-medium ${
                    allMet
                      ? 'text-emerald-600 dark:text-emerald-400'
                      : anyWarning
                      ? 'text-rose-600 dark:text-rose-400'
                      : 'text-amber-600 dark:text-amber-400'
                  }`}
                >
                  <CheckCircle2 className="w-3.5 h-3.5" />
                  <span>
                    {allMet
                      ? 'Safe (Goals met)'
                      : anyWarning
                      ? 'Warning: Alarm Active!'
                      : 'Pending (Pre-10 PM check)'}
                  </span>
                </div>
              </div>
            );
          })()}
        </div>

        {/* AI Exam Planner Card */}
        <div className="rounded-xl border border-slate-200/90 dark:border-slate-800 bg-white dark:bg-slate-900 p-3 shadow-2xs space-y-2">
          <div className="flex items-center justify-between">
            <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
              <GraduationCap className="w-3.5 h-3.5 text-blue-500" />
              AI Exam Planner
            </span>
            <button
              onClick={() => onNavigateModule('exam_planner')}
              className="text-[11px] text-indigo-600 dark:text-indigo-400 hover:underline cursor-pointer"
            >
              Open
            </button>
          </div>
          {examPlans.length === 0 ? (
            <div className="text-xs text-slate-500 dark:text-slate-400">
              No active exam plan.{' '}
              <button
                onClick={() => onNavigateModule('exam_planner')}
                className="text-indigo-600 dark:text-indigo-400 hover:underline cursor-pointer"
              >
                Create one
              </button>
            </div>
          ) : (
            (() => {
              const plan = examPlans[0];
              const done = plan.topics.filter((t) => t.status === 'completed').length;
              const total = plan.topics.length;
              const pct = total > 0 ? Math.round((done / total) * 100) : 0;
              return (
                <div className="text-xs space-y-1.5 text-slate-600 dark:text-slate-300">
                  <div className="font-semibold text-slate-800 dark:text-slate-100">
                    {plan.subject} ({plan.examDate})
                  </div>
                  <div className="text-slate-500 dark:text-slate-400">
                    {done} / {total} topics mastered
                  </div>
                  <div className="w-full h-1.5 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                    <div
                      className="h-full rounded-full bg-blue-500 transition-all"
                      style={{ width: `${pct}%` }}
                    />
                  </div>
                  <button
                    onClick={() => onRebalanceExam(plan.id)}
                    className="mt-1 px-2.5 py-1 rounded-md text-[11px] font-medium border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
                  >
                    Rebalance Plan
                  </button>
                </div>
              );
            })()
          )}
        </div>

        {/* Internship CRM Card */}
        <div className="rounded-xl border border-slate-200/90 dark:border-slate-800 bg-white dark:bg-slate-900 p-3 shadow-2xs space-y-1.5">
          <div className="flex items-center justify-between">
            <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
              <Briefcase className="w-3.5 h-3.5 text-indigo-500" />
              Internship CRM
            </span>
            <button
              onClick={() => onNavigateModule('crm')}
              className="text-[11px] text-indigo-600 dark:text-indigo-400 hover:underline cursor-pointer"
            >
              Open
            </button>
          </div>
          <div className="text-xs text-slate-600 dark:text-slate-300">
            Saved ({applications.filter((a) => a.stage === 'saved').length}) →
            Applied ({applications.filter((a) => a.stage === 'applied').length}) →
            OA ({applications.filter((a) => a.stage === 'oa_test').length}) →
            Interview (
            {applications.filter((a) => a.stage === 'interview').length})
          </div>
        </div>

        {/* Job Scraper Card */}
        <div className="rounded-xl border border-slate-200/90 dark:border-slate-800 bg-white dark:bg-slate-900 p-3 shadow-2xs space-y-2">
          <div className="flex items-center justify-between">
            <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
              <Search className="w-3.5 h-3.5 text-amber-500" />
              Job Scraper (New)
            </span>
            <button
              onClick={() => onNavigateModule('scraper')}
              className="text-[11px] text-indigo-600 dark:text-indigo-400 hover:underline cursor-pointer"
            >
              Open
            </button>
          </div>
          {jobs.length === 0 ? (
            <div className="text-xs text-slate-500">No jobs scraped yet.</div>
          ) : (
            <div className="space-y-2">
              {jobs.slice(0, 2).map((job) => (
                <div key={job.id} className="text-xs space-y-1">
                  <div className="font-semibold text-slate-800 dark:text-slate-100 truncate">
                    {job.role} @ {job.company}
                  </div>
                  <div className="text-[11px] text-slate-500 dark:text-slate-400">
                    {job.location} · Match: {job.matchScore}%
                  </div>
                  <div className="flex items-center gap-1.5 pt-0.5">
                    <button
                      onClick={() => onSaveJobToCrm(job.id)}
                      disabled={job.savedToCrm}
                      className="px-2 py-0.5 rounded text-[10px] font-medium border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer disabled:opacity-50"
                    >
                      {job.savedToCrm ? 'Saved ✓' : 'Save to CRM'}
                    </button>
                    <button
                      onClick={() => onScheduleJobApply(job.id)}
                      disabled={job.scheduledApply}
                      className="px-2 py-0.5 rounded text-[10px] font-medium border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer disabled:opacity-50"
                    >
                      {job.scheduledApply ? 'Scheduled ✓' : 'Schedule Apply'}
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </aside>
  );
}
