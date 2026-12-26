import React, { useEffect, useState, FormEvent } from 'react';
import { X, Bell, Sun, Moon, LogOut, FileText, Upload, Trash2 } from 'lucide-react';
import {
  ACCENT_COLORS,
  type AccentPreset,
  type AppSettingsDTO,
  type ThemeMode,
  type UserDTO,
} from '@cadence/shared';
import { api } from '../lib/api';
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
  onClose: () => void;
  onSave: (data: Partial<AppSettingsDTO>) => Promise<void>;
  onSignOut: () => void;
}

declare global {
  interface Window {
    cadenceDesktop?: {
      isElectron: boolean;
      notify: (title: string, body: string) => void;
      getToken?: () => string | null;
      setToken?: (token: string | null) => void;
    };
  }
}

export function SettingsModal({
  settings,
  currentUser,
  apiConnected,
  calendarPrefs: externalCalPrefs,
  onSaveCalendarPrefs,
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

  useEffect(() => {
    api
      .getResume()
      .then((res) => setResumeFileName(res.resume?.fileName || null))
      .catch(() => {});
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
      await onSave(form);
      onClose();
    } finally {
      setSaving(false);
    }
  }

  function triggerTestNotification() {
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
    <div className="fixed inset-0 z-50 bg-black/45 backdrop-blur-2xs flex items-center justify-center p-4 animate-cadence-fade-in">
      <div className="w-full max-w-lg rounded-2xl border border-stone-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 shadow-2xl overflow-hidden animate-cadence-pop">
        <div className="px-5 py-3.5 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
          <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
            Settings & Preferences
          </h3>
          <button
            onClick={onClose}
            className="p-1 rounded-md text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-5 space-y-4 max-h-[80vh] overflow-y-auto">
          {/* Account & Profile Summary */}
          <div className="flex items-center justify-between gap-3 p-3 rounded-xl border border-stone-200/90 dark:border-zinc-800 bg-stone-50/70 dark:bg-zinc-950/60">
            <div className="flex items-center gap-3 min-w-0">
              <div className="relative w-10 h-10 rounded-full bg-zinc-900 dark:bg-zinc-100 text-white dark:text-zinc-900 text-xs font-semibold flex items-center justify-center shrink-0">
                {form.userInitials || currentUser.initials}
                <span
                  className={`absolute -bottom-0.5 -right-0.5 w-3 h-3 rounded-full border-2 border-white dark:border-zinc-950 ${
                    apiConnected ? 'bg-emerald-500' : 'bg-rose-500'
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
                <p className="text-[10px] text-slate-400 dark:text-zinc-500">
                  {apiConnected ? 'API Connected' : 'Offline'}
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

          {/* Appearance */}
          <div className="space-y-3">
            <h4 className="text-xs font-semibold text-zinc-500 dark:text-zinc-400">
              Appearance
            </h4>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                  Theme
                </label>
                <div className="grid grid-cols-2 gap-1 p-1 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950">
                  {(['light', 'dark'] as ThemeMode[]).map((mode) => {
                    const active = form.theme === mode;
                    return (
                      <button
                        key={mode}
                        type="button"
                        onClick={() => {
                          setForm({ ...form, theme: mode });
                          void onSave({ theme: mode });
                        }}
                        className={`inline-flex items-center justify-center gap-1.5 py-1 rounded-md text-xs font-medium transition cursor-pointer ${
                          active
                            ? 'bg-white dark:bg-zinc-800 text-slate-900 dark:text-slate-100 shadow-xs'
                            : 'text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200'
                        }`}
                      >
                        {mode === 'light' ? (
                          <Sun className="w-3.5 h-3.5" />
                        ) : (
                          <Moon className="w-3.5 h-3.5" />
                        )}
                        {mode === 'light' ? 'Light' : 'Dark'}
                      </button>
                    );
                  })}
                </div>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                  Accent Color
                </label>
                <div className="flex items-center gap-2 h-9">
                  {(Object.keys(ACCENT_COLORS) as AccentPreset[]).map((key) => (
                    <button
                      key={key}
                      type="button"
                      onClick={() => setForm({ ...form, accentColor: key })}
                      title={ACCENT_COLORS[key].label}
                      className={`w-6 h-6 rounded-full cursor-pointer transition ${
                        form.accentColor === key
                          ? 'ring-2 ring-offset-2 ring-slate-400 dark:ring-offset-slate-900 scale-110'
                          : ''
                      }`}
                      style={{ backgroundColor: ACCENT_COLORS[key].hex }}
                    />
                  ))}
                </div>
              </div>
            </div>
          </div>

          <div className="h-px bg-slate-200 dark:bg-slate-800" />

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
                <input
                  type="time"
                  value={form.habitWarningTime}
                  onChange={(e) =>
                    setForm({ ...form, habitWarningTime: e.target.value })
                  }
                  className="w-full px-2.5 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-xs text-slate-900 dark:text-slate-100"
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
            <div className="grid grid-cols-3 gap-3">
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                  Active Start
                </label>
                <select
                  value={calForm.activeStartHour}
                  onChange={(e) => {
                    const nextStart = Number(e.target.value);
                    setCalForm((prev) => ({
                      ...prev,
                      activeStartHour: nextStart,
                      activeEndHour: Math.max(prev.activeEndHour, nextStart + 1),
                    }));
                  }}
                  className="w-full px-2 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-xs text-slate-900 dark:text-slate-100"
                >
                  {Array.from({ length: 23 }, (_, h) => (
                    <option key={h} value={h}>
                      {formatHourShort(h)}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                  Active End
                </label>
                <select
                  value={calForm.activeEndHour}
                  onChange={(e) =>
                    setCalForm((prev) => ({
                      ...prev,
                      activeEndHour: Math.max(prev.activeStartHour + 1, Number(e.target.value)),
                    }))
                  }
                  className="w-full px-2 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-xs text-slate-900 dark:text-slate-100"
                >
                  {Array.from({ length: 24 }, (_, i) => i + 1)
                    .filter((h) => h > calForm.activeStartHour)
                    .map((h) => (
                      <option key={h} value={h}>
                        {h === 24 ? '12 AM (End)' : formatHourShort(h)}
                      </option>
                    ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                  Density
                </label>
                <select
                  value={calForm.density}
                  onChange={(e) =>
                    setCalForm((prev) => ({
                      ...prev,
                      density: e.target.value as CalendarDensity,
                    }))
                  }
                  className="w-full px-2 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-xs text-slate-900 dark:text-slate-100"
                >
                  <option value="compact">Compact (36px)</option>
                  <option value="normal">Normal (48px)</option>
                  <option value="comfortable">Comfortable (64px)</option>
                  <option value="fit">Fit to Screen</option>
                </select>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-4 pt-1">
              <label className="inline-flex items-center gap-1.5 text-xs text-slate-600 dark:text-slate-300 cursor-pointer">
                <input
                  type="checkbox"
                  checked={calForm.smartAutoScroll}
                  onChange={(e) =>
                    setCalForm((prev) => ({ ...prev, smartAutoScroll: e.target.checked }))
                  }
                  className="rounded"
                />
                Smart auto-scroll
              </label>
              <label className="inline-flex items-center gap-1.5 text-xs text-slate-600 dark:text-slate-300 cursor-pointer">
                <input
                  type="checkbox"
                  checked={calForm.collapseInactiveHours}
                  onChange={(e) =>
                    setCalForm((prev) => ({
                      ...prev,
                      collapseInactiveHours: e.target.checked,
                    }))
                  }
                  className="rounded"
                />
                Collapse inactive hours
              </label>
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

          <div className="pt-2 flex items-center justify-between">
            <button
              type="button"
              onClick={triggerTestNotification}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
            >
              <Bell className="w-3.5 h-3.5" />
              Test Notification
            </button>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={onClose}
                className="px-3 py-1.5 rounded-lg text-xs font-medium text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={saving}
                className="px-4 py-1.5 rounded-lg text-xs font-medium text-white shadow-xs hover:opacity-90 cursor-pointer"
                style={{ backgroundColor: 'var(--accent-color)' }}
              >
                {saving ? 'Saving...' : 'Save Settings'}
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
}
