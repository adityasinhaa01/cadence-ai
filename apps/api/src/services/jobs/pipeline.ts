import crypto from 'node:crypto';
import { and, desc, eq } from 'drizzle-orm';
import type {
  JobEligibilityStatus,
  JobPreferencesDTO,
  JobScanMode,
  JobScanStatsDTO,
  JobSourceDiagnosticDTO,
  ScrapedJobDTO,
} from '@cadence/shared';
import { db } from '../../db/index.js';
import { jobScans, scrapedJobs } from '../../db/schema.js';
import { getUserSettingsMap } from '../auth.js';
import {
  JOB_SOURCE_ADAPTERS,
  RESTRICTED_OR_UNSUPPORTED_SOURCES,
  type JobSourceAdapter,
} from './adapters.js';
import {
  canonicalizeJobUrl,
  normalizeAndScoreJob,
  type NormalizedScoredJob,
} from './matcher.js';
import {
  getUnifiedResumeIntelligence,
  getUserJobPreferences,
} from './resumeIntelligence.js';

const activeScanStats = new Map<string, JobScanStatsDTO>();
const activeControllers = new Map<string, AbortController>();
const scanListeners = new Map<string, Set<(stats: JobScanStatsDTO) => void>>();

function emitScanUpdate(userId: string, stats: JobScanStatsDTO): void {
  const listeners = scanListeners.get(userId);
  if (!listeners) return;
  for (const fn of listeners) {
    try {
      fn({ ...stats, diagnostics: [...stats.diagnostics] });
    } catch {
      // ignore listener errors
    }
  }
}

export function subscribeToScanUpdates(
  userId: string,
  fn: (stats: JobScanStatsDTO) => void
): () => void {
  let set = scanListeners.get(userId);
  if (!set) {
    set = new Set();
    scanListeners.set(userId, set);
  }
  set.add(fn);
  return () => {
    set?.delete(fn);
    if (set && set.size === 0) scanListeners.delete(userId);
  };
}

export async function getLatestScanStats(userId: string): Promise<JobScanStatsDTO | null> {
  const live = activeScanStats.get(userId);
  if (live) {
    return {
      ...live,
      elapsedMs: live.startedAt ? Date.now() - new Date(live.startedAt).getTime() : live.elapsedMs,
    };
  }
  const rows = await db
    .select()
    .from(jobScans)
    .where(eq(jobScans.userId, userId))
    .orderBy(desc(jobScans.startedAt))
    .limit(1);
  if (!rows[0]) return null;
  try {
    return JSON.parse(rows[0].statsJson) as JobScanStatsDTO;
  } catch {
    return null;
  }
}

export function cancelJobScan(userId: string): JobScanStatsDTO | null {
  const ctrl = activeControllers.get(userId);
  if (ctrl) ctrl.abort();
  const current = activeScanStats.get(userId);
  if (current) {
    current.isRunning = false;
    current.currentSource = 'Cancelled';
    current.finishedAt = new Date().toISOString();
    emitScanUpdate(userId, current);
    return { ...current };
  }
  return null;
}

function parseJsonArr(raw: string): string[] {
  if (!raw) return [];
  try {
    const p = JSON.parse(raw);
    return Array.isArray(p) ? p.map(String) : [];
  } catch {
    return [];
  }
}

export function rowToScrapedJobDTO(row: typeof scrapedJobs.$inferSelect): ScrapedJobDTO {
  let matchExplanation: ScrapedJobDTO['matchExplanation'];
  if (row.matchExplanationJson && row.matchExplanationJson !== '{}') {
    try {
      matchExplanation = JSON.parse(row.matchExplanationJson);
    } catch {
      matchExplanation = undefined;
    }
  }
  return {
    id: row.id,
    company: row.company,
    role: row.role,
    location: row.location,
    source: row.source,
    url: row.url,
    matchScore: row.matchScore,
    isFresherFriendly: row.isFresherFriendly,
    tags: row.tags,
    savedToCrm: row.savedToCrm,
    scheduledApply: row.scheduledApply,
    postedAt: row.postedAt,
    scrapedAt: row.scrapedAt,
    sourceJobId: row.sourceJobId || undefined,
    canonicalUrl: row.canonicalUrl || undefined,
    applyUrl: row.applyUrl || undefined,
    additionalSources: parseJsonArr(row.additionalSourcesJson),
    description: row.description || undefined,
    requiredSkills: parseJsonArr(row.requiredSkillsJson),
    preferredSkills: parseJsonArr(row.preferredSkillsJson),
    experienceLevel: row.experienceLevel || undefined,
    employmentType: row.employmentType || undefined,
    workMode: row.workMode || undefined,
    country: row.country || undefined,
    remoteEligibility: (row.remoteEligibility as ScrapedJobDTO['remoteEligibility']) || undefined,
    salary: row.salary || undefined,
    eligibilityStatus: (row.eligibilityStatus as JobEligibilityStatus) || undefined,
    matchExplanation,
    isActive: row.isActive,
    hiddenByUser: row.hiddenByUser,
    firstSeenAt: row.firstSeenAt || undefined,
    lastSeenAt: row.lastSeenAt || undefined,
    lastVerifiedAt: row.lastVerifiedAt || undefined,
  };
}

export async function deduplicateAndPersistBatch(
  userId: string,
  normalizedBatch: NormalizedScoredJob[]
): Promise<{ inserted: number; merged: number }> {
  if (normalizedBatch.length === 0) return { inserted: 0, merged: 0 };

  const existing = await db
    .select()
    .from(scrapedJobs)
    .where(eq(scrapedJobs.userId, userId));

  const bySourceId = new Map<string, typeof scrapedJobs.$inferSelect>();
  const byCanonicalUrl = new Map<string, typeof scrapedJobs.$inferSelect>();
  const byDedupeKey = new Map<string, typeof scrapedJobs.$inferSelect>();

  for (const row of existing) {
    if (row.sourceJobId) bySourceId.set(row.sourceJobId, row);
    const cUrl = row.canonicalUrl || canonicalizeJobUrl(row.url);
    if (cUrl) byCanonicalUrl.set(cUrl, row);
    const dKey = `${row.company.toLowerCase().replace(/[^a-z0-9]/g, '')}|${row.role
      .toLowerCase()
      .replace(/[^a-z0-9]/g, '')}|${row.location
      .toLowerCase()
      .replace(/[^a-z0-9]/g, '')
      .slice(0, 20)}`;
    byDedupeKey.set(dKey, row);
  }

  const now = new Date().toISOString();
  let inserted = 0;
  let merged = 0;

  for (const job of normalizedBatch) {
    const match =
      (job.sourceJobId ? bySourceId.get(job.sourceJobId) : undefined) ||
      byCanonicalUrl.get(job.canonicalUrl) ||
      byDedupeKey.get(job.dedupeKey);

    if (match) {
      merged++;
      const prevSources = new Set([match.source, ...parseJsonArr(match.additionalSourcesJson)]);
      prevSources.add(job.source);
      const nextAdditional = Array.from(prevSources).filter((s) => s !== match.source);
      const bestDesc = job.description.length > (match.description || '').length ? job.description : match.description || '';
      const bestScore = Math.max(match.matchScore, job.matchScore);

      await db
        .update(scrapedJobs)
        .set({
          additionalSourcesJson: JSON.stringify(nextAdditional),
          description: bestDesc,
          matchScore: bestScore,
          eligibilityStatus: job.eligibilityStatus,
          matchExplanationJson: JSON.stringify(job.matchExplanation),
          requiredSkillsJson: JSON.stringify(job.requiredSkills),
          preferredSkillsJson: JSON.stringify(job.preferredSkills),
          tags: job.tags || match.tags,
          lastSeenAt: now,
          lastVerifiedAt: now,
          isActive: true,
        })
        .where(and(eq(scrapedJobs.id, match.id), eq(scrapedJobs.userId, userId)));
      continue;
    }

    const row: typeof scrapedJobs.$inferInsert = {
      id: `job-${crypto.randomUUID().slice(0, 8)}`,
      userId,
      company: job.company,
      role: job.role,
      location: job.location,
      source: job.source,
      url: job.url,
      matchScore: job.matchScore,
      isFresherFriendly: job.isFresherFriendly,
      tags: job.tags,
      savedToCrm: false,
      scheduledApply: false,
      postedAt: job.postedAt || now,
      scrapedAt: now,
      sourceJobId: job.sourceJobId,
      canonicalUrl: job.canonicalUrl,
      applyUrl: job.applyUrl,
      additionalSourcesJson: '[]',
      description: job.description,
      requiredSkillsJson: JSON.stringify(job.requiredSkills),
      preferredSkillsJson: JSON.stringify(job.preferredSkills),
      experienceLevel: job.experienceLevel,
      employmentType: job.employmentType,
      workMode: job.workMode,
      country: job.country,
      remoteEligibility: job.remoteEligibility,
      salary: job.salary,
      eligibilityStatus: job.eligibilityStatus,
      matchExplanationJson: JSON.stringify(job.matchExplanation),
      isActive: true,
      hiddenByUser: false,
      firstSeenAt: now,
      lastSeenAt: now,
      lastVerifiedAt: now,
    };

    await db.insert(scrapedJobs).values(row);
    if (row.sourceJobId) bySourceId.set(row.sourceJobId, row as typeof scrapedJobs.$inferSelect);
    byCanonicalUrl.set(job.canonicalUrl, row as typeof scrapedJobs.$inferSelect);
    byDedupeKey.set(job.dedupeKey, row as typeof scrapedJobs.$inferSelect);
    inserted++;
  }

  return { inserted, merged };
}

export async function startJobDiscoveryScan(params: {
  userId: string;
  mode?: JobScanMode;
  overrideQueries?: string[];
  overridePrefs?: Partial<JobPreferencesDTO>;
  selectedSourceIds?: string[];
}): Promise<JobScanStatsDTO> {
  const { userId } = params;
  const existing = activeScanStats.get(userId);
  if (existing?.isRunning) {
    return { ...existing };
  }

  const [prefs, resume, settingsMap] = await Promise.all([
    getUserJobPreferences(userId),
    getUnifiedResumeIntelligence(userId),
    getUserSettingsMap(userId),
  ]);

  const effectivePrefs: JobPreferencesDTO = {
    ...prefs,
    ...(params.overridePrefs || {}),
  };
  const mode: JobScanMode = params.mode || effectivePrefs.scanMode || 'deep';
  const queries =
    params.overrideQueries && params.overrideQueries.length > 0
      ? params.overrideQueries
      : resume.generatedQueries.length > 0
        ? resume.generatedQueries
        : ['Software Engineer Intern', 'Backend Developer', 'Fresher Software Engineer'];

  const modeRank: Record<JobScanMode, number> = { quick: 1, deep: 2, comprehensive: 3 };
  const selectedAdapters: JobSourceAdapter[] = JOB_SOURCE_ADAPTERS.filter((a) => {
    if (params.selectedSourceIds && params.selectedSourceIds.length > 0) {
      return params.selectedSourceIds.includes(a.id);
    }
    return modeRank[a.minMode] <= modeRank[mode];
  });

  const scanId = `scan-${crypto.randomUUID().slice(0, 8)}`;
  const startedAt = new Date().toISOString();
  const stats: JobScanStatsDTO = {
    scanId,
    mode,
    isRunning: true,
    currentSource: selectedAdapters[0]?.name || 'Initializing',
    sourcesDone: 0,
    totalSources: selectedAdapters.length,
    queriesExecuted: 0,
    rawDiscovered: 0,
    duplicatesMerged: 0,
    rejectedByEligibility: 0,
    relevantUnique: 0,
    newJobsFound: 0,
    sourceFailures: 0,
    elapsedMs: 0,
    startedAt,
    diagnostics: [
      ...selectedAdapters.map((a) => ({
        sourceId: a.id,
        sourceName: a.name,
        status: a.status,
        queriesExecuted: 0,
        rawResults: 0,
        uniqueResults: 0,
        relevantResults: 0,
      })),
      ...RESTRICTED_OR_UNSUPPORTED_SOURCES,
    ],
  };

  activeScanStats.set(userId, stats);
  const controller = new AbortController();
  activeControllers.set(userId, controller);

  await db.insert(jobScans).values({
    id: scanId,
    userId,
    mode,
    status: 'running',
    statsJson: JSON.stringify(stats),
    startedAt,
    finishedAt: '',
  });

  const firecrawlApiKey = (settingsMap.firecrawlApiKey || process.env.FIRECRAWL_API_KEY || '').trim();
  const firecrawlUrls = (settingsMap.firecrawlUrls || '')
    .split(/\r?\n|,/)
    .map((u) => u.trim())
    .filter((u) => u.startsWith('http'));

  const maxAgeMs = Math.max(1, effectivePrefs.maxPostingAgeDays) * 86_400_000;
  const maxRawTarget = mode === 'quick' ? 400 : mode === 'deep' ? 2000 : 10_000;

  (async () => {
    try {
      // Bounded concurrency pool (3 adapters at a time)
      const CONCURRENCY = 3;
      for (let i = 0; i < selectedAdapters.length; i += CONCURRENCY) {
        if (controller.signal.aborted || stats.rawDiscovered >= maxRawTarget) break;
        const chunk = selectedAdapters.slice(i, i + CONCURRENCY);

        await Promise.all(
          chunk.map(async (adapter) => {
            if (controller.signal.aborted) return;
            stats.currentSource = adapter.name;
            const diag = stats.diagnostics.find((d) => d.sourceId === adapter.id);
            if (diag) diag.status = 'running';
            emitScanUpdate(userId, stats);

            try {
              const res = await adapter.fetch({
                queries,
                prefs: effectivePrefs,
                mode,
                firecrawlApiKey,
                firecrawlUrls,
                signal: controller.signal,
              });

              stats.queriesExecuted += res.queriesExecuted;
              stats.rawDiscovered += res.jobs.length;
              if (res.status === 'unavailable' || res.status === 'restricted') {
                stats.sourceFailures++;
              }

              const normalizedBatch: NormalizedScoredJob[] = [];
              let rejected = 0;
              for (const raw of res.jobs) {
                if (raw.postedAt) {
                  const age = Date.now() - new Date(raw.postedAt).getTime();
                  if (!Number.isNaN(age) && age > maxAgeMs) continue;
                }
                const norm = normalizeAndScoreJob(raw, resume, effectivePrefs);
                if (!norm) {
                  rejected++;
                  continue;
                }
                if (norm.eligibilityStatus === 'ineligible') {
                  rejected++;
                  continue;
                }
                normalizedBatch.push(norm);
              }

              const { inserted, merged } = await deduplicateAndPersistBatch(
                userId,
                normalizedBatch
              );

              stats.duplicatesMerged += merged;
              stats.rejectedByEligibility += rejected;
              stats.newJobsFound += inserted;
              stats.relevantUnique += inserted;

              if (diag) {
                diag.status = res.status;
                diag.queriesExecuted = res.queriesExecuted;
                diag.rawResults = res.jobs.length;
                diag.uniqueResults = inserted;
                diag.relevantResults = normalizedBatch.length;
                diag.error = res.error;
                if (res.status === 'working') {
                  diag.lastSuccessfulScanAt = new Date().toISOString();
                }
              }
            } catch (err) {
              stats.sourceFailures++;
              if (diag) {
                diag.status = 'unavailable';
                diag.error = err instanceof Error ? err.message : 'Adapter error';
              }
            } finally {
              stats.sourcesDone++;
              stats.elapsedMs = Date.now() - new Date(startedAt).getTime();
              emitScanUpdate(userId, stats);
            }
          })
        );
      }
    } finally {
      stats.isRunning = false;
      stats.finishedAt = new Date().toISOString();
      stats.elapsedMs = Date.now() - new Date(startedAt).getTime();
      stats.currentSource = controller.signal.aborted ? 'Stopped' : 'Completed';
      activeControllers.delete(userId);
      await db
        .update(jobScans)
        .set({
          status: controller.signal.aborted ? 'cancelled' : 'completed',
          statsJson: JSON.stringify(stats),
          finishedAt: stats.finishedAt,
        })
        .where(eq(jobScans.id, scanId));
      emitScanUpdate(userId, stats);
    }
  })();

  return { ...stats };
}

export interface JobQueryFilters {
  q?: string;
  skill?: string;
  source?: string;
  eligibility?: JobEligibilityStatus | 'all';
  workMode?: 'remote' | 'hybrid' | 'onsite' | 'all';
  minMatch?: number;
  maxAgeDays?: number;
  includeHidden?: boolean;
  sortBy?: 'newest' | 'match';
  page?: number;
  limit?: number;
}

export async function queryUserJobs(userId: string, filters: JobQueryFilters = {}) {
  const rows = await db
    .select()
    .from(scrapedJobs)
    .where(eq(scrapedJobs.userId, userId))
    .orderBy(desc(scrapedJobs.matchScore));

  const allDtos = rows.map(rowToScrapedJobDTO);
  const q = (filters.q || '').trim().toLowerCase();
  const skill = (filters.skill || '').trim().toLowerCase();
  const nowMs = Date.now();

  const filtered = allDtos.filter((j) => {
    if (!filters.includeHidden && j.hiddenByUser) return false;
    if (filters.source && filters.source !== 'all' && j.source !== filters.source) return false;
    if (
      filters.eligibility &&
      filters.eligibility !== 'all' &&
      j.eligibilityStatus !== filters.eligibility
    ) {
      return false;
    }
    if (filters.workMode && filters.workMode !== 'all' && j.workMode !== filters.workMode) {
      return false;
    }
    if (typeof filters.minMatch === 'number' && j.matchScore < filters.minMatch) return false;
    if (typeof filters.maxAgeDays === 'number' && filters.maxAgeDays > 0 && j.postedAt) {
      const ageDays = (nowMs - new Date(j.postedAt).getTime()) / 86_400_000;
      if (!Number.isNaN(ageDays) && ageDays > filters.maxAgeDays) return false;
    }
    if (skill) {
      const skillsText = `${j.tags} ${(j.requiredSkills || []).join(' ')}`.toLowerCase();
      if (!skillsText.includes(skill)) return false;
    }
    if (q) {
      const hay = `${j.role} ${j.company} ${j.location} ${j.tags} ${j.source}`.toLowerCase();
      if (!q.split(/\s+/).every((tok) => hay.includes(tok))) return false;
    }
    return true;
  });

  if (filters.sortBy === 'newest') {
    filtered.sort((a, b) => (b.postedAt || b.scrapedAt).localeCompare(a.postedAt || a.scrapedAt));
  } else {
    filtered.sort((a, b) => b.matchScore - a.matchScore);
  }

  const page = Math.max(1, filters.page || 1);
  const limit = Math.max(1, Math.min(200, filters.limit || 50));
  const start = (page - 1) * limit;
  const paged = filtered.slice(start, start + limit);

  return {
    jobs: paged,
    totalCount: filtered.length,
    totalStored: allDtos.length,
    page,
    limit,
    hasMore: start + paged.length < filtered.length,
  };
}
