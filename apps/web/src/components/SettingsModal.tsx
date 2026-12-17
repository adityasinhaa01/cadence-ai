import { useState, FormEvent } from 'react';
import { X, Bell } from 'lucide-react';
import {
  ACCENT_COLORS,
  type AccentPreset,
  type AppSettingsDTO,
  type ThemeMode,
} from '@cadence/shared';

interface SettingsModalProps {
  settings: AppSettingsDTO;
  onClose: () => void;
  onSave: (data: Partial<AppSettingsDTO>) => Promise<void>;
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

export function SettingsModal({ settings, onClose, onSave }: SettingsModalProps) {
  const [form, setForm] = useState<AppSettingsDTO>(settings);
  const [saving, setSaving] = useState(false);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setSaving(true);
    try {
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
    <div className="fixed inset-0 z-50 bg-black/45 backdrop-blur-2xs flex items-center justify-center p-4">
      <div className="w-full max-w-lg rounded-2xl border border-stone-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 shadow-2xl overflow-hidden">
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
          {/* Appearance */}
          <div className="space-y-3">
            <h4 className="text-xs font-semibold uppercase tracking-wider text-slate-400">
              Appearance
            </h4>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                  Theme
                </label>
                <select
                  value={form.theme}
                  onChange={(e) =>
                    setForm({ ...form, theme: e.target.value as ThemeMode })
                  }
                  className="w-full px-2.5 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-xs text-slate-900 dark:text-slate-100"
                >
                  <option value="light">Light</option>
                  <option value="dark">Dark</option>
                </select>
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
            <h4 className="text-xs font-semibold uppercase tracking-wider text-slate-400">
              Gemini AI (Milestone 2)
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
            <h4 className="text-xs font-semibold uppercase tracking-wider text-slate-400">
              Job Scraper & Firecrawl (Optional)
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
            <h4 className="text-xs font-semibold uppercase tracking-wider text-slate-400">
              Coding Profiles & Alarms (Milestone 3)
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
