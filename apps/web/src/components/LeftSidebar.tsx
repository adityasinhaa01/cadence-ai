import {
  Calendar,
  CheckSquare,
  GraduationCap,
  Terminal,
  Briefcase,
  Search,
  ChevronLeft,
  ChevronRight,
  Plus,
  Check,
} from 'lucide-react';
import type {
  ApplicationDTO,
  CalendarDTO,
  ExamPlanDTO,
  HabitDTO,
  ScrapedJobDTO,
} from '@cadence/shared';

export type ActiveModule =
  | 'calendar'
  | 'todo'
  | 'exam_planner'
  | 'habit_alarm'
  | 'crm'
  | 'scraper';

interface LeftSidebarProps {
  collapsed: boolean;
  onToggleCollapse: () => void;
  activeModule: ActiveModule;
  onSelectModule: (m: ActiveModule) => void;
  calendars: CalendarDTO[];
  examPlans: ExamPlanDTO[];
  habits: HabitDTO[];
  applications: ApplicationDTO[];
  jobs: ScrapedJobDTO[];
  onToggleCalendar: (cal: CalendarDTO) => void;
  onOpenNewCalendar: () => void;
}

const MODULES: {
  id: ActiveModule;
  label: string;
  subtitle: string;
  icon: typeof Calendar;
}[] = [
  {
    id: 'calendar',
    label: 'Calendar & Tasks',
    subtitle: 'Day, Week, Month & Pipeline',
    icon: Calendar,
  },
  {
    id: 'todo',
    label: 'To-Do List',
    subtitle: 'Synced across all modules',
    icon: CheckSquare,
  },
  {
    id: 'exam_planner',
    label: 'AI Exam & Syllabus Planner',
    subtitle: 'OS Final · Oct 28 · 14 days left',
    icon: GraduationCap,
  },
  {
    id: 'habit_alarm',
    label: 'Coding & Habit Alarms',
    subtitle: 'LeetCode: 1/1 · GitHub: 2 commits',
    icon: Terminal,
  },
  {
    id: 'crm',
    label: 'Internship CRM Tracker',
    subtitle: '12 Applied · 3 OA · 1 Interview',
    icon: Briefcase,
  },
  {
    id: 'scraper',
    label: 'Job Scraper & Feed',
    subtitle: '8 new roles matched today',
    icon: Search,
  },
];

export function LeftSidebar({
  collapsed,
  onToggleCollapse,
  activeModule,
  onSelectModule,
  calendars,
  examPlans,
  habits,
  applications,
  jobs,
  onToggleCalendar,
  onOpenNewCalendar,
}: LeftSidebarProps) {
  const activePlan = examPlans[0];
  const examSubtitle = activePlan
    ? `${activePlan.subject} · ${activePlan.examDate}`
    : 'Create syllabus & study plan';
  const lc = habits.find((h) => h.type === 'leetcode');
  const gh = habits.find((h) => h.type === 'github');
  const habitSubtitle = `LeetCode: ${lc?.currentCount ?? 0}/${
    lc?.targetCount ?? 1
  } · GitHub: ${gh?.currentCount ?? 0}/${gh?.targetCount ?? 1}`;
  const crmApplied = applications.filter((a) => a.stage === 'applied').length;
  const crmOa = applications.filter((a) => a.stage === 'oa_test').length;
  const crmInt = applications.filter((a) => a.stage === 'interview').length;
  const crmSubtitle = `${crmApplied} Applied · ${crmOa} OA · ${crmInt} Interview`;
  const scraperSubtitle = `${jobs.length} fresher roles matched`;
  if (collapsed) {
    return (
      <aside className="w-12 shrink-0 border-r border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950 flex flex-col items-center py-3 gap-3">
        <button
          onClick={onToggleCollapse}
          className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-200/70 dark:hover:bg-slate-800 cursor-pointer"
          title="Expand sidebar"
        >
          <ChevronRight className="w-4 h-4" />
        </button>
        <div className="w-6 h-px bg-slate-200 dark:bg-slate-800" />
        {MODULES.map((m) => {
          const Icon = m.icon;
          const active = activeModule === m.id;
          return (
            <button
              key={m.id}
              onClick={() => onSelectModule(m.id)}
              title={m.label}
              className={`p-2 rounded-lg transition cursor-pointer ${
                active
                  ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-xs border border-slate-200 dark:border-slate-700'
                  : 'text-slate-500 dark:text-slate-400 hover:bg-slate-200/60 dark:hover:bg-slate-800/60'
              }`}
            >
              <Icon className="w-4 h-4" />
            </button>
          );
        })}
      </aside>
    );
  }

  return (
    <aside className="w-64 shrink-0 border-r border-slate-200 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-950 flex flex-col overflow-y-auto">
      {/* Header */}
      <div className="px-4 py-3.5 flex items-center justify-between border-b border-slate-200/70 dark:border-slate-800/70">
        <div className="flex items-center gap-2 text-xs font-semibold text-slate-800 dark:text-slate-200">
          <Calendar className="w-3.5 h-3.5 text-slate-500" />
          <span>Calendar & Modules</span>
        </div>
        <button
          onClick={onToggleCollapse}
          className="p-1 rounded-md text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-200/60 dark:hover:bg-slate-800 cursor-pointer"
          title="Collapse sidebar"
        >
          <ChevronLeft className="w-4 h-4" />
        </button>
      </div>

      {/* Modules */}
      <div className="p-3 space-y-1">
        <div className="px-2 pb-1 text-[11px] font-medium uppercase tracking-wider text-slate-400 dark:text-slate-500">
          Modules
        </div>
        {MODULES.map((m) => {
          const Icon = m.icon;
          const active = activeModule === m.id;
          return (
            <button
              key={m.id}
              onClick={() => onSelectModule(m.id)}
              className={`w-full text-left px-2.5 py-2 rounded-lg flex items-start gap-2.5 transition cursor-pointer ${
                active
                  ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-xs border border-slate-200/90 dark:border-slate-800'
                  : 'text-slate-600 dark:text-slate-400 hover:bg-slate-200/50 dark:hover:bg-slate-900/60'
              }`}
            >
              <Icon
                className="w-4 h-4 mt-0.5 shrink-0"
                style={active ? { color: 'var(--accent-color)' } : undefined}
              />
              <div className="min-w-0">
                <div className="text-[13px] font-medium truncate">{m.label}</div>
                {m.id !== 'calendar' && (
                  <div className="text-[11px] text-slate-400 dark:text-slate-500 truncate mt-0.5">
                    {m.id === 'exam_planner'
                      ? examSubtitle
                      : m.id === 'habit_alarm'
                      ? habitSubtitle
                      : m.id === 'crm'
                      ? crmSubtitle
                      : m.id === 'scraper'
                      ? scraperSubtitle
                      : m.subtitle}
                  </div>
                )}
              </div>
            </button>
          );
        })}
      </div>

      <div className="mx-3 my-1 h-px bg-slate-200/80 dark:bg-slate-800" />

      {/* My Calendars */}
      <div className="p-3 space-y-1.5">
        <div className="px-2 pb-1 flex items-center justify-between">
          <span className="text-[11px] font-medium uppercase tracking-wider text-slate-400 dark:text-slate-500">
            My Calendars
          </span>
          <button
            onClick={onOpenNewCalendar}
            className="p-0.5 rounded text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-200/60 dark:hover:bg-slate-800 cursor-pointer"
            title="Add calendar"
          >
            <Plus className="w-3.5 h-3.5" />
          </button>
        </div>

        {calendars.map((cal) => (
          <button
            key={cal.id}
            onClick={() => onToggleCalendar(cal)}
            className="w-full px-2 py-1.5 rounded-md flex items-center gap-2.5 text-left hover:bg-slate-200/50 dark:hover:bg-slate-900/60 transition cursor-pointer"
          >
            <span
              className="w-4 h-4 rounded flex items-center justify-center shrink-0 transition"
              style={{
                backgroundColor: cal.isVisible ? cal.color : 'transparent',
                border: `1.5px solid ${cal.color}`,
              }}
            >
              {cal.isVisible && <Check className="w-3 h-3 text-white stroke-[3]" />}
            </span>
            <span className="text-[13px] text-slate-700 dark:text-slate-300 truncate">
              {cal.name}
            </span>
          </button>
        ))}
      </div>
    </aside>
  );
}
