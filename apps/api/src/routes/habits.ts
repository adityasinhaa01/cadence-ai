import { FastifyInstance } from 'fastify';
import crypto from 'node:crypto';
import { and, eq } from 'drizzle-orm';
import { CreateHabitSchema, UpdateHabitSchema } from '@cadence/shared';
import { db } from '../db/index.js';
import { habits } from '../db/schema.js';
import { requireUser } from '../services/auth.js';
import {
  acknowledgeAlarms,
  getActiveAlarms,
  getCodingAnalytics,
  runHabitVerificationAndAlarmCheck,
  triggerTestAlarm,
} from '../services/verifiers.js';

export async function habitRoutes(app: FastifyInstance): Promise<void> {
  app.get('/api/habits', async (req, reply) => {
    const user = await requireUser(req, reply);
    if (!user) return;
    const rows = await db.select().from(habits).where(eq(habits.userId, user.id));
    return {
      habits: rows,
      alarms: getActiveAlarms(user.id),
    };
  });

  app.get('/api/habits/analytics', async (req, reply) => {
    const user = await requireUser(req, reply);
    if (!user) return;
    return getCodingAnalytics(user.id);
  });

  app.post('/api/habits', async (req, reply) => {
    const user = await requireUser(req, reply);
    if (!user) return;
    const parsed = CreateHabitSchema.safeParse(req.body);
    if (!parsed.success) {
      return reply.status(400).send({ error: parsed.error.flatten() });
    }

    const now = new Date().toISOString();
    const row = {
      id: `habit-${crypto.randomUUID().slice(0, 8)}`,
      userId: user.id,
      name: parsed.data.name,
      type: 'custom',
      targetCount: parsed.data.targetCount,
      currentCount: 0,
      streak: 0,
      lastVerifiedDate: '',
      lastStatus: 'pending',
      lastDetails: 'Custom daily goal',
      warningTime: parsed.data.warningTime,
      alarmEnabled: parsed.data.alarmEnabled,
      historyJson: '{}',
      updatedAt: now,
    };

    await db.insert(habits).values(row);
    return reply.status(201).send({ habit: row });
  });

  app.post('/api/habits/verify', async (req, reply) => {
    const user = await requireUser(req, reply);
    if (!user) return;
    await runHabitVerificationAndAlarmCheck(user.id);
    const rows = await db.select().from(habits).where(eq(habits.userId, user.id));
    return {
      habits: rows,
      alarms: getActiveAlarms(user.id),
    };
  });

  app.post('/api/habits/test-alarm', async (req, reply) => {
    const user = await requireUser(req, reply);
    if (!user) return;
    const alarm = triggerTestAlarm();
    return { alarm };
  });

  app.post('/api/habits/alarms/ack', async (req, reply) => {
    const user = await requireUser(req, reply);
    if (!user) return;
    const body = (req.body as { ids?: string[] } | undefined) || {};
    acknowledgeAlarms(body.ids);
    return { ok: true };
  });

  app.patch('/api/habits/:id', async (req, reply) => {
    const user = await requireUser(req, reply);
    if (!user) return;
    const { id } = req.params as { id: string };
    const parsed = UpdateHabitSchema.safeParse(req.body);
    if (!parsed.success) {
      return reply.status(400).send({ error: parsed.error.flatten() });
    }

    const [existing] = await db
      .select()
      .from(habits)
      .where(and(eq(habits.id, id), eq(habits.userId, user.id)));
    if (!existing) {
      return reply.status(404).send({ error: 'Habit not found' });
    }

    const nextCount = parsed.data.currentCount ?? existing.currentCount;
    const nextGoalTotal =
      parsed.data.goalTotalQuestions ?? existing.goalTotalQuestions;
    const nextGoalDays = parsed.data.goalDays ?? existing.goalDays;
    const computedTarget =
      parsed.data.targetCount ??
      (nextGoalTotal > 0 && nextGoalDays > 0
        ? Math.min(50, Math.max(1, Math.ceil(nextGoalTotal / nextGoalDays)))
        : existing.targetCount);
    const nextTarget = computedTarget;
    const met = nextCount >= nextTarget;

    const today = new Date().toISOString().slice(0, 10);
    const yesterdayDate = new Date(Date.now() - 86_400_000).toISOString().slice(0, 10);
    let nextStreak = existing.streak;
    let nextVerifiedDate = existing.lastVerifiedDate;
    if (met && existing.lastVerifiedDate !== today) {
      nextStreak = existing.lastVerifiedDate === yesterdayDate ? existing.streak + 1 : 1;
      nextVerifiedDate = today;
    } else if (!met && existing.lastVerifiedDate !== today && existing.lastVerifiedDate !== yesterdayDate) {
      nextStreak = 0;
    }

    let nextHistoryJson = existing.historyJson || '{}';
    if (existing.type === 'custom' && parsed.data.currentCount !== undefined) {
      try {
        const hist = JSON.parse(nextHistoryJson) as Record<string, number>;
        hist[today] = nextCount;
        nextHistoryJson = JSON.stringify(hist);
      } catch {
        nextHistoryJson = JSON.stringify({ [today]: nextCount });
      }
    }

    await db
      .update(habits)
      .set({
        ...parsed.data,
        targetCount: nextTarget,
        lastStatus: met ? 'met' : 'pending',
        streak: nextStreak,
        lastVerifiedDate: nextVerifiedDate,
        historyJson: nextHistoryJson,
        updatedAt: new Date().toISOString(),
      })
      .where(and(eq(habits.id, id), eq(habits.userId, user.id)));

    const [updated] = await db
      .select()
      .from(habits)
      .where(and(eq(habits.id, id), eq(habits.userId, user.id)));
    return { habit: updated };
  });

  app.delete('/api/habits/:id', async (req, reply) => {
    const user = await requireUser(req, reply);
    if (!user) return;
    const { id } = req.params as { id: string };
    const [existing] = await db
      .select()
      .from(habits)
      .where(and(eq(habits.id, id), eq(habits.userId, user.id)));
    if (!existing) {
      return reply.status(404).send({ error: 'Habit not found' });
    }
    await db
      .delete(habits)
      .where(and(eq(habits.id, id), eq(habits.userId, user.id)));
    return { ok: true };
  });
}
