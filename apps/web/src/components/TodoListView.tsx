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
  Search,
  ChevronDown,
  ChevronRight,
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

type DateScope = 'today' | 'upcoming' | 'overdue' | 'all' | 'completed';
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

  const [searchQuery, setSearchQuery] = useState('');
  const [collapsedGroups, setCollapsedGroups] = useState<Record<string, boolean>>({});

  const filteredItems = useMemo(() => {
    const now = new Date();
    const todayStart = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
    const weekLater = todayStart + 7 * 86400_000;
    const q = searchQuery.trim().toLowerCase();

    return unifiedItems
      .filter((item) => {
        if (dateScope === 'completed') {
          if (!item.completed) return false;
        } else if (!showCompleted && item.completed) {
          return false;
        }
        if (sourceFilter !== 'all' && item.source !== sourceFilter) return false;
        if (q && !item.title.toLowerCase().includes(q) && !item.subtitle.toLowerCase().includes(q)) {
          return false;
        }

        if (dateScope === 'today') {
          if (!item.timeIso) return true;
          return isSameDay(new Date(item.timeIso), now);
        }
        if (dateScope === 'upcoming') {
          if (!item.timeIso) return true;
          const t = new Date(item.timeIso).getTime();
          return t >= todayStart && t <= weekLater;
        }
        if (dateScope === 'overdue') {
          if (item.completed || !item.timeIso) return false;
          const endMs = new Date(item.endTimeIso || item.timeIso).getTime();
          return endMs < Date.now();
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
        if (a.timeIso && b.timeIso) return a.timeIso.localeCompare(b.timeIso);
        if (a.timeIso) return -1;
        if (b.timeIso) return 1;
        return a.title.localeCompare(b.title);
      });
  }, [unifiedItems, showCompleted, sourceFilter, dateScope, sortBy, searchQuery]);

  const groupedItems = useMemo(() => {
    const now = new Date();
    const todayKey = toLocalDateInput(now.toISOString());
    const tomorrowDate = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1);
    const tomorrowKey = toLocalDateInput(tomorrowDate.toISOString());
    const groups = new Map<string, { label: string; items: UnifiedTodoItem[] }>();

    for (const item of filteredItems) {
      let key = 'unscheduled';
      let label = 'Habits & Unscheduled';
      if (item.timeIso) {
        const dKey = toLocalDateInput(item.timeIso);
        if (dKey === todayKey) {
          key = `date:${dKey}`;
          label = `Today · ${now.toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' })}`;
        } else if (dKey === tomorrowKey) {
          key = `date:${dKey}`;
          label = `Tomorrow · ${tomorrowDate.toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' })}`;
        } else {
          key = `date:${dKey}`;
          label = new Date(item.timeIso).toLocaleDateString('en-US', {
            weekday: 'short',
            month: 'short',
            day: 'numeric',
            year: 'numeric',
          });
        }
      }
      const existing = groups.get(key);
      if (existing) existing.items.push(item);
      else groups.set(key, { label, items: [item] });
    }
    return [...groups.entries()].map(([key, v]) => ({ key, ...v }));
  }, [filteredItems]);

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
    <div className="flex-1 overflow-y-auto bg-[var(--bg-app)] p-4 sm:p-6">
      <div className="w-full max-w-6xl mx-auto space-y-4">
        {/* Clean Header */}
        <div className="flex flex-wrap items-center justify-between gap-4 pb-3 border-b border-[var(--border-subtle)]">
          <div>
            <div className="flex items-center gap-2">
              <CheckSquare
                className="w-5 h-5"
                style={{ color: 'var(--accent-color)' }}
              />
              <h1 className="text-[20px] font-semibold tracking-tight text-[var(--text-primary)]">
                To-Do List
              </h1>
              <span className="px-2 py-0.5 rounded text-[11px] font-mono-num bg-[var(--bg-elevated)] text-[var(--text-secondary)]">
                {pendingCount} pending
              </span>
            </div>
            <p className="text-[12.5px] text-[var(--text-muted)] mt-0.5">
              Synced across Calendar, Exam Planner, Coding Habits, and CRM.
            </p>
          </div>

          <button
            onClick={onOpenCalendar}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-[12.5px] font-medium border border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-secondary)] hover:bg-[var(--bg-elevated)] cursor-pointer"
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

        {/* Clean Scope Switcher + Search + Collapsible Filters */}
        <div className="space-y-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2.5">
            <div className="inline-flex flex-wrap rounded-md border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-0.5">
              {(
                [
                  { id: 'today', label: 'Today' },
                  { id: 'upcoming', label: 'Upcoming' },
                  { id: 'overdue', label: 'Overdue' },
                  { id: 'all', label: 'All Tasks' },
                  { id: 'completed', label: 'Completed' },
                ] as Array<{ id: DateScope; label: string }>
              ).map((s) => (
                <button
                  key={s.id}
                  onClick={() => setDateScope(s.id)}
                  className={`px-2.5 py-1 rounded text-[12px] font-medium cursor-pointer transition ${
                    dateScope === s.id
                      ? 'bg-[var(--bg-elevated)] text-[var(--text-primary)]'
                      : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
                  }`}
                >
                  {s.label}
                </button>
              ))}
            </div>

            <div className="flex items-center gap-2 flex-1 sm:flex-initial justify-end">
              <div className="relative flex-1 sm:w-52">
                <Search className="w-3.5 h-3.5 text-[var(--text-muted)] absolute left-2.5 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Search tasks…"
                  className="w-full pl-8 pr-2.5 py-1 rounded-md border border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[12px] text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none"
                />
              </div>

              <button
                type="button"
                onClick={() => setShowFilters((v) => !v)}
                className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-[12px] font-medium border border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-secondary)] hover:bg-[var(--bg-elevated)] cursor-pointer shrink-0"
              >
                <SlidersHorizontal className="w-3.5 h-3.5" />
                Filters {showFilters ? '▴' : '▾'}
              </button>
            </div>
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

        {/* Grouped Compact To-Do List */}
        <div className="space-y-3">
          {groupedItems.length === 0 ? (
            <div className="rounded-lg border border-dashed border-[var(--border-subtle)] bg-[var(--bg-surface)] p-8 text-center text-[13px] text-[var(--text-muted)]">
              No tasks match the current filters. Add a task above or adjust filters.
            </div>
          ) : (
            groupedItems.map((group) => {
              const isCollapsed = Boolean(collapsedGroups[group.key]);
              const doneCount = group.items.filter((i) => i.completed).length;
              return (
                <div
                  key={group.key}
                  className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] overflow-hidden"
                >
                  <button
                    type="button"
                    onClick={() =>
                      setCollapsedGroups((prev) => ({
                        ...prev,
                        [group.key]: !prev[group.key],
                      }))
                    }
                    className="w-full px-3.5 py-2 border-b border-[var(--border-subtle)] bg-[var(--bg-app)]/60 flex items-center justify-between gap-2 text-left cursor-pointer"
                  >
                    <div className="flex items-center gap-2">
                      {isCollapsed ? (
                        <ChevronRight className="w-3.5 h-3.5 text-[var(--text-muted)]" />
                      ) : (
                        <ChevronDown className="w-3.5 h-3.5 text-[var(--text-muted)]" />
                      )}
                      <span className="text-[12.5px] font-semibold text-[var(--text-primary)]">
                        {group.label}
                      </span>
                      <span className="px-1.5 py-0.5 rounded text-[11px] font-mono-num bg-[var(--bg-elevated)] text-[var(--text-muted)]">
                        {group.items.length}
                      </span>
                    </div>
                    <span className="text-[11px] font-mono-num text-[var(--text-muted)]">
                      {doneCount}/{group.items.length} done
                    </span>
                  </button>

                  {!isCollapsed && (
                    <div className="divide-y divide-[var(--border-subtle)]">
                      {group.items.map((item) => {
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
                              className="p-3.5 bg-[var(--bg-app)] space-y-2.5"
                            >
                              <div className="flex items-center justify-between gap-2">
                                <span className="text-[11px] font-semibold text-[var(--text-muted)]">
                                  Edit task
                                </span>
                                <button
                                  type="button"
                                  onClick={cancelEdit}
                                  className="p-1 rounded-md text-[var(--text-muted)] hover:text-[var(--text-primary)] cursor-pointer"
                                  title="Cancel editing"
                                >
                                  <X className="w-4 h-4" />
                                </button>
                              </div>

                              <input
                                id={`todo-edit-heading-${item.id}`}
                                aria-label="Task heading"
                                type="text"
                                required
                                value={editTitle}
                                onChange={(e) => setEditTitle(e.target.value)}
                                placeholder="Task heading…"
                                className="w-full px-3 py-1.5 rounded-md border border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[13px] font-medium"
                              />

                              <textarea
                                id={`todo-edit-details-${item.id}`}
                                aria-label="Task details"
                                rows={2}
                                value={editDescription}
                                onChange={(e) => setEditDescription(e.target.value)}
                                placeholder="Task details…"
                                className="w-full px-3 py-1.5 rounded-md border border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[12px] resize-y"
                              />

                              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                                <label className="flex flex-col gap-1 text-[11px] font-medium text-[var(--text-muted)]">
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
                                    className="px-2 py-1.5 rounded-md border border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[12px] font-mono-num"
                                  />
                                </label>
                                <label className="flex flex-col gap-1 text-[11px] font-medium text-[var(--text-muted)]">
                                  <span>Start Time</span>
                                  <input
                                    type="time"
                                    required
                                    value={editStartTime}
                                    onChange={(e) => setEditStartTime(e.target.value)}
                                    className="px-2 py-1.5 rounded-md border border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[12px] font-mono-num"
                                  />
                                </label>
                                <label className="flex flex-col gap-1 text-[11px] font-medium text-[var(--text-muted)]">
                                  <span>End Date</span>
                                  <input
                                    type="date"
                                    required
                                    min={editStartDate}
                                    value={editEndDate}
                                    onChange={(e) => setEditEndDate(e.target.value)}
                                    className="px-2 py-1.5 rounded-md border border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[12px] font-mono-num"
                                  />
                                </label>
                                <label className="flex flex-col gap-1 text-[11px] font-medium text-[var(--text-muted)]">
                                  <span>End Time</span>
                                  <input
                                    type="time"
                                    required
                                    value={editEndTime}
                                    onChange={(e) => setEditEndTime(e.target.value)}
                                    className="px-2 py-1.5 rounded-md border border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[12px] font-mono-num"
                                  />
                                </label>
                              </div>

                              <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                                <label className="flex items-center gap-1.5 text-[12px] text-[var(--text-secondary)]">
                                  <span>Calendar:</span>
                                  <select
                                    value={editCalendarId}
                                    onChange={(e) => setEditCalendarId(e.target.value)}
                                    className="px-2 py-1 rounded-md border border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[12px]"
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
                                    className="px-3 py-1 rounded-md border border-[var(--border-subtle)] text-[12px] text-[var(--text-secondary)] hover:bg-[var(--bg-elevated)] cursor-pointer"
                                  >
                                    Cancel
                                  </button>
                                  <button
                                    type="submit"
                                    disabled={savingEdit}
                                    className="px-3 py-1 rounded-md text-[12px] font-medium text-white hover:opacity-90 cursor-pointer"
                                    style={{ backgroundColor: 'var(--accent-color)' }}
                                  >
                                    {savingEdit ? 'Saving…' : 'Save'}
                                  </button>
                                </div>
                              </div>
                            </form>
                          );
                        }

                        return (
                          <div
                            key={item.id}
                            className={`px-3.5 py-2.5 flex items-center justify-between gap-3 hover:bg-[var(--bg-app)]/50 transition ${
                              item.completed ? 'opacity-60' : ''
                            }`}
                          >
                            <div className="flex items-center gap-2.5 min-w-0 flex-1">
                              <button
                                type="button"
                                onClick={() => handleToggleItem(item)}
                                className="shrink-0 cursor-pointer text-[var(--text-muted)] hover:text-emerald-500"
                                title={
                                  item.kind === 'crm_app'
                                    ? 'Update stage in Internship CRM'
                                    : 'Toggle complete'
                                }
                              >
                                {item.completed ? (
                                  <CheckCircle2 className="w-4 h-4 text-emerald-500" />
                                ) : (
                                  <Circle className="w-4 h-4" />
                                )}
                              </button>

                              <div className="min-w-0 flex-1">
                                <div
                                  className={`text-[13px] font-medium leading-snug truncate ${
                                    item.completed
                                      ? 'line-through text-[var(--text-muted)]'
                                      : 'text-[var(--text-primary)]'
                                  }`}
                                >
                                  {item.title}
                                </div>
                                <div className="text-[11px] text-[var(--text-muted)] flex items-center gap-1.5 mt-0.5 truncate">
                                  <SourceIcon
                                    className="w-3 h-3 shrink-0"
                                    style={{ color: item.color }}
                                  />
                                  <span className="truncate">{item.subtitle}</span>
                                </div>
                              </div>
                            </div>

                            <div className="flex items-center gap-2 shrink-0">
                              {item.timeIso && (
                                <span className="hidden sm:inline-flex items-center gap-1 px-2 py-0.5 rounded bg-[var(--bg-app)] border border-[var(--border-subtle)] text-[11px] font-mono-num text-[var(--text-secondary)]">
                                  <Clock className="w-3 h-3 text-[var(--text-muted)] shrink-0" />
                                  {formatDateTimeRange(item.timeIso, item.endTimeIso)}
                                </span>
                              )}

                              {item.kind === 'event' && item.rawEvent && (
                                <div className="flex items-center gap-0.5">
                                  <button
                                    type="button"
                                    onClick={() => startEditItem(item.rawEvent!)}
                                    className="p-1 rounded text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-elevated)] cursor-pointer"
                                    title="Edit task"
                                  >
                                    <Pencil className="w-3.5 h-3.5" />
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => handleDeleteItem(item)}
                                    className="p-1 rounded text-[var(--text-muted)] hover:text-rose-500 hover:bg-rose-500/10 cursor-pointer"
                                    title="Delete task"
                                  >
                                    <Trash2 className="w-3.5 h-3.5" />
                                  </button>
                                </div>
                              )}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              );
            })
          )}
        </div>
      </div>
    </div>
  );
}
