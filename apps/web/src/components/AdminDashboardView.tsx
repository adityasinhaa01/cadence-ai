import { useEffect, useMemo, useState } from 'react';
import {
  ShieldCheck,
  Users,
  Briefcase,
  Calendar,
  Terminal,
  GraduationCap,
  Search,
  RefreshCw,
  KeyRound,
  ExternalLink,
  CheckCircle2,
  Clock,
  Flame,
  Trash2,
  Megaphone,
  Send,
} from 'lucide-react';
import type {
  AdminOverviewDTO,
  AdminUserDetailDTO,
  ReleaseAnnouncementDTO,
  UserRole,
} from '@cadence/shared';
import { api } from '../lib/api';
import { AdminCampaignsCard } from './AdminCampaignsCard';

interface AdminDashboardViewProps {
  currentUserId: string;
}

type DetailTab = 'overview' | 'applications' | 'habits' | 'exams' | 'events' | 'jobs';

function formatShortDate(iso: string | null | undefined): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleDateString(undefined, {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  });
}

export function AdminDashboardView({ currentUserId }: AdminDashboardViewProps) {
  const [overview, setOverview] = useState<AdminOverviewDTO | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [query, setQuery] = useState('');
  const [selectedUserId, setSelectedUserId] = useState<string | null>(null);
  const [detail, setDetail] = useState<AdminUserDetailDTO | null>(null);
  const [loadingDetail, setLoadingDetail] = useState(false);
  const [detailTab, setDetailTab] = useState<DetailTab>('overview');
  const [updatingRole, setUpdatingRole] = useState(false);
  const [deletingUser, setDeletingUser] = useState(false);
  const [activeRelease, setActiveRelease] = useState<ReleaseAnnouncementDTO | null>(null);
  const [relVersion, setRelVersion] = useState('');
  const [relTitle, setRelTitle] = useState('');
  const [relNotes, setRelNotes] = useState('');
  const [relUrl, setRelUrl] = useState(
    'https://github.com/adityasinhaa01/cadence-ai/releases/latest'
  );
  const [publishingRelease, setPublishingRelease] = useState(false);
  const [releaseBanner, setReleaseBanner] = useState<string | null>(null);

  const loadOverview = async () => {
    setLoading(true);
    setError(null);
    try {
      const [data, rel] = await Promise.all([
        api.getAdminOverview(),
        api.getLatestRelease().catch(() => ({ announcement: null })),
      ]);
      setOverview(data);
      setActiveRelease(rel.announcement);
      if (!selectedUserId && data.users.length > 0) {
        setSelectedUserId(data.users[0].id);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load admin overview');
    } finally {
      setLoading(false);
    }
  };

  async function handlePublishRelease(e: React.FormEvent) {
    e.preventDefault();
    if (!relVersion.trim() || !relTitle.trim() || publishingRelease) return;
    setPublishingRelease(true);
    setReleaseBanner(null);
    try {
      const { announcement } = await api.announceRelease({
        version: relVersion.trim(),
        title: relTitle.trim(),
        notes: relNotes.trim(),
        downloadUrl: relUrl.trim(),
      });
      setActiveRelease(announcement);
      setReleaseBanner(
        `Broadcasted ${announcement.version} update popup & notification to all apps.`
      );
      setRelVersion('');
      setRelTitle('');
      setRelNotes('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to publish update announcement');
    } finally {
      setPublishingRelease(false);
    }
  }

  async function handleClearRelease() {
    setPublishingRelease(true);
    setReleaseBanner(null);
    try {
      await api.clearReleaseAnnouncement();
      setActiveRelease(null);
      setReleaseBanner('Cleared active release announcement.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to clear release announcement');
    } finally {
      setPublishingRelease(false);
    }
  }

  useEffect(() => {
    loadOverview();
  }, []);

  useEffect(() => {
    if (!selectedUserId) return;
    setLoadingDetail(true);
    api
      .getAdminUserDetail(selectedUserId)
      .then((d) => setDetail(d))
      .catch(() => setDetail(null))
      .finally(() => setLoadingDetail(false));
  }, [selectedUserId]);

  const filteredUsers = useMemo(() => {
    if (!overview) return [];
    const q = query.trim().toLowerCase();
    if (!q) return overview.users;
    return overview.users.filter(
      (u) =>
        u.name.toLowerCase().includes(q) ||
        u.email.toLowerCase().includes(q) ||
        u.leetcodeUsername.toLowerCase().includes(q) ||
        u.githubUsername.toLowerCase().includes(q)
    );
  }, [overview, query]);

  async function handleRoleChange(userId: string, nextRole: UserRole) {
    setUpdatingRole(true);
    try {
      await api.updateAdminUserRole(userId, nextRole);
      await loadOverview();
      const updated = await api.getAdminUserDetail(userId);
      setDetail(updated);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to update role');
    } finally {
      setUpdatingRole(false);
    }
  }

  async function handleDeleteUser(userId: string) {
    if (deletingUser) return;
    setDeletingUser(true);
    setError(null);
    try {
      await api.deleteAdminUser(userId);
      setDetail(null);
      setSelectedUserId(null);
      const data = await api.getAdminOverview();
      setOverview(data);
      if (data.users.length > 0) {
        setSelectedUserId(data.users[0].id);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to delete user');
    } finally {
      setDeletingUser(false);
    }
  }

  return (
    <div className="flex-1 overflow-y-auto bg-white dark:bg-[#111113] p-4 sm:p-6 lg:p-8">
      <div className="w-full space-y-6">
        {/* Header */}
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <div className="flex items-center gap-2">
              <ShieldCheck
                className="w-5 h-5"
                style={{ color: 'var(--accent-color)' }}
              />
              <h1 className="text-lg font-semibold text-zinc-900 dark:text-zinc-100">
                Admin Platform Console
              </h1>
            </div>
            <p className="text-xs text-zinc-500 mt-0.5">
              Monitor all user accounts, API key setup, coding streaks, exam plans,
              calendar activities, and job applications.
            </p>
          </div>

          <button
            onClick={loadOverview}
            disabled={loading}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-stone-200 dark:border-zinc-800 bg-[#FAF9F7] dark:bg-zinc-900 text-xs font-medium hover:bg-stone-100 dark:hover:bg-zinc-800 transition cursor-pointer"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            Refresh
          </button>
        </div>

        {error && (
          <div className="rounded-xl border border-rose-200 dark:border-rose-900/60 bg-rose-50 dark:bg-rose-950/30 px-4 py-2.5 text-xs text-rose-700 dark:text-rose-300">
            {error}
          </div>
        )}

        {/* Platform Totals */}
        {overview && (
          <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-6 gap-3">
            {[
              { label: 'Total Users', value: overview.totals.users, icon: Users },
              { label: 'Events & Tasks', value: overview.totals.events, icon: Calendar },
              { label: 'Exam Plans', value: overview.totals.examPlans, icon: GraduationCap },
              { label: 'Habits Tracked', value: overview.totals.habits, icon: Terminal },
              { label: 'Job Applications', value: overview.totals.applications, icon: Briefcase },
              {
                label: 'BYOK Keys Active',
                value: `${overview.totals.geminiConfiguredUsers}/${overview.totals.users}`,
                icon: KeyRound,
              },
            ].map((stat) => {
              const Icon = stat.icon;
              return (
                <div
                  key={stat.label}
                  className="rounded-xl border border-stone-200 dark:border-zinc-800 bg-[#FAF9F7] dark:bg-[#161618] p-3.5"
                >
                  <div className="flex items-center justify-between text-xs text-zinc-500">
                    <span>{stat.label}</span>
                    <Icon className="w-3.5 h-3.5" />
                  </div>
                  <div className="text-xl font-bold font-mono-num mt-1 text-zinc-900 dark:text-zinc-100">
                    {stat.value}
                  </div>
                </div>
              );
            })}
          </div>
        )}

        {/* Admin-Only App Release Announcement Trigger */}
        <div className="rounded-2xl border border-stone-200 dark:border-zinc-800 bg-[#FAF9F7] dark:bg-[#161618] p-4 sm:p-5 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Megaphone className="w-4 h-4 text-indigo-500" />
              <div>
                <h2 className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">
                  Push App Update Notification
                </h2>
                <p className="text-[11px] text-zinc-500 dark:text-zinc-400">
                  Manually trigger an update popup and native notification across Web, Desktop, and Android apps.
                </p>
              </div>
            </div>
            {activeRelease && (
              <div className="flex items-center gap-2">
                <span className="px-2.5 py-0.5 rounded-full text-[11px] font-medium bg-emerald-500/15 text-emerald-700 dark:text-emerald-300">
                  Active: {activeRelease.version} ({formatShortDate(activeRelease.publishedAt)})
                </span>
                <button
                  type="button"
                  onClick={handleClearRelease}
                  disabled={publishingRelease}
                  className="px-2.5 py-1 rounded-lg border border-stone-200 dark:border-zinc-700 text-[11px] text-zinc-600 dark:text-zinc-300 hover:bg-stone-100 dark:hover:bg-zinc-800 cursor-pointer"
                >
                  Clear
                </button>
              </div>
            )}
          </div>

          {releaseBanner && (
            <div className="px-3 py-2 rounded-lg text-xs font-medium bg-emerald-50 text-emerald-800 border border-emerald-200 dark:bg-emerald-500/10 dark:text-emerald-300 dark:border-emerald-500/20">
              {releaseBanner}
            </div>
          )}

          <form onSubmit={handlePublishRelease} className="grid grid-cols-1 sm:grid-cols-12 gap-2.5">
            <input
              type="text"
              required
              value={relVersion}
              onChange={(e) => setRelVersion(e.target.value)}
              placeholder="Version (e.g. v0.2.0)"
              className="sm:col-span-2 px-3 py-2 rounded-lg border border-stone-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 text-xs"
            />
            <input
              type="text"
              required
              value={relTitle}
              onChange={(e) => setRelTitle(e.target.value)}
              placeholder="Update title (e.g. Cadence v0.2.0 is live!)"
              className="sm:col-span-4 px-3 py-2 rounded-lg border border-stone-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 text-xs"
            />
            <input
              type="url"
              value={relUrl}
              onChange={(e) => setRelUrl(e.target.value)}
              placeholder="Download URL"
              className="sm:col-span-4 px-3 py-2 rounded-lg border border-stone-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 text-xs"
            />
            <button
              type="submit"
              disabled={publishingRelease}
              className="sm:col-span-2 inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg text-xs font-semibold text-white hover:opacity-90 disabled:opacity-50 cursor-pointer"
              style={{ backgroundColor: 'var(--accent-color)' }}
            >
              <Send className="w-3.5 h-3.5" />
              {publishingRelease ? 'Sending...' : 'Push Update'}
            </button>
            <textarea
              rows={2}
              value={relNotes}
              onChange={(e) => setRelNotes(e.target.value)}
              placeholder="What's new in this version? (optional release notes)"
              className="sm:col-span-12 px-3 py-2 rounded-lg border border-stone-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 text-xs"
            />
          </form>
        </div>

        <AdminCampaignsCard />

        {/* Main Split: Users List + Full User Activity Inspector */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          {/* Left: Users Table */}
          <div className="lg:col-span-5 rounded-2xl border border-stone-200 dark:border-zinc-800 bg-[#FAF9F7] dark:bg-[#161618] p-4 space-y-3">
            <div className="flex items-center gap-2 px-3 py-2 rounded-lg border border-stone-200 dark:border-zinc-800 bg-white dark:bg-zinc-900">
              <Search className="w-3.5 h-3.5 text-zinc-400" />
              <label htmlFor="admin-user-search" className="sr-only">
                Search users
              </label>
              <input
                id="admin-user-search"
                type="text"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Search users by name, email, or handle..."
                className="flex-1 bg-transparent text-xs rounded focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-zinc-400/50 text-zinc-900 dark:text-zinc-100"
              />
            </div>

            <div className="space-y-2 max-h-[620px] overflow-y-auto pr-1">
              {filteredUsers.map((u) => {
                const selected = selectedUserId === u.id;
                return (
                  <button
                    key={u.id}
                    type="button"
                    onClick={() => {
                      setSelectedUserId(u.id);
                      setDetailTab('overview');
                    }}
                    className={`w-full text-left rounded-xl border p-3 transition cursor-pointer ${
                      selected
                        ? 'bg-white dark:bg-zinc-900 border-indigo-500/60 shadow-xs'
                        : 'bg-white/70 dark:bg-zinc-900/50 border-stone-200 dark:border-zinc-800 hover:bg-white dark:hover:bg-zinc-900'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2.5 min-w-0">
                        <div className="w-8 h-8 rounded-full bg-zinc-900 dark:bg-zinc-100 text-white dark:text-zinc-900 text-xs font-semibold flex items-center justify-center shrink-0">
                          {u.initials}
                        </div>
                        <div className="min-w-0">
                          <div className="flex items-center gap-1.5">
                            <span className="text-xs font-semibold truncate">
                              {u.name}
                            </span>
                            {u.role === 'admin' && (
                              <span className="text-[10px] px-1.5 py-0.5 rounded bg-indigo-500/15 text-indigo-600 dark:text-indigo-400 font-medium">
                                Admin
                              </span>
                            )}
                          </div>
                          <div className="text-[11px] text-zinc-500 truncate">
                            {u.email}
                          </div>
                        </div>
                      </div>
                      <span className="text-[10px] font-mono-num text-zinc-400 shrink-0">
                        {formatShortDate(u.lastActiveAt)}
                      </span>
                    </div>

                    <div className="mt-2.5 flex flex-wrap gap-1.5 text-[10px] font-mono-num">
                      <span className="px-2 py-0.5 rounded bg-stone-100 dark:bg-zinc-800 text-zinc-600 dark:text-zinc-300">
                        {u.eventsCount} events
                      </span>
                      <span className="px-2 py-0.5 rounded bg-stone-100 dark:bg-zinc-800 text-zinc-600 dark:text-zinc-300">
                        {u.applicationsCount} apps
                      </span>
                      <span className="px-2 py-0.5 rounded bg-stone-100 dark:bg-zinc-800 text-zinc-600 dark:text-zinc-300">
                        {u.examPlansCount} plans
                      </span>
                      <span className="px-2 py-0.5 rounded bg-emerald-500/10 text-emerald-700 dark:text-emerald-400">
                        {u.maxStreak}d streak
                      </span>
                      {u.hasGeminiKey && (
                        <span className="px-2 py-0.5 rounded bg-indigo-500/10 text-indigo-600 dark:text-indigo-400">
                          Gemini ✓
                        </span>
                      )}
                      {u.hasFirecrawlKey && (
                        <span className="px-2 py-0.5 rounded bg-amber-500/10 text-amber-600 dark:text-amber-400">
                          Firecrawl ✓
                        </span>
                      )}
                    </div>
                  </button>
                );
              })}
              {!loading && filteredUsers.length === 0 && (
                <p className="text-xs text-zinc-500 text-center py-8">
                  No matching users found.
                </p>
              )}
            </div>
          </div>

          {/* Right: Detailed User Inspector */}
          <div className="lg:col-span-7 rounded-2xl border border-stone-200 dark:border-zinc-800 bg-[#FAF9F7] dark:bg-[#161618] p-5 space-y-4">
            {loadingDetail && (
              <div className="text-xs text-zinc-500 py-12 text-center">
                Loading user activity...
              </div>
            )}

            {!loadingDetail && !detail && (
              <div className="text-xs text-zinc-500 py-12 text-center">
                Select a user from the left to inspect all their tracking, jobs,
                habits, and activities.
              </div>
            )}

            {!loadingDetail && detail && (
              <>
                <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-stone-200 dark:border-zinc-800">
                  <div className="flex items-center gap-3">
                    <div className="w-10 h-10 rounded-full bg-zinc-900 dark:bg-zinc-100 text-white dark:text-zinc-900 text-sm font-semibold flex items-center justify-center">
                      {detail.user.initials}
                    </div>
                    <div>
                      <div className="flex items-center gap-2">
                        <h2 className="text-sm font-semibold">{detail.user.name}</h2>
                        <span className="text-[10px] px-2 py-0.5 rounded-full bg-stone-200/70 dark:bg-zinc-800 text-zinc-600 dark:text-zinc-300 font-mono-num">
                          {detail.user.role}
                        </span>
                      </div>
                      <p className="text-xs text-zinc-500">
                        {detail.user.email} · Joined {formatShortDate(detail.user.createdAt)}
                      </p>
                    </div>
                  </div>

                  {detail.user.id !== currentUserId && (
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        disabled={updatingRole || deletingUser}
                        onClick={() =>
                          handleRoleChange(
                            detail.user.id,
                            detail.user.role === 'admin' ? 'user' : 'admin'
                          )
                        }
                        className="text-xs px-3 py-1.5 rounded-lg border border-stone-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 hover:bg-stone-100 dark:hover:bg-zinc-800 cursor-pointer disabled:opacity-50"
                      >
                        {detail.user.role === 'admin' ? 'Demote to User' : 'Make Admin'}
                      </button>
                      <button
                        type="button"
                        disabled={deletingUser || updatingRole}
                        onClick={() => handleDeleteUser(detail.user.id)}
                        className="inline-flex items-center gap-1.5 text-xs px-3 py-1.5 rounded-lg border border-rose-200 dark:border-rose-900/60 bg-rose-50 dark:bg-rose-950/40 text-rose-700 dark:text-rose-300 hover:bg-rose-100 dark:hover:bg-rose-900/50 cursor-pointer disabled:opacity-50"
                        title="Permanently delete this user account and all their data"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                        {deletingUser ? 'Deleting...' : 'Delete Account'}
                      </button>
                    </div>
                  )}
                </div>

                {/* Sub-tabs */}
                <div className="flex flex-wrap gap-1.5">
                  {(
                    [
                      ['overview', 'Overview & Keys'],
                      ['applications', `Applications (${detail.applications.length})`],
                      ['habits', `Habits (${detail.habits.length})`],
                      ['exams', `Exam Plans (${detail.examPlans.length})`],
                      ['events', `Events (${detail.events.length})`],
                      ['jobs', `Scraped Jobs (${detail.scrapedJobs.length})`],
                    ] as [DetailTab, string][]
                  ).map(([t, label]) => (
                    <button
                      key={t}
                      type="button"
                      onClick={() => setDetailTab(t)}
                      className={`px-2.5 py-1.5 rounded-lg text-xs font-medium transition cursor-pointer ${
                        detailTab === t
                          ? 'bg-zinc-900 dark:bg-zinc-100 text-white dark:text-zinc-900'
                          : 'bg-white dark:bg-zinc-900 border border-stone-200 dark:border-zinc-800 text-zinc-600 dark:text-zinc-400'
                      }`}
                    >
                      {label}
                    </button>
                  ))}
                </div>

                {/* Tab Content */}
                {detailTab === 'overview' && (
                  <div className="space-y-3 text-xs">
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div className="rounded-xl border border-stone-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 p-3.5 space-y-1.5">
                        <div className="text-[11px] text-zinc-500 font-medium">
                          API Keys &amp; AI Configuration
                        </div>
                        <div>
                          Gemini API Key:{' '}
                          <span className="font-mono-num font-semibold">
                            {detail.settings.hasGeminiKey ? 'Configured ✓' : 'Not set'}
                          </span>
                        </div>
                        <div>
                          Firecrawl API Key:{' '}
                          <span className="font-mono-num font-semibold">
                            {detail.settings.hasFirecrawlKey ? 'Configured ✓' : 'Not set'}
                          </span>
                        </div>
                        <div>
                          Model:{' '}
                          <span className="font-mono-num">{detail.settings.geminiModel}</span>
                        </div>
                      </div>

                      <div className="rounded-xl border border-stone-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 p-3.5 space-y-1.5">
                        <div className="text-[11px] text-zinc-500 font-medium">
                          Coding Profiles &amp; Preferences
                        </div>
                        <div>
                          LeetCode:{' '}
                          <span className="font-mono-num">
                            {detail.settings.leetcodeUsername || '—'}
                          </span>
                        </div>
                        <div>
                          GitHub:{' '}
                          <span className="font-mono-num">
                            {detail.settings.githubUsername || '—'}
                          </span>
                        </div>
                        <div>
                          Warning Alarm:{' '}
                          <span className="font-mono-num">
                            {detail.settings.habitWarningTime}
                          </span>
                        </div>
                      </div>
                    </div>

                    <div className="rounded-xl border border-stone-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 p-3.5 space-y-1">
                      <div className="text-[11px] text-zinc-500 font-medium">
                        Extracted Resume Skills
                      </div>
                      <p className="text-zinc-700 dark:text-zinc-300">
                        {detail.settings.resumeSkills || 'No resume skills extracted yet.'}
                      </p>
                    </div>
                  </div>
                )}

                {detailTab === 'applications' && (
                  <div className="space-y-2 max-h-[460px] overflow-y-auto pr-1">
                    {detail.applications.length === 0 ? (
                      <p className="text-xs text-zinc-500 py-6 text-center">
                        No job applications logged by this user.
                      </p>
                    ) : (
                      detail.applications.map((a) => (
                        <div
                          key={a.id}
                          className="rounded-xl border border-stone-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 p-3 flex items-start justify-between gap-3"
                        >
                          <div className="space-y-0.5 min-w-0">
                            <div className="text-xs font-semibold">
                              {a.company} — {a.role}
                            </div>
                            <div className="text-[11px] text-zinc-500">
                              {a.location} · Updated {formatShortDate(a.updatedAt)}
                            </div>
                            {a.notes && (
                              <p className="text-[11px] text-zinc-600 dark:text-zinc-400">
                                {a.notes}
                              </p>
                            )}
                          </div>
                          <div className="flex items-center gap-2 shrink-0">
                            <span className="text-[10px] font-mono-num uppercase px-2 py-0.5 rounded bg-indigo-500/10 text-indigo-600 dark:text-indigo-400">
                              {a.stage}
                            </span>
                            {a.jobUrl && (
                              <a
                                href={a.jobUrl}
                                target="_blank"
                                rel="noreferrer"
                                className="text-zinc-400 hover:text-zinc-700 dark:hover:text-zinc-200"
                              >
                                <ExternalLink className="w-3.5 h-3.5" />
                              </a>
                            )}
                          </div>
                        </div>
                      ))
                    )}
                  </div>
                )}

                {detailTab === 'habits' && (
                  <div className="space-y-2 max-h-[460px] overflow-y-auto pr-1">
                    {detail.habits.map((h) => (
                      <div
                        key={h.id}
                        className="rounded-xl border border-stone-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 p-3 flex items-center justify-between gap-3"
                      >
                        <div>
                          <div className="text-xs font-semibold">{h.name}</div>
                          <div className="text-[11px] text-zinc-500">
                            {h.lastDetails || h.type}
                          </div>
                        </div>
                        <div className="flex items-center gap-3 text-xs font-mono-num shrink-0">
                          <span>
                            {h.currentCount}/{h.targetCount}
                          </span>
                          <span className="inline-flex items-center gap-1 text-amber-500">
                            <Flame className="w-3.5 h-3.5" />
                            {h.streak}d
                          </span>
                          {h.lastStatus === 'met' ? (
                            <CheckCircle2 className="w-4 h-4 text-emerald-500" />
                          ) : (
                            <Clock className="w-4 h-4 text-zinc-400" />
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                )}

                {detailTab === 'exams' && (
                  <div className="space-y-2 max-h-[460px] overflow-y-auto pr-1">
                    {detail.examPlans.length === 0 ? (
                      <p className="text-xs text-zinc-500 py-6 text-center">
                        No exam plans created by this user.
                      </p>
                    ) : (
                      detail.examPlans.map((p) => (
                        <div
                          key={p.id}
                          className="rounded-xl border border-stone-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 p-3 flex items-center justify-between gap-3"
                        >
                          <div>
                            <div className="text-xs font-semibold">{p.subject}</div>
                            <div className="text-[11px] text-zinc-500 flex flex-wrap items-center gap-x-3 gap-y-0.5">
                              <span>Exam: {p.examDate}</span>
                              <span>{p.dailyHours}h/day</span>
                              <span>{p.topics.length} topics</span>
                              <span>{p.plannedBlocks.length} blocks</span>
                            </div>
                          </div>
                          <span className="text-[10px] font-mono-num px-2 py-0.5 rounded bg-stone-100 dark:bg-zinc-800">
                            {p.isRegisteredToCalendar ? 'In Calendar' : 'Draft'}
                          </span>
                        </div>
                      ))
                    )}
                  </div>
                )}

                {detailTab === 'events' && (
                  <div className="space-y-2 max-h-[460px] overflow-y-auto pr-1">
                    {detail.events.length === 0 ? (
                      <p className="text-xs text-zinc-500 py-6 text-center">
                        No calendar events for this user.
                      </p>
                    ) : (
                      detail.events.slice(0, 60).map((e) => (
                        <div
                          key={e.id}
                          className="rounded-xl border border-stone-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 p-3 flex items-center justify-between gap-3"
                        >
                          <div className="min-w-0">
                            <div className="text-xs font-semibold truncate">{e.title}</div>
                            <div className="text-[11px] text-zinc-500 font-mono-num">
                              {formatShortDate(e.startTime)} · {e.sourceModule}
                            </div>
                          </div>
                          <span className="text-[10px] font-mono-num uppercase px-2 py-0.5 rounded bg-stone-100 dark:bg-zinc-800">
                            {e.status}
                          </span>
                        </div>
                      ))
                    )}
                  </div>
                )}

                {detailTab === 'jobs' && (
                  <div className="space-y-2 max-h-[460px] overflow-y-auto pr-1">
                    {detail.scrapedJobs.length === 0 ? (
                      <p className="text-xs text-zinc-500 py-6 text-center">
                        No scraped jobs for this user.
                      </p>
                    ) : (
                      detail.scrapedJobs.slice(0, 60).map((j) => (
                        <div
                          key={j.id}
                          className="rounded-xl border border-stone-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 p-3 flex items-center justify-between gap-3"
                        >
                          <div className="min-w-0">
                            <div className="text-xs font-semibold truncate">
                              {j.role} @ {j.company}
                            </div>
                            <div className="text-[11px] text-zinc-500">
                              {j.location} · {j.source}
                            </div>
                          </div>
                          <div className="flex items-center gap-2 shrink-0 text-[10px] font-mono-num">
                            <span className="px-2 py-0.5 rounded bg-emerald-500/10 text-emerald-600 dark:text-emerald-400">
                              {j.matchScore}%
                            </span>
                            {j.savedToCrm && (
                              <span className="px-2 py-0.5 rounded bg-indigo-500/10 text-indigo-600 dark:text-indigo-400">
                                Saved
                              </span>
                            )}
                          </div>
                        </div>
                      ))
                    )}
                  </div>
                )}
              </>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
