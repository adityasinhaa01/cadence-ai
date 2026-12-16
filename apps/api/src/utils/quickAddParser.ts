import type { SourceModule } from '@cadence/shared';

export interface ParsedQuickAdd {
  title: string;
  startTime: string;
  endTime: string;
  calendarId: string;
  sourceModule: SourceModule;
}

/**
 * Lightweight local NLP-style parser for Milestone 1.
 * Extracts relative day ("today", "tomorrow"), time of day ("morning", "evening", "5pm", "14:30"),
 * duration ("2 hrs", "30 mins"), and infers the target calendar.
 * Will be upgraded to Gemini 3.5 Flash-Lite in Milestone 2.
 */
export function parseQuickAddText(text: string, referenceIso?: string): ParsedQuickAdd {
  const lower = text.toLowerCase();
  const base = referenceIso ? new Date(referenceIso) : new Date();
  const target = new Date(base);

  // Day offset
  if (/\btomorrow\b/.test(lower)) {
    target.setDate(target.getDate() + 1);
  }

  // Duration in minutes (default 60)
  let durationMins = 60;
  const hrMatch = lower.match(/(\d+(?:\.\d+)?)\s*(?:hr|hrs|hour|hours)\b/);
  const minMatch = lower.match(/(\d+)\s*(?:min|mins|minute|minutes)\b/);
  if (hrMatch) {
    durationMins = Math.round(parseFloat(hrMatch[1]) * 60);
  } else if (minMatch) {
    durationMins = parseInt(minMatch[1], 10);
  }

  // Time of day
  let hour = 10;
  let minute = 0;
  const explicitTime = lower.match(/\b(\d{1,2})(?::(\d{2}))?\s*(am|pm)\b/);
  const militaryTime = lower.match(/\b([01]?\d|2[0-3]):([0-5]\d)\b/);

  if (explicitTime) {
    let h = parseInt(explicitTime[1], 10);
    const m = explicitTime[2] ? parseInt(explicitTime[2], 10) : 0;
    const meridiem = explicitTime[3];
    if (meridiem === 'pm' && h < 12) h += 12;
    if (meridiem === 'am' && h === 12) h = 0;
    hour = h;
    minute = m;
  } else if (militaryTime) {
    hour = parseInt(militaryTime[1], 10);
    minute = parseInt(militaryTime[2], 10);
  } else if (/\bmorning\b/.test(lower)) {
    hour = 9;
  } else if (/\bafternoon\b/.test(lower)) {
    hour = 14;
  } else if (/\bevening\b/.test(lower)) {
    hour = 18;
  } else if (/\bnight\b/.test(lower)) {
    hour = 20;
  } else {
    // Default to next rounded hour if scheduling for today
    if (!/\btomorrow\b/.test(lower)) {
      const nextHour = base.getHours() + 1;
      hour = Math.min(Math.max(nextHour, 8), 21);
    }
  }

  target.setHours(hour, minute, 0, 0);
  const end = new Date(target.getTime() + durationMins * 60_000);

  // Infer calendar & source module
  let calendarId = 'cal-personal';
  let sourceModule: SourceModule = 'calendar';

  if (/\b(study|exam|revision|os|dbms|cn|syllabus|lecture)\b/.test(lower)) {
    calendarId = 'cal-exam';
    sourceModule = 'exam_planner';
  } else if (/\b(leetcode|github|commit|dsa|coding|problem|problems|pr)\b/.test(lower)) {
    calendarId = 'cal-habit';
    sourceModule = 'habit_alarm';
  } else if (/\b(oa|interview|intern|internship|round|hr|placement)\b/.test(lower)) {
    calendarId = 'cal-internship';
    sourceModule = 'crm';
  } else if (/\b(apply|scraper|job|role)\b/.test(lower)) {
    calendarId = 'cal-scraper';
    sourceModule = 'scraper';
  }

  return {
    title: text.trim(),
    startTime: target.toISOString(),
    endTime: end.toISOString(),
    calendarId,
    sourceModule,
  };
}
