import { useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { MOTION_SPRING, MOTION_VARIANTS } from '../lib/motion';
import {
  Calendar,
  CheckSquare,
  GraduationCap,
  Terminal,
  Briefcase,
  Search,
  ChevronLeft,
  ChevronRight,
  ChevronDown,
  Plus,
  Check,
  ShieldCheck,
  Settings,
  LogOut,
  Heart,
  TrendingUp,
  Trash2,
} from 'lucide-react';
import type { CalendarDTO, UserDTO } from '@cadence/shared';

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
  isAdmin: boolean;
  calendars: CalendarDTO[];
  onToggleCalendar: (cal: CalendarDTO) => void;
  onDeleteCalendar?: (cal: CalendarDTO) => void;
  onOpenNewCalendar: () => void;
  mobileOpen?: boolean;
  onCloseMobile?: () => void;
  currentUser?: UserDTO | null;
  userInitials?: string;
  apiConnected?: boolean;
  onOpenSettings?: () => void;
  onSignOut?: () => void;
  onOpenDonate?: () => void;
}

export const MODULES: {
  id: ActiveModule;
  label: string;
  group: 'productivity' | 'career';
  icon: typeof Calendar;
}[] = [
  { id: 'calendar', label: 'Calendar', group: 'productivity', icon: Calendar },
  { id: 'todo', label: 'To-Do', group: 'productivity', icon: CheckSquare },
  { id: 'exam_planner', label: 'Exam Planner', group: 'productivity', icon: GraduationCap },
  { id: 'habit_alarm', label: 'Coding & Habits', group: 'career', icon: Terminal },
  { id: 'crm', label: 'Internship CRM', group: 'career', icon: Briefcase },
  { id: 'scraper', label: 'Job Scraper', group: 'career', icon: Search },
  { id: 'market', label: 'Market Intel', group: 'career', icon: TrendingUp },
];

const DEFAULT_CALENDAR_NAMES = new Set([
  'Exam Study & Revision',
  'LeetCode & GitHub Habits',
  'Internship Deadlines & OAs',
  'Job Scraper Recommendations',
  'Personal & Tasks',
]);

export function LeftSidebar({
  collapsed,
  onToggleCollapse,
  activeModule,
  onSelectModule,
  isAdmin,
  calendars,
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
  const [calendarsExpanded, setCalendarsExpanded] = useState(true);

  const productivityItems = MODULES.filter((m) => m.group === 'productivity');
  const careerItems = MODULES.filter((m) => m.group === 'career');

  const renderCollapsedDesktopContent = () => (
    <div className="flex flex-col items-center py-3 gap-1.5 flex-1">
      <button
        type="button"
        onClick={onToggleCollapse}
        className="p-1.5 rounded-md text-[var(--text-muted)] hover:bg-[var(--bg-elevated)] hover:text-[var(--text-primary)] mb-1 cursor-pointer transition-colors"
        title="Expand sidebar"
      >
        <ChevronRight className="w-4 h-4" />
      </button>

      {MODULES.map((m) => {
        const Icon = m.icon;
        const active = activeModule === m.id;
        return (
          <button
            key={m.id}
            type="button"
            onClick={() => onSelectModule(m.id)}
            className={`p-2 rounded-md transition cursor-pointer ${
              active
                ? 'bg-[var(--bg-elevated)] text-[var(--text-primary)]'
                : 'text-[var(--text-secondary)] hover:bg-[var(--bg-elevated)]/60 hover:text-[var(--text-primary)]'
            }`}
            style={active ? { color: 'var(--accent-color)' } : undefined}
            title={m.label}
          >
            <Icon className="w-4 h-4" />
          </button>
        );
      })}

      {isAdmin && (
        <button
          type="button"
          onClick={() => onSelectModule('admin')}
          className={`p-2 rounded-md transition cursor-pointer ${
            activeModule === 'admin'
              ? 'bg-[var(--bg-elevated)] text-[var(--text-primary)]'
              : 'text-[var(--text-secondary)] hover:bg-[var(--bg-elevated)]/60'
          }`}
          title="Admin Console"
        >
          <ShieldCheck className="w-4 h-4" />
        </button>
      )}

      <div className="mt-auto pt-2 border-t border-[var(--border-subtle)]">
        {onOpenSettings && (
          <button
            type="button"
            onClick={onOpenSettings}
            className="p-2 rounded-md text-[var(--text-secondary)] hover:bg-[var(--bg-elevated)] hover:text-[var(--text-primary)] cursor-pointer transition-colors"
            title="Settings"
          >
            <Settings className="w-4 h-4" />
          </button>
        )}
      </div>
    </div>
  );

  const renderGroup = (label: string, items: typeof MODULES, isMobileDrawer: boolean) => (
    <div className="space-y-0.5">
      <div className="px-2.5 py-1 text-[11px] font-medium text-[var(--text-muted)]">
        {label}
      </div>
      {items.map((m) => {
        const Icon = m.icon;
        const active = activeModule === m.id;
        return (
          <button
            key={m.id}
            type="button"
            onClick={() => {
              onSelectModule(m.id);
              onCloseMobile?.();
            }}
            className={`relative w-full px-2.5 py-1.5 rounded-md flex items-center gap-2.5 text-left transition-colors cursor-pointer ${
              active
                ? 'text-[var(--text-primary)] font-medium'
                : 'text-[var(--text-secondary)] hover:bg-[var(--bg-elevated)]/60 hover:text-[var(--text-primary)]'
            }`}
          >
            {active && !isMobileDrawer && (
              <motion.span
                layoutId="sidebar-active-pill"
                transition={MOTION_SPRING.snappy}
                className="absolute inset-0 rounded-md bg-[var(--bg-elevated)]"
              />
            )}
            {active && isMobileDrawer && (
              <span className="absolute inset-0 rounded-md bg-[var(--bg-elevated)]" />
            )}
            <Icon
              className="w-4 h-4 shrink-0 relative z-10"
              style={active ? { color: 'var(--accent-color)' } : undefined}
            />
            <span className="text-[13px] truncate relative z-10">{m.label}</span>
          </button>
        );
      })}
    </div>
  );

  const renderSidebarBody = (isMobileDrawer: boolean) => (
    <>
      <div className="px-3 pt-3 pb-1.5 flex items-center justify-between">
        <span className="text-[11px] font-semibold uppercase tracking-wider text-[var(--text-muted)] whitespace-nowrap">
          Workspace
        </span>
        <button
          type="button"
          onClick={isMobileDrawer ? onCloseMobile : onToggleCollapse}
          className="p-1 rounded-md text-[var(--text-muted)] hover:bg-[var(--bg-elevated)] hover:text-[var(--text-primary)] cursor-pointer transition-colors"
          title={isMobileDrawer ? 'Close menu' : 'Collapse sidebar'}
        >
          <ChevronLeft className="w-3.5 h-3.5" />
        </button>
      </div>

      <nav className="px-2 space-y-3 py-1">
        {renderGroup('Productivity', productivityItems, isMobileDrawer)}
        {renderGroup('Career & Development', careerItems, isMobileDrawer)}

        {isAdmin && (
          <div className="space-y-0.5">
            <div className="px-2.5 py-1 text-[11px] font-medium text-[var(--text-muted)]">
              Administration
            </div>
            <button
              type="button"
              onClick={() => {
                onSelectModule('admin');
                onCloseMobile?.();
              }}
              className={`w-full px-2.5 py-1.5 rounded-md flex items-center gap-2.5 text-left transition cursor-pointer ${
                activeModule === 'admin'
                  ? 'bg-[var(--bg-elevated)] text-[var(--text-primary)] font-medium'
                  : 'text-[var(--text-secondary)] hover:bg-[var(--bg-elevated)]/60 hover:text-[var(--text-primary)]'
              }`}
            >
              <ShieldCheck
                className="w-4 h-4 shrink-0"
                style={activeModule === 'admin' ? { color: 'var(--accent-color)' } : undefined}
              />
              <span className="text-[13px] truncate">Admin Console</span>
            </button>
          </div>
        )}
      </nav>

      {/* Calendar categories: displayed only when relevant to Calendar */}
      {activeModule === 'calendar' && (
        <>
          <div className="mx-3 my-2.5 h-px bg-[var(--border-subtle)]" />
          <div className="px-2 pb-3 space-y-1">
            <div className="px-2 pb-1 flex items-center justify-between">
              <button
                type="button"
                onClick={() => setCalendarsExpanded((v) => !v)}
                className="inline-flex items-center gap-1 text-[11px] font-medium text-[var(--text-muted)] hover:text-[var(--text-primary)] cursor-pointer"
              >
                {calendarsExpanded ? (
                  <ChevronDown className="w-3 h-3" />
                ) : (
                  <ChevronRight className="w-3 h-3" />
                )}
                <span>Calendars</span>
              </button>
              <button
                type="button"
                onClick={onOpenNewCalendar}
                className="p-0.5 rounded text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-elevated)] cursor-pointer"
                title="Add calendar"
              >
                <Plus className="w-3.5 h-3.5" />
              </button>
            </div>

            <AnimatePresence initial={false}>
              {calendarsExpanded && (
                <motion.div
                  initial={MOTION_VARIANTS.collapse.initial}
                  animate={MOTION_VARIANTS.collapse.animate}
                  exit={MOTION_VARIANTS.collapse.exit}
                  transition={MOTION_VARIANTS.collapse.transition}
                  className="overflow-hidden space-y-0.5"
                >
                  {calendars.map((cal) => {
                    const isDefault = DEFAULT_CALENDAR_NAMES.has(cal.name);
                    return (
                      <div
                        key={cal.id}
                        className="group flex items-center gap-1 rounded-md hover:bg-[var(--bg-elevated)]/70 transition"
                      >
                        <button
                          type="button"
                          onClick={() => onToggleCalendar(cal)}
                          className="flex-1 min-w-0 px-2 py-1 flex items-center gap-2 text-left cursor-pointer"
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
                            className={`text-[12.5px] text-[var(--text-secondary)] truncate ${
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
                            className="p-1 mr-1 rounded text-[var(--text-muted)] hover:text-rose-500 sm:opacity-0 sm:group-hover:opacity-100 transition cursor-pointer shrink-0"
                            title={`Delete "${cal.name}"`}
                            aria-label={`Delete calendar ${cal.name}`}
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                    );
                  })}
                </motion.div>
              )}
            </AnimatePresence>
          </div>
        </>
      )}

      {/* Bottom Settings / Profile */}
      {!isMobileDrawer && onOpenSettings && (
        <div className="mt-auto p-2 border-t border-[var(--border-subtle)]">
          <button
            type="button"
            onClick={onOpenSettings}
            className="w-full px-2.5 py-1.5 rounded-md flex items-center gap-2.5 text-[13px] text-[var(--text-secondary)] hover:bg-[var(--bg-elevated)] hover:text-[var(--text-primary)] transition cursor-pointer"
          >
            <Settings className="w-4 h-4 shrink-0" />
            <span>Settings</span>
          </button>
        </div>
      )}

      {isMobileDrawer && (
        <div className="mt-auto p-3 pt-2 border-t border-[var(--border-subtle)] space-y-2.5">
          {onOpenDonate && (
            <button
              type="button"
              onClick={() => {
                onCloseMobile?.();
                onOpenDonate();
              }}
              className="w-full px-3 py-2 rounded-lg border border-rose-200/80 dark:border-rose-500/30 bg-rose-50/80 dark:bg-rose-500/10 text-rose-600 dark:text-rose-400 text-[12px] font-medium flex items-center justify-center gap-2 hover:bg-rose-100/80 dark:hover:bg-rose-500/20 transition cursor-pointer"
            >
              <Heart className="w-3.5 h-3.5" />
              Donate / Support Cadence
            </button>
          )}

          {currentUser && (
            <div className="p-2.5 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] space-y-2">
              <div className="flex items-center gap-2.5 min-w-0">
                <div className="relative w-8 h-8 rounded-full bg-zinc-900 dark:bg-zinc-200 text-white dark:text-zinc-900 text-xs font-semibold flex items-center justify-center shrink-0">
                  {userInitials || currentUser.initials}
                  <span
                    className={`absolute -bottom-0.5 -right-0.5 w-2.5 h-2.5 rounded-full border-2 border-[var(--bg-surface)] ${
                      apiConnected ? 'bg-emerald-500' : 'bg-rose-500'
                    }`}
                  />
                </div>
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-1.5">
                    <p className="text-[12px] font-semibold text-[var(--text-primary)] truncate">
                      {currentUser.name}
                    </p>
                    {isAdmin && (
                      <span className="px-1.5 py-0.5 rounded text-[9px] font-medium bg-indigo-500/15 text-indigo-600 dark:text-indigo-400 shrink-0">
                        admin
                      </span>
                    )}
                  </div>
                  <p className="text-[11px] text-[var(--text-muted)] truncate">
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
                    className="inline-flex items-center justify-center gap-1.5 px-2 py-1.5 rounded-md border border-[var(--border-subtle)] bg-[var(--bg-app)] text-[var(--text-secondary)] text-[11px] font-medium hover:bg-[var(--bg-elevated)] transition cursor-pointer"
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
                    className="inline-flex items-center justify-center gap-1.5 px-2 py-1.5 rounded-md border border-rose-200/80 dark:border-rose-500/30 bg-rose-50/70 dark:bg-rose-500/10 text-rose-600 dark:text-rose-400 text-[11px] font-medium hover:bg-rose-100 dark:hover:bg-rose-500/20 transition cursor-pointer"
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
    </>
  );

  return (
    <>
      <motion.aside
        initial={false}
        animate={{ width: collapsed ? 56 : 212 }}
        transition={MOTION_SPRING.snappy}
        className="hidden md:flex shrink-0 border-r border-[var(--border-subtle)] bg-[var(--bg-sidebar)] flex-col overflow-x-hidden overflow-y-auto"
      >
        {collapsed ? renderCollapsedDesktopContent() : renderSidebarBody(false)}
      </motion.aside>
      <AnimatePresence>
        {mobileOpen && (
          <div className="md:hidden fixed inset-0 z-50 flex">
            <motion.div
              initial={MOTION_VARIANTS.backdrop.initial}
              animate={MOTION_VARIANTS.backdrop.animate}
              exit={MOTION_VARIANTS.backdrop.exit}
              transition={MOTION_VARIANTS.backdrop.transition}
              className="fixed inset-0 bg-black/50"
              onClick={onCloseMobile}
            />
            <motion.div
              initial={MOTION_VARIANTS.drawerLeft.initial}
              animate={MOTION_VARIANTS.drawerLeft.animate}
              exit={MOTION_VARIANTS.drawerLeft.exit}
              transition={MOTION_VARIANTS.drawerLeft.transition}
              className="relative z-10 h-full"
            >
              <aside className="w-72 max-w-[85vw] h-full bg-[var(--bg-sidebar)] border-r border-[var(--border-subtle)] flex flex-col overflow-y-auto shadow-2xl">
                {renderSidebarBody(true)}
              </aside>
            </motion.div>
          </div>
        )}
      </AnimatePresence>
    </>
  );
}
