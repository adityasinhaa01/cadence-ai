import React, { useState } from 'react';
import {
  AlertTriangle,
  ArrowUpRight,
  BookmarkPlus,
  Briefcase,
  Calendar,
  Check,
  CheckCircle2,
  Code2,
  FileText,
  GraduationCap,
  ListChecks,
  RotateCcw,
  Sparkles,
  X,
} from 'lucide-react';
import type { AiActionCardDTO, AiPendingConfirmationDTO } from '@cadence/shared';
import { api } from '../lib/api';

interface AiActionCardsProps {
  cards?: AiActionCardDTO[];
  pendingConfirmation?: AiPendingConfirmationDTO | null;
  onNavigateModule: (module: string) => void;
  onRefreshModules: (modules: string[]) => void;
  onUpdateConfirmation: (updated: AiPendingConfirmationDTO, summary?: string) => void;
}

function getCardIcon(type: AiActionCardDTO['type']) {
  switch (type) {
    case 'calendar_events':
      return <Calendar className="w-3.5 h-3.5 text-[var(--accent)]" />;
    case 'task_list':
      return <ListChecks className="w-3.5 h-3.5 text-[var(--accent)]" />;
    case 'exam_summary':
      return <GraduationCap className="w-3.5 h-3.5 text-[var(--accent)]" />;
    case 'coding_stats':
      return <Code2 className="w-3.5 h-3.5 text-[var(--accent)]" />;
    case 'crm_summary':
      return <Briefcase className="w-3.5 h-3.5 text-[var(--accent)]" />;
    case 'job_list':
      return <BookmarkPlus className="w-3.5 h-3.5 text-[var(--accent)]" />;
    case 'resume_review':
      return <FileText className="w-3.5 h-3.5 text-[var(--accent)]" />;
    case 'daily_briefing':
      return <Sparkles className="w-3.5 h-3.5 text-[var(--accent)]" />;
    default:
      return <AlertTriangle className="w-3.5 h-3.5 text-amber-400" />;
  }
}

export function AiActionCards({
  cards,
  pendingConfirmation,
  onNavigateModule,
  onRefreshModules,
  onUpdateConfirmation,
}: AiActionCardsProps) {
  const [busyAction, setBusyAction] = useState<string | null>(null);
  const [savedJobs, setSavedJobs] = useState<Record<string, boolean>>({});
  const [completedTasks, setCompletedTasks] = useState<Record<string, boolean>>({});
  const [actionFeedback, setActionFeedback] = useState<string | null>(null);

  const handleSaveJob = async (jobId: string) => {
    setBusyAction(`job-${jobId}`);
    try {
      await api.saveJobToCrm(jobId);
      setSavedJobs((prev) => ({ ...prev, [jobId]: true }));
      onRefreshModules(['crm', 'jobs']);
    } catch {
      // ignore
    } finally {
      setBusyAction(null);
    }
  };

  const handleCompleteTask = async (eventId: string) => {
    setBusyAction(`task-${eventId}`);
    try {
      await api.updateEvent(eventId, { status: 'completed' });
      setCompletedTasks((prev) => ({ ...prev, [eventId]: true }));
      onRefreshModules(['todo', 'calendar']);
    } catch {
      // ignore
    } finally {
      setBusyAction(null);
    }
  };

  const handleConfirm = async () => {
    if (!pendingConfirmation) return;
    setBusyAction('confirm');
    try {
      const res = await api.confirmAssistantAction(pendingConfirmation.id);
      setActionFeedback(res.summary);
      onUpdateConfirmation(res.confirmation, res.summary);
      if (res.mutatedModules.length > 0) {
        onRefreshModules(res.mutatedModules);
      }
    } catch (err) {
      setActionFeedback(err instanceof Error ? err.message : 'Confirmation failed');
    } finally {
      setBusyAction(null);
    }
  };

  const handleCancel = async () => {
    if (!pendingConfirmation) return;
    setBusyAction('cancel');
    try {
      const res = await api.cancelAssistantAction(pendingConfirmation.id);
      onUpdateConfirmation(res.confirmation);
    } finally {
      setBusyAction(null);
    }
  };

  const handleUndo = async () => {
    if (!pendingConfirmation) return;
    setBusyAction('undo');
    try {
      const res = await api.undoAssistantAction(pendingConfirmation.id);
      setActionFeedback(res.summary);
      onUpdateConfirmation(res.confirmation, res.summary);
      if (res.mutatedModules.length > 0) {
        onRefreshModules(res.mutatedModules);
      }
    } catch (err) {
      setActionFeedback(err instanceof Error ? err.message : 'Undo failed');
    } finally {
      setBusyAction(null);
    }
  };

  return (
    <div className="mt-2 space-y-2">
      {cards?.map((card) => (
        <div
          key={card.id}
          className="rounded-lg border border-[var(--border)] bg-[var(--surface-elevated)] p-2.5 text-[12px]"
        >
          <div className="flex items-center justify-between gap-2 mb-1.5">
            <div className="flex items-center gap-1.5 min-w-0">
              {getCardIcon(card.type)}
              <span className="font-semibold text-[var(--text-primary)] truncate">{card.title}</span>
              {card.subtitle && (
                <span className="text-[11px] text-[var(--text-muted)] truncate">
                  · {card.subtitle}
                </span>
              )}
            </div>
            {card.action?.module && (
              <button
                type="button"
                onClick={() => onNavigateModule(card.action!.module!)}
                className="shrink-0 inline-flex items-center gap-1 px-2 py-0.5 rounded border border-[var(--border)] text-[11px] text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--surface-hover)] transition-colors"
              >
                <span>{card.action.label}</span>
                <ArrowUpRight className="w-3 h-3" />
              </button>
            )}
          </div>

          <div className="space-y-1">
            {card.items.slice(0, 6).map((item, idx) => {
              if (card.type === 'job_list') {
                const jobId = String(item.id || '');
                const isSaved = Boolean(item.savedToCrm) || savedJobs[jobId];
                return (
                  <div
                    key={jobId || idx}
                    className="flex items-center justify-between gap-2 py-1 px-2 rounded bg-[var(--surface)] border border-[var(--border)]"
                  >
                    <div className="min-w-0">
                      <div className="font-medium text-[var(--text-primary)] truncate">
                        {String(item.role || '')} · {String(item.company || '')}
                      </div>
                      <div className="text-[11px] text-[var(--text-muted)] truncate">
                        {String(item.location || 'Remote')} · Match {String(item.matchScore ?? 0)}%
                      </div>
                    </div>
                    <div className="flex items-center gap-1 shrink-0">
                      {jobId && (
                        <button
                          type="button"
                          disabled={isSaved || busyAction === `job-${jobId}`}
                          onClick={() => handleSaveJob(jobId)}
                          className="px-2 py-0.5 rounded text-[11px] border border-[var(--border)] bg-[var(--surface-elevated)] hover:bg-[var(--surface-hover)] disabled:opacity-50"
                        >
                          {isSaved ? 'Saved' : 'Save CRM'}
                        </button>
                      )}
                      {typeof item.url === 'string' && item.url && (
                        <a
                          href={item.url}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="p-1 rounded border border-[var(--border)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                          title="Open listing"
                        >
                          <ArrowUpRight className="w-3 h-3" />
                        </a>
                      )}
                    </div>
                  </div>
                );
              }

              if (card.type === 'task_list') {
                const taskId = String(item.id || '');
                const done = item.status === 'completed' || completedTasks[taskId];
                return (
                  <div
                    key={taskId || idx}
                    className="flex items-center justify-between gap-2 py-1 px-2 rounded bg-[var(--surface)] border border-[var(--border)]"
                  >
                    <div className="min-w-0 flex items-center gap-1.5">
                      <span
                        className={`truncate font-medium ${done ? 'line-through text-[var(--text-muted)]' : 'text-[var(--text-primary)]'}`}
                      >
                        {String(item.title || '')}
                      </span>
                    </div>
                    {taskId && !done && (
                      <button
                        type="button"
                        disabled={busyAction === `task-${taskId}`}
                        onClick={() => handleCompleteTask(taskId)}
                        className="shrink-0 inline-flex items-center gap-1 px-2 py-0.5 rounded border border-[var(--border)] text-[11px] hover:bg-[var(--surface-hover)]"
                      >
                        <CheckCircle2 className="w-3 h-3 text-emerald-400" />
                        <span>Done</span>
                      </button>
                    )}
                  </div>
                );
              }

              if (card.type === 'calendar_events') {
                return (
                  <div
                    key={String(item.id || idx)}
                    className="flex items-center justify-between gap-2 py-1 px-2 rounded bg-[var(--surface)] border border-[var(--border)]"
                  >
                    <span className="font-medium text-[var(--text-primary)] truncate">
                      {String(item.title || '')}
                    </span>
                    <span className="text-[11px] text-[var(--text-muted)] shrink-0 font-mono">
                      {String(item.startTime || '').slice(0, 16).replace('T', ' ')}
                    </span>
                  </div>
                );
              }

              if (card.type === 'daily_briefing') {
                return (
                  <div
                    key={idx}
                    className="flex items-center justify-between gap-2 py-1 px-2 rounded bg-[var(--surface)] border border-[var(--border)]"
                  >
                    <span className="text-[var(--text-muted)]">{String(item.label || '')}</span>
                    <span className="font-semibold font-mono text-[var(--text-primary)]">
                      {String(item.value ?? '')}
                    </span>
                  </div>
                );
              }

              return (
                <div
                  key={idx}
                  className="py-1 px-2 rounded bg-[var(--surface)] border border-[var(--border)] text-[var(--text-secondary)] truncate"
                >
                  {Object.entries(item)
                    .slice(0, 3)
                    .map(([k, v]) => `${k}: ${String(v)}`)
                    .join(' · ')}
                </div>
              );
            })}
          </div>
        </div>
      ))}

      {pendingConfirmation && (
        <div className="rounded-lg border border-amber-500/40 bg-amber-500/10 p-3 text-[12px] space-y-2">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-1.5 font-semibold text-amber-300">
              <AlertTriangle className="w-4 h-4 shrink-0" />
              <span>Confirmation Required</span>
            </div>
            <span className="text-[11px] uppercase tracking-wide px-1.5 py-0.5 rounded bg-[var(--surface)] border border-[var(--border)] text-[var(--text-muted)]">
              {pendingConfirmation.status}
            </span>
          </div>

          <p className="text-[var(--text-primary)]">{pendingConfirmation.summary}</p>

          {pendingConfirmation.previewItems.length > 0 && (
            <ul className="pl-4 list-disc space-y-0.5 text-[11.5px] text-[var(--text-secondary)]">
              {pendingConfirmation.previewItems.slice(0, 6).map((p, idx) => (
                <li key={idx}>{p}</li>
              ))}
            </ul>
          )}

          {actionFeedback && (
            <div className="text-[11.5px] text-[var(--text-primary)] bg-[var(--surface)] px-2 py-1 rounded border border-[var(--border)]">
              {actionFeedback}
            </div>
          )}

          <div className="flex items-center gap-2 pt-1">
            {pendingConfirmation.status === 'pending' && (
              <>
                <button
                  type="button"
                  disabled={busyAction !== null}
                  onClick={handleConfirm}
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-[var(--accent)] text-white text-[11.5px] font-medium hover:opacity-90 disabled:opacity-50"
                >
                  <Check className="w-3.5 h-3.5" />
                  <span>{busyAction === 'confirm' ? 'Applying...' : 'Confirm'}</span>
                </button>
                <button
                  type="button"
                  disabled={busyAction !== null}
                  onClick={handleCancel}
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md border border-[var(--border)] bg-[var(--surface)] text-[var(--text-secondary)] text-[11.5px] hover:bg-[var(--surface-hover)] disabled:opacity-50"
                >
                  <X className="w-3.5 h-3.5" />
                  <span>Cancel</span>
                </button>
              </>
            )}

            {pendingConfirmation.status === 'confirmed' && (
              <button
                type="button"
                disabled={busyAction !== null}
                onClick={handleUndo}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md border border-[var(--border)] bg-[var(--surface)] text-[var(--text-secondary)] text-[11.5px] hover:bg-[var(--surface-hover)] disabled:opacity-50"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>{busyAction === 'undo' ? 'Undoing...' : 'Undo'}</span>
              </button>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
