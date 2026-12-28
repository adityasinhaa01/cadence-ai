import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'cadence-jobs-page-'));
process.env.DATABASE_URL = path.join(tmpDir, 'jobs.db');
process.env.TURSO_DATABASE_URL = '';

let dbModule: typeof import('../../../db/index.js');
let schemaModule: typeof import('../../../db/schema.js');
let pipeline: typeof import('../pipeline.js');

const USER_ID = 'usr-page-test';
const TOTAL_JOBS = 1050;

beforeAll(async () => {
  dbModule = await import('../../../db/index.js');
  schemaModule = await import('../../../db/schema.js');
  pipeline = await import('../pipeline.js');
  await dbModule.initDatabase();

  const now = new Date().toISOString();
  const batchSize = 150;
  for (let i = 0; i < TOTAL_JOBS; i += batchSize) {
    const chunk = [];
    for (let j = i; j < Math.min(TOTAL_JOBS, i + batchSize); j++) {
      chunk.push({
        id: `job-${String(j).padStart(4, '0')}`,
        userId: USER_ID,
        company: j % 5 === 0 ? 'AcmeCorp' : `Company ${j}`,
        role: j >= 600 ? `Backend Engineer ${j}` : `Software Engineer ${j}`,
        location: j % 2 === 0 ? 'Remote' : 'Bengaluru, India',
        source: j % 3 === 0 ? 'remoteok' : 'arbeitnow',
        url: `https://example.com/jobs/${j}`,
        canonicalUrl: `https://example.com/jobs/${j}`,
        applyUrl: `https://example.com/jobs/${j}/apply`,
        matchScore: 50 + (j % 45), // Intentional ties to verify deterministic pagination
        tags: j % 4 === 0 ? 'node,react,typescript' : 'python,sql',
        workMode: j % 2 === 0 ? 'remote' : 'onsite',
        eligibilityStatus: 'eligible',
        isActive: true,
        hiddenByUser: false,
        savedToCrm: false,
        postedAt: new Date(Date.now() - j * 60_000).toISOString(),
        scrapedAt: now,
        firstSeenAt: now,
        lastSeenAt: now,
      });
    }
    await dbModule.db.insert(schemaModule.scrapedJobs).values(chunk);
  }
});

afterAll(() => {
  fs.rmSync(tmpDir, { recursive: true, force: true });
});

describe('Job Scraper Server-Side Pagination (1,050 jobs, zero 100-job cap)', () => {
  it('pages through all 1,050 persisted jobs at 50/page with zero duplicates or omissions', async () => {
    const seen = new Set<string>();
    let page = 1;
    let hasMore = true;

    while (hasMore) {
      const res = await pipeline.queryUserJobs(USER_ID, { page, limit: 50, sortBy: 'match' });
      expect(res.totalStored).toBe(TOTAL_JOBS);
      expect(res.totalCount).toBe(TOTAL_JOBS);
      for (const job of res.jobs) {
        expect(seen.has(job.id)).toBe(false);
        seen.add(job.id);
      }
      hasMore = res.hasMore;
      page += 1;
    }

    expect(seen.size).toBe(TOTAL_JOBS);
    expect(page - 1).toBe(21);
    expect(seen.has('job-0600')).toBe(true);
    expect(seen.has('job-1049')).toBe(true);
  });

  it('filters across the ENTIRE 1,050-job dataset including records past #600', async () => {
    const res = await pipeline.queryUserJobs(USER_ID, {
      q: 'Backend Engineer',
      page: 1,
      limit: 50,
    });
    expect(res.totalStored).toBe(TOTAL_JOBS);
    expect(res.totalCount).toBe(450); // jobs 600..1049
    expect(res.jobs.length).toBe(50);
    expect(res.hasMore).toBe(true);

    const companyRes = await pipeline.queryUserJobs(USER_ID, {
      q: 'AcmeCorp',
      workMode: 'remote',
      page: 1,
      limit: 200,
    });
    expect(companyRes.totalCount).toBe(105); // every 10th job in 0..1049
    expect(companyRes.jobs.length).toBe(105);
    expect(companyRes.hasMore).toBe(false);
  });

  it('returns all 1,050 jobs without truncation when limit is "all"', async () => {
    const res = await pipeline.queryUserJobs(USER_ID, { limit: 'all', sortBy: 'match' });
    expect(res.totalStored).toBe(TOTAL_JOBS);
    expect(res.totalCount).toBe(TOTAL_JOBS);
    expect(res.jobs.length).toBe(TOTAL_JOBS);
    expect(res.hasMore).toBe(false);
  });
});
