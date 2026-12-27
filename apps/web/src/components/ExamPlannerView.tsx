import { useState, FormEvent, ChangeEvent } from 'react';
import {
  GraduationCap,
  BookOpen,
  Upload,
  RefreshCw,
  Trash2,
  CheckCircle2,
  Circle,
  Calendar as CalendarIcon,
  Clock,
  Youtube,
  FileText,
  CalendarPlus,
  ChevronDown,
  ChevronUp,
  Plus,
  X,
  AlertTriangle,
} from 'lucide-react';
import type {
  ExamPlanDTO,
  ExamTopicDTO,
  StudySourceType,
} from '@cadence/shared';
import { DatePicker } from './ui';
import { api } from '../lib/api';

interface ExamPlannerViewProps {
  plans: ExamPlanDTO[];
  hasGeminiKey: boolean;
  onRefreshAll: () => Promise<void>;
  onOpenCalendar: () => void;
  onOpenSettings: () => void;
}

export function ExamPlannerView({
  plans,
  hasGeminiKey,
  onRefreshAll,
  onOpenCalendar,
  onOpenSettings,
}: ExamPlannerViewProps) {
  const todayStr = new Date().toISOString().slice(0, 10);
  const tenDaysLater = new Date(Date.now() + 10 * 86400_000)
    .toISOString()
    .slice(0, 10);
  const twoWeeksLater = new Date(Date.now() + 14 * 86400_000)
    .toISOString()
    .slice(0, 10);

  // Modal & Wizard State
  const [modalOpen, setModalOpen] = useState(false);
  const [step, setStep] = useState<1 | 2 | 3>(1);

  const [subject, setSubject] = useState('');
  const [prepStartDate, setPrepStartDate] = useState(todayStr);
  const [syllabusEndDate, setSyllabusEndDate] = useState(tenDaysLater);
  const [examDate, setExamDate] = useState(twoWeeksLater);
  const [dailyHours, setDailyHours] = useState(2.5);
  const [syllabusText, setSyllabusText] = useState('');
  const [pyqsText, setPyqsText] = useState('');
  const [studySourceType, setStudySourceType] =
    useState<StudySourceType>('youtube_playlist');
  const [studySourceText, setStudySourceText] = useState('');
  const [examTimetableText, setExamTimetableText] = useState('');

  const [creating, setCreating] = useState(false);
  const [extractingTarget, setExtractingTarget] = useState<
    'syllabus' | 'pyqs' | 'source' | 'timetable' | null
  >(null);
  const [rebalancingId, setRebalancingId] = useState<string | null>(null);
  const [registeringId, setRegisteringId] = useState<string | null>(null);
  const [expandedScheduleId, setExpandedScheduleId] = useState<string | null>(
    null
  );
  const [selectedPlanId, setSelectedPlanId] = useState<string | null>(null);
  const [statusBanner, setStatusBanner] = useState<string | null>(null);

  async function handlePdfUpload(
    e: ChangeEvent<HTMLInputElement>,
    target: 'syllabus' | 'pyqs' | 'source' | 'timetable'
  ) {
    const files = Array.from(e.target.files || []);
    if (files.length === 0) return;
    setExtractingTarget(target);
    setStatusBanner(null);
    try {
      const extractedChunks: string[] = [];
      for (const file of files) {
        const base64 = await new Promise<string>((resolve, reject) => {
          const reader = new FileReader();
          reader.onload = () => resolve(String(reader.result || ''));
          reader.onerror = () => reject(new Error(`Failed to read ${file.name}`));
          reader.readAsDataURL(file);
        });
        const { text } = await api.extractPdfText(file.name, base64);
        if (text) {
          extractedChunks.push(
            files.length > 1 ? `--- ${file.name} ---\n${text}` : text
          );
        }
      }
      const combined = extractedChunks.join('\n\n');
      if (target === 'syllabus') {
        setSyllabusText((prev) => (prev ? `${prev}\n\n${combined}` : combined));
      } else if (target === 'pyqs') {
        setPyqsText((prev) => (prev ? `${prev}\n\n${combined}` : combined));
      } else if (target === 'timetable') {
        setExamTimetableText((prev) =>
          prev ? `${prev}\n\n${combined}` : combined
        );
      } else {
        setStudySourceText((prev) =>
          prev ? `${prev}\n\n${combined}` : combined
        );
      }
      setStatusBanner(
        `Extracted text from ${files.length} PDF file${files.length > 1 ? 's' : ''}.`
      );
    } catch (err) {
      setStatusBanner(
        err instanceof Error ? err.message : 'PDF extraction failed'
      );
    } finally {
      setExtractingTarget(null);
      e.target.value = '';
    }
  }

  async function handleCreatePlan(e: FormEvent) {
    e.preventDefault();
    if (!subject.trim() || !syllabusText.trim() || creating) return;
    setCreating(true);
    setStatusBanner(null);
    try {
      const res = await api.createExamPlan({
        subject: subject.trim(),
        prepStartDate,
        syllabusEndDate,
        examDate,
        dailyHours,
        syllabusText: syllabusText.trim(),
        pyqsText: pyqsText.trim(),
        studySourceType,
        studySourceText: studySourceText.trim(),
        examTimetableText: examTimetableText.trim(),
      });
      setSubject('');
      setSyllabusText('');
      setPyqsText('');
      setStudySourceText('');
      setExamTimetableText('');
      setModalOpen(false);
      setStep(1);
      setExpandedScheduleId(res.plan.id);
      await onRefreshAll();
      setStatusBanner(
        `Draft plan "${res.plan.subject}" created with ${res.plan.topics.length} topics and ${res.blocksGenerated} scheduled blocks. Review below and click "Register to Calendar" when ready.`
      );
    } catch (err) {
      setStatusBanner(
        err instanceof Error ? err.message : 'Failed to create exam plan'
      );
    } finally {
      setCreating(false);
    }
  }

  async function handleRegisterPlan(planId: string) {
    setRegisteringId(planId);
    setStatusBanner(null);
    try {
      const res = await api.registerExamPlan(planId);
      await onRefreshAll();
      setStatusBanner(
        `Registered "${res.plan.subject}" to your Calendar (${res.eventsCreated} events added).`
      );
    } catch (err) {
      setStatusBanner(
        err instanceof Error ? err.message : 'Failed to register plan to calendar'
      );
    } finally {
      setRegisteringId(null);
    }
  }

  async function handleRebalance(planId: string) {
    setRebalancingId(planId);
    setStatusBanner(null);
    try {
      const res = await api.rebalanceExamPlan(planId);
      await onRefreshAll();
      setStatusBanner(
        `Rebalanced "${res.plan.subject}": ${res.missedCount} missed session(s) redistributed into ${res.eventsCreated} upcoming blocks.`
      );
    } catch (err) {
      setStatusBanner(
        err instanceof Error ? err.message : 'Failed to rebalance plan'
      );
    } finally {
      setRebalancingId(null);
    }
  }

  async function handleToggleTopic(topic: ExamTopicDTO) {
    const nextStatus = topic.status === 'completed' ? 'scheduled' : 'completed';
    await api.updateExamTopic(topic.id, nextStatus);
    await onRefreshAll();
  }

  async function handleDeletePlan(planId: string) {
    await api.deleteExamPlan(planId);
    await onRefreshAll();
  }

  return (
    <div className="flex-1 overflow-y-auto bg-[var(--bg-app)] p-4 sm:p-6">
      <div className="w-full max-w-6xl mx-auto space-y-5">
        {/* Clean Header */}
        <div className="flex flex-wrap items-center justify-between gap-4 pb-3 border-b border-[var(--border-subtle)]">
          <div>
            <div className="flex items-center gap-2">
              <GraduationCap
                className="w-5 h-5"
                style={{ color: 'var(--accent-color)' }}
              />
              <h1 className="text-[20px] font-semibold tracking-tight text-[var(--text-primary)]">
                Exam Planner
              </h1>
            </div>
            <p className="text-[12.5px] text-[var(--text-muted)] mt-0.5">
              Track exam dates, syllabus completion, and scheduled revision blocks.
            </p>
          </div>

          <div className="flex items-center gap-2">
            {!hasGeminiKey && (
              <button
                onClick={onOpenSettings}
                className="px-2.5 py-1.5 rounded-md text-[12px] font-medium text-amber-700 bg-amber-50 border border-amber-200/80 dark:bg-amber-500/10 dark:text-amber-300 dark:border-amber-500/20 cursor-pointer"
              >
                Add Gemini Key
              </button>
            )}
            <button
              onClick={onOpenCalendar}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-[12.5px] font-medium border border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-secondary)] hover:bg-[var(--bg-elevated)] cursor-pointer"
            >
              <CalendarIcon className="w-3.5 h-3.5" />
              Calendar
            </button>
            <button
              onClick={() => {
                setStep(1);
                setModalOpen(true);
              }}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-[12.5px] font-medium text-white hover:opacity-90 cursor-pointer"
              style={{ backgroundColor: 'var(--accent-color)' }}
            >
              <Plus className="w-4 h-4" />
              New Exam Plan
            </button>
          </div>
        </div>

        {statusBanner && (
          <div className="px-4 py-2.5 rounded-lg text-[12.5px] font-medium bg-[var(--bg-surface)] border border-[var(--border-subtle)] text-[var(--text-primary)]">
            {statusBanner}
          </div>
        )}

        {/* Active Plans */}
        {plans.length === 0 ? (
          <div className="rounded-lg border border-dashed border-[var(--border-subtle)] bg-[var(--bg-surface)] p-10 text-center space-y-3">
            <GraduationCap className="w-8 h-8 text-[var(--text-muted)] mx-auto" />
            <div className="text-[14px] font-medium text-[var(--text-primary)]">
              No exam plans yet
            </div>
            <p className="text-[13px] text-[var(--text-muted)] max-w-md mx-auto">
              Create a plan with your syllabus, PYQs, YouTube playlist, and exam datesheet to generate a conflict-free timetable.
            </p>
            <button
              onClick={() => {
                setStep(1);
                setModalOpen(true);
              }}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-md text-[13px] font-medium text-white hover:opacity-90 cursor-pointer"
              style={{ backgroundColor: 'var(--accent-color)' }}
            >
              <Plus className="w-4 h-4" />
              Create First Exam Plan
            </button>
          </div>
        ) : (() => {
          const activePlan = plans.find((p) => p.id === selectedPlanId) || plans[0];
          const completedCount = activePlan.topics.filter(
            (t) => t.status === 'completed'
          ).length;
          const totalCount = activePlan.topics.length;
          const pct =
            totalCount > 0 ? Math.round((completedCount / totalCount) * 100) : 0;
          const daysLeft = Math.max(
            0,
            Math.ceil(
              (new Date(activePlan.examDate).getTime() - Date.now()) / 86400_000
            )
          );
          const deadlineAfterExam =
            Boolean(activePlan.syllabusEndDate) &&
            activePlan.syllabusEndDate > activePlan.examDate;

          return (
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
              {/* Mobile Horizontal Subject Switcher (avoids stacking full list above detail) */}
              <div className="lg:hidden flex items-center gap-2 overflow-x-auto pb-1 -mx-1 px-1">
                {plans.map((p) => {
                  const done = p.topics.filter((t) => t.status === 'completed').length;
                  const tot = p.topics.length;
                  const pPct = tot > 0 ? Math.round((done / tot) * 100) : 0;
                  const selected = p.id === activePlan.id;
                  return (
                    <button
                      key={p.id}
                      type="button"
                      onClick={() => setSelectedPlanId(p.id)}
                      className={`shrink-0 min-h-[40px] px-3 py-1.5 rounded-lg border text-left transition cursor-pointer ${
                        selected
                          ? 'border-emerald-500/60 bg-emerald-500/10 text-[var(--text-primary)]'
                          : 'border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-secondary)]'
                      }`}
                    >
                      <div className="text-[12px] font-semibold whitespace-nowrap">{p.subject}</div>
                      <div className="text-[10px] font-mono-num text-[var(--text-muted)]">
                        {pPct}% · {p.examDate}
                      </div>
                    </button>
                  );
                })}
              </div>

              {/* Left Panel: Upcoming Examinations (Desktop) */}
              <div className="hidden lg:block lg:col-span-4 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] overflow-hidden">
                <div className="px-3.5 py-2.5 border-b border-[var(--border-subtle)] text-[12px] font-semibold text-[var(--text-secondary)]">
                  Examinations ({plans.length})
                </div>
                <div className="divide-y divide-[var(--border-subtle)]">
                  {plans.map((p) => {
                    const done = p.topics.filter((t) => t.status === 'completed').length;
                    const tot = p.topics.length;
                    const pPct = tot > 0 ? Math.round((done / tot) * 100) : 0;
                    const dLeft = Math.max(
                      0,
                      Math.ceil((new Date(p.examDate).getTime() - Date.now()) / 86400_000)
                    );
                    const selected = p.id === activePlan.id;
                    return (
                      <button
                        key={p.id}
                        type="button"
                        onClick={() => setSelectedPlanId(p.id)}
                        className={`w-full px-3.5 py-3 text-left transition cursor-pointer ${
                          selected
                            ? 'bg-[var(--bg-elevated)]'
                            : 'hover:bg-[var(--bg-app)]'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-[13px] font-semibold text-[var(--text-primary)] truncate">
                            {p.subject}
                          </span>
                          <span className="text-[11px] font-mono-num text-[var(--text-muted)] shrink-0">
                            {dLeft}d left
                          </span>
                        </div>
                        <div className="flex items-center justify-between gap-2 mt-1 text-[11px] text-[var(--text-muted)] font-mono-num">
                          <span>Exam: {p.examDate}</span>
                          <span>{pPct}%</span>
                        </div>
                        <div className="mt-1.5 w-full h-1 rounded-full bg-[var(--border-subtle)] overflow-hidden">
                          <div
                            className="h-full rounded-full"
                            style={{
                              width: `${pPct}%`,
                              backgroundColor: 'var(--accent-color)',
                            }}
                          />
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Main Panel: Selected Examination Detail */}
              <div className="lg:col-span-8 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4 sm:p-5 space-y-4">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <h2 className="text-[16px] font-semibold text-[var(--text-primary)]">
                        {activePlan.subject}
                      </h2>
                      <span className="px-2 py-0.5 rounded text-[11px] font-medium bg-[var(--bg-elevated)] text-[var(--text-secondary)]">
                        {activePlan.generatedBy === 'gemini' ? 'Gemini AI' : 'Local'}
                      </span>
                      {activePlan.pyqsText && (
                        <span className="px-2 py-0.5 rounded text-[11px] font-medium bg-amber-50 text-amber-700 dark:bg-amber-500/10 dark:text-amber-300">
                          PYQs Weighted
                        </span>
                      )}
                    </div>
                    <div className="text-[12px] text-[var(--text-muted)] mt-1 flex flex-wrap items-center gap-3 font-mono-num">
                      <span>Exam: {activePlan.examDate} ({daysLeft}d left)</span>
                      {activePlan.syllabusEndDate && (
                        <span>Prep deadline: {activePlan.syllabusEndDate}</span>
                      )}
                      <span className="inline-flex items-center gap-1">
                        <Clock className="w-3 h-3" />
                        {activePlan.dailyHours}h/day
                      </span>
                    </div>
                  </div>

                  <div className="flex items-center gap-1.5">
                    {!activePlan.isRegisteredToCalendar ? (
                      <button
                        onClick={() => handleRegisterPlan(activePlan.id)}
                        disabled={registeringId === activePlan.id}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-[12px] font-medium text-white hover:opacity-90 cursor-pointer disabled:opacity-50"
                        style={{ backgroundColor: 'var(--accent-color)' }}
                      >
                        <CalendarPlus className="w-3.5 h-3.5" />
                        {registeringId === activePlan.id
                          ? 'Registering…'
                          : 'Register to Calendar'}
                      </button>
                    ) : (
                      <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-[12px] font-medium bg-emerald-50 text-emerald-700 border border-emerald-200/80 dark:bg-emerald-500/10 dark:text-emerald-300 dark:border-emerald-500/20">
                        <CheckCircle2 className="w-3.5 h-3.5" />
                        On Calendar
                      </span>
                    )}
                    <button
                      onClick={() => handleRebalance(activePlan.id)}
                      disabled={rebalancingId === activePlan.id}
                      className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-md text-[12px] font-medium border border-[var(--border-subtle)] bg-[var(--bg-app)] hover:bg-[var(--bg-elevated)] cursor-pointer disabled:opacity-50"
                    >
                      <RefreshCw
                        className={`w-3.5 h-3.5 ${
                          rebalancingId === activePlan.id ? 'animate-spin' : ''
                        }`}
                      />
                      Rebalance
                    </button>
                    <button
                      onClick={() => handleDeletePlan(activePlan.id)}
                      className="p-1.5 rounded-md text-[var(--text-muted)] hover:text-rose-500 hover:bg-rose-500/10 cursor-pointer"
                      title="Delete exam plan"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>

                {deadlineAfterExam && (
                  <div className="px-3 py-2 rounded-md border border-amber-500/30 bg-amber-500/10 text-[12px] text-amber-700 dark:text-amber-300 flex items-center gap-2">
                    <AlertTriangle className="w-4 h-4 shrink-0" />
                    <span>
                      Warning: Syllabus completion deadline ({activePlan.syllabusEndDate}) falls after the exam date ({activePlan.examDate}).
                    </span>
                  </div>
                )}

                {/* Overall Progress */}
                <div className="space-y-1.5">
                  <div className="flex justify-between text-[12px] text-[var(--text-secondary)] font-mono-num">
                    <span>
                      {completedCount} / {totalCount} topics mastered
                    </span>
                    <span>{pct}%</span>
                  </div>
                  <div className="w-full h-1.5 rounded-full bg-[var(--border-subtle)] overflow-hidden">
                    <div
                      className="h-full rounded-full transition-[width] duration-300"
                      style={{
                        width: `${pct}%`,
                        backgroundColor: 'var(--accent-color)',
                      }}
                    />
                  </div>
                </div>

                {/* Topic Checklist */}
                <div className="space-y-1.5">
                  <div className="text-[12px] font-semibold text-[var(--text-secondary)]">
                    Syllabus Topics
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5 max-h-64 overflow-y-auto pr-1">
                    {activePlan.topics.map((topic) => (
                      <button
                        key={topic.id}
                        onClick={() => handleToggleTopic(topic)}
                        className="text-left px-3 py-2 rounded-md border border-[var(--border-subtle)] bg-[var(--bg-app)] hover:bg-[var(--bg-elevated)] flex items-center justify-between gap-2 transition cursor-pointer"
                      >
                        <div className="flex items-center gap-2 min-w-0">
                          {topic.status === 'completed' ? (
                            <CheckCircle2 className="w-4 h-4 text-emerald-500 shrink-0" />
                          ) : (
                            <Circle className="w-4 h-4 text-[var(--text-muted)] shrink-0" />
                          )}
                          <span
                            className={`text-[12.5px] truncate ${
                              topic.status === 'completed'
                                ? 'line-through text-[var(--text-muted)]'
                                : 'text-[var(--text-primary)] font-medium'
                            }`}
                          >
                            {topic.title}
                          </span>
                        </div>
                        <span className="text-[11px] font-mono-num text-[var(--text-muted)] shrink-0">
                          W{topic.weight}
                        </span>
                      </button>
                    ))}
                  </div>
                </div>

                {/* Expandable Timetable */}
                {activePlan.plannedBlocks && activePlan.plannedBlocks.length > 0 && (
                  <div className="pt-2 border-t border-[var(--border-subtle)]">
                    <button
                      type="button"
                      onClick={() =>
                        setExpandedScheduleId(
                          expandedScheduleId === activePlan.id ? null : activePlan.id
                        )
                      }
                      className="w-full flex items-center justify-between text-[12.5px] font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)] py-1 cursor-pointer"
                    >
                      <span>
                        Generated Timetable ({activePlan.plannedBlocks.length} sessions)
                      </span>
                      {expandedScheduleId === activePlan.id ? (
                        <ChevronUp className="w-4 h-4" />
                      ) : (
                        <ChevronDown className="w-4 h-4" />
                      )}
                    </button>

                    {expandedScheduleId === activePlan.id && (
                      <div className="mt-2 space-y-1.5 max-h-56 overflow-y-auto pr-1">
                        {activePlan.plannedBlocks.map((blk, idx) => (
                          <div
                            key={`${blk.startTime}-${idx}`}
                            className="px-3 py-2 rounded-md bg-[var(--bg-app)] border border-[var(--border-subtle)] flex items-center justify-between gap-2 text-[12px]"
                          >
                            <div className="min-w-0">
                              <div className="font-medium text-[var(--text-primary)] truncate">
                                {blk.title}
                              </div>
                              {blk.description && (
                                <div className="text-[11px] text-[var(--text-muted)] truncate">
                                  {blk.description}
                                </div>
                              )}
                            </div>
                            <div className="shrink-0 text-right text-[11px] font-mono-num text-[var(--text-secondary)]">
                              <div>
                                {new Date(blk.startTime).toLocaleDateString('en-US', {
                                  month: 'short',
                                  day: 'numeric',
                                })}
                              </div>
                              <div>
                                {new Date(blk.startTime).toLocaleTimeString('en-US', {
                                  hour: 'numeric',
                                  minute: '2-digit',
                                })}
                              </div>
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                )}
              </div>
            </div>
          );
        })()}
      </div>

      {/* Stepped Creation Modal */}
      {modalOpen && (
        <div className="fixed inset-0 z-50 bg-black/45 backdrop-blur-2xs flex items-center justify-center p-4">
          <div className="w-full max-w-xl rounded-2xl border border-stone-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 shadow-2xl overflow-hidden">
            <div className="px-5 py-4 border-b border-stone-200 dark:border-zinc-800 flex items-center justify-between">
              <div className="flex items-center gap-2">
                <BookOpen className="w-4 h-4" style={{ color: 'var(--accent-color)' }} />
                <h3 className="text-[14px] font-semibold text-zinc-900 dark:text-zinc-100">
                  New Exam Plan
                </h3>
              </div>
              <button
                onClick={() => setModalOpen(false)}
                className="p-1 rounded-md text-zinc-400 hover:text-zinc-700 dark:hover:text-zinc-200 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Stepper Tabs */}
            <div className="px-5 pt-3 flex items-center gap-2 border-b border-stone-100 dark:border-zinc-800/80 pb-3">
              {[
                { n: 1 as const, label: '1. Exam & Dates' },
                { n: 2 as const, label: '2. Syllabus & PYQs' },
                { n: 3 as const, label: '3. Study Source & Timetable' },
              ].map((s) => (
                <button
                  key={s.n}
                  type="button"
                  onClick={() => setStep(s.n)}
                  className={`px-3 py-1 rounded-md text-[12px] font-medium transition cursor-pointer ${
                    step === s.n
                      ? 'bg-zinc-900 text-white dark:bg-zinc-100 dark:text-zinc-900'
                      : 'text-zinc-500 hover:bg-stone-100 dark:hover:bg-zinc-800'
                  }`}
                >
                  {s.label}
                </button>
              ))}
            </div>

            <form onSubmit={handleCreatePlan} className="p-5 space-y-4">
              {step === 1 && (
                <div className="space-y-4">
                  <div>
                    <label
                      htmlFor="exam-subject-input"
                      className="block text-[12px] font-medium text-zinc-700 dark:text-zinc-300 mb-1"
                    >
                      Subject / Exam Name
                    </label>
                    <input
                      id="exam-subject-input"
                      type="text"
                      required
                      value={subject}
                      onChange={(e) => setSubject(e.target.value)}
                      placeholder="e.g., Operating Systems Final"
                      className="w-full px-3 py-2 rounded-lg border border-stone-200 dark:border-zinc-700 bg-[#FAF9F7] dark:bg-zinc-950 text-[13px]"
                    />
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block text-[12px] font-medium text-zinc-700 dark:text-zinc-300 mb-1">
                        Start Date
                      </label>
                      <DatePicker
                        label="Start Date"
                        value={prepStartDate}
                        onChange={setPrepStartDate}
                      />
                    </div>
                    <div>
                      <label className="block text-[12px] font-medium text-zinc-700 dark:text-zinc-300 mb-1">
                        Syllabus End Date
                      </label>
                      <DatePicker
                        label="Syllabus End Date"
                        value={syllabusEndDate}
                        onChange={setSyllabusEndDate}
                      />
                    </div>
                    <div>
                      <label className="block text-[12px] font-medium text-zinc-700 dark:text-zinc-300 mb-1">
                        Final Exam Date
                      </label>
                      <DatePicker
                        label="Final Exam Date"
                        value={examDate}
                        onChange={setExamDate}
                      />
                    </div>
                    <div>
                      <label className="block text-[12px] font-medium text-zinc-700 dark:text-zinc-300 mb-1">
                        Daily Study Budget (Hrs)
                      </label>
                      <input
                        type="number"
                        step="0.5"
                        min="0.5"
                        max="12"
                        required
                        value={dailyHours}
                        onChange={(e) => setDailyHours(Number(e.target.value))}
                        className="w-full px-3 py-2 rounded-lg border border-stone-200 dark:border-zinc-700 bg-[#FAF9F7] dark:bg-zinc-950 text-[13px]"
                      />
                    </div>
                  </div>
                </div>
              )}

              {step === 2 && (
                <div className="space-y-4">
                  <div>
                    <div className="flex items-center justify-between mb-1">
                      <label className="text-[12px] font-medium text-zinc-700 dark:text-zinc-300">
                        Syllabus (Text or PDFs)
                      </label>
                      <label className="inline-flex items-center gap-1 text-[11px] font-medium text-blue-600 dark:text-blue-400 hover:underline cursor-pointer">
                        <Upload className="w-3 h-3" />
                        <span>
                          {extractingTarget === 'syllabus'
                            ? 'Extracting…'
                            : 'Upload PDF(s)'}
                        </span>
                        <input
                          type="file"
                          accept="application/pdf"
                          multiple
                          onChange={(e) => handlePdfUpload(e, 'syllabus')}
                          className="hidden"
                          disabled={extractingTarget !== null}
                        />
                      </label>
                    </div>
                    <label htmlFor="exam-syllabus-input" className="sr-only">
                      Syllabus topics
                    </label>
                    <textarea
                      id="exam-syllabus-input"
                      rows={4}
                      required
                      value={syllabusText}
                      onChange={(e) => setSyllabusText(e.target.value)}
                      placeholder={'Process Scheduling\nDeadlocks & Banker Algorithm\nMemory Management & Paging'}
                      className="w-full px-3 py-2 rounded-lg border border-stone-200 dark:border-zinc-700 bg-[#FAF9F7] dark:bg-zinc-950 text-[12px]"
                    />
                  </div>

                  <div>
                    <div className="flex items-center justify-between mb-1">
                      <label
                        htmlFor="exam-pyqs-input"
                        className="text-[12px] font-medium text-zinc-700 dark:text-zinc-300"
                      >
                        Previous Year Questions (PYQs, optional)
                      </label>
                      <label className="inline-flex items-center gap-1 text-[11px] font-medium text-blue-600 dark:text-blue-400 hover:underline cursor-pointer">
                        <Upload className="w-3 h-3" />
                        <span>
                          {extractingTarget === 'pyqs'
                            ? 'Extracting…'
                            : 'Upload PDF(s)'}
                        </span>
                        <input
                          type="file"
                          accept="application/pdf"
                          multiple
                          onChange={(e) => handlePdfUpload(e, 'pyqs')}
                          className="hidden"
                          disabled={extractingTarget !== null}
                        />
                      </label>
                    </div>
                    <textarea
                      id="exam-pyqs-input"
                      rows={4}
                      value={pyqsText}
                      onChange={(e) => setPyqsText(e.target.value)}
                      placeholder="Paste PYQs or upload past paper PDFs to weight high-yield topics..."
                      className="w-full px-3 py-2 rounded-lg border border-stone-200 dark:border-zinc-700 bg-[#FAF9F7] dark:bg-zinc-950 text-[12px]"
                    />
                  </div>
                </div>
              )}

              {step === 3 && (
                <div className="space-y-4">
                  <div className="space-y-2">
                    <div className="flex items-center justify-between">
                      <label className="text-[12px] font-medium text-zinc-700 dark:text-zinc-300">
                        Study Source (Videos, Notes, or PDF)
                      </label>
                      {studySourceType === 'pdf' && (
                        <label className="inline-flex items-center gap-1 text-[11px] font-medium text-blue-600 dark:text-blue-400 hover:underline cursor-pointer">
                          <Upload className="w-3 h-3" />
                          <span>
                            {extractingTarget === 'source'
                              ? 'Extracting…'
                              : 'Upload PDF(s)'}
                          </span>
                          <input
                            type="file"
                            accept="application/pdf"
                            multiple
                            onChange={(e) => handlePdfUpload(e, 'source')}
                            className="hidden"
                            disabled={extractingTarget !== null}
                          />
                        </label>
                      )}
                    </div>

                    <div className="grid grid-cols-3 gap-1 p-1 rounded-lg bg-stone-100 dark:bg-zinc-800">
                      {(
                        [
                          {
                            id: 'youtube_playlist',
                            label: 'YT Playlist',
                            icon: Youtube,
                          },
                          { id: 'text', label: 'Notes', icon: FileText },
                          { id: 'pdf', label: 'PDF Book', icon: Upload },
                        ] as const
                      ).map((opt) => {
                        const Icon = opt.icon;
                        const active = studySourceType === opt.id;
                        return (
                          <button
                            key={opt.id}
                            type="button"
                            onClick={() => setStudySourceType(opt.id)}
                            className={`py-1.5 px-2 rounded-md text-[12px] font-medium flex items-center justify-center gap-1.5 cursor-pointer ${
                              active
                                ? 'bg-white dark:bg-zinc-900 text-zinc-900 dark:text-zinc-100 shadow-2xs'
                                : 'text-zinc-500 dark:text-zinc-400'
                            }`}
                          >
                            <Icon className="w-3.5 h-3.5" />
                            <span>{opt.label}</span>
                          </button>
                        );
                      })}
                    </div>

                    <label htmlFor="exam-study-source-input" className="sr-only">
                      Study source or lecture playlist
                    </label>
                    <textarea
                      id="exam-study-source-input"
                      rows={4}
                      value={studySourceText}
                      onChange={(e) => setStudySourceText(e.target.value)}
                      placeholder={
                        studySourceType === 'youtube_playlist'
                          ? '1. Process Scheduling (45:20) - https://youtu.be/...\n2. Deadlocks (1h 10m) - https://youtu.be/...'
                          : 'Paste study chapters, notes, or upload PDF above...'
                      }
                      className="w-full px-3 py-2 rounded-lg border border-stone-200 dark:border-zinc-700 bg-[#FAF9F7] dark:bg-zinc-950 text-[12px]"
                    />
                  </div>

                  <div>
                    <div className="flex items-center justify-between mb-1">
                      <label
                        htmlFor="exam-timetable-input"
                        className="text-[12px] font-medium text-zinc-700 dark:text-zinc-300"
                      >
                        Exam Timetable / Datesheet (Optional)
                      </label>
                      <label className="inline-flex items-center gap-1 text-[11px] font-medium text-blue-600 dark:text-blue-400 hover:underline cursor-pointer">
                        <Upload className="w-3 h-3" />
                        <span>
                          {extractingTarget === 'timetable'
                            ? 'Extracting…'
                            : 'Upload PDF(s)'}
                        </span>
                        <input
                          type="file"
                          accept="application/pdf"
                          multiple
                          onChange={(e) => handlePdfUpload(e, 'timetable')}
                          className="hidden"
                          disabled={extractingTarget !== null}
                        />
                      </label>
                    </div>
                    <textarea
                      id="exam-timetable-input"
                      rows={2}
                      value={examTimetableText}
                      onChange={(e) => setExamTimetableText(e.target.value)}
                      placeholder="e.g., Dec 22: DBMS, Dec 24: OS, Dec 28: CN"
                      className="w-full px-3 py-2 rounded-lg border border-stone-200 dark:border-zinc-700 bg-[#FAF9F7] dark:bg-zinc-950 text-[12px]"
                    />
                  </div>
                </div>
              )}

              {/* Footer Navigation */}
              <div className="pt-3 border-t border-stone-200 dark:border-zinc-800 flex items-center justify-between">
                <button
                  type="button"
                  onClick={() =>
                    step > 1 ? setStep((s) => (s - 1) as 1 | 2) : setModalOpen(false)
                  }
                  className="px-3 py-1.5 rounded-lg text-[12px] font-medium text-zinc-600 dark:text-zinc-400 hover:bg-stone-100 dark:hover:bg-zinc-800 cursor-pointer"
                >
                  {step > 1 ? 'Back' : 'Cancel'}
                </button>

                {step < 3 ? (
                  <button
                    type="button"
                    onClick={() => setStep((s) => (s + 1) as 2 | 3)}
                    className="px-4 py-1.5 rounded-lg text-[12px] font-medium text-white cursor-pointer"
                    style={{ backgroundColor: 'var(--accent-color)' }}
                  >
                    Next
                  </button>
                ) : (
                  <button
                    type="submit"
                    disabled={creating || !subject.trim() || !syllabusText.trim()}
                    className="inline-flex items-center gap-1.5 px-4 py-1.5 rounded-lg text-[12px] font-medium text-white hover:opacity-90 disabled:opacity-50 cursor-pointer"
                    style={{ backgroundColor: 'var(--accent-color)' }}
                  >
                    <CalendarPlus className="w-3.5 h-3.5" />
                    {creating ? 'Generating…' : 'Generate Study Plan'}
                  </button>
                )}
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
