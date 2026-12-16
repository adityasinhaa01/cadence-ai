import { useMemo, useState, FormEvent } from 'react';
import {
  CheckSquare,
  CheckCircle2,
  Circle,
  Plus,
  Trash2,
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
  completed: boolean;
  color: string;
  rawEvent?: CalendarEventDTO;
  rawHabit?: HabitDTO;
  rawTopicId?: string;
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
  const [dateStr, setDateStr] = useState(todayStr);
  const [timeStr, setTimeStr] = useState('17:00');
  const [durationMins, setDurationMins] = useState(60);
  const [calendarId, setCalendarId] = useState('cal-personal');
  const [showAddOptions, setShowAddOptions] = useState(false);
  const [adding, setAdding] = useState(false);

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
        subtitle: `Habit Goal · Streak: ${h.streak}d · Due by ${h.warningTime || '22:00'}`,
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
          subtitle: `AI Exam Topic · Weight ${topic.weight}/5 · Exam ${plan.examDate}`,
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
    setAdding(true);
    setErrorBanner(null);
    try {
      const start = new Date(`${dateStr}T${timeStr}:00`);
      const end = new Date(start.getTime() + durationMins * 60_000);
      await api.createEvent({
        calendarId,
        title: title.trim(),
        description: 'Added via To-Do List',
        startTime: start.toISOString(),
        endTime: end.toISOString(),
        status: 'scheduled',
      });
      setTitle('');
      await onRefreshAll();
    } catch (err) {
      setErrorBanner(err instanceof Error ? err.message : 'Failed to add task');
    } finally {
      setAdding(false);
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
    <div className="flex-1 overflow-y-auto bg-white dark:bg-[#111113] p-6 sm:p-8">
      <div className="max-w-4xl mx-auto space-y-5">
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

        {/* Compact Add Task Bar (Progressive Disclosure for Duration & Calendar) */}
        <form
          onSubmit={handleAddTask}
          className="rounded-xl border border-stone-200 dark:border-zinc-800 bg-[#FAF9F7] dark:bg-zinc-900/70 p-3 space-y-2.5"
        >
          <div className="flex flex-wrap items-center gap-2">
            <input
              type="text"
              required
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="Add a task with a scheduled time…"
              className="flex-1 min-w-[200px] px-3 py-2 rounded-lg border border-stone-200 dark:border-zinc-700 bg-white dark:bg-zinc-950 text-[13px] focus:outline-none focus:border-zinc-400"
            />
            <input
              type="date"
              required
              value={dateStr}
              onChange={(e) => setDateStr(e.target.value)}
              className="px-2.5 py-2 rounded-lg border border-stone-200 dark:border-zinc-700 bg-white dark:bg-zinc-950 text-[12px] font-mono-num"
            />
            <input
              type="time"
              required
              value={timeStr}
              onChange={(e) => setTimeStr(e.target.value)}
              className="px-2.5 py-2 rounded-lg border border-stone-200 dark:border-zinc-700 bg-white dark:bg-zinc-950 text-[12px] font-mono-num"
            />
            <button
              type="button"
              onClick={() => setShowAddOptions((v) => !v)}
              className="px-2.5 py-2 rounded-lg border border-stone-200 dark:border-zinc-700 bg-white dark:bg-zinc-950 text-[12px] font-medium text-zinc-600 dark:text-zinc-300 hover:bg-stone-50 dark:hover:bg-zinc-800 cursor-pointer"
            >
              Options {showAddOptions ? '▴' : '▾'}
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
            <div className="pt-2 border-t border-stone-200/80 dark:border-zinc-800 flex flex-wrap items-center gap-3 text-[12px]">
              <label className="flex items-center gap-1.5 text-zinc-600 dark:text-zinc-400">
                <span>Duration:</span>
                <select
                  value={durationMins}
                  onChange={(e) => setDurationMins(Number(e.target.value))}
                  className="px-2 py-1 rounded-md border border-stone-200 dark:border-zinc-700 bg-white dark:bg-zinc-950 text-[12px]"
                >
                  <option value={15}>15 min</option>
                  <option value={30}>30 min</option>
                  <option value={60}>1 hour</option>
                  <option value={120}>2 hours</option>
                </select>
              </label>
              <label className="flex items-center gap-1.5 text-zinc-600 dark:text-zinc-400">
                <span>Calendar:</span>
                <select
                  value={calendarId}
                  onChange={(e) => setCalendarId(e.target.value)}
                  className="px-2 py-1 rounded-md border border-stone-200 dark:border-zinc-700 bg-white dark:bg-zinc-950 text-[12px]"
                >
                  {calendars.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                </select>
              </label>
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

              return (
                <div
                  key={item.id}
                  className={`px-4 py-3 rounded-xl border border-slate-200/80 dark:border-slate-800 bg-white dark:bg-slate-900 flex items-center justify-between gap-3 transition ${
                    item.completed ? 'opacity-60' : ''
                  }`}
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <button
                      onClick={() => handleToggleItem(item)}
                      className="shrink-0 cursor-pointer text-slate-400 hover:text-emerald-500"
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

                    <div className="min-w-0">
                      <div
                        className={`text-xs font-semibold truncate ${
                          item.completed
                            ? 'line-through text-slate-400'
                            : 'text-slate-900 dark:text-slate-100'
                        }`}
                      >
                        {item.title}
                      </div>
                      <div className="text-[11px] text-slate-500 dark:text-slate-400 flex items-center gap-1.5 truncate mt-0.5">
                        <SourceIcon
                          className="w-3 h-3 shrink-0"
                          style={{ color: item.color }}
                        />
                        <span className="truncate">{item.subtitle}</span>
                      </div>
                    </div>
                  </div>

                  <div className="flex items-center gap-2.5 shrink-0">
                    {item.timeIso && (
                      <span className="inline-flex items-center gap-1 px-2 py-1 rounded-md bg-slate-100 dark:bg-slate-800 text-[11px] font-medium text-slate-600 dark:text-slate-300">
                        <Clock className="w-3 h-3 text-slate-400" />
                        {new Date(item.timeIso).toLocaleDateString('en-US', {
                          month: 'short',
                          day: 'numeric',
                        })}{' '}
                        · {formatTimeShort(item.timeIso)}
                      </span>
                    )}

                    {item.kind === 'event' && (
                      <button
                        onClick={() => handleDeleteItem(item)}
                        className="p-1.5 rounded-md text-slate-400 hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-500/10 cursor-pointer"
                        title="Delete task"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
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
