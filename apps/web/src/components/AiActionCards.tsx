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
import type {
  AiActionCardDTO,
  AiPendingConfirmationDTO,
  BulkSchedulePlanDTO,
} from '@cadence/shared';
import { api } from '../lib/api';

interface AiActionCardsProps {
  cards?: AiActionCardDTO[];
  pendingConfirmation?: AiPendingConfirmationDTO | null;
  bulkPlansById?: Record<string, BulkSchedulePlanDTO>;
  onNavigateModule: (module: string) => void;
  onRefreshModules: (modules: string[]) => void;
  onUpdateConfirmation: (updated: AiPendingConfirmationDTO, summary?: string) => void;
  onBulkPlanUpdated?: (plan: BulkSchedulePlanDTO) => void;
}

function getCardIcon(type: AiActionCardDTO['type']) {
  const style = { color: 'var(--accent-color)' };
  switch (type) {
    case 'calendar_events':
      return <Calendar className="w-3.5 h-3.5" style={style} />;
    case 'task_list':
      return <ListChecks className="w-3.5 h-3.5" style={style} />;
    case 'exam_summary':
      return <GraduationCap className="w-3.5 h-3.5" style={style} />;
    case 'coding_stats':
      return <Code2 className="w-3.5 h-3.5" style={style} />;
    case 'crm_summary':
      return <Briefcase className="w-3.5 h-3.5" style={style} />;
    case 'job_list':
      return <BookmarkPlus className="w-3.5 h-3.5" style={style} />;
    case 'resume_review':
      return <FileText className="w-3.5 h-3.5" style={style} />;
    case 'daily_briefing':
      return <Sparkles className="w-3.5 h-3.5" style={style} />;
    default:
      return <AlertTriangle className="w-3.5 h-3.5 text-amber-500" />;
  }
}

export function AiActionCards({
  cards,
  pendingConfirmation,
  bulkPlansById,
  onNavigateModule,
  onRefreshModules,
  onUpdateConfirmation,
  onBulkPlanUpdated,
}: AiActionCardsProps) {
  const [busyAction, setBusyAction] = useState<string | null>(null);
  const [savedJobs, setSavedJobs] = useState<Record<string, boolean>>({});
  const [completedTasks, setCompletedTasks] = useState<Record<string, boolean>>({});
  const [actionFeedback, setActionFeedback] = useState<string | null>(null);
  const [confirmUndoPlanId, setConfirmUndoPlanId] = useState<string | null>(null);
  const [bulkPlanOverrides, setBulkPlanOverrides] = useState<
    Record<string, BulkSchedulePlanDTO>
  >({});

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
    <div className="mt-2.5 space-y-2">
      {cards?.map((card) => (
        <div
          key={card.id}
          className="rounded-lg border border-stone-200 dark:border-zinc-800 bg-[#FAF9F7] dark:bg-[#141416] p-2.5 text-[12px]"
        >
          <div className="flex items-center justify-between gap-2 mb-1.5">
            <div className="flex items-center gap-1.5 min-w-0">
              {getCardIcon(card.type)}
              <span className="font-semibold text-zinc-900 dark:text-zinc-100 truncate">
                {card.title}
              </span>
              {card.subtitle && (
                <span className="text-[11px] text-zinc-500 dark:text-zinc-400 truncate">
                  · {card.subtitle}
                </span>
              )}
            </div>
            {card.action?.module && (
              <button
                type="button"
                onClick={() => onNavigateModule(card.action!.module!)}
                className="shrink-0 inline-flex items-center gap-1 px-2 py-0.5 rounded border border-stone-200 dark:border-zinc-700 text-[11px] text-zinc-600 dark:text-zinc-300 hover:text-zinc-900 dark:hover:text-zinc-100 hover:bg-stone-100 dark:hover:bg-zinc-800 transition-colors cursor-pointer"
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
                    className="flex items-center justify-between gap-2 py-1.5 px-2 rounded-md bg-white dark:bg-[#1a1a1d] border border-stone-200/80 dark:border-zinc-800"
                  >
                    <div className="min-w-0">
                      <div className="font-medium text-zinc-900 dark:text-zinc-100 truncate">
                        {String(item.role || '')} · {String(item.company || '')}
                      </div>
                      <div className="text-[11px] text-zinc-500 dark:text-zinc-400 truncate">
                        {String(item.location || 'Remote')} · Match {String(item.matchScore ?? 0)}%
                      </div>
                    </div>
                    <div className="flex items-center gap-1 shrink-0">
                      {jobId && (
                        <button
                          type="button"
                          disabled={isSaved || busyAction === `job-${jobId}`}
                          onClick={() => handleSaveJob(jobId)}
                          className="px-2 py-0.5 rounded text-[11px] border border-stone-200 dark:border-zinc-700 bg-stone-50 dark:bg-zinc-800 text-zinc-700 dark:text-zinc-200 hover:bg-stone-100 dark:hover:bg-zinc-700 disabled:opacity-50 cursor-pointer"
                        >
                          {isSaved ? 'Saved' : 'Save CRM'}
                        </button>
                      )}
                      {typeof item.url === 'string' && /^https?:\/\//i.test(item.url) && (
                        <a
                          href={item.url}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="p-1 rounded border border-stone-200 dark:border-zinc-700 text-zinc-500 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-100"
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
                    className="flex items-center justify-between gap-2 py-1.5 px-2 rounded-md bg-white dark:bg-[#1a1a1d] border border-stone-200/80 dark:border-zinc-800"
                  >
                    <div className="min-w-0 flex items-center gap-1.5">
                      <span
                        className={`truncate font-medium ${
                          done
                            ? 'line-through text-zinc-400 dark:text-zinc-500'
                            : 'text-zinc-900 dark:text-zinc-100'
                        }`}
                      >
                        {String(item.title || '')}
                      </span>
                    </div>
                    {taskId && !done && (
                      <button
                        type="button"
                        disabled={busyAction === `task-${taskId}`}
                        onClick={() => handleCompleteTask(taskId)}
                        className="shrink-0 inline-flex items-center gap-1 px-2 py-0.5 rounded border border-stone-200 dark:border-zinc-700 text-[11px] text-zinc-700 dark:text-zinc-200 hover:bg-stone-100 dark:hover:bg-zinc-800 cursor-pointer"
                      >
                        <CheckCircle2 className="w-3 h-3 text-emerald-500" />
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
                    className="flex items-center justify-between gap-2 py-1.5 px-2 rounded-md bg-white dark:bg-[#1a1a1d] border border-stone-200/80 dark:border-zinc-800"
                  >
                    <span className="font-medium text-zinc-900 dark:text-zinc-100 truncate">
                      {String(item.title || '')}
                    </span>
                    <span className="text-[11px] text-zinc-500 dark:text-zinc-400 shrink-0 font-mono-num">
                      {String(item.startTime || '').slice(0, 16).replace('T', ' ')}
                    </span>
                  </div>
                );
              }

              if (card.type === 'bulk_schedule') {
                const planId = String(item.planId || '');
                const livePlan = bulkPlanOverrides[planId] || bulkPlansById?.[planId];
                const requestedCount =
                  livePlan?.totalEvents ?? Number(item.requestedCount ?? item.totalEvents ?? 0);
                const skippedDup = Number(item.skippedDuplicates ?? 0);
                const completedCount =
                  livePlan?.completedCount ?? Number(item.completedCount ?? 0);
                const createdCount = livePlan
                  ? Math.max(0, livePlan.completedCount - skippedDup)
                  : Number(item.createdCount ?? Math.max(0, completedCount - skippedDup));
                const failedCount = livePlan?.failedCount ?? Number(item.failedCount ?? 0);
                const undone = livePlan?.undone ?? Boolean(item.undone);
                const status = undone
                  ? 'undone'
                  : (livePlan?.status ?? String(item.status || 'completed'));
                const isConfirmingUndo = confirmUndoPlanId === planId;

                return (
                  <div
                    key={planId || idx}
                    className="p-2.5 rounded-md bg-white dark:bg-[#1a1a1d] border border-stone-200/80 dark:border-zinc-800 space-y-2"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[11px] font-mono text-zinc-500 dark:text-zinc-400">
                        Plan: {planId}
                      </span>
                      <span
                        className={`px-1.5 py-0.5 rounded text-[10px] font-semibold uppercase tracking-wide ${
                          status === 'completed'
                            ? 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400'
                            : status === 'undone'
                              ? 'bg-amber-500/15 text-amber-600 dark:text-amber-400'
                              : status === 'partial' || status === 'cancelled'
                                ? 'bg-amber-500/15 text-amber-600 dark:text-amber-400'
                                : 'bg-rose-500/15 text-rose-600 dark:text-rose-400'
                        }`}
                      >
                        {status}
                      </span>
                    </div>
                    <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] font-mono-num text-zinc-600 dark:text-zinc-300">
                      <span>Requested: {requestedCount}</span>
                      <span className="text-emerald-600 dark:text-emerald-400">
                        Created: {undone ? 0 : createdCount}
                      </span>
                      <span>Duplicates: {skippedDup}</span>
                      <span className={failedCount > 0 ? 'text-rose-500' : ''}>
                        Failed: {failedCount}
                      </span>
                    </div>
                    {planId && (
                      <div className="flex flex-wrap items-center gap-1.5">
                        {failedCount > 0 && !undone && (
                          <button
                            type="button"
                            disabled={busyAction === `bulk-retry-${planId}`}
                            onClick={async () => {
                              setBusyAction(`bulk-retry-${planId}`);
                              try {
                                const res = await api.retryBulkSchedulePlan(planId);
                                setBulkPlanOverrides((prev) => ({
                                  ...prev,
                                  [planId]: res.plan,
                                }));
                                onBulkPlanUpdated?.(res.plan);
                                setActionFeedback(res.summary);
                                if (res.mutatedModules.length > 0) {
                                  onRefreshModules(res.mutatedModules);
                                }
                              } catch (err) {
                                setActionFeedback(
                                  err instanceof Error ? err.message : 'Retry failed',
                                );
                              } finally {
                                setBusyAction(null);
                              }
                            }}
                            className="inline-flex items-center gap-1 px-2 py-1 rounded border border-stone-200 dark:border-zinc-700 text-[11px] font-medium text-zinc-700 dark:text-zinc-200 hover:bg-stone-100 dark:hover:bg-zinc-800 cursor-pointer"
                          >
                            <RotateCcw className="w-3 h-3" />
                            <span>Retry Failed</span>
                          </button>
                        )}
                        {completedCount > 0 && !undone && !isConfirmingUndo && (
                          <button
                            type="button"
                            disabled={busyAction === `bulk-undo-${planId}`}
                            onClick={() => setConfirmUndoPlanId(planId)}
                            className="inline-flex items-center gap-1 px-2 py-1 rounded border border-rose-500/40 text-[11px] font-medium text-rose-600 dark:text-rose-400 hover:bg-rose-500/10 cursor-pointer"
                          >
                            <RotateCcw className="w-3 h-3" />
                            <span>Undo Bulk Schedule</span>
                          </button>
                        )}
                        {completedCount > 0 && !undone && isConfirmingUndo && (
                          <div className="w-full flex flex-wrap items-center justify-between gap-2 pt-1 border-t border-stone-200/80 dark:border-zinc-800">
                            <span className="text-[11px] text-rose-600 dark:text-rose-400">
                              Remove {completedCount} event(s) from this plan?
                            </span>
                            <div className="flex items-center gap-1.5">
                              <button
                                type="button"
                                disabled={busyAction === `bulk-undo-${planId}`}
                                onClick={async () => {
                                  setBusyAction(`bulk-undo-${planId}`);
                                  try {
                                    const res = await api.undoBulkSchedulePlan(planId);
                                    setBulkPlanOverrides((prev) => ({
                                      ...prev,
                                      [planId]: res.plan,
                                    }));
                                    onBulkPlanUpdated?.(res.plan);
                                    setConfirmUndoPlanId(null);
                                    setActionFeedback(res.summary);
                                    onRefreshModules(res.mutatedModules);
                                  } catch (err) {
                                    setActionFeedback(
                                      err instanceof Error ? err.message : 'Undo failed',
                                    );
                                  } finally {
                                    setBusyAction(null);
                                  }
                                }}
                                className="px-2 py-0.5 rounded bg-rose-600 hover:bg-rose-700 text-white text-[11px] font-medium cursor-pointer"
                              >
                                {busyAction === `bulk-undo-${planId}` ? 'Removing...' : 'Confirm Undo'}
                              </button>
                              <button
                                type="button"
                                onClick={() => setConfirmUndoPlanId(null)}
                                className="px-2 py-0.5 rounded border border-stone-200 dark:border-zinc-700 text-[11px] text-zinc-600 dark:text-zinc-300 hover:bg-stone-100 dark:hover:bg-zinc-800 cursor-pointer"
                              >
                                Cancel
                              </button>
                            </div>
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                );
              }

              if (card.type === 'daily_briefing') {
                return (
                  <div
                    key={idx}
                    className="flex items-center justify-between gap-2 py-1.5 px-2 rounded-md bg-white dark:bg-[#1a1a1d] border border-stone-200/80 dark:border-zinc-800"
                  >
                    <span className="text-zinc-500 dark:text-zinc-400">{String(item.label || '')}</span>
                    <span className="font-semibold font-mono-num text-zinc-900 dark:text-zinc-100">
                      {String(item.value ?? '')}
                    </span>
                  </div>
                );
              }

              return (
                <div
                  key={idx}
                  className="py-1.5 px-2 rounded-md bg-white dark:bg-[#1a1a1d] border border-stone-200/80 dark:border-zinc-800 text-zinc-700 dark:text-zinc-300 truncate"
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
            <div className="flex items-center gap-1.5 font-semibold text-amber-600 dark:text-amber-400">
              <AlertTriangle className="w-4 h-4 shrink-0" />
              <span>Confirmation Required</span>
            </div>
            <span className="text-[11px] uppercase tracking-wide px-1.5 py-0.5 rounded bg-white dark:bg-zinc-900 border border-stone-200 dark:border-zinc-700 text-zinc-500 dark:text-zinc-400">
              {pendingConfirmation.status}
            </span>
          </div>

          <p className="text-zinc-900 dark:text-zinc-100">{pendingConfirmation.summary}</p>

          {pendingConfirmation.previewItems.length > 0 && (
            <ul className="pl-4 list-disc space-y-0.5 text-[11.5px] text-zinc-700 dark:text-zinc-300">
              {pendingConfirmation.previewItems.slice(0, 6).map((p, idx) => (
                <li key={idx}>{p}</li>
              ))}
            </ul>
          )}

          {actionFeedback && (
            <div className="text-[11.5px] text-zinc-900 dark:text-zinc-100 bg-white dark:bg-zinc-900 px-2 py-1 rounded border border-stone-200 dark:border-zinc-700">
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
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-white text-[11.5px] font-medium hover:opacity-90 disabled:opacity-50 cursor-pointer"
                  style={{ backgroundColor: 'var(--accent-color)' }}
                >
                  <Check className="w-3.5 h-3.5" />
                  <span>{busyAction === 'confirm' ? 'Applying...' : 'Confirm'}</span>
                </button>
                <button
                  type="button"
                  disabled={busyAction !== null}
                  onClick={handleCancel}
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md border border-stone-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 text-zinc-700 dark:text-zinc-300 text-[11.5px] hover:bg-stone-100 dark:hover:bg-zinc-800 disabled:opacity-50 cursor-pointer"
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
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md border border-stone-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 text-zinc-700 dark:text-zinc-300 text-[11.5px] hover:bg-stone-100 dark:hover:bg-zinc-800 disabled:opacity-50 cursor-pointer"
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
