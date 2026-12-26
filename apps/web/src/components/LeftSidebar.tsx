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
  ShieldCheck,
  Settings,
  LogOut,
  Heart,
  TrendingUp,
  Trash2,
} from 'lucide-react';
import type {
  ApplicationDTO,
  CalendarDTO,
  ExamPlanDTO,
  HabitDTO,
  ScrapedJobDTO,
  UserDTO,
} from '@cadence/shared';

export type ActiveModule =
  | 'calendar'
  | 'todo'
  | 'exam_planner'
  | 'habit_alarm'
  | 'crm'
  | 'scraper'
  | 'market'
  | 'admin';

interface LeftSidebarProps {
  collapsed: boolean;
  onToggleCollapse: () => void;
  activeModule: ActiveModule;
  onSelectModule: (m: ActiveModule) => void;
  isAdmin?: boolean;
  calendars: CalendarDTO[];
  examPlans: ExamPlanDTO[];
  habits: HabitDTO[];
  applications: ApplicationDTO[];
  jobs: ScrapedJobDTO[];
  onToggleCalendar: (cal: CalendarDTO) => void;
  onDeleteCalendar?: (cal: CalendarDTO) => void;
  onOpenNewCalendar: () => void;
  mobileOpen?: boolean;
  onCloseMobile?: () => void;
  currentUser?: UserDTO;
  userInitials?: string;
  apiConnected?: boolean;
  onOpenSettings?: () => void;
  onSignOut?: () => void;
  onOpenDonate?: () => void;
}

export const MODULES: {
  id: ActiveModule;
  label: string;
  icon: typeof Calendar;
}[] = [
  { id: 'calendar', label: 'Calendar', icon: Calendar },
  { id: 'todo', label: 'To-Do List', icon: CheckSquare },
  { id: 'exam_planner', label: 'Exam Planner', icon: GraduationCap },
  { id: 'habit_alarm', label: 'Coding & Habits', icon: Terminal },
  { id: 'crm', label: 'Internship CRM', icon: Briefcase },
  { id: 'scraper', label: 'Job Scraper', icon: Search },
  { id: 'market', label: 'Market Intel', icon: TrendingUp },
];

export function LeftSidebar({
  collapsed,
  onToggleCollapse,
  activeModule,
  onSelectModule,
  isAdmin,
  calendars,
  examPlans,
  habits,
  applications,
  jobs,
  onToggleCalendar,
  onDeleteCalendar,
  onOpenNewCalendar,
  mobileOpen = false,
  onCloseMobile,
  currentUser,
  userInitials,
  apiConnected = true,
  onOpenSettings,
  onSignOut,
  onOpenDonate,
}: LeftSidebarProps) {
  const pendingHabits = habits.filter(
    (h) => h.currentCount < h.targetCount
  ).length;

  const badgeFor = (id: ActiveModule): string | null => {
    if (id === 'exam_planner' && examPlans.length > 0)
      return String(examPlans.length);
    if (id === 'habit_alarm' && pendingHabits > 0) return String(pendingHabits);
    if (id === 'crm' && applications.length > 0)
      return String(applications.length);
    if (id === 'scraper' && jobs.length > 0) return String(jobs.length);
    return null;
  };

  const renderFullContent = (isMobileDrawer: boolean) => (
    <aside
      className={`${
        isMobileDrawer
          ? 'w-64 h-full shadow-xl'
          : 'hidden md:flex w-56 shrink-0'
      } border-r border-[#E5E0D8] dark:border-zinc-800/90 bg-[#F5F3EE] dark:bg-[#0C0C0E] flex flex-col overflow-y-auto`}
    >
      <div className="px-4 py-3 flex items-center justify-between">
        <span className="text-[11px] font-medium text-zinc-500 dark:text-zinc-400">
          Workspace
        </span>
        <button
          onClick={isMobileDrawer ? onCloseMobile : onToggleCollapse}
          className="p-1 rounded-md text-zinc-400 hover:text-zinc-700 dark:hover:text-zinc-200 hover:bg-stone-200/60 dark:hover:bg-zinc-800 cursor-pointer"
          title={isMobileDrawer ? 'Close menu' : 'Collapse sidebar'}
        >
          <ChevronLeft className="w-3.5 h-3.5" />
        </button>
      </div>

      <nav className="px-2.5 space-y-0.5">
        {MODULES.map((m) => {
          const Icon = m.icon;
          const active = activeModule === m.id;
          const badge = badgeFor(m.id);
          return (
            <button
              key={m.id}
              onClick={() => {
                onSelectModule(m.id);
                if (isMobileDrawer) onCloseMobile?.();
              }}
              className={`relative w-full px-2.5 py-2 rounded-lg flex items-center justify-between gap-2 transition cursor-pointer ${
                active
                  ? 'bg-white dark:bg-zinc-900 text-zinc-900 dark:text-zinc-100 font-medium shadow-2xs border border-[#E5E0D8] dark:border-zinc-800 before:content-[""] before:absolute before:left-0 before:top-2 before:bottom-2 before:w-0.5 before:rounded-full before:bg-orange-600 dark:before:bg-orange-500'
                  : 'text-zinc-600 dark:text-zinc-400 hover:bg-stone-200/50 dark:hover:bg-zinc-900/60'
              }`}
            >
              <span className="flex items-center gap-2.5 min-w-0">
                <Icon
                  className="w-4 h-4 shrink-0"
                  style={active ? { color: 'var(--accent-color)' } : undefined}
                />
                <span className="text-[13px] truncate">{m.label}</span>
              </span>
              {badge && (
                <span className="text-[11px] font-mono-num px-1.5 py-0.5 rounded bg-stone-200/70 dark:bg-zinc-800 text-zinc-600 dark:text-zinc-400">
                  {badge}
                </span>
              )}
            </button>
          );
        })}

        {isAdmin && (
          <button
            onClick={() => {
              onSelectModule('admin');
              if (isMobileDrawer) onCloseMobile?.();
            }}
            className={`w-full px-2.5 py-2 rounded-lg flex items-center justify-between gap-2 transition cursor-pointer mt-1 ${
              activeModule === 'admin'
                ? 'bg-white dark:bg-zinc-800/90 text-zinc-900 dark:text-zinc-100 font-medium shadow-2xs border border-stone-200/90 dark:border-zinc-700/80'
                : 'text-indigo-600 dark:text-indigo-400 hover:bg-indigo-500/10'
            }`}
          >
            <span className="flex items-center gap-2.5 min-w-0">
              <ShieldCheck className="w-4 h-4 shrink-0" />
              <span className="text-[13px] truncate">Admin Console</span>
            </span>
            <span className="text-[10px] font-mono-num px-1.5 py-0.5 rounded bg-indigo-500/15 text-indigo-600 dark:text-indigo-400">
              Admin
            </span>
          </button>
        )}
      </nav>

      <div className="mx-3 my-3 h-px bg-stone-200 dark:bg-zinc-800" />

      {/* My Calendars */}
      <div className="px-2.5 pb-4 space-y-1">
        <div className="px-2 pb-1 flex items-center justify-between">
          <span className="text-[11px] font-medium text-zinc-500 dark:text-zinc-400">
            Calendars
          </span>
          <button
            onClick={onOpenNewCalendar}
            className="p-0.5 rounded text-zinc-400 hover:text-zinc-700 dark:hover:text-zinc-200 hover:bg-stone-200/60 dark:hover:bg-zinc-800 cursor-pointer"
            title="Add calendar"
          >
            <Plus className="w-3.5 h-3.5" />
          </button>
        </div>

        {calendars.map((cal) => {
          const isDefault =
            cal.name === 'Exam Study & Revision' ||
            cal.name === 'LeetCode & GitHub Habits' ||
            cal.name === 'Internship Deadlines & OAs' ||
            cal.name === 'Job Scraper Recommendations' ||
            cal.name === 'Personal & Tasks';
          return (
            <div
              key={cal.id}
              className="group flex items-center gap-1 rounded-md hover:bg-stone-200/50 dark:hover:bg-zinc-800/50 transition"
            >
              <button
                type="button"
                onClick={() => onToggleCalendar(cal)}
                className="flex-1 min-w-0 px-2 py-1.5 flex items-center gap-2.5 text-left cursor-pointer"
              >
                <span
                  className="w-3.5 h-3.5 rounded flex items-center justify-center shrink-0 transition"
                  style={{
                    backgroundColor: cal.isVisible ? cal.color : 'transparent',
                    border: `1.5px solid ${cal.color}`,
                  }}
                >
                  {cal.isVisible && <Check className="w-2.5 h-2.5 text-white stroke-[3]" />}
                </span>
                <span
                  className={`text-[13px] text-zinc-700 dark:text-zinc-300 truncate ${
                    cal.isVisible ? '' : 'opacity-50 line-through'
                  }`}
                >
                  {cal.name}
                </span>
              </button>
              {!isDefault && onDeleteCalendar && (
                <button
                  type="button"
                  onClick={() => onDeleteCalendar(cal)}
                  className="p-1 mr-1 rounded text-zinc-400 hover:text-rose-500 hover:bg-rose-500/10 sm:opacity-0 sm:group-hover:opacity-100 transition cursor-pointer shrink-0"
                  title={`Delete "${cal.name}"`}
                  aria-label={`Delete calendar ${cal.name}`}
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
          );
        })}
      </div>

      {isMobileDrawer && (
        <div className="mt-auto p-3 pt-2 border-t border-stone-200/80 dark:border-zinc-800 space-y-2.5">
          {onOpenDonate && (
            <button
              type="button"
              onClick={() => {
                onCloseMobile?.();
                onOpenDonate();
              }}
              className="w-full px-3 py-2 rounded-xl border border-rose-200/80 dark:border-rose-500/30 bg-rose-50/80 dark:bg-rose-500/10 text-rose-600 dark:text-rose-400 text-[12px] font-medium flex items-center justify-center gap-2 hover:bg-rose-100/80 dark:hover:bg-rose-500/20 transition cursor-pointer"
            >
              <Heart className="w-3.5 h-3.5" />
              Donate / Support Cadence
            </button>
          )}

          {currentUser && (
            <div className="p-3 rounded-xl border border-stone-200/90 dark:border-zinc-800 bg-white/80 dark:bg-zinc-900/80 space-y-2.5">
              <div className="flex items-center gap-2.5 min-w-0">
                <div className="relative w-9 h-9 rounded-full bg-zinc-900 dark:bg-zinc-100 text-white dark:text-zinc-900 text-xs font-semibold flex items-center justify-center shrink-0">
                  {userInitials || currentUser.initials}
                  <span
                    className={`absolute -bottom-0.5 -right-0.5 w-2.5 h-2.5 rounded-full border-2 border-white dark:border-zinc-900 ${
                      apiConnected ? 'bg-emerald-500' : 'bg-rose-500'
                    }`}
                  />
                </div>
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-1.5">
                    <p className="text-[12px] font-semibold text-zinc-900 dark:text-zinc-100 truncate">
                      {currentUser.name}
                    </p>
                    {isAdmin && (
                      <span className="px-1.5 py-0.5 rounded text-[9px] font-medium bg-indigo-500/15 text-indigo-600 dark:text-indigo-400 shrink-0">
                        admin
                      </span>
                    )}
                  </div>
                  <p className="text-[11px] text-zinc-500 dark:text-zinc-400 truncate">
                    {currentUser.email}
                  </p>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-1.5">
                {onOpenSettings && (
                  <button
                    type="button"
                    onClick={() => {
                      onCloseMobile?.();
                      onOpenSettings();
                    }}
                    className="inline-flex items-center justify-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-stone-200 dark:border-zinc-700 bg-stone-50 dark:bg-zinc-950 text-zinc-700 dark:text-zinc-200 text-[11px] font-medium hover:bg-stone-100 dark:hover:bg-zinc-800 transition cursor-pointer"
                  >
                    <Settings className="w-3.5 h-3.5" />
                    Settings
                  </button>
                )}
                {onSignOut && (
                  <button
                    type="button"
                    onClick={() => {
                      onCloseMobile?.();
                      onSignOut();
                    }}
                    className="inline-flex items-center justify-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-rose-200/80 dark:border-rose-500/30 bg-rose-50/70 dark:bg-rose-500/10 text-rose-600 dark:text-rose-400 text-[11px] font-medium hover:bg-rose-100 dark:hover:bg-rose-500/20 transition cursor-pointer"
                  >
                    <LogOut className="w-3.5 h-3.5" />
                    Logout
                  </button>
                )}
              </div>
            </div>
          )}
        </div>
      )}
    </aside>
  );

  return (
    <>
      {collapsed ? (
        <aside className="hidden md:flex w-12 shrink-0 border-r border-stone-200 dark:border-zinc-800 bg-[#FAF9F7] dark:bg-[#141416] flex-col items-center py-3 gap-2">
          <button
            onClick={onToggleCollapse}
            className="p-1.5 rounded-md text-zinc-500 hover:bg-stone-200/70 dark:hover:bg-zinc-800 cursor-pointer"
            title="Expand sidebar"
          >
            <ChevronRight className="w-4 h-4" />
          </button>
          <div className="w-5 h-px bg-stone-200 dark:bg-zinc-800 my-1" />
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
                    ? 'bg-white dark:bg-zinc-800 text-zinc-900 dark:text-zinc-100 shadow-2xs border border-stone-200 dark:border-zinc-700'
                    : 'text-zinc-500 dark:text-zinc-400 hover:bg-stone-200/60 dark:hover:bg-zinc-800/60'
                }`}
              >
                <Icon className="w-4 h-4" />
              </button>
            );
          })}
          {isAdmin && (
            <button
              onClick={() => onSelectModule('admin')}
              title="Admin Console"
              className={`p-2 rounded-lg transition cursor-pointer ${
                activeModule === 'admin'
                  ? 'bg-white dark:bg-zinc-800 text-indigo-600 dark:text-indigo-400 shadow-2xs border border-stone-200 dark:border-zinc-700'
                  : 'text-indigo-600 dark:text-indigo-400 hover:bg-indigo-500/10'
              }`}
            >
              <ShieldCheck className="w-4 h-4" />
            </button>
          )}
        </aside>
      ) : (
        renderFullContent(false)
      )}

      {mobileOpen && (
        <div className="md:hidden fixed inset-0 z-50 flex">
          <button
            type="button"
            aria-label="Close navigation menu"
            className="fixed inset-0 bg-black/40 backdrop-blur-[1px] animate-cadence-fade-in"
            onClick={onCloseMobile}
          />
          <div className="relative z-10 h-full animate-cadence-drawer">{renderFullContent(true)}</div>
        </div>
      )}
    </>
  );
}
