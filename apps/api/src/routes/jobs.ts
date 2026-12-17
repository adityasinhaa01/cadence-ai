import { FastifyInstance } from 'fastify';
import crypto from 'node:crypto';
import { desc, eq } from 'drizzle-orm';
import { z } from 'zod';
import { db } from '../db/index.js';
import { applications, events, scrapedJobs, settings } from '../db/schema.js';
import {
  extractSkillsFromResume,
  getScrapeStatus,
  startBackgroundScrape,
  stopBackgroundScrape,
} from '../services/scraper.js';

const ResumeTextSchema = z.object({
  text: z.string().min(5).max(50000),
});

export async function jobRoutes(app: FastifyInstance): Promise<void> {
  app.get('/api/jobs', async () => {
    const rows = await db
      .select()
      .from(scrapedJobs)
      .orderBy(desc(scrapedJobs.matchScore));
    return { jobs: rows, status: getScrapeStatus() };
  });

  app.post('/api/jobs/resume', async (req, reply) => {
    const parsed = ResumeTextSchema.safeParse(req.body);
    if (!parsed.success) {
      return reply.status(400).send({ error: parsed.error.flatten() });
    }

    const { skills, extractedBy } = await extractSkillsFromResume(
      parsed.data.text
    );
    const now = new Date().toISOString();
    const skillsCsv = skills.join(', ');

    await db
      .insert(settings)
      .values({ key: 'resumeSkills', value: skillsCsv, updatedAt: now })
      .onConflictDoUpdate({
        target: settings.key,
        set: { value: skillsCsv, updatedAt: now },
      });

    return { skills, resumeSkills: skillsCsv, extractedBy };
  });

  app.post('/api/jobs/scrape', async () => {
    const settingRows = await db.select().from(settings);
    const map: Record<string, string> = {};
    for (const r of settingRows) map[r.key] = r.value;

    const userSkills = (map.resumeSkills || '')
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);
    const firecrawlApiKey =
      map.firecrawlApiKey || process.env.FIRECRAWL_API_KEY || '';
    const firecrawlUrls = (map.firecrawlUrls || '')
      .split(/\r?\n|,/)
      .map((u) => u.trim())
      .filter((u) => u.startsWith('http'));

    const status = startBackgroundScrape(userSkills, {
      firecrawlApiKey,
      firecrawlUrls,
    });
    return { started: true, status };
  });

  app.post('/api/jobs/scrape/stop', async () => {
    const status = stopBackgroundScrape();
    return { stopped: true, status };
  });

  app.post('/api/jobs/:id/save-to-crm', async (req, reply) => {
    const { id } = req.params as { id: string };
    const [job] = await db
      .select()
      .from(scrapedJobs)
      .where(eq(scrapedJobs.id, id));
    if (!job) {
      return reply.status(404).send({ error: 'Job not found' });
    }

    const now = new Date().toISOString();
    const appId = `app-${crypto.randomUUID().slice(0, 8)}`;
    const appRow = {
      id: appId,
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
      .where(eq(scrapedJobs.id, id));

    return reply.status(201).send({ application: appRow });
  });

  app.post('/api/jobs/:id/schedule-apply', async (req, reply) => {
    const { id } = req.params as { id: string };
    const [job] = await db
      .select()
      .from(scrapedJobs)
      .where(eq(scrapedJobs.id, id));
    if (!job) {
      return reply.status(404).send({ error: 'Job not found' });
    }

    const now = new Date();
    const start = new Date(now);
    start.setHours(Math.min(20, Math.max(10, now.getHours() + 1)), 0, 0, 0);
    const end = new Date(start.getTime() + 45 * 60_000);
    const nowIso = now.toISOString();

    const evtRow = {
      id: `evt-${crypto.randomUUID().slice(0, 8)}`,
      calendarId: 'cal-scraper',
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
      .where(eq(scrapedJobs.id, id));

    return reply.status(201).send({ event: evtRow });
  });
}
