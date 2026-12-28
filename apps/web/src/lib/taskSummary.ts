import type { CalendarEventDTO } from '@cadence/shared';
import { isSameDay } from './dateUtils';

export interface TaskSummary {
  todayTotal: number;
  todayCompleted: number;
  todayIncomplete: number;
  todayUpcoming: number;
  todayInProgress: number;
  todayExpiredIncomplete: number;
  completionPct: number;
  allOutstanding: number;
  overdue: number;
}

/**
 * Authoritative task/event completion summary.
 * - Uses ONLY persisted `event.status === 'completed'` to mark completion.
 * - Never infers completion from a passed `endTime`.
 * - Deduplicates events by `id`.
 * - Counts expired-but-incomplete items (including earlier today) as overdue/incomplete.
 */
export function computeTaskSummary(
  events: CalendarEventDTO[],
  now: Date = new Date()
): TaskSummary {
  const seenIds = new Set<string>();
  const uniqueEvents: CalendarEventDTO[] = [];
  for (const evt of events) {
    if (seenIds.has(evt.id)) continue;
    seenIds.add(evt.id);
    uniqueEvents.push(evt);
  }

  const nowMs = now.getTime();
  const todayEvents = uniqueEvents.filter((e) => {
    const startDate = new Date(e.startTime);
    return !Number.isNaN(startDate.getTime()) && isSameDay(startDate, now);
  });

  let todayCompleted = 0;
  let todayUpcoming = 0;
  let todayInProgress = 0;
  let todayExpiredIncomplete = 0;

  for (const evt of todayEvents) {
    if (evt.status === 'completed') {
      todayCompleted += 1;
      continue;
    }
    const startMs = new Date(evt.startTime).getTime();
    const endMs = new Date(evt.endTime || evt.startTime).getTime();
    if (!Number.isNaN(endMs) && endMs < nowMs) {
      todayExpiredIncomplete += 1;
    } else if (!Number.isNaN(startMs) && startMs <= nowMs) {
      todayInProgress += 1;
    } else {
      todayUpcoming += 1;
    }
  }

  const todayTotal = todayEvents.length;
  const todayIncomplete = todayTotal - todayCompleted;
  const completionPct =
    todayTotal > 0 ? Math.round((todayCompleted / todayTotal) * 100) : 0;

  const allOutstanding = uniqueEvents.filter((e) => e.status !== 'completed').length;
  const overdue = uniqueEvents.filter((e) => {
    if (e.status === 'completed') return false;
    const endMs = new Date(e.endTime || e.startTime).getTime();
    return !Number.isNaN(endMs) && endMs < nowMs;
  }).length;

  return {
    todayTotal,
    todayCompleted,
    todayIncomplete,
    todayUpcoming,
    todayInProgress,
    todayExpiredIncomplete,
    completionPct,
    allOutstanding,
    overdue,
  };
}

/**
 * Pure snap decision for the mobile navigation drawer swipe gesture.
 * Always resolves to either closed (`true`) or open (`false`) — never midway.
 */
export function shouldCloseDrawerOnRelease(params: {
  offsetX: number;
  velocityX: number;
  drawerWidth: number;
}): boolean {
  const { offsetX, velocityX, drawerWidth } = params;
  // Fast flick right (reversed swipe) always keeps drawer open.
  if (velocityX > 250) return false;
  // Fast flick left always closes drawer.
  if (velocityX < -250) return true;
  // Slow drag: close only if pulled more than 35% of the drawer width.
  const threshold = Math.max(60, drawerWidth * 0.35);
  return offsetX <= -threshold;
}
