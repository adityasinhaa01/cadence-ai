import { useEffect, useState, useCallback, lazy, Suspense } from 'react';
import {
  ACCENT_COLORS,
  type AppSettingsDTO,
  type CalendarDTO,
  type CalendarEventDTO,
  type CalendarType,
  type EventStatus,
  type ExamPlanDTO,
  type HabitDTO,
  type ApplicationDTO,
  type ScrapedJobDTO,
  type UserDTO,
} from '@cadence/shared';
import {
  api,
  getAuthToken,
  setAuthToken,
  setUnauthorizedHandler,
} from './lib/api';
import { TopBar } from './components/TopBar';
import { LandingPage } from './components/LandingPage';
import { DesktopAuthScreen } from './components/DesktopAuthScreen';
import { LeftSidebar, MODULES, type ActiveModule } from './components/LeftSidebar';
import { RightSidebar } from './components/RightSidebar';
import { CalendarGrid, type CalendarViewMode } from './components/CalendarGrid';
import { EventModal } from './components/EventModal';
import { CalendarModal } from './components/CalendarModal';
import { SettingsModal } from './components/SettingsModal';
import { DonateModal } from './components/DonateModal';
import { ModulePlaceholder } from './components/ModulePlaceholder';
import { ErrorBoundary } from './components/ErrorBoundary';

const ExamPlannerView = lazy(() =>
  import('./components/ExamPlannerView').then((m) => ({ default: m.ExamPlannerView }))
);
const CodingHabitsView = lazy(() =>
  import('./components/CodingHabitsView').then((m) => ({ default: m.CodingHabitsView }))
);
const InternshipCrmView = lazy(() =>
  import('./components/InternshipCrmView').then((m) => ({ default: m.InternshipCrmView }))
);
const JobScraperView = lazy(() =>
  import('./components/JobScraperView').then((m) => ({ default: m.JobScraperView }))
);
const TodoListView = lazy(() =>
  import('./components/TodoListView').then((m) => ({ default: m.TodoListView }))
);
const AdminDashboardView = lazy(() =>
  import('./components/AdminDashboardView').then((m) => ({
    default: m.AdminDashboardView,
  }))
);

const DEFAULT_SETTINGS: AppSettingsDTO = {
  theme: 'dark',
  accentColor: 'indigo',
  userName: 'Aditya',
  userInitials: 'AR',
  geminiApiKey: '',
  geminiModel: 'gemini-3.5-flash-lite',
  leetcodeUsername: '',
  githubUsername: '',
  habitWarningTime: '22:00',
  resumeSkills: '',
  firecrawlApiKey: '',
  firecrawlUrls: '',
};

export function App() {
  const [currentUser, setCurrentUser] = useState<UserDTO | null>(null);
  const [authChecking, setAuthChecking] = useState<boolean>(() => Boolean(getAuthToken()));
  const [calendars, setCalendars] = useState<CalendarDTO[]>([]);
  const [events, setEvents] = useState<CalendarEventDTO[]>([]);
  const [examPlans, setExamPlans] = useState<ExamPlanDTO[]>([]);
  const [habits, setHabits] = useState<HabitDTO[]>([]);
  const [applications, setApplications] = useState<ApplicationDTO[]>([]);
  const [jobs, setJobs] = useState<ScrapedJobDTO[]>([]);
  const [settings, setSettings] = useState<AppSettingsDTO>(DEFAULT_SETTINGS);
  const [apiConnected, setApiConnected] = useState(true);

  const [activeModule, setActiveModule] = useState<ActiveModule>('calendar');
  const [viewMode, setViewMode] = useState<CalendarViewMode>('week');
  const [anchorDate, setAnchorDate] = useState<Date>(() => new Date());

  const [leftCollapsed, setLeftCollapsed] = useState(false);
  const [rightCollapsed, setRightCollapsed] = useState(false);
  const [mobileNavOpen, setMobileNavOpen] = useState(false);

  const [eventModalState, setEventModalState] = useState<{
    open: boolean;
    event?: CalendarEventDTO | null;
    startIso?: string | null;
  }>({ open: false });
  const [calendarModalOpen, setCalendarModalOpen] = useState(false);
  const [settingsModalOpen, setSettingsModalOpen] = useState(false);
  const [donateModalOpen, setDonateModalOpen] = useState(false);

  const fireNotification = useCallback((title: string, body: string) => {
    const capPlugins = (
      window as unknown as {
        Capacitor?: {
          isNativePlatform?: () => boolean;
          Plugins?: {
            LocalNotifications?: {
              checkPermissions: () => Promise<{ display: string }>;
              requestPermissions: () => Promise<{ display: string }>;
              schedule: (opts: {
                notifications: Array<{
                  id: number;
                  title: string;
                  body: string;
                  schedule?: { at: Date };
                }>;
              }) => Promise<void>;
            };
          };
        };
      }
    ).Capacitor;

    const capNotifs = capPlugins?.isNativePlatform?.()
      ? capPlugins.Plugins?.LocalNotifications
      : undefined;

    if (capNotifs) {
      (async () => {
        try {
          const perm = await capNotifs.checkPermissions();
          let display = perm.display;
          if (display !== 'granted') {
            const req = await capNotifs.requestPermissions();
            display = req.display;
          }
          if (display === 'granted') {
            await capNotifs.schedule({
              notifications: [
                {
                  id: Math.floor((Date.now() % 2_000_000_000) + Math.random() * 1000),
                  title,
                  body,
                  schedule: { at: new Date(Date.now() + 250) },
                },
              ],
            });
          }
        } catch {
          // ignore native notification errors
        }
      })();
      return;
    }

    if (window.cadenceDesktop?.notify) {
      window.cadenceDesktop.notify(title, body);
    } else if ('Notification' in window) {
      if (Notification.permission === 'granted') {
        new Notification(title, { body });
      } else if (Notification.permission !== 'denied') {
        Notification.requestPermission().then((perm) => {
          if (perm === 'granted') new Notification(title, { body });
        });
      }
    }
  }, []);

  // Android native setup: request notification permission once & keep focused input above keyboard
  useEffect(() => {
    const cap = (
      window as unknown as {
        Capacitor?: {
          isNativePlatform?: () => boolean;
          Plugins?: {
            LocalNotifications?: {
              checkPermissions: () => Promise<{ display: string }>;
              requestPermissions: () => Promise<{ display: string }>;
            };
          };
        };
      }
    ).Capacitor;

    const isNative = Boolean(cap?.isNativePlatform?.());
    if (isNative && cap?.Plugins?.LocalNotifications) {
      cap.Plugins.LocalNotifications.checkPermissions()
        .then((p) => {
          if (p.display === 'prompt' || p.display === 'prompt-with-rationale') {
            return cap.Plugins!.LocalNotifications!.requestPermissions();
          }
          return undefined;
        })
        .catch(() => {});
    }

    if (!isNative && window.innerWidth >= 768) return;

    const handleFocusIn = (e: FocusEvent) => {
      const target = e.target as HTMLElement | null;
      if (!target) return;
      const tag = target.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') {
        window.setTimeout(() => {
          target.scrollIntoView({ block: 'center', behavior: 'smooth' });
        }, 280);
      }
    };

    document.addEventListener('focusin', handleFocusIn);
    return () => document.removeEventListener('focusin', handleFocusIn);
  }, []);

  const loadAll = useCallback(async () => {
    try {
      const [calRes, evtRes, setRes, planRes, habRes, appRes, jobRes] =
        await Promise.all([
          api.getCalendars(),
          api.getEvents(),
          api.getSettings(),
          api.getExamPlans(),
          api.getHabits(),
          api.getApplications(),
          api.getJobs(),
        ]);
      setCalendars(calRes.calendars);
      setEvents(evtRes.events);
      setSettings(setRes.settings);
      setExamPlans(planRes.plans);
      setHabits(habRes.habits);
      setApplications(appRes.applications);
      setJobs(jobRes.jobs);
      if (habRes.alarms.length > 0) {
        for (const a of habRes.alarms) fireNotification(a.title, a.body);
        await api.ackAlarms(habRes.alarms.map((a) => a.id));
      }
      setApiConnected(true);
    } catch (err) {
      console.error('Failed to load Cadence data:', err);
      setApiConnected(false);
    }
  }, [fireNotification]);

  useEffect(() => {
    setUnauthorizedHandler(() => {
      setCurrentUser(null);
    });
    const token = getAuthToken();
    if (!token) {
      setAuthChecking(false);
      return;
    }
    api
      .getMe()
      .then((res) => {
        setCurrentUser(res.user);
      })
      .catch(() => {
        setAuthToken(null);
        setCurrentUser(null);
      })
      .finally(() => {
        setAuthChecking(false);
      });
  }, []);

  useEffect(() => {
    if (!currentUser) return;
    loadAll();
    const timer = setInterval(() => {
      api
        .getHabits()
        .then((res) => {
          setHabits(res.habits);
          if (res.alarms.length > 0) {
            for (const a of res.alarms) fireNotification(a.title, a.body);
            api.ackAlarms(res.alarms.map((a) => a.id)).catch(() => {});
          }
        })
        .catch(() => {});
    }, 60_000);
    return () => clearInterval(timer);
  }, [currentUser, loadAll, fireNotification]);

  // Apply theme & accent CSS variable
  useEffect(() => {
    const root = document.documentElement;
    if (settings.theme === 'dark') {
      root.classList.add('dark');
    } else {
      root.classList.remove('dark');
    }
    const accent = ACCENT_COLORS[settings.accentColor] || ACCENT_COLORS.indigo;
    root.style.setProperty('--accent-color', accent.hex);
  }, [settings.theme, settings.accentColor]);

  async function handleToggleTheme() {
    const nextTheme = settings.theme === 'dark' ? 'light' : 'dark';
    setSettings((prev) => ({ ...prev, theme: nextTheme }));
    try {
      await api.updateSettings({ theme: nextTheme });
    } catch (err) {
      console.error(err);
    }
  }

  async function handleQuickAdd(text: string) {
    const { event } = await api.quickAddEvent(text);
    setEvents((prev) => [...prev, event]);
    setAnchorDate(new Date(event.startTime));
    setActiveModule('calendar');
  }

  async function handleToggleCalendar(cal: CalendarDTO) {
    const nextVisible = !cal.isVisible;
    setCalendars((prev) =>
      prev.map((c) => (c.id === cal.id ? { ...c, isVisible: nextVisible } : c))
    );
    await api.updateCalendar(cal.id, { isVisible: nextVisible });
  }

  async function handleSaveEvent(data: {
    id?: string;
    calendarId: string;
    title: string;
    description: string;
    startTime: string;
    endTime: string;
    status: EventStatus;
  }) {
    if (data.id) {
      const { event } = await api.updateEvent(data.id, data);
      setEvents((prev) => prev.map((e) => (e.id === event.id ? event : e)));
    } else {
      const { event } = await api.createEvent(data);
      setEvents((prev) => [...prev, event]);
    }
  }

  async function handleDeleteEvent(id: string) {
    await api.deleteEvent(id);
    setEvents((prev) => prev.filter((e) => e.id !== id));
  }

  async function handleToggleEventStatus(evt: CalendarEventDTO) {
    const nextStatus: EventStatus =
      evt.status === 'completed' ? 'scheduled' : 'completed';
    const { event } = await api.updateEvent(evt.id, { status: nextStatus });
    setEvents((prev) => prev.map((e) => (e.id === event.id ? event : e)));
  }

  async function handleCreateCalendar(data: {
    name: string;
    color: string;
    type: CalendarType;
  }) {
    const { calendar } = await api.createCalendar(data);
    setCalendars((prev) => [...prev, calendar]);
  }

  async function handleSaveSettings(next: Partial<AppSettingsDTO>) {
    const { settings: updated } = await api.updateSettings(next);
    setSettings(updated);
  }

  const lcStreak = habits.find((h) => h.type === 'leetcode')?.streak ?? 0;
  const ghStreak = habits.find((h) => h.type === 'github')?.streak ?? 0;

  const handleSignOut = async () => {
    try {
      await api.signOut();
    } catch {
      // ignore signout network error
    } finally {
      setAuthToken(null);
      setCurrentUser(null);
      setCalendars([]);
      setEvents([]);
      setExamPlans([]);
      setHabits([]);
      setApplications([]);
      setJobs([]);
    }
  };

  if (authChecking) {
    return (
      <div className="h-screen flex items-center justify-center bg-[#FAF9F7] dark:bg-[#111113] text-xs text-zinc-500">
        Loading Cadence...
      </div>
    );
  }

  const isDesktopApp = Boolean(
    typeof window !== 'undefined' &&
      (window.cadenceDesktop?.isElectron ||
        navigator.userAgent.toLowerCase().includes('electron'))
  );

  const isMobileApp = Boolean(
    typeof window !== 'undefined' &&
      ((window as unknown as { Capacitor?: { isNativePlatform?: () => boolean } }).Capacitor
        ?.isNativePlatform?.() ||
        window.location.protocol === 'capacitor:' ||
        import.meta.env.VITE_MOBILE_APP === '1')
  );

  if (!currentUser) {
    if (isDesktopApp || isMobileApp) {
      return (
        <DesktopAuthScreen
          theme={settings.theme}
          isMobile={isMobileApp}
          onToggleTheme={() =>
            setSettings((prev) => ({
              ...prev,
              theme: prev.theme === 'dark' ? 'light' : 'dark',
            }))
          }
          onAuthenticated={(user) => {
            setCurrentUser(user);
            setActiveModule('calendar');
          }}
        />
      );
    }

    return (
      <LandingPage
        theme={settings.theme}
        onToggleTheme={() =>
          setSettings((prev) => ({
            ...prev,
            theme: prev.theme === 'dark' ? 'light' : 'dark',
          }))
        }
        onAuthenticated={(user) => {
          setCurrentUser(user);
          setActiveModule('calendar');
        }}
      />
    );
  }

  return (
    <div className="h-screen w-screen flex flex-col overflow-hidden bg-[#FAF9F7] dark:bg-[#111113] text-zinc-900 dark:text-zinc-100">
      <TopBar
        theme={settings.theme}
        onToggleTheme={handleToggleTheme}
        onQuickAdd={handleQuickAdd}
        onOpenNewEvent={() =>
          setEventModalState({ open: true, startIso: new Date().toISOString() })
        }
        onOpenSettings={() => setSettingsModalOpen(true)}
        onOpenDonate={() => setDonateModalOpen(true)}
        showWebDownload={!isDesktopApp && !isMobileApp}
        userInitials={settings.userInitials}
        apiConnected={apiConnected}
        leetcodeStreak={lcStreak}
        githubStreak={ghStreak}
        onSignOut={handleSignOut}
        onToggleMobileNav={() => setMobileNavOpen((v) => !v)}
      />

      <div className="flex-1 flex min-h-0 overflow-hidden">
        <LeftSidebar
          collapsed={leftCollapsed}
          onToggleCollapse={() => setLeftCollapsed((c) => !c)}
          activeModule={activeModule}
          onSelectModule={setActiveModule}
          isAdmin={currentUser.role === 'admin'}
          calendars={calendars}
          examPlans={examPlans}
          habits={habits}
          applications={applications}
          jobs={jobs}
          onToggleCalendar={handleToggleCalendar}
          onOpenNewCalendar={() => setCalendarModalOpen(true)}
          mobileOpen={mobileNavOpen}
          onCloseMobile={() => setMobileNavOpen(false)}
        />

        <div className="cadence-main-stage flex-1 flex min-w-0 min-h-0 overflow-hidden">
        <ErrorBoundary key={activeModule} onReset={() => setActiveModule('calendar')}>
        <Suspense
          fallback={
            <div className="flex-1 flex items-center justify-center bg-white dark:bg-[#111113] text-xs text-zinc-400">
              Loading module...
            </div>
          }
        >
        {activeModule === 'calendar' ? (
          <CalendarGrid
            view={viewMode}
            onChangeView={setViewMode}
            anchorDate={anchorDate}
            onChangeAnchorDate={setAnchorDate}
            events={events}
            calendars={calendars}
            onClickSlot={(startIso) =>
              setEventModalState({ open: true, startIso })
            }
            onClickEvent={(evt) =>
              setEventModalState({ open: true, event: evt })
            }
            onToggleEventStatus={handleToggleEventStatus}
            onResetCalendar={async () => {
              await api.resetEvents();
              await loadAll();
            }}
          />
        ) : activeModule === 'todo' ? (
          <TodoListView
            events={events}
            calendars={calendars}
            examPlans={examPlans}
            habits={habits}
            applications={applications}
            onRefreshAll={loadAll}
            onOpenCalendar={() => setActiveModule('calendar')}
          />
        ) : activeModule === 'exam_planner' ? (
          <ExamPlannerView
            plans={examPlans}
            hasGeminiKey={Boolean(settings.geminiApiKey)}
            onRefreshAll={loadAll}
            onOpenCalendar={() => setActiveModule('calendar')}
            onOpenSettings={() => setSettingsModalOpen(true)}
          />
        ) : activeModule === 'habit_alarm' ? (
          <CodingHabitsView
            habits={habits}
            leetcodeUsername={settings.leetcodeUsername}
            githubUsername={settings.githubUsername}
            habitWarningTime={settings.habitWarningTime}
            onRefreshAll={loadAll}
            onOpenSettings={() => setSettingsModalOpen(true)}
            onFireNotification={fireNotification}
          />
        ) : activeModule === 'crm' ? (
          <InternshipCrmView
            applications={applications}
            onRefreshAll={loadAll}
          />
        ) : activeModule === 'scraper' ? (
          <JobScraperView
            jobs={jobs}
            resumeSkills={settings.resumeSkills}
            hasFirecrawlKey={Boolean(settings.firecrawlApiKey)}
            onOpenSettings={() => setSettingsModalOpen(true)}
            onRefreshAll={loadAll}
          />
        ) : activeModule === 'admin' && currentUser.role === 'admin' ? (
          <AdminDashboardView currentUserId={currentUser.id} />
        ) : (
          <ModulePlaceholder
            module={activeModule}
            onBackToCalendar={() => setActiveModule('calendar')}
          />
        )}
        </Suspense>
        </ErrorBoundary>
        </div>

        <RightSidebar
          collapsed={rightCollapsed}
          onToggleCollapse={() => setRightCollapsed((c) => !c)}
          events={events}
          examPlans={examPlans}
          habits={habits}
          applications={applications}
          jobs={jobs}
          onRebalanceExam={async (planId) => {
            await api.rebalanceExamPlan(planId);
            await loadAll();
          }}
          onSaveJobToCrm={async (jobId) => {
            await api.saveJobToCrm(jobId);
            await loadAll();
          }}
          onScheduleJobApply={async (jobId) => {
            await api.scheduleJobApply(jobId);
            await loadAll();
          }}
          onNavigateModule={setActiveModule}
        />
      </div>

      {/* Mobile Floating Pill Dock */}
      <nav className="md:hidden fixed bottom-3 left-1/2 -translate-x-1/2 z-40 max-w-[calc(100vw-24px)] rounded-full border border-stone-200/90 dark:border-zinc-700/80 bg-white/90 dark:bg-[#161618]/90 backdrop-blur-xl shadow-lg shadow-black/15 dark:shadow-black/50 px-2 py-1.5 flex items-center gap-1 overflow-x-auto">
        {MODULES.map((m) => {
          const Icon = m.icon;
          const active = activeModule === m.id;
          return (
            <button
              key={m.id}
              type="button"
              onClick={() => setActiveModule(m.id)}
              className={`flex flex-col items-center justify-center px-3 py-1.5 rounded-full min-w-[52px] transition cursor-pointer ${
                active
                  ? 'text-zinc-900 dark:text-zinc-100 bg-stone-200/80 dark:bg-zinc-800 shadow-2xs'
                  : 'text-zinc-500 dark:text-zinc-400 hover:text-zinc-800 dark:hover:text-zinc-200'
              }`}
            >
              <Icon
                className="w-4 h-4"
                style={active ? { color: 'var(--accent-color)' } : undefined}
              />
              <span className="text-[10px] font-medium mt-0.5 truncate max-w-[56px]">
                {m.label.split(' ')[0]}
              </span>
            </button>
          );
        })}
      </nav>

      {eventModalState.open && (
        <EventModal
          calendars={calendars}
          initialEvent={eventModalState.event}
          initialStartIso={eventModalState.startIso}
          onClose={() => setEventModalState({ open: false })}
          onSave={handleSaveEvent}
          onDelete={handleDeleteEvent}
        />
      )}

      {calendarModalOpen && (
        <CalendarModal
          onClose={() => setCalendarModalOpen(false)}
          onSave={handleCreateCalendar}
        />
      )}

      {settingsModalOpen && (
        <SettingsModal
          settings={settings}
          onClose={() => setSettingsModalOpen(false)}
          onSave={handleSaveSettings}
        />
      )}

      <DonateModal
        open={donateModalOpen}
        onClose={() => setDonateModalOpen(false)}
      />
    </div>
  );
}
export default App;
