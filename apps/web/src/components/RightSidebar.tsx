import { X, PanelRightOpen, ArrowUpRight } from 'lucide-react';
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
      <aside className="hidden lg:flex w-10 shrink-0 border-l border-stone-200 dark:border-zinc-800 bg-[#FAF9F7] dark:bg-[#141416] flex-col items-center py-3">
        <button
          onClick={onToggleCollapse}
          className="p-1.5 rounded-md text-zinc-500 hover:bg-stone-200/70 dark:hover:bg-zinc-800 cursor-pointer"
          title="Open Today panel"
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

  const lc = habits.find((h) => h.type === 'leetcode');
  const gh = habits.find((h) => h.type === 'github');
  const anyWarning = habits.some((h) => h.lastStatus === 'warning');
  const allMet =
    habits.length > 0 && habits.every((h) => h.currentCount >= h.targetCount);

  return (
    <aside className="hidden lg:flex w-72 shrink-0 border-l border-stone-200 dark:border-zinc-800 bg-[#FAF9F7] dark:bg-[#141416] flex-col overflow-y-auto">
      <div className="px-4 py-3 flex items-center justify-between border-b border-stone-200/80 dark:border-zinc-800">
        <div>
          <h2 className="text-[13px] font-semibold text-zinc-900 dark:text-zinc-100">
            Today
          </h2>
          <p className="text-[11px] text-zinc-500 dark:text-zinc-400">
            {today.toLocaleDateString('en-US', {
              weekday: 'long',
              month: 'short',
              day: 'numeric',
            })}
          </p>
        </div>
        <button
          onClick={onToggleCollapse}
          className="p-1 rounded-md text-zinc-400 hover:text-zinc-700 dark:hover:text-zinc-200 hover:bg-stone-200/60 dark:hover:bg-zinc-800 cursor-pointer"
          title="Collapse panel"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      <div className="p-3.5 space-y-3.5">
        {/* Today's Agenda */}
        <section className="rounded-xl border border-stone-200/90 dark:border-zinc-800 bg-white dark:bg-zinc-900/90 p-3.5 space-y-2">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-semibold uppercase tracking-wider text-zinc-400 dark:text-zinc-500">
              Schedule ({todayEvents.length})
            </span>
          </div>
          {todayEvents.length === 0 ? (
            <p className="text-[12px] text-zinc-500 dark:text-zinc-400">
              Clear schedule today.
            </p>
          ) : (
            <ul className="space-y-2">
              {todayEvents.slice(0, 4).map((e) => (
                <li
                  key={e.id}
                  className="text-[12px] flex items-center justify-between gap-2 text-zinc-700 dark:text-zinc-300"
                >
                  <span className="truncate font-medium">{e.title}</span>
                  <span className="text-[11px] font-mono-num text-zinc-400 shrink-0">
                    {formatTimeShort(e.startTime)}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </section>

        {/* Coding Habits */}
        <section className="rounded-xl border border-stone-200/90 dark:border-zinc-800 bg-white dark:bg-zinc-900/90 p-3.5 space-y-2">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-semibold uppercase tracking-wider text-zinc-400 dark:text-zinc-500">
              Daily Habits
            </span>
            <button
              onClick={() => onNavigateModule('habit_alarm')}
              className="text-[11px] text-zinc-500 hover:text-zinc-900 dark:hover:text-zinc-200 inline-flex items-center gap-0.5 cursor-pointer"
            >
              Open <ArrowUpRight className="w-3 h-3" />
            </button>
          </div>
          <div className="space-y-1 text-[12px] text-zinc-600 dark:text-zinc-300">
            <div className="flex justify-between">
              <span>LeetCode</span>
              <span className="font-mono-num font-medium text-zinc-900 dark:text-zinc-100">
                {lc ? `${lc.currentCount}/${lc.targetCount}` : '—'}
              </span>
            </div>
            <div className="flex justify-between">
              <span>GitHub</span>
              <span className="font-mono-num font-medium text-zinc-900 dark:text-zinc-100">
                {gh ? `${gh.currentCount}/${gh.targetCount}` : '—'}
              </span>
            </div>
            <div
              className={`pt-1 text-[11px] font-medium ${
                allMet
                  ? 'text-emerald-600 dark:text-emerald-400'
                  : anyWarning
                  ? 'text-rose-600 dark:text-rose-400'
                  : 'text-amber-600 dark:text-amber-400'
              }`}
            >
              {allMet
                ? 'All daily goals met'
                : anyWarning
                ? 'Pre-10 PM warning active'
                : 'In progress for today'}
            </div>
          </div>
        </section>

        {/* Exam Planner */}
        <section className="rounded-xl border border-stone-200/90 dark:border-zinc-800 bg-white dark:bg-zinc-900/90 p-3.5 space-y-2">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-semibold uppercase tracking-wider text-zinc-400 dark:text-zinc-500">
              Exam Prep
            </span>
            <button
              onClick={() => onNavigateModule('exam_planner')}
              className="text-[11px] text-zinc-500 hover:text-zinc-900 dark:hover:text-zinc-200 inline-flex items-center gap-0.5 cursor-pointer"
            >
              Open <ArrowUpRight className="w-3 h-3" />
            </button>
          </div>
          {examPlans.length === 0 ? (
            <p className="text-[12px] text-zinc-500 dark:text-zinc-400">
              No active exam plans.
            </p>
          ) : (
            (() => {
              const plan = examPlans[0];
              const done = plan.topics.filter(
                (t) => t.status === 'completed'
              ).length;
              const total = plan.topics.length;
              const pct = total > 0 ? Math.round((done / total) * 100) : 0;
              return (
                <div className="space-y-2 text-[12px]">
                  <div className="font-medium text-zinc-900 dark:text-zinc-100">
                    {plan.subject}
                  </div>
                  <div className="w-full h-1.5 rounded-full bg-stone-100 dark:bg-zinc-800 overflow-hidden">
                    <div
                      className="h-full rounded-full transition-all"
                      style={{
                        width: `${pct}%`,
                        backgroundColor: 'var(--accent-color)',
                      }}
                    />
                  </div>
                  <div className="flex items-center justify-between text-[11px] text-zinc-500">
                    <span className="font-mono-num">
                      {done}/{total} topics
                    </span>
                    <button
                      onClick={() => onRebalanceExam(plan.id)}
                      className="hover:text-zinc-900 dark:hover:text-zinc-200 underline cursor-pointer"
                    >
                      Rebalance
                    </button>
                  </div>
                </div>
              );
            })()
          )}
        </section>

        {/* Placement & Jobs */}
        <section className="rounded-xl border border-stone-200/90 dark:border-zinc-800 bg-white dark:bg-zinc-900/90 p-3.5 space-y-2.5">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-semibold uppercase tracking-wider text-zinc-400 dark:text-zinc-500">
              Placement Feed
            </span>
            <button
              onClick={() => onNavigateModule('scraper')}
              className="text-[11px] text-zinc-500 hover:text-zinc-900 dark:hover:text-zinc-200 inline-flex items-center gap-0.5 cursor-pointer"
            >
              {applications.length} CRM <ArrowUpRight className="w-3 h-3" />
            </button>
          </div>
          {jobs.slice(0, 1).map((job) => (
            <div key={job.id} className="space-y-2">
              <div>
                <div className="text-[12px] font-medium text-zinc-900 dark:text-zinc-100 truncate">
                  {job.role} @ {job.company}
                </div>
                <div className="text-[11px] text-zinc-500 font-mono-num">
                  {job.location} · {job.matchScore}% match
                </div>
              </div>
              <div className="flex items-center gap-1.5">
                <button
                  onClick={() => onSaveJobToCrm(job.id)}
                  disabled={job.savedToCrm}
                  className="px-2 py-1 rounded-md text-[11px] font-medium border border-stone-200 dark:border-zinc-700 hover:bg-stone-50 dark:hover:bg-zinc-800 cursor-pointer disabled:opacity-50"
                >
                  {job.savedToCrm ? 'Saved' : 'Save'}
                </button>
                <button
                  onClick={() => onScheduleJobApply(job.id)}
                  disabled={job.scheduledApply}
                  className="px-2 py-1 rounded-md text-[11px] font-medium border border-stone-200 dark:border-zinc-700 hover:bg-stone-50 dark:hover:bg-zinc-800 cursor-pointer disabled:opacity-50"
                >
                  {job.scheduledApply ? 'Scheduled' : 'Schedule'}
                </button>
              </div>
            </div>
          ))}
        </section>
      </div>
    </aside>
  );
}
