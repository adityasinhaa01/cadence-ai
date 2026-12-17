import { FastifyInstance } from 'fastify';
import crypto from 'node:crypto';
import { and, desc, eq } from 'drizzle-orm';
import {
  CreateApplicationSchema,
  UpdateApplicationSchema,
} from '@cadence/shared';
import { db } from '../db/index.js';
import { applications, events } from '../db/schema.js';
import { requireUser, resolveUserCalendarId } from '../services/auth.js';

async function syncApplicationCalendarEvent(params: {
  userId: string;
  appId: string;
  company: string;
  role: string;
  stage: string;
  oaDeadline: string | null;
  interviewTime: string | null;
  existingEventId: string | null;
}): Promise<string | null> {
  const targetTime =
    params.stage === 'interview' && params.interviewTime
      ? params.interviewTime
      : params.oaDeadline || params.interviewTime;

  if (!targetTime) {
    if (params.existingEventId) {
      await db
        .delete(events)
        .where(and(eq(events.id, params.existingEventId), eq(events.userId, params.userId)));
    }
    return null;
  }

  const start = new Date(targetTime);
  if (Number.isNaN(start.getTime())) return params.existingEventId;
  const end = new Date(start.getTime() + 60 * 60_000);
  const now = new Date().toISOString();

  const label =
    params.stage === 'interview' || params.interviewTime
      ? `Interview: ${params.company} — ${params.role}`
      : `OA / Deadline: ${params.company} — ${params.role}`;

  if (params.existingEventId) {
    const existing = await db
      .select()
      .from(events)
      .where(and(eq(events.id, params.existingEventId), eq(events.userId, params.userId)));
    if (existing.length > 0) {
      await db
        .update(events)
        .set({
          title: label,
          startTime: start.toISOString(),
          endTime: end.toISOString(),
          updatedAt: now,
        })
        .where(and(eq(events.id, params.existingEventId), eq(events.userId, params.userId)));
      return params.existingEventId;
    }
  }

  const calendarId = await resolveUserCalendarId(params.userId, 'internship');
  const evtId = `evt-${crypto.randomUUID().slice(0, 8)}`;
  await db.insert(events).values({
    id: evtId,
    userId: params.userId,
    calendarId,
    title: label,
    description: `Synced from Internship CRM (${params.stage})`,
    startTime: start.toISOString(),
    endTime: end.toISOString(),
    allDay: false,
    status: 'scheduled',
    sourceModule: 'crm',
    metadataJson: JSON.stringify({ applicationId: params.appId }),
    createdAt: now,
    updatedAt: now,
  });
  return evtId;
}

export async function applicationRoutes(app: FastifyInstance): Promise<void> {
  app.get('/api/applications', async (req, reply) => {
    const user = await requireUser(req, reply);
    if (!user) return;
    const rows = await db
      .select()
      .from(applications)
      .where(eq(applications.userId, user.id))
      .orderBy(desc(applications.updatedAt));
    return { applications: rows };
  });

  app.post('/api/applications', async (req, reply) => {
    const user = await requireUser(req, reply);
    if (!user) return;
    const parsed = CreateApplicationSchema.safeParse(req.body);
    if (!parsed.success) {
      return reply.status(400).send({ error: parsed.error.flatten() });
    }

    const id = `app-${crypto.randomUUID().slice(0, 8)}`;
    const now = new Date().toISOString();
    const oaDeadline = parsed.data.oaDeadline || null;
    const interviewTime = parsed.data.interviewTime || null;

    const calendarEventId = await syncApplicationCalendarEvent({
      userId: user.id,
      appId: id,
      company: parsed.data.company,
      role: parsed.data.role,
      stage: parsed.data.stage,
      oaDeadline,
      interviewTime,
      existingEventId: null,
    });

    const row = {
      id,
      userId: user.id,
      company: parsed.data.company,
      role: parsed.data.role,
      location: parsed.data.location,
      stage: parsed.data.stage,
      oaDeadline,
      interviewTime,
      jobUrl: parsed.data.jobUrl,
      notes: parsed.data.notes,
      calendarEventId,
      createdAt: now,
      updatedAt: now,
    };

    await db.insert(applications).values(row);
    return reply.status(201).send({ application: row });
  });

  app.patch('/api/applications/:id', async (req, reply) => {
    const user = await requireUser(req, reply);
    if (!user) return;
    const { id } = req.params as { id: string };
    const parsed = UpdateApplicationSchema.safeParse(req.body);
    if (!parsed.success) {
      return reply.status(400).send({ error: parsed.error.flatten() });
    }

    const [existing] = await db
      .select()
      .from(applications)
      .where(and(eq(applications.id, id), eq(applications.userId, user.id)));
    if (!existing) {
      return reply.status(404).send({ error: 'Application not found' });
    }

    const nextCompany = parsed.data.company ?? existing.company;
    const nextRole = parsed.data.role ?? existing.role;
    const nextStage = parsed.data.stage ?? existing.stage;
    const nextOa =
      parsed.data.oaDeadline !== undefined
        ? parsed.data.oaDeadline
        : existing.oaDeadline;
    const nextInterview =
      parsed.data.interviewTime !== undefined
        ? parsed.data.interviewTime
        : existing.interviewTime;

    const calendarEventId = await syncApplicationCalendarEvent({
      userId: user.id,
      appId: id,
      company: nextCompany,
      role: nextRole,
      stage: nextStage,
      oaDeadline: nextOa,
      interviewTime: nextInterview,
      existingEventId: existing.calendarEventId,
    });

    await db
      .update(applications)
      .set({
        ...parsed.data,
        calendarEventId,
        updatedAt: new Date().toISOString(),
      })
      .where(and(eq(applications.id, id), eq(applications.userId, user.id)));

    const [updated] = await db
      .select()
      .from(applications)
      .where(and(eq(applications.id, id), eq(applications.userId, user.id)));
    return { application: updated };
  });

  app.delete('/api/applications/:id', async (req, reply) => {
    const user = await requireUser(req, reply);
    if (!user) return;
    const { id } = req.params as { id: string };
    const [existing] = await db
      .select()
      .from(applications)
      .where(and(eq(applications.id, id), eq(applications.userId, user.id)));
    if (!existing) {
      return reply.status(404).send({ error: 'Application not found' });
    }

    if (existing.calendarEventId) {
      await db
        .delete(events)
        .where(and(eq(events.id, existing.calendarEventId), eq(events.userId, user.id)));
    }
    await db
      .delete(applications)
      .where(and(eq(applications.id, id), eq(applications.userId, user.id)));
    return { ok: true };
  });
}
