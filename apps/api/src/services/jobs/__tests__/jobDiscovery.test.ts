import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  getJobCredentialStatuses,
  isSafePublicUrl,
  JOB_SOURCE_ADAPTERS,
  RESTRICTED_OR_UNSUPPORTED_SOURCES,
} from '../adapters.js';
import { canonicalizeJobUrl, normalizeAndScoreJob } from '../matcher.js';
import {
  DEFAULT_JOB_PREFERENCES,
  extractSkillsFromText,
  generateSearchQueries,
  normalizeSkillList,
} from '../resumeIntelligence.js';

const tmpDbPath = path.join(os.tmpdir(), `cadence-jobs-test-${process.pid}-${Date.now()}-${Math.random().toString(36).slice(2, 7)}.db`);
process.env.DATABASE_URL = tmpDbPath;
delete process.env.TURSO_DATABASE_URL;
delete process.env.TURSO_AUTH_TOKEN;

let dbModule: typeof import('../../../db/index.js');
let schemaModule: typeof import('../../../db/schema.js');
let pipelineModule: typeof import('../pipeline.js');

describe('Cadence Job Discovery Engine', () => {
  const userId = `usr-jobs-test-${Date.now()}`;

  beforeAll(async () => {
    dbModule = await import('../../../db/index.js');
    schemaModule = await import('../../../db/schema.js');
    pipelineModule = await import('../pipeline.js');

    await dbModule.initDatabase();
    const now = new Date().toISOString();
    await dbModule.db
      .insert(schemaModule.users)
      .values({
        id: userId,
        name: 'Job Tester',
        email: `jobtester-${Date.now()}@test.local`,
        passwordHash: 'hash',
        initials: 'JT',
        role: 'user',
        createdAt: now,
      })
      .onConflictDoNothing();
  });

  afterAll(() => {
    try {
      if (fs.existsSync(tmpDbPath)) fs.unlinkSync(tmpDbPath);
    } catch {
      // ignore
    }
  });

  it('normalizes skill aliases and separates demonstrated vs inferred skills', () => {
    const res = normalizeSkillList(['NodeJS', 'Postgres', 'JS', 'RESTful services', 'MERN']);
    expect(res.demonstrated).toEqual(
      expect.arrayContaining(['Node.js', 'PostgreSQL', 'JavaScript', 'REST APIs'])
    );
    expect(res.inferred).toEqual(expect.arrayContaining(['MongoDB', 'Express', 'React']));
  });

  it('generates broad role queries instead of restrictive single-AND queries', () => {
    const queries = generateSearchQueries(
      ['Software Engineering', 'Backend Development'],
      DEFAULT_JOB_PREFERENCES
    );
    expect(queries.length).toBeGreaterThanOrEqual(4);
    expect(queries).toContain('Software Engineer Intern');
    expect(queries).toContain('Backend Developer Intern');
  });

  it('extracts skills from full job descriptions even when title has no skill tokens', () => {
    const resume = {
      hash: 'h1',
      demonstratedSkills: ['TypeScript', 'Node.js', 'PostgreSQL', 'React'],
      inferredSkills: ['JavaScript'],
      normalizedSkills: ['TypeScript', 'Node.js', 'PostgreSQL', 'React', 'JavaScript'],
      roleFamilies: ['Software Engineering', 'Backend Development'],
      experienceLevel: 'fresher_0_1',
      graduationYear: '2026',
      generatedQueries: ['Software Engineer Intern'],
      updatedAt: new Date().toISOString(),
    };

    const job = normalizeAndScoreJob(
      {
        sourceJobId: 'gh-123',
        company: 'Stripe',
        role: 'Software Engineer, New Grad',
        location: 'Bengaluru, India',
        source: 'greenhouse-ats',
        url: 'https://boards.greenhouse.io/stripe/jobs/123?utm_source=linkedin',
        description:
          'Build scalable backend services using TypeScript, Node.js, and PostgreSQL. Experience with React is a plus.',
      },
      resume,
      DEFAULT_JOB_PREFERENCES
    );

    expect(job).not.toBeNull();
    expect(job!.canonicalUrl).toBe('https://boards.greenhouse.io/stripe/jobs/123');
    expect(job!.matchExplanation.matchingSkills).toEqual(
      expect.arrayContaining(['TypeScript', 'Node.js', 'PostgreSQL', 'React'])
    );
    expect(job!.eligibilityStatus).toBe('strong_match');
  });

  it('does not assume US-only remote jobs accept applicants from India', () => {
    const resume = {
      hash: 'h1',
      demonstratedSkills: ['TypeScript', 'Node.js'],
      inferredSkills: [],
      normalizedSkills: ['TypeScript', 'Node.js'],
      roleFamilies: ['Backend Development'],
      experienceLevel: 'fresher_0_1',
      graduationYear: '2026',
      generatedQueries: ['Backend Developer'],
      updatedAt: new Date().toISOString(),
    };

    const usRemote = normalizeAndScoreJob(
      {
        company: 'US Startup',
        role: 'Backend Developer',
        location: 'Remote (US Only)',
        source: 'remotive',
        url: 'https://example.com/jobs/us-only',
        description: 'Must be authorized to work in the United States. US only.',
      },
      resume,
      DEFAULT_JOB_PREFERENCES
    );
    expect(usRemote?.matchExplanation.geographicEligibility).toContain('Restricted remote region');
  });

  it('deduplicates across sources, merges source metadata, and paginates beyond 20 jobs', async () => {
    const resume = {
      hash: 'h1',
      demonstratedSkills: ['TypeScript', 'Node.js', 'Python'],
      inferredSkills: [],
      normalizedSkills: ['TypeScript', 'Node.js', 'Python'],
      roleFamilies: ['Software Engineering'],
      experienceLevel: 'fresher_0_1',
      graduationYear: '2026',
      generatedQueries: ['Software Engineer Intern'],
      updatedAt: new Date().toISOString(),
    };

    const batch = Array.from({ length: 30 }, (_, idx) =>
      normalizeAndScoreJob(
        {
          sourceJobId: `id-${idx}`,
          company: `Company ${idx}`,
          role: 'Software Engineer Intern',
          location: 'Bengaluru, India',
          source: 'greenhouse-ats',
          url: `https://example.com/jobs/${idx}`,
          description: 'Work with TypeScript and Node.js backend APIs.',
        },
        resume,
        DEFAULT_JOB_PREFERENCES
      )!
    );

    // Add duplicate of job #0 from another source with tracking params
    batch.push(
      normalizeAndScoreJob(
        {
          sourceJobId: `id-0`,
          company: 'Company 0',
          role: 'Software Engineer Intern',
          location: 'Bengaluru, India',
          source: 'linkedin',
          url: 'https://example.com/jobs/0?utm_source=feed',
          description: 'Work with TypeScript and Node.js backend APIs and Python.',
        },
        resume,
        DEFAULT_JOB_PREFERENCES
      )!
    );

    const first = await pipelineModule.deduplicateAndPersistBatch(userId, batch);
    expect(first.inserted).toBe(30);
    expect(first.merged).toBe(1);

    // Pagination beyond 20
    const page1 = await pipelineModule.queryUserJobs(userId, { page: 1, limit: 20 });
    const page2 = await pipelineModule.queryUserJobs(userId, { page: 2, limit: 20 });
    expect(page1.totalCount).toBe(30);
    expect(page1.jobs.length).toBe(20);
    expect(page1.hasMore).toBe(true);
    expect(page2.jobs.length).toBe(10);
    expect(page2.hasMore).toBe(false);
  });

  it('blocks SSRF internal/metadata URLs and canonicalizes tracking params', () => {
    expect(isSafePublicUrl('http://127.0.0.1:8000/secret')).toBe(false);
    expect(isSafePublicUrl('http://169.254.169.254/latest/meta-data')).toBe(false);
    expect(isSafePublicUrl('https://boards.greenhouse.io/stripe')).toBe(true);
    expect(canonicalizeJobUrl('https://example.com/job/1/?utm_source=x&ref=y#top')).toBe(
      'https://example.com/job/1'
    );
    expect(extractSkillsFromText('Seeking Postgres + NodeJS + K8s').all).toEqual(
      expect.arrayContaining(['PostgreSQL', 'Node.js', 'Kubernetes'])
    );
  });

  it('reports credential statuses safely without exposing secrets', () => {
    const missing = getJobCredentialStatuses({});
    expect(missing.map((c) => c.sourceId)).toEqual(
      expect.arrayContaining(['firecrawl-discovery', 'adzuna', 'jooble'])
    );
    const configured = getJobCredentialStatuses({
      firecrawlApiKey: 'fc-secret-123',
      joobleApiKey: 'jooble-secret-456',
    });
    const fc = configured.find((c) => c.sourceId === 'firecrawl-discovery');
    const jb = configured.find((c) => c.sourceId === 'jooble');
    expect(fc?.configured).toBe(true);
    expect(jb?.configured).toBe(true);
    expect(JSON.stringify(configured)).not.toContain('fc-secret-123');
    expect(JSON.stringify(configured)).not.toContain('jooble-secret-456');
  });

  it('registers jooble adapter and keeps restricted/unsupported statuses accurate', () => {
    expect(JOB_SOURCE_ADAPTERS.some((a) => a.id === 'jooble')).toBe(true);
    for (const src of RESTRICTED_OR_UNSUPPORTED_SOURCES) {
      expect(['restricted', 'unsupported']).toContain(src.status);
      expect(src.queriesExecuted).toBe(0);
    }
  });

  it('initializes scan diagnostics as queued and recovers interrupted DB scans', async () => {
    const staleId = `scan-stale-${Date.now()}`;
    await dbModule.db.insert(schemaModule.jobScans).values({
      id: staleId,
      userId,
      mode: 'deep',
      status: 'running',
      statsJson: '{}',
      startedAt: new Date().toISOString(),
      finishedAt: '',
    });

    const recovered = await pipelineModule.recoverInterruptedScans();
    expect(recovered).toBeGreaterThanOrEqual(1);

    const rows = await dbModule.db
      .select()
      .from(schemaModule.jobScans)
      .where(
        (await import('drizzle-orm')).eq(schemaModule.jobScans.id, staleId)
      );
    expect(rows[0]?.status).toBe('interrupted');
  });

  it('prevents duplicate rows under concurrent deduplicateAndPersistBatch calls', async () => {
    const resume = {
      hash: 'h-conc',
      demonstratedSkills: ['TypeScript', 'Node.js'],
      inferredSkills: [],
      normalizedSkills: ['TypeScript', 'Node.js'],
      roleFamilies: ['Software Engineering'],
      experienceLevel: 'fresher_0_1',
      graduationYear: '2026',
      generatedQueries: ['Software Engineer Intern'],
      updatedAt: new Date().toISOString(),
    };
    const sharedJob = normalizeAndScoreJob(
      {
        sourceJobId: 'conc-1',
        company: 'Concurrent Corp',
        role: 'Software Engineer Intern',
        location: 'Bengaluru, India',
        source: 'greenhouse-ats',
        url: 'https://example.com/jobs/concurrent-1?utm_source=test',
        description: 'TypeScript and Node.js backend internship.',
      },
      resume,
      DEFAULT_JOB_PREFERENCES
    )!;

    const results = await Promise.all([
      pipelineModule.deduplicateAndPersistBatch(userId, [sharedJob]),
      pipelineModule.deduplicateAndPersistBatch(userId, [{ ...sharedJob, source: 'linkedin' }]),
      pipelineModule.deduplicateAndPersistBatch(userId, [{ ...sharedJob, source: 'remotive' }]),
      pipelineModule.deduplicateAndPersistBatch(userId, [{ ...sharedJob, source: 'jobicy' }]),
    ]);

    const totalInserted = results.reduce((s, r) => s + r.inserted, 0);
    const totalMerged = results.reduce((s, r) => s + r.merged, 0);
    expect(totalInserted).toBe(1);
    expect(totalMerged).toBe(3);

    const stored = await pipelineModule.queryUserJobs(userId, { q: 'Concurrent Corp' });
    expect(stored.totalCount).toBe(1);
  });

  it('marks explicit US-only and German onsite listings as ineligible for India-only preferences', () => {
    const resume = {
      hash: 'h-geo',
      demonstratedSkills: ['Python', 'TypeScript'],
      inferredSkills: [],
      normalizedSkills: ['Python', 'TypeScript'],
      roleFamilies: ['Software Engineering'],
      experienceLevel: 'fresher_0_1',
      graduationYear: '2026',
      generatedQueries: ['Software Engineer'],
      updatedAt: new Date().toISOString(),
    };

    const usOnly = normalizeAndScoreJob(
      {
        company: 'Unisys',
        role: 'Systems Administrator',
        location: 'US Only',
        source: 'remoteok',
        url: 'https://example.com/jobs/us-only-loc',
        description: 'Entry level position.',
      },
      resume,
      DEFAULT_JOB_PREFERENCES
    );
    expect(usOnly?.eligibilityStatus).toBe('ineligible');

    const germanOnsite = normalizeAndScoreJob(
      {
        company: 'PlanetHome',
        role: 'Software Developer',
        location: 'Köln, Nordrhein-Westfalen, Deutschland',
        source: 'arbeitnow',
        url: 'https://example.com/jobs/koln-onsite',
        description: 'Onsite role in Cologne.',
      },
      resume,
      DEFAULT_JOB_PREFERENCES
    );
    expect(germanOnsite?.eligibilityStatus).toBe('ineligible');
  });

  it('distinguishes internship vs fulltime dedupeKeys and strips rotating tracking params', () => {
    expect(
      canonicalizeJobUrl('https://IN.Indeed.com/viewjob?jk=abc123&tk=rot1&bb=xyz&vjs=3&from=serp')
    ).toBe('https://in.indeed.com/viewjob?jk=abc123');

    const resume = {
      hash: 'h-id',
      demonstratedSkills: ['TypeScript', 'Node.js'],
      inferredSkills: [],
      normalizedSkills: ['TypeScript', 'Node.js'],
      roleFamilies: ['Software Engineering'],
      experienceLevel: 'fresher_0_1',
      graduationYear: '2026',
      generatedQueries: ['Software Engineer'],
      updatedAt: new Date().toISOString(),
    };

    const internJob = normalizeAndScoreJob(
      {
        company: 'Acme',
        role: 'Software Engineer Intern',
        location: 'Bengaluru, India',
        source: 'linkedin',
        url: 'https://acme.com/intern',
        description: 'Internship in TypeScript.',
      },
      resume,
      DEFAULT_JOB_PREFERENCES
    )!;
    const ftJob = normalizeAndScoreJob(
      {
        company: 'Acme',
        role: 'Software Engineer',
        location: 'Bengaluru, India',
        source: 'linkedin',
        url: 'https://acme.com/ft',
        description: 'Entry-level full-time role in TypeScript.',
      },
      resume,
      DEFAULT_JOB_PREFERENCES
    )!;

    expect(internJob.employmentType).toBe('internship');
    expect(ftJob.employmentType).toBe('fulltime');
    expect(internJob.dedupeKey).not.toBe(ftJob.dedupeKey);

    const unknownGeo = normalizeAndScoreJob(
      {
        company: 'Mystery Co',
        role: 'Software Engineer Intern',
        location: 'Remote',
        source: 'remotive',
        url: 'https://mystery.co/jobs/1',
        description: 'TypeScript, Node.js, React, Python, PostgreSQL.',
      },
      resume,
      DEFAULT_JOB_PREFERENCES
    )!;
    expect(unknownGeo.eligibilityStatus).toBe('eligibility_unverified');
  });
});
