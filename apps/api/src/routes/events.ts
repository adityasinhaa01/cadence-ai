import { FastifyInstance } from 'fastify';
import crypto from 'node:crypto';
import { and, eq, gte, lte } from 'drizzle-orm';
import { CreateEventSchema, QuickAddSchema, UpdateEventSchema } from '@cadence/shared';
import { db } from '../db/index.js';
import { calendars, events, examPlans } from '../db/schema.js';
import { parseQuickAddWithGemini } from '../services/gemini.js';

export async function eventRoutes(app: FastifyInstance): Promise<void> {
  app.get('/api/events', async (req) => {
    const { start, end, calendarId } = req.query as {
      start?: string;
      end?: string;
      calendarId?: string;
    };

    const conditions = [];
    if (start) conditions.push(gte(events.endTime, start));
    if (end) conditions.push(lte(events.startTime, end));
    if (calendarId) conditions.push(eq(events.calendarId, calendarId));

    const rows =
      conditions.length > 0
        ? await db.select().from(events).where(and(...conditions))
        : await db.select().from(events);

    return { events: rows };
  });

  app.post('/api/events', async (req, reply) => {
    const parsed = CreateEventSchema.safeParse(req.body);
    if (!parsed.success) {
      return reply.status(400).send({ error: parsed.error.flatten() });
    }

    const cal = await db
      .select()
      .from(calendars)
      .where(eq(calendars.id, parsed.data.calendarId));
    if (cal.length === 0) {
      return reply.status(400).send({ error: 'Invalid calendarId' });
    }

    const now = new Date().toISOString();
    const row = {
      id: `evt-${crypto.randomUUID().slice(0, 8)}`,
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
    const parsed = QuickAddSchema.safeParse(req.body);
    if (!parsed.success) {
      return reply.status(400).send({ error: parsed.error.flatten() });
    }

    const parsedEvent = await parseQuickAddWithGemini(
      parsed.data.text,
      parsed.data.referenceDate
    );
    const now = new Date().toISOString();
    const row = {
      id: `evt-${crypto.randomUUID().slice(0, 8)}`,
      calendarId: parsedEvent.calendarId,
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
    return reply
      .status(201)
      .send({ event: row, generatedBy: parsedEvent.generatedBy });
  });

  app.patch('/api/events/:id', async (req, reply) => {
    const { id } = req.params as { id: string };
    const parsed = UpdateEventSchema.safeParse(req.body);
    if (!parsed.success) {
      return reply.status(400).send({ error: parsed.error.flatten() });
    }

    const existing = await db.select().from(events).where(eq(events.id, id));
    if (existing.length === 0) {
      return reply.status(404).send({ error: 'Event not found' });
    }

    await db
      .update(events)
      .set({ ...parsed.data, updatedAt: new Date().toISOString() })
      .where(eq(events.id, id));

    const [updated] = await db.select().from(events).where(eq(events.id, id));
    return { event: updated };
  });

  app.delete('/api/events/:id', async (req, reply) => {
    const { id } = req.params as { id: string };
    const existing = await db.select().from(events).where(eq(events.id, id));
    if (existing.length === 0) {
      return reply.status(404).send({ error: 'Event not found' });
    }
    await db.delete(events).where(eq(events.id, id));
    return { ok: true };
  });

  app.delete('/api/events', async () => {
    await db.delete(events);
    await db
      .update(examPlans)
      .set({ isRegisteredToCalendar: false, updatedAt: new Date().toISOString() });
    return { ok: true };
  });
}
