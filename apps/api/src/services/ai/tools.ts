import crypto from 'node:crypto';
import { and, asc, desc, eq } from 'drizzle-orm';
import { z } from 'zod';
import type {
  AiActionCardDTO,
  AiPendingConfirmationDTO,
  ApplicationStage,
  CalendarEventDTO,
} from '@cadence/shared';
import { db } from '../../db/index.js';
import {
  applications,
  calendars,
  events,
  examPlans,
  examTopics,
  habits,
  scrapedJobs,
} from '../../db/schema.js';
import { getUserSettingsMap, resolveUserCalendarId, upsertUserSettings } from '../auth.js';
import { parseQuickAddBatchWithGemini } from '../gemini.js';
import {
  fetchGitHubAnalytics,
  fetchLeetCodeAnalytics,
  runHabitVerificationAndAlarmCheck,
} from '../verifiers.js';
import { queryUserJobs, startJobDiscoveryScan } from '../jobs/pipeline.js';
import type { AiToolDeclaration } from './provider.js';

export interface ToolExecutionContext {
  userId: string;
  userEmail: string;
  userName: string;
  timezone: string;
}

export interface ToolResult {
  ok: boolean;
  summary: string;
  data: Record<string, unknown>;
  cards?: AiActionCardDTO[];
  pendingConfirmation?: AiPendingConfirmationDTO;
  mutatedModules?: string[];
}

export interface RegisteredTool {
  declaration: AiToolDeclaration;
  statusLabel: string;
  readOnly?: boolean;
  execute: (args: Record<string, unknown>, ctx: ToolExecutionContext) => Promise<ToolResult>;
}

function getLocalDateKey(date: Date, timezone: string): string {
  try {
    const parts = new Intl.DateTimeFormat('en-CA', {
      timeZone: timezone,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).formatToParts(date);
    const y = parts.find((p) => p.type === 'year')?.value;
    const m = parts.find((p) => p.type === 'month')?.value;
    const d = parts.find((p) => p.type === 'day')?.value;
    if (y && m && d) return `${y}-${m}-${d}`;
  } catch {
    // fallback to UTC
  }
  return date.toISOString().slice(0, 10);
}

function zonedDateTimeToUtcMs(dateStr: string, hour: number, minute: number, timezone: string): number {
  const approxUtc = Date.UTC(
    Number(dateStr.slice(0, 4)),
    Number(dateStr.slice(5, 7)) - 1,
    Number(dateStr.slice(8, 10)),
    hour,
    minute,
    0,
  );
  try {
    const fmt = new Intl.DateTimeFormat('en-US', {
      timeZone: timezone,
      hour12: false,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
    });
    const parts = fmt.formatToParts(new Date(approxUtc));
    const get = (t: string) => Number(parts.find((p) => p.type === t)?.value || 0);
    const asUtc = Date.UTC(get('year'), get('month') - 1, get('day'), get('hour') % 24, get('minute'), get('second'));
    const offsetMs = asUtc - approxUtc;
    return approxUtc - offsetMs;
  } catch {
    return approxUtc;
  }
}

export function sanitizeUntrustedData(raw: string, maxLen = 4000): string {
  const cleaned = String(raw || '')
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, ' ')
    .replace(/\[(UNTRUSTED_DATA_START|UNTRUSTED_DATA_END)\]/gi, '')
    .slice(0, maxLen);
  return `[UNTRUSTED_DATA_START]\n${cleaned}\n[UNTRUSTED_DATA_END]`;
}

function detectConflicts(evts: CalendarEventDTO[]): Array<{
  a: string;
  b: string;
  startTime: string;
}> {
  const sorted = [...evts]
    .filter((e) => e.status !== 'completed')
    .sort((x, y) => x.startTime.localeCompare(y.startTime));
  const conflicts: Array<{ a: string; b: string; startTime: string }> = [];
  for (let i = 0; i < sorted.length - 1; i++) {
    const cur = sorted[i];
    const next = sorted[i + 1];
    if (new Date(next.startTime).getTime() < new Date(cur.endTime).getTime()) {
      conflicts.push({ a: cur.title, b: next.title, startTime: next.startTime });
    }
  }
  return conflicts;
}

function computeFreeSlotsForDay(
  dayIsoDate: string,
  dayEvents: CalendarEventDTO[],
  minMinutes: number,
  timezone = 'Asia/Kolkata'
): Array<{ startTime: string; endTime: string; durationMinutes: number }> {
  const dayStart = zonedDateTimeToUtcMs(dayIsoDate, 6, 0, timezone);
  const dayEnd = zonedDateTimeToUtcMs(dayIsoDate, 23, 0, timezone);
  const busy = dayEvents
    .map((e) => ({
      start: Math.max(dayStart, new Date(e.startTime).getTime()),
      end: Math.min(dayEnd, new Date(e.endTime).getTime()),
    }))
    .filter((b) => b.end > b.start)
    .sort((a, b) => a.start - b.start);

  const merged: Array<{ start: number; end: number }> = [];
  for (const b of busy) {
    const last = merged[merged.length - 1];
    if (!last || b.start > last.end) {
      merged.push({ ...b });
    } else {
      last.end = Math.max(last.end, b.end);
    }
  }

  const free: Array<{ startTime: string; endTime: string; durationMinutes: number }> = [];
  let cursor = dayStart;
  for (const b of merged) {
    const gapMins = Math.floor((b.start - cursor) / 60_000);
    if (gapMins >= minMinutes) {
      free.push({
        startTime: new Date(cursor).toISOString(),
        endTime: new Date(b.start).toISOString(),
        durationMinutes: gapMins,
      });
    }
    cursor = Math.max(cursor, b.end);
  }
  const tailMins = Math.floor((dayEnd - cursor) / 60_000);
  if (tailMins >= minMinutes) {
    free.push({
      startTime: new Date(cursor).toISOString(),
      endTime: new Date(dayEnd).toISOString(),
      durationMinutes: tailMins,
    });
  }
  return free;
}

export const CADENCE_TOOLS: RegisteredTool[] = [
  {
    declaration: {
      name: 'get_calendar_events',
      description:
        'Retrieve calendar events for a date range, calculate scheduled hours by subject/calendar, and detect conflicts.',
      parameters: {
        type: 'object',
        properties: {
          startDate: { type: 'string', description: 'Optional ISO start date (YYYY-MM-DD or ISO timestamp)' },
          endDate: { type: 'string', description: 'Optional ISO end date (YYYY-MM-DD or ISO timestamp)' },
          query: { type: 'string', description: 'Optional subject or keyword filter' },
        },
      },
    },
    statusLabel: 'Checking your calendar...',
    readOnly: true,
    execute: async (args, ctx) => {
      const schema = z.object({
        startDate: z.string().optional(),
        endDate: z.string().optional(),
        query: z.string().optional(),
      });
      const parsed = schema.parse(args);
      const [allEvents, userCals] = await Promise.all([
        db.select().from(events).where(eq(events.userId, ctx.userId)).orderBy(asc(events.startTime)),
        db.select().from(calendars).where(eq(calendars.userId, ctx.userId)),
      ]);
      const calMap = new Map(userCals.map((c) => [c.id, c]));

      const startMs = parsed.startDate ? new Date(parsed.startDate).getTime() : 0;
      const endMs = parsed.endDate
        ? new Date(
            parsed.endDate.length === 10 ? `${parsed.endDate}T23:59:59.999Z` : parsed.endDate
          ).getTime()
        : Number.MAX_SAFE_INTEGER;
      const q = (parsed.query || '').trim().toLowerCase();

      const filtered = allEvents.filter((e) => {
        const s = new Date(e.startTime).getTime();
        const en = new Date(e.endTime).getTime();
        if (en < startMs || s > endMs) return false;
        if (q) {
          const calName = calMap.get(e.calendarId)?.name || '';
          return (
            e.title.toLowerCase().includes(q) ||
            (e.description || '').toLowerCase().includes(q) ||
            calName.toLowerCase().includes(q)
          );
        }
        return true;
      });

      let totalMinutes = 0;
      const hoursByCalendar: Record<string, number> = {};
      for (const e of filtered) {
        const mins = Math.max(0, Math.round((new Date(e.endTime).getTime() - new Date(e.startTime).getTime()) / 60_000));
        totalMinutes += mins;
        const calName = calMap.get(e.calendarId)?.name || 'Calendar';
        hoursByCalendar[calName] = Number(((hoursByCalendar[calName] || 0) + mins / 60).toFixed(2));
      }

      const conflicts = detectConflicts(filtered as unknown as CalendarEventDTO[]);
      const card: AiActionCardDTO = {
        id: `card-${crypto.randomUUID().slice(0, 8)}`,
        type: 'calendar_events',
        title: `Schedule (${filtered.length} events · ${(totalMinutes / 60).toFixed(1)}h)`,
        subtitle: conflicts.length > 0 ? `${conflicts.length} conflict(s) detected` : 'No conflicts',
        items: filtered.slice(0, 12).map((e) => ({
          id: e.id,
          title: e.title,
          startTime: e.startTime,
          endTime: e.endTime,
          status: e.status,
          calendar: calMap.get(e.calendarId)?.name || 'Calendar',
          color: calMap.get(e.calendarId)?.color || '#4f46e5',
        })),
        action: { label: 'Open Calendar', module: 'calendar' },
      };

      return {
        ok: true,
        summary: `Found ${filtered.length} calendar event(s) totaling ${(totalMinutes / 60).toFixed(1)} hours.`,
        data: {
          count: filtered.length,
          returnedCount: Math.min(filtered.length, 40),
          truncated: filtered.length > 40,
          totalHours: Number((totalMinutes / 60).toFixed(2)),
          hoursByCalendar,
          conflicts,
          events: filtered.slice(0, 40).map((e) => ({
            ...e,
            description: e.description ? sanitizeUntrustedData(e.description, 500) : '',
          })),
        },
        cards: filtered.length > 0 ? [card] : [],
      };
    },
  },

  {
    declaration: {
      name: 'find_free_time_slots',
      description: 'Find free time slots of at least minMinutes on a given date (YYYY-MM-DD).',
      parameters: {
        type: 'object',
        properties: {
          date: { type: 'string', description: 'Target date YYYY-MM-DD' },
          minMinutes: { type: 'number', description: 'Minimum slot duration in minutes (default 60)' },
        },
        required: ['date'],
      },
    },
    statusLabel: 'Finding free time slots...',
    readOnly: true,
    execute: async (args, ctx) => {
      const schema = z.object({
        date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
        minMinutes: z.number().min(15).max(480).default(60),
      });
      const { date, minMinutes } = schema.parse(args);
      const allEvents = await db
        .select()
        .from(events)
        .where(eq(events.userId, ctx.userId));
      const dayStart = zonedDateTimeToUtcMs(date, 0, 0, ctx.timezone);
      const dayEnd = zonedDateTimeToUtcMs(date, 23, 59, ctx.timezone) + 59_999;
      const overlapping = allEvents.filter(
        (e) => new Date(e.endTime).getTime() > dayStart && new Date(e.startTime).getTime() < dayEnd
      );
      const slots = computeFreeSlotsForDay(
        date,
        overlapping as unknown as CalendarEventDTO[],
        minMinutes,
        ctx.timezone
      );
      return {
        ok: true,
        summary: `Found ${slots.length} free slot(s) of >= ${minMinutes}m on ${date}.`,
        data: { date, minMinutes, freeSlots: slots },
      };
    },
  },

  {
    declaration: {
      name: 'create_calendar_events',
      description:
        'Create one or more calendar events (supports natural-language schedule text OR structured event list).',
      parameters: {
        type: 'object',
        properties: {
          naturalLanguageText: {
            type: 'string',
            description: 'Optional natural-language event or multi-day schedule text to parse and create',
          },
          events: {
            type: 'array',
            items: { type: 'string' },
            description:
              'Optional array of JSON strings: {"title":"...","startTime":"ISO","endTime":"ISO","description":"..."}',
          },
        },
      },
    },
    statusLabel: 'Creating calendar events...',
    execute: async (args, ctx) => {
      const nl = typeof args.naturalLanguageText === 'string' ? args.naturalLanguageText.trim() : '';
      const rawArr = Array.isArray(args.events) ? args.events : [];

      const created: Array<Record<string, unknown>> = [];
      const skippedErrors: string[] = [];
      const now = new Date().toISOString();
      const existingEvents = await db.select().from(events).where(eq(events.userId, ctx.userId));
      const existingKeys = new Set(
        existingEvents.map((e) => `${e.title.toLowerCase()}|${e.startTime}|${e.endTime}`)
      );

      if (nl) {
        const parsed = await parseQuickAddBatchWithGemini(nl, now, ctx.userId);
        for (const item of parsed) {
          const sMs = new Date(item.startTime).getTime();
          const eMs = new Date(item.endTime).getTime();
          if (Number.isNaN(sMs) || Number.isNaN(eMs) || eMs <= sMs) {
            skippedErrors.push(`Invalid time range for "${item.title}"`);
            continue;
          }
          const sIso = new Date(sMs).toISOString();
          const eIso = new Date(eMs).toISOString();
          const dupKey = `${item.title.toLowerCase()}|${sIso}|${eIso}`;
          if (existingKeys.has(dupKey)) {
            skippedErrors.push(`Duplicate skipped: "${item.title}"`);
            continue;
          }
          existingKeys.add(dupKey);
          const calId = await resolveUserCalendarId(ctx.userId, 'exam');
          const row = {
            id: `evt-${crypto.randomUUID().slice(0, 8)}`,
            userId: ctx.userId,
            calendarId: calId,
            title: item.title,
            description: item.description || 'Created via Cadence AI',
            startTime: sIso,
            endTime: eIso,
            allDay: false,
            status: 'scheduled',
            sourceModule: item.sourceModule || 'calendar',
            metadataJson: JSON.stringify({ createdBy: 'assistant' }),
            createdAt: now,
            updatedAt: now,
          };
          await db.insert(events).values(row);
          created.push(row);
        }
      }

      for (const rawItem of rawArr) {
        try {
          const obj = typeof rawItem === 'string' ? JSON.parse(rawItem) : rawItem;
          const valid = z
            .object({
              title: z.string().trim().min(1),
              startTime: z.string().min(1),
              endTime: z.string().min(1),
              description: z.string().optional(),
            })
            .parse(obj);
          const sMs = new Date(valid.startTime).getTime();
          const eMs = new Date(valid.endTime).getTime();
          if (Number.isNaN(sMs) || Number.isNaN(eMs) || eMs <= sMs) {
            skippedErrors.push(`Invalid or zero/negative duration for "${valid.title}"`);
            continue;
          }
          const sIso = new Date(sMs).toISOString();
          const eIso = new Date(eMs).toISOString();
          const dupKey = `${valid.title.toLowerCase()}|${sIso}|${eIso}`;
          if (existingKeys.has(dupKey)) {
            skippedErrors.push(`Duplicate skipped: "${valid.title}"`);
            continue;
          }
          existingKeys.add(dupKey);
          const calId = await resolveUserCalendarId(ctx.userId, 'personal');
          const row = {
            id: `evt-${crypto.randomUUID().slice(0, 8)}`,
            userId: ctx.userId,
            calendarId: calId,
            title: valid.title,
            description: valid.description || 'Created via Cadence AI',
            startTime: sIso,
            endTime: eIso,
            allDay: false,
            status: 'scheduled',
            sourceModule: 'calendar',
            metadataJson: JSON.stringify({ createdBy: 'assistant' }),
            createdAt: now,
            updatedAt: now,
          };
          await db.insert(events).values(row);
          created.push(row);
        } catch {
          skippedErrors.push('Malformed event entry skipped');
        }
      }

      return {
        ok: created.length > 0,
        summary:
          created.length > 0
            ? `Created ${created.length} event(s) on your calendar.${skippedErrors.length ? ` (${skippedErrors.length} skipped)` : ''}`
            : skippedErrors[0] || 'No valid events were provided to create.',
        data: { createdCount: created.length, skippedErrors, events: created },
        mutatedModules: created.length > 0 ? ['calendar', 'todo'] : [],
      };
    },
  },

  {
    declaration: {
      name: 'update_calendar_event',
      description: 'Edit, reschedule, or mark a single calendar event as completed/scheduled.',
      parameters: {
        type: 'object',
        properties: {
          eventId: { type: 'string', description: 'Event ID' },
          title: { type: 'string', description: 'Optional updated title' },
          startTime: { type: 'string', description: 'Optional new ISO startTime' },
          endTime: { type: 'string', description: 'Optional new ISO endTime' },
          status: { type: 'string', enum: ['scheduled', 'completed', 'missed'], description: 'Optional status' },
        },
        required: ['eventId'],
      },
    },
    statusLabel: 'Updating calendar event...',
    execute: async (args, ctx) => {
      const schema = z.object({
        eventId: z.string().min(1),
        title: z.string().optional(),
        startTime: z.string().optional(),
        endTime: z.string().optional(),
        status: z.enum(['scheduled', 'completed', 'missed']).optional(),
      });
      const parsed = schema.parse(args);
      const [existing] = await db
        .select()
        .from(events)
        .where(and(eq(events.id, parsed.eventId), eq(events.userId, ctx.userId)));
      if (!existing) {
        return { ok: false, summary: 'Event not found.', data: {} };
      }

      const nextStart = parsed.startTime ? new Date(parsed.startTime) : new Date(existing.startTime);
      const nextEnd = parsed.endTime ? new Date(parsed.endTime) : new Date(existing.endTime);
      if (Number.isNaN(nextStart.getTime()) || Number.isNaN(nextEnd.getTime()) || nextEnd.getTime() <= nextStart.getTime()) {
        return { ok: false, summary: 'Invalid start/end time: endTime must be after startTime.', data: {} };
      }

      await db
        .update(events)
        .set({
          ...(parsed.title ? { title: parsed.title } : {}),
          ...(parsed.startTime ? { startTime: nextStart.toISOString() } : {}),
          ...(parsed.endTime ? { endTime: nextEnd.toISOString() } : {}),
          ...(parsed.status ? { status: parsed.status } : {}),
          updatedAt: new Date().toISOString(),
        })
        .where(and(eq(events.id, parsed.eventId), eq(events.userId, ctx.userId)));

      return {
        ok: true,
        summary: `Updated event "${parsed.title || existing.title}".`,
        data: { eventId: existing.id },
        mutatedModules: ['calendar', 'todo'],
      };
    },
  },

  {
    declaration: {
      name: 'request_delete_calendar_events',
      description:
        'Request deletion of one or more calendar events. Always creates a confirmation preview before deleting.',
      parameters: {
        type: 'object',
        properties: {
          eventIds: {
            type: 'array',
            items: { type: 'string' },
            description: 'Array of event IDs to delete',
          },
        },
        required: ['eventIds'],
      },
    },
    statusLabel: 'Preparing deletion preview...',
    execute: async (args, ctx) => {
      const schema = z.object({ eventIds: z.array(z.string().min(1)).min(1) });
      const { eventIds } = schema.parse(args);
      const userEvents = await db.select().from(events).where(eq(events.userId, ctx.userId));
      const matched = userEvents.filter((e) => eventIds.includes(e.id));
      if (matched.length === 0) {
        return { ok: false, summary: 'No matching events found to delete.', data: {} };
      }

      const confirmation: AiPendingConfirmationDTO = {
        id: `cfm-${crypto.randomUUID().slice(0, 8)}`,
        actionType: 'delete_calendar_events',
        summary: `Delete ${matched.length} calendar event(s)?`,
        previewItems: matched.slice(0, 10).map((e) => `${e.title} (${e.startTime.slice(0, 16)})`),
        payload: { eventIds: matched.map((e) => e.id) },
        status: 'pending',
      };

      return {
        ok: true,
        summary: `Prepared confirmation to delete ${matched.length} event(s).`,
        data: { confirmation },
        pendingConfirmation: confirmation,
      };
    },
  },

  {
    declaration: {
      name: 'get_pending_tasks',
      description: 'Retrieve pending, overdue, and completed tasks from the user To-Do list.',
      parameters: {
        type: 'object',
        properties: {
          includeCompleted: { type: 'boolean', description: 'Include completed tasks (default false)' },
        },
      },
    },
    statusLabel: 'Checking your tasks...',
    readOnly: true,
    execute: async (args, ctx) => {
      const includeCompleted = Boolean(args.includeCompleted);
      const all = await db
        .select()
        .from(events)
        .where(eq(events.userId, ctx.userId))
        .orderBy(asc(events.startTime));
      const nowMs = Date.now();
      const filtered = includeCompleted ? all : all.filter((e) => e.status !== 'completed');
      const overdue = filtered.filter(
        (e) => e.status !== 'completed' && new Date(e.endTime).getTime() < nowMs
      );

      const card: AiActionCardDTO = {
        id: `card-${crypto.randomUUID().slice(0, 8)}`,
        type: 'task_list',
        title: `Tasks (${filtered.length} total · ${overdue.length} overdue)`,
        items: filtered.slice(0, 10).map((e) => ({
          id: e.id,
          title: e.title,
          startTime: e.startTime,
          endTime: e.endTime,
          status: e.status,
          overdue: e.status !== 'completed' && new Date(e.endTime).getTime() < nowMs,
        })),
        action: { label: 'Open To-Do List', module: 'todo' },
      };

      return {
        ok: true,
        summary: `Found ${filtered.length} task(s), ${overdue.length} overdue.`,
        data: { count: filtered.length, overdueCount: overdue.length, tasks: filtered.slice(0, 40) },
        cards: [card],
      };
    },
  },

  {
    declaration: {
      name: 'create_task',
      description: 'Create a new task in the To-Do List and Calendar.',
      parameters: {
        type: 'object',
        properties: {
          title: { type: 'string', description: 'Task heading' },
          description: { type: 'string', description: 'Optional detailed notes' },
          startTime: { type: 'string', description: 'ISO start time (defaults to next hour)' },
          endTime: { type: 'string', description: 'ISO end time (defaults to +1h)' },
        },
        required: ['title'],
      },
    },
    statusLabel: 'Creating task...',
    execute: async (args, ctx) => {
      const schema = z.object({
        title: z.string().min(1),
        description: z.string().optional(),
        startTime: z.string().optional(),
        endTime: z.string().optional(),
      });
      const parsed = schema.parse(args);
      const calId = await resolveUserCalendarId(ctx.userId, 'personal');
      const start = parsed.startTime ? new Date(parsed.startTime) : new Date(Date.now() + 3600_000);
      const end = parsed.endTime ? new Date(parsed.endTime) : new Date(start.getTime() + 3600_000);
      if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime()) || end.getTime() <= start.getTime()) {
        return { ok: false, summary: 'Invalid task start/end time: endTime must be after startTime.', data: {} };
      }
      const now = new Date().toISOString();
      const row = {
        id: `evt-${crypto.randomUUID().slice(0, 8)}`,
        userId: ctx.userId,
        calendarId: calId,
        title: parsed.title,
        description: parsed.description || '',
        startTime: start.toISOString(),
        endTime: end.toISOString(),
        allDay: false,
        status: 'scheduled',
        sourceModule: 'calendar',
        metadataJson: JSON.stringify({ createdBy: 'assistant' }),
        createdAt: now,
        updatedAt: now,
      };
      await db.insert(events).values(row);
      return {
        ok: true,
        summary: `Created task "${row.title}".`,
        data: { task: row },
        mutatedModules: ['todo', 'calendar'],
      };
    },
  },

  {
    declaration: {
      name: 'get_exam_schedule',
      description: 'Retrieve exam plans, days remaining until exam dates, and topic completion progress.',
      parameters: { type: 'object', properties: {} },
    },
    statusLabel: 'Checking your exam plans...',
    readOnly: true,
    execute: async (_args, ctx) => {
      const plans = await db
        .select()
        .from(examPlans)
        .where(eq(examPlans.userId, ctx.userId))
        .orderBy(asc(examPlans.examDate));

      const nowMs = Date.now();
      const enriched = await Promise.all(
        plans.map(async (p) => {
          const topics = await db
            .select()
            .from(examTopics)
            .where(eq(examTopics.planId, p.id))
            .orderBy(asc(examTopics.orderIndex));
          const done = topics.filter((t) => t.status === 'completed').length;
          const daysLeft = Math.ceil(
            (new Date(p.examDate).getTime() - nowMs) / 86_400_000
          );
          return {
            id: p.id,
            subject: p.subject,
            examDate: p.examDate,
            daysLeft,
            dailyHours: p.dailyHours,
            isRegisteredToCalendar: p.isRegisteredToCalendar,
            topicsTotal: topics.length,
            topicsCompleted: done,
            incompleteTopics: topics.filter((t) => t.status !== 'completed').map((t) => t.title),
          };
        })
      );

      const card: AiActionCardDTO = {
        id: `card-${crypto.randomUUID().slice(0, 8)}`,
        type: 'exam_summary',
        title: `Exam Plans (${enriched.length})`,
        items: enriched,
        action: { label: 'Open Exam Planner', module: 'exam_planner' },
      };

      return {
        ok: true,
        summary: `Retrieved ${enriched.length} exam plan(s).`,
        data: { plans: enriched },
        cards: enriched.length > 0 ? [card] : [],
      };
    },
  },

  {
    declaration: {
      name: 'get_coding_progress',
      description:
        'Retrieve live LeetCode stats, GitHub contribution activity, streaks, and daily habit goals.',
      parameters: {
        type: 'object',
        properties: {
          refreshLive: { type: 'boolean', description: 'Verify live counts before returning (default false)' },
        },
      },
    },
    statusLabel: 'Retrieving LeetCode & GitHub activity...',
    readOnly: true,
    execute: async (args, ctx) => {
      if (args.refreshLive) {
        await runHabitVerificationAndAlarmCheck(ctx.userId);
      }
      const [userHabits, settingMap] = await Promise.all([
        db.select().from(habits).where(eq(habits.userId, ctx.userId)),
        getUserSettingsMap(ctx.userId),
      ]);
      const lcUser = settingMap.leetcodeUsername || '';
      const ghUser = settingMap.githubUsername || '';
      const [leetcode, github] = await Promise.all([
        lcUser ? fetchLeetCodeAnalytics(lcUser) : Promise.resolve(null),
        ghUser ? fetchGitHubAnalytics(ghUser) : Promise.resolve(null),
      ]);

      const card: AiActionCardDTO = {
        id: `card-${crypto.randomUUID().slice(0, 8)}`,
        type: 'coding_stats',
        title: 'Coding & Habit Progress',
        subtitle: `LeetCode: ${lcUser || 'Not set'} · GitHub: ${ghUser || 'Not set'}`,
        items: userHabits.map((h) => ({
          name: h.name,
          type: h.type,
          currentCount: h.currentCount,
          targetCount: h.targetCount,
          streak: h.streak,
          status: h.lastStatus,
        })),
        action: { label: 'Open Coding & Habits', module: 'habit_alarm' },
      };

      return {
        ok: true,
        summary: `Retrieved ${userHabits.length} habit(s). LeetCode=${lcUser || 'unconfigured'}, GitHub=${ghUser || 'unconfigured'}.`,
        data: {
          habits: userHabits,
          leetcode: leetcode
            ? {
                username: leetcode.username,
                totalSolved: leetcode.totalSolved,
                easySolved: leetcode.easySolved,
                mediumSolved: leetcode.mediumSolved,
                hardSolved: leetcode.hardSolved,
                recentHeatmapDays: leetcode.heatmap.slice(-30),
              }
            : null,
          github: github
            ? {
                username: github.username,
                totalContributions: github.totalContributions,
                recentHeatmapDays: github.heatmap.slice(-30),
              }
            : null,
          limitations:
            'LeetCode public GraphQL exposes total solved by difficulty and submission calendar, not granular attempted-but-unsolved problem lists or per-topic breakdowns.',
        },
        cards: [card],
      };
    },
  },

  {
    declaration: {
      name: 'get_crm_applications',
      description: 'Retrieve Internship CRM applications, stage pipeline counts, upcoming deadlines, and conversion rate.',
      parameters: { type: 'object', properties: {} },
    },
    statusLabel: 'Checking Internship CRM...',
    readOnly: true,
    execute: async (_args, ctx) => {
      const apps = await db
        .select()
        .from(applications)
        .where(eq(applications.userId, ctx.userId))
        .orderBy(desc(applications.updatedAt));
      const byStage: Record<string, number> = {};
      for (const a of apps) byStage[a.stage] = (byStage[a.stage] || 0) + 1;

      const responses = apps.filter((a) =>
        ['oa_test', 'interview', 'offer', 'rejected'].includes(a.stage)
      ).length;
      const conversionRate = apps.length > 0 ? Math.round((responses / apps.length) * 100) : 0;

      const card: AiActionCardDTO = {
        id: `card-${crypto.randomUUID().slice(0, 8)}`,
        type: 'crm_summary',
        title: `Internship CRM (${apps.length} applications)`,
        subtitle: `Response rate: ${conversionRate}%`,
        items: apps.slice(0, 10).map((a) => ({
          id: a.id,
          company: a.company,
          role: a.role,
          stage: a.stage,
          oaDeadline: a.oaDeadline,
          interviewTime: a.interviewTime,
        })),
        action: { label: 'Open CRM', module: 'crm' },
      };

      return {
        ok: true,
        summary: `Found ${apps.length} CRM application(s) with ${conversionRate}% response rate.`,
        data: {
          total: apps.length,
          byStage,
          responseRatePercent: conversionRate,
          applications: apps.map((a) => ({
            ...a,
            notes: a.notes ? sanitizeUntrustedData(a.notes, 500) : '',
          })),
        },
        cards: apps.length > 0 ? [card] : [],
      };
    },
  },

  {
    declaration: {
      name: 'update_application_status',
      description: 'Update an internship CRM application stage or create a new CRM entry.',
      parameters: {
        type: 'object',
        properties: {
          applicationId: { type: 'string', description: 'Existing application ID (omit to create new)' },
          company: { type: 'string', description: 'Company name (required when creating)' },
          role: { type: 'string', description: 'Role title (required when creating)' },
          stage: {
            type: 'string',
            enum: ['saved', 'applied', 'oa_test', 'interview', 'offer', 'rejected'],
            description: 'Target stage',
          },
        },
        required: ['stage'],
      },
    },
    statusLabel: 'Updating Internship CRM...',
    execute: async (args, ctx) => {
      const schema = z.object({
        applicationId: z.string().optional(),
        company: z.string().optional(),
        role: z.string().optional(),
        stage: z.enum(['saved', 'applied', 'oa_test', 'interview', 'offer', 'rejected']),
      });
      const parsed = schema.parse(args);
      const now = new Date().toISOString();

      if (parsed.applicationId) {
        const [existing] = await db
          .select()
          .from(applications)
          .where(and(eq(applications.id, parsed.applicationId), eq(applications.userId, ctx.userId)));
        if (!existing) return { ok: false, summary: 'Application not found.', data: {} };
        await db
          .update(applications)
          .set({ stage: parsed.stage as ApplicationStage, updatedAt: now })
          .where(and(eq(applications.id, existing.id), eq(applications.userId, ctx.userId)));
        return {
          ok: true,
          summary: `Moved ${existing.company} (${existing.role}) to ${parsed.stage}.`,
          data: { applicationId: existing.id, stage: parsed.stage },
          mutatedModules: ['crm'],
        };
      }

      if (!parsed.company || !parsed.role) {
        return { ok: false, summary: 'company and role are required to create a new CRM entry.', data: {} };
      }

      const row = {
        id: `app-${crypto.randomUUID().slice(0, 8)}`,
        userId: ctx.userId,
        company: parsed.company,
        role: parsed.role,
        location: 'Remote',
        stage: parsed.stage,
        oaDeadline: null,
        interviewTime: null,
        jobUrl: '',
        notes: 'Added via Cadence AI',
        calendarEventId: null,
        createdAt: now,
        updatedAt: now,
      };
      await db.insert(applications).values(row);
      return {
        ok: true,
        summary: `Added ${row.company} – ${row.role} to CRM (${row.stage}).`,
        data: { application: row },
        mutatedModules: ['crm'],
      };
    },
  },

  {
    declaration: {
      name: 'search_jobs',
      description:
        'Search, filter, and paginate the persistent job discovery index with skill, location, eligibility, and posting-age filters.',
      parameters: {
        type: 'object',
        properties: {
          query: { type: 'string', description: 'Role, company, or keyword' },
          skill: { type: 'string', description: 'Required or preferred skill filter (e.g. Node.js, PostgreSQL)' },
          location: { type: 'string', description: 'Location filter (e.g. India, Remote)' },
          eligibility: {
            type: 'string',
            enum: ['all', 'strong_match', 'good_match', 'stretch', 'eligibility_unverified'],
            description: 'Filter by eligibility classification',
          },
          workMode: { type: 'string', enum: ['all', 'remote', 'hybrid', 'onsite'], description: 'Work mode filter' },
          maxAgeDays: { type: 'number', description: 'Max posting age in days (e.g. 1 for last 24h)' },
          fresherOnly: { type: 'boolean', description: 'Only fresher/intern roles' },
          page: { type: 'number', description: 'Page number (default 1)' },
          limit: { type: 'number', description: 'Results per page (default 15, max 50)' },
        },
      },
    },
    statusLabel: 'Searching job discovery index...',
    readOnly: true,
    execute: async (args, ctx) => {
      const schema = z.object({
        query: z.string().optional(),
        skill: z.string().optional(),
        location: z.string().optional(),
        eligibility: z
          .enum(['all', 'strong_match', 'good_match', 'stretch', 'eligibility_unverified'])
          .optional(),
        workMode: z.enum(['all', 'remote', 'hybrid', 'onsite']).optional(),
        maxAgeDays: z.number().min(1).max(365).optional(),
        fresherOnly: z.boolean().optional(),
        page: z.number().min(1).default(1),
        limit: z.number().min(1).max(50).default(15),
      });
      const parsed = schema.parse(args);
      const combinedQuery = [parsed.query, parsed.location].filter(Boolean).join(' ').trim();
      const res = await queryUserJobs(ctx.userId, {
        q: combinedQuery || undefined,
        skill: parsed.skill,
        eligibility: parsed.eligibility || 'all',
        workMode: parsed.workMode || 'all',
        maxAgeDays: parsed.maxAgeDays,
        page: parsed.page,
        limit: parsed.limit,
        sortBy: 'match',
      });

      const slice = parsed.fresherOnly
        ? res.jobs.filter((j) => j.isFresherFriendly)
        : res.jobs;
      const newestScrapedAt = slice[0]?.scrapedAt || null;

      const card: AiActionCardDTO = {
        id: `card-${crypto.randomUUID().slice(0, 8)}`,
        type: 'job_list',
        title: `Matched Jobs (Page ${res.page}: ${slice.length} of ${res.totalCount} total)`,
        subtitle: newestScrapedAt
          ? `Freshness: ${new Date(newestScrapedAt).toLocaleDateString()}`
          : 'No jobs indexed yet',
        items: slice.slice(0, 10).map((j) => ({
          id: j.id,
          company: j.company,
          role: j.role,
          location: j.location,
          matchScore: j.matchScore,
          eligibilityStatus: j.eligibilityStatus,
          tags: j.tags,
          url: j.url,
          savedToCrm: j.savedToCrm,
          postedAt: j.postedAt,
          scrapedAt: j.scrapedAt,
        })),
        action: { label: 'Open Job Scraper', module: 'scraper' },
      };

      return {
        ok: true,
        summary: `Found ${res.totalCount} matching job(s) (${res.totalStored} total in index; showing page ${res.page} with ${slice.length} results, hasMore=${res.hasMore}).`,
        data: {
          totalStored: res.totalStored,
          totalMatching: res.totalCount,
          page: res.page,
          hasMore: res.hasMore,
          newestScrapedAt,
          jobs: slice.map((j) => ({
            id: j.id,
            company: sanitizeUntrustedData(j.company, 120),
            role: sanitizeUntrustedData(j.role, 200),
            location: j.location,
            workMode: j.workMode,
            eligibilityStatus: j.eligibilityStatus,
            matchScore: j.matchScore,
            matchExplanation: j.matchExplanation,
            tags: sanitizeUntrustedData(j.tags, 300),
            postedAt: j.postedAt,
            scrapedAt: j.scrapedAt,
            url: j.url,
            savedToCrm: j.savedToCrm,
          })),
        },
        cards: slice.length > 0 ? [card] : [],
      };
    },
  },

  {
    declaration: {
      name: 'trigger_job_scan',
      description: 'Start a background resume-driven job discovery scan (quick, deep, or comprehensive).',
      parameters: {
        type: 'object',
        properties: {
          mode: { type: 'string', enum: ['quick', 'deep', 'comprehensive'], description: 'Scan depth (default quick)' },
        },
      },
    },
    statusLabel: 'Starting resume-driven job scan...',
    execute: async (args, ctx) => {
      const schema = z.object({
        mode: z.enum(['quick', 'deep', 'comprehensive']).default('quick'),
      });
      const { mode } = schema.parse(args);
      const scanStats = await startJobDiscoveryScan({ userId: ctx.userId, mode });
      return {
        ok: true,
        summary: `Started ${mode} job discovery scan across ${scanStats.totalSources} sources.`,
        data: { scanStats },
        mutatedModules: ['scraper'],
      };
    },
  },

  {
    declaration: {
      name: 'save_job_to_crm',
      description: 'Save one or more scraped jobs (by jobIds) into the Internship CRM.',
      parameters: {
        type: 'object',
        properties: {
          jobIds: {
            type: 'array',
            items: { type: 'string' },
            description: 'Scraped job IDs to save',
          },
        },
        required: ['jobIds'],
      },
    },
    statusLabel: 'Saving job(s) to CRM...',
    execute: async (args, ctx) => {
      const schema = z.object({ jobIds: z.array(z.string().min(1)).min(1).max(10) });
      const { jobIds } = schema.parse(args);
      const userJobs = await db
        .select()
        .from(scrapedJobs)
        .where(eq(scrapedJobs.userId, ctx.userId));
      const targets = userJobs.filter((j) => jobIds.includes(j.id) && !j.savedToCrm);
      const now = new Date().toISOString();
      for (const job of targets) {
        await db.insert(applications).values({
          id: `app-${crypto.randomUUID().slice(0, 8)}`,
          userId: ctx.userId,
          company: job.company,
          role: job.role,
          location: job.location,
          stage: 'saved',
          oaDeadline: null,
          interviewTime: null,
          jobUrl: job.url,
          notes: `Saved via Cadence AI (${job.matchScore}% match)`,
          calendarEventId: null,
          createdAt: now,
          updatedAt: now,
        });
        await db
          .update(scrapedJobs)
          .set({ savedToCrm: true })
          .where(and(eq(scrapedJobs.id, job.id), eq(scrapedJobs.userId, ctx.userId)));
      }
      return {
        ok: true,
        summary: `Saved ${targets.length} job(s) to your Internship CRM.`,
        data: { savedCount: targets.length },
        mutatedModules: targets.length > 0 ? ['crm', 'scraper'] : [],
      };
    },
  },

  {
    declaration: {
      name: 'get_market_insights',
      description: 'Retrieve Market Intel report, demanded skills, hype vs demand trends, and source freshness.',
      parameters: { type: 'object', properties: {} },
    },
    statusLabel: 'Retrieving Market Intel data...',
    readOnly: true,
    execute: async (_args, ctx) => {
      const map = await getUserSettingsMap(ctx.userId);
      if (!map.marketAnalysisReport) {
        return {
          ok: true,
          summary: 'No saved Market Intel report yet. Ask the user to run Market Intel or upload their resume.',
          data: { hasReport: false },
        };
      }
      let report: Record<string, unknown>;
      try {
        report = JSON.parse(map.marketAnalysisReport) as Record<string, unknown>;
      } catch {
        return {
          ok: false,
          summary: 'Saved Market Intel report is corrupted. Please re-run Market Intel.',
          data: { hasReport: false },
        };
      }
      const crawledSources = Array.isArray(report.crawledSources) ? report.crawledSources : [];
      const skillsToGain = Array.isArray(report.skillsToGain) ? report.skillsToGain : [];
      const card: AiActionCardDTO = {
        id: `card-${crypto.randomUUID().slice(0, 8)}`,
        type: 'market_summary',
        title: `Market Intel · ${String(report.targetRole || 'SDE')}`,
        subtitle: `Readiness ${String(report.readinessScore ?? 0)}% · ${crawledSources.length} sources`,
        items: skillsToGain.slice(0, 6) as Array<Record<string, unknown>>,
        action: { label: 'Open Market Intel', module: 'market' },
      };
      return {
        ok: true,
        summary: `Retrieved Market Intel report (${String(report.readinessScore ?? 0)}% readiness).`,
        data: { hasReport: true, report },
        cards: [card],
      };
    },
  },

  {
    declaration: {
      name: 'get_user_profile_and_resume',
      description: 'Retrieve user profile, configured coding handles, and stored resume text (never secrets/keys).',
      parameters: { type: 'object', properties: {} },
    },
    statusLabel: 'Comparing your resume with requirements...',
    readOnly: true,
    execute: async (_args, ctx) => {
      const map = await getUserSettingsMap(ctx.userId);
      const resumeText = map.userResumeText || '';
      const resumeFileName = map.userResumeFileName || '';
      return {
        ok: true,
        summary: resumeText
          ? `Loaded profile and stored resume (${resumeFileName || 'text'}).`
          : 'Loaded profile (no resume uploaded yet).',
        data: {
          name: ctx.userName,
          email: ctx.userEmail,
          timezone: ctx.timezone,
          leetcodeUsername: map.leetcodeUsername || '',
          githubUsername: map.githubUsername || '',
          resumeSkills: map.resumeSkills || '',
          hasGeminiConfigured: Boolean((map.geminiApiKey || '').trim()),
          hasFirecrawlConfigured: Boolean((map.firecrawlApiKey || '').trim()),
          resumeFileName,
          resumeText: resumeText ? sanitizeUntrustedData(resumeText, 6000) : null,
        },
      };
    },
  },

  {
    declaration: {
      name: 'get_daily_briefing',
      description:
        'Generate a cross-module daily briefing combining today schedule, pending tasks, upcoming exams, coding targets, and CRM deadlines.',
      parameters: { type: 'object', properties: {} },
    },
    statusLabel: 'Compiling your daily briefing...',
    readOnly: true,
    execute: async (_args, ctx) => {
      const [allEvents, allPlans, allHabits, allApps, allJobs] = await Promise.all([
        db.select().from(events).where(eq(events.userId, ctx.userId)).orderBy(asc(events.startTime)),
        db.select().from(examPlans).where(eq(examPlans.userId, ctx.userId)),
        db.select().from(habits).where(eq(habits.userId, ctx.userId)),
        db.select().from(applications).where(eq(applications.userId, ctx.userId)),
        db.select().from(scrapedJobs).where(eq(scrapedJobs.userId, ctx.userId)).orderBy(desc(scrapedJobs.matchScore)),
      ]);

      const todayStr = getLocalDateKey(new Date(), ctx.timezone);
      const todayEvents = allEvents.filter((e) => {
        const sLocal = getLocalDateKey(new Date(e.startTime), ctx.timezone);
        const eLocal = getLocalDateKey(new Date(e.endTime), ctx.timezone);
        return sLocal <= todayStr && eLocal >= todayStr;
      });
      const pendingTasks = allEvents.filter((e) => e.status !== 'completed');
      const incompleteHabits = allHabits.filter((h) => h.currentCount < h.targetCount);
      const upcomingExams = allPlans.map((p) => ({
        subject: p.subject,
        examDate: p.examDate,
        daysLeft: Math.ceil((new Date(p.examDate).getTime() - Date.now()) / 86_400_000),
      }));

      const card: AiActionCardDTO = {
        id: `card-${crypto.randomUUID().slice(0, 8)}`,
        type: 'daily_briefing',
        title: `Daily Briefing · ${todayStr}`,
        subtitle: `${todayEvents.length} events today · ${pendingTasks.length} pending · ${incompleteHabits.length} habits due`,
        items: [
          { label: 'Events Today', value: todayEvents.length },
          { label: 'Pending Tasks', value: pendingTasks.length },
          { label: 'Upcoming Exams', value: upcomingExams.length },
          { label: 'Habits Remaining', value: incompleteHabits.length },
          { label: 'CRM Applications', value: allApps.length },
          ...todayEvents.slice(0, 3).map((e) => ({
            label: e.title,
            value: e.startTime.slice(11, 16) + ' UTC',
          })),
        ],
      };

      return {
        ok: true,
        summary: `Compiled briefing: ${todayEvents.length} events today, ${pendingTasks.length} pending tasks, ${upcomingExams.length} exam(s).`,
        data: {
          todayEvents,
          pendingTasksCount: pendingTasks.length,
          upcomingExams,
          incompleteHabits,
          crmCount: allApps.length,
          topJobsCount: allJobs.slice(0, 5).length,
        },
        cards: [card],
      };
    },
  },
];

export function getToolByName(name: string): RegisteredTool | undefined {
  return CADENCE_TOOLS.find((t) => t.declaration.name === name);
}

export async function executeConfirmedAction(
  userId: string,
  confirmation: AiPendingConfirmationDTO
): Promise<{ summary: string; mutatedModules: string[]; undoPayload?: Record<string, unknown> }> {
  if (confirmation.actionType === 'delete_calendar_events') {
    const ids = Array.isArray(confirmation.payload.eventIds)
      ? (confirmation.payload.eventIds as string[])
      : [];
    const existing = await db.select().from(events).where(eq(events.userId, userId));
    const deletedRows = existing.filter((e) => ids.includes(e.id));
    for (const row of deletedRows) {
      await db.delete(events).where(and(eq(events.id, row.id), eq(events.userId, userId)));
    }
    return {
      summary: `Deleted ${deletedRows.length} calendar event(s).`,
      mutatedModules: ['calendar', 'todo'],
      undoPayload: { deletedEvents: deletedRows },
    };
  }
  return { summary: 'No action executed.', mutatedModules: [] };
}

export async function undoConfirmedAction(
  userId: string,
  confirmation: AiPendingConfirmationDTO
): Promise<{ summary: string; mutatedModules: string[] }> {
  const undo = (confirmation.payload.undoPayload || {}) as {
    deletedEvents?: Array<typeof events.$inferInsert>;
  };
  if (confirmation.actionType === 'delete_calendar_events' && Array.isArray(undo.deletedEvents)) {
    for (const row of undo.deletedEvents) {
      await db
        .insert(events)
        .values({ ...row, userId })
        .onConflictDoNothing();
    }
    return {
      summary: `Restored ${undo.deletedEvents.length} deleted event(s).`,
      mutatedModules: ['calendar', 'todo'],
    };
  }
  return { summary: 'Undo not supported for this action.', mutatedModules: [] };
}
