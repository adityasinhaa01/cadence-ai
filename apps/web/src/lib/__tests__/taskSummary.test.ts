import { describe, expect, it } from 'vitest';
import type { CalendarEventDTO } from '@cadence/shared';
import { computeTaskSummary, shouldCloseDrawerOnRelease } from '../taskSummary';

function makeEvent(overrides: Partial<CalendarEventDTO>): CalendarEventDTO {
  return {
    id: overrides.id || 'evt-1',
    calendarId: 'cal-1',
    title: 'Test Task',
    description: '',
    startTime: '2026-12-28T08:00:00',
    endTime: '2026-12-28T09:00:00',
    allDay: false,
    status: 'scheduled',
    sourceModule: 'calendar',
    metadataJson: null,
    createdAt: '2026-12-28T00:00:00Z',
    updatedAt: '2026-12-28T00:00:00Z',
    ...overrides,
  };
}

describe('computeTaskSummary (Today Task Completion Counter)', () => {
  const now = new Date('2026-12-28T11:30:00');

  it('never counts an expired incomplete task as completed', () => {
    const events = [
      makeEvent({
        id: 'expired-incomplete',
        startTime: '2026-12-28T08:00:00',
        endTime: '2026-12-28T09:00:00',
        status: 'scheduled',
      }),
    ];
    const s = computeTaskSummary(events, now);
    expect(s.todayTotal).toBe(1);
    expect(s.todayCompleted).toBe(0);
    expect(s.todayIncomplete).toBe(1);
    expect(s.todayExpiredIncomplete).toBe(1);
    expect(s.overdue).toBe(1);
    expect(s.completionPct).toBe(0);
  });

  it('distinguishes completed, in-progress, upcoming, and overdue tasks', () => {
    const events = [
      makeEvent({
        id: 'done-1',
        startTime: '2026-12-28T06:00:00',
        endTime: '2026-12-28T07:00:00',
        status: 'completed',
      }),
      makeEvent({
        id: 'active-1',
        startTime: '2026-12-28T11:00:00',
        endTime: '2026-12-28T12:30:00',
        status: 'scheduled',
      }),
      makeEvent({
        id: 'future-1',
        startTime: '2026-12-28T15:00:00',
        endTime: '2026-12-28T16:00:00',
        status: 'scheduled',
      }),
      makeEvent({
        id: 'yesterday-overdue',
        startTime: '2026-12-27T18:00:00',
        endTime: '2026-12-27T19:00:00',
        status: 'scheduled',
      }),
    ];
    const s = computeTaskSummary(events, now);
    expect(s.todayTotal).toBe(3);
    expect(s.todayCompleted).toBe(1);
    expect(s.todayInProgress).toBe(1);
    expect(s.todayUpcoming).toBe(1);
    expect(s.todayIncomplete).toBe(2);
    expect(s.allOutstanding).toBe(3);
    expect(s.overdue).toBe(1);
    expect(s.completionPct).toBe(33);
  });

  it('updates immediately when a task is reopened and deduplicates duplicate IDs', () => {
    const evt = makeEvent({ id: 'reopened', status: 'scheduled' });
    const s = computeTaskSummary([evt, evt], now);
    expect(s.todayTotal).toBe(1);
    expect(s.todayCompleted).toBe(0);
    expect(s.allOutstanding).toBe(1);
  });
});

describe('shouldCloseDrawerOnRelease (Swipe Snap Thresholds)', () => {
  it('handles slow, fast, partial, and reversed swipes deterministically', () => {
    // Slow partial swipe (<35%) snaps back open
    expect(shouldCloseDrawerOnRelease({ offsetX: -60, velocityX: -40, drawerWidth: 320 })).toBe(false);
    // Slow deep swipe (>=35%) snaps closed
    expect(shouldCloseDrawerOnRelease({ offsetX: -140, velocityX: -40, drawerWidth: 320 })).toBe(true);
    // Fast flick left always closes even on small offset
    expect(shouldCloseDrawerOnRelease({ offsetX: -30, velocityX: -500, drawerWidth: 320 })).toBe(true);
    // Fast flick right (reversed swipe) always keeps open
    expect(shouldCloseDrawerOnRelease({ offsetX: -180, velocityX: 400, drawerWidth: 320 })).toBe(false);
  });
});
