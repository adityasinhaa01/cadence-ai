import { useState, FormEvent, ChangeEvent } from 'react';
import {
  GraduationCap,
  Sparkles,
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
} from 'lucide-react';
import type {
  ExamPlanDTO,
  ExamTopicDTO,
  StudySourceType,
} from '@cadence/shared';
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
      setExpandedScheduleId(res.plan.id);
      await onRefreshAll();
      setStatusBanner(
        `Draft plan "${res.plan.subject}" created with ${res.plan.topics.length} topics and ${res.blocksGenerated} scheduled blocks (${res.generatedBy}). Review it on the right and click "Register to Calendar" when ready.`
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
    <div className="flex-1 overflow-y-auto bg-white dark:bg-slate-950 p-6">
      <div className="max-w-5xl mx-auto space-y-6">
        {/* Header */}
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <div className="flex items-center gap-2">
              <GraduationCap
                className="w-5 h-5"
                style={{ color: 'var(--accent-color)' }}
              />
              <h1 className="text-lg font-semibold text-slate-900 dark:text-slate-100">
                AI Exam & Syllabus Planner
              </h1>
            </div>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              Generate weighted study blocks & spaced-repetition revisions synced to your calendar.
            </p>
          </div>

          <div className="flex items-center gap-2">
            {!hasGeminiKey && (
              <button
                onClick={onOpenSettings}
                className="px-3 py-1.5 rounded-lg text-xs font-medium bg-amber-50 text-amber-700 border border-amber-200 dark:bg-amber-500/10 dark:text-amber-300 dark:border-amber-500/20 cursor-pointer hover:opacity-90"
              >
                Add Gemini API Key in Settings (using local fallback)
              </button>
            )}
            <button
              onClick={onOpenCalendar}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium border border-slate-200 dark:border-slate-800 hover:bg-slate-50 dark:hover:bg-slate-900 cursor-pointer"
            >
              <CalendarIcon className="w-3.5 h-3.5" />
              View on Calendar
            </button>
          </div>
        </div>

        {statusBanner && (
          <div className="px-4 py-2.5 rounded-xl text-xs font-medium bg-indigo-50 text-indigo-800 border border-indigo-200 dark:bg-indigo-500/10 dark:text-indigo-300 dark:border-indigo-500/20">
            {statusBanner}
          </div>
        )}

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          {/* Create Form */}
          <form
            onSubmit={handleCreatePlan}
            className="lg:col-span-5 rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/60 p-5 space-y-4 h-fit"
          >
            <div className="flex items-center gap-2 text-sm font-semibold text-slate-900 dark:text-slate-100">
              <Sparkles className="w-4 h-4 text-indigo-500" />
              <span>New Exam Plan</span>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                Subject / Exam Name
              </label>
              <input
                type="text"
                required
                value={subject}
                onChange={(e) => setSubject(e.target.value)}
                placeholder="e.g., Operating Systems Final"
                className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs text-slate-900 dark:text-slate-100"
              />
            </div>

            <div className="grid grid-cols-2 gap-2.5">
              <div>
                <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-400 mb-1">
                  Start Date
                </label>
                <input
                  type="date"
                  required
                  value={prepStartDate}
                  onChange={(e) => setPrepStartDate(e.target.value)}
                  className="w-full px-2 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs"
                />
              </div>
              <div>
                <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-400 mb-1">
                  Syllabus End Date
                </label>
                <input
                  type="date"
                  required
                  value={syllabusEndDate}
                  onChange={(e) => setSyllabusEndDate(e.target.value)}
                  className="w-full px-2 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs"
                />
              </div>
              <div>
                <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-400 mb-1">
                  Final Exam Date
                </label>
                <input
                  type="date"
                  required
                  value={examDate}
                  onChange={(e) => setExamDate(e.target.value)}
                  className="w-full px-2 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs"
                />
              </div>
              <div>
                <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-400 mb-1">
                  Hrs / Day
                </label>
                <input
                  type="number"
                  step="0.5"
                  min="0.5"
                  max="12"
                  required
                  value={dailyHours}
                  onChange={(e) => setDailyHours(Number(e.target.value))}
                  className="w-full px-2 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs"
                />
              </div>
            </div>

            {/* 1. Syllabus */}
            <div>
              <div className="flex items-center justify-between mb-1">
                <label className="text-xs font-medium text-slate-700 dark:text-slate-300">
                  1. Syllabus (Text or PDF)
                </label>
                <label className="inline-flex items-center gap-1 text-[11px] font-medium text-indigo-600 dark:text-indigo-400 hover:underline cursor-pointer">
                  <Upload className="w-3 h-3" />
                  <span>
                    {extractingTarget === 'syllabus'
                      ? 'Extracting...'
                      : 'Upload PDF'}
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
              <textarea
                rows={4}
                required
                value={syllabusText}
                onChange={(e) => setSyllabusText(e.target.value)}
                placeholder={'Process Scheduling\nDeadlocks & Banker Algorithm\nMemory Management & Paging\nVirtual Memory & Page Replacement'}
                className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs text-slate-900 dark:text-slate-100"
              />
            </div>

            {/* 2. Previous Year Questions (PYQs) */}
            <div>
              <div className="flex items-center justify-between mb-1">
                <label className="text-xs font-medium text-slate-700 dark:text-slate-300">
                  2. Previous Year Questions (Text or PDF)
                </label>
                <label className="inline-flex items-center gap-1 text-[11px] font-medium text-indigo-600 dark:text-indigo-400 hover:underline cursor-pointer">
                  <Upload className="w-3 h-3" />
                  <span>
                    {extractingTarget === 'pyqs'
                      ? 'Extracting...'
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
                rows={3}
                value={pyqsText}
                onChange={(e) => setPyqsText(e.target.value)}
                placeholder="Paste PYQs or upload past paper PDF — AI boosts weight for frequently asked topics..."
                className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs text-slate-900 dark:text-slate-100"
              />
            </div>

            {/* 3. Study Source */}
            <div className="space-y-1.5">
              <div className="flex items-center justify-between">
                <label className="text-xs font-medium text-slate-700 dark:text-slate-300">
                  3. Study Source
                </label>
                {studySourceType === 'pdf' && (
                  <label className="inline-flex items-center gap-1 text-[11px] font-medium text-indigo-600 dark:text-indigo-400 hover:underline cursor-pointer">
                    <Upload className="w-3 h-3" />
                    <span>
                      {extractingTarget === 'source'
                        ? 'Extracting...'
                        : 'Upload PDF'}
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

              <div className="grid grid-cols-3 gap-1 p-1 rounded-lg bg-slate-200/70 dark:bg-slate-800/80">
                {(
                  [
                    {
                      id: 'youtube_playlist',
                      label: 'YT Playlist',
                      icon: Youtube,
                    },
                    { id: 'text', label: 'Text / Notes', icon: FileText },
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
                      className={`py-1 px-2 rounded-md text-[11px] font-medium flex items-center justify-center gap-1 transition cursor-pointer ${
                        active
                          ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-2xs'
                          : 'text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200'
                      }`}
                    >
                      <Icon className="w-3 h-3" />
                      <span>{opt.label}</span>
                    </button>
                  );
                })}
              </div>

              <textarea
                rows={4}
                value={studySourceText}
                onChange={(e) => setStudySourceText(e.target.value)}
                placeholder={
                  studySourceType === 'youtube_playlist'
                    ? 'Paste playlist videos with links/titles & durations:\n1. Process Scheduling (45:20) - https://youtu.be/...\n2. Deadlocks & Banker Algo (1h 10m) - https://youtu.be/...'
                    : studySourceType === 'pdf'
                    ? 'Upload a textbook/notes PDF above or paste extracted chapters...'
                    : 'Paste textbook chapters, lecture notes, or study links...'
                }
                className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs text-slate-900 dark:text-slate-100"
              />
            </div>

            {/* 4. Exam Timetable / Schedule */}
            <div>
              <div className="flex items-center justify-between mb-1">
                <label className="text-xs font-medium text-slate-700 dark:text-slate-300">
                  4. Exam Timetable (Optional — Text or PDF)
                </label>
                <label className="inline-flex items-center gap-1 text-[11px] font-medium text-indigo-600 dark:text-indigo-400 hover:underline cursor-pointer">
                  <Upload className="w-3 h-3" />
                  <span>
                    {extractingTarget === 'timetable'
                      ? 'Extracting...'
                      : 'Upload PDF'}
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
                rows={2}
                value={examTimetableText}
                onChange={(e) => setExamTimetableText(e.target.value)}
                placeholder="Paste your exam datesheet (e.g. Dec 22: DBMS, Dec 24: OS, Dec 28: CN) so AI schedules gap-day revisions around other exams..."
                className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs text-slate-900 dark:text-slate-100"
              />
            </div>

            <button
              type="submit"
              disabled={creating}
              className="w-full py-2 rounded-lg text-xs font-semibold text-white shadow-xs hover:opacity-90 disabled:opacity-50 cursor-pointer flex items-center justify-center gap-1.5"
              style={{ backgroundColor: 'var(--accent-color)' }}
            >
              <Sparkles className="w-3.5 h-3.5" />
              {creating ? 'Generating Study Plan...' : 'Generate AI Study & Revision Plan'}
            </button>
          </form>

          {/* Active Plans List */}
          <div className="lg:col-span-7 space-y-4">
            {plans.length === 0 ? (
              <div className="rounded-2xl border border-dashed border-slate-200 dark:border-slate-800 p-10 text-center text-xs text-slate-500 dark:text-slate-400">
                No exam plans yet. Paste a syllabus or upload a PDF on the left to generate your study & spaced-repetition schedule.
              </div>
            ) : (
              plans.map((plan) => {
                const completedCount = plan.topics.filter(
                  (t) => t.status === 'completed'
                ).length;
                const totalCount = plan.topics.length;
                const pct =
                  totalCount > 0
                    ? Math.round((completedCount / totalCount) * 100)
                    : 0;
                const daysLeft = Math.max(
                  0,
                  Math.ceil(
                    (new Date(plan.examDate).getTime() - Date.now()) / 86400_000
                  )
                );

                return (
                  <div
                    key={plan.id}
                    className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4 shadow-2xs"
                  >
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div>
                        <div className="flex items-center gap-2">
                          <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                            {plan.subject}
                          </h3>
                          <span className="px-2 py-0.5 rounded-full text-[10px] font-medium bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300">
                            {plan.generatedBy === 'gemini'
                              ? 'Gemini AI'
                              : 'Local Scheduler'}
                          </span>
                          {plan.pyqsText && (
                            <span className="px-2 py-0.5 rounded-full text-[10px] font-medium bg-amber-50 text-amber-700 dark:bg-amber-500/10 dark:text-amber-300">
                              PYQs Weighted
                            </span>
                          )}
                          {plan.studySourceText && (
                            <span className="px-2 py-0.5 rounded-full text-[10px] font-medium bg-emerald-50 text-emerald-700 dark:bg-emerald-500/10 dark:text-emerald-300">
                              {plan.studySourceType === 'youtube_playlist'
                                ? 'YT Playlist'
                                : plan.studySourceType === 'pdf'
                                ? 'PDF Source'
                                : 'Notes Source'}
                            </span>
                          )}
                        </div>
                        <div className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 flex items-center gap-3">
                          <span>Exam: {plan.examDate} ({daysLeft}d left)</span>
                          <span className="inline-flex items-center gap-1">
                            <Clock className="w-3 h-3" />
                            {plan.dailyHours}h/day
                          </span>
                        </div>
                      </div>

                      <div className="flex items-center gap-2">
                        {!plan.isRegisteredToCalendar ? (
                          <button
                            onClick={() => handleRegisterPlan(plan.id)}
                            disabled={registeringId === plan.id}
                            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold text-white shadow-xs hover:opacity-90 cursor-pointer disabled:opacity-50"
                            style={{ backgroundColor: 'var(--accent-color)' }}
                          >
                            <CalendarPlus className="w-3.5 h-3.5" />
                            {registeringId === plan.id
                              ? 'Registering...'
                              : 'Register to Calendar'}
                          </button>
                        ) : (
                          <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-medium bg-emerald-50 text-emerald-700 border border-emerald-200 dark:bg-emerald-500/10 dark:text-emerald-300 dark:border-emerald-500/20">
                            <CheckCircle2 className="w-3.5 h-3.5" />
                            On Calendar
                          </span>
                        )}
                        <button
                          onClick={() => handleRebalance(plan.id)}
                          disabled={rebalancingId === plan.id}
                          className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-medium border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer disabled:opacity-50"
                        >
                          <RefreshCw
                            className={`w-3.5 h-3.5 ${
                              rebalancingId === plan.id ? 'animate-spin' : ''
                            }`}
                          />
                          {rebalancingId === plan.id
                            ? 'Rebalancing...'
                            : 'Rebalance'}
                        </button>
                        <button
                          onClick={() => handleDeletePlan(plan.id)}
                          className="p-1.5 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-500/10 cursor-pointer"
                          title="Delete exam plan"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    </div>

                    {/* Progress */}
                    <div className="space-y-1">
                      <div className="flex justify-between text-[11px] text-slate-500 dark:text-slate-400">
                        <span>
                          {completedCount} / {totalCount} topics mastered
                        </span>
                        <span>{pct}%</span>
                      </div>
                      <div className="w-full h-1.5 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                        <div
                          className="h-full rounded-full transition-all"
                          style={{
                            width: `${pct}%`,
                            backgroundColor: 'var(--accent-color)',
                          }}
                        />
                      </div>
                    </div>

                    {/* Topics */}
                    <div className="space-y-1.5 max-h-52 overflow-y-auto pr-1">
                      {plan.topics.map((topic) => (
                        <button
                          key={topic.id}
                          onClick={() => handleToggleTopic(topic)}
                          className="w-full text-left px-3 py-2 rounded-lg border border-slate-200/70 dark:border-slate-800 hover:bg-slate-50 dark:hover:bg-slate-950/60 flex items-center justify-between gap-2 transition cursor-pointer"
                        >
                          <div className="flex items-center gap-2.5 min-w-0">
                            {topic.status === 'completed' ? (
                              <CheckCircle2 className="w-4 h-4 text-emerald-500 shrink-0" />
                            ) : (
                              <Circle className="w-4 h-4 text-slate-300 dark:text-slate-600 shrink-0" />
                            )}
                            <span
                              className={`text-xs truncate ${
                                topic.status === 'completed'
                                  ? 'line-through text-slate-400'
                                  : 'text-slate-800 dark:text-slate-200 font-medium'
                              }`}
                            >
                              {topic.title}
                            </span>
                          </div>
                          <div className="flex items-center gap-2 shrink-0">
                            <span className="text-[10px] px-1.5 py-0.5 rounded bg-blue-50 text-blue-700 dark:bg-blue-500/10 dark:text-blue-300 font-medium">
                              W{topic.weight}
                            </span>
                            <span className="text-[11px] text-slate-400">
                              {topic.estimatedHours}h
                            </span>
                          </div>
                        </button>
                      ))}
                    </div>

                    {/* Generated Schedule Preview */}
                    {plan.plannedBlocks && plan.plannedBlocks.length > 0 && (
                      <div className="pt-1 border-t border-slate-100 dark:border-slate-800">
                        <button
                          type="button"
                          onClick={() =>
                            setExpandedScheduleId(
                              expandedScheduleId === plan.id ? null : plan.id
                            )
                          }
                          className="w-full flex items-center justify-between text-xs font-medium text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200 py-1 cursor-pointer"
                        >
                          <span>
                            Generated Schedule Preview ({plan.plannedBlocks.length}{' '}
                            blocks)
                          </span>
                          {expandedScheduleId === plan.id ? (
                            <ChevronUp className="w-4 h-4" />
                          ) : (
                            <ChevronDown className="w-4 h-4" />
                          )}
                        </button>

                        {expandedScheduleId === plan.id && (
                          <div className="mt-2 space-y-1.5 max-h-48 overflow-y-auto pr-1">
                            {plan.plannedBlocks.map((blk, idx) => (
                              <div
                                key={`${blk.startTime}-${idx}`}
                                className="px-2.5 py-1.5 rounded-lg bg-slate-50 dark:bg-slate-950/70 border border-slate-200/60 dark:border-slate-800 flex items-center justify-between gap-2 text-[11px]"
                              >
                                <div className="min-w-0">
                                  <div className="font-medium text-slate-800 dark:text-slate-200 truncate">
                                    {blk.title}
                                  </div>
                                  {blk.description && (
                                    <div className="text-[10px] text-slate-400 truncate">
                                      {blk.description}
                                    </div>
                                  )}
                                </div>
                                <div className="shrink-0 text-right text-[10px] text-slate-500">
                                  <div>
                                    {new Date(blk.startTime).toLocaleDateString(
                                      'en-US',
                                      { month: 'short', day: 'numeric' }
                                    )}
                                  </div>
                                  <div>
                                    {new Date(blk.startTime).toLocaleTimeString(
                                      'en-US',
                                      {
                                        hour: 'numeric',
                                        minute: '2-digit',
                                      }
                                    )}
                                  </div>
                                </div>
                              </div>
                            ))}
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                );
              })
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
