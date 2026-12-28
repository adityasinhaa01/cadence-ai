import React, { useEffect, useState, FormEvent } from 'react';
import { X, Bell, LogOut, FileText, Upload, Trash2, Download, RefreshCw } from 'lucide-react';
import {
  type AppSettingsDTO,
  type NotificationCategory,
  type NotificationPreferencesDTO,
  type NotificationTone,
  type ProviderConnectionState,
  type UserDTO,
  type VersionInfoDTO,
} from '@cadence/shared';
import { api } from '../lib/api';
import { detectClientPlatform, isNewerVersion } from '../lib/semver';
import {
  formatBytes,
  getNativeUpdater,
  getUpdateTestToken,
  resolvePlatformAsset,
  setUpdateTestToken,
  type UpdateProgressEvent,
} from '../lib/updater';
import { Checkbox, Dialog, Select, TimePicker } from './ui';
import {
  formatHourShort,
  loadCalendarPreferences,
  saveCalendarPreferences,
  type CalendarDensity,
  type CalendarPreferences,
} from '../lib/calendarViewport';

interface SettingsModalProps {
  settings: AppSettingsDTO;
  currentUser: UserDTO;
  apiConnected: boolean;
  calendarPrefs?: CalendarPreferences;
  onSaveCalendarPrefs?: (prefs: CalendarPreferences) => void;
  focusUpdates?: boolean;
  onClose: () => void;
  onSave: (data: Partial<AppSettingsDTO>) => Promise<void>;
  onSignOut: () => void;
}

interface DesktopUpdaterState {
  supported: boolean;
  mode: 'auto' | 'deb_manual' | 'macos_unsigned' | 'dev';
  platform: string;
  version: string;
  reason?: string;
}

interface DesktopUpdateStatusPayload {
  status: 'checking' | 'available' | 'not-available' | 'downloading' | 'downloaded' | 'cancelled' | 'error';
  version?: string;
  percent?: number;
  bytesPerSecond?: number;
  transferred?: number;
  total?: number;
  releaseNotes?: string;
  message?: string;
}

declare global {
  interface Window {
    cadenceDesktop?: {
      isElectron: boolean;
      notify: (title: string, body: string) => void;
      getToken?: () => string | null;
      setToken?: (token: string | null) => void;
      updater?: {
        getState: () => Promise<DesktopUpdaterState>;
        checkForUpdates: () => Promise<{ ok: boolean; state?: DesktopUpdaterState; version?: string; releaseNotes?: string; error?: string }>;
        downloadUpdate: () => Promise<{ ok: boolean; cancelled?: boolean; error?: string }>;
        cancelDownload: () => Promise<{ cancelled: boolean }>;
        quitAndInstall: () => Promise<{ ok: boolean; error?: string }>;
        onStatus: (cb: (payload: DesktopUpdateStatusPayload) => void) => () => void;
      };
    };
  }
}

export function SettingsModal({
  settings,
  currentUser,
  apiConnected,
  calendarPrefs: externalCalPrefs,
  onSaveCalendarPrefs,
  focusUpdates,
  onClose,
  onSave,
  onSignOut,
}: SettingsModalProps) {
  const [form, setForm] = useState<AppSettingsDTO>(settings);
  const [calForm, setCalForm] = useState<CalendarPreferences>(
    () => externalCalPrefs || loadCalendarPreferences()
  );
  const [saving, setSaving] = useState(false);
  const [resumeFileName, setResumeFileName] = useState<string | null>(null);
  const [resumeBusy, setResumeBusy] = useState(false);
  const [notifPrefs, setNotifPrefs] = useState<NotificationPreferencesDTO | null>(null);
  const [fcmConfigured, setFcmConfigured] = useState(false);
  const [testNotifStatus, setTestNotifStatus] = useState<string | null>(null);
  const [updateChecking, setUpdateChecking] = useState(false);
  const [updateInfo, setUpdateInfo] = useState<VersionInfoDTO | null>(null);
  const [updateError, setUpdateError] = useState<string | null>(null);
  const [nativeVersion, setNativeVersion] = useState<{ versionName: string; versionCode: number } | null>(null);
  const [updateProgress, setUpdateProgress] = useState<UpdateProgressEvent | null>(null);
  const [updateBusy, setUpdateBusy] = useState(false);
  const [needsInstallPermission, setNeedsInstallPermission] = useState(false);
  const [showReleaseNotes, setShowReleaseNotes] = useState(false);
  const [desktopUpdaterState, setDesktopUpdaterState] = useState<DesktopUpdaterState | null>(null);
  const [desktopUpdateStatus, setDesktopUpdateStatus] = useState<DesktopUpdateStatusPayload | null>(null);
  const [testChannelTokenInput, setTestChannelTokenInput] = useState<string>(() => getUpdateTestToken() || '');
  const [testChannelSaved, setTestChannelSaved] = useState<boolean>(() => Boolean(getUpdateTestToken()));
  const updatesSectionRef = React.useRef<HTMLDivElement | null>(null);
  const installedVersion =
    desktopUpdaterState?.version ||
    nativeVersion?.versionName ||
    (import.meta.env.VITE_APP_VERSION || '').trim() ||
    '0.1.6';
  const clientPlatform = detectClientPlatform();
  const nativeUpdater = getNativeUpdater();
  const desktopUpdater = typeof window !== 'undefined' ? window.cadenceDesktop?.updater : undefined;

  useEffect(() => {
    if (focusUpdates && updatesSectionRef.current) {
      updatesSectionRef.current.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }
  }, [focusUpdates]);

  useEffect(() => {
    if (!desktopUpdater) return;
    let active = true;
    desktopUpdater
      .getState()
      .then((s) => {
        if (active) setDesktopUpdaterState(s);
      })
      .catch(() => {});
    const unsubscribe = desktopUpdater.onStatus((payload) => {
      if (!active) return;
      setDesktopUpdateStatus(payload);
      if (payload.status === 'error' && payload.message) {
        setUpdateError(payload.message);
      }
      if (payload.status === 'downloaded' || payload.status === 'cancelled' || payload.status === 'error') {
        setUpdateBusy(false);
      }
    });
    return () => {
      active = false;
      unsubscribe();
    };
  }, [desktopUpdater]);

  useEffect(() => {
    if (!nativeUpdater) return;
    let active = true;
    nativeUpdater
      .getInstalledInfo()
      .then((info) => {
        if (active && info?.versionName) {
          setNativeVersion({ versionName: info.versionName, versionCode: info.versionCode });
        }
      })
      .catch(() => {});

    let permHandle: { remove: () => void | Promise<void> } | null = null;
    if (nativeUpdater.addListener) {
      Promise.resolve(
        nativeUpdater.addListener('installPermissionResumed', () => {
          if (active) {
            setNeedsInstallPermission(false);
            void nativeUpdater.installCachedApk().catch((err) => {
              if (active) setUpdateError(err instanceof Error ? err.message : 'Could not resume installer.');
            });
          }
        })
      )
        .then((h) => {
          permHandle = h;
        })
        .catch(() => {});
    }

    return () => {
      active = false;
      if (permHandle) {
        void Promise.resolve(permHandle.remove()).catch(() => {});
      }
    };
  }, [nativeUpdater]);

  const handleCheckUpdates = async () => {
    setUpdateChecking(true);
    setUpdateError(null);
    setNeedsInstallPermission(false);
    try {
      if (desktopUpdater && desktopUpdaterState?.mode === 'auto') {
        const res = await desktopUpdater.checkForUpdates();
        if (!res.ok && res.error) {
          setUpdateError(res.error);
        }
      } else {
        const info = await api.getVersionInfo({ testToken: getUpdateTestToken() });
        setUpdateInfo(info);
      }
    } catch {
      setUpdateError('Could not check for updates right now. Please try again later.');
    } finally {
      setUpdateChecking(false);
    }
  };

  const handleDesktopDownload = async () => {
    if (!desktopUpdater) return;
    setUpdateBusy(true);
    setUpdateError(null);
    const res = await desktopUpdater.downloadUpdate();
    if (!res.ok && !res.cancelled && res.error) {
      setUpdateError(res.error);
      setUpdateBusy(false);
    }
  };

  const handleNativeDownloadAndInstall = async (info: VersionInfoDTO) => {
    if (!nativeUpdater) return;
    const { asset, url } = resolvePlatformAsset(info, 'android');
    if (!url.startsWith('https://')) {
      setUpdateError('No valid HTTPS APK asset found for this release.');
      return;
    }

    setUpdateBusy(true);
    setUpdateError(null);
    setNeedsInstallPermission(false);
    setUpdateProgress({
      phase: 'downloading',
      progress: 0,
      bytesDownloaded: 0,
      totalBytes: asset?.size || -1,
      message: 'Starting download...',
    });

    let listenerHandle: { remove: () => void | Promise<void> } | null = null;
    try {
      if (nativeUpdater.addListener) {
        listenerHandle = await nativeUpdater.addListener('updateProgress', (ev) => {
          setUpdateProgress(ev);
        });
      }
      const res = await nativeUpdater.downloadAndInstallApk({
        url,
        expectedSha256: asset?.sha256 || null,
        expectedPackageName: 'com.cadence.app',
        minVersionCode: Math.max(info.androidVersionCode || 0, (nativeVersion?.versionCode || 0) + 1),
      });
      if (res.status === 'permission_required') {
        setNeedsInstallPermission(true);
      } else if (res.status === 'cancelled') {
        setUpdateProgress(null);
      }
    } catch (err) {
      setUpdateError(err instanceof Error ? err.message : 'Update download failed.');
      setUpdateProgress(null);
    } finally {
      setUpdateBusy(false);
      if (listenerHandle) {
        try {
          await listenerHandle.remove();
        } catch {}
      }
    }
  };

  const handleResumeInstallAfterPermission = async () => {
    if (!nativeUpdater) return;
    setUpdateError(null);
    try {
      const res = await nativeUpdater.installCachedApk();
      if (res.status === 'permission_required') {
        setNeedsInstallPermission(true);
        setUpdateError('Please allow "Install unknown apps" for Cadence first.');
      } else {
        setNeedsInstallPermission(false);
      }
    } catch (err) {
      setUpdateError(err instanceof Error ? err.message : 'Could not start installer.');
    }
  };
  const [geminiConn, setGeminiConn] = useState<{
    state: ProviderConnectionState;
    message?: string;
    lastVerifiedAt?: string;
    testing?: boolean;
  }>(() => ({
    state: settings.geminiApiKey?.trim() ? 'not_verified' : 'not_configured',
  }));
  const [firecrawlConn, setFirecrawlConn] = useState<{
    state: ProviderConnectionState;
    message?: string;
    lastVerifiedAt?: string;
    testing?: boolean;
  }>(() => ({
    state: settings.firecrawlApiKey?.trim() ? 'not_verified' : 'not_configured',
  }));

  useEffect(() => {
    // Load persisted connection statuses without triggering any external provider API call.
    api
      .getConnectionStatuses()
      .then((res) => {
        setGeminiConn({
          state: res.gemini.status,
          message: res.gemini.message,
          lastVerifiedAt: res.gemini.lastVerifiedAt,
          testing: false,
        });
        setFirecrawlConn({
          state: res.firecrawl.status,
          message: res.firecrawl.message,
          lastVerifiedAt: res.firecrawl.lastVerifiedAt,
          testing: false,
        });
      })
      .catch(() => {});
  }, [currentUser.id]);

  const runConnectionTest = async (provider: 'gemini' | 'firecrawl') => {
    const key = provider === 'gemini' ? form.geminiApiKey : form.firecrawlApiKey;
    const setter = provider === 'gemini' ? setGeminiConn : setFirecrawlConn;
    setter((prev) => ({ ...prev, testing: true }));
    try {
      const res = await api.testApiConnection(provider, key);
      setter({
        state: res.status,
        message: res.message,
        lastVerifiedAt: res.lastVerifiedAt,
        testing: false,
      });
    } catch {
      setter((prev) => ({
        state: prev.state === 'connected' ? 'stale' : 'unavailable',
        message: 'Backend request failed while testing connection.',
        lastVerifiedAt: prev.lastVerifiedAt,
        testing: false,
      }));
    }
  };

  const statusMeta = (state: ProviderConnectionState) => {
    switch (state) {
      case 'connected':
        return { label: 'Connected', cls: 'text-emerald-600 dark:text-emerald-400 bg-emerald-500/10 border-emerald-500/30' };
      case 'invalid_key':
        return { label: 'Invalid Key', cls: 'text-rose-600 dark:text-rose-400 bg-rose-500/10 border-rose-500/30' };
      case 'quota_exhausted':
        return { label: 'Credits Exhausted', cls: 'text-amber-600 dark:text-amber-400 bg-amber-500/10 border-amber-500/30' };
      case 'deprecated_endpoint':
        return { label: 'Endpoint Deprecated', cls: 'text-rose-600 dark:text-rose-400 bg-rose-500/10 border-rose-500/30' };
      case 'rate_limited':
        return { label: 'Rate Limited', cls: 'text-amber-600 dark:text-amber-400 bg-amber-500/10 border-amber-500/30' };
      case 'stale':
        return { label: 'Stale', cls: 'text-amber-600 dark:text-amber-400 bg-amber-500/10 border-amber-500/30' };
      case 'unavailable':
        return { label: 'Unavailable', cls: 'text-rose-600 dark:text-rose-400 bg-rose-500/10 border-rose-500/30' };
      case 'not_verified':
        return { label: 'Not Verified', cls: 'text-amber-600 dark:text-amber-400 bg-amber-500/10 border-amber-500/30' };
      default:
        return { label: 'Not Configured', cls: 'text-slate-500 dark:text-zinc-400 bg-slate-500/10 border-slate-500/20' };
    }
  };

  useEffect(() => {
    api
      .getResume()
      .then((res) => setResumeFileName(res.resume?.fileName || null))
      .catch(() => { });
    api
      .getNotificationPreferences()
      .then((res) => {
        setNotifPrefs(res.preferences);
        setFcmConfigured(res.fcm.configured);
      })
      .catch(() => { });
  }, []);

  const handleResumeFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setResumeBusy(true);
    try {
      const base64Content = await new Promise<string>((resolve, reject) => {
        const r = new FileReader();
        r.onload = () => {
          const s = String(r.result || '');
          const idx = s.indexOf(',');
          resolve(idx >= 0 ? s.slice(idx + 1) : s);
        };
        r.onerror = () => reject(new Error('Failed to read file'));
        r.readAsDataURL(file);
      });
      const res = await api.uploadResume({ fileName: file.name, base64Content });
      setResumeFileName(res.resume.fileName);
    } finally {
      setResumeBusy(false);
    }
  };

  const handleDeleteResume = async () => {
    setResumeBusy(true);
    try {
      await api.deleteResume();
      setResumeFileName(null);
    } finally {
      setResumeBusy(false);
    }
  };

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setSaving(true);
    try {
      saveCalendarPreferences(calForm);
      onSaveCalendarPrefs?.(calForm);
      if (notifPrefs) {
        await api.updateNotificationPreferences(notifPrefs).catch(() => { });
      }
      await onSave(form);
      onClose();
    } finally {
      setSaving(false);
    }
  }

  async function triggerTestNotification() {
    setTestNotifStatus('Sending test notification…');
    try {
      const res = await api.sendTestNotification('leetcode');
      if (res.delivered && res.item) {
        setTestNotifStatus(
          res.item.deliveryStatus === 'sent'
            ? 'Sent via FCM push & saved to Notification Inbox.'
            : 'Saved to Notification Inbox (no Android push token registered yet).'
        );
      } else {
        setTestNotifStatus(`Skipped: ${res.skippedReason || 'disabled'}`);
      }
    } catch (err) {
      setTestNotifStatus(err instanceof Error ? err.message : 'Test failed');
    }
    if (window.cadenceDesktop?.notify) {
      window.cadenceDesktop.notify(
        'Cadence Habit Alarm',
        'Test native desktop notification — ready for Milestone 3!'
      );
    } else if ('Notification' in window) {
      Notification.requestPermission().then((perm) => {
        if (perm === 'granted') {
          new Notification('Cadence Habit Alarm', {
            body: 'Test browser notification — ready for Milestone 3!',
          });
        }
      });
    }
  }

  return (
    <Dialog
      open={true}
      onClose={onClose}
      title="Settings & Preferences"
      maxWidthClass="max-w-lg"
    >
      <form onSubmit={handleSubmit} className="space-y-4">
        {/* Account & Profile Summary */}
        <div className="flex items-center justify-between gap-3 p-3 rounded-xl border border-stone-200/90 dark:border-zinc-800 bg-stone-50/70 dark:bg-zinc-950/60">
          <div className="flex items-center gap-3 min-w-0">
            <div className="relative w-10 h-10 rounded-full bg-zinc-900 dark:bg-zinc-100 text-white dark:text-zinc-900 text-xs font-semibold flex items-center justify-center shrink-0">
              {form.userInitials || currentUser.initials}
              <span
                className={`absolute -bottom-0.5 -right-0.5 w-3 h-3 rounded-full border-2 border-white dark:border-zinc-950 ${apiConnected ? 'bg-emerald-500' : 'bg-rose-500'
                  }`}
              />
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-1.5">
                <p className="text-xs font-semibold text-slate-900 dark:text-slate-100 truncate">
                  {form.userName || currentUser.name}
                </p>
                {currentUser.role === 'admin' && (
                  <span className="px-1.5 py-0.5 rounded text-[10px] font-medium bg-indigo-500/15 text-indigo-600 dark:text-indigo-400">
                    admin
                  </span>
                )}
              </div>
              <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                {currentUser.email}
              </p>
              <p className="text-[10px] text-slate-500 dark:text-zinc-400">
                {apiConnected ? 'Backend Connected' : 'Backend Disconnected'}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={() => {
              onClose();
              onSignOut();
            }}
            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-rose-200 dark:border-rose-500/30 bg-rose-50/80 dark:bg-rose-500/10 text-rose-600 dark:text-rose-400 text-xs font-medium hover:bg-rose-100 dark:hover:bg-rose-500/20 transition cursor-pointer shrink-0"
          >
            <LogOut className="w-3.5 h-3.5" />
            Sign out
          </button>
        </div>

        {/* Separate Connection Statuses */}
        <div className="p-2.5 rounded-xl border border-stone-200/90 dark:border-zinc-800 bg-stone-50/50 dark:bg-zinc-950/40 space-y-2">
          <div className="flex items-center justify-between text-[11px]">
            <span className="font-medium text-slate-600 dark:text-zinc-300">Cadence Backend</span>
            <span
              className={`px-2 py-0.5 rounded-full border text-[10px] font-medium ${
                apiConnected
                  ? 'text-emerald-600 dark:text-emerald-400 bg-emerald-500/10 border-emerald-500/30'
                  : 'text-rose-600 dark:text-rose-400 bg-rose-500/10 border-rose-500/30'
              }`}
            >
              {apiConnected ? 'Connected' : 'Disconnected'}
            </span>
          </div>
          {(
            [
              { id: 'gemini' as const, label: 'Gemini AI', state: geminiConn },
              { id: 'firecrawl' as const, label: 'Firecrawl', state: firecrawlConn },
            ] as const
          ).map((item) => {
            const meta = statusMeta(item.state.state);
            return (
              <div key={item.id} className="space-y-0.5">
                <div className="flex items-center justify-between gap-2 text-[11px]">
                  <span className="font-medium text-slate-600 dark:text-zinc-300">
                    {item.label}
                  </span>
                  <div className="flex items-center gap-1.5">
                    <span className={`px-2 py-0.5 rounded-full border text-[10px] font-medium ${meta.cls}`}>
                      {meta.label}
                    </span>
                    <button
                      type="button"
                      disabled={item.state.testing || !apiConnected}
                      onClick={() => runConnectionTest(item.id)}
                      className="px-2 py-0.5 rounded border border-stone-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 text-[10px] font-medium text-slate-700 dark:text-zinc-200 hover:bg-stone-100 dark:hover:bg-zinc-800 cursor-pointer disabled:opacity-50"
                    >
                      {item.state.testing ? 'Testing...' : 'Test'}
                    </button>
                  </div>
                </div>
                {(item.state.message || item.state.lastVerifiedAt) && (
                  <p className="text-[10px] text-slate-500 dark:text-zinc-400">
                    {item.state.message}
                    {item.state.lastVerifiedAt && (
                      <span className="ml-1 opacity-80">
                        · Last verified {new Date(item.state.lastVerifiedAt).toLocaleString()}
                      </span>
                    )}
                  </p>
                )}
              </div>
            );
          })}
        </div>

        {/* Profile */}
        <div className="grid grid-cols-3 gap-3">
          <div className="col-span-2">
            <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
              Your Name
            </label>
            <input
              type="text"
              value={form.userName}
              onChange={(e) => setForm({ ...form, userName: e.target.value })}
              className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-xs text-slate-900 dark:text-slate-100"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
              Initials
            </label>
            <input
              type="text"
              maxLength={4}
              value={form.userInitials}
              onChange={(e) =>
                setForm({ ...form, userInitials: e.target.value.toUpperCase() })
              }
              className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-xs text-slate-900 dark:text-slate-100"
            />
          </div>
        </div>

        <div className="h-px bg-slate-200 dark:bg-slate-800" />

        {/* Gemini AI */}
        <div className="space-y-3">
          <h4 className="text-xs font-semibold text-zinc-500 dark:text-zinc-400">
            Gemini AI
          </h4>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                Gemini API Key
              </label>
              <input
                type="password"
                value={form.geminiApiKey}
                onChange={(e) =>
                  setForm({ ...form, geminiApiKey: e.target.value })
                }
                placeholder="AIza..."
                className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-xs text-slate-900 dark:text-slate-100"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                Model
              </label>
              <input
                type="text"
                value={form.geminiModel}
                onChange={(e) =>
                  setForm({ ...form, geminiModel: e.target.value })
                }
                className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-xs text-slate-900 dark:text-slate-100"
              />
            </div>
          </div>
        </div>

        <div className="h-px bg-slate-200 dark:bg-slate-800" />

        {/* Firecrawl & Job Scraper */}
        <div className="space-y-3">
          <h4 className="text-xs font-semibold text-zinc-500 dark:text-zinc-400">
            Job Scraper &amp; Firecrawl (Optional)
          </h4>
          <div>
            <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
              Firecrawl API Key
            </label>
            <input
              type="password"
              value={form.firecrawlApiKey}
              onChange={(e) =>
                setForm({ ...form, firecrawlApiKey: e.target.value })
              }
              placeholder="fc-..."
              className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-xs text-slate-900 dark:text-slate-100"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
              Target Career Page URLs (one per line)
            </label>
            <textarea
              rows={2}
              value={form.firecrawlUrls}
              onChange={(e) =>
                setForm({ ...form, firecrawlUrls: e.target.value })
              }
              placeholder={'https://razorpay.com/jobs/\nhttps://www.zomato.com/careers'}
              className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-xs text-slate-900 dark:text-slate-100"
            />
          </div>
        </div>

        <div className="h-px bg-slate-200 dark:bg-slate-800" />

        {/* Coding & Habit Alarms */}
        <div className="space-y-3">
          <h4 className="text-xs font-semibold text-zinc-500 dark:text-zinc-400">
            Coding Profiles &amp; Alarms
          </h4>
          <div className="grid grid-cols-3 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                LeetCode User
              </label>
              <input
                type="text"
                value={form.leetcodeUsername}
                onChange={(e) =>
                  setForm({ ...form, leetcodeUsername: e.target.value })
                }
                placeholder="username"
                className="w-full px-2.5 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-xs text-slate-900 dark:text-slate-100"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                GitHub User
              </label>
              <input
                type="text"
                value={form.githubUsername}
                onChange={(e) =>
                  setForm({ ...form, githubUsername: e.target.value })
                }
                placeholder="username"
                className="w-full px-2.5 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-xs text-slate-900 dark:text-slate-100"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                Warning Time
              </label>
              <TimePicker
                label="Warning Time"
                value={form.habitWarningTime}
                onChange={(val) => setForm({ ...form, habitWarningTime: val })}
              />
            </div>
          </div>
        </div>

        <div className="h-px bg-slate-200 dark:bg-slate-800" />

        {/* Calendar Preferences */}
        <div className="space-y-3">
          <h4 className="text-xs font-semibold text-zinc-500 dark:text-zinc-400">
            Calendar Preferences
          </h4>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                Active Start
              </label>
              <Select
                label="Active Start"
                value={String(calForm.activeStartHour)}
                onChange={(val) => {
                  const nextStart = Number(val);
                  setCalForm((prev) => ({
                    ...prev,
                    activeStartHour: nextStart,
                    activeEndHour: Math.max(prev.activeEndHour, nextStart + 1),
                  }));
                }}
                options={Array.from({ length: 23 }, (_, h) => ({
                  value: String(h),
                  label: formatHourShort(h),
                }))}
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                Active End
              </label>
              <Select
                label="Active End"
                value={String(calForm.activeEndHour)}
                onChange={(val) =>
                  setCalForm((prev) => ({
                    ...prev,
                    activeEndHour: Math.max(prev.activeStartHour + 1, Number(val)),
                  }))
                }
                options={Array.from({ length: 24 }, (_, i) => i + 1)
                  .filter((h) => h > calForm.activeStartHour)
                  .map((h) => ({
                    value: String(h),
                    label: h === 24 ? '12 AM (End)' : formatHourShort(h),
                  }))}
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                Density
              </label>
              <Select
                label="Density"
                value={calForm.density}
                onChange={(val) =>
                  setCalForm((prev) => ({
                    ...prev,
                    density: val as CalendarDensity,
                  }))
                }
                options={[
                  { value: 'compact', label: 'Compact (36px)' },
                  { value: 'normal', label: 'Normal (48px)' },
                  { value: 'comfortable', label: 'Comfortable (64px)' },
                  { value: 'fit', label: 'Fit to Screen' },
                ]}
              />
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-4 pt-1">
            <Checkbox
              checked={calForm.smartAutoScroll}
              onChange={(checked) =>
                setCalForm((prev) => ({ ...prev, smartAutoScroll: checked }))
              }
              label="Smart auto-scroll"
            />
            <Checkbox
              checked={calForm.collapseInactiveHours}
              onChange={(checked) =>
                setCalForm((prev) => ({
                  ...prev,
                  collapseInactiveHours: checked,
                }))
              }
              label="Collapse inactive hours"
            />
          </div>
        </div>

        <div className="h-px bg-slate-200 dark:bg-slate-800" />

        {/* Resume for Cadence AI */}
        <div className="space-y-2">
          <h4 className="text-xs font-semibold text-zinc-500 dark:text-zinc-400">
            Resume (PDF, DOCX, TXT)
          </h4>
          <div className="flex items-center justify-between gap-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2">
            <div className="flex items-center gap-2 min-w-0">
              <FileText className="w-4 h-4 text-slate-400 shrink-0" />
              <span className="text-xs text-slate-700 dark:text-slate-300 truncate">
                {resumeFileName || 'No resume uploaded'}
              </span>
            </div>
            <div className="flex items-center gap-1.5 shrink-0">
              <label className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-xs font-medium border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer">
                <Upload className="w-3 h-3" />
                <span>{resumeBusy ? 'Uploading...' : resumeFileName ? 'Replace' : 'Upload'}</span>
                <input
                  type="file"
                  accept=".pdf,.docx,.txt,.md"
                  disabled={resumeBusy}
                  onChange={handleResumeFile}
                  className="hidden"
                />
              </label>
              {resumeFileName && (
                <button
                  type="button"
                  disabled={resumeBusy}
                  onClick={handleDeleteResume}
                  className="p-1 rounded-md text-slate-400 hover:text-rose-500 cursor-pointer"
                  title="Remove resume"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
          </div>
        </div>

        {notifPrefs && (
          <div className="pt-2 border-t border-slate-100 dark:border-slate-800 space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-400">
                Notifications &amp; Personality
              </h3>
              <span
                className={`px-1.5 py-0.5 rounded text-[10px] font-mono-num ${fcmConfigured
                  ? 'bg-emerald-500/15 text-emerald-500'
                  : 'bg-amber-500/15 text-amber-500'
                  }`}
              >
                {fcmConfigured ? 'FCM Push Active' : 'FCM Env Pending'}
              </span>
            </div>

            <Checkbox
              checked={notifPrefs.masterEnabled}
              onChange={(checked) =>
                setNotifPrefs({ ...notifPrefs, masterEnabled: checked })
              }
              label="Enable background notifications"
            />

            <div
              aria-disabled={!notifPrefs.masterEnabled}
              className={
                notifPrefs.masterEnabled
                  ? 'space-y-3 transition-opacity'
                  : 'space-y-3 opacity-40 pointer-events-none select-none transition-opacity'
              }
            >
              <Select
                label="Notification Personality"
                size="sm"
                value={notifPrefs.tone}
                onChange={(val) =>
                  setNotifPrefs({ ...notifPrefs, tone: val as NotificationTone })
                }
                options={[
                  { value: 'hinglish', label: 'Playful Hinglish' },
                  { value: 'witty', label: 'Witty English' },
                  { value: 'friendly', label: 'Friendly English' },
                  { value: 'professional', label: 'Professional English' },
                ]}
              />

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-[11px] font-medium text-slate-500 mb-1">
                  Quiet Hours Start
                </label>
                <TimePicker
                  value={notifPrefs.quietHoursStart}
                  onChange={(val) =>
                    setNotifPrefs({ ...notifPrefs, quietHoursStart: val })
                  }
                />
              </div>
              <div>
                <label className="block text-[11px] font-medium text-slate-500 mb-1">
                  Quiet Hours End
                </label>
                <TimePicker
                  value={notifPrefs.quietHoursEnd}
                  onChange={(val) =>
                    setNotifPrefs({ ...notifPrefs, quietHoursEnd: val })
                  }
                />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-[11px] font-medium text-slate-500 mb-1">
                  Streak Reminder
                </label>
                <TimePicker
                  value={notifPrefs.streakReminderTime}
                  onChange={(val) =>
                    setNotifPrefs({ ...notifPrefs, streakReminderTime: val })
                  }
                />
              </div>
              <Select
                label="Calendar Lead Time"
                size="sm"
                value={String(notifPrefs.calendarReminderMinutes)}
                onChange={(val) =>
                  setNotifPrefs({
                    ...notifPrefs,
                    calendarReminderMinutes: Number(val),
                  })
                }
                options={[
                  { value: '5', label: '5 minutes' },
                  { value: '10', label: '10 minutes' },
                  { value: '15', label: '15 minutes' },
                  { value: '30', label: '30 minutes' },
                  { value: '60', label: '60 minutes' },
                ]}
              />
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 pt-1">
              {(
                [
                  ['leetcode', 'LeetCode'],
                  ['github', 'GitHub'],
                  ['tasks', 'Tasks'],
                  ['calendar', 'Calendar'],
                  ['exams', 'Exams'],
                  ['jobs', 'Job Matches'],
                  ['crm', 'CRM Deadlines'],
                  ['achievements', 'Achievements'],
                ] as Array<[NotificationCategory, string]>
              ).map(([cat, label]) => (
                <Checkbox
                  key={cat}
                  checked={notifPrefs.categories[cat] !== false}
                  onChange={(checked) =>
                    setNotifPrefs({
                      ...notifPrefs,
                      categories: { ...notifPrefs.categories, [cat]: checked },
                    })
                  }
                  label={label}
                />
              ))}
            </div>
            </div>
          </div>
        )}

        {/* App Updates */}
        <div
          ref={updatesSectionRef}
          className={`p-2.5 rounded-xl border bg-stone-50/50 dark:bg-zinc-950/40 space-y-2 transition-colors ${
            focusUpdates
              ? 'border-emerald-500 ring-1 ring-emerald-500/40'
              : 'border-stone-200/90 dark:border-zinc-800'
          }`}
        >
          <div className="flex items-center justify-between gap-2 text-[11px]">
            <div>
              <span className="font-medium text-slate-700 dark:text-zinc-200">
                Cadence v{installedVersion}
                {nativeVersion?.versionCode ? ` (${nativeVersion.versionCode})` : ''}
              </span>
              {desktopUpdaterState?.mode === 'auto' && desktopUpdateStatus?.status === 'available' && (
                <span className="ml-2 text-[10px] text-emerald-600 dark:text-emerald-400">
                  Update available: v{desktopUpdateStatus.version}
                </span>
              )}
              {desktopUpdaterState?.mode === 'auto' && desktopUpdateStatus?.status === 'not-available' && (
                <span className="ml-2 text-[10px] text-slate-500 dark:text-zinc-400">Up to date</span>
              )}
              {updateInfo && desktopUpdaterState?.mode !== 'auto' && (
                <span className="ml-2 text-[10px] text-slate-500 dark:text-zinc-400">
                  {isNewerVersion(installedVersion, updateInfo.latestVersion) ||
                  (nativeVersion?.versionCode &&
                    updateInfo.androidVersionCode > nativeVersion.versionCode)
                    ? `Update available: v${updateInfo.latestVersion}`
                    : 'Up to date'}
                </span>
              )}
            </div>
            <button
              type="button"
              disabled={updateChecking || updateBusy}
              onClick={() => void handleCheckUpdates()}
              className="inline-flex items-center gap-1 px-2 py-0.5 rounded border border-stone-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 text-[10px] font-medium text-slate-700 dark:text-zinc-200 hover:bg-stone-100 dark:hover:bg-zinc-800 cursor-pointer disabled:opacity-50"
            >
              <RefreshCw className={`w-3 h-3 ${updateChecking ? 'animate-spin' : ''}`} />
              {updateChecking ? 'Checking...' : 'Check for Updates'}
            </button>
          </div>

          {updateError && (
            <p className="text-[10px] text-rose-600 dark:text-rose-400">{updateError}</p>
          )}

          {/* Desktop electron-updater flow (Windows NSIS & Linux AppImage) */}
          {desktopUpdater && desktopUpdaterState?.mode === 'auto' && desktopUpdateStatus && (
            <div className="space-y-1.5 pt-1 border-t border-stone-200/70 dark:border-zinc-800/80">
              {desktopUpdateStatus.status === 'available' && (
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    disabled={updateBusy}
                    onClick={() => void handleDesktopDownload()}
                    className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-emerald-600 hover:bg-emerald-500 text-white text-[11px] font-medium cursor-pointer disabled:opacity-50"
                  >
                    <Download className="w-3.5 h-3.5" />
                    Download v{desktopUpdateStatus.version}
                  </button>
                  {desktopUpdateStatus.releaseNotes && (
                    <button
                      type="button"
                      onClick={() => setShowReleaseNotes((v) => !v)}
                      className="text-[10px] text-slate-500 dark:text-zinc-400 hover:underline cursor-pointer"
                    >
                      {showReleaseNotes ? 'Hide release notes' : 'Release notes'}
                    </button>
                  )}
                </div>
              )}

              {desktopUpdateStatus.status === 'downloading' && (
                <div className="space-y-1">
                  <div className="flex items-center justify-between text-[10px] text-slate-600 dark:text-zinc-300">
                    <span>
                      Downloading v{desktopUpdateStatus.version || ''}...{' '}
                      {desktopUpdateStatus.total ? `${formatBytes(desktopUpdateStatus.transferred)} / ${formatBytes(desktopUpdateStatus.total)}` : ''}
                    </span>
                    <span>{desktopUpdateStatus.percent ?? 0}%</span>
                  </div>
                  <div className="h-1.5 rounded-full bg-stone-200 dark:bg-zinc-800 overflow-hidden">
                    <div
                      className="h-full bg-emerald-500 transition-all duration-150"
                      style={{ width: `${Math.max(5, desktopUpdateStatus.percent ?? 0)}%` }}
                    />
                  </div>
                  <button
                    type="button"
                    onClick={() => void desktopUpdater.cancelDownload()}
                    className="text-[10px] text-slate-500 dark:text-zinc-400 hover:text-rose-500 cursor-pointer"
                  >
                    Cancel download
                  </button>
                </div>
              )}

              {desktopUpdateStatus.status === 'downloaded' && (
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => void desktopUpdater.quitAndInstall()}
                    className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-emerald-600 hover:bg-emerald-500 text-white text-[11px] font-medium cursor-pointer"
                  >
                    <RefreshCw className="w-3.5 h-3.5" />
                    Install & Restart
                  </button>
                  <span className="text-[10px] text-slate-500 dark:text-zinc-400">
                    v{desktopUpdateStatus.version} verified and ready to install.
                  </span>
                </div>
              )}

              {showReleaseNotes && desktopUpdateStatus.releaseNotes && (
                <pre className="max-h-32 overflow-y-auto whitespace-pre-wrap rounded-md border border-stone-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 p-2 text-[10px] text-slate-600 dark:text-zinc-300 font-sans">
                  {desktopUpdateStatus.releaseNotes}
                </pre>
              )}

              {desktopUpdaterState.platform === 'win32' && (
                <p className="text-[10px] text-slate-500 dark:text-zinc-400">
                  Unsigned Windows builds may trigger SmartScreen prompts; OS security checks remain enabled.
                </p>
              )}
            </div>
          )}

          {desktopUpdaterState && desktopUpdaterState.mode !== 'auto' && desktopUpdaterState.reason && (
            <p className="text-[10px] text-slate-500 dark:text-zinc-400">
              {desktopUpdaterState.reason}
            </p>
          )}

          {updateProgress && (
            <div className="space-y-1">
              <div className="flex items-center justify-between text-[10px] text-slate-600 dark:text-zinc-300">
                <span>{updateProgress.message}</span>
                <span>
                  {updateProgress.phase === 'downloading' && updateProgress.totalBytes > 0
                    ? `${updateProgress.progress}%`
                    : ''}
                </span>
              </div>
              <div className="h-1.5 rounded-full bg-stone-200 dark:bg-zinc-800 overflow-hidden">
                <div
                  className="h-full bg-emerald-500 transition-all duration-150"
                  style={{
                    width:
                      updateProgress.phase === 'downloading'
                        ? `${Math.max(5, updateProgress.progress)}%`
                        : '100%',
                  }}
                />
              </div>
              {updateBusy && updateProgress.phase === 'downloading' && (
                <button
                  type="button"
                  onClick={() => void nativeUpdater?.cancelDownload()}
                  className="text-[10px] text-slate-500 dark:text-zinc-400 hover:text-rose-500 cursor-pointer"
                >
                  Cancel download
                </button>
              )}
            </div>
          )}

          {needsInstallPermission && nativeUpdater && (
            <div className="flex flex-wrap items-center gap-2 pt-1">
              <button
                type="button"
                onClick={() => void nativeUpdater.openInstallPermissionSettings()}
                className="px-2 py-1 rounded-md bg-amber-600 hover:bg-amber-500 text-white text-[10px] font-medium cursor-pointer"
              >
                Allow Unknown Apps
              </button>
              <button
                type="button"
                onClick={() => void handleResumeInstallAfterPermission()}
                className="px-2 py-1 rounded-md border border-stone-300 dark:border-zinc-700 text-[10px] font-medium text-slate-700 dark:text-zinc-200 cursor-pointer"
              >
                Retry Install
              </button>
            </div>
          )}

          {desktopUpdaterState?.mode !== 'auto' &&
            updateInfo &&
            (isNewerVersion(installedVersion, updateInfo.latestVersion) ||
              (nativeVersion?.versionCode &&
                updateInfo.androidVersionCode > nativeVersion.versionCode)) &&
            (() => {
              const { asset, url, label } = resolvePlatformAsset(updateInfo, clientPlatform);
              const sizeLabel = formatBytes(asset?.size);
              const hasTrustedAndroidDigest = Boolean(asset?.sha256);
              return (
                <div className="space-y-1.5 pt-1 border-t border-stone-200/70 dark:border-zinc-800/80">
                  <div className="flex flex-wrap items-center gap-2">
                    {clientPlatform === 'android' && nativeUpdater && asset?.url ? (
                      <button
                        type="button"
                        disabled={updateBusy || !hasTrustedAndroidDigest}
                        onClick={() => void handleNativeDownloadAndInstall(updateInfo)}
                        className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-emerald-600 hover:bg-emerald-500 text-white text-[11px] font-medium cursor-pointer disabled:opacity-50"
                        title={
                          hasTrustedAndroidDigest
                            ? 'Download, verify checksum & signing certificate, and install'
                            : 'Blocked: release is missing SHA-256 integrity metadata'
                        }
                      >
                        <Download className="w-3.5 h-3.5" />
                        {updateBusy
                          ? 'Updating...'
                          : !hasTrustedAndroidDigest
                          ? 'Integrity metadata missing'
                          : `Download & Install${sizeLabel ? ` (${sizeLabel})` : ''}`}
                      </button>
                    ) : clientPlatform === 'web' ? (
                      <button
                        type="button"
                        onClick={() => window.location.reload()}
                        className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-emerald-600 hover:bg-emerald-500 text-white text-[11px] font-medium cursor-pointer"
                      >
                        <RefreshCw className="w-3.5 h-3.5" />
                        Refresh to Update
                      </button>
                    ) : (
                      <a
                        href={url}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-emerald-600 hover:bg-emerald-500 text-white text-[11px] font-medium"
                      >
                        <Download className="w-3.5 h-3.5" />
                        Download v{updateInfo.latestVersion} ({label}
                        {sizeLabel ? ` · ${sizeLabel}` : ''})
                      </a>
                    )}

                    {updateInfo.releaseNotes && (
                      <button
                        type="button"
                        onClick={() => setShowReleaseNotes((v) => !v)}
                        className="text-[10px] text-slate-500 dark:text-zinc-400 hover:underline cursor-pointer"
                      >
                        {showReleaseNotes ? 'Hide release notes' : 'Release notes'}
                      </button>
                    )}

                    <a
                      href={updateInfo.releasesUrl}
                      target="_blank"
                      rel="noreferrer"
                      className="text-[10px] text-slate-500 dark:text-zinc-400 hover:underline"
                    >
                      GitHub Release
                    </a>
                  </div>

                  {showReleaseNotes && updateInfo.releaseNotes && (
                    <pre className="max-h-32 overflow-y-auto whitespace-pre-wrap rounded-md border border-stone-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 p-2 text-[10px] text-slate-600 dark:text-zinc-300 font-sans">
                      {updateInfo.releaseNotes}
                    </pre>
                  )}
                </div>
              );
            })()}

          {currentUser.role === 'admin' && (
            <div className="pt-2 border-t border-stone-200/70 dark:border-zinc-800/80 space-y-1.5">
              <div className="flex items-center justify-between text-[10px]">
                <span className="font-medium text-slate-600 dark:text-zinc-300">
                  Test Update Channel (Developer)
                </span>
                {testChannelSaved && (
                  <span className="text-emerald-600 dark:text-emerald-400">Active on this device</span>
                )}
              </div>
              <div className="flex items-center gap-1.5">
                <input
                  type="password"
                  value={testChannelTokenInput}
                  onChange={(e) => setTestChannelTokenInput(e.target.value)}
                  placeholder="Enter test channel token"
                  className="flex-1 min-w-0 px-2 py-1 rounded-md border border-stone-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 text-[10px] text-slate-800 dark:text-zinc-200"
                />
                <button
                  type="button"
                  onClick={() => {
                    const clean = testChannelTokenInput.trim();
                    setUpdateTestToken(clean || null);
                    setTestChannelSaved(Boolean(clean));
                  }}
                  className="px-2 py-1 rounded-md bg-slate-800 dark:bg-zinc-700 text-white text-[10px] font-medium cursor-pointer"
                >
                  Save
                </button>
                {testChannelSaved && (
                  <button
                    type="button"
                    onClick={() => {
                      setTestChannelTokenInput('');
                      setUpdateTestToken(null);
                      setTestChannelSaved(false);
                    }}
                    className="px-2 py-1 rounded-md border border-stone-300 dark:border-zinc-700 text-[10px] text-slate-600 dark:text-zinc-300 cursor-pointer"
                  >
                    Clear
                  </button>
                )}
              </div>
              <p className="text-[10px] text-slate-500 dark:text-zinc-400">
                Sent exclusively via the x-update-test-token header. Never embedded in builds or shown to standard users.
              </p>
            </div>
          )}
        </div>

        <div className="pt-2 space-y-2">
          {testNotifStatus && (
            <div className="text-[11px] px-2.5 py-1.5 rounded-md border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-slate-600 dark:text-slate-300">
              {testNotifStatus}
            </div>
          )}
          <div className="flex items-center justify-between">
          <button
            type="button"
            onClick={() => void triggerTestNotification()}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
          >
            <Bell className="w-3.5 h-3.5" />
            Test Notification
          </button>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              className="min-h-[44px] md:min-h-[34px] px-3 py-1.5 rounded-lg text-xs font-medium text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving}
              className="min-h-[44px] md:min-h-[34px] px-4 py-1.5 rounded-lg text-xs font-medium text-white shadow-xs hover:opacity-90 cursor-pointer"
              style={{ backgroundColor: 'var(--accent-color)' }}
            >
              {saving ? 'Saving...' : 'Save Settings'}
            </button>
          </div>
          </div>
        </div>
      </form>
    </Dialog>
  );
}
