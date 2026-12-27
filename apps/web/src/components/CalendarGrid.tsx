import { useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  MOTION_DURATION,
  MOTION_EASE,
  MOTION_SPRING,
  MOTION_TAP,
  MOTION_TAP_ICON,
} from '../lib/motion';
import {
  Check,
  ChevronLeft,
  ChevronRight,
  CheckCircle2,
  Clock,
  Layers,
  Plus,
  RotateCcw,
  Trash2,
} from 'lucide-react';
import type { CalendarDTO, CalendarEventDTO } from '@cadence/shared';
import { BottomSheet, Select } from './ui';
import {
  addDays,
  formatTimeShort,
  formatWeekRange,
  getMonthGridDays,
  hexToRgba,
  isSameDay,
  startOfWeek,
} from '../lib/dateUtils';
import {
  computeHourHeightPx,
  computeSmartScrollTop,
  computeVisibleHourRange,
  formatHourShort,
  loadCalendarPreferences,
  saveCalendarPreferences,
  type CalendarDensity,
  type CalendarPreferences,
  type CalendarTimeRangeMode,
} from '../lib/calendarViewport';

export type CalendarViewMode = 'day' | 'week' | 'month' | 'pipeline';

interface CalendarGridProps {
  view: CalendarViewMode;
  onChangeView: (v: CalendarViewMode) => void;
  anchorDate: Date;
  onChangeAnchorDate: (d: Date) => void;
  events: CalendarEventDTO[];
  calendars: CalendarDTO[];
  calendarPrefs?: CalendarPreferences;
  onChangeCalendarPrefs?: (prefs: CalendarPreferences) => void;
  onClickSlot: (startIso: string) => void;
  onClickEvent: (event: CalendarEventDTO) => void;
  onToggleEventStatus: (event: CalendarEventDTO) => void;
  onResetCalendar: () => Promise<void>;
  onToggleCalendar?: (cal: CalendarDTO) => void;
  onDeleteCalendar?: (cal: CalendarDTO) => void;
  onOpenNewCalendar?: () => void;
}

interface PositionedEvent {
  event: CalendarEventDTO;
  lane: number;
  totalLanes: number;
  startMins: number;
  endMins: number;
}

function getEventMinutesForDay(
  event: CalendarEventDTO,
  day: Date
): { startMins: number; endMins: number } | null {
  const dayStartMs = new Date(
    day.getFullYear(),
    day.getMonth(),
    day.getDate(),
    0,
    0,
    0,
    0
  ).getTime();
  const dayEndMs = dayStartMs + 24 * 60 * 60 * 1000;

  const evtStartMs = new Date(event.startTime).getTime();
  const rawEndMs = new Date(event.endTime).getTime();
  const evtEndMs = Math.max(rawEndMs, evtStartMs + 30 * 60 * 1000);

  if (evtStartMs >= dayEndMs || evtEndMs <= dayStartMs) {
    return null;
  }

  const clampedStartMs = Math.max(evtStartMs, dayStartMs);
  const clampedEndMs = Math.min(evtEndMs, dayEndMs);
  const startMins = Math.floor((clampedStartMs - dayStartMs) / 60_000);
  const endMins = Math.max(
    startMins + 15,
    Math.ceil((clampedEndMs - dayStartMs) / 60_000)
  );

  return { startMins, endMins: Math.min(1440, endMins) };
}

function layoutDayEvents(
  dayEvents: CalendarEventDTO[],
  day: Date
): {
  positioned: PositionedEvent[];
  maxLanes: number;
} {
  if (dayEvents.length === 0) return { positioned: [], maxLanes: 1 };

  const items = dayEvents
    .map((event) => {
      const slice = getEventMinutesForDay(event, day);
      if (!slice) return null;
      return { event, startMins: slice.startMins, endMins: slice.endMins };
    })
    .filter((item): item is NonNullable<typeof item> => item !== null)
    .sort((a, b) => a.startMins - b.startMins || b.endMins - a.endMins);

  // Group into connected overlap clusters
  const clusters: typeof items[] = [];
  let currentCluster: typeof items = [];
  let clusterEnd = -1;

  for (const item of items) {
    if (currentCluster.length === 0 || item.startMins < clusterEnd) {
      currentCluster.push(item);
      clusterEnd = Math.max(clusterEnd, item.endMins);
    } else {
      clusters.push(currentCluster);
      currentCluster = [item];
      clusterEnd = item.endMins;
    }
  }
  if (currentCluster.length > 0) clusters.push(currentCluster);

  const positioned: PositionedEvent[] = [];
  let maxLanes = 1;

  for (const cluster of clusters) {
    const laneEnds: number[] = [];
    const assigned: { item: (typeof items)[number]; lane: number }[] = [];

    for (const item of cluster) {
      let lane = laneEnds.findIndex((end) => end <= item.startMins);
      if (lane === -1) {
        lane = laneEnds.length;
        laneEnds.push(item.endMins);
      } else {
        laneEnds[lane] = item.endMins;
      }
      assigned.push({ item, lane });
    }

    const totalLanes = Math.max(1, laneEnds.length);
    if (totalLanes > maxLanes) maxLanes = totalLanes;

    for (const { item, lane } of assigned) {
      positioned.push({
        event: item.event,
        lane,
        totalLanes,
        startMins: item.startMins,
        endMins: item.endMins,
      });
    }
  }

  return { positioned, maxLanes };
}

const START_HOUR = 0;
const END_HOUR = 23;
const HOUR_HEIGHT = 60; // px per hour
const HOURS = Array.from(
  { length: END_HOUR - START_HOUR + 1 },
  (_, i) => START_HOUR + i
);

function formatHourLabel(hour: number): string {
  if (hour === 0) return '12:00 AM';
  if (hour < 12) return `${hour}:00 AM`;
  if (hour === 12) return '12:00 PM';
  return `${hour - 12}:00 PM`;
}

export function CalendarGrid({
  view,
  onChangeView,
  anchorDate,
  onChangeAnchorDate,
  events,
  calendars,
  calendarPrefs: externalPrefs,
  onChangeCalendarPrefs,
  onClickSlot,
  onClickEvent,
  onToggleEventStatus,
  onResetCalendar,
  onToggleCalendar,
  onDeleteCalendar,
  onOpenNewCalendar,
}: CalendarGridProps) {
  const [resetting, setResetting] = useState(false);
  const [mobileCalendarsOpen, setMobileCalendarsOpen] = useState(false);
  const [internalPrefs, setInternalPrefs] = useState<CalendarPreferences>(() =>
    loadCalendarPreferences()
  );
  const prefs = externalPrefs || internalPrefs;
  const updatePrefs = (patch: Partial<CalendarPreferences>) => {
    const next = { ...prefs, ...patch };
    saveCalendarPreferences(next);
    if (onChangeCalendarPrefs) onChangeCalendarPrefs(next);
    else setInternalPrefs(next);
  };

  const [expandedNight, setExpandedNight] = useState(false);
  const [availableHeightPx, setAvailableHeightPx] = useState(620);
  const [todayClickNonce, setTodayClickNonce] = useState(0);
  const lastScrolledNavKeyRef = useRef<string>('');
  const gridScrollRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const el = gridScrollRef.current;
    if (!el || typeof ResizeObserver === 'undefined') return;
    const obs = new ResizeObserver((entries) => {
      const h = entries[0]?.contentRect.height;
      if (h && h > 100) setAvailableHeightPx(Math.floor(h - 64));
    });
    obs.observe(el);
    return () => obs.disconnect();
  }, [view]);
  const calendarMap = useMemo(() => {
    const m = new Map<string, CalendarDTO>();
    for (const c of calendars) m.set(c.id, c);
    return m;
  }, [calendars]);

  const visibleEvents = useMemo(
    () =>
      events.filter((e) => {
        const cal = calendarMap.get(e.calendarId);
        return cal ? cal.isVisible : true;
      }),
    [events, calendarMap]
  );

  const monday = useMemo(() => startOfWeek(anchorDate), [anchorDate]);
  const weekDays = useMemo(
    () => Array.from({ length: 7 }, (_, i) => addDays(monday, i)),
    [monday]
  );

  const today = new Date();
  const displayDays = useMemo(
    () => (view === 'day' ? [anchorDate] : weekDays),
    [view, anchorDate, weekDays]
  );

  const { startHour, endHour, earliestEventMins, hasCollapsedMorning } = useMemo(
    () =>
      computeVisibleHourRange({
        days: displayDays,
        events: visibleEvents,
        prefs,
        expandedNight,
      }),
    [displayDays, visibleEvents, prefs, expandedNight]
  );

  const visibleHours = useMemo(
    () => Array.from({ length: Math.max(1, endHour - startHour) }, (_, i) => startHour + i),
    [startHour, endHour]
  );

  const hourHeight = useMemo(
    () =>
      computeHourHeightPx({
        density: prefs.density,
        availableHeightPx,
        visibleHourCount: visibleHours.length,
      }),
    [prefs.density, availableHeightPx, visibleHours.length]
  );

  const nowMinutes = today.getHours() * 60 + today.getMinutes();
  const nowTop = ((nowMinutes - startHour * 60) / 60) * hourHeight;
  const showNowLine =
    nowMinutes >= startHour * 60 && nowMinutes <= endHour * 60;

  // Smart Auto-Scroll only on view/date navigation or explicit Today click (never on ordinary re-renders)
  const navKey = `${view}|${anchorDate.toISOString().slice(0, 10)}|${prefs.timeRangeMode}|${todayClickNonce}`;
  useEffect(() => {
    if (view !== 'day' && view !== 'week') return;
    if (!prefs.smartAutoScroll && todayClickNonce === 0) return;
    if (lastScrolledNavKeyRef.current === navKey) return;
    lastScrolledNavKeyRef.current = navKey;

    const el = gridScrollRef.current;
    if (!el) return;
    const targetTop = computeSmartScrollTop({
      earliestEventMins,
      activeStartHour: prefs.activeStartHour,
      activeEndHour: prefs.activeEndHour,
      startHour,
      hourHeight,
      isTodayClick: todayClickNonce > 0,
      nowMinutes,
    });
    el.scrollTop = targetTop;
  }, [
    navKey,
    view,
    prefs.smartAutoScroll,
    prefs.activeStartHour,
    prefs.activeEndHour,
    earliestEventMins,
    startHour,
    hourHeight,
    todayClickNonce,
    nowMinutes,
  ]);

  function navigate(dir: -1 | 1) {
    if (view === 'day') {
      onChangeAnchorDate(addDays(anchorDate, dir));
    } else if (view === 'month') {
      const next = new Date(anchorDate);
      next.setMonth(next.getMonth() + dir);
      onChangeAnchorDate(next);
    } else {
      onChangeAnchorDate(addDays(anchorDate, dir * 7));
    }
  }

  const headerLabel = useMemo(() => {
    if (view === 'day') {
      return anchorDate.toLocaleDateString('en-US', {
        weekday: 'short',
        month: 'short',
        day: 'numeric',
        year: 'numeric',
      });
    }
    if (view === 'month') {
      return anchorDate.toLocaleDateString('en-US', {
        month: 'long',
        year: 'numeric',
      });
    }
    return formatWeekRange(monday);
  }, [view, anchorDate, monday]);

  const mobileHeaderLabel = useMemo(() => {
    if (view === 'day') {
      return anchorDate.toLocaleDateString('en-US', {
        weekday: 'short',
        month: 'short',
        day: 'numeric',
        year: 'numeric',
      });
    }
    if (view === 'month') {
      return anchorDate.toLocaleDateString('en-US', {
        month: 'long',
        year: 'numeric',
      });
    }
    const sunday = addDays(monday, 6);
    const sameMonth = monday.getMonth() === sunday.getMonth();
    const sameYear = monday.getFullYear() === sunday.getFullYear();
    const startMonth = monday.toLocaleString('en-US', { month: 'short' });
    const endMonth = sunday.toLocaleString('en-US', { month: 'short' });
    if (sameMonth && sameYear) {
      return `${startMonth} ${monday.getDate()}–${sunday.getDate()}, ${sunday.getFullYear()}`;
    }
    if (sameYear) {
      return `${startMonth} ${monday.getDate()}–${endMonth} ${sunday.getDate()}, ${sunday.getFullYear()}`;
    }
    const y1 = String(monday.getFullYear()).slice(-2);
    const y2 = String(sunday.getFullYear()).slice(-2);
    return `${startMonth} ${monday.getDate()} '${y1}–${endMonth} ${sunday.getDate()} '${y2}`;
  }, [view, anchorDate, monday]);

  // Now line moved above with dynamic startHour/hourHeight

  return (
    <div className="flex-1 flex flex-col min-w-0 bg-[var(--bg-surface)]">
      {/* Toolbar */}
      <div className="min-h-12 py-1.5 shrink-0 px-2.5 sm:px-5 border-b border-[var(--border-subtle)] flex flex-wrap items-center justify-between gap-2 sm:gap-3">
        {/* Mobile Date-Navigation Row: [Today] [<] [Date / Date Range] [>] [Calendars Icon] */}
        <div className="flex sm:hidden w-full items-center justify-between gap-1 min-w-0">
          <motion.button
            type="button"
            whileTap={MOTION_TAP}
            onClick={() => {
              onChangeAnchorDate(new Date());
              setTodayClickNonce((n) => n + 1);
            }}
            className="shrink-0 px-2 py-1 min-h-[34px] rounded-md text-[12px] font-medium border border-[var(--border-subtle)] bg-[var(--bg-app)] text-[var(--text-primary)] hover:bg-[var(--bg-elevated)] cursor-pointer"
          >
            Today
          </motion.button>

          <div className="flex-1 min-w-0 flex items-center justify-center gap-0.5">
            <motion.button
              type="button"
              whileTap={MOTION_TAP_ICON}
              onClick={() => navigate(-1)}
              className="shrink-0 w-8 h-8 flex items-center justify-center rounded-md text-zinc-500 hover:bg-stone-100 dark:hover:bg-zinc-800 cursor-pointer"
              aria-label="Previous"
            >
              <ChevronLeft className="w-4 h-4" />
            </motion.button>

            <div className="flex-1 min-w-0 flex items-center justify-center overflow-hidden">
              <AnimatePresence mode="wait" initial={false}>
                <motion.h1
                  key={`${view}:${mobileHeaderLabel}`}
                  initial={{ opacity: 0, y: 3 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -3 }}
                  transition={{ duration: MOTION_DURATION.press, ease: MOTION_EASE.out }}
                  className="text-[13px] font-semibold tracking-tight text-zinc-900 dark:text-zinc-100 whitespace-nowrap text-center"
                >
                  {mobileHeaderLabel}
                </motion.h1>
              </AnimatePresence>
            </div>

            <motion.button
              type="button"
              whileTap={MOTION_TAP_ICON}
              onClick={() => navigate(1)}
              className="shrink-0 w-8 h-8 flex items-center justify-center rounded-md text-zinc-500 hover:bg-stone-100 dark:hover:bg-zinc-800 cursor-pointer"
              aria-label="Next"
            >
              <ChevronRight className="w-4 h-4" />
            </motion.button>
          </div>

          {onToggleCalendar && (
            <motion.button
              type="button"
              whileTap={MOTION_TAP_ICON}
              onClick={() => setMobileCalendarsOpen(true)}
              aria-label="Manage calendars"
              title="Calendars & Visibility"
              className="shrink-0 w-8 h-8 flex items-center justify-center rounded-md border border-[var(--border-subtle)] bg-[var(--bg-app)] text-[var(--text-secondary)] hover:bg-[var(--bg-elevated)] cursor-pointer"
            >
              <Layers className="w-4 h-4" />
            </motion.button>
          )}
        </div>

        {/* Desktop Date-Navigation Row (preserved unchanged) */}
        <div className="hidden sm:flex items-center gap-2.5">
          <button
            onClick={() => {
              onChangeAnchorDate(new Date());
              setTodayClickNonce((n) => n + 1);
            }}
            className="px-2.5 py-1 rounded-md text-[12px] font-medium border border-[var(--border-subtle)] bg-[var(--bg-app)] text-[var(--text-primary)] hover:bg-[var(--bg-elevated)] cursor-pointer"
          >
            Today
          </button>
          <div className="flex items-center">
            <button
              onClick={() => navigate(-1)}
              className="p-1 rounded-md text-zinc-500 hover:bg-stone-100 dark:hover:bg-zinc-800 cursor-pointer"
              aria-label="Previous"
            >
              <ChevronLeft className="w-4 h-4" />
            </button>
            <button
              onClick={() => navigate(1)}
              className="p-1 rounded-md text-zinc-500 hover:bg-stone-100 dark:hover:bg-zinc-800 cursor-pointer"
              aria-label="Next"
            >
              <ChevronRight className="w-4 h-4" />
            </button>
          </div>
          <h1 className="text-[15px] font-semibold tracking-tight text-zinc-900 dark:text-zinc-100 ml-1">
            {headerLabel}
          </h1>
        </div>

        {/* View Switcher + Smart View + Reset (symmetrical row on mobile) */}
        <div className="w-full sm:w-auto flex items-center justify-between sm:justify-end gap-2 min-w-0 max-w-full">
          <button
            onClick={async () => {
              if (resetting) return;
              if (!window.confirm('Reset and remove all activities from the calendar?')) {
                return;
              }
              setResetting(true);
              try {
                await onResetCalendar();
              } finally {
                setResetting(false);
              }
            }}
            disabled={resetting}
            className="shrink-0 inline-flex items-center gap-1 p-1.5 sm:px-2.5 sm:py-1 rounded-md text-[12px] font-medium text-zinc-500 dark:text-zinc-400 hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-500/10 dark:hover:text-rose-400 transition cursor-pointer disabled:opacity-50"
            title="Reset all calendar activities"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">
              {resetting ? 'Resetting…' : 'Reset'}
            </span>
          </button>

          {(view === 'day' || view === 'week') && (
            <>
              <Select
                label="Calendar time range"
                size="sm"
                value={prefs.timeRangeMode}
                onChange={(val) => {
                  setExpandedNight(false);
                  updatePrefs({ timeRangeMode: val as CalendarTimeRangeMode });
                }}
                options={[
                  { value: 'smart', label: 'Smart View' },
                  { value: 'active', label: 'Active Hours' },
                  { value: 'full', label: 'Full Day' },
                ]}
                className="shrink-0 w-[104px] sm:w-[116px]"
              />
              <Select
                label="Calendar density"
                size="sm"
                value={prefs.density}
                onChange={(val) =>
                  updatePrefs({ density: val as CalendarDensity })
                }
                options={[
                  { value: 'compact', label: 'Compact' },
                  { value: 'normal', label: 'Normal' },
                  { value: 'comfortable', label: 'Comfortable' },
                  { value: 'fit', label: 'Fit to Screen' },
                ]}
                className="hidden sm:block shrink-0 w-[118px]"
              />
            </>
          )}

          <div className="shrink-0 inline-flex items-center rounded-lg border border-stone-200 dark:border-zinc-800 bg-[#FAF9F7] dark:bg-zinc-900 p-0.5">
            {(['day', 'week', 'month', 'pipeline'] as CalendarViewMode[]).map(
              (v) => {
                const active = view === v;
                return (
                  <button
                    key={v}
                    onClick={() => onChangeView(v)}
                    className={`relative px-2 sm:px-2.5 py-1 rounded-md text-[11px] sm:text-[12px] font-medium capitalize transition-colors cursor-pointer whitespace-nowrap ${
                      active
                        ? 'text-zinc-900 dark:text-zinc-100'
                        : 'text-zinc-500 dark:text-zinc-400 hover:text-zinc-800 dark:hover:text-zinc-200'
                    }`}
                  >
                    {active && (
                      <motion.span
                        layoutId="calendar-view-pill"
                        transition={MOTION_SPRING.snappy}
                        className="absolute inset-0 rounded-md bg-white dark:bg-zinc-800 shadow-2xs"
                      />
                    )}
                    <span className="relative z-10">{v}</span>
                  </button>
                );
              }
            )}
          </div>
        </div>
      </div>

      {/* Week or Day Time-Grid */}
      {(view === 'week' || view === 'day') && (() => {
        const dayLayouts = displayDays.map((day) => {
          const dayEvts = visibleEvents.filter(
            (e) => getEventMinutesForDay(e, day) !== null
          );
          return { day, ...layoutDayEvents(dayEvts, day) };
        });

        const gridTemplateColumns = `64px ${dayLayouts
          .map(({ maxLanes }) =>
            view === 'day'
              ? 'minmax(0, 1fr)'
              : `minmax(${140 * maxLanes}px, ${maxLanes}fr)`
          )
          .join(' ')}`;

        return (
          <div ref={gridScrollRef} className="flex-1 overflow-auto relative">
            <div className="min-w-full w-max flex flex-col">
              {/* Day Headers (sticky top, scrolls horizontally in sync with day columns) */}
              <div
                className="grid border-b border-[var(--border-subtle)] shrink-0 sticky top-0 z-20 bg-[var(--bg-surface)]"
                style={{ gridTemplateColumns }}
              >
                <div className="sticky left-0 z-30 bg-[var(--bg-surface)] border-r border-[var(--border-subtle)]" />
                {dayLayouts.map(({ day }) => {
                  const isToday = isSameDay(day, today);
                  return (
                    <div
                      key={day.toISOString()}
                      className={`py-2 text-center border-r border-[var(--border-subtle)] last:border-r-0 ${
                        isToday ? 'bg-[var(--bg-app)]/70' : ''
                      }`}
                    >
                      <div className="text-[11px] font-medium text-[var(--text-muted)]">
                        {day.toLocaleDateString('en-US', { weekday: 'short' })}
                      </div>
                      <div
                        className={`mt-0.5 inline-flex items-center justify-center w-7 h-7 rounded-full text-sm font-semibold ${
                          isToday
                            ? 'text-white'
                            : 'text-[var(--text-primary)]'
                        }`}
                        style={isToday ? { backgroundColor: 'var(--accent-color)' } : undefined}
                      >
                        {day.getDate()}
                      </div>
                    </div>
                  );
                })}
              </div>

              {/* Inactive Nighttime Hours Banner (Collapsible) */}
              {hasCollapsedMorning && (
                <button
                  type="button"
                  onClick={() => setExpandedNight(true)}
                  className="w-full py-1.5 border-b border-[var(--border-subtle)] bg-[var(--bg-app)]/80 hover:bg-[var(--bg-elevated)] text-[11px] font-medium text-[var(--text-muted)] hover:text-[var(--text-primary)] flex items-center cursor-pointer transition"
                >
                  <span className="sticky left-0 w-[100vw] sm:w-full px-3 text-center truncate">
                    12 AM – {formatHourShort(startHour)} · Inactive hours (click to expand)
                  </span>
                </button>
              )}
              {expandedNight && prefs.timeRangeMode !== 'full' && prefs.activeStartHour > 0 && (
                <button
                  type="button"
                  onClick={() => setExpandedNight(false)}
                  className="w-full py-1 border-b border-[var(--border-subtle)] bg-[var(--bg-app)]/60 hover:bg-[var(--bg-elevated)] text-[11px] font-medium text-[var(--text-muted)] hover:text-[var(--text-primary)] flex items-center cursor-pointer transition"
                >
                  <span className="sticky left-0 w-[100vw] sm:w-full px-3 text-center truncate">
                    Collapse 12 AM – {formatHourShort(prefs.activeStartHour)} inactive hours
                  </span>
                </button>
              )}

              {/* Time Grid */}
              <div
                className="grid relative"
                style={{
                  gridTemplateColumns,
                  height: `${visibleHours.length * hourHeight}px`,
                }}
              >
                {/* Time Gutter (sticky left) */}
                <div className="sticky left-0 z-10 bg-[var(--bg-surface)] border-r border-[var(--border-subtle)] relative select-none">
                    {visibleHours.map((hr, idx) => (
                      <div
                        key={hr}
                        className="absolute right-2 text-[10px] font-medium text-zinc-400 dark:text-zinc-500 -translate-y-2"
                        style={{ top: `${idx * hourHeight}px` }}
                      >
                        {idx > 0 ? formatHourLabel(hr) : ''}
                      </div>
                    ))}
                  </div>

                  {/* Day Columns */}
                  {dayLayouts.map(({ day, positioned }) => {
                    const isToday = isSameDay(day, today);

                    return (
                      <div
                        key={day.toISOString()}
                        className="relative border-r border-stone-200/70 dark:border-zinc-800/80 last:border-r-0"
                      >
                        {/* Hour Slots */}
                        {visibleHours.map((hr, idx) => (
                          <button
                            key={hr}
                            type="button"
                            aria-label={`Schedule on ${day.toDateString()} at ${hr}:00`}
                            onClick={() => {
                              const slot = new Date(day);
                              slot.setHours(hr, 0, 0, 0);
                              onClickSlot(slot.toISOString());
                            }}
                            className="block w-full border-b border-stone-100 dark:border-zinc-800/60 hover:bg-stone-50/80 dark:hover:bg-zinc-900/50 transition-colors cursor-pointer"
                            style={{
                              height: `${hourHeight}px`,
                              top: `${idx * hourHeight}px`,
                            }}
                          />
                        ))}

                        {/* Now Line */}
                        {isToday && showNowLine && (
                          <div
                            className="absolute left-0 right-0 z-20 pointer-events-none flex items-center"
                            style={{ top: `${nowTop}px` }}
                          >
                            <span className="px-1 py-0.5 text-[9px] font-semibold rounded bg-rose-500 text-white -ml-7 mr-1 shadow-xs">
                              Now
                            </span>
                            <div className="w-1 h-3 rounded-xs bg-rose-500 -ml-0.5" />
                            <div className="flex-1 h-[1.5px] bg-rose-500" />
                          </div>
                        )}

                        {/* Events (Side-by-side when overlapping) */}
                        {positioned.map(
                          ({ event: evt, lane, totalLanes, startMins, endMins }) => {
                            const clampedStart = Math.max(
                              startMins,
                              startHour * 60
                            );
                            const topPx =
                              ((clampedStart - startHour * 60) / 60) *
                              hourHeight;
                            const heightPx = Math.max(
                              ((endMins - clampedStart) / 60) * hourHeight,
                              26
                            );

                            const cal = calendarMap.get(evt.calendarId);
                            const color = cal?.color || '#4f46e5';

                            return (
                              <button
                                key={evt.id}
                                onClick={(e) => {
                                  e.stopPropagation();
                                  onClickEvent(evt);
                                }}
                                className={`absolute z-10 rounded-md px-2 py-1 text-left flex flex-col items-start justify-start overflow-hidden border-l-[3px] hover:brightness-95 dark:hover:brightness-110 transition cursor-pointer ${
                                  evt.status === 'completed'
                                    ? 'opacity-65'
                                    : ''
                                }`}
                                style={{
                                  top: `${topPx + 1}px`,
                                  height: `${heightPx - 2}px`,
                                  left: `calc(${(lane / totalLanes) * 100}% + 3px)`,
                                  width: `calc(${100 / totalLanes}% - 6px)`,
                                  borderLeftColor: color,
                                  backgroundColor: hexToRgba(color, 0.14),
                                }}
                              >
                                <div className="w-full flex items-center justify-between gap-1">
                                  <div
                                    className="text-[10px] font-semibold leading-tight truncate"
                                    style={{ color }}
                                  >
                                    {formatTimeShort(evt.startTime)} –{' '}
                                    {formatTimeShort(evt.endTime)}
                                  </div>
                                  {evt.status === 'completed' && (
                                    <CheckCircle2 className="w-3 h-3 shrink-0 text-emerald-500" />
                                  )}
                                </div>
                                <div
                                  className={`text-[11px] font-medium text-[var(--text-primary)] leading-snug line-clamp-2 ${
                                    evt.status === 'completed' ? 'line-through' : ''
                                  }`}
                                >
                                  {evt.title}
                                </div>
                              </button>
                            );
                          }
                        )}
                      </div>
                    );
                  })}
                </div>
          </div>
        </div>
      );
    })()}

      {/* Month View */}
      {view === 'month' && (
        <div className="flex-1 flex flex-col overflow-hidden">
          <div className="grid grid-cols-7 border-b border-slate-200 dark:border-slate-800">
            {['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].map((d) => (
              <div
                key={d}
                className="py-2 text-center text-[11px] font-semibold text-slate-500 dark:text-slate-400 border-r border-slate-200/70 dark:border-slate-800/70 last:border-r-0"
              >
                {d}
              </div>
            ))}
          </div>
          <div className="flex-1 grid grid-cols-7 grid-rows-6 overflow-y-auto">
            {getMonthGridDays(anchorDate).map((day) => {
              const inMonth = day.getMonth() === anchorDate.getMonth();
              const isToday = isSameDay(day, today);
              const dayEvents = visibleEvents.filter(
                (e) => getEventMinutesForDay(e, day) !== null
              );

              return (
                <div
                  key={day.toISOString()}
                  role="button"
                  tabIndex={0}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      const slot = new Date(day);
                      slot.setHours(9, 0, 0, 0);
                      onClickSlot(slot.toISOString());
                    }
                  }}
                  onClick={() => {
                    const slot = new Date(day);
                    slot.setHours(9, 0, 0, 0);
                    onClickSlot(slot.toISOString());
                  }}
                  className={`min-h-[96px] p-1.5 border-r border-b border-slate-200/70 dark:border-slate-800/70 cursor-pointer hover:bg-slate-50/70 dark:hover:bg-slate-900/40 ${
                    inMonth ? '' : 'bg-slate-50/50 dark:bg-slate-900/20 opacity-55'
                  }`}
                >
                  <div className="flex justify-end mb-1">
                    <span
                      className={`w-6 h-6 rounded-full flex items-center justify-center text-xs font-medium ${
                        isToday
                          ? 'bg-slate-900 text-white dark:bg-slate-100 dark:text-slate-900'
                          : 'text-slate-700 dark:text-slate-300'
                      }`}
                    >
                      {day.getDate()}
                    </span>
                  </div>
                  <div className="space-y-1">
                    {dayEvents.slice(0, 3).map((evt) => {
                      const color =
                        calendarMap.get(evt.calendarId)?.color || '#4f46e5';
                      return (
                        <button
                          key={evt.id}
                          onClick={(e) => {
                            e.stopPropagation();
                            onClickEvent(evt);
                          }}
                          className="w-full text-left px-1.5 py-0.5 rounded text-[11px] font-medium truncate border-l-2 text-slate-800 dark:text-slate-100 cursor-pointer"
                          style={{
                            borderLeftColor: color,
                            backgroundColor: hexToRgba(color, 0.14),
                          }}
                        >
                          {evt.title}
                        </button>
                      );
                    })}
                    {dayEvents.length > 3 && (
                      <div className="text-[10px] text-slate-400 px-1">
                        +{dayEvents.length - 3} more
                      </div>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Pipeline View */}
      {view === 'pipeline' && (
        <div className="flex-1 overflow-x-auto p-4 bg-[#FAF9F7] dark:bg-[#111113]">
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4 h-full">
            {(
              [
                { key: 'scheduled', title: 'Scheduled / Up Next' },
                { key: 'completed', title: 'Completed' },
                { key: 'missed', title: 'Missed / Rebalance' },
              ] as const
            ).map((col) => {
              const items = visibleEvents.filter((e) =>
                col.key === 'missed'
                  ? e.status === 'missed' || e.status === 'cancelled'
                  : e.status === col.key
              );
              return (
                <div
                  key={col.key}
                  className="rounded-xl border border-stone-200 dark:border-zinc-800 bg-white dark:bg-[#161618] flex flex-col overflow-hidden"
                >
                  <div className="px-3.5 py-2.5 border-b border-stone-200 dark:border-zinc-800 flex items-center justify-between">
                    <span className="text-xs font-semibold text-zinc-800 dark:text-zinc-200">
                      {col.title}
                    </span>
                    <span className="text-[11px] font-mono-num px-1.5 py-0.5 rounded-full bg-stone-100 dark:bg-zinc-800 text-zinc-500 dark:text-zinc-400">
                      {items.length}
                    </span>
                  </div>
                  <div className="p-2.5 space-y-2 overflow-y-auto flex-1">
                    {items.length === 0 ? (
                      <p className="text-xs text-zinc-400 text-center py-6">
                        No items
                      </p>
                    ) : (
                      items.map((evt) => {
                        const cal = calendarMap.get(evt.calendarId);
                        const color = cal?.color || '#4f46e5';
                        return (
                          <div
                            key={evt.id}
                            role="button"
                            tabIndex={0}
                            onKeyDown={(e) => {
                              if (e.key === 'Enter' || e.key === ' ') {
                                e.preventDefault();
                                onClickEvent(evt);
                              }
                            }}
                            onClick={() => onClickEvent(evt)}
                            className="p-2.5 rounded-lg border border-stone-200/80 dark:border-zinc-800 hover:border-stone-300 dark:hover:border-zinc-700 bg-[#FAF9F7] dark:bg-zinc-900/70 cursor-pointer transition space-y-1.5"
                          >
                            <div className="flex items-start justify-between gap-2">
                              <span className="text-xs font-medium text-zinc-800 dark:text-zinc-100">
                                {evt.title}
                              </span>
                              <button
                                onClick={(e) => {
                                  e.stopPropagation();
                                  onToggleEventStatus(evt);
                                }}
                                className="text-zinc-400 hover:text-emerald-500 cursor-pointer shrink-0"
                                title="Toggle completed"
                              >
                                <CheckCircle2
                                  className={`w-4 h-4 ${
                                    evt.status === 'completed'
                                      ? 'text-emerald-500'
                                      : ''
                                  }`}
                                />
                              </button>
                            </div>
                            <div className="flex items-center justify-between text-[11px] text-zinc-500 dark:text-zinc-400">
                              <span className="inline-flex items-center gap-1">
                                <Clock className="w-3 h-3" />
                                {new Date(evt.startTime).toLocaleDateString(
                                  'en-US',
                                  { month: 'short', day: 'numeric' }
                                )}{' '}
                                · {formatTimeShort(evt.startTime)}
                              </span>
                              <span
                                className="px-1.5 py-0.5 rounded text-[10px] font-medium"
                                style={{
                                  color,
                                  backgroundColor: hexToRgba(color, 0.12),
                                }}
                              >
                                {cal?.name || 'Calendar'}
                              </span>
                            </div>
                          </div>
                        );
                      })
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Mobile Calendar Visibility & Management Sheet */}
      {onToggleCalendar && (
        <BottomSheet
          open={mobileCalendarsOpen}
          onClose={() => setMobileCalendarsOpen(false)}
          title="Calendars & Visibility"
        >
          <div className="space-y-2 pb-2">
            {calendars.map((cal) => {
              const isDefault =
                cal.name === 'Exam Study & Revision' ||
                cal.name === 'LeetCode & GitHub Habits' ||
                cal.name === 'Internship Deadlines & OAs' ||
                cal.name === 'Job Scraper Recommendations' ||
                cal.name === 'Personal & Tasks';
              return (
                <div
                  key={cal.id}
                  className="flex items-center gap-2 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-app)] px-3 py-2"
                >
                  <button
                    type="button"
                    onClick={() => onToggleCalendar(cal)}
                    className="flex-1 min-w-0 flex items-center gap-2.5 text-left cursor-pointer"
                  >
                    <span
                      className="w-4 h-4 rounded flex items-center justify-center shrink-0"
                      style={{
                        backgroundColor: cal.isVisible ? cal.color : 'transparent',
                        border: `1.5px solid ${cal.color}`,
                      }}
                    >
                      {cal.isVisible && <Check className="w-3 h-3 text-white stroke-[3]" />}
                    </span>
                    <span
                      className={`text-[13px] text-[var(--text-primary)] truncate ${
                        cal.isVisible ? '' : 'opacity-50 line-through'
                      }`}
                    >
                      {cal.name}
                    </span>
                  </button>
                  {!isDefault && onDeleteCalendar && (
                    <button
                      type="button"
                      onClick={() => onDeleteCalendar(cal)}
                      className="p-1.5 rounded text-[var(--text-muted)] hover:text-rose-500 cursor-pointer"
                      aria-label={`Delete calendar ${cal.name}`}
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  )}
                </div>
              );
            })}

            {onOpenNewCalendar && (
              <button
                type="button"
                onClick={() => {
                  setMobileCalendarsOpen(false);
                  onOpenNewCalendar();
                }}
                className="w-full min-h-[44px] mt-1 px-3 py-2 rounded-lg border border-dashed border-[var(--border-subtle)] text-[13px] font-medium text-[var(--text-primary)] hover:bg-[var(--bg-elevated)] inline-flex items-center justify-center gap-1.5 cursor-pointer"
              >
                <Plus className="w-4 h-4" />
                Add New Calendar
              </button>
            )}
          </div>
        </BottomSheet>
      )}
    </div>
  );
}
