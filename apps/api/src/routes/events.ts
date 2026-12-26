import { FastifyInstance } from 'fastify';
import crypto from 'node:crypto';
import { and, eq, gte, lte } from 'drizzle-orm';
import { CreateEventSchema, QuickAddSchema, UpdateEventSchema } from '@cadence/shared';
import { db } from '../db/index.js';
import { calendars, events, examPlans } from '../db/schema.js';
import { parseQuickAddBatchWithGemini } from '../services/gemini.js';
import { requireUser, resolveUserCalendarId } from '../services/auth.js';

const CAL_TYPE_MAP: Record<string, string> = {
  'cal-exam': 'exam',
  'cal-habit': 'habit',
  'cal-internship': 'internship',
  'cal-scraper': 'scraper',
  'cal-personal': 'personal',
};

export async function eventRoutes(app: FastifyInstance): Promise<void> {
  app.get('/api/events', async (req, reply) => {
    const user = await requireUser(req, reply);
    if (!user) return;

    const { start, end, calendarId } = req.query as {
      start?: string;
      end?: string;
      calendarId?: string;
    };

    const conditions = [eq(events.userId, user.id)];
    if (start) conditions.push(gte(events.endTime, start));
    if (end) conditions.push(lte(events.startTime, end));
    if (calendarId) conditions.push(eq(events.calendarId, calendarId));

    const rows = await db.select().from(events).where(and(...conditions));
    return { events: rows };
  });

  app.post('/api/events', async (req, reply) => {
    const user = await requireUser(req, reply);
    if (!user) return;

    const parsed = CreateEventSchema.safeParse(req.body);
    if (!parsed.success) {
      return reply.status(400).send({ error: parsed.error.flatten() });
    }

    const cal = await db
      .select()
      .from(calendars)
      .where(and(eq(calendars.id, parsed.data.calendarId), eq(calendars.userId, user.id)));
    if (cal.length === 0) {
      return reply.status(400).send({ error: 'Invalid calendarId' });
    }

    const now = new Date().toISOString();
    const row = {
      id: `evt-${crypto.randomUUID().slice(0, 8)}`,
      userId: user.id,
      calendarId: parsed.data.calendarId,
      title: parsed.data.title,
      description: parsed.data.description ?? null,
      startTime: parsed.data.startTime,
      endTime: parsed.data.endTime,
      allDay: parsed.data.allDay,
      status: parsed.data.status,
      sourceModule: parsed.data.sourceModule,
      metadataJson: parsed.data.metadataJson ?? null,
      createdAt: now,
      updatedAt: now,
    };

    await db.insert(events).values(row);
    return reply.status(201).send({ event: row });
  });

  app.post('/api/events/quick-add', async (req, reply) => {
    const user = await requireUser(req, reply);
    if (!user) return;

    const parsed = QuickAddSchema.safeParse(req.body);
    if (!parsed.success) {
      return reply.status(400).send({ error: parsed.error.flatten() });
    }

    const parsedEvents = await parseQuickAddBatchWithGemini(
      parsed.data.text,
      parsed.data.referenceDate,
      user.id
    );

    const existingCalendars = await db
      .select()
      .from(calendars)
      .where(eq(calendars.userId, user.id));
    const existingEvents = await db
      .select({
        title: events.title,
        startTime: events.startTime,
        endTime: events.endTime,
      })
      .from(events)
      .where(eq(events.userId, user.id));

    const existingKeySet = new Set(
      existingEvents.map((e) => `${e.title.trim().toLowerCase()}|${e.startTime}|${e.endTime}`)
    );
    const subjectCalendarMap = new Map<string, string>();
    for (const cal of existingCalendars) {
      subjectCalendarMap.set(cal.name.trim().toLowerCase(), cal.id);
    }

    const now = new Date().toISOString();
    const created: Array<typeof events.$inferInsert> = [];
    let skippedDuplicates = 0;

    for (const parsedEvent of parsedEvents) {
      const dedupeKey = `${parsedEvent.title.trim().toLowerCase()}|${parsedEvent.startTime}|${parsedEvent.endTime}`;
      if (existingKeySet.has(dedupeKey)) {
        skippedDuplicates += 1;
        continue;
      }
      existingKeySet.add(dedupeKey);

      let targetCalendarId: string;
      if (parsedEvent.subjectName && parsedEvent.subjectColor) {
        const subKey = parsedEvent.subjectName.trim().toLowerCase();
        const existingSubCalId = subjectCalendarMap.get(subKey);
        if (existingSubCalId) {
          targetCalendarId = existingSubCalId;
        } else {
          const newCalId = `cal-${crypto.randomUUID().slice(0, 8)}`;
          await db.insert(calendars).values({
            id: newCalId,
            userId: user.id,
            name: parsedEvent.subjectName.trim(),
            color: parsedEvent.subjectColor,
            type: 'exam',
            isVisible: true,
            createdAt: now,
          });
          subjectCalendarMap.set(subKey, newCalId);
          targetCalendarId = newCalId;
        }
      } else {
        const preferredType = CAL_TYPE_MAP[parsedEvent.calendarId] || 'personal';
        targetCalendarId = await resolveUserCalendarId(user.id, preferredType);
      }

      const row: typeof events.$inferInsert = {
        id: `evt-${crypto.randomUUID().slice(0, 8)}`,
        userId: user.id,
        calendarId: targetCalendarId,
        title: parsedEvent.title,
        description:
          parsedEvent.description ||
          (parsedEvent.generatedBy === 'gemini'
            ? 'Added via Gemini NLP Quick Add'
            : 'Added via Quick Add'),
        startTime: parsedEvent.startTime,
        endTime: parsedEvent.endTime,
        allDay: false,
        status: 'scheduled',
        sourceModule: parsedEvent.sourceModule,
        metadataJson: JSON.stringify({ generatedBy: parsedEvent.generatedBy }),
        createdAt: now,
        updatedAt: now,
      };

      await db.insert(events).values(row);
      created.push(row);
    }

    return reply.status(201).send({
      event: created[0] ?? null,
      events: created,
      createdCount: created.length,
      skippedDuplicates,
      generatedBy: parsedEvents[0]?.generatedBy ?? 'local-fallback',
    });
  });

  app.patch('/api/events/:id', async (req, reply) => {
    const user = await requireUser(req, reply);
    if (!user) return;

    const { id } = req.params as { id: string };
    const parsed = UpdateEventSchema.safeParse(req.body);
    if (!parsed.success) {
      return reply.status(400).send({ error: parsed.error.flatten() });
    }

    const existing = await db
      .select()
      .from(events)
      .where(and(eq(events.id, id), eq(events.userId, user.id)));
    if (existing.length === 0) {
      return reply.status(404).send({ error: 'Event not found' });
    }

    await db
      .update(events)
      .set({ ...parsed.data, updatedAt: new Date().toISOString() })
      .where(and(eq(events.id, id), eq(events.userId, user.id)));

    const [updated] = await db
      .select()
      .from(events)
      .where(and(eq(events.id, id), eq(events.userId, user.id)));
    return { event: updated };
  });

  app.delete('/api/events/:id', async (req, reply) => {
    const user = await requireUser(req, reply);
    if (!user) return;

    const { id } = req.params as { id: string };
    const existing = await db
      .select()
      .from(events)
      .where(and(eq(events.id, id), eq(events.userId, user.id)));
    if (existing.length === 0) {
      return reply.status(404).send({ error: 'Event not found' });
    }
    await db
      .delete(events)
      .where(and(eq(events.id, id), eq(events.userId, user.id)));
    return { ok: true };
  });

  app.delete('/api/events', async (req, reply) => {
    const user = await requireUser(req, reply);
    if (!user) return;

    await db.delete(events).where(eq(events.userId, user.id));
    await db
      .update(examPlans)
      .set({ isRegisteredToCalendar: false, updatedAt: new Date().toISOString() })
      .where(eq(examPlans.userId, user.id));
    return { ok: true };
  });
}
