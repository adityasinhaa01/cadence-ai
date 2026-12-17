import { FastifyInstance } from 'fastify';
import crypto from 'node:crypto';
import { and, eq } from 'drizzle-orm';
import { CreateCalendarSchema, UpdateCalendarSchema } from '@cadence/shared';
import { db } from '../db/index.js';
import { calendars } from '../db/schema.js';
import { requireUser } from '../services/auth.js';

export async function calendarRoutes(app: FastifyInstance): Promise<void> {
  app.get('/api/calendars', async (req, reply) => {
    const user = await requireUser(req, reply);
    if (!user) return;
    const rows = await db.select().from(calendars).where(eq(calendars.userId, user.id));
    return { calendars: rows };
  });

  app.post('/api/calendars', async (req, reply) => {
    const user = await requireUser(req, reply);
    if (!user) return;
    const parsed = CreateCalendarSchema.safeParse(req.body);
    if (!parsed.success) {
      return reply.status(400).send({ error: parsed.error.flatten() });
    }
    const id = `cal-${crypto.randomUUID().slice(0, 8)}`;
    const now = new Date().toISOString();
    const row = {
      id,
      userId: user.id,
      name: parsed.data.name,
      color: parsed.data.color,
      type: parsed.data.type,
      isVisible: parsed.data.isVisible,
      createdAt: now,
    };
    await db.insert(calendars).values(row);
    return reply.status(201).send({ calendar: row });
  });

  app.patch('/api/calendars/:id', async (req, reply) => {
    const user = await requireUser(req, reply);
    if (!user) return;
    const { id } = req.params as { id: string };
    const parsed = UpdateCalendarSchema.safeParse(req.body);
    if (!parsed.success) {
      return reply.status(400).send({ error: parsed.error.flatten() });
    }

    const existing = await db
      .select()
      .from(calendars)
      .where(and(eq(calendars.id, id), eq(calendars.userId, user.id)));
    if (existing.length === 0) {
      return reply.status(404).send({ error: 'Calendar not found' });
    }

    await db
      .update(calendars)
      .set(parsed.data)
      .where(and(eq(calendars.id, id), eq(calendars.userId, user.id)));
    const [updated] = await db
      .select()
      .from(calendars)
      .where(and(eq(calendars.id, id), eq(calendars.userId, user.id)));
    return { calendar: updated };
  });

  app.delete('/api/calendars/:id', async (req, reply) => {
    const user = await requireUser(req, reply);
    if (!user) return;
    const { id } = req.params as { id: string };
    const existing = await db
      .select()
      .from(calendars)
      .where(and(eq(calendars.id, id), eq(calendars.userId, user.id)));
    if (existing.length === 0) {
      return reply.status(404).send({ error: 'Calendar not found' });
    }
    await db
      .delete(calendars)
      .where(and(eq(calendars.id, id), eq(calendars.userId, user.id)));
    return { ok: true };
  });
}
