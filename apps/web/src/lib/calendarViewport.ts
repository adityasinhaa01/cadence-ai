import type { CalendarEventDTO } from '@cadence/shared';

export type CalendarDensity = 'compact' | 'normal' | 'comfortable' | 'fit';
export type CalendarTimeRangeMode = 'smart' | 'active' | 'full';

export interface CalendarPreferences {
  activeStartHour: number; // 0..23
  activeEndHour: number; // 1..24
  smartAutoScroll: boolean;
  collapseInactiveHours: boolean;
  density: CalendarDensity;
  timeRangeMode: CalendarTimeRangeMode;
}

export const DEFAULT_CALENDAR_PREFERENCES: CalendarPreferences = {
  activeStartHour: 6,
  activeEndHour: 24,
  smartAutoScroll: true,
  collapseInactiveHours: true,
  density: 'normal',
  timeRangeMode: 'smart',
};

const STORAGE_KEY = 'cadence_calendar_prefs';

export function loadCalendarPreferences(): CalendarPreferences {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return { ...DEFAULT_CALENDAR_PREFERENCES };
    const parsed = JSON.parse(raw) as Partial<CalendarPreferences>;
    return {
      ...DEFAULT_CALENDAR_PREFERENCES,
      ...parsed,
      activeStartHour: Math.max(0, Math.min(22, Number(parsed.activeStartHour ?? 6))),
      activeEndHour: Math.max(1, Math.min(24, Number(parsed.activeEndHour ?? 24))),
    };
  } catch {
    return { ...DEFAULT_CALENDAR_PREFERENCES };
  }
}

export function saveCalendarPreferences(prefs: CalendarPreferences): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(prefs));
  } catch {
    // ignore storage errors
  }
}

export function getEventMinutesForDaySlice(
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

export function formatHourShort(hour24: number): string {
  const h = ((hour24 % 24) + 24) % 24;
  if (h === 0) return '12 AM';
  if (h < 12) return `${h} AM`;
  if (h === 12) return '12 PM';
  return `${h - 12} PM`;
}

export function computeVisibleHourRange(params: {
  days: Date[];
  events: CalendarEventDTO[];
  prefs: CalendarPreferences;
  expandedNight: boolean;
}): {
  startHour: number;
  endHour: number;
  earliestEventMins: number | null;
  latestEventMins: number | null;
  hasCollapsedMorning: boolean;
} {
  const { days, events, prefs, expandedNight } = params;

  let earliestEventMins: number | null = null;
  let latestEventMins: number | null = null;

  for (const day of days) {
    for (const evt of events) {
      const slice = getEventMinutesForDaySlice(evt, day);
      if (!slice) continue;
      if (earliestEventMins === null || slice.startMins < earliestEventMins) {
        earliestEventMins = slice.startMins;
      }
      if (latestEventMins === null || slice.endMins > latestEventMins) {
        latestEventMins = slice.endMins;
      }
    }
  }

  if (
    prefs.timeRangeMode === 'full' ||
    !prefs.collapseInactiveHours ||
    expandedNight
  ) {
    return {
      startHour: 0,
      endHour: 24,
      earliestEventMins,
      latestEventMins,
      hasCollapsedMorning: false,
    };
  }

  let startHour = prefs.activeStartHour;
  let endHour = Math.max(startHour + 1, prefs.activeEndHour);

  if (earliestEventMins !== null) {
    const earliestHr = Math.floor(earliestEventMins / 60);
    if (earliestHr < startHour) {
      startHour = earliestHr;
    }
  }
  if (latestEventMins !== null) {
    const latestHr = Math.min(24, Math.ceil(latestEventMins / 60));
    if (latestHr > endHour) {
      endHour = latestHr;
    }
  }

  return {
    startHour,
    endHour,
    earliestEventMins,
    latestEventMins,
    hasCollapsedMorning: startHour > 0,
  };
}

export function computeHourHeightPx(params: {
  density: CalendarDensity;
  availableHeightPx: number;
  visibleHourCount: number;
}): number {
  switch (params.density) {
    case 'compact':
      return 36;
    case 'comfortable':
      return 64;
    case 'fit': {
      const count = Math.max(1, params.visibleHourCount);
      const raw = Math.floor(params.availableHeightPx / count);
      return Math.max(30, Math.min(72, raw));
    }
    case 'normal':
    default:
      return 48;
  }
}

export function computeSmartScrollTop(params: {
  earliestEventMins: number | null;
  activeStartHour: number;
  activeEndHour: number;
  startHour: number;
  hourHeight: number;
  isTodayClick?: boolean;
  nowMinutes?: number;
}): number {
  const {
    earliestEventMins,
    activeStartHour,
    activeEndHour,
    startHour,
    hourHeight,
    isTodayClick,
    nowMinutes,
  } = params;

  let targetMins: number;
  if (
    isTodayClick &&
    typeof nowMinutes === 'number' &&
    nowMinutes >= activeStartHour * 60 &&
    nowMinutes < activeEndHour * 60
  ) {
    targetMins = Math.max(startHour * 60, nowMinutes - 60);
  } else if (earliestEventMins !== null) {
    targetMins = Math.max(startHour * 60, earliestEventMins - 30);
  } else {
    targetMins = Math.max(startHour * 60, activeStartHour * 60);
  }

  return Math.max(0, ((targetMins - startHour * 60) / 60) * hourHeight);
}
