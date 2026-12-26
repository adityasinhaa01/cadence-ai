import { describe, expect, it } from 'vitest';
import type { CalendarEventDTO } from '@cadence/shared';
import {
  computeHourHeightPx,
  computeSmartScrollTop,
  computeVisibleHourRange,
  DEFAULT_CALENDAR_PREFERENCES,
  getEventMinutesForDaySlice,
} from '../calendarViewport';

function makeEvent(id: string, startIso: string, endIso: string): CalendarEventDTO {
  return {
    id,
    calendarId: 'cal-1',
    title: `Event ${id}`,
    description: '',
    startTime: startIso,
    endTime: endIso,
    allDay: false,
    status: 'scheduled',
    sourceModule: 'calendar',
    metadataJson: '{}',
    createdAt: startIso,
    updatedAt: startIso,
  };
}

describe('Smart Calendar Viewport & Active Hours', () => {
  const day = new Date(2026, 11, 27, 0, 0, 0, 0); // Dec 27 local

  it('collapses 12 AM - 6 AM when first event starts at 6 AM', () => {
    const start6 = new Date(2026, 11, 27, 6, 0, 0, 0).toISOString();
    const end8 = new Date(2026, 11, 27, 8, 0, 0, 0).toISOString();
    const res = computeVisibleHourRange({
      days: [day],
      events: [makeEvent('e6', start6, end8)],
      prefs: DEFAULT_CALENDAR_PREFERENCES,
      expandedNight: false,
    });
    expect(res.startHour).toBe(6);
    expect(res.hasCollapsedMorning).toBe(true);
    expect(res.earliestEventMins).toBe(360);
  });

  it('automatically expands visible range when an event starts at 4 AM', () => {
    const start4 = new Date(2026, 11, 27, 4, 0, 0, 0).toISOString();
    const end6 = new Date(2026, 11, 27, 6, 0, 0, 0).toISOString();
    const res = computeVisibleHourRange({
      days: [day],
      events: [makeEvent('e4', start4, end6)],
      prefs: DEFAULT_CALENDAR_PREFERENCES,
      expandedNight: false,
    });
    expect(res.startHour).toBe(4);
    expect(res.earliestEventMins).toBe(240);

    const scrollTop = computeSmartScrollTop({
      earliestEventMins: res.earliestEventMins,
      activeStartHour: 6,
      activeEndHour: 24,
      startHour: res.startHour,
      hourHeight: 48,
    });
    // 4:00 AM -> 30 min buffer -> 3:30 AM clamped to startHour (4:00 AM) => 0px; if full day (startHour=0), 3.5 * 48 = 168px
    expect(scrollTop).toBe(0);
    expect(
      computeSmartScrollTop({
        earliestEventMins: 240,
        activeStartHour: 6,
        activeEndHour: 24,
        startHour: 0,
        hourHeight: 48,
      })
    ).toBe(168);
  });

  it('handles overnight and midnight-ending events across adjacent days', () => {
    const start22 = new Date(2026, 11, 27, 22, 0, 0, 0).toISOString();
    const end02Next = new Date(2026, 11, 28, 2, 0, 0, 0).toISOString();
    const evt = makeEvent('overnight', start22, end02Next);

    const sliceDay1 = getEventMinutesForDaySlice(evt, new Date(2026, 11, 27));
    const sliceDay2 = getEventMinutesForDaySlice(evt, new Date(2026, 11, 28));

    expect(sliceDay1).toEqual({ startMins: 22 * 60, endMins: 1440 });
    expect(sliceDay2).toEqual({ startMins: 0, endMins: 120 });

    // On Day 2, overnight continuation at 00:00 expands startHour to 0 automatically
    const rangeDay2 = computeVisibleHourRange({
      days: [new Date(2026, 11, 28)],
      events: [evt],
      prefs: DEFAULT_CALENDAR_PREFERENCES,
      expandedNight: false,
    });
    expect(rangeDay2.startHour).toBe(0);
  });

  it('respects Full Day mode and manual night expansion', () => {
    const full = computeVisibleHourRange({
      days: [day],
      events: [],
      prefs: { ...DEFAULT_CALENDAR_PREFERENCES, timeRangeMode: 'full' },
      expandedNight: false,
    });
    expect(full.startHour).toBe(0);
    expect(full.endHour).toBe(24);
    expect(full.hasCollapsedMorning).toBe(false);

    const expanded = computeVisibleHourRange({
      days: [day],
      events: [],
      prefs: DEFAULT_CALENDAR_PREFERENCES,
      expandedNight: true,
    });
    expect(expanded.startHour).toBe(0);
  });

  it('computes exact density heights including Fit to Screen minimum readability floor', () => {
    expect(computeHourHeightPx({ density: 'compact', availableHeightPx: 600, visibleHourCount: 18 })).toBe(36);
    expect(computeHourHeightPx({ density: 'normal', availableHeightPx: 600, visibleHourCount: 18 })).toBe(48);
    expect(computeHourHeightPx({ density: 'comfortable', availableHeightPx: 600, visibleHourCount: 18 })).toBe(64);
    expect(computeHourHeightPx({ density: 'fit', availableHeightPx: 720, visibleHourCount: 18 })).toBe(40);
    expect(computeHourHeightPx({ density: 'fit', availableHeightPx: 300, visibleHourCount: 24 })).toBe(30);
  });

  it('scrolls near current time on Today click when inside active hours', () => {
    const top = computeSmartScrollTop({
      earliestEventMins: 540,
      activeStartHour: 6,
      activeEndHour: 24,
      startHour: 6,
      hourHeight: 48,
      isTodayClick: true,
      nowMinutes: 14 * 60, // 2 PM
    });
    // 14:00 - 60m = 13:00 => (13 - 6) * 48 = 336px
    expect(top).toBe(336);
  });
});
