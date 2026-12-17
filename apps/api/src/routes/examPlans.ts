import { FastifyInstance } from 'fastify';
import crypto from 'node:crypto';
import { and, asc, eq } from 'drizzle-orm';
import { extractText } from 'unpdf';
import {
  CreateExamPlanSchema,
  ExtractPdfSchema,
  UpdateExamTopicSchema,
  type ExamPlannedBlockDTO,
} from '@cadence/shared';
import { db } from '../db/index.js';
import { events, examPlans, examTopics } from '../db/schema.js';
import { requireUser, resolveUserCalendarId } from '../services/auth.js';
import {
  generateExamSchedule,
  rebalanceExamSchedule,
} from '../services/gemini.js';

function parsePlannedBlocks(raw: string): ExamPlannedBlockDTO[] {
  try {
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as ExamPlannedBlockDTO[]) : [];
  } catch {
    return [];
  }
}

export async function examPlanRoutes(app: FastifyInstance): Promise<void> {
  app.get('/api/exam-plans', async (req, reply) => {
    const user = await requireUser(req, reply);
    if (!user) return;
    const plans = await db
      .select()
      .from(examPlans)
      .where(eq(examPlans.userId, user.id));
    const topics = await db
      .select()
      .from(examTopics)
      .orderBy(asc(examTopics.orderIndex));

    const result = plans.map((plan) => ({
      ...plan,
      plannedBlocks: parsePlannedBlocks(plan.plannedBlocksJson),
      topics: topics.filter((t) => t.planId === plan.id),
    }));
    return { plans: result };
  });

  app.post('/api/exam-plans/extract-pdf', async (req, reply) => {
    const user = await requireUser(req, reply);
    if (!user) return;
    const parsed = ExtractPdfSchema.safeParse(req.body);
    if (!parsed.success) {
      return reply.status(400).send({ error: parsed.error.flatten() });
    }

    try {
      const base64 = parsed.data.base64Data.replace(
        /^data:application\/pdf;base64,/,
        ''
      );
      const buffer = new Uint8Array(Buffer.from(base64, 'base64'));
      const { text } = await extractText(buffer, { mergePages: true });
      return { text: (text || '').trim() };
    } catch (err) {
      return reply.status(400).send({
        error: `Failed to parse PDF: ${
          err instanceof Error ? err.message : 'Unknown error'
        }`,
      });
    }
  });

  app.post('/api/exam-plans', async (req, reply) => {
    const user = await requireUser(req, reply);
    if (!user) return;
    const parsed = CreateExamPlanSchema.safeParse(req.body);
    if (!parsed.success) {
      return reply.status(400).send({ error: parsed.error.flatten() });
    }

    const schedule = await generateExamSchedule({ ...parsed.data, userId: user.id });
    const now = new Date().toISOString();
    const planId = `plan-${crypto.randomUUID().slice(0, 8)}`;

    const planRow = {
      id: planId,
      userId: user.id,
      subject: parsed.data.subject,
      examDate: parsed.data.examDate,
      prepStartDate: parsed.data.prepStartDate,
      syllabusEndDate: parsed.data.syllabusEndDate || parsed.data.examDate,
      dailyHours: parsed.data.dailyHours,
      syllabusText: parsed.data.syllabusText,
      pyqsText: parsed.data.pyqsText ?? '',
      studySourceType: parsed.data.studySourceType ?? 'text',
      studySourceText: parsed.data.studySourceText ?? '',
      examTimetableText: parsed.data.examTimetableText ?? '',
      generatedBy: schedule.generatedBy,
      isRegisteredToCalendar: false,
      plannedBlocksJson: JSON.stringify(schedule.blocks),
      status: 'active',
      createdAt: now,
      updatedAt: now,
    };

    await db.insert(examPlans).values(planRow);

    const topicRows = schedule.topics.map((t, idx) => ({
      id: `topic-${crypto.randomUUID().slice(0, 8)}`,
      planId,
      title: t.title,
      weight: t.weight,
      estimatedHours: t.estimatedHours,
      status: 'scheduled',
      orderIndex: idx,
      createdAt: now,
    }));

    if (topicRows.length > 0) {
      await db.insert(examTopics).values(topicRows);
    }

    return reply.status(201).send({
      plan: {
        ...planRow,
        plannedBlocks: schedule.blocks,
        topics: topicRows,
      },
      blocksGenerated: schedule.blocks.length,
      generatedBy: schedule.generatedBy,
    });
  });

  app.post('/api/exam-plans/:id/register', async (req, reply) => {
    const user = await requireUser(req, reply);
    if (!user) return;
    const { id } = req.params as { id: string };
    const [plan] = await db
      .select()
      .from(examPlans)
      .where(and(eq(examPlans.id, id), eq(examPlans.userId, user.id)));
    if (!plan) {
      return reply.status(404).send({ error: 'Exam plan not found' });
    }

    const topics = await db
      .select()
      .from(examTopics)
      .where(eq(examTopics.planId, id))
      .orderBy(asc(examTopics.orderIndex));

    const blocks = parsePlannedBlocks(plan.plannedBlocksJson);
    if (plan.isRegisteredToCalendar) {
      return {
        plan: { ...plan, plannedBlocks: blocks, topics },
        eventsCreated: 0,
        alreadyRegistered: true,
      };
    }

    const topicIdByTitle = new Map<string, string>();
    for (const t of topics) topicIdByTitle.set(t.title.toLowerCase(), t.id);

    const now = new Date().toISOString();
    const calendarId = await resolveUserCalendarId(user.id, 'exam');
    const eventRows = blocks.map((b) => ({
      id: `evt-${crypto.randomUUID().slice(0, 8)}`,
      userId: user.id,
      calendarId,
      title: b.title,
      description: b.description || `${plan.subject} (${b.blockType})`,
      startTime: b.startTime,
      endTime: b.endTime,
      allDay: false,
      status: 'scheduled',
      sourceModule: 'exam_planner',
      metadataJson: JSON.stringify({
        planId: id,
        topicId: topicIdByTitle.get(b.topicTitle.toLowerCase()) || null,
        blockType: b.blockType,
      }),
      createdAt: now,
      updatedAt: now,
    }));

    if (eventRows.length > 0) {
      await db.insert(events).values(eventRows);
    }

    await db
      .update(examPlans)
      .set({ isRegisteredToCalendar: true, updatedAt: now })
      .where(eq(examPlans.id, id));

    return {
      plan: {
        ...plan,
        isRegisteredToCalendar: true,
        plannedBlocks: blocks,
        topics,
      },
      eventsCreated: eventRows.length,
    };
  });

  app.post('/api/exam-plans/:id/rebalance', async (req, reply) => {
    const user = await requireUser(req, reply);
    if (!user) return;
    const { id } = req.params as { id: string };
    const [plan] = await db
      .select()
      .from(examPlans)
      .where(and(eq(examPlans.id, id), eq(examPlans.userId, user.id)));
    if (!plan) {
      return reply.status(404).send({ error: 'Exam plan not found' });
    }

    const topics = await db
      .select()
      .from(examTopics)
      .where(eq(examTopics.planId, id))
      .orderBy(asc(examTopics.orderIndex));

    const allPlanEvents = (
      await db
        .select()
        .from(events)
        .where(eq(events.sourceModule, 'exam_planner'))
    ).filter((e) => {
      if (!e.metadataJson) return false;
      try {
        const meta = JSON.parse(e.metadataJson) as { planId?: string };
        return meta.planId === id;
      } catch {
        return false;
      }
    });

    const now = new Date();
    const nowIso = now.toISOString();
    let missedCount = 0;

    if (plan.isRegisteredToCalendar) {
      for (const evt of allPlanEvents) {
        if (evt.status === 'completed') continue;
        if (new Date(evt.endTime) < now) {
          if (evt.status !== 'missed') {
            await db
              .update(events)
              .set({ status: 'missed', updatedAt: nowIso })
              .where(eq(events.id, evt.id));
          }
          missedCount += 1;
        } else if (evt.status === 'scheduled') {
          await db.delete(events).where(eq(events.id, evt.id));
        }
      }
    }

    const remainingTopics = topics
      .filter((t) => t.status !== 'completed')
      .map((t) => ({
        title: t.title,
        weight: t.weight,
        estimatedHours: t.estimatedHours,
      }));

    if (remainingTopics.length === 0) {
      return {
        plan: {
          ...plan,
          plannedBlocks: parsePlannedBlocks(plan.plannedBlocksJson),
          topics,
        },
        eventsCreated: 0,
        missedCount,
        message: 'All topics are already completed!',
      };
    }

    const todayDate = nowIso.slice(0, 10);
    const rebalanced = await rebalanceExamSchedule({
      subject: plan.subject,
      examDate: plan.examDate,
      todayDate,
      dailyHours: plan.dailyHours,
      remainingTopics,
      missedCount,
      userId: user.id,
    });

    const topicIdByTitle = new Map<string, string>();
    for (const t of topics) topicIdByTitle.set(t.title.toLowerCase(), t.id);

    let eventsCreated = 0;
    if (plan.isRegisteredToCalendar) {
      const calendarId = await resolveUserCalendarId(user.id, 'exam');
      const newEvents = rebalanced.blocks.map((b) => ({
        id: `evt-${crypto.randomUUID().slice(0, 8)}`,
        userId: user.id,
        calendarId,
        title: b.title,
        description: `${b.description || plan.subject} (Rebalanced)`,
        startTime: b.startTime,
        endTime: b.endTime,
        allDay: false,
        status: 'scheduled',
        sourceModule: 'exam_planner',
        metadataJson: JSON.stringify({
          planId: id,
          topicId: topicIdByTitle.get(b.topicTitle.toLowerCase()) || null,
          blockType: b.blockType,
        }),
        createdAt: nowIso,
        updatedAt: nowIso,
      }));

      if (newEvents.length > 0) {
        await db.insert(events).values(newEvents);
        eventsCreated = newEvents.length;
      }
    }

    await db
      .update(examPlans)
      .set({
        generatedBy: rebalanced.generatedBy,
        plannedBlocksJson: JSON.stringify(rebalanced.blocks),
        updatedAt: nowIso,
      })
      .where(eq(examPlans.id, id));

    return {
      plan: {
        ...plan,
        generatedBy: rebalanced.generatedBy,
        plannedBlocks: rebalanced.blocks,
        topics,
      },
      eventsCreated,
      missedCount,
      generatedBy: rebalanced.generatedBy,
    };
  });

  app.patch('/api/exam-plans/topics/:topicId', async (req, reply) => {
    const user = await requireUser(req, reply);
    if (!user) return;
    const { topicId } = req.params as { topicId: string };
    const parsed = UpdateExamTopicSchema.safeParse(req.body);
    if (!parsed.success) {
      return reply.status(400).send({ error: parsed.error.flatten() });
    }

    const existing = await db
      .select()
      .from(examTopics)
      .where(eq(examTopics.id, topicId));
    if (existing.length === 0) {
      return reply.status(404).send({ error: 'Topic not found' });
    }
    const [parentPlan] = await db
      .select()
      .from(examPlans)
      .where(and(eq(examPlans.id, existing[0].planId), eq(examPlans.userId, user.id)));
    if (!parentPlan) {
      return reply.status(404).send({ error: 'Topic not found' });
    }

    await db
      .update(examTopics)
      .set({ status: parsed.data.status })
      .where(eq(examTopics.id, topicId));

    const [updated] = await db
      .select()
      .from(examTopics)
      .where(eq(examTopics.id, topicId));
    return { topic: updated };
  });

  app.delete('/api/exam-plans/:id', async (req, reply) => {
    const user = await requireUser(req, reply);
    if (!user) return;
    const { id } = req.params as { id: string };
    const existing = await db
      .select()
      .from(examPlans)
      .where(and(eq(examPlans.id, id), eq(examPlans.userId, user.id)));
    if (existing.length === 0) {
      return reply.status(404).send({ error: 'Exam plan not found' });
    }

    const planEvents = await db
      .select()
      .from(events)
      .where(eq(events.sourceModule, 'exam_planner'));
    for (const evt of planEvents) {
      if (!evt.metadataJson) continue;
      try {
        const meta = JSON.parse(evt.metadataJson) as { planId?: string };
        if (meta.planId === id) {
          await db.delete(events).where(eq(events.id, evt.id));
        }
      } catch {
        // ignore malformed metadata
      }
    }

    await db.delete(examPlans).where(eq(examPlans.id, id));
    return { ok: true };
  });
}
