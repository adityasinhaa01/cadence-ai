import { useMemo, useState, FormEvent } from 'react';
import {
  CheckSquare,
  CheckCircle2,
  Circle,
  Plus,
  Trash2,
  Pencil,
  X,
  Clock,
  Calendar as CalendarIcon,
  GraduationCap,
  Terminal,
  Briefcase,
  SlidersHorizontal,
} from 'lucide-react';
import type {
  ApplicationDTO,
  CalendarDTO,
  CalendarEventDTO,
  ExamPlanDTO,
  HabitDTO,
} from '@cadence/shared';
import { api } from '../lib/api';
import { formatTimeShort, isSameDay } from '../lib/dateUtils';

interface TodoListViewProps {
  events: CalendarEventDTO[];
  calendars: CalendarDTO[];
  examPlans: ExamPlanDTO[];
  habits: HabitDTO[];
  applications: ApplicationDTO[];
  onRefreshAll: () => Promise<void>;
  onOpenCalendar: () => void;
}

type DateScope = 'today' | 'upcoming' | 'all';
type SourceFilter = 'all' | 'personal' | 'exam_planner' | 'habit_alarm' | 'crm';
type SortBy = 'time' | 'source' | 'status';

interface UnifiedTodoItem {
  id: string;
  kind: 'event' | 'habit' | 'exam_topic' | 'crm_app';
  title: string;
  subtitle: string;
  source: Exclude<SourceFilter, 'all'>;
  timeIso: string | null;
  endTimeIso?: string | null;
  completed: boolean;
  color: string;
  rawEvent?: CalendarEventDTO;
  rawHabit?: HabitDTO;
  rawTopicId?: string;
}

function toLocalDateInput(iso?: string | null): string {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

function toLocalTimeInput(iso?: string | null): string {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  const hh = String(d.getHours()).padStart(2, '0');
  const mm = String(d.getMinutes()).padStart(2, '0');
  return `${hh}:${mm}`;
}

function formatDateTimeRange(startIso?: string | null, endIso?: string | null): string {
  if (!startIso) return '';
  const start = new Date(startIso);
  const sDate = start.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
  const sTime = formatTimeShort(startIso);
  if (!endIso) return `${sDate} · ${sTime}`;
  const end = new Date(endIso);
  if (isSameDay(start, end)) {
    return `${sDate} · ${sTime} – ${formatTimeShort(endIso)}`;
  }
  const eDate = end.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
  return `${sDate} ${sTime} → ${eDate} ${formatTimeShort(endIso)}`;
}

export function TodoListView({
  events,
  calendars,
  examPlans,
  habits,
  applications,
  onRefreshAll,
  onOpenCalendar,
}: TodoListViewProps) {
  const todayStr = new Date().toISOString().slice(0, 10);

  // Add Task form state
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [startDate, setStartDate] = useState(todayStr);
  const [startTime, setStartTime] = useState('17:00');
  const [endDate, setEndDate] = useState(todayStr);
  const [endTime, setEndTime] = useState('18:00');
  const [calendarId, setCalendarId] = useState('');
  const [showAddOptions, setShowAddOptions] = useState(false);
  const [adding, setAdding] = useState(false);

  // Edit Task state (for event-backed tasks)
  const [editingEventId, setEditingEventId] = useState<string | null>(null);
  const [editTitle, setEditTitle] = useState('');
  const [editDescription, setEditDescription] = useState('');
  const [editStartDate, setEditStartDate] = useState('');
  const [editStartTime, setEditStartTime] = useState('');
  const [editEndDate, setEditEndDate] = useState('');
  const [editEndTime, setEditEndTime] = useState('');
  const [editCalendarId, setEditCalendarId] = useState('');
  const [savingEdit, setSavingEdit] = useState(false);

  const resolvedCalendarId =
    calendarId ||
    calendars.find((c) => c.type === 'personal')?.id ||
    calendars[0]?.id ||
    'cal-personal';

  // Config / Filter state
  const [dateScope, setDateScope] = useState<DateScope>('all');
  const [sourceFilter, setSourceFilter] = useState<SourceFilter>('all');
  const [sortBy, setSortBy] = useState<SortBy>('time');
  const [showCompleted, setShowCompleted] = useState(true);
  const [showFilters, setShowFilters] = useState(false);
  const [errorBanner, setErrorBanner] = useState<string | null>(null);

  const calMap = useMemo(() => {
    const m = new Map<string, CalendarDTO>();
    for (const c of calendars || []) m.set(c.id, c);
    return m;
  }, [calendars]);

  // Build unified items synced across all modules
  const unifiedItems = useMemo<UnifiedTodoItem[]>(() => {
    const items: UnifiedTodoItem[] = [];

    // 1. Calendar Events (including AI Exam blocks, CRM OAs/Interviews, Scraper Apply blocks, Personal tasks)
    for (const evt of events || []) {
      const cal = calMap.get(evt.calendarId);
      const src: Exclude<SourceFilter, 'all'> =
        evt.sourceModule === 'exam_planner'
          ? 'exam_planner'
          : evt.sourceModule === 'habit_alarm'
          ? 'habit_alarm'
          : evt.sourceModule === 'crm' || evt.sourceModule === 'scraper'
          ? 'crm'
          : 'personal';

      items.push({
        id: `evt:${evt.id}`,
        kind: 'event',
        title: evt.title,
        subtitle: `${cal?.name || 'Calendar'}${
          evt.description ? ` · ${evt.description}` : ''
        }`,
        source: src,
        timeIso: evt.startTime || null,
        endTimeIso: evt.endTime || null,
        completed: evt.status === 'completed',
        color: cal?.color || '#64748b',
        rawEvent: evt,
      });
    }

    // 2. Coding & Habit Goals (LeetCode, GitHub, Custom Goals)
    for (const h of habits || []) {
      const met = h.currentCount >= h.targetCount;
      const warnDate = new Date();
      const [hh, mm] = (h.warningTime || '22:00').split(':').map(Number);
      warnDate.setHours(Number.isFinite(hh) ? hh : 22, Number.isFinite(mm) ? mm : 0, 0, 0);

      items.push({
        id: `habit:${h.id}`,
        kind: 'habit',
        title: `${h.name} (${h.currentCount}/${h.targetCount})`,
        subtitle: `Habit Goal, ${h.streak}d streak, due ${h.warningTime || '22:00'}`,
        source: 'habit_alarm',
        timeIso: warnDate.toISOString(),
        completed: met,
        color: '#10b981',
        rawHabit: h,
      });
    }

    // 3. Exam Plan Topics (from AI Exam Planner)
    for (const plan of examPlans || []) {
      for (const topic of plan.topics || []) {
        items.push({
          id: `topic:${topic.id}`,
          kind: 'exam_topic',
          title: `${plan.subject}: ${topic.title}`,
          subtitle: `Exam Topic, weight ${topic.weight}/5, exam ${plan.examDate}`,
          source: 'exam_planner',
          timeIso: plan.examDate ? `${plan.examDate}T09:00:00.000Z` : null,
          completed: topic.status === 'completed',
          color: '#3b82f6',
          rawTopicId: topic.id,
        });
      }
    }

    // 4. CRM Applications without a scheduled calendar event (Saved / Applied)
    for (const app of applications || []) {
      if (app.calendarEventId) continue;
      if (app.stage === 'rejected' || app.stage === 'offer') continue;
      items.push({
        id: `app:${app.id}`,
        kind: 'crm_app',
        title: `Follow up: ${app.role} @ ${app.company}`,
        subtitle: `Internship CRM · Stage: ${(app.stage || 'saved').toUpperCase()}`,
        source: 'crm',
        timeIso: null,
        completed: false,
        color: '#6366f1',
      });
    }

    return items;
  }, [events, calMap, habits, examPlans, applications]);

  const filteredItems = useMemo(() => {
    const now = new Date();
    const weekLater = new Date(now.getTime() + 7 * 86400_000);

    return unifiedItems
      .filter((item) => {
        if (!showCompleted && item.completed) return false;
        if (sourceFilter !== 'all' && item.source !== sourceFilter) return false;

        if (dateScope === 'today') {
          if (!item.timeIso) return true;
          return isSameDay(new Date(item.timeIso), now);
        }
        if (dateScope === 'upcoming') {
          if (!item.timeIso) return true;
          const d = new Date(item.timeIso);
          return d >= new Date(now.setHours(0, 0, 0, 0)) && d <= weekLater;
        }
        return true;
      })
      .sort((a, b) => {
        if (sortBy === 'status') {
          if (a.completed !== b.completed) return a.completed ? 1 : -1;
        }
        if (sortBy === 'source') {
          const cmp = a.source.localeCompare(b.source);
          if (cmp !== 0) return cmp;
        }
        // Default: time
        if (a.timeIso && b.timeIso) return a.timeIso.localeCompare(b.timeIso);
        if (a.timeIso) return -1;
        if (b.timeIso) return 1;
        return a.title.localeCompare(b.title);
      });
  }, [unifiedItems, showCompleted, sourceFilter, dateScope, sortBy]);

  async function handleAddTask(e: FormEvent) {
    e.preventDefault();
    if (!title.trim() || adding) return;
    const start = new Date(`${startDate}T${startTime}:00`);
    const end = new Date(`${endDate}T${endTime}:00`);
    if (
      Number.isNaN(start.getTime()) ||
      Number.isNaN(end.getTime()) ||
      end.getTime() < start.getTime()
    ) {
      setErrorBanner('End date & time must be on or after the start date & time.');
      return;
    }

    setAdding(true);
    setErrorBanner(null);
    try {
      await api.createEvent({
        calendarId: resolvedCalendarId,
        title: title.trim(),
        description: description.trim() || undefined,
        startTime: start.toISOString(),
        endTime: end.toISOString(),
        status: 'scheduled',
      });
      setTitle('');
      setDescription('');
      await onRefreshAll();
    } catch (err) {
      setErrorBanner(err instanceof Error ? err.message : 'Failed to add task');
    } finally {
      setAdding(false);
    }
  }

  function startEditItem(evt: CalendarEventDTO) {
    setEditingEventId(evt.id);
    setEditTitle(evt.title);
    setEditDescription(evt.description || '');
    const sDate = toLocalDateInput(evt.startTime) || todayStr;
    const sTime = toLocalTimeInput(evt.startTime) || '09:00';
    const eDate = toLocalDateInput(evt.endTime) || sDate;
    const eTime = toLocalTimeInput(evt.endTime) || sTime;
    setEditStartDate(sDate);
    setEditStartTime(sTime);
    setEditEndDate(eDate);
    setEditEndTime(eTime);
    setEditCalendarId(evt.calendarId || resolvedCalendarId);
    setErrorBanner(null);
  }

  function cancelEdit() {
    setEditingEventId(null);
  }

  async function handleSaveEdit(e: FormEvent) {
    e.preventDefault();
    if (!editingEventId || !editTitle.trim() || savingEdit) return;
    const start = new Date(`${editStartDate}T${editStartTime}:00`);
    const end = new Date(`${editEndDate}T${editEndTime}:00`);
    if (
      Number.isNaN(start.getTime()) ||
      Number.isNaN(end.getTime()) ||
      end.getTime() < start.getTime()
    ) {
      setErrorBanner('End date & time must be on or after the start date & time.');
      return;
    }

    setSavingEdit(true);
    setErrorBanner(null);
    try {
      await api.updateEvent(editingEventId, {
        calendarId: editCalendarId || resolvedCalendarId,
        title: editTitle.trim(),
        description: editDescription.trim(),
        startTime: start.toISOString(),
        endTime: end.toISOString(),
      });
      setEditingEventId(null);
      await onRefreshAll();
    } catch (err) {
      setErrorBanner(err instanceof Error ? err.message : 'Failed to update task');
    } finally {
      setSavingEdit(false);
    }
  }

  async function handleToggleItem(item: UnifiedTodoItem) {
    setErrorBanner(null);
    try {
      if (item.kind === 'event' && item.rawEvent) {
        await api.updateEvent(item.rawEvent.id, {
          status: item.completed ? 'scheduled' : 'completed',
        });
        await onRefreshAll();
      } else if (item.kind === 'habit' && item.rawHabit) {
        await api.updateHabit(item.rawHabit.id, {
          currentCount: item.completed ? 0 : item.rawHabit.currentCount + 1,
        });
        await onRefreshAll();
      } else if (item.kind === 'exam_topic' && item.rawTopicId) {
        await api.updateExamTopic(
          item.rawTopicId,
          item.completed ? 'scheduled' : 'completed'
        );
        await onRefreshAll();
      }
    } catch (err) {
      setErrorBanner(
        err instanceof Error ? err.message : 'Failed to update task'
      );
    }
  }

  async function handleDeleteItem(item: UnifiedTodoItem) {
    setErrorBanner(null);
    try {
      if (item.kind === 'event' && item.rawEvent) {
        await api.deleteEvent(item.rawEvent.id);
        await onRefreshAll();
      }
    } catch (err) {
      setErrorBanner(
        err instanceof Error ? err.message : 'Failed to delete task'
      );
    }
  }

  const pendingCount = unifiedItems.filter((i) => !i.completed).length;

  return (
    <div className="flex-1 overflow-y-auto bg-white dark:bg-[#111113] p-4 sm:p-6 lg:p-8">
      <div className="w-full space-y-5">
        {/* Clean Header */}
        <div className="flex flex-wrap items-center justify-between gap-4 pb-4 border-b border-stone-200 dark:border-zinc-800">
          <div>
            <div className="flex items-center gap-2.5">
              <CheckSquare
                className="w-5 h-5"
                style={{ color: 'var(--accent-color)' }}
              />
              <h1 className="text-[18px] font-semibold tracking-tight text-zinc-900 dark:text-zinc-100">
                To-Do List
              </h1>
              <span className="px-2 py-0.5 rounded text-[11px] font-mono-num bg-stone-100 dark:bg-zinc-800 text-zinc-600 dark:text-zinc-400">
                {pendingCount} pending
              </span>
            </div>
            <p className="text-[13px] text-zinc-500 dark:text-zinc-400 mt-0.5">
              Synced across Calendar, Exam Planner, Coding Habits, and CRM.
            </p>
          </div>

          <button
            onClick={onOpenCalendar}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-[13px] font-medium border border-stone-200 dark:border-zinc-800 hover:bg-stone-50 dark:hover:bg-zinc-900 cursor-pointer"
          >
            <CalendarIcon className="w-3.5 h-3.5" />
            Calendar
          </button>
        </div>

        {errorBanner && (
          <div className="px-4 py-2.5 rounded-xl text-[13px] font-medium bg-rose-50 text-rose-700 border border-rose-200 dark:bg-rose-500/10 dark:text-rose-300 dark:border-rose-500/20">
            {errorBanner}
          </div>
        )}

        {/* Add Task Form: Compact by default, expandable Schedule & Details */}
        <form
          onSubmit={handleAddTask}
          className="rounded-xl border border-stone-200 dark:border-zinc-800 bg-white dark:bg-[#161619] p-3.5 space-y-3"
        >
          <div className="flex flex-wrap items-center gap-2">
            <label htmlFor="todo-add-heading" className="sr-only">
              Task heading
            </label>
            <input
              id="todo-add-heading"
              aria-label="Task heading"
              type="text"
              required
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="Add a task (e.g., Revise OS Deadlocks)…"
              className="flex-1 min-w-[180px] px-3 py-2 rounded-lg border border-stone-200 dark:border-zinc-700 bg-[#FAF9F7] dark:bg-zinc-950 text-[13px] font-medium focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-zinc-400/50"
            />
            <button
              type="button"
              onClick={() => setShowAddOptions((v) => !v)}
              className="px-2.5 py-2 rounded-lg border border-stone-200 dark:border-zinc-700 bg-[#FAF9F7] dark:bg-zinc-950 text-[12px] font-medium text-zinc-600 dark:text-zinc-300 hover:bg-stone-50 dark:hover:bg-zinc-800 cursor-pointer"
            >
              Schedule &amp; Details {showAddOptions ? '▴' : '▾'}
            </button>
            <button
              type="submit"
              disabled={adding}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg text-[13px] font-medium text-white hover:opacity-90 cursor-pointer"
              style={{ backgroundColor: 'var(--accent-color)' }}
            >
              <Plus className="w-3.5 h-3.5" />
              {adding ? 'Adding…' : 'Add'}
            </button>
          </div>

          {showAddOptions && (
            <div className="pt-2.5 border-t border-stone-200/80 dark:border-zinc-800 space-y-3">
              <div>
                <label htmlFor="todo-add-details" className="sr-only">
                  Task details
                </label>
                <textarea
                  id="todo-add-details"
                  aria-label="Task details"
                  rows={2}
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  placeholder="Task details (notes, links, chapters, or checklist)…"
                  className="w-full px-3 py-2 rounded-lg border border-stone-200 dark:border-zinc-700 bg-[#FAF9F7] dark:bg-zinc-950 text-[12.5px] resize-y focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-zinc-400/50"
                />
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                <label className="flex flex-col gap-1 text-[11px] font-medium text-zinc-500 dark:text-zinc-400">
                  <span>Start Date</span>
                  <input
                    type="date"
                    required
                    value={startDate}
                    onChange={(e) => {
                      const next = e.target.value;
                      setStartDate(next);
                      if (endDate < next) setEndDate(next);
                    }}
                    className="px-2.5 py-1.5 rounded-lg border border-stone-200 dark:border-zinc-700 bg-[#FAF9F7] dark:bg-zinc-950 text-[12px] text-zinc-900 dark:text-zinc-100 font-mono-num"
                  />
                </label>
                <label className="flex flex-col gap-1 text-[11px] font-medium text-zinc-500 dark:text-zinc-400">
                  <span>Start Time</span>
                  <input
                    type="time"
                    required
                    value={startTime}
                    onChange={(e) => setStartTime(e.target.value)}
                    className="px-2.5 py-1.5 rounded-lg border border-stone-200 dark:border-zinc-700 bg-[#FAF9F7] dark:bg-zinc-950 text-[12px] text-zinc-900 dark:text-zinc-100 font-mono-num"
                  />
                </label>
                <label className="flex flex-col gap-1 text-[11px] font-medium text-zinc-500 dark:text-zinc-400">
                  <span>End Date</span>
                  <input
                    type="date"
                    required
                    min={startDate}
                    value={endDate}
                    onChange={(e) => setEndDate(e.target.value)}
                    className="px-2.5 py-1.5 rounded-lg border border-stone-200 dark:border-zinc-700 bg-[#FAF9F7] dark:bg-zinc-950 text-[12px] text-zinc-900 dark:text-zinc-100 font-mono-num"
                  />
                </label>
                <label className="flex flex-col gap-1 text-[11px] font-medium text-zinc-500 dark:text-zinc-400">
                  <span>End Time</span>
                  <input
                    type="time"
                    required
                    value={endTime}
                    onChange={(e) => setEndTime(e.target.value)}
                    className="px-2.5 py-1.5 rounded-lg border border-stone-200 dark:border-zinc-700 bg-[#FAF9F7] dark:bg-zinc-950 text-[12px] text-zinc-900 dark:text-zinc-100 font-mono-num"
                  />
                </label>
              </div>

              <div className="flex flex-wrap items-center gap-3 text-[12px]">
                <label className="flex items-center gap-1.5 text-zinc-600 dark:text-zinc-400">
                  <span>Calendar:</span>
                  <select
                    value={resolvedCalendarId}
                    onChange={(e) => setCalendarId(e.target.value)}
                    className="px-2 py-1 rounded-md border border-stone-200 dark:border-zinc-700 bg-[#FAF9F7] dark:bg-zinc-950 text-[12px]"
                  >
                    {calendars.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name}
                      </option>
                    ))}
                  </select>
                </label>
              </div>
            </div>
          )}
        </form>

        {/* Clean Scope Switcher + Collapsible Filters */}
        <div className="space-y-2.5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="inline-flex rounded-lg border border-stone-200 dark:border-zinc-800 bg-[#FAF9F7] dark:bg-zinc-900 p-0.5">
              {(['today', 'upcoming', 'all'] as DateScope[]).map((s) => (
                <button
                  key={s}
                  onClick={() => setDateScope(s)}
                  className={`px-3 py-1 rounded-md text-[12px] font-medium capitalize cursor-pointer ${
                    dateScope === s
                      ? 'bg-white dark:bg-zinc-800 text-zinc-900 dark:text-zinc-100 shadow-2xs'
                      : 'text-zinc-500 dark:text-zinc-400'
                  }`}
                >
                  {s === 'upcoming' ? 'Next 7d' : s}
                </button>
              ))}
            </div>

            <button
              type="button"
              onClick={() => setShowFilters((v) => !v)}
              className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-[12px] font-medium border border-stone-200 dark:border-zinc-800 text-zinc-600 dark:text-zinc-300 hover:bg-stone-50 dark:hover:bg-zinc-900 cursor-pointer"
            >
              <SlidersHorizontal className="w-3.5 h-3.5" />
              Filters {showFilters ? '▴' : '▾'}
            </button>
          </div>

          {showFilters && (
            <div className="p-3 rounded-xl border border-stone-200 dark:border-zinc-800 bg-[#FAF9F7] dark:bg-zinc-900/60 flex flex-wrap items-center justify-between gap-3 text-[12px]">
              <div className="flex flex-wrap items-center gap-2.5">
                <select
                  value={sourceFilter}
                  onChange={(e) => setSourceFilter(e.target.value as SourceFilter)}
                  className="px-2.5 py-1 rounded-md border border-stone-200 dark:border-zinc-700 bg-white dark:bg-zinc-950 text-[12px]"
                >
                  <option value="all">All Sources</option>
                  <option value="personal">Personal & Tasks</option>
                  <option value="exam_planner">Exam Planner</option>
                  <option value="habit_alarm">Coding & Habits</option>
                  <option value="crm">CRM & Job Scraper</option>
                </select>

                <select
                  value={sortBy}
                  onChange={(e) => setSortBy(e.target.value as SortBy)}
                  className="px-2.5 py-1 rounded-md border border-stone-200 dark:border-zinc-700 bg-white dark:bg-zinc-950 text-[12px]"
                >
                  <option value="time">Sort: Time</option>
                  <option value="status">Sort: Pending First</option>
                  <option value="source">Sort: Module</option>
                </select>
              </div>

              <label className="inline-flex items-center gap-1.5 text-[12px] text-zinc-600 dark:text-zinc-400 cursor-pointer">
                <input
                  type="checkbox"
                  checked={showCompleted}
                  onChange={(e) => setShowCompleted(e.target.checked)}
                  className="rounded"
                />
                Show completed
              </label>
            </div>
          )}
        </div>

        {/* Unified To-Do Items */}
        <div className="space-y-2">
          {filteredItems.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-slate-200 dark:border-slate-800 p-10 text-center text-xs text-slate-400">
              No tasks match the current filters. Add a task above or adjust filters.
            </div>
          ) : (
            filteredItems.map((item) => {
              const SourceIcon =
                item.source === 'exam_planner'
                  ? GraduationCap
                  : item.source === 'habit_alarm'
                  ? Terminal
                  : item.source === 'crm'
                  ? Briefcase
                  : CalendarIcon;

              const isEditing =
                item.kind === 'event' &&
                item.rawEvent &&
                editingEventId === item.rawEvent.id;

              if (isEditing && item.rawEvent) {
                return (
                  <form
                    key={item.id}
                    onSubmit={handleSaveEdit}
                    className="p-3.5 rounded-xl border border-zinc-400 dark:border-zinc-600 bg-[#FAF9F7] dark:bg-zinc-900 space-y-2.5"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[11px] font-semibold text-zinc-500 dark:text-zinc-400">
                        Edit task
                      </span>
                      <button
                        type="button"
                        onClick={cancelEdit}
                        className="p-1 rounded-md text-zinc-400 hover:text-zinc-700 dark:hover:text-zinc-200 cursor-pointer"
                        title="Cancel editing"
                      >
                        <X className="w-4 h-4" />
                      </button>
                    </div>

                    <label htmlFor={`todo-edit-heading-${item.id}`} className="sr-only">
                      Task heading
                    </label>
                    <input
                      id={`todo-edit-heading-${item.id}`}
                      aria-label="Task heading"
                      type="text"
                      required
                      value={editTitle}
                      onChange={(e) => setEditTitle(e.target.value)}
                      placeholder="Task heading…"
                      className="w-full px-3 py-1.5 rounded-lg border border-stone-200 dark:border-zinc-700 bg-white dark:bg-zinc-950 text-[13px] font-medium focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-zinc-400/50"
                    />

                    <label htmlFor={`todo-edit-details-${item.id}`} className="sr-only">
                      Task details
                    </label>
                    <textarea
                      id={`todo-edit-details-${item.id}`}
                      aria-label="Task details"
                      rows={2}
                      value={editDescription}
                      onChange={(e) => setEditDescription(e.target.value)}
                      placeholder="Task details…"
                      className="w-full px-3 py-1.5 rounded-lg border border-stone-200 dark:border-zinc-700 bg-white dark:bg-zinc-950 text-[12px] resize-y focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-zinc-400/50"
                    />

                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                      <label className="flex flex-col gap-1 text-[11px] font-medium text-zinc-500 dark:text-zinc-400">
                        <span>Start Date</span>
                        <input
                          type="date"
                          required
                          value={editStartDate}
                          onChange={(e) => {
                            const next = e.target.value;
                            setEditStartDate(next);
                            if (editEndDate < next) setEditEndDate(next);
                          }}
                          className="px-2 py-1.5 rounded-lg border border-stone-200 dark:border-zinc-700 bg-white dark:bg-zinc-950 text-[12px] text-zinc-900 dark:text-zinc-100 font-mono-num"
                        />
                      </label>
                      <label className="flex flex-col gap-1 text-[11px] font-medium text-zinc-500 dark:text-zinc-400">
                        <span>Start Time</span>
                        <input
                          type="time"
                          required
                          value={editStartTime}
                          onChange={(e) => setEditStartTime(e.target.value)}
                          className="px-2 py-1.5 rounded-lg border border-stone-200 dark:border-zinc-700 bg-white dark:bg-zinc-950 text-[12px] text-zinc-900 dark:text-zinc-100 font-mono-num"
                        />
                      </label>
                      <label className="flex flex-col gap-1 text-[11px] font-medium text-zinc-500 dark:text-zinc-400">
                        <span>End Date</span>
                        <input
                          type="date"
                          required
                          min={editStartDate}
                          value={editEndDate}
                          onChange={(e) => setEditEndDate(e.target.value)}
                          className="px-2 py-1.5 rounded-lg border border-stone-200 dark:border-zinc-700 bg-white dark:bg-zinc-950 text-[12px] text-zinc-900 dark:text-zinc-100 font-mono-num"
                        />
                      </label>
                      <label className="flex flex-col gap-1 text-[11px] font-medium text-zinc-500 dark:text-zinc-400">
                        <span>End Time</span>
                        <input
                          type="time"
                          required
                          value={editEndTime}
                          onChange={(e) => setEditEndTime(e.target.value)}
                          className="px-2 py-1.5 rounded-lg border border-stone-200 dark:border-zinc-700 bg-white dark:bg-zinc-950 text-[12px] text-zinc-900 dark:text-zinc-100 font-mono-num"
                        />
                      </label>
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                      <label className="flex items-center gap-1.5 text-[12px] text-zinc-600 dark:text-zinc-400">
                        <span>Calendar:</span>
                        <select
                          value={editCalendarId}
                          onChange={(e) => setEditCalendarId(e.target.value)}
                          className="px-2 py-1 rounded-md border border-stone-200 dark:border-zinc-700 bg-white dark:bg-zinc-950 text-[12px]"
                        >
                          {calendars.map((c) => (
                            <option key={c.id} value={c.id}>
                              {c.name}
                            </option>
                          ))}
                        </select>
                      </label>

                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={cancelEdit}
                          className="px-3 py-1.5 rounded-lg border border-stone-200 dark:border-zinc-700 text-[12px] font-medium text-zinc-600 dark:text-zinc-300 hover:bg-stone-100 dark:hover:bg-zinc-800 cursor-pointer"
                        >
                          Cancel
                        </button>
                        <button
                          type="submit"
                          disabled={savingEdit}
                          className="px-3.5 py-1.5 rounded-lg text-[12px] font-medium text-white hover:opacity-90 cursor-pointer"
                          style={{ backgroundColor: 'var(--accent-color)' }}
                        >
                          {savingEdit ? 'Saving…' : 'Save Changes'}
                        </button>
                      </div>
                    </div>
                  </form>
                );
              }

              return (
                <div
                  key={item.id}
                  className={`px-4 py-3.5 rounded-xl border border-stone-200 dark:border-zinc-800/90 bg-white dark:bg-[#161619] flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 transition ${
                    item.completed ? 'opacity-60' : ''
                  }`}
                >
                  <div className="flex items-start gap-3 min-w-0 flex-1">
                    <button
                      onClick={() => handleToggleItem(item)}
                      className="mt-0.5 shrink-0 cursor-pointer text-zinc-400 hover:text-emerald-500"
                      title={
                        item.kind === 'crm_app'
                          ? 'Update stage in Internship CRM'
                          : 'Toggle complete'
                      }
                    >
                      {item.completed ? (
                        <CheckCircle2 className="w-5 h-5 text-emerald-500" />
                      ) : (
                        <Circle className="w-5 h-5" />
                      )}
                    </button>

                    <div className="min-w-0 flex-1">
                      <div
                        className={`text-[13.5px] font-semibold leading-snug break-words ${
                          item.completed
                            ? 'line-through text-zinc-400'
                            : 'text-zinc-900 dark:text-zinc-100'
                        }`}
                      >
                        {item.title}
                      </div>
                      <div className="text-[11.5px] text-zinc-500 dark:text-zinc-400 flex items-center gap-1.5 mt-1">
                        <SourceIcon
                          className="w-3 h-3 shrink-0"
                          style={{ color: item.color }}
                        />
                        <span className="truncate">{item.subtitle}</span>
                      </div>
                    </div>
                  </div>

                  <div className="flex items-center justify-between sm:justify-end gap-1.5 pl-8 sm:pl-0 shrink-0">
                    {item.timeIso ? (
                      <span className="inline-flex items-center gap-1 px-2 py-1 rounded-md bg-stone-100 dark:bg-zinc-800/90 text-[11px] font-medium text-zinc-600 dark:text-zinc-300 font-mono-num">
                        <Clock className="w-3 h-3 text-zinc-400 shrink-0" />
                        {formatDateTimeRange(item.timeIso, item.endTimeIso)}
                      </span>
                    ) : (
                      <span />
                    )}

                    {item.kind === 'event' && item.rawEvent && (
                      <div className="flex items-center gap-1">
                        <button
                          onClick={() => startEditItem(item.rawEvent!)}
                          className="p-1.5 rounded-md text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-100 hover:bg-stone-100 dark:hover:bg-zinc-800 cursor-pointer"
                          title="Edit task"
                        >
                          <Pencil className="w-3.5 h-3.5" />
                        </button>
                        <button
                          onClick={() => handleDeleteItem(item)}
                          className="p-1.5 rounded-md text-zinc-400 hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-500/10 cursor-pointer"
                          title="Delete task"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    )}
                  </div>
                </div>
              );
            })
          )}
        </div>
      </div>
    </div>
  );
}
