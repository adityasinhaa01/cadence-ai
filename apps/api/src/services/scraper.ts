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
  /\b(senior|sr\.?|staff|principal|lead|manager|director|vp|head of|architect|iii|iv|5\+?\s*years|7\+?\s*years)\b/i;

const FRESHER_REGEX =
  /\b(intern|internship|fresher|new\s*grad|junior|jr\.?|entry[\s-]*level|graduate|trainee|sde[\s-]*1|associate)\b/i;

async function fetchRemotiveJobs(): Promise<RawJobCandidate[]> {
  try {
    const res = await fetch(
      'https://remotive.com/api/remote-jobs?category=software-dev&limit=25',
      { signal: AbortSignal.timeout(8000) }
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
      tags: (j.tags || []).slice(0, 4).join(', '),
    }));
  } catch {
    return [];
  }
}

async function fetchArbeitnowJobs(): Promise<RawJobCandidate[]> {
  try {
    const res = await fetch('https://www.arbeitnow.com/api/job-board-api', {
      signal: AbortSignal.timeout(8000),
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
      location: j.location || 'Remote / EU',
      source: 'arbeitnow',
      url: j.url,
      tags: (j.tags || []).slice(0, 4).join(', '),
    }));
  } catch {
    return [];
  }
}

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

function scoreLocally(candidates: RawJobCandidate[]): Array<
  RawJobCandidate & { matchScore: number; isFresherFriendly: boolean }
> {
  return candidates
    .filter((c) => !SENIOR_REGEX.test(c.role))
    .map((c) => {
      const isFresher = FRESHER_REGEX.test(`${c.role} ${c.tags}`);
      const isSwe = /\b(software|developer|engineer|backend|frontend|fullstack|data|ml|ai|devops)\b/i.test(
        `${c.role} ${c.tags}`
      );
      const matchScore = isFresher ? (isSwe ? 93 : 86) : isSwe ? 78 : 65;
      return {
        ...c,
        matchScore,
        isFresherFriendly: isFresher || isSwe,
      };
    })
    .filter((c) => c.isFresherFriendly)
    .sort((a, b) => b.matchScore - a.matchScore)
    .slice(0, 15);
}

export async function scrapeAndFilterFresherJobs(): Promise<{
  scrapedCount: number;
  filteredBy: 'gemini' | 'local-filter';
}> {
  const [remotive, arbeitnow] = await Promise.all([
    fetchRemotiveJobs(),
    fetchArbeitnowJobs(),
  ]);

  let candidates = [...remotive, ...arbeitnow];
  if (candidates.length === 0) {
    // Fallback curated entries if offline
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

  let scored = scoreLocally(candidates);
  let filteredBy: 'gemini' | 'local-filter' = 'local-filter';

  const { apiKey, model } = await getGeminiKeyAndModel();
  if (apiKey && candidates.length > 0) {
    try {
      const client = new GoogleGenAI({ apiKey });
      const sample = candidates.slice(0, 20).map((c, idx) => ({
        idx,
        company: c.company,
        role: c.role,
        tags: c.tags,
      }));
      const prompt = `Filter these IT job listings for IT students, interns, and freshers (0-1 years experience). Exclude ALL senior/staff/lead/manager roles.
Return ONLY valid JSON array: [{"idx": 0, "matchScore": 92}] for suitable fresher/intern roles.
Jobs: ${JSON.stringify(sample)}`;

      const interaction = await client.interactions.create({
        model,
        input: prompt,
        store: false,
      });

      if (interaction.output_text) {
        const fenced = interaction.output_text.match(/```(?:json)?\s*([\s\S]*?)```/i);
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

  return { scrapedCount: added, filteredBy };
}
