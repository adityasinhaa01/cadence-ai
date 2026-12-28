import { FastifyInstance } from 'fastify';
import crypto from 'node:crypto';
import { and, desc, eq } from 'drizzle-orm';
import { z } from 'zod';
import type { JobEligibilityStatus, JobPreferencesDTO, JobScanMode } from '@cadence/shared';
import { db } from '../db/index.js';
import { applications, atsBoards, events, scrapedJobs } from '../db/schema.js';
import {
  getUserSettingsMap,
  requireUser,
  resolveUserCalendarId,
  upsertUserSettings,
} from '../services/auth.js';
import { extractSkillsFromResume } from '../services/scraper.js';
import {
  ensureAtsBoardsSeeded,
  getJobCredentialStatuses,
  isSafePublicUrl,
  JOB_SOURCE_ADAPTERS,
  RESTRICTED_OR_UNSUPPORTED_SOURCES,
} from '../services/jobs/adapters.js';
import {
  cancelJobScan,
  getLatestScanStats,
  queryUserJobs,
  recoverInterruptedScans,
  retryFailedJobSources,
  startJobDiscoveryScan,
  subscribeToScanUpdates,
} from '../services/jobs/pipeline.js';
import {
  getUnifiedResumeIntelligence,
  getUserJobPreferences,
  saveUserJobPreferences,
} from '../services/jobs/resumeIntelligence.js';

const ResumeTextSchema = z.object({
  text: z.string().min(5).max(50000),
});

export async function jobRoutes(app: FastifyInstance): Promise<void> {
  void recoverInterruptedScans().catch(() => {});
  app.get('/api/jobs', async (req, reply) => {
    const user = await requireUser(req, reply);
    if (!user) return;
    const q = (req.query || {}) as Record<string, string | undefined>;
    const result = await queryUserJobs(user.id, {
      q: q.q,
      skill: q.skill,
      source: q.source,
      eligibility: (q.eligibility as JobEligibilityStatus | 'all') || 'all',
      workMode: (q.workMode as 'remote' | 'hybrid' | 'onsite' | 'all') || 'all',
      minMatch: q.minMatch ? Number(q.minMatch) : undefined,
      maxAgeDays: q.maxAgeDays ? Number(q.maxAgeDays) : undefined,
      includeHidden: q.includeHidden === 'true',
      sortBy: q.sortBy === 'newest' ? 'newest' : 'match',
      page: q.page ? Number(q.page) : 1,
      limit: q.limit === 'all' ? 'all' : q.limit ? Number(q.limit) : 50,
    });
    const scanStats = await getLatestScanStats(user.id);
    const status = scanStats
      ? {
          isRunning: scanStats.isRunning,
          currentSource: scanStats.currentSource,
          sourcesDone: scanStats.sourcesDone,
          totalSources: scanStats.totalSources,
          newJobsFound: scanStats.newJobsFound,
          startedAt: scanStats.startedAt,
        }
      : {
          isRunning: false,
          currentSource: '',
          sourcesDone: 0,
          totalSources: 0,
          newJobsFound: 0,
          startedAt: null,
        };
    return { ...result, status, scanStats };
  });

  app.get('/api/jobs/scan/stream', async (req, reply) => {
    const user = await requireUser(req, reply);
    if (!user) return;

    reply.hijack();
    const origin = req.headers.origin;
    reply.raw.writeHead(200, {
      'Content-Type': 'text/event-stream; charset=utf-8',
      'Cache-Control': 'no-cache, no-transform',
      Connection: 'keep-alive',
      ...(origin ? { 'Access-Control-Allow-Origin': origin, 'Access-Control-Allow-Credentials': 'true' } : {}),
    });

    const initial = await getLatestScanStats(user.id);
    if (initial) {
      reply.raw.write(`data: ${JSON.stringify(initial)}\n\n`);
    }

    const unsub = subscribeToScanUpdates(user.id, (stats) => {
      if (!reply.raw.writableEnded) {
        reply.raw.write(`data: ${JSON.stringify(stats)}\n\n`);
      }
    });

    req.raw.on('close', () => {
      unsub();
      if (!reply.raw.writableEnded) reply.raw.end();
    });
  });

  app.get('/api/jobs/preferences', async (req, reply) => {
    const user = await requireUser(req, reply);
    if (!user) return;
    const [preferences, intelligence] = await Promise.all([
      getUserJobPreferences(user.id),
      getUnifiedResumeIntelligence(user.id),
    ]);
    return { preferences, intelligence };
  });

  app.put('/api/jobs/preferences', async (req, reply) => {
    const user = await requireUser(req, reply);
    if (!user) return;
    const body = (req.body || {}) as Partial<JobPreferencesDTO>;
    const preferences = await saveUserJobPreferences(user.id, body);
    const intelligence = await getUnifiedResumeIntelligence(user.id);
    return { preferences, intelligence };
  });

  app.get('/api/jobs/sources', async (req, reply) => {
    const user = await requireUser(req, reply);
    if (!user) return;
    const [scanStats, boards, settingsMap] = await Promise.all([
      getLatestScanStats(user.id),
      ensureAtsBoardsSeeded(),
      getUserSettingsMap(user.id),
    ]);
    return {
      adapters: JOB_SOURCE_ADAPTERS.map((a) => ({
        id: a.id,
        name: a.name,
        status: a.status,
        supportsPagination: a.supportsPagination,
        minMode: a.minMode,
      })),
      restricted: RESTRICTED_OR_UNSUPPORTED_SOURCES,
      diagnostics: scanStats?.diagnostics || [],
      atsBoards: boards,
      credentials: getJobCredentialStatuses(settingsMap),
    };
  });

  app.post('/api/jobs/ats-boards', async (req, reply) => {
    const user = await requireUser(req, reply);
    if (!user) return;
    const parsed = z
      .object({
        provider: z.enum(['greenhouse', 'lever', 'ashby', 'smartrecruiters']),
        slug: z.string().trim().min(1).max(100),
        company: z.string().trim().min(1).max(120),
        url: z.string().trim().url().optional(),
      })
      .safeParse(req.body);
    if (!parsed.success) {
      return reply.status(400).send({ error: 'Invalid ATS board payload' });
    }
    const boardUrl =
      parsed.data.url ||
      (parsed.data.provider === 'greenhouse'
        ? `https://boards.greenhouse.io/${parsed.data.slug}`
        : parsed.data.provider === 'lever'
          ? `https://jobs.lever.co/${parsed.data.slug}`
          : parsed.data.provider === 'ashby'
            ? `https://jobs.ashbyhq.com/${parsed.data.slug}`
            : `https://careers.smartrecruiters.com/${parsed.data.slug}`);
    if (!isSafePublicUrl(boardUrl)) {
      return reply.status(400).send({ error: 'Invalid or unsafe board URL' });
    }
    const row = {
      id: `ats-${parsed.data.provider}-${parsed.data.slug.toLowerCase()}`,
      provider: parsed.data.provider,
      slug: parsed.data.slug,
      company: parsed.data.company,
      url: boardUrl,
      active: true,
      lastSyncedAt: '',
      lastStatus: 'pending',
    };
    await db.insert(atsBoards).values(row).onConflictDoNothing();
    return reply.status(201).send({ board: row });
  });

  app.post('/api/jobs/resume', async (req, reply) => {
    const user = await requireUser(req, reply);
    if (!user) return;
    const parsed = ResumeTextSchema.safeParse(req.body);
    if (!parsed.success) {
      return reply.status(400).send({ error: parsed.error.flatten() });
    }

    const { skills, extractedBy } = await extractSkillsFromResume(
      parsed.data.text,
      user.id
    );
    const skillsCsv = skills.join(', ');
    await upsertUserSettings(user.id, {
      resumeSkills: skillsCsv,
      userResumeText: parsed.data.text.slice(0, 30_000),
    });
    const intelligence = await getUnifiedResumeIntelligence(user.id);

    return { skills, resumeSkills: skillsCsv, extractedBy, intelligence };
  });

  app.post('/api/jobs/scrape', async (req, reply) => {
    const user = await requireUser(req, reply);
    if (!user) return;
    const body = (req.body || {}) as {
      mode?: JobScanMode;
      overrideQueries?: string[];
      selectedSourceIds?: string[];
    };
    const scanStats = await startJobDiscoveryScan({
      userId: user.id,
      mode: body.mode,
      overrideQueries: body.overrideQueries,
      selectedSourceIds: body.selectedSourceIds,
    });
    return {
      started: true,
      status: {
        isRunning: scanStats.isRunning,
        currentSource: scanStats.currentSource,
        sourcesDone: scanStats.sourcesDone,
        totalSources: scanStats.totalSources,
        newJobsFound: scanStats.newJobsFound,
        startedAt: scanStats.startedAt,
      },
      scanStats,
    };
  });

  app.post('/api/jobs/scrape/retry-failed', async (req, reply) => {
    const user = await requireUser(req, reply);
    if (!user) return;
    const scanStats = await retryFailedJobSources(user.id);
    return {
      started: true,
      status: {
        isRunning: scanStats.isRunning,
        currentSource: scanStats.currentSource,
        sourcesDone: scanStats.sourcesDone,
        totalSources: scanStats.totalSources,
        newJobsFound: scanStats.newJobsFound,
        startedAt: scanStats.startedAt,
      },
      scanStats,
    };
  });

  app.post('/api/jobs/scrape/stop', async (req, reply) => {
    const user = await requireUser(req, reply);
    if (!user) return;
    const scanStats = cancelJobScan(user.id);
    return {
      stopped: true,
      status: scanStats
        ? {
            isRunning: scanStats.isRunning,
            currentSource: scanStats.currentSource,
            sourcesDone: scanStats.sourcesDone,
            totalSources: scanStats.totalSources,
            newJobsFound: scanStats.newJobsFound,
            startedAt: scanStats.startedAt,
          }
        : null,
      scanStats,
    };
  });

  app.post<{ Params: { id: string } }>('/api/jobs/:id/hide', async (req, reply) => {
    const user = await requireUser(req, reply);
    if (!user) return;
    const body = (req.body || {}) as { hidden?: boolean };
    await db
      .update(scrapedJobs)
      .set({ hiddenByUser: body.hidden !== false })
      .where(and(eq(scrapedJobs.id, req.params.id), eq(scrapedJobs.userId, user.id)));
    return { ok: true };
  });

  app.delete('/api/jobs', async (req, reply) => {
    const user = await requireUser(req, reply);
    if (!user) return;
    await db.delete(scrapedJobs).where(eq(scrapedJobs.userId, user.id));
    return { ok: true };
  });

  app.post('/api/jobs/:id/save-to-crm', async (req, reply) => {
    const user = await requireUser(req, reply);
    if (!user) return;
    const { id } = req.params as { id: string };
    const [job] = await db
      .select()
      .from(scrapedJobs)
      .where(and(eq(scrapedJobs.id, id), eq(scrapedJobs.userId, user.id)));
    if (!job) {
      return reply.status(404).send({ error: 'Job not found' });
    }

    const now = new Date().toISOString();
    const appId = `app-${crypto.randomUUID().slice(0, 8)}`;
    const appRow = {
      id: appId,
      userId: user.id,
      company: job.company,
      role: job.role,
      location: job.location,
      stage: 'saved',
      oaDeadline: null,
      interviewTime: null,
      jobUrl: job.url,
      notes: `Saved from Job Scraper (${job.matchScore}% match · ${job.tags})`,
      calendarEventId: null,
      createdAt: now,
      updatedAt: now,
    };

    await db.insert(applications).values(appRow);
    await db
      .update(scrapedJobs)
      .set({ savedToCrm: true })
      .where(and(eq(scrapedJobs.id, id), eq(scrapedJobs.userId, user.id)));

    return reply.status(201).send({ application: appRow });
  });

  app.post('/api/jobs/:id/schedule-apply', async (req, reply) => {
    const user = await requireUser(req, reply);
    if (!user) return;
    const { id } = req.params as { id: string };
    const [job] = await db
      .select()
      .from(scrapedJobs)
      .where(and(eq(scrapedJobs.id, id), eq(scrapedJobs.userId, user.id)));
    if (!job) {
      return reply.status(404).send({ error: 'Job not found' });
    }

    const now = new Date();
    const start = new Date(now);
    start.setHours(Math.min(20, Math.max(10, now.getHours() + 1)), 0, 0, 0);
    const end = new Date(start.getTime() + 45 * 60_000);
    const nowIso = now.toISOString();
    const calendarId = await resolveUserCalendarId(user.id, 'scraper');

    const evtRow = {
      id: `evt-${crypto.randomUUID().slice(0, 8)}`,
      userId: user.id,
      calendarId,
      title: `Apply: ${job.role} @ ${job.company}`,
      description: `${job.location} · ${job.url}`,
      startTime: start.toISOString(),
      endTime: end.toISOString(),
      allDay: false,
      status: 'scheduled',
      sourceModule: 'scraper',
      metadataJson: JSON.stringify({ jobId: job.id }),
      createdAt: nowIso,
      updatedAt: nowIso,
    };

    await db.insert(events).values(evtRow);
    await db
      .update(scrapedJobs)
      .set({ scheduledApply: true })
      .where(and(eq(scrapedJobs.id, id), eq(scrapedJobs.userId, user.id)));

    return reply.status(201).send({ event: evtRow });
  });
}
