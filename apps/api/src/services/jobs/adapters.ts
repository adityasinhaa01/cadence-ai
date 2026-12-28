import * as cheerio from 'cheerio';
import type {
  AtsBoardDTO,
  JobCredentialStatusDTO,
  JobPreferencesDTO,
  JobScanMode,
  JobSourceDiagnosticDTO,
} from '@cadence/shared';
import { db } from '../../db/index.js';
import { atsBoards } from '../../db/schema.js';
import { eq } from 'drizzle-orm';
import type { RawAdapterJob } from './matcher.js';
import { validateIndividualVacancy } from './vacancyValidator.js';

export interface AdapterFetchContext {
  queries: string[];
  prefs: JobPreferencesDTO;
  mode: JobScanMode;
  firecrawlApiKey?: string;
  firecrawlUrls?: string[];
  joobleApiKey?: string;
  signal?: AbortSignal;
}

export interface AdapterFetchResult {
  jobs: RawAdapterJob[];
  queriesExecuted: number;
  pagesFetched?: number;
  error?: string;
  status: JobSourceDiagnosticDTO['status'];
}

export interface JobSourceAdapter {
  id: string;
  name: string;
  status: JobSourceDiagnosticDTO['status'];
  supportsPagination: boolean;
  rateLimitMs: number;
  minMode: JobScanMode;
  fetch: (ctx: AdapterFetchContext) => Promise<AdapterFetchResult>;
}

const PRIVATE_IP_REGEX =
  /^(localhost|127\.|10\.|192\.168\.|172\.(1[6-9]|2\d|3[0-1])\.|169\.254\.|0\.0\.0\.0|::1)/i;

export function isSafePublicUrl(rawUrl: string): boolean {
  try {
    const u = new URL(rawUrl);
    if (u.protocol !== 'https:' && u.protocol !== 'http:') return false;
    if (PRIVATE_IP_REGEX.test(u.hostname)) return false;
    return true;
  } catch {
    return false;
  }
}

async function fetchWithBackoff(
  url: string,
  init: RequestInit & { timeoutMs?: number } = {},
  retries = 2
): Promise<Response> {
  const timeoutMs = init.timeoutMs ?? 10_000;
  let attempt = 0;
  while (true) {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), timeoutMs);
    if (init.signal) {
      init.signal.addEventListener('abort', () => ctrl.abort(), { once: true });
    }
    try {
      const res = await fetch(url, { ...init, signal: ctrl.signal });
      clearTimeout(timer);
      if (res.status === 429 && attempt < retries) {
        const retryAfter = Number(res.headers.get('retry-after') || '0');
        const delayMs = Math.min(8000, (retryAfter > 0 ? retryAfter * 1000 : 1000 * 2 ** attempt));
        await new Promise((r) => setTimeout(r, delayMs));
        attempt++;
        continue;
      }
      return res;
    } catch (err) {
      clearTimeout(timer);
      if (attempt < retries && !init.signal?.aborted) {
        await new Promise((r) => setTimeout(r, 600 * (attempt + 1)));
        attempt++;
        continue;
      }
      throw err;
    }
  }
}

export const DEFAULT_ATS_BOARDS: Array<Omit<AtsBoardDTO, 'lastSyncedAt' | 'lastStatus'>> = [
  // Ashby (verified active)
  { id: 'ats-ashby-linear', provider: 'ashby', slug: 'linear', company: 'Linear', url: 'https://jobs.ashbyhq.com/linear', active: true },
  { id: 'ats-ashby-perplexity', provider: 'ashby', slug: 'perplexity', company: 'Perplexity', url: 'https://jobs.ashbyhq.com/perplexity', active: true },
  { id: 'ats-ashby-supabase', provider: 'ashby', slug: 'supabase', company: 'Supabase', url: 'https://jobs.ashbyhq.com/supabase', active: true },
  { id: 'ats-ashby-ramp', provider: 'ashby', slug: 'ramp', company: 'Ramp', url: 'https://jobs.ashbyhq.com/ramp', active: true },
  { id: 'ats-ashby-modal', provider: 'ashby', slug: 'modal', company: 'Modal', url: 'https://jobs.ashbyhq.com/modal', active: true },
  { id: 'ats-ashby-posthog', provider: 'ashby', slug: 'posthog', company: 'PostHog', url: 'https://jobs.ashbyhq.com/posthog', active: true },
  // Greenhouse (verified active)
  { id: 'ats-gh-stripe', provider: 'greenhouse', slug: 'stripe', company: 'Stripe', url: 'https://boards.greenhouse.io/stripe', active: true },
  { id: 'ats-gh-databricks', provider: 'greenhouse', slug: 'databricks', company: 'Databricks', url: 'https://boards.greenhouse.io/databricks', active: true },
  { id: 'ats-gh-discord', provider: 'greenhouse', slug: 'discord', company: 'Discord', url: 'https://boards.greenhouse.io/discord', active: true },
  { id: 'ats-gh-figma', provider: 'greenhouse', slug: 'figma', company: 'Figma', url: 'https://boards.greenhouse.io/figma', active: true },
  { id: 'ats-gh-cloudflare', provider: 'greenhouse', slug: 'cloudflare', company: 'Cloudflare', url: 'https://boards.greenhouse.io/cloudflare', active: true },
  { id: 'ats-gh-gitlab', provider: 'greenhouse', slug: 'gitlab', company: 'GitLab', url: 'https://boards.greenhouse.io/gitlab', active: true },
  { id: 'ats-gh-mongodb', provider: 'greenhouse', slug: 'mongodb', company: 'MongoDB', url: 'https://boards.greenhouse.io/mongodb', active: true },
  { id: 'ats-gh-airtable', provider: 'greenhouse', slug: 'airtable', company: 'Airtable', url: 'https://boards.greenhouse.io/airtable', active: true },
  { id: 'ats-gh-dropbox', provider: 'greenhouse', slug: 'dropbox', company: 'Dropbox', url: 'https://boards.greenhouse.io/dropbox', active: true },
  { id: 'ats-gh-coinbase', provider: 'greenhouse', slug: 'coinbase', company: 'Coinbase', url: 'https://boards.greenhouse.io/coinbase', active: true },
  // Lever (verified active)
  { id: 'ats-lever-palantir', provider: 'lever', slug: 'palantir', company: 'Palantir', url: 'https://jobs.lever.co/palantir', active: true },
  { id: 'ats-lever-cred', provider: 'lever', slug: 'cred', company: 'CRED', url: 'https://jobs.lever.co/cred', active: true },
  // SmartRecruiters (verified active)
  { id: 'ats-sr-bosch', provider: 'smartrecruiters', slug: 'BoschGroup', company: 'Bosch', url: 'https://careers.smartrecruiters.com/BoschGroup', active: true },
];

export async function ensureAtsBoardsSeeded(): Promise<AtsBoardDTO[]> {
  const existing = await db.select().from(atsBoards);
  if (existing.length === 0) {
    for (const b of DEFAULT_ATS_BOARDS) {
      await db
        .insert(atsBoards)
        .values({ ...b, lastSyncedAt: '', lastStatus: 'pending' })
        .onConflictDoNothing();
    }
    return (await db.select().from(atsBoards)) as AtsBoardDTO[];
  }
  return existing as AtsBoardDTO[];
}

async function fetchBoardPostings(board: AtsBoardDTO, signal?: AbortSignal): Promise<RawAdapterJob[]> {
  if (board.provider === 'greenhouse') {
    const res = await fetchWithBackoff(
      `https://boards-api.greenhouse.io/v1/boards/${encodeURIComponent(board.slug)}/jobs`,
      { timeoutMs: 9000, signal }
    );
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const json = (await res.json()) as {
      jobs?: Array<{
        id?: number;
        title: string;
        content?: string;
        updated_at?: string;
        location?: { name?: string };
        absolute_url?: string;
      }>;
    };
    return (json.jobs || []).map((j) => ({
      sourceJobId: j.id ? `gh-${j.id}` : '',
      company: board.company,
      role: j.title,
      location: j.location?.name || 'Remote',
      source: 'greenhouse-ats',
      url: j.absolute_url || board.url,
      description: j.content ? cheerio.load(j.content).text().trim() : '',
      tags: 'Engineering',
      postedAt: j.updated_at,
    }));
  }

  if (board.provider === 'ashby') {
    const res = await fetchWithBackoff(
      `https://api.ashbyhq.com/posting-api/job-board/${encodeURIComponent(board.slug)}?includeCompensation=true`,
      { timeoutMs: 9000, signal }
    );
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const json = (await res.json()) as {
      jobs?: Array<{
        id?: string;
        title: string;
        location?: string;
        publishedAt?: string;
        jobUrl?: string;
        applyUrl?: string;
        department?: string;
        descriptionPlain?: string;
      }>;
    };
    return (json.jobs || []).map((j) => ({
      sourceJobId: j.id ? `ashby-${j.id}` : '',
      company: board.company,
      role: j.title,
      location: j.location || 'Remote',
      source: 'ashby-ats',
      url: j.jobUrl || board.url,
      applyUrl: j.applyUrl || j.jobUrl,
      description: j.descriptionPlain || '',
      tags: j.department || 'Engineering',
      postedAt: j.publishedAt,
    }));
  }

  if (board.provider === 'lever') {
    const res = await fetchWithBackoff(
      `https://api.lever.co/v0/postings/${encodeURIComponent(board.slug)}?mode=json`,
      { timeoutMs: 9000, signal }
    );
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const json = (await res.json()) as Array<{
      id?: string;
      text?: string;
      createdAt?: number;
      hostedUrl?: string;
      applyUrl?: string;
      descriptionPlain?: string;
      categories?: { location?: string; team?: string; commitment?: string };
    }>;
    if (!Array.isArray(json)) return [];
    return json
      .filter((j) => j.text && j.hostedUrl)
      .map((j) => ({
        sourceJobId: j.id ? `lever-${j.id}` : '',
        company: board.company,
        role: j.text!,
        location: j.categories?.location || 'Remote',
        source: 'lever-ats',
        url: j.hostedUrl!,
        applyUrl: j.applyUrl || j.hostedUrl,
        description: j.descriptionPlain || '',
        tags: [j.categories?.team, j.categories?.commitment].filter(Boolean).join(', '),
        postedAt: j.createdAt ? new Date(j.createdAt).toISOString() : undefined,
      }));
  }

  // SmartRecruiters
  const res = await fetchWithBackoff(
    `https://api.smartrecruiters.com/v1/companies/${encodeURIComponent(board.slug)}/postings?limit=100`,
    { timeoutMs: 9000, signal }
  );
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const json = (await res.json()) as {
    content?: Array<{
      id?: string;
      name?: string;
      releasedDate?: string;
      location?: { city?: string; country?: string; remote?: boolean };
      department?: { label?: string };
    }>;
  };
  return (json.content || [])
    .filter((j) => j.name && j.id)
    .map((j) => ({
      sourceJobId: `sr-${j.id}`,
      company: board.company,
      role: j.name!,
      location: j.location?.remote
        ? 'Remote'
        : [j.location?.city, j.location?.country].filter(Boolean).join(', ') || 'On-site',
      source: 'smartrecruiters-ats',
      url: `https://jobs.smartrecruiters.com/${board.slug}/${j.id}`,
      tags: j.department?.label || 'Engineering',
      postedAt: j.releasedDate,
    }));
}

export const JOB_SOURCE_ADAPTERS: JobSourceAdapter[] = [
  {
    id: 'linkedin-guest',
    name: 'LinkedIn Public Guest',
    status: 'working',
    supportsPagination: true,
    rateLimitMs: 500,
    minMode: 'quick',
    fetch: async (ctx) => {
      const queries = ctx.queries.slice(0, ctx.mode === 'quick' ? 3 : ctx.mode === 'deep' ? 6 : 8);
      const locs = ctx.prefs.preferredCountries.slice(0, ctx.mode === 'quick' ? 1 : 2);
      const pages = ctx.mode === 'comprehensive' ? [0, 25] : [0];
      const jobs: RawAdapterJob[] = [];
      let executed = 0;
      let pagesFetched = 0;
      let failures = 0;
      let rateLimited = 0;

      for (const q of queries) {
        for (const loc of locs) {
          for (const start of pages) {
            if (ctx.signal?.aborted) break;
            executed++;
            try {
              const url = `https://www.linkedin.com/jobs-guest/jobs/api/seeMoreJobPostings/search?keywords=${encodeURIComponent(
                q
              )}&location=${encodeURIComponent(loc)}&sortBy=DD&start=${start}`;
              const res = await fetchWithBackoff(url, {
                headers: {
                  'User-Agent': 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 Chrome/126.0.0.0 Safari/537.36',
                },
                timeoutMs: 9000,
                signal: ctx.signal,
              });
              if (res.status === 429) {
                rateLimited++;
                failures++;
                continue;
              }
              if (!res.ok) {
                failures++;
                continue;
              }
              pagesFetched++;
              const html = await res.text();
              const $ = cheerio.load(html);
              $('li').each((_, el) => {
                const role = $(el).find('h3.base-search-card__title').text().trim();
                const company = $(el).find('h4.base-search-card__subtitle').text().trim();
                const jobLoc = $(el).find('span.job-search-card__location').text().trim();
                const dt = $(el).find('time').attr('datetime');
                const link = $(el).find('a.base-card__full-link').attr('href') || $(el).find('a').attr('href') || '';
                if (role && company && link) {
                  jobs.push({
                    company,
                    role,
                    location: jobLoc || loc,
                    source: 'linkedin',
                    url: link.split('?')[0],
                    tags: q,
                    postedAt: dt,
                  });
                }
              });
            } catch {
              failures++;
            }
          }
        }
      }
      if (executed === 0) return { jobs, queriesExecuted: 0, pagesFetched: 0, status: 'skipped', error: 'No queries planned' };
      if (jobs.length === 0 && rateLimited > 0) {
        return { jobs, queriesExecuted: executed, pagesFetched, status: 'rate_limited', error: 'LinkedIn guest endpoint rate-limited (HTTP 429)' };
      }
      if (jobs.length === 0 && failures === executed) {
        return { jobs, queriesExecuted: executed, pagesFetched, status: 'failed', error: 'All LinkedIn guest queries failed' };
      }
      return {
        jobs,
        queriesExecuted: executed,
        pagesFetched,
        status: jobs.length > 0 ? 'completed' : 'completed_empty',
      };
    },
  },
  {
    id: 'remotive',
    name: 'Remotive API',
    status: 'working',
    supportsPagination: false,
    rateLimitMs: 300,
    minMode: 'quick',
    fetch: async (ctx) => {
      const cats = ctx.mode === 'quick' ? ['software-dev'] : ['software-dev', 'data', 'devops-sysadmin'];
      const jobs: RawAdapterJob[] = [];
      let pagesFetched = 0;
      let failures = 0;
      for (const cat of cats) {
        if (ctx.signal?.aborted) break;
        try {
          const res = await fetchWithBackoff(
            `https://remotive.com/api/remote-jobs?category=${encodeURIComponent(cat)}&limit=100`,
            { timeoutMs: 9000, signal: ctx.signal }
          );
          if (!res.ok) {
            failures++;
            continue;
          }
          pagesFetched++;
          const json = (await res.json()) as {
            jobs?: Array<{
              id?: number;
              title: string;
              company_name: string;
              candidate_required_location?: string;
              publication_date?: string;
              description?: string;
              salary?: string;
              url: string;
              tags?: string[];
            }>;
          };
          for (const j of json.jobs || []) {
            jobs.push({
              sourceJobId: j.id ? `remotive-${j.id}` : '',
              company: j.company_name || 'Unknown',
              role: cheerio.load(j.title || '').text().trim(),
              location: j.candidate_required_location || 'Remote',
              source: 'remotive',
              url: j.url,
              description: j.description ? cheerio.load(j.description).text().trim() : '',
              salary: j.salary || '',
              tags: (j.tags || []).join(', '),
              postedAt: j.publication_date,
            });
          }
        } catch {
          failures++;
        }
      }
      if (jobs.length === 0 && failures === cats.length) {
        return { jobs, queriesExecuted: cats.length, pagesFetched, status: 'failed', error: 'Remotive API requests failed' };
      }
      return { jobs, queriesExecuted: cats.length, pagesFetched, status: jobs.length > 0 ? 'completed' : 'completed_empty' };
    },
  },
  {
    id: 'arbeitnow',
    name: 'Arbeitnow Job Board API',
    status: 'working',
    supportsPagination: true,
    rateLimitMs: 300,
    minMode: 'quick',
    fetch: async (ctx) => {
      const pages = ctx.mode === 'quick' ? [1] : ctx.mode === 'deep' ? [1, 2] : [1, 2, 3];
      const jobs: RawAdapterJob[] = [];
      let pagesFetched = 0;
      let failures = 0;
      for (const page of pages) {
        if (ctx.signal?.aborted) break;
        try {
          const res = await fetchWithBackoff(`https://www.arbeitnow.com/api/job-board-api?page=${page}`, {
            timeoutMs: 9000,
            signal: ctx.signal,
          });
          if (!res.ok) {
            failures++;
            continue;
          }
          pagesFetched++;
          const json = (await res.json()) as {
            data?: Array<{
              slug?: string;
              title: string;
              company_name: string;
              location?: string;
              description?: string;
              created_at?: number;
              url: string;
              tags?: string[];
            }>;
          };
          for (const j of json.data || []) {
            jobs.push({
              sourceJobId: j.slug ? `arbeit-${j.slug}` : '',
              company: j.company_name || 'Unknown',
              role: cheerio.load(j.title || '').text().trim(),
              location: j.location || 'Remote',
              source: 'arbeitnow',
              url: j.url,
              description: j.description ? cheerio.load(j.description).text().trim() : '',
              tags: (j.tags || []).join(', '),
              postedAt: j.created_at ? new Date(j.created_at * 1000).toISOString() : undefined,
            });
          }
        } catch {
          failures++;
        }
      }
      if (jobs.length === 0 && failures === pages.length) {
        return { jobs, queriesExecuted: pages.length, pagesFetched, status: 'failed', error: 'Arbeitnow API requests failed' };
      }
      return { jobs, queriesExecuted: pages.length, pagesFetched, status: jobs.length > 0 ? 'completed' : 'completed_empty' };
    },
  },
  {
    id: 'remoteok',
    name: 'RemoteOK Public API',
    status: 'working',
    supportsPagination: false,
    rateLimitMs: 300,
    minMode: 'quick',
    fetch: async (ctx) => {
      try {
        const res = await fetchWithBackoff('https://remoteok.com/api', {
          headers: { 'User-Agent': 'Cadence-App/0.2' },
          timeoutMs: 9000,
          signal: ctx.signal,
        });
        if (res.status === 429) return { jobs: [], queriesExecuted: 1, pagesFetched: 0, status: 'rate_limited', error: 'HTTP 429 rate limited' };
        if (!res.ok) return { jobs: [], queriesExecuted: 1, pagesFetched: 0, status: res.status === 403 ? 'restricted' : 'failed', error: `HTTP ${res.status}` };
        const json = (await res.json()) as Array<{
          id?: string;
          position?: string;
          company?: string;
          location?: string;
          description?: string;
          date?: string;
          url?: string;
          tags?: string[];
        }>;
        const jobs: RawAdapterJob[] = (Array.isArray(json) ? json : [])
          .filter((j) => j.position && j.url)
          .slice(0, 150)
          .map((j) => ({
            sourceJobId: j.id ? `rok-${j.id}` : '',
            company: j.company || 'Unknown',
            role: cheerio.load(j.position || '').text().trim(),
            location: j.location || 'Remote',
            source: 'remoteok',
            url: j.url!,
            description: j.description ? cheerio.load(j.description).text().trim() : '',
            tags: (j.tags || []).join(', '),
            postedAt: j.date,
          }));
        return { jobs, queriesExecuted: 1, pagesFetched: 1, status: jobs.length > 0 ? 'completed' : 'completed_empty' };
      } catch (err) {
        return { jobs: [], queriesExecuted: 1, pagesFetched: 0, status: 'failed', error: err instanceof Error ? err.message : 'Failed' };
      }
    },
  },
  {
    id: 'himalayas',
    name: 'Himalayas API',
    status: 'working',
    supportsPagination: true,
    rateLimitMs: 300,
    minMode: 'quick',
    fetch: async (ctx) => {
      const offsets = ctx.mode === 'quick' ? [0] : ctx.mode === 'deep' ? [0, 50, 100] : [0, 50, 100, 150, 200];
      const jobs: RawAdapterJob[] = [];
      let pagesFetched = 0;
      let failures = 0;
      for (const offset of offsets) {
        if (ctx.signal?.aborted) break;
        try {
          const res = await fetchWithBackoff(`https://himalayas.app/jobs/api?limit=50&offset=${offset}`, {
            timeoutMs: 9000,
            signal: ctx.signal,
          });
          if (!res.ok) {
            failures++;
            continue;
          }
          pagesFetched++;
          const json = (await res.json()) as {
            jobs?: Array<{
              title: string;
              companyName: string;
              locationRestrictions?: string[];
              description?: string;
              pubDate?: number | string;
              applicationLink?: string;
              guid?: string;
              categories?: string[];
            }>;
          };
          for (const j of json.jobs || []) {
            jobs.push({
              company: j.companyName || 'Unknown',
              role: cheerio.load(j.title || '').text().trim(),
              location: (j.locationRestrictions || []).join(', ') || 'Remote',
              source: 'himalayas',
              url: j.applicationLink || j.guid || 'https://himalayas.app/jobs',
              description: j.description ? cheerio.load(j.description).text().trim() : '',
              tags: (j.categories || []).join(', '),
              postedAt: typeof j.pubDate === 'number' ? new Date(j.pubDate * 1000).toISOString() : j.pubDate,
            });
          }
        } catch {
          failures++;
        }
      }
      if (jobs.length === 0 && failures === offsets.length) {
        return { jobs, queriesExecuted: offsets.length, pagesFetched, status: 'failed', error: 'Himalayas API requests failed' };
      }
      return { jobs, queriesExecuted: offsets.length, pagesFetched, status: jobs.length > 0 ? 'completed' : 'completed_empty' };
    },
  },
  {
    id: 'jobicy',
    name: 'Jobicy Remote API',
    status: 'working',
    supportsPagination: false,
    rateLimitMs: 300,
    minMode: 'quick',
    fetch: async (ctx) => {
      try {
        const res = await fetchWithBackoff('https://jobicy.com/api/v2/remote-jobs?count=100&industry=dev', {
          timeoutMs: 9000,
          signal: ctx.signal,
        });
        if (res.status === 429) return { jobs: [], queriesExecuted: 1, pagesFetched: 0, status: 'rate_limited', error: 'HTTP 429 rate limited' };
        if (!res.ok) return { jobs: [], queriesExecuted: 1, pagesFetched: 0, status: res.status === 403 ? 'restricted' : 'failed', error: `HTTP ${res.status}` };
        const json = (await res.json()) as {
          jobs?: Array<{
            id?: number;
            jobTitle: string;
            companyName: string;
            jobGeo?: string;
            jobDescription?: string;
            pubDate?: string;
            url: string;
            jobType?: string[];
          }>;
        };
        const jobs: RawAdapterJob[] = (json.jobs || []).map((j) => ({
          sourceJobId: j.id ? `jobicy-${j.id}` : '',
          company: j.companyName || 'Unknown',
          role: cheerio.load(j.jobTitle || '').text().trim(),
          location: j.jobGeo || 'Remote',
          source: 'jobicy',
          url: j.url,
          description: j.jobDescription ? cheerio.load(j.jobDescription).text().trim() : '',
          tags: (j.jobType || []).join(', '),
          postedAt: j.pubDate,
        }));
        return { jobs, queriesExecuted: 1, pagesFetched: 1, status: jobs.length > 0 ? 'completed' : 'completed_empty' };
      } catch (err) {
        return { jobs: [], queriesExecuted: 1, pagesFetched: 0, status: 'failed', error: err instanceof Error ? err.message : 'Failed' };
      }
    },
  },
  {
    id: 'themuse',
    name: 'The Muse Public API',
    status: 'working',
    supportsPagination: true,
    rateLimitMs: 300,
    minMode: 'deep',
    fetch: async (ctx) => {
      const levels = ['Internship', 'Entry Level'];
      const pages = ctx.mode === 'comprehensive' ? [1, 2, 3] : [1, 2];
      const jobs: RawAdapterJob[] = [];
      let executed = 0;
      let pagesFetched = 0;
      let restrictedCount = 0;
      let failures = 0;
      for (const lvl of levels) {
        for (const page of pages) {
          if (ctx.signal?.aborted) break;
          executed++;
          try {
            const res = await fetchWithBackoff(
              `https://www.themuse.com/api/public/jobs?category=Software%20Engineering&level=${encodeURIComponent(
                lvl
              )}&page=${page}`,
              { timeoutMs: 9000, signal: ctx.signal }
            );
            if (res.status === 403) {
              restrictedCount++;
              failures++;
              continue;
            }
            if (!res.ok) {
              failures++;
              continue;
            }
            const text = await res.text();
            if (text.includes('Just a moment') || !text.trim().startsWith('{')) {
              restrictedCount++;
              failures++;
              continue;
            }
            pagesFetched++;
            const json = JSON.parse(text) as {
              results?: Array<{
                id?: number;
                name: string;
                contents?: string;
                publication_date?: string;
                company?: { name?: string };
                locations?: Array<{ name?: string }>;
                refs?: { landing_page?: string };
                levels?: Array<{ name?: string }>;
              }>;
            };
            for (const j of json.results || []) {
              jobs.push({
                sourceJobId: j.id ? `muse-${j.id}` : '',
                company: j.company?.name || 'Unknown',
                role: j.name || 'Software Engineer',
                location: j.locations?.[0]?.name || 'Remote',
                source: 'themuse',
                url: j.refs?.landing_page || 'https://www.themuse.com/jobs',
                description: j.contents ? cheerio.load(j.contents).text().trim() : '',
                tags: (j.levels || []).map((l) => l.name).filter(Boolean).join(', '),
                postedAt: j.publication_date,
              });
            }
          } catch {
            failures++;
          }
        }
      }
      if (jobs.length === 0 && restrictedCount > 0) {
        return {
          jobs,
          queriesExecuted: executed,
          pagesFetched,
          status: 'restricted',
          error: 'Cloudflare anti-bot protection blocks automated API access (HTTP 403)',
        };
      }
      if (jobs.length === 0 && failures === executed) {
        return { jobs, queriesExecuted: executed, pagesFetched, status: 'failed', error: 'The Muse API requests failed' };
      }
      return { jobs, queriesExecuted: executed, pagesFetched, status: jobs.length > 0 ? 'completed' : 'completed_empty' };
    },
  },
  {
    id: 'weworkremotely',
    name: 'WeWorkRemotely RSS',
    status: 'working',
    supportsPagination: false,
    rateLimitMs: 300,
    minMode: 'deep',
    fetch: async (ctx) => {
      const feeds = [
        'https://weworkremotely.com/categories/remote-programming-jobs.rss',
        'https://weworkremotely.com/categories/remote-full-stack-programming-jobs.rss',
        'https://weworkremotely.com/categories/remote-front-end-programming-jobs.rss',
        'https://weworkremotely.com/categories/remote-back-end-programming-jobs.rss',
      ];
      const jobs: RawAdapterJob[] = [];
      let pagesFetched = 0;
      let failures = 0;
      for (const rssUrl of feeds) {
        if (ctx.signal?.aborted) break;
        try {
          const res = await fetchWithBackoff(rssUrl, { timeoutMs: 9000, signal: ctx.signal });
          if (!res.ok) {
            failures++;
            continue;
          }
          pagesFetched++;
          const xml = await res.text();
          const $ = cheerio.load(xml, { xmlMode: true });
          $('item').each((_, el) => {
            const rawTitle = $(el).find('title').text().trim();
            const link = $(el).find('link').text().trim();
            const pubDate = $(el).find('pubDate').text().trim();
            const desc = cheerio.load($(el).find('description').text() || '').text().trim();
            if (!rawTitle || !link) return;
            const parts = rawTitle.split(':');
            const company = parts.length > 1 ? parts[0].trim() : 'Remote Company';
            const role = parts.length > 1 ? parts.slice(1).join(':').trim() : rawTitle;
            jobs.push({
              company,
              role,
              location: 'Remote',
              source: 'weworkremotely',
              url: link,
              description: desc,
              tags: 'Programming',
              postedAt: pubDate,
            });
          });
        } catch {
          failures++;
        }
      }
      if (jobs.length === 0 && failures === feeds.length) {
        return { jobs, queriesExecuted: feeds.length, pagesFetched, status: 'failed', error: 'WeWorkRemotely RSS feeds failed' };
      }
      return { jobs, queriesExecuted: feeds.length, pagesFetched, status: jobs.length > 0 ? 'completed' : 'completed_empty' };
    },
  },
  {
    id: 'ats-registry',
    name: 'Public ATS Boards (Greenhouse, Ashby, Lever, SmartRecruiters)',
    status: 'working',
    supportsPagination: false,
    rateLimitMs: 150,
    minMode: 'quick',
    fetch: async (ctx) => {
      const boards = (await ensureAtsBoardsSeeded())
        .filter((b) => b.active && b.lastStatus !== 'HTTP 404')
        .sort((a, b) => (a.lastStatus === 'ok' ? -1 : 1) - (b.lastStatus === 'ok' ? -1 : 1));
      const limit = ctx.mode === 'quick' ? 8 : ctx.mode === 'deep' ? 16 : boards.length;
      const selected = boards.slice(0, limit);
      const jobs: RawAdapterJob[] = [];
      let failures = 0;
      let pagesFetched = 0;

      // Bounded concurrency of 4 across ATS boards
      for (let i = 0; i < selected.length; i += 4) {
        if (ctx.signal?.aborted) break;
        const batch = selected.slice(i, i + 4);
        const results = await Promise.all(
          batch.map(async (b) => {
            try {
              const postings = await fetchBoardPostings(b, ctx.signal);
              pagesFetched++;
              await db
                .update(atsBoards)
                .set({ lastSyncedAt: new Date().toISOString(), lastStatus: 'ok' })
                .where(eq(atsBoards.id, b.id));
              return postings;
            } catch (err) {
              failures++;
              await db
                .update(atsBoards)
                .set({
                  lastSyncedAt: new Date().toISOString(),
                  lastStatus: err instanceof Error ? err.message.slice(0, 60) : 'error',
                })
                .where(eq(atsBoards.id, b.id));
              return [];
            }
          })
        );
        for (const r of results) jobs.push(...r);
      }

      if (selected.length === 0) {
        return { jobs, queriesExecuted: 0, pagesFetched: 0, status: 'skipped', error: 'No active ATS boards' };
      }
      return {
        jobs,
        queriesExecuted: selected.length,
        pagesFetched,
        status: failures === selected.length ? 'failed' : jobs.length > 0 ? 'completed' : 'completed_empty',
        error: failures > 0 ? `${failures}/${selected.length} boards failed` : undefined,
      };
    },
  },
  {
    id: 'jobspy-bridge',
    name: 'Python JobSpy (Indeed, Google, Naukri, Glassdoor)',
    status: 'working',
    supportsPagination: true,
    rateLimitMs: 1000,
    minMode: 'quick',
    fetch: async (ctx) => {
      const baseUrl = process.env.LOCAL_JOB_SCRAPER_URL || 'http://127.0.0.1:8000/jobs/search';
      const sep = baseUrl.includes('?') ? '&' : '?';
      const healthUrl = baseUrl.replace(/\/jobs\/search.*$/, '/health');

      try {
        const h = await fetchWithBackoff(healthUrl, { timeoutMs: 2500, signal: ctx.signal }, 0);
        if (!h.ok) return { jobs: [], queriesExecuted: 0, status: 'unavailable', error: 'JobSpy bridge unhealthy' };
      } catch {
        return {
          jobs: [],
          queriesExecuted: 0,
          status: 'unavailable',
          error: 'JobSpy bridge not running on 127.0.0.1:8000',
        };
      }

      const queries = ctx.queries.slice(0, ctx.mode === 'quick' ? 2 : ctx.mode === 'deep' ? 4 : 6);
      const resultsWanted = ctx.mode === 'quick' ? 40 : ctx.mode === 'deep' ? 75 : 100;
      const hoursOld = Math.min(720, Math.max(24, ctx.prefs.maxPostingAgeDays * 24));
      const country = ctx.prefs.preferredCountries.find((c) => c.toLowerCase() !== 'remote') || 'India';
      const jobs: RawAdapterJob[] = [];

      let pagesFetched = 0;
      let failures = 0;
      for (const q of queries) {
        if (ctx.signal?.aborted) break;
        const jobType = /\bintern\b/i.test(q) ? 'internship' : 'fulltime';
        const url = `${baseUrl}${sep}q=${encodeURIComponent(q)}&location=${encodeURIComponent(
          country
        )}&country=${encodeURIComponent(country)}&job_type=${jobType}&hours_old=${hoursOld}&results_wanted=${resultsWanted}`;
        try {
          const res = await fetchWithBackoff(url, { timeoutMs: 30_000, signal: ctx.signal }, 1);
          if (!res.ok) {
            failures++;
            continue;
          }
          pagesFetched++;
          const payload = (await res.json()) as
            | Array<Record<string, unknown>>
            | { jobs?: Array<Record<string, unknown>> };
          const rows = Array.isArray(payload) ? payload : payload.jobs || [];
          for (const j of rows) {
            jobs.push({
              sourceJobId: String(j.sourceJobId || ''),
              company: String(j.company || 'Unknown'),
              role: String(j.title || 'Software Engineer'),
              location: String(j.location || country),
              source: String(j.source || 'jobspy'),
              url: String(j.url || ''),
              applyUrl: String(j.applyUrl || j.url || ''),
              description: String(j.description || ''),
              salary: String(j.salary || ''),
              postedAt: String(j.postedAt || ''),
            });
          }
        } catch {
          failures++;
        }
      }

      if (jobs.length === 0 && failures === queries.length) {
        return { jobs, queriesExecuted: queries.length, pagesFetched, status: 'failed', error: 'All JobSpy queries failed' };
      }
      return { jobs, queriesExecuted: queries.length, pagesFetched, status: jobs.length > 0 ? 'completed' : 'completed_empty' };
    },
  },
  {
    id: 'adzuna',
    name: 'Adzuna Official API',
    status: process.env.ADZUNA_APP_ID && process.env.ADZUNA_APP_KEY ? 'working' : 'credential_required',
    supportsPagination: true,
    rateLimitMs: 500,
    minMode: 'deep',
    fetch: async (ctx) => {
      const appId = process.env.ADZUNA_APP_ID?.trim();
      const appKey = process.env.ADZUNA_APP_KEY?.trim();
      if (!appId || !appKey) {
        return {
          jobs: [],
          queriesExecuted: 0,
          status: 'credential_required',
          error: 'Requires ADZUNA_APP_ID and ADZUNA_APP_KEY',
        };
      }
      const jobs: RawAdapterJob[] = [];
      const pages = ctx.mode === 'comprehensive' ? [1, 2, 3] : [1];
      let pagesFetched = 0;
      let failures = 0;
      for (const page of pages) {
        if (ctx.signal?.aborted) break;
        const q = ctx.queries[0] || 'software engineer';
        const url = `https://api.adzuna.com/v1/api/jobs/in/search/${page}?app_id=${encodeURIComponent(
          appId
        )}&app_key=${encodeURIComponent(appKey)}&what=${encodeURIComponent(q)}&results_per_page=50`;
        try {
          const res = await fetchWithBackoff(url, { timeoutMs: 9000, signal: ctx.signal });
          if (!res.ok) {
            failures++;
            continue;
          }
          pagesFetched++;
          const json = (await res.json()) as {
            results?: Array<{
              id?: string;
              title?: string;
              description?: string;
              created?: string;
              redirect_url?: string;
              company?: { display_name?: string };
              location?: { display_name?: string };
            }>;
          };
          for (const j of json.results || []) {
            if (!j.title || !j.redirect_url) continue;
            jobs.push({
              sourceJobId: j.id ? `adzuna-${j.id}` : '',
              company: j.company?.display_name || 'Company',
              role: j.title,
              location: j.location?.display_name || 'India',
              source: 'adzuna',
              url: j.redirect_url,
              description: j.description || '',
              postedAt: j.created,
            });
          }
        } catch {
          failures++;
        }
      }
      if (jobs.length === 0 && failures === pages.length) {
        return { jobs, queriesExecuted: pages.length, pagesFetched, status: 'failed', error: 'Adzuna API requests failed' };
      }
      return { jobs, queriesExecuted: pages.length, pagesFetched, status: jobs.length > 0 ? 'completed' : 'completed_empty' };
    },
  },
  {
    id: 'jooble',
    name: 'Jooble Official API',
    status: process.env.JOOBLE_API_KEY ? 'ready' : 'credential_required',
    supportsPagination: true,
    rateLimitMs: 500,
    minMode: 'deep',
    fetch: async (ctx) => {
      const apiKey = (ctx.joobleApiKey || process.env.JOOBLE_API_KEY || '').trim();
      if (!apiKey) {
        return {
          jobs: [],
          queriesExecuted: 0,
          pagesFetched: 0,
          status: 'credential_required',
          error: 'Requires JOOBLE_API_KEY',
        };
      }
      const queries = ctx.queries.slice(0, ctx.mode === 'comprehensive' ? 3 : 2);
      const location = ctx.prefs.preferredCountries[0] || 'India';
      const jobs: RawAdapterJob[] = [];
      let pagesFetched = 0;
      let failures = 0;
      for (const q of queries) {
        if (ctx.signal?.aborted) break;
        try {
          const res = await fetchWithBackoff(
            `https://jooble.org/api/${encodeURIComponent(apiKey)}`,
            {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ keywords: q, location, page: '1' }),
              timeoutMs: 9000,
              signal: ctx.signal,
            }
          );
          if (!res.ok) {
            failures++;
            continue;
          }
          pagesFetched++;
          const json = (await res.json()) as {
            jobs?: Array<{
              id?: string | number;
              title?: string;
              location?: string;
              snippet?: string;
              salary?: string;
              company?: string;
              link?: string;
              updated?: string;
            }>;
          };
          for (const j of json.jobs || []) {
            if (!j.title || !j.link) continue;
            jobs.push({
              sourceJobId: j.id ? `jooble-${j.id}` : '',
              company: j.company || 'Company',
              role: cheerio.load(j.title).text().trim(),
              location: j.location || location,
              source: 'jooble',
              url: j.link,
              description: j.snippet ? cheerio.load(j.snippet).text().trim() : '',
              salary: j.salary || '',
              postedAt: j.updated,
            });
          }
        } catch {
          failures++;
        }
      }
      if (jobs.length === 0 && failures === queries.length) {
        return { jobs, queriesExecuted: queries.length, pagesFetched, status: 'failed', error: 'Jooble API requests failed' };
      }
      return { jobs, queriesExecuted: queries.length, pagesFetched, status: jobs.length > 0 ? 'completed' : 'completed_empty' };
    },
  },
  {
    id: 'firecrawl-discovery',
    name: 'Firecrawl Web & Career Discovery',
    status: 'credential_required',
    supportsPagination: false,
    rateLimitMs: 1000,
    minMode: 'deep',
    fetch: async (ctx) => {
      const key = (ctx.firecrawlApiKey || process.env.FIRECRAWL_API_KEY || '').trim();
      if (!key) {
        return {
          jobs: [],
          queriesExecuted: 0,
          status: 'credential_required',
          error: 'Requires Firecrawl API key in Settings',
        };
      }
      const budget = Math.max(1, Math.min(20, ctx.prefs.firecrawlCreditBudget || 10));
      const queries = ctx.queries.slice(0, Math.min(3, budget));
      const jobs: RawAdapterJob[] = [];
      let used = 0;

      for (const q of queries) {
        if (used >= budget || ctx.signal?.aborted) break;
        used++;
        try {
          const res = await fetchWithBackoff(
            'https://api.firecrawl.dev/v2/search',
            {
              method: 'POST',
              headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${key}` },
              body: JSON.stringify({ query: `${q} ${ctx.prefs.preferredCountries[0] || 'India'}`, limit: 15, tbs: 'qdr:w' }),
              timeoutMs: 15_000,
              signal: ctx.signal,
            },
            1
          );
          if (!res.ok) continue;
          const json = (await res.json()) as {
            data?:
              | Array<{ url?: string; title?: string; description?: string }>
              | { web?: Array<{ url?: string; title?: string; description?: string }> };
          };
          const items = Array.isArray(json.data) ? json.data : json.data?.web || [];
          for (const item of items) {
            if (!item.url || !item.title || !isSafePublicUrl(item.url)) continue;
            if (
              !validateIndividualVacancy({
                title: item.title,
                url: item.url,
                description: item.description,
                source: 'firecrawl-search',
              }).valid
            ) {
              continue;
            }
            let company = 'Web Search';
            try {
              company = new URL(item.url).hostname.replace(/^www\./, '');
            } catch {
              // ignore
            }
            jobs.push({
              company,
              role: item.title.slice(0, 140),
              location: /india/i.test(`${item.title} ${item.description || ''}`) ? 'India' : 'Remote / Global',
              source: 'firecrawl-search',
              url: item.url,
              description: item.description || '',
              postedAt: new Date().toISOString(),
            });
          }
        } catch {
          // ignore
        }
      }

      for (const targetUrl of (ctx.firecrawlUrls || []).slice(0, Math.max(0, budget - used))) {
        if (!isSafePublicUrl(targetUrl) || ctx.signal?.aborted) continue;
        used++;
        try {
          const res = await fetchWithBackoff(
            'https://api.firecrawl.dev/v2/scrape',
            {
              method: 'POST',
              headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${key}` },
              body: JSON.stringify({
                url: targetUrl,
                formats: ['extract'],
                extract: {
                  prompt: 'Extract open software engineering, internship, or entry-level job listings.',
                  schema: {
                    type: 'object',
                    properties: {
                      jobs: {
                        type: 'array',
                        items: {
                          type: 'object',
                          properties: {
                            role: { type: 'string' },
                            company: { type: 'string' },
                            location: { type: 'string' },
                            url: { type: 'string' },
                            tags: { type: 'string' },
                          },
                          required: ['role'],
                        },
                      },
                    },
                  },
                },
              }),
              timeoutMs: 15_000,
              signal: ctx.signal,
            },
            1
          );
          if (!res.ok) continue;
          const json = (await res.json()) as {
            data?: { extract?: { jobs?: Array<{ role?: string; company?: string; location?: string; url?: string; tags?: string }> } };
          };
          for (const j of json.data?.extract?.jobs || []) {
            if (!j.role) continue;
            const jobUrl = j.url && isSafePublicUrl(j.url) ? j.url : targetUrl;
            jobs.push({
              company: j.company || new URL(targetUrl).hostname.replace(/^www\./, ''),
              role: j.role.trim(),
              location: j.location || 'Remote / On-site',
              source: 'firecrawl',
              url: jobUrl,
              tags: j.tags || '',
              postedAt: new Date().toISOString(),
            });
          }
        } catch {
          // ignore
        }
      }

      return {
        jobs,
        queriesExecuted: used,
        pagesFetched: used,
        status: used === 0 ? 'skipped' : jobs.length > 0 ? 'completed' : 'completed_empty',
      };
    },
  },
];

export function getJobCredentialStatuses(settingsMap: Record<string, string>): JobCredentialStatusDTO[] {
  return [
    {
      sourceId: 'firecrawl-discovery',
      sourceName: 'Firecrawl Web & Career Discovery',
      configured: Boolean((settingsMap.firecrawlApiKey || process.env.FIRECRAWL_API_KEY || '').trim()),
      envVars: ['FIRECRAWL_API_KEY'],
      setupInstructions: 'Add your Firecrawl API key in Settings -> API Keys or set FIRECRAWL_API_KEY in the backend environment.',
    },
    {
      sourceId: 'adzuna',
      sourceName: 'Adzuna Official API',
      configured: Boolean(process.env.ADZUNA_APP_ID?.trim() && process.env.ADZUNA_APP_KEY?.trim()),
      envVars: ['ADZUNA_APP_ID', 'ADZUNA_APP_KEY'],
      setupInstructions: 'Register a free developer app at developer.adzuna.com and set ADZUNA_APP_ID and ADZUNA_APP_KEY on the backend.',
    },
    {
      sourceId: 'jooble',
      sourceName: 'Jooble Official API',
      configured: Boolean((settingsMap.joobleApiKey || process.env.JOOBLE_API_KEY || '').trim()),
      envVars: ['JOOBLE_API_KEY'],
      setupInstructions: 'Request an API key at jooble.org/api/about and set JOOBLE_API_KEY on the backend.',
    },
  ];
}

export const RESTRICTED_OR_UNSUPPORTED_SOURCES: JobSourceDiagnosticDTO[] = [
  { sourceId: 'internshala', sourceName: 'Internshala', status: 'restricted', queriesPlanned: 0, queriesExecuted: 0, pagesFetched: 0, rawResults: 0, uniqueResults: 0, existingDuplicates: 0, relevantResults: 0, error: 'Auth/anti-bot gated; no permitted public API' },
  { sourceId: 'wellfound', sourceName: 'Wellfound (AngelList)', status: 'restricted', queriesPlanned: 0, queriesExecuted: 0, pagesFetched: 0, rawResults: 0, uniqueResults: 0, existingDuplicates: 0, relevantResults: 0, error: 'Cloudflare/login gated; no public API' },
  { sourceId: 'unstop', sourceName: 'Unstop', status: 'restricted', queriesPlanned: 0, queriesExecuted: 0, pagesFetched: 0, rawResults: 0, uniqueResults: 0, existingDuplicates: 0, relevantResults: 0, error: 'No documented public jobs API' },
  { sourceId: 'cutshort', sourceName: 'Cutshort', status: 'unsupported', queriesPlanned: 0, queriesExecuted: 0, pagesFetched: 0, rawResults: 0, uniqueResults: 0, existingDuplicates: 0, relevantResults: 0, error: 'No public API' },
  { sourceId: 'foundit', sourceName: 'Foundit', status: 'unsupported', queriesPlanned: 0, queriesExecuted: 0, pagesFetched: 0, rawResults: 0, uniqueResults: 0, existingDuplicates: 0, relevantResults: 0, error: 'No public API' },
  { sourceId: 'hirist', sourceName: 'Hirist', status: 'unsupported', queriesPlanned: 0, queriesExecuted: 0, pagesFetched: 0, rawResults: 0, uniqueResults: 0, existingDuplicates: 0, relevantResults: 0, error: 'No public API' },
];
