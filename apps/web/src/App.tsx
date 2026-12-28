import { useEffect, useState, useCallback, lazy, Suspense } from 'react';
import { AnimatePresence, MotionConfig, motion } from 'motion/react';
import { Sparkles, Download, X, Layers, Briefcase, Search, TrendingUp, Code2 } from 'lucide-react';
import { MOTION_SPRING, MOTION_VARIANTS } from './lib/motion';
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
  type ReleaseAnnouncementDTO,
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
import { MobileAccountDrawer } from './components/MobileAccountDrawer';
import { RightSidebar } from './components/RightSidebar';
import { CalendarGrid, type CalendarViewMode } from './components/CalendarGrid';
import {
  loadCalendarPreferences,
  type CalendarPreferences,
} from './lib/calendarViewport';
import { EventModal } from './components/EventModal';
import { CalendarModal } from './components/CalendarModal';
import { SettingsModal } from './components/SettingsModal';
import { UpdatePromptModal } from './components/UpdatePromptModal';
import { DonateModal } from './components/DonateModal';
import { ContactDeveloperModal } from './components/ContactDeveloperModal';
import { NotificationInboxModal } from './components/NotificationInboxModal';
import { VerificationReminderBanner } from './components/VerificationReminderBanner';
import { CadenceLogo } from './components/CadenceLogo';
import { ModulePlaceholder } from './components/ModulePlaceholder';
import { ErrorBoundary } from './components/ErrorBoundary';
import { AiAssistant } from './components/AiAssistant';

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
const MarketAnalysisView = lazy(() =>
  import('./components/MarketAnalysisView').then((m) => ({
    default: m.MarketAnalysisView,
  }))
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
  accentColor: 'emerald',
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
  const [calendarPrefs, setCalendarPrefs] = useState<CalendarPreferences>(() =>
    loadCalendarPreferences()
  );

  const [leftCollapsed, setLeftCollapsed] = useState(false);
  const [rightCollapsed, setRightCollapsed] = useState<boolean>(() => {
    try {
      const saved = localStorage.getItem('cadence_right_collapsed');
      if (saved !== null) return saved === 'true';
    } catch {
      // ignore
    }
    return true;
  });
  const toggleRightPanel = () => {
    setRightCollapsed((prev) => {
      const next = !prev;
      try {
        localStorage.setItem('cadence_right_collapsed', String(next));
      } catch {
        // ignore
      }
      return next;
    });
  };
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const [workspaceMenuOpen, setWorkspaceMenuOpen] = useState(false);
  const [aiAssistantOpen, setAiAssistantOpen] = useState(false);

  const [eventModalState, setEventModalState] = useState<{
    open: boolean;
    event?: CalendarEventDTO | null;
    startIso?: string | null;
  }>({ open: false });
  const [calendarModalOpen, setCalendarModalOpen] = useState(false);
  const [settingsModalOpen, setSettingsModalOpen] = useState(false);
  const [settingsFocusUpdates, setSettingsFocusUpdates] = useState(false);
  const [donateModalOpen, setDonateModalOpen] = useState(false);
  const [contactModalOpen, setContactModalOpen] = useState(false);
  const [notifInboxOpen, setNotifInboxOpen] = useState(false);
  const [releasePopup, setReleasePopup] = useState<ReleaseAnnouncementDTO | null>(null);
  const [gracePeriod, setGracePeriod] = useState<{
    active: boolean;
    expired: boolean;
    endsAt: string | null;
    daysRemaining: number;
  } | null>(null);

  const APP_VERSION = (import.meta.env.VITE_APP_VERSION || '').trim() || '0.1.6';
  const isNewerVersion = (announced: string, current: string): boolean => {
    const parse = (v: string) =>
      v
        .trim()
        .replace(/^v/i, '')
        .split('.')
        .map((n) => parseInt(n, 10) || 0);
    const a = parse(announced);
    const c = parse(current);
    const len = Math.max(a.length, c.length, 3);
    for (let i = 0; i < len; i++) {
      const av = a[i] ?? 0;
      const cv = c[i] ?? 0;
      if (av > cv) return true;
      if (av < cv) return false;
    }
    return false;
  };

  useEffect(() => {
    if (typeof document === 'undefined') return;
    const onVisibility = () => {
      document.documentElement.classList.toggle('cadence-paused', document.hidden);
    };
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      document.removeEventListener('visibilitychange', onVisibility);
      document.documentElement.classList.remove('cadence-paused');
    };
  }, []);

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
      // Firebase FCM is authoritative on Android when registered; do not emit
      // a duplicate local notification for server-managed reminders.
      if (localStorage.getItem('cadence_push_token')) {
        return;
      }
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
      const results = await Promise.allSettled([
        api.getCalendars(),
        api.getEvents(),
        api.getSettings(),
        api.getExamPlans(),
        api.getHabits(),
        api.getApplications(),
        api.getJobs(),
      ]);
      const [calRes, evtRes, setRes, planRes, habRes, appRes, jobRes] = results;
      const anySuccess = results.some((r) => r.status === 'fulfilled');
      if (!anySuccess) {
        setApiConnected(false);
        return;
      }
      if (calRes.status === 'fulfilled') setCalendars(calRes.value.calendars);
      if (evtRes.status === 'fulfilled') setEvents(evtRes.value.events);
      if (setRes.status === 'fulfilled') setSettings(setRes.value.settings);
      if (planRes.status === 'fulfilled') setExamPlans(planRes.value.plans);
      if (habRes.status === 'fulfilled') {
        setHabits(habRes.value.habits);
        if (habRes.value.alarms.length > 0) {
          for (const a of habRes.value.alarms) fireNotification(a.title, a.body);
          await api.ackAlarms(habRes.value.alarms.map((a) => a.id));
        }
      }
      if (appRes.status === 'fulfilled') setApplications(appRes.value.applications);
      if (jobRes.status === 'fulfilled') setJobs(jobRes.value.jobs);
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
        setGracePeriod(res.gracePeriod || null);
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

    const getLocalTodayKey = () => {
      const d = new Date();
      return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(
        d.getDate()
      ).padStart(2, '0')}`;
    };

    const runLocalAlarmCheck = async () => {
      try {
        // First get latest habits
        const res = await api.getHabits();
        let latestHabits = res.habits;
        setHabits(latestHabits);

        // Also deliver any server-queued alarms
        if (res.alarms.length > 0) {
          for (const a of res.alarms) fireNotification(a.title, a.body);
          api.ackAlarms(res.alarms.map((a) => a.id)).catch(() => {});
        }

        const now = new Date();
        const nowMins = now.getHours() * 60 + now.getMinutes();
        const todayKey = getLocalTodayKey();

        const dueHabits = latestHabits.filter((h) => {
          if (!h.alarmEnabled || h.currentCount >= h.targetCount) return false;
          const [hh, mm] = (h.warningTime || settings.habitWarningTime || '22:00')
            .split(':')
            .map((n) => parseInt(n, 10));
          if (Number.isNaN(hh) || Number.isNaN(mm)) return false;
          const warnMins = hh * 60 + mm;
          if (nowMins < warnMins) return false;
          try {
            return !localStorage.getItem(`cadence_alarm:${todayKey}:${h.id}`);
          } catch {
            return true;
          }
        });

        if (dueHabits.length > 0) {
          // Live-verify before firing so completed LeetCode/GitHub submissions don't false-alarm
          try {
            const verified = await api.verifyHabits();
            latestHabits = verified.habits;
            setHabits(latestHabits);
          } catch {
            // fall back to cached habit counts if offline/rate-limited
          }

          for (const h of latestHabits) {
            if (!h.alarmEnabled || h.currentCount >= h.targetCount) continue;
            const [hh, mm] = (h.warningTime || settings.habitWarningTime || '22:00')
              .split(':')
              .map((n) => parseInt(n, 10));
            if (Number.isNaN(hh) || Number.isNaN(mm)) continue;
            if (nowMins < hh * 60 + mm) continue;

            const storageKey = `cadence_alarm:${todayKey}:${h.id}`;
            try {
              if (localStorage.getItem(storageKey)) continue;
              localStorage.setItem(storageKey, '1');
            } catch {
              // ignore storage errors
            }

            fireNotification(
              `Reminder: ${h.name}`,
              `${h.currentCount}/${h.targetCount} completed today. Complete it before midnight to keep your ${h.streak}d streak!`
            );
          }
        }
      } catch {
        // ignore transient polling errors
      }
    };

    const timer = setInterval(runLocalAlarmCheck, 60_000);
    const initialCheck = setTimeout(runLocalAlarmCheck, 4_000);
    return () => {
      clearInterval(timer);
      clearTimeout(initialCheck);
    };
  }, [currentUser, loadAll, fireNotification, settings.habitWarningTime]);

  // Check for admin-triggered app release announcements (Desktop & Android apps only)
  useEffect(() => {
    if (!currentUser || (!isDesktopApp && !isMobileApp)) {
      setReleasePopup(null);
      return;
    }

    const checkRelease = async () => {
      try {
        const { announcement } = await api.getLatestRelease();
        if (!announcement || !isNewerVersion(announcement.version, APP_VERSION)) {
          setReleasePopup(null);
          return;
        }
        const snoozedId = sessionStorage.getItem('cadence_snoozed_release_id');
        if (snoozedId !== announcement.id) {
          setReleasePopup(announcement);
        }
        const notifiedId = sessionStorage.getItem('cadence_notified_release_id');
        if (notifiedId !== announcement.id) {
          sessionStorage.setItem('cadence_notified_release_id', announcement.id);
          fireNotification(
            `${announcement.title} (${announcement.version})`,
            announcement.notes || 'A new version of Cadence is ready to download.'
          );
        }
      } catch {
        // ignore transient network errors
      }
    };

    void checkRelease();
    const timer = setInterval(checkRelease, 5 * 60_000);
    const onFocus = () => void checkRelease();
    window.addEventListener('focus', onFocus);
    return () => {
      clearInterval(timer);
      window.removeEventListener('focus', onFocus);
    };
  }, [currentUser, fireNotification]);

  // Schedule native Android OS alarms for enabled incomplete habits so they fire even when app is closed
  useEffect(() => {
    const cap = (
      window as unknown as {
        Capacitor?: {
          isNativePlatform?: () => boolean;
          Plugins?: {
            LocalNotifications?: {
              checkPermissions: () => Promise<{ display: string }>;
              cancel: (opts: { notifications: Array<{ id: number }> }) => Promise<void>;
              schedule: (opts: {
                notifications: Array<{
                  id: number;
                  title: string;
                  body: string;
                  schedule: { at: Date; allowWhileIdle?: boolean };
                }>;
              }) => Promise<void>;
            };
          };
        };
      }
    ).Capacitor;

    const localNotifs = cap?.isNativePlatform?.()
      ? cap.Plugins?.LocalNotifications
      : undefined;
    if (!localNotifs || !currentUser) return;

    // One-time v0.1.6 migration & authoritative FCM guard:
    // Cancel all legacy Cadence local reminder IDs (9100..9199) so reminders
    // managed by Firebase FCM never fire twice on upgraded devices.
    const legacyCancelIds = Array.from({ length: 100 }, (_, idx) => ({ id: 9100 + idx }));
    const hasActiveFcmPush = Boolean(localStorage.getItem('cadence_push_token'));
    const hasPushPlugin = Boolean(
      (
        cap as unknown as {
          Plugins?: { PushNotifications?: unknown };
        }
      )?.Plugins?.PushNotifications
    );

    if (hasActiveFcmPush || hasPushPlugin) {
      void localNotifs.cancel({ notifications: legacyCancelIds }).catch(() => {});
      try {
        localStorage.setItem('cadence_local_notif_migrated_v016', '1');
      } catch {
        // ignore storage errors
      }
      return;
    }

    (async () => {
      try {
        const perm = await localNotifs.checkPermissions();
        if (perm.display !== 'granted') return;

        const cancelIds = Array.from({ length: 20 }, (_, idx) => ({ id: 9100 + idx }));
        await localNotifs.cancel({ notifications: cancelIds }).catch(() => {});

        const now = new Date();
        const toSchedule: Array<{
          id: number;
          title: string;
          body: string;
          schedule: { at: Date; allowWhileIdle?: boolean };
        }> = [];

        habits.slice(0, 20).forEach((h, idx) => {
          if (!h.alarmEnabled || h.currentCount >= h.targetCount) return;
          const [hh, mm] = (h.warningTime || settings.habitWarningTime || '22:00')
            .split(':')
            .map((n) => parseInt(n, 10));
          if (Number.isNaN(hh) || Number.isNaN(mm)) return;

          const fireAt = new Date(now);
          fireAt.setHours(hh, mm, 0, 0);
          if (fireAt.getTime() <= now.getTime()) return;

          toSchedule.push({
            id: 9100 + idx,
            title: `Reminder: ${h.name}`,
            body: `${h.currentCount}/${h.targetCount} completed today. Keep your ${h.streak}d streak alive!`,
            schedule: { at: fireAt, allowWhileIdle: true },
          });
        });

        if (toSchedule.length > 0) {
          await localNotifs.schedule({ notifications: toSchedule });
        }
      } catch {
        // ignore native scheduling errors
      }
    })();
  }, [currentUser, habits, settings.habitWarningTime]);

  // Apply theme & accent CSS variable
  useEffect(() => {
    const root = document.documentElement;
    if (settings.theme === 'dark') {
      root.classList.add('dark');
    } else {
      root.classList.remove('dark');
    }
    const accent = ACCENT_COLORS.emerald;
    root.style.setProperty('--accent-color', accent.hex);
  }, [settings.theme, settings.accentColor]);

  async function handleQuickAdd(text: string): Promise<string> {
    const res = await api.quickAddEvent(text);
    const createdList = res.events ?? (res.event ? [res.event] : []);
    await loadAll();
    if (createdList[0]) {
      setAnchorDate(new Date(createdList[0].startTime));
    }
    setActiveModule('calendar');
    const count = res.createdCount ?? createdList.length;
    const skipped = res.skippedDuplicates ?? 0;
    if (count === 0 && skipped > 0) {
      return `All ${skipped} event(s) already exist (duplicates skipped).`;
    }
    return skipped > 0
      ? `Created ${count} event(s) (${skipped} duplicate(s) skipped).`
      : `Created ${count} event(s) on your calendar.`;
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

  // Native Android FCM Push Notification Registration & Deep-Link Handling
  useEffect(() => {
    if (!currentUser) return;
    const cap = (
      window as unknown as {
        Capacitor?: {
          isNativePlatform?: () => boolean;
          Plugins?: {
            PushNotifications?: {
              checkPermissions: () => Promise<{ receive: string }>;
              requestPermissions: () => Promise<{ receive: string }>;
              register: () => Promise<void>;
              addListener: (
                event: string,
                cb: (data: Record<string, unknown>) => void
              ) => Promise<{ remove: () => Promise<void> }>;
            };
          };
        };
      }
    ).Capacitor;

    const push = cap?.isNativePlatform?.() ? cap.Plugins?.PushNotifications : undefined;
    if (!push) return;

    const handles: Array<{ remove: () => Promise<void> }> = [];
    (async () => {
      try {
        let perm = await push.checkPermissions();
        if (perm.receive === 'prompt' || perm.receive === 'prompt-with-rationale') {
          perm = await push.requestPermissions();
        }
        if (perm.receive !== 'granted') return;

        handles.push(
          await push.addListener('registration', (tokenData) => {
            const token = String(tokenData.value || '').trim();
            if (!token) return;
            localStorage.setItem('cadence_push_token', token);
            // Cancel any legacy local reminders (9100..9199) immediately on FCM registration/refresh.
            const localNotifs = (
              cap as unknown as {
                Plugins?: {
                  LocalNotifications?: {
                    cancel: (opts: { notifications: Array<{ id: number }> }) => Promise<void>;
                  };
                };
              }
            )?.Plugins?.LocalNotifications;
            if (localNotifs) {
              void localNotifs
                .cancel({
                  notifications: Array.from({ length: 100 }, (_, idx) => ({ id: 9100 + idx })),
                })
                .catch(() => {});
            }
            void api
              .registerPushDevice({
                token,
                platform: 'android',
                deviceName: 'Cadence Android',
                appVersion: APP_VERSION,
              })
              .catch(() => {});
          })
        );

        handles.push(
          await push.addListener('pushNotificationActionPerformed', (action) => {
            const notif = (action.notification || {}) as {
              data?: { deepLinkModule?: string; externalUrl?: string };
            };
            const target = notif.data?.deepLinkModule;
            const externalUrl = notif.data?.externalUrl;
            if (
              target === 'app_update' ||
              target === 'open_updater' ||
              (typeof externalUrl === 'string' &&
                externalUrl.startsWith('https://github.com/adityasinhaa01/cadence-ai/releases'))
            ) {
              setSettingsFocusUpdates(true);
              setSettingsModalOpen(true);
              return;
            }
            if (target === 'verify_email') {
              setSettingsFocusUpdates(false);
              setSettingsModalOpen(true);
              return;
            }
            if (target) {
              sessionStorage.setItem('cadence_pending_deeplink', target);
              setActiveModule(target as ActiveModule);
            }
          })
        );

        const pendingDeepLink = sessionStorage.getItem('cadence_pending_deeplink') as
          | ActiveModule
          | null;
        if (pendingDeepLink) {
          sessionStorage.removeItem('cadence_pending_deeplink');
          setActiveModule(pendingDeepLink);
        }

        await push.register();
      } catch {
        // ignore if google-services.json is not bundled yet
      }
    })();

    return () => {
      for (const h of handles) {
        void h.remove().catch(() => {});
      }
    };
  }, [currentUser]);

  const handleSignOut = async () => {
    try {
      const pushToken = localStorage.getItem('cadence_push_token');
      await api.signOut(pushToken || undefined);
      if (pushToken) {
        await api.unregisterPushDevice(pushToken).catch(() => {});
        localStorage.removeItem('cadence_push_token');
      }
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
      <div className="h-screen flex flex-col items-center justify-center gap-4 bg-[#FAF9F7] dark:bg-[#111113] text-xs text-zinc-500">
        <div className="relative w-14 h-14 rounded-2xl border border-stone-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 flex items-center justify-center shadow-lg animate-cadence-ring">
          <CadenceLogo className="w-8 h-8 animate-cadence-float" />
        </div>
        <div className="w-36 h-1.5 rounded-full bg-stone-200 dark:bg-zinc-800 overflow-hidden">
          <div className="h-full w-full cadence-skeleton rounded-full" />
        </div>
        <span className="font-medium text-zinc-500 dark:text-zinc-400 animate-pulse">
          Loading Cadence…
        </span>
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
    <MotionConfig reducedMotion="user">
    <div className="h-screen w-screen flex flex-col overflow-hidden bg-[var(--bg-app)] text-[var(--text-primary)]">
      <TopBar
        onQuickAdd={handleQuickAdd}
        onOpenNewEvent={() =>
          setEventModalState({ open: true, startIso: new Date().toISOString() })
        }
        onOpenSettings={() => setSettingsModalOpen(true)}
        onOpenDonate={() => setDonateModalOpen(true)}
        onOpenContact={() => setContactModalOpen(true)}
        onSignOut={handleSignOut}
        theme={settings.theme}
        onToggleTheme={() =>
          void handleSaveSettings({
            theme: settings.theme === 'dark' ? 'light' : 'dark',
          })
        }
        onToggleRightPanel={toggleRightPanel}
        rightPanelOpen={!rightCollapsed}
        onOpenCodingNotifications={() => setNotifInboxOpen(true)}
        hasHabitWarning={habits.some((h) => h.lastStatus === 'warning')}
        currentUser={currentUser}
        showWebDownload={!isDesktopApp && !isMobileApp}
        isMobileApp={isMobileApp}
        apiConnected={apiConnected}
        leetcodeStreak={lcStreak}
        githubStreak={ghStreak}
        onToggleMobileNav={() => setMobileNavOpen((v) => !v)}
      />

      {!currentUser.emailVerified && (
        <VerificationReminderBanner
          user={currentUser}
          gracePeriod={gracePeriod}
          onUserUpdated={(updated) => setCurrentUser(updated)}
        />
      )}

      <div className="flex-1 flex min-h-0 overflow-hidden">
        <LeftSidebar
          collapsed={leftCollapsed}
          onToggleCollapse={() => setLeftCollapsed((c) => !c)}
          activeModule={activeModule}
          onSelectModule={setActiveModule}
          isAdmin={currentUser.role === 'admin'}
          calendars={calendars}
          onToggleCalendar={handleToggleCalendar}
          onDeleteCalendar={async (cal) => {
            await api.deleteCalendar(cal.id);
            await loadAll();
          }}
          onOpenNewCalendar={() => setCalendarModalOpen(true)}
          mobileOpen={mobileNavOpen}
          onCloseMobile={() => setMobileNavOpen(false)}
          currentUser={currentUser}
          userInitials={settings.userInitials}
          apiConnected={apiConnected}
          onOpenSettings={() => setSettingsModalOpen(true)}
          onSignOut={handleSignOut}
          onOpenDonate={() => setDonateModalOpen(true)}
        />

        <MobileAccountDrawer
          open={mobileNavOpen}
          onClose={() => setMobileNavOpen(false)}
          currentUser={currentUser}
          settings={settings}
          apiConnected={apiConnected}
          appVersion={APP_VERSION}
          habits={habits}
          events={events}
          examPlans={examPlans}
          isAdmin={currentUser.role === 'admin'}
          onOpenModule={setActiveModule}
          onOpenSettings={() => setSettingsModalOpen(true)}
          onOpenDonate={() => setDonateModalOpen(true)}
          onOpenContact={() => setContactModalOpen(true)}
          onSignOut={handleSignOut}
        />

        <motion.div
          key={activeModule}
          initial={MOTION_VARIANTS.moduleView.initial}
          animate={MOTION_VARIANTS.moduleView.animate}
          transition={MOTION_VARIANTS.moduleView.transition}
          className="cadence-main-stage flex-1 flex min-w-0 min-h-0 overflow-hidden"
        >
        <ErrorBoundary key={activeModule} onReset={() => setActiveModule('calendar')}>
        <Suspense
          fallback={
            <div className="flex-1 p-5 sm:p-8 bg-white dark:bg-[#111113] space-y-4">
              <div className="h-7 w-48 rounded-lg cadence-skeleton" />
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <div className="h-28 rounded-2xl cadence-skeleton" />
                <div className="h-28 rounded-2xl cadence-skeleton" />
                <div className="h-28 rounded-2xl cadence-skeleton" />
              </div>
              <div className="h-64 rounded-2xl cadence-skeleton" />
            </div>
          }
        >
        {activeModule === 'calendar' ? (
          <CalendarGrid
            view={viewMode}
            onChangeView={setViewMode}
            anchorDate={anchorDate}
            onChangeAnchorDate={setAnchorDate}
            calendarPrefs={calendarPrefs}
            onChangeCalendarPrefs={setCalendarPrefs}
            events={events}
            calendars={calendars}
            onClickSlot={(startIso) =>
              setEventModalState({ open: true, startIso })
            }
            onClickEvent={(evt) =>
              setEventModalState({ open: true, event: evt })
            }
            onToggleEventStatus={handleToggleEventStatus}
            onToggleCalendar={handleToggleCalendar}
            onDeleteCalendar={async (cal) => {
              await api.deleteCalendar(cal.id);
              await loadAll();
            }}
            onOpenNewCalendar={() => setCalendarModalOpen(true)}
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
        ) : activeModule === 'market' ? (
          <MarketAnalysisView
            hasFirecrawlKey={Boolean(settings.firecrawlApiKey)}
            hasGeminiKey={Boolean(settings.geminiApiKey)}
            onOpenSettings={() => setSettingsModalOpen(true)}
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
        </motion.div>

        <RightSidebar
          collapsed={rightCollapsed}
          onToggleCollapse={toggleRightPanel}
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

      {/* Mobile Workspace Popover Menu */}
      <AnimatePresence>
        {workspaceMenuOpen && (
          <>
            <motion.button
              type="button"
              aria-label="Close workspace menu"
              initial={MOTION_VARIANTS.backdrop.initial}
              animate={MOTION_VARIANTS.backdrop.animate}
              exit={MOTION_VARIANTS.backdrop.exit}
              transition={MOTION_VARIANTS.backdrop.transition}
              onClick={() => setWorkspaceMenuOpen(false)}
              className="md:hidden fixed inset-0 z-40 bg-black/25"
            />
            <motion.div
              initial={MOTION_VARIANTS.popover.initial}
              animate={MOTION_VARIANTS.popover.animate}
              exit={MOTION_VARIANTS.popover.exit}
              transition={MOTION_VARIANTS.popover.transition}
              style={{ transformOrigin: 'bottom center' }}
              className="md:hidden fixed bottom-[76px] left-1/2 -translate-x-1/2 z-50 w-64 rounded-2xl border border-stone-200/90 dark:border-zinc-700/80 bg-white/95 dark:bg-[#161618]/95 backdrop-blur-xl shadow-2xl p-1.5 space-y-1"
            >
              {[
                { id: 'habit_alarm' as ActiveModule, label: 'Coding & Habits', desc: 'LeetCode, GitHub & streaks', icon: Code2 },
                { id: 'crm' as ActiveModule, label: 'CRM', desc: 'Internship pipeline', icon: Briefcase },
                { id: 'scraper' as ActiveModule, label: 'Jobs', desc: 'Role scraper', icon: Search },
                { id: 'market' as ActiveModule, label: 'Market Intel', desc: 'Trends & skill gap', icon: TrendingUp },
              ].map((item) => {
                const Icon = item.icon;
                const active = activeModule === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => {
                      setActiveModule(item.id);
                      setWorkspaceMenuOpen(false);
                    }}
                    className={`w-full px-3 py-2 rounded-xl flex items-center gap-2.5 text-left transition cursor-pointer ${
                      active
                        ? 'bg-stone-200/80 dark:bg-zinc-800 text-zinc-900 dark:text-zinc-100'
                        : 'text-zinc-700 dark:text-zinc-300 hover:bg-stone-100 dark:hover:bg-zinc-800/70'
                    }`}
                  >
                    <Icon
                      className="w-4 h-4 shrink-0"
                      style={active ? { color: 'var(--accent-color)' } : undefined}
                    />
                    <div className="min-w-0">
                      <div className="text-xs font-semibold leading-tight">{item.label}</div>
                      <div className="text-[10px] text-zinc-500 dark:text-zinc-400">{item.desc}</div>
                    </div>
                  </button>
                );
              })}
            </motion.div>
          </>
        )}
      </AnimatePresence>

      {/* Mobile Floating Pill Dock (symmetrical: Calendar, To-Do, [AI], Exam, Workspace) */}
      <nav
        className="md:hidden fixed left-1/2 -translate-x-1/2 z-40 max-w-[calc(100vw-20px)] rounded-full border border-stone-200/90 dark:border-zinc-700/80 bg-white/90 dark:bg-[#161618]/90 backdrop-blur-xl shadow-lg shadow-black/15 dark:shadow-black/50 px-2 py-1 flex items-center gap-0.5 sm:gap-1"
        style={{ bottom: 'calc(0.75rem + env(safe-area-inset-bottom, 0px))' }}
      >
        {MODULES.filter((m) => m.id === 'calendar' || m.id === 'todo').map((m) => {
          const Icon = m.icon;
          const active = activeModule === m.id && !workspaceMenuOpen && !aiAssistantOpen;
          return (
            <button
              key={m.id}
              type="button"
              onClick={() => {
                setActiveModule(m.id);
                setWorkspaceMenuOpen(false);
                setAiAssistantOpen(false);
              }}
              className={`relative z-[1] flex flex-col items-center justify-center px-2.5 py-1.5 rounded-full min-w-[50px] transition cursor-pointer ${
                active
                  ? 'text-zinc-900 dark:text-zinc-100'
                  : 'text-zinc-500 dark:text-zinc-400 hover:text-zinc-800 dark:hover:text-zinc-200'
              }`}
            >
              {active && (
                <motion.span
                  layoutId="mobile-dock-active"
                  transition={MOTION_SPRING.snappy}
                  className="absolute inset-0 z-0 rounded-full bg-stone-200/80 dark:bg-zinc-800 shadow-2xs"
                />
              )}
              <Icon
                className="w-4 h-4 relative z-10"
                style={active ? { color: 'var(--accent-color)' } : undefined}
              />
              <span className="text-[10px] font-medium mt-0.5 truncate max-w-[52px] relative z-10">
                {m.label.split(' ')[0]}
              </span>
            </button>
          );
        })}

        {/* Prominent Elevated Central AI Assistant Button (always above sliding indicator) */}
        <motion.button
          type="button"
          whileTap={{ scale: 0.93 }}
          onClick={() => {
            setWorkspaceMenuOpen(false);
            setAiAssistantOpen(true);
          }}
          aria-label="Open Cadence AI Assistant"
          className="relative z-30 flex flex-col items-center justify-center w-[60px] h-[60px] -mt-5 -mb-1 mx-1 rounded-full text-white shadow-lg shadow-emerald-950/20 dark:shadow-black/50 ring-[3px] ring-white dark:ring-[#161618] border border-emerald-500/40 dark:border-emerald-400/30 cursor-pointer shrink-0 transition-transform"
          style={{ backgroundColor: 'var(--accent-color)' }}
        >
          <Sparkles className="w-5 h-5 text-white" />
          <span className="text-[10px] font-semibold leading-none mt-0.5 text-white tracking-tight">AI</span>
        </motion.button>

        {MODULES.filter((m) => m.id === 'exam_planner').map((m) => {
          const Icon = m.icon;
          const active = activeModule === m.id && !workspaceMenuOpen && !aiAssistantOpen;
          return (
            <button
              key={m.id}
              type="button"
              onClick={() => {
                setActiveModule(m.id);
                setWorkspaceMenuOpen(false);
                setAiAssistantOpen(false);
              }}
              className={`relative z-[1] flex flex-col items-center justify-center px-2.5 py-1.5 rounded-full min-w-[50px] transition cursor-pointer ${
                active
                  ? 'text-zinc-900 dark:text-zinc-100'
                  : 'text-zinc-500 dark:text-zinc-400 hover:text-zinc-800 dark:hover:text-zinc-200'
              }`}
            >
              {active && (
                <motion.span
                  layoutId="mobile-dock-active"
                  transition={MOTION_SPRING.snappy}
                  className="absolute inset-0 z-0 rounded-full bg-stone-200/80 dark:bg-zinc-800 shadow-2xs"
                />
              )}
              <Icon
                className="w-4 h-4 relative z-10"
                style={active ? { color: 'var(--accent-color)' } : undefined}
              />
              <span className="text-[10px] font-medium mt-0.5 truncate max-w-[52px] relative z-10">
                {m.label.split(' ')[0]}
              </span>
            </button>
          );
        })}

        {(() => {
          const wsActive =
            workspaceMenuOpen ||
            activeModule === 'habit_alarm' ||
            activeModule === 'crm' ||
            activeModule === 'scraper' ||
            activeModule === 'market';
          return (
            <button
              type="button"
              onClick={() => setWorkspaceMenuOpen((v) => !v)}
              className={`relative z-[1] flex flex-col items-center justify-center px-2.5 py-1.5 rounded-full min-w-[52px] transition cursor-pointer ${
                wsActive
                  ? 'text-zinc-900 dark:text-zinc-100'
                  : 'text-zinc-500 dark:text-zinc-400 hover:text-zinc-800 dark:hover:text-zinc-200'
              }`}
            >
              {wsActive && (
                <motion.span
                  layoutId="mobile-dock-active"
                  transition={MOTION_SPRING.snappy}
                  className="absolute inset-0 z-0 rounded-full bg-stone-200/80 dark:bg-zinc-800 shadow-2xs"
                />
              )}
              <Layers
                className="w-4 h-4 relative z-10"
                style={wsActive ? { color: 'var(--accent-color)' } : undefined}
              />
              <span className="text-[10px] font-medium mt-0.5 truncate max-w-[56px] relative z-10">
                Workspace
              </span>
            </button>
          );
        })()}
      </nav>

      {/* Application-Wide AI Assistant (Desktop bottom-right floating + Mobile full-screen sheet) */}
      {!isMobileApp && (
        <AiAssistant
          mode="desktop"
          isOpen={aiAssistantOpen}
          onOpenChange={setAiAssistantOpen}
          context={{
            activeModule,
            selectedDate: anchorDate.toISOString().slice(0, 10),
            timezone: Intl.DateTimeFormat().resolvedOptions().timeZone || 'Asia/Kolkata',
          }}
          onNavigateModule={(mod) => setActiveModule(mod as ActiveModule)}
          onRefreshModules={() => {
            void loadAll();
          }}
        />
      )}
      <div className="md:hidden">
        <AiAssistant
          mode="mobile"
          isOpen={aiAssistantOpen}
          onOpenChange={setAiAssistantOpen}
          context={{
            activeModule,
            selectedDate: anchorDate.toISOString().slice(0, 10),
            timezone: Intl.DateTimeFormat().resolvedOptions().timeZone || 'Asia/Kolkata',
          }}
          onNavigateModule={(mod) => setActiveModule(mod as ActiveModule)}
          onRefreshModules={() => {
            void loadAll();
          }}
        />
      </div>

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

      <UpdatePromptModal
        onOpenSettingsUpdates={() => {
          setSettingsFocusUpdates(true);
          setSettingsModalOpen(true);
        }}
      />

      {settingsModalOpen && (
        <SettingsModal
          settings={settings}
          currentUser={currentUser}
          apiConnected={apiConnected}
          calendarPrefs={calendarPrefs}
          onSaveCalendarPrefs={setCalendarPrefs}
          focusUpdates={settingsFocusUpdates}
          onClose={() => {
            setSettingsModalOpen(false);
            setSettingsFocusUpdates(false);
          }}
          onSave={handleSaveSettings}
          onSignOut={handleSignOut}
        />
      )}

      <DonateModal
        open={donateModalOpen}
        onClose={() => setDonateModalOpen(false)}
        userName={currentUser?.name}
        userEmail={currentUser?.email}
      />

      <ContactDeveloperModal
        open={contactModalOpen}
        onClose={() => setContactModalOpen(false)}
      />

      <NotificationInboxModal
        open={notifInboxOpen}
        onClose={() => setNotifInboxOpen(false)}
        onNavigateModule={(mod) => setActiveModule(mod as ActiveModule)}
      />

      {releasePopup && (
        <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-2xs flex items-center justify-center p-4">
          <div className="w-full max-w-md max-h-[75vh] flex flex-col rounded-2xl border border-stone-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 shadow-2xl overflow-hidden">
            <div className="px-5 py-3.5 shrink-0 border-b border-stone-200 dark:border-zinc-800 flex items-center justify-between">
              <div className="flex items-center gap-2 min-w-0">
                <Sparkles className="w-4 h-4 text-indigo-500 shrink-0" />
                <span className="px-2 py-0.5 rounded-full text-[11px] font-semibold bg-indigo-500/15 text-indigo-600 dark:text-indigo-400 shrink-0">
                  {releasePopup.version}
                </span>
                <h3 className="text-sm font-semibold text-zinc-900 dark:text-zinc-100 truncate">
                  Update Available
                </h3>
              </div>
              <button
                type="button"
                onClick={() => {
                  sessionStorage.setItem('cadence_snoozed_release_id', releasePopup.id);
                  setReleasePopup(null);
                }}
                className="p-1 rounded-md text-zinc-400 hover:text-zinc-700 dark:hover:text-zinc-200 cursor-pointer shrink-0"
                aria-label="Remind me later"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-5 flex-1 min-h-0 overflow-y-auto space-y-2.5">
              <div className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">
                {releasePopup.title}
              </div>
              {releasePopup.notes && (
                <p className="text-xs text-zinc-600 dark:text-zinc-300 whitespace-pre-line leading-relaxed">
                  {releasePopup.notes}
                </p>
              )}
            </div>

            <div className="px-5 py-3 shrink-0 border-t border-stone-200 dark:border-zinc-800 bg-stone-50/70 dark:bg-zinc-950/60 flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => {
                  sessionStorage.setItem('cadence_snoozed_release_id', releasePopup.id);
                  setReleasePopup(null);
                }}
                className="px-3 py-1.5 rounded-lg text-xs font-medium text-zinc-600 dark:text-zinc-400 hover:bg-stone-200/70 dark:hover:bg-zinc-800 cursor-pointer"
              >
                Remind me later
              </button>
              <a
                href={releasePopup.downloadUrl}
                target="_blank"
                rel="noreferrer"
                onClick={() => {
                  sessionStorage.setItem('cadence_snoozed_release_id', releasePopup.id);
                  setReleasePopup(null);
                }}
                className="inline-flex items-center gap-1.5 px-4 py-1.5 rounded-lg text-xs font-semibold text-white hover:opacity-90"
                style={{ backgroundColor: 'var(--accent-color)' }}
              >
                <Download className="w-3.5 h-3.5" />
                Download
              </a>
            </div>
          </div>
        </div>
      )}
    </div>
    </MotionConfig>
  );
}
export default App;
