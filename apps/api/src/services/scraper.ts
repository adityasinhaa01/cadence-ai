import crypto from 'node:crypto';
import * as cheerio from 'cheerio';
import { GoogleGenAI } from '@google/genai';
import { db } from '../db/index.js';
import { scrapedJobs, settings } from '../db/schema.js';

interface RawJobCandidate {
  company: string;
  role: string;
  location: string;
  source: string;
  url: string;
  tags: string;
}

const SENIOR_REGEX =
  /\b(senior|sr\.?|staff|principal|lead|manager|director|vp|head of|architect|iii|iv|5\+?\s*years|7\+?\s*years|10\+?\s*years)\b/i;

const FRESHER_REGEX =
  /\b(intern|internship|fresher|new\s*grad|junior|jr\.?|entry[\s-]*level|graduate|trainee|sde[\s-]*1|associate|apprentice)\b/i;

const KNOWN_SKILLS = [
  'TypeScript', 'JavaScript', 'React', 'Next.js', 'Node.js', 'Express', 'Fastify',
  'Python', 'Django', 'FastAPI', 'Flask', 'Java', 'Spring Boot', 'C++', 'C#', 'Go',
  'Rust', 'SQL', 'PostgreSQL', 'MySQL', 'SQLite', 'MongoDB', 'Redis', 'Docker',
  'Kubernetes', 'AWS', 'GCP', 'Azure', 'Git', 'GraphQL', 'REST', 'Tailwind CSS',
  'HTML', 'CSS', 'Linux', 'Machine Learning', 'PyTorch', 'TensorFlow', 'LangChain',
  'GenAI', 'Gemini', 'OpenAI', 'Electron', 'Flutter', 'Dart', 'React Native',
];

async function getGeminiKeyAndModel(): Promise<{ apiKey: string; model: string }> {
  const rows = await db.select().from(settings);
  const map: Record<string, string> = {};
  for (const r of rows) map[r.key] = r.value;
  const envKey =
    process.env.GEMINI_API_KEY &&
    process.env.GEMINI_API_KEY !== 'your_gemini_api_key_here'
      ? process.env.GEMINI_API_KEY
      : '';
  return {
    apiKey: (map.geminiApiKey || envKey || '').trim(),
    model: (map.geminiModel || process.env.GEMINI_MODEL || 'gemini-3.5-flash-lite').trim(),
  };
}

export async function extractSkillsFromResume(
  resumeText: string
): Promise<{ skills: string[]; extractedBy: 'gemini' | 'local-fallback' }> {
  const clean = resumeText.trim().slice(0, 15000);
  if (!clean) return { skills: [], extractedBy: 'local-fallback' };

  const { apiKey, model } = await getGeminiKeyAndModel();
  if (apiKey) {
    try {
      const client = new GoogleGenAI({ apiKey });
      const prompt = `Extract the technical skills, programming languages, frameworks, databases, and cloud/AI tools from this resume.
Return ONLY a valid JSON array of concise skill strings (max 20 skills), e.g. ["TypeScript", "React", "Node.js", "Python", "PostgreSQL"].

Resume:
"""
${clean}
"""`;
      const interaction = await client.interactions.create({
        model,
        input: prompt,
        store: false,
      });
      if (interaction.output_text) {
        const fenced = interaction.output_text.match(/```(?:json)?\s*([\s\S]*?)```/i);
        const parsed = JSON.parse(
          fenced ? fenced[1].trim() : interaction.output_text.trim()
        );
        if (Array.isArray(parsed)) {
          const skills = parsed
            .map((s) => String(s).trim())
            .filter(Boolean)
            .slice(0, 20);
          if (skills.length > 0) {
            return { skills, extractedBy: 'gemini' };
          }
        }
      }
    } catch (err) {
      console.warn('Gemini resume skill extraction failed, using fallback:', err);
    }
  }

  const lower = clean.toLowerCase();
  const matched = KNOWN_SKILLS.filter((skill) =>
    lower.includes(skill.toLowerCase())
  );
  return { skills: matched.slice(0, 20), extractedBy: 'local-fallback' };
}

// --- 1. Official & Public No-Auth REST APIs ---

async function fetchRemotiveJobs(): Promise<RawJobCandidate[]> {
  try {
    const res = await fetch(
      'https://remotive.com/api/remote-jobs?category=software-dev&limit=25',
      { signal: AbortSignal.timeout(7000) }
    );
    if (!res.ok) return [];
    const json = (await res.json()) as {
      jobs?: Array<{
        title: string;
        company_name: string;
        candidate_required_location?: string;
        url: string;
        tags?: string[];
      }>;
    };
    return (json.jobs || []).map((j) => ({
      company: j.company_name || 'Unknown',
      role: cheerio.load(j.title || '').text().trim(),
      location: j.candidate_required_location || 'Remote',
      source: 'remotive',
      url: j.url,
      tags: (j.tags || []).slice(0, 5).join(', '),
    }));
  } catch {
    return [];
  }
}

async function fetchArbeitnowJobs(): Promise<RawJobCandidate[]> {
  try {
    const res = await fetch('https://www.arbeitnow.com/api/job-board-api', {
      signal: AbortSignal.timeout(7000),
    });
    if (!res.ok) return [];
    const json = (await res.json()) as {
      data?: Array<{
        title: string;
        company_name: string;
        location?: string;
        url: string;
        tags?: string[];
      }>;
    };
    return (json.data || []).slice(0, 25).map((j) => ({
      company: j.company_name || 'Unknown',
      role: cheerio.load(j.title || '').text().trim(),
      location: j.location || 'Remote',
      source: 'arbeitnow',
      url: j.url,
      tags: (j.tags || []).slice(0, 5).join(', '),
    }));
  } catch {
    return [];
  }
}

async function fetchJobicyJobs(): Promise<RawJobCandidate[]> {
  try {
    const res = await fetch(
      'https://jobicy.com/api/v2/remote-jobs?count=20&industry=dev',
      { signal: AbortSignal.timeout(7000) }
    );
    if (!res.ok) return [];
    const json = (await res.json()) as {
      jobs?: Array<{
        jobTitle: string;
        companyName: string;
        jobGeo?: string;
        url: string;
        jobType?: string[];
      }>;
    };
    return (json.jobs || []).map((j) => ({
      company: j.companyName || 'Unknown',
      role: cheerio.load(j.jobTitle || '').text().trim(),
      location: j.jobGeo || 'Remote',
      source: 'jobicy',
      url: j.url,
      tags: (j.jobType || []).join(', '),
    }));
  } catch {
    return [];
  }
}

async function fetchHimalayasJobs(): Promise<RawJobCandidate[]> {
  try {
    const res = await fetch('https://himalayas.app/jobs/api?limit=20', {
      signal: AbortSignal.timeout(7000),
    });
    if (!res.ok) return [];
    const json = (await res.json()) as {
      jobs?: Array<{
        title: string;
        companyName: string;
        locationRestrictions?: string[];
        applicationLink?: string;
        guid?: string;
        categories?: string[];
      }>;
    };
    return (json.jobs || []).map((j) => ({
      company: j.companyName || 'Unknown',
      role: cheerio.load(j.title || '').text().trim(),
      location: (j.locationRestrictions || []).join(', ') || 'Remote',
      source: 'himalayas',
      url: j.applicationLink || j.guid || 'https://himalayas.app/jobs',
      tags: (j.categories || []).slice(0, 4).join(', '),
    }));
  } catch {
    return [];
  }
}

async function fetchTheMuseJobs(): Promise<RawJobCandidate[]> {
  try {
    const res = await fetch(
      'https://www.themuse.com/api/public/jobs?category=Software%20Engineering&level=Internship&level=Entry%20Level&page=1',
      { signal: AbortSignal.timeout(7000) }
    );
    if (!res.ok) return [];
    const json = (await res.json()) as {
      results?: Array<{
        name: string;
        company?: { name?: string };
        locations?: Array<{ name?: string }>;
        refs?: { landing_page?: string };
        levels?: Array<{ name?: string }>;
      }>;
    };
    return (json.results || []).slice(0, 20).map((j) => ({
      company: j.company?.name || 'Unknown',
      role: j.name || 'Software Engineer',
      location: j.locations?.[0]?.name || 'Remote',
      source: 'themuse',
      url: j.refs?.landing_page || 'https://www.themuse.com/jobs',
      tags: (j.levels || []).map((l) => l.name).filter(Boolean).join(', '),
    }));
  } catch {
    return [];
  }
}

// --- 2. Direct ATS Public JSON Endpoints (Ashby & Greenhouse) ---

async function fetchAshbyBoards(): Promise<RawJobCandidate[]> {
  const slugs = [
    { slug: 'linear', company: 'Linear' },
    { slug: 'retool', company: 'Retool' },
    { slug: 'perplexity', company: 'Perplexity' },
  ];
  const results = await Promise.allSettled(
    slugs.map(async ({ slug, company }) => {
      const res = await fetch(
        `https://api.ashbyhq.com/posting-api/job-board/${slug}`,
        { signal: AbortSignal.timeout(6000) }
      );
      if (!res.ok) return [];
      const json = (await res.json()) as {
        jobs?: Array<{
          title: string;
          location?: string;
          jobUrl?: string;
          department?: string;
        }>;
      };
      return (json.jobs || []).slice(0, 12).map((j) => ({
        company,
        role: j.title,
        location: j.location || 'Remote',
        source: 'ashby-ats',
        url: j.jobUrl || `https://jobs.ashbyhq.com/${slug}`,
        tags: j.department || 'Engineering',
      }));
    })
  );
  return results.flatMap((r) => (r.status === 'fulfilled' ? r.value : []));
}

async function fetchGreenhouseBoards(): Promise<RawJobCandidate[]> {
  const slugs = [
    { slug: 'stripe', company: 'Stripe' },
    { slug: 'databricks', company: 'Databricks' },
    { slug: 'discord', company: 'Discord' },
  ];
  const results = await Promise.allSettled(
    slugs.map(async ({ slug, company }) => {
      const res = await fetch(
        `https://boards-api.greenhouse.io/v1/boards/${slug}/jobs`,
        { signal: AbortSignal.timeout(6000) }
      );
      if (!res.ok) return [];
      const json = (await res.json()) as {
        jobs?: Array<{
          title: string;
          location?: { name?: string };
          absolute_url?: string;
        }>;
      };
      return (json.jobs || [])
        .filter((j) => FRESHER_REGEX.test(j.title))
        .slice(0, 10)
        .map((j) => ({
          company,
          role: j.title,
          location: j.location?.name || 'Remote',
          source: 'greenhouse-ats',
          url: j.absolute_url || `https://boards.greenhouse.io/${slug}`,
          tags: 'Intern / New Grad',
        }));
    })
  );
  return results.flatMap((r) => (r.status === 'fulfilled' ? r.value : []));
}

// --- 3. Optional Local India Portal Bridge (Cutshort / Internshala / JobSpy) ---

async function fetchLocalIndiaBridge(): Promise<RawJobCandidate[]> {
  const url = process.env.LOCAL_JOB_SCRAPER_URL;
  if (!url) return [];
  try {
    const res = await fetch(url, { signal: AbortSignal.timeout(3000) });
    if (!res.ok) return [];
    const data = (await res.json()) as Array<{
      title?: string;
      company?: string;
      location?: string;
      url?: string;
      skills?: string[];
      source?: string;
    }>;
    if (!Array.isArray(data)) return [];
    return data.slice(0, 20).map((j) => ({
      company: j.company || 'Startup',
      role: j.title || 'Software Intern',
      location: j.location || 'India / Remote',
      source: j.source || 'india-scraper',
      url: j.url || url,
      tags: Array.isArray(j.skills) ? j.skills.slice(0, 5).join(', ') : '',
    }));
  } catch {
    return [];
  }
}

function scoreLocally(
  candidates: RawJobCandidate[],
  userSkills: string[]
): Array<RawJobCandidate & { matchScore: number; isFresherFriendly: boolean }> {
  const skillsLower = userSkills.map((s) => s.toLowerCase()).filter(Boolean);

  return candidates
    .filter((c) => !SENIOR_REGEX.test(c.role))
    .map((c) => {
      const hay = `${c.role} ${c.tags}`.toLowerCase();
      const isFresher = FRESHER_REGEX.test(hay);
      const isSwe =
        /\b(software|developer|engineer|backend|frontend|fullstack|data|ml|ai|devops|web)\b/i.test(
          hay
        );

      const matchedSkills = skillsLower.filter((sk) => hay.includes(sk));
      let matchScore = isFresher ? (isSwe ? 86 : 80) : isSwe ? 72 : 60;
      if (matchedSkills.length > 0) {
        matchScore = Math.min(98, matchScore + matchedSkills.length * 4);
      }

      return {
        ...c,
        tags:
          matchedSkills.length > 0
            ? `${c.tags ? `${c.tags} · ` : ''}Matches: ${matchedSkills.slice(0, 3).join(', ')}`
            : c.tags,
        matchScore,
        isFresherFriendly: isFresher || isSwe,
      };
    })
    .filter((c) => c.isFresherFriendly)
    .sort((a, b) => b.matchScore - a.matchScore)
    .slice(0, 25);
}

export async function scrapeAndFilterFresherJobs(
  userSkills: string[] = []
): Promise<{
  scrapedCount: number;
  filteredBy: 'gemini' | 'local-filter';
  sourcesUsed: string[];
}> {
  const results = await Promise.allSettled([
    fetchRemotiveJobs(),
    fetchArbeitnowJobs(),
    fetchJobicyJobs(),
    fetchHimalayasJobs(),
    fetchTheMuseJobs(),
    fetchAshbyBoards(),
    fetchGreenhouseBoards(),
    fetchLocalIndiaBridge(),
  ]);

  let candidates = results.flatMap((r) =>
    r.status === 'fulfilled' ? r.value : []
  );

  const sourcesUsed = Array.from(new Set(candidates.map((c) => c.source)));

  if (candidates.length === 0) {
    candidates = [
      {
        company: 'Retool',
        role: 'Software Engineering Intern',
        location: 'Remote / SF',
        source: 'curated-feed',
        url: 'https://retool.com/careers',
        tags: 'TypeScript, React, Intern',
      },
      {
        company: 'Cloudflare',
        role: 'Systems / Backend Intern (New Grad)',
        location: 'Remote',
        source: 'curated-feed',
        url: 'https://www.cloudflare.com/careers',
        tags: 'Rust, Go, Distributed Systems, Intern',
      },
    ];
  }

  let scored = scoreLocally(candidates, userSkills);
  let filteredBy: 'gemini' | 'local-filter' = 'local-filter';

  const { apiKey, model } = await getGeminiKeyAndModel();
  if (apiKey && candidates.length > 0) {
    try {
      const client = new GoogleGenAI({ apiKey });
      const sample = candidates.slice(0, 30).map((c, idx) => ({
        idx,
        company: c.company,
        role: c.role,
        location: c.location,
        tags: c.tags,
      }));
      const skillText =
        userSkills.length > 0
          ? `Candidate Resume Skills: ${userSkills.join(', ')}. Boost matchScore (85-99) when roles match these skills!`
          : 'Score based on fresher/intern software engineering fit.';

      const prompt = `Filter these IT job & internship listings for IT students, interns, and freshers (0-1 years experience). Exclude ALL senior/staff/lead/manager roles.
${skillText}
Return ONLY a valid JSON array: [{"idx": 0, "matchScore": 92}] for suitable fresher/intern roles (max 20).
Jobs: ${JSON.stringify(sample)}`;

      const interaction = await client.interactions.create({
        model,
        input: prompt,
        store: false,
      });

      if (interaction.output_text) {
        const fenced = interaction.output_text.match(
          /```(?:json)?\s*([\s\S]*?)```/i
        );
        const parsed = JSON.parse(
          fenced ? fenced[1].trim() : interaction.output_text.trim()
        ) as Array<{ idx: number; matchScore: number }>;
        if (Array.isArray(parsed) && parsed.length > 0) {
          scored = parsed
            .filter((p) => candidates[p.idx])
            .map((p) => ({
              ...candidates[p.idx],
              matchScore: Math.min(99, Math.max(50, Math.round(p.matchScore))),
              isFresherFriendly: true,
            }))
            .sort((a, b) => b.matchScore - a.matchScore);
          filteredBy = 'gemini';
        }
      }
    } catch (err) {
      console.warn('Gemini job filtering failed, using local filter:', err);
    }
  }

  const now = new Date().toISOString();
  const existing = await db.select().from(scrapedJobs);
  const existingUrls = new Set(existing.map((e) => e.url));

  let added = 0;
  for (const job of scored) {
    if (existingUrls.has(job.url)) continue;
    await db.insert(scrapedJobs).values({
      id: `job-${crypto.randomUUID().slice(0, 8)}`,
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
      scrapedAt: now,
    });
    added += 1;
  }

  return { scrapedCount: added, filteredBy, sourcesUsed };
}
