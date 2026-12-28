import { FastifyInstance } from 'fastify';
import crypto from 'node:crypto';
import { asc, desc, eq } from 'drizzle-orm';
import { z } from 'zod';
import type {
  AdminOverviewDTO,
  AdminUserDetailDTO,
  AdminUserSummaryDTO,
  ExamPlannedBlockDTO,
  ReleaseAnnouncementDTO,
  UserRole,
} from '@cadence/shared';
import { db } from '../db/index.js';
import {
  applications,
  calendars,
  events,
  examPlans,
  examTopics,
  habits,
  scrapedJobs,
  sessions,
  settings,
  users,
} from '../db/schema.js';
import { rowToScrapedJobDTO } from '../services/jobs/pipeline.js';
import { getUserSettingsDTO, requireAdmin } from '../services/auth.js';
import {
  getCampaignHistory,
  previewCampaign,
  sendCampaign,
} from '../services/notifications/campaigns.js';

function parsePlannedBlocks(raw: string): ExamPlannedBlockDTO[] {
  try {
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as ExamPlannedBlockDTO[]) : [];
  } catch {
    return [];
  }
}

export async function adminRoutes(app: FastifyInstance): Promise<void> {
  app.get('/api/admin/overview', async (req, reply) => {
    const admin = await requireAdmin(req, reply);
    if (!admin) return;

    const [
      allUsers,
      allSettings,
      allCalendars,
      allEvents,
      allPlans,
      allHabits,
      allApps,
      allJobs,
      allSessions,
    ] = await Promise.all([
      db.select().from(users).orderBy(asc(users.createdAt)),
      db.select().from(settings),
      db.select().from(calendars),
      db.select().from(events),
      db.select().from(examPlans),
      db.select().from(habits),
      db.select().from(applications),
      db.select().from(scrapedJobs),
      db.select().from(sessions),
    ]);

    const settingsByUser = new Map<string, Record<string, string>>();
    for (const s of allSettings) {
      const map = settingsByUser.get(s.userId) || {};
      map[s.key] = s.value;
      settingsByUser.set(s.userId, map);
    }

    let geminiConfiguredUsers = 0;
    let firecrawlConfiguredUsers = 0;

    const userSummaries: AdminUserSummaryDTO[] = allUsers.map((u) => {
      const uSet = settingsByUser.get(u.id) || {};
      const hasGeminiKey = Boolean((uSet.geminiApiKey || '').trim());
      const hasFirecrawlKey = Boolean((uSet.firecrawlApiKey || '').trim());
      if (hasGeminiKey) geminiConfiguredUsers += 1;
      if (hasFirecrawlKey) firecrawlConfiguredUsers += 1;

      const uCals = allCalendars.filter((c) => c.userId === u.id);
      const uEvents = allEvents.filter((e) => e.userId === u.id);
      const uPlans = allPlans.filter((p) => p.userId === u.id);
      const uHabits = allHabits.filter((h) => h.userId === u.id);
      const uApps = allApps.filter((a) => a.userId === u.id);
      const uJobs = allJobs.filter((j) => j.userId === u.id);
      const uSessions = allSessions.filter((s) => s.userId === u.id);

      const applicationsByStage: Record<string, number> = {
        saved: 0,
        applied: 0,
        oa_test: 0,
        interview: 0,
        offer: 0,
        rejected: 0,
      };
      for (const a of uApps) {
        applicationsByStage[a.stage] = (applicationsByStage[a.stage] || 0) + 1;
      }

      const timestamps = [
        u.createdAt,
        ...uSessions.map((s) => s.createdAt),
        ...uEvents.map((e) => e.updatedAt),
        ...uHabits.map((h) => h.updatedAt),
        ...uApps.map((a) => a.updatedAt),
        ...uPlans.map((p) => p.updatedAt),
      ].filter(Boolean);
      timestamps.sort();
      const lastActiveAt = timestamps[timestamps.length - 1] || u.createdAt;

      return {
        id: u.id,
        name: u.name,
        email: u.email,
        initials: u.initials,
        role: (u.role === 'admin' ? 'admin' : 'user') as UserRole,
        createdAt: u.createdAt,
        lastActiveAt,
        hasGeminiKey,
        hasFirecrawlKey,
        leetcodeUsername: uSet.leetcodeUsername || '',
        githubUsername: uSet.githubUsername || '',
        calendarsCount: uCals.length,
        eventsCount: uEvents.length,
        completedEventsCount: uEvents.filter((e) => e.status === 'completed').length,
        examPlansCount: uPlans.length,
        habitsCount: uHabits.length,
        maxStreak: uHabits.reduce((max, h) => Math.max(max, h.streak), 0),
        applicationsCount: uApps.length,
        applicationsByStage,
        scrapedJobsCount: uJobs.length,
        savedJobsCount: uJobs.filter((j) => j.savedToCrm).length,
      };
    });

    const overview: AdminOverviewDTO = {
      totals: {
        users: allUsers.length,
        events: allEvents.length,
        examPlans: allPlans.length,
        habits: allHabits.length,
        applications: allApps.length,
        scrapedJobs: allJobs.length,
        geminiConfiguredUsers,
        firecrawlConfiguredUsers,
      },
      users: userSummaries,
    };

    return overview;
  });

  app.get('/api/admin/users/:id', async (req, reply) => {
    const admin = await requireAdmin(req, reply);
    if (!admin) return;

    const { id } = req.params as { id: string };
    const [target] = await db.select().from(users).where(eq(users.id, id));
    if (!target) {
      return reply.status(404).send({ error: 'User not found' });
    }

    const [
      userSettings,
      uCalendars,
      uEvents,
      uPlans,
      allTopics,
      uHabits,
      uApplications,
      uJobs,
    ] = await Promise.all([
      getUserSettingsDTO(id),
      db.select().from(calendars).where(eq(calendars.userId, id)),
      db.select().from(events).where(eq(events.userId, id)).orderBy(desc(events.startTime)),
      db.select().from(examPlans).where(eq(examPlans.userId, id)),
      db.select().from(examTopics).orderBy(asc(examTopics.orderIndex)),
      db.select().from(habits).where(eq(habits.userId, id)),
      db
        .select()
        .from(applications)
        .where(eq(applications.userId, id))
        .orderBy(desc(applications.updatedAt)),
      db
        .select()
        .from(scrapedJobs)
        .where(eq(scrapedJobs.userId, id))
        .orderBy(desc(scrapedJobs.matchScore)),
    ]);

    const detail: AdminUserDetailDTO = {
      user: {
        id: target.id,
        name: target.name,
        email: target.email,
        initials: target.initials,
        role: (target.role === 'admin' ? 'admin' : 'user') as UserRole,
        createdAt: target.createdAt,
      },
      settings: {
        theme: userSettings.theme,
        accentColor: userSettings.accentColor,
        geminiModel: userSettings.geminiModel,
        hasGeminiKey: Boolean(userSettings.geminiApiKey.trim()),
        hasFirecrawlKey: Boolean(userSettings.firecrawlApiKey.trim()),
        leetcodeUsername: userSettings.leetcodeUsername,
        githubUsername: userSettings.githubUsername,
        habitWarningTime: userSettings.habitWarningTime,
        resumeSkills: userSettings.resumeSkills,
      },
      calendars: uCalendars.map((c) => ({
        ...c,
        type: c.type as AdminUserDetailDTO['calendars'][number]['type'],
      })),
      events: uEvents.map((e) => ({
        ...e,
        status: e.status as AdminUserDetailDTO['events'][number]['status'],
        sourceModule: e.sourceModule as AdminUserDetailDTO['events'][number]['sourceModule'],
      })),
      examPlans: uPlans.map((p) => ({
        ...p,
        studySourceType: p.studySourceType as AdminUserDetailDTO['examPlans'][number]['studySourceType'],
        generatedBy: p.generatedBy as AdminUserDetailDTO['examPlans'][number]['generatedBy'],
        status: p.status as AdminUserDetailDTO['examPlans'][number]['status'],
        plannedBlocks: parsePlannedBlocks(p.plannedBlocksJson),
        topics: allTopics
          .filter((t) => t.planId === p.id)
          .map((t) => ({
            ...t,
            status: t.status as AdminUserDetailDTO['examPlans'][number]['topics'][number]['status'],
          })),
      })),
      habits: uHabits.map((h) => ({
        ...h,
        type: h.type as AdminUserDetailDTO['habits'][number]['type'],
        lastStatus: h.lastStatus as AdminUserDetailDTO['habits'][number]['lastStatus'],
      })),
      applications: uApplications.map((a) => ({
        ...a,
        stage: a.stage as AdminUserDetailDTO['applications'][number]['stage'],
      })),
      scrapedJobs: uJobs.map(rowToScrapedJobDTO),
    };

    return detail;
  });

  app.patch('/api/admin/users/:id/role', async (req, reply) => {
    const admin = await requireAdmin(req, reply);
    if (!admin) return;

    const { id } = req.params as { id: string };
    const parsed = z.object({ role: z.enum(['admin', 'user']) }).safeParse(req.body);
    if (!parsed.success) {
      return reply.status(400).send({ error: parsed.error.flatten() });
    }

    if (id === admin.id && parsed.data.role !== 'admin') {
      return reply.status(400).send({ error: 'Cannot demote your own active admin account.' });
    }

    const [target] = await db.select().from(users).where(eq(users.id, id));
    if (!target) {
      return reply.status(404).send({ error: 'User not found' });
    }

    await db.update(users).set({ role: parsed.data.role }).where(eq(users.id, id));
    return { ok: true, role: parsed.data.role };
  });

  app.delete('/api/admin/users/:id', async (req, reply) => {
    const admin = await requireAdmin(req, reply);
    if (!admin) return;

    const { id } = req.params as { id: string };
    if (id === admin.id) {
      return reply
        .status(400)
        .send({ error: 'Cannot delete your own active admin account.' });
    }

    const [target] = await db.select().from(users).where(eq(users.id, id));
    if (!target) {
      return reply.status(404).send({ error: 'User not found' });
    }

    await db.delete(sessions).where(eq(sessions.userId, id));
    await db.delete(settings).where(eq(settings.userId, id));
    await db.delete(events).where(eq(events.userId, id));
    await db.delete(calendars).where(eq(calendars.userId, id));
    await db.delete(examPlans).where(eq(examPlans.userId, id));
    await db.delete(habits).where(eq(habits.userId, id));
    await db.delete(applications).where(eq(applications.userId, id));
    await db.delete(scrapedJobs).where(eq(scrapedJobs.userId, id));
    await db.delete(users).where(eq(users.id, id));

    return { ok: true };
  });

  const RELEASE_SETTING_ID = '__global__:latest_release_announcement';
  const RELEASE_SETTING_KEY = 'latest_release_announcement';

  app.get('/api/release/latest', async () => {
    const [row] = await db
      .select()
      .from(settings)
      .where(eq(settings.id, RELEASE_SETTING_ID));
    if (!row?.value) {
      return { announcement: null };
    }
    try {
      const parsed = JSON.parse(row.value) as ReleaseAnnouncementDTO;
      return { announcement: parsed?.id ? parsed : null };
    } catch {
      return { announcement: null };
    }
  });

  app.post('/api/admin/release/announce', async (req, reply) => {
    const admin = await requireAdmin(req, reply);
    if (!admin) return;

    const parsed = z
      .object({
        version: z.string().trim().min(1).max(40),
        title: z.string().trim().min(1).max(140),
        notes: z.string().trim().max(2000).default(''),
        downloadUrl: z
          .string()
          .trim()
          .max(400)
          .default('https://github.com/adityasinhaa01/cadence-ai/releases/latest'),
      })
      .safeParse(req.body);
    if (!parsed.success) {
      return reply.status(400).send({ error: parsed.error.flatten() });
    }

    const now = new Date().toISOString();
    const announcement: ReleaseAnnouncementDTO = {
      id: `rel-${crypto.randomUUID().slice(0, 8)}`,
      version: parsed.data.version,
      title: parsed.data.title,
      notes: parsed.data.notes,
      downloadUrl:
        parsed.data.downloadUrl ||
        'https://github.com/adityasinhaa01/cadence-ai/releases/latest',
      publishedAt: now,
    };

    await db
      .insert(settings)
      .values({
        id: RELEASE_SETTING_ID,
        userId: '__global__',
        key: RELEASE_SETTING_KEY,
        value: JSON.stringify(announcement),
        updatedAt: now,
      })
      .onConflictDoUpdate({
        target: settings.id,
        set: {
          value: JSON.stringify(announcement),
          updatedAt: now,
        },
      });

    return { announcement };
  });

  app.delete('/api/admin/release/announce', async (req, reply) => {
    const admin = await requireAdmin(req, reply);
    if (!admin) return;

    await db.delete(settings).where(eq(settings.id, RELEASE_SETTING_ID));
    return { ok: true };
  });

  const CampaignPayloadSchema = z.object({
    type: z.enum(['app_update', 'verification_reminder']),
    targetVersion: z.string().trim().max(40).optional(),
    milestone: z.enum(['grace_start', 'days_3', 'days_1', 'expired']).optional(),
    releaseUrl: z.string().url().max(300).optional(),
  });

  app.post('/api/admin/campaigns/preview', async (req, reply) => {
    const admin = await requireAdmin(req, reply);
    if (!admin) return;
    const parsed = CampaignPayloadSchema.safeParse(req.body);
    if (!parsed.success) {
      return reply.status(400).send({ error: parsed.error.flatten() });
    }
    const preview = await previewCampaign(parsed.data);
    return { preview };
  });

  app.get('/api/admin/campaigns/history', async (req, reply) => {
    const admin = await requireAdmin(req, reply);
    if (!admin) return;
    const history = await getCampaignHistory();
    return { history };
  });

  app.post('/api/admin/campaigns/send', async (req, reply) => {
    const admin = await requireAdmin(req, reply);
    if (!admin) return;
    const parsed = CampaignPayloadSchema.extend({
      confirm: z.literal(true),
    }).safeParse(req.body);
    if (!parsed.success) {
      return reply.status(400).send({
        error: 'Explicit confirm: true is required before sending any campaign.',
      });
    }
    const result = await sendCampaign(parsed.data);
    return { result };
  });
}
