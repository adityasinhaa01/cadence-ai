import { useState, FormEvent } from 'react';
import {
  Briefcase,
  Plus,
  ExternalLink,
  Calendar,
  Trash2,
  X,
  Search,
  LayoutGrid,
  Table2,
} from 'lucide-react';
import type { ApplicationDTO, ApplicationStage } from '@cadence/shared';
import { api } from '../lib/api';

interface InternshipCrmViewProps {
  applications: ApplicationDTO[];
  onRefreshAll: () => Promise<void>;
}

const STAGES: { id: ApplicationStage; label: string; color: string }[] = [
  { id: 'saved', label: 'Saved', color: '#64748b' },
  { id: 'applied', label: 'Applied', color: '#3b82f6' },
  { id: 'oa_test', label: 'OA / Test', color: '#f59e0b' },
  { id: 'interview', label: 'Interview', color: '#6366f1' },
  { id: 'offer', label: 'Offer', color: '#10b981' },
  { id: 'rejected', label: 'Rejected', color: '#f43f5e' },
];

export function InternshipCrmView({
  applications,
  onRefreshAll,
}: InternshipCrmViewProps) {
  const [modalOpen, setModalOpen] = useState(false);
  const [viewMode, setViewMode] = useState<'table' | 'kanban'>('table');
  const [searchQuery, setSearchQuery] = useState('');
  const [stageFilter, setStageFilter] = useState<'all' | ApplicationStage>('all');
  const [selectedAppId, setSelectedAppId] = useState<string | null>(null);
  const [mobileStage, setMobileStage] = useState<ApplicationStage>('saved');
  const [company, setCompany] = useState('');
  const [role, setRole] = useState('');
  const [location, setLocation] = useState('Remote');
  const [stage, setStage] = useState<ApplicationStage>('applied');
  const [oaDeadline, setOaDeadline] = useState('');
  const [interviewTime, setInterviewTime] = useState('');
  const [jobUrl, setJobUrl] = useState('');
  const [notes, setNotes] = useState('');
  const [saving, setSaving] = useState(false);

  async function handleCreate(e: FormEvent) {
    e.preventDefault();
    if (!company.trim() || !role.trim() || saving) return;
    setSaving(true);
    try {
      await api.createApplication({
        company: company.trim(),
        role: role.trim(),
        location: location.trim() || 'Remote',
        stage,
        oaDeadline: oaDeadline ? new Date(oaDeadline).toISOString() : null,
        interviewTime: interviewTime
          ? new Date(interviewTime).toISOString()
          : null,
        jobUrl: jobUrl.trim(),
        notes: notes.trim(),
      });
      setCompany('');
      setRole('');
      setOaDeadline('');
      setInterviewTime('');
      setJobUrl('');
      setNotes('');
      setModalOpen(false);
      await onRefreshAll();
    } finally {
      setSaving(false);
    }
  }

  async function handleStageChange(app: ApplicationDTO, next: ApplicationStage) {
    await api.updateApplication(app.id, { stage: next });
    await onRefreshAll();
  }

  async function handleDelete(id: string) {
    await api.deleteApplication(id);
    await onRefreshAll();
  }

  const renderApplicationCard = (app: ApplicationDTO) => (
    <div
      key={app.id}
      className="p-3 rounded-xl border border-stone-200/80 dark:border-zinc-800 bg-[#FAF9F7] dark:bg-zinc-950/60 space-y-2"
    >
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <div className="text-xs font-semibold text-zinc-900 dark:text-zinc-100 truncate">
            {app.company}
          </div>
          <div className="text-[11px] text-zinc-600 dark:text-zinc-300 truncate">
            {app.role}
          </div>
        </div>
        <button
          onClick={() => handleDelete(app.id)}
          className="p-1 text-zinc-400 hover:text-rose-600 cursor-pointer shrink-0"
          title="Delete"
        >
          <Trash2 className="w-3.5 h-3.5" />
        </button>
      </div>

      <div className="text-[10px] text-zinc-400 flex items-center justify-between">
        <span>{app.location}</span>
        {app.jobUrl && (
          <a
            href={app.jobUrl}
            target="_blank"
            rel="noreferrer"
            className="inline-flex items-center gap-0.5 text-indigo-500 hover:underline"
          >
            Link <ExternalLink className="w-2.5 h-2.5" />
          </a>
        )}
      </div>

      {(app.oaDeadline || app.interviewTime) && (
        <div className="text-[10px] text-indigo-600 dark:text-indigo-400 flex items-center gap-1 font-medium">
          <Calendar className="w-3 h-3" />
          <span>
            {app.interviewTime
              ? `Interview: ${new Date(app.interviewTime).toLocaleDateString()}`
              : `OA: ${new Date(app.oaDeadline!).toLocaleDateString()}`}
          </span>
        </div>
      )}

      <select
        value={app.stage}
        onChange={(e) =>
          handleStageChange(app, e.target.value as ApplicationStage)
        }
        className="w-full px-2 py-1 rounded-md border border-stone-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 text-[11px] text-zinc-700 dark:text-zinc-300"
      >
        {STAGES.map((s) => (
          <option key={s.id} value={s.id}>
            Stage: {s.label}
          </option>
        ))}
      </select>
    </div>
  );

  const filteredApps = applications.filter((a) => {
    if (stageFilter !== 'all' && a.stage !== stageFilter) return false;
    const q = searchQuery.trim().toLowerCase();
    if (
      q &&
      !a.company.toLowerCase().includes(q) &&
      !a.role.toLowerCase().includes(q) &&
      !a.location.toLowerCase().includes(q)
    ) {
      return false;
    }
    return true;
  });

  const selectedApp = applications.find((a) => a.id === selectedAppId) || null;
  const activeMobileStage =
    STAGES.find((s) => s.id === mobileStage) || STAGES[0];
  const mobileStageApps = filteredApps.filter((a) => a.stage === mobileStage);

  return (
    <div className="flex-1 flex flex-col overflow-hidden bg-[var(--bg-app)]">
      {/* Header */}
      <div className="px-4 sm:px-6 py-3.5 border-b border-[var(--border-subtle)] bg-[var(--bg-surface)] flex flex-wrap items-center justify-between gap-3 shrink-0">
        <div>
          <div className="flex items-center gap-2">
            <Briefcase
              className="w-5 h-5"
              style={{ color: 'var(--accent-color)' }}
            />
            <h1 className="text-[20px] font-semibold tracking-tight text-[var(--text-primary)]">
              Internship CRM
            </h1>
          </div>
          <p className="text-[12.5px] text-[var(--text-muted)] mt-0.5">
            Track applications across stages. OA deadlines &amp; interviews sync to your calendar.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="relative w-48 sm:w-56">
            <Search className="w-3.5 h-3.5 text-[var(--text-muted)] absolute left-2.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search company or role…"
              className="w-full pl-8 pr-2.5 py-1.5 rounded-md border border-[var(--border-subtle)] bg-[var(--bg-app)] text-[12.5px] text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none"
            />
          </div>

          <select
            value={stageFilter}
            onChange={(e) => setStageFilter(e.target.value as 'all' | ApplicationStage)}
            className="hidden md:block px-2.5 py-1.5 rounded-md border border-[var(--border-subtle)] bg-[var(--bg-app)] text-[12.5px] text-[var(--text-primary)]"
          >
            <option value="all">All Stages</option>
            {STAGES.map((s) => (
              <option key={s.id} value={s.id}>
                {s.label}
              </option>
            ))}
          </select>

          <div className="hidden md:inline-flex rounded-md border border-[var(--border-subtle)] bg-[var(--bg-app)] p-0.5">
            <button
              type="button"
              onClick={() => setViewMode('table')}
              className={`inline-flex items-center gap-1 px-2.5 py-1 rounded text-[12px] font-medium cursor-pointer ${
                viewMode === 'table'
                  ? 'bg-[var(--bg-surface)] text-[var(--text-primary)] shadow-2xs'
                  : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
              }`}
            >
              <Table2 className="w-3.5 h-3.5" />
              Table
            </button>
            <button
              type="button"
              onClick={() => setViewMode('kanban')}
              className={`inline-flex items-center gap-1 px-2.5 py-1 rounded text-[12px] font-medium cursor-pointer ${
                viewMode === 'kanban'
                  ? 'bg-[var(--bg-surface)] text-[var(--text-primary)] shadow-2xs'
                  : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
              }`}
            >
              <LayoutGrid className="w-3.5 h-3.5" />
              Kanban
            </button>
          </div>

          <button
            onClick={() => setModalOpen(true)}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-[12.5px] font-medium text-white hover:opacity-90 cursor-pointer"
            style={{ backgroundColor: 'var(--accent-color)' }}
          >
            <Plus className="w-3.5 h-3.5" />
            Add Application
          </button>
        </div>
      </div>

      {/* Mobile Stage Dropdown View */}
      <div className="md:hidden flex-1 flex flex-col overflow-hidden p-4 space-y-3">
        <div className="flex items-center gap-2.5 shrink-0">
          <span
            className="w-2 h-6 rounded-full shrink-0"
            style={{ backgroundColor: activeMobileStage.color }}
          />
          <select
            aria-label="Filter CRM stage"
            value={mobileStage}
            onChange={(e) => setMobileStage(e.target.value as ApplicationStage)}
            className="flex-1 px-3 py-2 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] text-xs font-semibold text-[var(--text-primary)]"
          >
            {STAGES.map((st) => {
              const count = filteredApps.filter((a) => a.stage === st.id).length;
              return (
                <option key={st.id} value={st.id}>
                  {st.label} ({count})
                </option>
              );
            })}
          </select>
        </div>

        <div className="flex-1 overflow-y-auto space-y-2.5 pb-24">
          {mobileStageApps.length === 0 ? (
            <div className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] text-xs text-[var(--text-muted)] text-center py-10">
              No applications in {activeMobileStage.label}
            </div>
          ) : (
            mobileStageApps.map((app) => renderApplicationCard(app))
          )}
        </div>
      </div>

      {/* Desktop Workspace: Table or Kanban + Detail Drawer */}
      <div className="hidden md:flex flex-1 min-h-0 overflow-hidden">
        <div className="flex-1 overflow-auto p-5">
          {viewMode === 'table' ? (
            <div className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] overflow-hidden">
              <table className="w-full text-left border-collapse text-[12.5px]">
                <thead>
                  <tr className="border-b border-[var(--border-subtle)] bg-[var(--bg-app)] text-[11.5px] font-medium text-[var(--text-muted)]">
                    <th className="px-4 py-2.5">Company</th>
                    <th className="px-4 py-2.5">Role</th>
                    <th className="px-4 py-2.5">Location</th>
                    <th className="px-4 py-2.5">Stage</th>
                    <th className="px-4 py-2.5">Next Deadline</th>
                    <th className="px-4 py-2.5 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--border-subtle)]">
                  {filteredApps.length === 0 ? (
                    <tr>
                      <td colSpan={6} className="px-4 py-10 text-center text-[var(--text-muted)]">
                        No applications match the current filters.
                      </td>
                    </tr>
                  ) : (
                    filteredApps.map((app) => {
                      const st = STAGES.find((s) => s.id === app.stage) || STAGES[0];
                      const nextDeadline = app.interviewTime || app.oaDeadline;
                      return (
                        <tr
                          key={app.id}
                          onClick={() => setSelectedAppId(app.id)}
                          className={`cursor-pointer transition hover:bg-[var(--bg-app)]/70 ${
                            selectedAppId === app.id ? 'bg-[var(--bg-elevated)]/60' : ''
                          }`}
                        >
                          <td className="px-4 py-2.5 font-semibold text-[var(--text-primary)]">
                            {app.company}
                          </td>
                          <td className="px-4 py-2.5 text-[var(--text-secondary)]">
                            {app.role}
                          </td>
                          <td className="px-4 py-2.5 text-[var(--text-muted)]">
                            {app.location}
                          </td>
                          <td className="px-4 py-2.5" onClick={(e) => e.stopPropagation()}>
                            <select
                              value={app.stage}
                              onChange={(e) =>
                                handleStageChange(app, e.target.value as ApplicationStage)
                              }
                              className="px-2 py-1 rounded border border-[var(--border-subtle)] bg-[var(--bg-app)] text-[11.5px] font-medium"
                              style={{ color: st.color }}
                            >
                              {STAGES.map((s) => (
                                <option key={s.id} value={s.id}>
                                  {s.label}
                                </option>
                              ))}
                            </select>
                          </td>
                          <td className="px-4 py-2.5 font-mono-num text-[11.5px] text-[var(--text-muted)]">
                            {nextDeadline
                              ? new Date(nextDeadline).toLocaleDateString('en-US', {
                                  month: 'short',
                                  day: 'numeric',
                                })
                              : '—'}
                          </td>
                          <td className="px-4 py-2.5 text-right" onClick={(e) => e.stopPropagation()}>
                            <div className="inline-flex items-center gap-1">
                              {app.jobUrl && (
                                <a
                                  href={app.jobUrl}
                                  target="_blank"
                                  rel="noreferrer"
                                  className="p-1 rounded text-[var(--text-muted)] hover:text-[var(--text-primary)]"
                                  title="Open job link"
                                >
                                  <ExternalLink className="w-3.5 h-3.5" />
                                </a>
                              )}
                              <button
                                type="button"
                                onClick={() => handleDelete(app.id)}
                                className="p-1 rounded text-[var(--text-muted)] hover:text-rose-500 cursor-pointer"
                                title="Delete application"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
          ) : (
        <div className="flex gap-3.5 items-start min-w-max">
          {STAGES.map((st) => {
            const items = filteredApps.filter((a) => a.stage === st.id);
            return (
              <div
                key={st.id}
                className="w-68 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] flex flex-col max-h-[calc(100vh-170px)] overflow-hidden"
              >
                <div className="px-3.5 py-2.5 border-b border-[var(--border-subtle)] flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <span
                      className="w-1 h-3.5 rounded-full"
                      style={{ backgroundColor: st.color }}
                    />
                    <span className="text-xs font-semibold text-[var(--text-primary)]">
                      {st.label}
                    </span>
                  </div>
                  <span className="text-[11px] px-1.5 py-0.5 rounded bg-[var(--bg-elevated)] text-[var(--text-muted)] font-mono-num">
                    {items.length}
                  </span>
                </div>

                <div className="p-2.5 space-y-2.5 overflow-y-auto flex-1">
                  {items.length === 0 ? (
                    <div className="text-[11px] text-zinc-400 text-center py-8">
                      No applications
                    </div>
                  ) : (
                    items.map((app) => renderApplicationCard(app))
                  )}
                </div>
              </div>
            );
          })}
        </div>
          )}
        </div>

        {/* Application Detail Drawer */}
        {selectedApp && (
          <aside className="w-80 shrink-0 border-l border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4 overflow-y-auto space-y-4">
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0">
                <h3 className="text-[15px] font-semibold text-[var(--text-primary)] truncate">
                  {selectedApp.company}
                </h3>
                <p className="text-[12.5px] text-[var(--text-secondary)]">
                  {selectedApp.role}
                </p>
                <p className="text-[11.5px] text-[var(--text-muted)] mt-0.5">
                  {selectedApp.location}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setSelectedAppId(null)}
                className="p-1 rounded text-[var(--text-muted)] hover:text-[var(--text-primary)] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="space-y-1.5">
              <label className="block text-[11px] font-medium text-[var(--text-muted)]">
                Current Stage
              </label>
              <select
                value={selectedApp.stage}
                onChange={(e) =>
                  handleStageChange(selectedApp, e.target.value as ApplicationStage)
                }
                className="w-full px-2.5 py-1.5 rounded-md border border-[var(--border-subtle)] bg-[var(--bg-app)] text-[12.5px] text-[var(--text-primary)]"
              >
                {STAGES.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.label}
                  </option>
                ))}
              </select>
            </div>

            <div className="space-y-2 text-[12px]">
              {selectedApp.oaDeadline && (
                <div className="p-2.5 rounded-md border border-[var(--border-subtle)] bg-[var(--bg-app)] flex items-center justify-between">
                  <span className="text-[var(--text-muted)]">OA Deadline</span>
                  <span className="font-mono-num text-[var(--text-primary)]">
                    {new Date(selectedApp.oaDeadline).toLocaleDateString()}
                  </span>
                </div>
              )}
              {selectedApp.interviewTime && (
                <div className="p-2.5 rounded-md border border-[var(--border-subtle)] bg-[var(--bg-app)] flex items-center justify-between">
                  <span className="text-[var(--text-muted)]">Interview</span>
                  <span className="font-mono-num text-[var(--text-primary)]">
                    {new Date(selectedApp.interviewTime).toLocaleString()}
                  </span>
                </div>
              )}
              {selectedApp.notes && (
                <div className="p-2.5 rounded-md border border-[var(--border-subtle)] bg-[var(--bg-app)] space-y-1">
                  <div className="text-[11px] font-medium text-[var(--text-muted)]">Notes</div>
                  <p className="text-[12px] text-[var(--text-secondary)] whitespace-pre-wrap">
                    {selectedApp.notes}
                  </p>
                </div>
              )}
            </div>

            <div className="pt-2 border-t border-[var(--border-subtle)] flex items-center justify-between gap-2">
              {selectedApp.jobUrl ? (
                <a
                  href={selectedApp.jobUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md border border-[var(--border-subtle)] bg-[var(--bg-app)] text-[12px] font-medium text-[var(--text-primary)] hover:bg-[var(--bg-elevated)]"
                >
                  <ExternalLink className="w-3.5 h-3.5" />
                  Open Listing
                </a>
              ) : (
                <span />
              )}
              <button
                type="button"
                onClick={async () => {
                  await handleDelete(selectedApp.id);
                  setSelectedAppId(null);
                }}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-md text-[12px] text-rose-500 hover:bg-rose-500/10 cursor-pointer"
              >
                <Trash2 className="w-3.5 h-3.5" />
                Delete
              </button>
            </div>
          </aside>
        )}
      </div>

      {/* Add Application Modal */}
      {modalOpen && (
        <div className="fixed inset-0 z-50 bg-black/40 backdrop-blur-2xs flex items-center justify-center p-4">
          <div className="w-full max-w-md rounded-2xl border border-stone-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 shadow-xl overflow-hidden">
            <div className="px-5 py-3.5 border-b border-stone-200 dark:border-zinc-800 flex items-center justify-between">
              <h3 className="text-sm font-semibold">Add Internship / Role</h3>
              <button
                onClick={() => setModalOpen(false)}
                className="p-1 text-zinc-400 hover:text-zinc-700 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleCreate} className="p-5 space-y-3">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label
                    htmlFor="crm-company-input"
                    className="block text-xs font-medium text-zinc-600 dark:text-zinc-400 mb-1"
                  >
                    Company
                  </label>
                  <input
                    id="crm-company-input"
                    type="text"
                    required
                    value={company}
                    onChange={(e) => setCompany(e.target.value)}
                    placeholder="e.g., Stripe"
                    className="w-full px-3 py-2 rounded-lg border border-stone-200 dark:border-zinc-700 bg-[#FAF9F7] dark:bg-[#111113] text-xs"
                  />
                </div>
                <div>
                  <label
                    htmlFor="crm-role-input"
                    className="block text-xs font-medium text-zinc-600 dark:text-zinc-400 mb-1"
                  >
                    Role
                  </label>
                  <input
                    id="crm-role-input"
                    type="text"
                    required
                    value={role}
                    onChange={(e) => setRole(e.target.value)}
                    placeholder="e.g., SDE Intern"
                    className="w-full px-3 py-2 rounded-lg border border-stone-200 dark:border-zinc-700 bg-[#FAF9F7] dark:bg-[#111113] text-xs"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-zinc-600 dark:text-zinc-400 mb-1">
                    Location
                  </label>
                  <input
                    type="text"
                    value={location}
                    onChange={(e) => setLocation(e.target.value)}
                    className="w-full px-3 py-2 rounded-lg border border-stone-200 dark:border-zinc-700 bg-[#FAF9F7] dark:bg-[#111113] text-xs"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-zinc-600 dark:text-zinc-400 mb-1">
                    Stage
                  </label>
                  <select
                    value={stage}
                    onChange={(e) =>
                      setStage(e.target.value as ApplicationStage)
                    }
                    className="w-full px-2.5 py-2 rounded-lg border border-stone-200 dark:border-zinc-700 bg-[#FAF9F7] dark:bg-[#111113] text-xs"
                  >
                    {STAGES.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.label}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-[11px] font-medium text-zinc-600 dark:text-zinc-400 mb-1">
                    OA Deadline (auto-syncs)
                  </label>
                  <input
                    type="datetime-local"
                    value={oaDeadline}
                    onChange={(e) => setOaDeadline(e.target.value)}
                    className="w-full px-2 py-1.5 rounded-lg border border-stone-200 dark:border-zinc-700 bg-[#FAF9F7] dark:bg-[#111113] text-xs"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-medium text-zinc-600 dark:text-zinc-400 mb-1">
                    Interview Time (auto-syncs)
                  </label>
                  <input
                    type="datetime-local"
                    value={interviewTime}
                    onChange={(e) => setInterviewTime(e.target.value)}
                    className="w-full px-2 py-1.5 rounded-lg border border-stone-200 dark:border-zinc-700 bg-[#FAF9F7] dark:bg-[#111113] text-xs"
                  />
                </div>
              </div>

              <div>
                <label
                  htmlFor="crm-job-url-input"
                  className="block text-xs font-medium text-zinc-600 dark:text-zinc-400 mb-1"
                >
                  Job URL
                </label>
                <input
                  id="crm-job-url-input"
                  type="url"
                  value={jobUrl}
                  onChange={(e) => setJobUrl(e.target.value)}
                  placeholder="https://..."
                  className="w-full px-3 py-2 rounded-lg border border-stone-200 dark:border-zinc-700 bg-[#FAF9F7] dark:bg-[#111113] text-xs"
                />
              </div>

              <div className="pt-2 flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  className="px-3 py-1.5 rounded-lg text-xs text-zinc-500 hover:bg-stone-100 dark:hover:bg-stone-800 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="px-4 py-1.5 rounded-lg text-xs font-semibold text-white cursor-pointer"
                  style={{ backgroundColor: 'var(--accent-color)' }}
                >
                  {saving ? 'Saving...' : 'Save Application'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
