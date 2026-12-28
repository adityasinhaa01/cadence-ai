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
import { validateIndividualVacancy } from './vacancyValidator.js';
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
import { dispatchUserNotification } from '../notifications/engine.js';

const activeScanStats = new Map<string, JobScanStatsDTO>();
const activeControllers = new Map<string, AbortController>();
const scanListeners = new Map<string, Set<(stats: JobScanStatsDTO) => void>>();
const userPersistLocks = new Map<string, Promise<unknown>>();

async function withUserPersistLock<T>(userId: string, fn: () => Promise<T>): Promise<T> {
  const prev = userPersistLocks.get(userId) || Promise.resolve();
  let release!: () => void;
  const next = new Promise<void>((resolve) => {
    release = resolve;
  });
  userPersistLocks.set(userId, prev.then(() => next));
  try {
    await prev;
    return await fn();
  } finally {
    release();
    if (userPersistLocks.get(userId) === next) {
      userPersistLocks.delete(userId);
    }
  }
}

function reconcileScanAggregates(
  stats: JobScanStatsDTO,
  adapterIds: Set<string>
): void {
  let queriesExecuted = 0;
  let rawDiscovered = 0;
  let duplicatesMerged = 0;
  let newJobsFound = 0;
  let sourcesDone = 0;
  let sourcesSucceeded = 0;
  let sourceFailures = 0;

  for (const d of stats.diagnostics) {
    if (!adapterIds.has(d.sourceId)) continue;
    queriesExecuted += d.queriesExecuted;
    rawDiscovered += d.rawResults;
    duplicatesMerged += d.existingDuplicates ?? 0;
    newJobsFound += d.uniqueResults;
    if (d.status !== 'queued' && d.status !== 'running') {
      sourcesDone++;
    }
    if (d.status === 'completed' || d.status === 'completed_empty' || d.status === 'working') {
      sourcesSucceeded++;
    }
    if (
      d.status === 'failed' ||
      d.status === 'timed_out' ||
      d.status === 'rate_limited' ||
      d.status === 'unavailable'
    ) {
      sourceFailures++;
    }
  }

  stats.queriesExecuted = queriesExecuted;
  stats.rawDiscovered = rawDiscovered;
  stats.duplicatesMerged = duplicatesMerged;
  stats.newJobsFound = newJobsFound;
  stats.relevantUnique = newJobsFound;
  stats.sourcesDone = sourcesDone;
  stats.sourcesSucceeded = sourcesSucceeded;
  stats.sourceFailures = sourceFailures;
}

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
): Promise<{ inserted: number; merged: number; rejectedInvalid: number }> {
  if (normalizedBatch.length === 0) return { inserted: 0, merged: 0, rejectedInvalid: 0 };

  const validBatch = normalizedBatch.filter((job) =>
    validateIndividualVacancy({
      title: job.role,
      url: job.url,
      company: job.company,
      description: job.description,
      source: job.source,
      sourceJobId: job.sourceJobId,
    }).valid
  );
  const rejectedInvalid = normalizedBatch.length - validBatch.length;
  if (validBatch.length === 0) return { inserted: 0, merged: 0, rejectedInvalid };

  normalizedBatch = validBatch;

  return withUserPersistLock(userId, async () => {
    const existing = await db
      .select()
      .from(scrapedJobs)
      .where(eq(scrapedJobs.userId, userId));

    const bySourceId = new Map<string, typeof scrapedJobs.$inferSelect>();
    const byCanonicalUrl = new Map<string, typeof scrapedJobs.$inferSelect>();
    const byApplyUrl = new Map<string, typeof scrapedJobs.$inferSelect>();
    const byDedupeKey = new Map<string, typeof scrapedJobs.$inferSelect>();

    for (const row of existing) {
      if (row.sourceJobId) bySourceId.set(row.sourceJobId, row);
      const cUrl = row.canonicalUrl || canonicalizeJobUrl(row.url);
      if (cUrl) byCanonicalUrl.set(cUrl, row);
      const aUrl = row.applyUrl ? canonicalizeJobUrl(row.applyUrl) : '';
      if (aUrl) byApplyUrl.set(aUrl, row);
      const normLoc = (row.country && row.country !== 'unknown' ? row.country : row.location || 'remote')
        .toLowerCase()
        .replace(/[^a-z0-9]/g, '')
        .slice(0, 20);
      const dKey = `${row.company.toLowerCase().replace(/[^a-z0-9]/g, '')}|${row.role
        .toLowerCase()
        .replace(/[^a-z0-9]/g, '')}|${normLoc}|${row.employmentType || 'unknown'}`;
      byDedupeKey.set(dKey, row);
    }

  const now = new Date().toISOString();
  let inserted = 0;
  let merged = 0;
  const toInsert: Array<typeof scrapedJobs.$inferInsert> = [];
  const toUpdate: Array<{ id: string; set: Partial<typeof scrapedJobs.$inferInsert> }> = [];

  for (const job of normalizedBatch) {
    const match =
      (job.sourceJobId ? bySourceId.get(job.sourceJobId) : undefined) ||
      byCanonicalUrl.get(job.canonicalUrl) ||
      (job.applyUrl ? byApplyUrl.get(job.applyUrl) : undefined) ||
      byDedupeKey.get(job.dedupeKey);

    if (match) {
      merged++;
      const prevList = parseJsonArr(match.additionalSourcesJson);
      const prevSources = new Set([match.source, ...prevList]);
      const hadSource = prevSources.has(job.source);
      prevSources.add(job.source);
      const nextAdditional = Array.from(prevSources).filter((s) => s !== match.source);
      const bestDesc = job.description.length > (match.description || '').length ? job.description : match.description || '';
      const bestScore = Math.max(match.matchScore, job.matchScore);

      if (!hadSource || bestScore > match.matchScore || bestDesc.length > (match.description || '').length) {
        toUpdate.push({
          id: match.id,
          set: {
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
          },
        });
      }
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

    toInsert.push(row);
    if (row.sourceJobId) bySourceId.set(row.sourceJobId, row as typeof scrapedJobs.$inferSelect);
    byCanonicalUrl.set(job.canonicalUrl, row as typeof scrapedJobs.$inferSelect);
    if (job.applyUrl) byApplyUrl.set(job.applyUrl, row as typeof scrapedJobs.$inferSelect);
    byDedupeKey.set(job.dedupeKey, row as typeof scrapedJobs.$inferSelect);
    inserted++;
  }

  for (let i = 0; i < toInsert.length; i += 50) {
    await db
      .insert(scrapedJobs)
      .values(toInsert.slice(i, i + 50))
      .onConflictDoNothing();
  }

  // Cap per-batch metadata updates to keep Turso roundtrips fast
  for (const upd of toUpdate.slice(0, 50)) {
    await db
      .update(scrapedJobs)
      .set(upd.set)
      .where(and(eq(scrapedJobs.id, upd.id), eq(scrapedJobs.userId, userId)));
  }

  return { inserted, merged, rejectedInvalid };
  });
}

function estimatePlannedQueries(
  sourceId: string,
  mode: JobScanMode,
  queryCount: number,
  countryCount: number
): number {
  switch (sourceId) {
    case 'linkedin-guest':
      return Math.min(queryCount, mode === 'quick' ? 3 : mode === 'deep' ? 6 : 8)
        * Math.max(1, Math.min(countryCount, mode === 'quick' ? 1 : 2))
        * (mode === 'comprehensive' ? 2 : 1);
    case 'remotive':
      return mode === 'quick' ? 1 : 3;
    case 'arbeitnow':
      return mode === 'quick' ? 1 : mode === 'deep' ? 2 : 3;
    case 'remoteok':
    case 'jobicy':
      return 1;
    case 'himalayas':
      return mode === 'quick' ? 1 : mode === 'deep' ? 3 : 5;
    case 'themuse':
      return 2 * (mode === 'comprehensive' ? 3 : 2);
    case 'weworkremotely':
      return 4;
    case 'ats-registry':
      return mode === 'quick' ? 8 : mode === 'deep' ? 16 : 20;
    case 'jobspy-bridge':
      return Math.min(queryCount, mode === 'quick' ? 2 : mode === 'deep' ? 4 : 6);
    case 'adzuna':
      return mode === 'comprehensive' ? 3 : 1;
    case 'jooble':
      return Math.min(queryCount, mode === 'comprehensive' ? 3 : 2);
    case 'firecrawl-discovery':
      return Math.min(queryCount, 3);
    default:
      return 1;
  }
}

export async function recoverInterruptedScans(): Promise<number> {
  const running = await db.select().from(jobScans).where(eq(jobScans.status, 'running'));
  let updated = 0;
  for (const row of running) {
    if (!activeControllers.has(row.userId)) {
      await db
        .update(jobScans)
        .set({ status: 'interrupted', finishedAt: new Date().toISOString() })
        .where(eq(jobScans.id, row.id));
      updated++;
    }
  }
  return updated;
}

export async function retryFailedJobSources(userId: string): Promise<JobScanStatsDTO> {
  const latest = await getLatestScanStats(userId);
  const failedIds = (latest?.diagnostics || [])
    .filter((d) => ['failed', 'timed_out', 'rate_limited', 'unavailable'].includes(d.status))
    .map((d) => d.sourceId)
    .filter((id) => JOB_SOURCE_ADAPTERS.some((a) => a.id === id));

  return startJobDiscoveryScan({
    userId,
    mode: latest?.mode || 'deep',
    selectedSourceIds: failedIds.length > 0 ? failedIds : undefined,
  });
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
        status: 'queued' as const,
        queriesPlanned: estimatePlannedQueries(
          a.id,
          mode,
          queries.length,
          effectivePrefs.preferredCountries.length
        ),
        queriesExecuted: 0,
        pagesFetched: 0,
        rawResults: 0,
        uniqueResults: 0,
        existingDuplicates: 0,
        relevantResults: 0,
        durationMs: 0,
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
  const joobleApiKey = (settingsMap.joobleApiKey || process.env.JOOBLE_API_KEY || '').trim();
  const firecrawlUrls = (settingsMap.firecrawlUrls || '')
    .split(/\r?\n|,/)
    .map((u) => u.trim())
    .filter((u) => u.startsWith('http'));

  const maxAgeMs = Math.max(1, effectivePrefs.maxPostingAgeDays) * 86_400_000;
  const sourceTimeoutMs = mode === 'quick' ? 25_000 : mode === 'deep' ? 45_000 : 65_000;
  const selectedAdapterIds = new Set(selectedAdapters.map((a) => a.id));

  (async () => {
    try {
      // Independent concurrent worker pool: slow or failed adapters never starve remaining adapters
      const CONCURRENCY = 4;
      let nextIdx = 0;

      const runWorker = async () => {
        while (nextIdx < selectedAdapters.length) {
          if (controller.signal.aborted) break;
          const idx = nextIdx++;
          const adapter = selectedAdapters[idx];
          if (!adapter) break;

          const sourceStart = Date.now();
          stats.currentSource = adapter.name;
          const diag = stats.diagnostics.find((d) => d.sourceId === adapter.id);
          if (diag) diag.status = 'running';
          emitScanUpdate(userId, stats);

          const sourceController = new AbortController();
          const onParentAbort = () => sourceController.abort();
          controller.signal.addEventListener('abort', onParentAbort, { once: true });
          const timeoutHandle = setTimeout(() => sourceController.abort(), sourceTimeoutMs);

          try {
            const res = await adapter.fetch({
              queries,
              prefs: effectivePrefs,
              mode,
              firecrawlApiKey,
              joobleApiKey,
              firecrawlUrls,
              signal: sourceController.signal,
            });

            clearTimeout(timeoutHandle);
            const timedOut = sourceController.signal.aborted && !controller.signal.aborted;

            const normalizedBatch: NormalizedScoredJob[] = [];
            let rejected = 0;
            for (const raw of res.jobs) {
              if (raw.postedAt) {
                const age = Date.now() - new Date(raw.postedAt).getTime();
                if (!Number.isNaN(age) && age > maxAgeMs) {
                  rejected++;
                  continue;
                }
              }
              const norm = normalizeAndScoreJob(raw, resume, effectivePrefs);
              if (!norm || norm.eligibilityStatus === 'ineligible') {
                rejected++;
                continue;
              }
              normalizedBatch.push(norm);
            }

            const { inserted, merged } = await deduplicateAndPersistBatch(
              userId,
              normalizedBatch
            );

            stats.rejectedByEligibility += rejected;

            if (diag) {
              diag.status = timedOut ? 'timed_out' : res.status;
              diag.queriesExecuted = res.queriesExecuted;
              diag.pagesFetched = res.pagesFetched ?? res.queriesExecuted;
              diag.rawResults = res.jobs.length;
              diag.uniqueResults = inserted;
              diag.existingDuplicates = merged;
              diag.relevantResults = normalizedBatch.length;
              diag.durationMs = Date.now() - sourceStart;
              diag.error = timedOut
                ? `Timed out after ${Math.round(sourceTimeoutMs / 1000)}s`
                : res.error;
              if (diag.status === 'completed' || diag.status === 'completed_empty' || diag.status === 'working') {
                diag.lastSuccessfulScanAt = new Date().toISOString();
              }
            }
          } catch (err) {
            clearTimeout(timeoutHandle);
            const timedOut = sourceController.signal.aborted && !controller.signal.aborted;
            if (diag) {
              diag.status = timedOut ? 'timed_out' : 'failed';
              diag.durationMs = Date.now() - sourceStart;
              diag.error = timedOut
                ? `Timed out after ${Math.round(sourceTimeoutMs / 1000)}s`
                : err instanceof Error
                  ? err.message
                  : 'Adapter error';
            }
          } finally {
            controller.signal.removeEventListener('abort', onParentAbort);
            reconcileScanAggregates(stats, selectedAdapterIds);
            stats.elapsedMs = Date.now() - new Date(startedAt).getTime();
            emitScanUpdate(userId, stats);
            // Persist incremental progress so interrupted scans keep diagnostics
            await db
              .update(jobScans)
              .set({ statsJson: JSON.stringify(stats) })
              .where(eq(jobScans.id, scanId))
              .catch(() => {});
          }
        }
      };

      await Promise.all(
        Array.from({ length: Math.min(CONCURRENCY, selectedAdapters.length) }, () => runWorker())
      );
    } finally {
      for (const diag of stats.diagnostics) {
        if (diag.status === 'queued' || diag.status === 'running') {
          diag.status = 'skipped';
          diag.error = diag.error || (controller.signal.aborted ? 'Cancelled by user' : 'Skipped');
        }
      }
      reconcileScanAggregates(stats, selectedAdapterIds);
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

      if (!controller.signal.aborted && stats.newJobsFound > 0) {
        void dispatchUserNotification({
          userId,
          category: 'jobs',
          dedupeKey: `jobs:scan:${scanId}`,
          deepLinkModule: 'scraper',
          context: { count: stats.newJobsFound },
        }).catch(() => {});
      }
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
  limit?: number | 'all';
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
    // Never surface obvious aggregation/search pages unless already saved to CRM by user.
    if (
      !j.savedToCrm &&
      !validateIndividualVacancy({
        title: j.role,
        url: j.url,
        company: j.company,
        description: j.description,
        source: j.source,
        sourceJobId: j.sourceJobId,
      }).valid
    ) {
      return false;
    }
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
    filtered.sort(
      (a, b) =>
        (b.postedAt || b.scrapedAt).localeCompare(a.postedAt || a.scrapedAt) ||
        a.id.localeCompare(b.id)
    );
  } else {
    filtered.sort((a, b) => b.matchScore - a.matchScore || a.id.localeCompare(b.id));
  }

  if (filters.limit === 'all') {
    return {
      jobs: filtered,
      totalCount: filtered.length,
      totalStored: allDtos.length,
      page: 1,
      limit: filtered.length,
      hasMore: false,
    };
  }

  const page = Math.max(1, filters.page || 1);
  const limit = Math.max(1, Math.min(5000, filters.limit || 50));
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
