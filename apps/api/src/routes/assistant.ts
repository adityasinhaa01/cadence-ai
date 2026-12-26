import type { FastifyInstance } from 'fastify';
import { and, asc, desc, eq } from 'drizzle-orm';
import { z } from 'zod';
import type {
  AiContextPayloadDTO,
  AiPendingConfirmationDTO,
  UserResumeDTO,
} from '@cadence/shared';
import { db } from '../db/index.js';
import { aiConversations, aiMessages } from '../db/schema.js';
import { getUserSettingsMap, requireUser, upsertUserSettings } from '../services/auth.js';
import {
  rowToConversationDTO,
  rowToMessageDTO,
  runAssistantTurn,
} from '../services/ai/orchestrator.js';
import { extractResumeFileText } from '../services/ai/resumeParser.js';
import { executeConfirmedAction, undoConfirmedAction } from '../services/ai/tools.js';

const ResumeUploadSchema = z.object({
  fileName: z.string().trim().min(1).max(180),
  base64Content: z.string().max(8_000_000).optional(),
  rawText: z.string().max(120_000).optional(),
});

const ChatRequestSchema = z.object({
  conversationId: z.string().trim().min(1).max(120).optional(),
  message: z.string().trim().min(1).max(16_000),
  context: z
    .object({
      activeModule: z.string().max(60).default('calendar'),
      selectedDate: z.string().max(40).optional(),
      selectedRangeStart: z.string().max(40).optional(),
      selectedRangeEnd: z.string().max(40).optional(),
      selectedEventId: z.string().max(120).optional(),
      selectedJobId: z.string().max(120).optional(),
      selectedApplicationId: z.string().max(120).optional(),
      timezone: z.string().max(80).optional(),
    })
    .optional(),
});

const RenameConversationSchema = z.object({
  title: z.string().trim().min(1).max(120),
});

// Simple per-user sliding window rate limiter (25 requests / 60s)
const chatRateBucket = new Map<string, number[]>();
function checkRateLimit(userId: string, limit = 25, windowMs = 60_000): boolean {
  const now = Date.now();
  const prev = (chatRateBucket.get(userId) || []).filter((ts) => now - ts < windowMs);
  if (prev.length >= limit) {
    chatRateBucket.set(userId, prev);
    return false;
  }
  prev.push(now);
  chatRateBucket.set(userId, prev);
  return true;
}

export async function assistantRoutes(app: FastifyInstance) {
  // --- Resume Management ---
  app.get('/api/resume', async (req, reply) => {
    const user = await requireUser(req, reply);
    if (!user) return;
    const settingsMap = await getUserSettingsMap(user.id);
    const rawText = settingsMap.userResumeText || '';
    if (!rawText) {
      return reply.send({ resume: null });
    }
    const resume: UserResumeDTO = {
      fileName: settingsMap.userResumeFileName || 'resume.txt',
      rawText,
      updatedAt: settingsMap.userResumeUpdatedAt || '',
    };
    return reply.send({ resume });
  });

  app.post('/api/resume/upload', async (req, reply) => {
    const user = await requireUser(req, reply);
    if (!user) return;
    const parsed = ResumeUploadSchema.safeParse(req.body);
    if (!parsed.success) {
      return reply.status(400).send({ error: 'Invalid resume upload payload' });
    }

    const { fileName, base64Content, rawText } = parsed.data;
    let extractedText = (rawText || '').trim();
    if (!extractedText && base64Content) {
      try {
        extractedText = await extractResumeFileText({ fileName, base64Content });
      } catch (err) {
        return reply.status(400).send({
          error: err instanceof Error ? err.message : 'Failed to parse resume file',
        });
      }
    }

    if (!extractedText) {
      return reply.status(400).send({ error: 'Could not extract readable text from the resume.' });
    }

    const clipped = extractedText.slice(0, 30_000);
    const updatedAt = new Date().toISOString();
    await upsertUserSettings(user.id, {
      userResumeText: clipped,
      userResumeFileName: fileName,
      userResumeUpdatedAt: updatedAt,
    });

    const resume: UserResumeDTO = {
      fileName,
      rawText: clipped,
      updatedAt,
    };
    return reply.send({ resume });
  });

  app.delete('/api/resume', async (req, reply) => {
    const user = await requireUser(req, reply);
    if (!user) return;
    await upsertUserSettings(user.id, {
      userResumeText: '',
      userResumeFileName: '',
      userResumeUpdatedAt: '',
    });
    return reply.send({ ok: true });
  });

  // --- Conversations ---
  app.get('/api/assistant/conversations', async (req, reply) => {
    const user = await requireUser(req, reply);
    if (!user) return;
    const rows = await db
      .select()
      .from(aiConversations)
      .where(eq(aiConversations.userId, user.id))
      .orderBy(desc(aiConversations.updatedAt))
      .limit(50);
    return reply.send({ conversations: rows.map(rowToConversationDTO) });
  });

  app.get<{ Params: { id: string } }>('/api/assistant/conversations/:id', async (req, reply) => {
    const user = await requireUser(req, reply);
    if (!user) return;
    const convRows = await db
      .select()
      .from(aiConversations)
      .where(and(eq(aiConversations.id, req.params.id), eq(aiConversations.userId, user.id)))
      .limit(1);
    if (!convRows[0]) {
      return reply.status(404).send({ error: 'Conversation not found' });
    }
    const msgRows = await db
      .select()
      .from(aiMessages)
      .where(and(eq(aiMessages.conversationId, convRows[0].id), eq(aiMessages.userId, user.id)))
      .orderBy(asc(aiMessages.createdAt));

    return reply.send({
      conversation: rowToConversationDTO(convRows[0]),
      messages: msgRows.map(rowToMessageDTO),
    });
  });

  app.patch<{ Params: { id: string } }>('/api/assistant/conversations/:id', async (req, reply) => {
    const user = await requireUser(req, reply);
    if (!user) return;
    const parsed = RenameConversationSchema.safeParse(req.body);
    if (!parsed.success) {
      return reply.status(400).send({ error: 'Invalid title' });
    }
    const found = await db
      .select()
      .from(aiConversations)
      .where(and(eq(aiConversations.id, req.params.id), eq(aiConversations.userId, user.id)))
      .limit(1);
    if (!found[0]) {
      return reply.status(404).send({ error: 'Conversation not found' });
    }
    const updatedAt = new Date().toISOString();
    await db
      .update(aiConversations)
      .set({ title: parsed.data.title, updatedAt })
      .where(and(eq(aiConversations.id, req.params.id), eq(aiConversations.userId, user.id)));

    return reply.send({
      conversation: rowToConversationDTO({ ...found[0], title: parsed.data.title, updatedAt }),
    });
  });

  app.delete<{ Params: { id: string } }>('/api/assistant/conversations/:id', async (req, reply) => {
    const user = await requireUser(req, reply);
    if (!user) return;
    await db
      .delete(aiMessages)
      .where(and(eq(aiMessages.conversationId, req.params.id), eq(aiMessages.userId, user.id)));
    await db
      .delete(aiConversations)
      .where(and(eq(aiConversations.id, req.params.id), eq(aiConversations.userId, user.id)));
    return reply.send({ ok: true });
  });

  // --- SSE Chat ---
  app.post('/api/assistant/chat', async (req, reply) => {
    const user = await requireUser(req, reply);
    if (!user) return;

    if (!checkRateLimit(user.id)) {
      return reply.status(429).send({ error: 'Too many assistant requests. Please wait a moment.' });
    }

    const parsed = ChatRequestSchema.safeParse(req.body);
    if (!parsed.success) {
      return reply.status(400).send({ error: 'Invalid chat request payload' });
    }

    const abortController = new AbortController();
    req.raw.on('close', () => {
      if (!reply.raw.writableEnded) {
        abortController.abort();
      }
    });

    reply.hijack();
    const origin = req.headers.origin;
    reply.raw.writeHead(200, {
      'Content-Type': 'text/event-stream; charset=utf-8',
      'Cache-Control': 'no-cache, no-transform',
      Connection: 'keep-alive',
      ...(origin ? { 'Access-Control-Allow-Origin': origin, 'Access-Control-Allow-Credentials': 'true' } : {}),
    });

    const writeSse = (payload: Record<string, unknown>) => {
      if (reply.raw.writableEnded) return;
      reply.raw.write(`data: ${JSON.stringify(payload)}\n\n`);
    };

    try {
      await runAssistantTurn({
        user,
        conversationId: parsed.data.conversationId,
        message: parsed.data.message,
        context: parsed.data.context as AiContextPayloadDTO | undefined,
        signal: abortController.signal,
        onEvent: (ev) => writeSse(ev),
      });
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Assistant request failed';
      writeSse({ type: 'error', error: message });
    } finally {
      if (!reply.raw.writableEnded) {
        reply.raw.end();
      }
    }
  });

  // --- Confirmation & Undo ---
  async function findUserPendingMessage(userId: string, confirmationId: string) {
    const rows = await db
      .select()
      .from(aiMessages)
      .where(eq(aiMessages.userId, userId))
      .orderBy(desc(aiMessages.createdAt))
      .limit(100);

    for (const row of rows) {
      if (!row.pendingActionJson) continue;
      try {
        const parsed = JSON.parse(row.pendingActionJson) as AiPendingConfirmationDTO;
        if (parsed.id === confirmationId) {
          return { row, confirmation: parsed };
        }
      } catch {
        // skip malformed
      }
    }
    return null;
  }

  app.post<{ Params: { confirmationId: string } }>(
    '/api/assistant/confirm/:confirmationId',
    async (req, reply) => {
      const user = await requireUser(req, reply);
      if (!user) return;
      const found = await findUserPendingMessage(user.id, req.params.confirmationId);
      if (!found) {
        return reply.status(404).send({ error: 'Confirmation request not found' });
      }
      if (found.confirmation.status !== 'pending') {
        return reply.send({
          confirmation: found.confirmation,
          summary: `Action already ${found.confirmation.status}.`,
          mutatedModules: [],
        });
      }

      try {
        const execResult = await executeConfirmedAction(user.id, found.confirmation);
        const updated: AiPendingConfirmationDTO = {
          ...found.confirmation,
          status: 'confirmed',
          payload: {
            ...found.confirmation.payload,
            ...(execResult.undoPayload ? { undoPayload: execResult.undoPayload } : {}),
          },
        };
        await db
          .update(aiMessages)
          .set({ pendingActionJson: JSON.stringify(updated) })
          .where(and(eq(aiMessages.id, found.row.id), eq(aiMessages.userId, user.id)));

        return reply.send({
          confirmation: updated,
          summary: execResult.summary,
          mutatedModules: execResult.mutatedModules,
        });
      } catch (err) {
        return reply.status(400).send({
          error: err instanceof Error ? err.message : 'Failed to execute confirmed action',
        });
      }
    },
  );

  app.post<{ Params: { confirmationId: string } }>(
    '/api/assistant/cancel/:confirmationId',
    async (req, reply) => {
      const user = await requireUser(req, reply);
      if (!user) return;
      const found = await findUserPendingMessage(user.id, req.params.confirmationId);
      if (!found) {
        return reply.status(404).send({ error: 'Confirmation request not found' });
      }
      const updated: AiPendingConfirmationDTO = {
        ...found.confirmation,
        status: 'cancelled',
      };
      await db
        .update(aiMessages)
        .set({ pendingActionJson: JSON.stringify(updated) })
        .where(and(eq(aiMessages.id, found.row.id), eq(aiMessages.userId, user.id)));

      return reply.send({ confirmation: updated });
    },
  );

  app.post<{ Params: { confirmationId: string } }>(
    '/api/assistant/undo/:confirmationId',
    async (req, reply) => {
      const user = await requireUser(req, reply);
      if (!user) return;
      const found = await findUserPendingMessage(user.id, req.params.confirmationId);
      if (!found) {
        return reply.status(404).send({ error: 'Confirmation request not found' });
      }
      if (found.confirmation.status !== 'confirmed') {
        return reply.status(400).send({ error: 'Only confirmed actions can be undone' });
      }

      const undoResult = await undoConfirmedAction(user.id, found.confirmation);
      const updated: AiPendingConfirmationDTO = {
        ...found.confirmation,
        status: 'undone',
      };
      await db
        .update(aiMessages)
        .set({ pendingActionJson: JSON.stringify(updated) })
        .where(and(eq(aiMessages.id, found.row.id), eq(aiMessages.userId, user.id)));

      return reply.send({
        confirmation: updated,
        summary: undoResult.summary,
        mutatedModules: undoResult.mutatedModules,
      });
    },
  );
}
