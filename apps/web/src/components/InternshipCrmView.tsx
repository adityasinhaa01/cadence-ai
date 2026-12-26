import { useState, FormEvent } from 'react';
import {
  Briefcase,
  Plus,
  ExternalLink,
  Calendar,
  Trash2,
  X,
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

  const activeMobileStage =
    STAGES.find((s) => s.id === mobileStage) || STAGES[0];
  const mobileStageApps = applications.filter((a) => a.stage === mobileStage);

  return (
    <div className="flex-1 flex flex-col overflow-hidden bg-white dark:bg-[#111113]">
      {/* Header */}
      <div className="px-6 py-4 border-b border-stone-200 dark:border-zinc-800 flex flex-wrap items-center justify-between gap-3 shrink-0">
        <div>
          <div className="flex items-center gap-2">
            <Briefcase
              className="w-5 h-5"
              style={{ color: 'var(--accent-color)' }}
            />
            <h1 className="text-lg font-semibold text-zinc-900 dark:text-zinc-100">
              Internship & Placement CRM
            </h1>
          </div>
          <p className="text-xs text-zinc-500 dark:text-zinc-400 mt-0.5">
            Track applications across stages. OA deadlines & interviews auto-sync to your calendar.
          </p>
        </div>

        <button
          onClick={() => setModalOpen(true)}
          className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-semibold text-white shadow-xs hover:opacity-90 cursor-pointer"
          style={{ backgroundColor: 'var(--accent-color)' }}
        >
          <Plus className="w-3.5 h-3.5" />
          Add Application
        </button>
      </div>

      {/* Mobile Stage Dropdown View */}
      <div className="md:hidden flex-1 flex flex-col overflow-hidden p-4 bg-[#FAF9F7] dark:bg-[#111113] space-y-3">
        <div className="flex items-center gap-2.5 shrink-0">
          <span
            className="w-2 h-6 rounded-full shrink-0"
            style={{ backgroundColor: activeMobileStage.color }}
          />
          <select
            aria-label="Filter CRM stage"
            value={mobileStage}
            onChange={(e) => setMobileStage(e.target.value as ApplicationStage)}
            className="flex-1 px-3 py-2 rounded-xl border border-stone-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 text-xs font-semibold text-zinc-900 dark:text-zinc-100"
          >
            {STAGES.map((st) => {
              const count = applications.filter((a) => a.stage === st.id).length;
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
            <div className="rounded-2xl border border-stone-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 text-xs text-zinc-400 text-center py-10">
              No applications in {activeMobileStage.label}
            </div>
          ) : (
            mobileStageApps.map((app) => renderApplicationCard(app))
          )}
        </div>
      </div>

      {/* Desktop Kanban Pipeline */}
      <div className="hidden md:block flex-1 overflow-x-auto p-5 bg-[#FAF9F7] dark:bg-[#111113]">
        <div className="flex gap-4 h-full min-w-max">
          {STAGES.map((st) => {
            const items = applications.filter((a) => a.stage === st.id);
            return (
              <div
                key={st.id}
                className="w-72 rounded-2xl border border-stone-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 flex flex-col overflow-hidden"
              >
                <div className="px-3.5 py-2.5 border-b border-stone-200 dark:border-zinc-800 flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <span
                      className="w-1 h-3.5 rounded-full"
                      style={{ backgroundColor: st.color }}
                    />
                    <span className="text-xs font-semibold text-zinc-800 dark:text-zinc-200">
                      {st.label}
                    </span>
                  </div>
                  <span className="text-[11px] px-1.5 py-0.5 rounded-full bg-stone-100 dark:bg-zinc-800 text-zinc-500">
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
