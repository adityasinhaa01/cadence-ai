import { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { requireUser } from '../services/auth.js';
import { getFcmStatus } from '../services/notifications/fcm.js';
import {
  dispatchUserNotification,
  getNotificationPreferences,
  listNotificationInbox,
  markAllNotificationsRead,
  markNotificationRead,
  registerPushToken,
  saveNotificationPreferences,
  unregisterPushToken,
} from '../services/notifications/engine.js';

const PreferencesPatchSchema = z.object({
  masterEnabled: z.boolean().optional(),
  tone: z.enum(['professional', 'friendly', 'witty', 'hinglish']).optional(),
  timezone: z.string().min(1).max(80).optional(),
  quietHoursStart: z.string().regex(/^\d{2}:\d{2}$/).optional(),
  quietHoursEnd: z.string().regex(/^\d{2}:\d{2}$/).optional(),
  dailyDigestEnabled: z.boolean().optional(),
  dailyDigestTime: z.string().regex(/^\d{2}:\d{2}$/).optional(),
  maxPerDay: z.number().int().min(1).max(50).optional(),
  streakReminderTime: z.string().regex(/^\d{2}:\d{2}$/).optional(),
  calendarReminderMinutes: z.number().int().min(5).max(120).optional(),
  categories: z
    .record(
      z.enum([
        'leetcode',
        'github',
        'tasks',
        'calendar',
        'exams',
        'habits',
        'crm',
        'jobs',
        'achievements',
        'system',
      ]),
      z.boolean()
    )
    .optional(),
});

export async function notificationRoutes(app: FastifyInstance): Promise<void> {
  app.get('/api/notifications/preferences', async (req, reply) => {
    const user = await requireUser(req, reply);
    if (!user) return;
    const [preferences, fcm] = await Promise.all([
      getNotificationPreferences(user.id),
      Promise.resolve(getFcmStatus()),
    ]);
    return { preferences, fcm };
  });

  app.put('/api/notifications/preferences', async (req, reply) => {
    const user = await requireUser(req, reply);
    if (!user) return;
    const parsed = PreferencesPatchSchema.safeParse(req.body);
    if (!parsed.success) {
      return reply.status(400).send({ error: parsed.error.flatten() });
    }
    const preferences = await saveNotificationPreferences(user.id, parsed.data);
    return { preferences };
  });

  app.post('/api/notifications/devices/register', async (req, reply) => {
    const user = await requireUser(req, reply);
    if (!user) return;
    const parsed = z
      .object({
        token: z.string().min(10).max(512),
        platform: z.enum(['android', 'web']).optional().default('android'),
        deviceName: z.string().max(120).optional(),
        appVersion: z.string().max(40).optional(),
      })
      .safeParse(req.body);
    if (!parsed.success) {
      return reply.status(400).send({ error: 'Invalid device token payload' });
    }
    const device = await registerPushToken({
      userId: user.id,
      token: parsed.data.token,
      platform: parsed.data.platform,
      deviceName: parsed.data.deviceName,
      appVersion: parsed.data.appVersion,
    });
    return { device };
  });

  app.post('/api/notifications/devices/unregister', async (req, reply) => {
    const user = await requireUser(req, reply);
    if (!user) return;
    const parsed = z.object({ token: z.string().min(1).max(512) }).safeParse(req.body);
    if (!parsed.success) {
      return reply.status(400).send({ error: 'Invalid token' });
    }
    await unregisterPushToken(user.id, parsed.data.token);
    return { ok: true };
  });

  app.get('/api/notifications/inbox', async (req, reply) => {
    const user = await requireUser(req, reply);
    if (!user) return;
    const limit = Number((req.query as { limit?: string })?.limit || '40');
    return listNotificationInbox(user.id, Number.isFinite(limit) ? limit : 40);
  });

  app.post<{ Params: { id: string } }>(
    '/api/notifications/inbox/:id/read',
    async (req, reply) => {
      const user = await requireUser(req, reply);
      if (!user) return;
      await markNotificationRead(user.id, req.params.id);
      return { ok: true };
    }
  );

  app.post('/api/notifications/inbox/read-all', async (req, reply) => {
    const user = await requireUser(req, reply);
    if (!user) return;
    await markAllNotificationsRead(user.id);
    return { ok: true };
  });

  app.post('/api/notifications/test', async (req, reply) => {
    const user = await requireUser(req, reply);
    if (!user) return;
    const category =
      ((req.body as { category?: string })?.category as
        | 'leetcode'
        | 'github'
        | 'tasks'
        | 'calendar'
        | 'exams'
        | 'jobs'
        | 'achievements') || 'leetcode';
    const result = await dispatchUserNotification({
      userId: user.id,
      category,
      dedupeKey: `test:${Date.now()}`,
      deepLinkModule: category === 'leetcode' || category === 'github' ? 'habit_alarm' : category,
      context: { count: 0, target: 1, streak: 3, title: 'Test Reminder', timeLabel: 'now' },
      bypassQuietHours: true,
      bypassDailyCap: true,
    });
    return { ...result, fcm: getFcmStatus() };
  });
}
