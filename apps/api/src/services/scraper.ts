import crypto from 'node:crypto';
import * as cheerio from 'cheerio';
import { GoogleGenAI } from '@google/genai';
import { eq } from 'drizzle-orm';
import { db } from '../db/index.js';
import { scrapedJobs, settings } from '../db/schema.js';
import { validateIndividualVacancy } from './jobs/vacancyValidator.js';

interface RawJobCandidate {
  company: string;
  role: string;
  location: string;
  source: string;
  url: string;
  tags: string;
  postedAt: string;
}

export interface ScrapeStatus {
  isRunning: boolean;
  currentSource: string;
  sourcesDone: number;
  totalSources: number;
  newJobsFound: number;
  startedAt: string | null;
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

const DEFAULT_SCRAPE_STATUS: ScrapeStatus = {
  isRunning: false,
  currentSource: '',
  sourcesDone: 0,
  totalSources: 0,
  newJobsFound: 0,
  startedAt: null,
};
const scrapeStatusByUser = new Map<string, ScrapeStatus>();
const stopRequestedByUser = new Set<string>();

export function getScrapeStatus(userId = 'legacy-local'): ScrapeStatus {
  return { ...(scrapeStatusByUser.get(userId) || DEFAULT_SCRAPE_STATUS) };
}

export function stopBackgroundScrape(userId = 'legacy-local'): ScrapeStatus {
  stopRequestedByUser.add(userId);
  const current = scrapeStatusByUser.get(userId) || { ...DEFAULT_SCRAPE_STATUS };
  current.isRunning = false;
  current.currentSource = 'Stopped';
  scrapeStatusByUser.set(userId, current);
  return { ...current };
}

function safeIsoDate(input: string | number | undefined | null): string {
  if (input === undefined || input === null || input === '') {
    return new Date().toISOString();
  }
  const d =
    typeof input === 'number'
      ? new Date(input > 1e12 ? input : input * 1000)
      : new Date(input);
  return Number.isNaN(d.getTime()) ? new Date().toISOString() : d.toISOString();
}

async function getGeminiKeyAndModel(
  userId?: string
): Promise<{ apiKey: string; model: string }> {
  const rows = userId
    ? await db.select().from(settings).where(eq(settings.userId, userId))
    : await db.select().from(settings);
  const map: Record<string, string> = {};
  for (const r of rows) map[r.key] = r.value;
  const envKey =
    !userId &&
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
  resumeText: string,
  userId?: string
): Promise<{ skills: string[]; extractedBy: 'gemini' | 'local-fallback' }> {
  const clean = resumeText.trim().slice(0, 15000);
  if (!clean) return { skills: [], extractedBy: 'local-fallback' };

  const { apiKey, model } = await getGeminiKeyAndModel(userId);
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

// --- Source Fetchers ---

async function fetchRemotiveCategory(category: string): Promise<RawJobCandidate[]> {
  try {
    const res = await fetch(
      `https://remotive.com/api/remote-jobs?category=${encodeURIComponent(category)}&limit=50`,
      { signal: AbortSignal.timeout(8000) }
    );
    if (!res.ok) return [];
    const json = (await res.json()) as {
      jobs?: Array<{
        title: string;
        company_name: string;
        candidate_required_location?: string;
        publication_date?: string;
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
      postedAt: safeIsoDate(j.publication_date),
    }));
  } catch {
    return [];
  }
}

async function fetchArbeitnowPage(page: number): Promise<RawJobCandidate[]> {
  try {
    const res = await fetch(
      `https://www.arbeitnow.com/api/job-board-api?page=${page}`,
      { signal: AbortSignal.timeout(8000) }
    );
    if (!res.ok) return [];
    const json = (await res.json()) as {
      data?: Array<{
        title: string;
        company_name: string;
        location?: string;
        created_at?: number;
        url: string;
        tags?: string[];
      }>;
    };
    return (json.data || []).map((j) => ({
      company: j.company_name || 'Unknown',
      role: cheerio.load(j.title || '').text().trim(),
      location: j.location || 'Remote',
      source: 'arbeitnow',
      url: j.url,
      tags: (j.tags || []).slice(0, 5).join(', '),
      postedAt: safeIsoDate(j.created_at),
    }));
  } catch {
    return [];
  }
}

async function fetchRemoteOkJobs(): Promise<RawJobCandidate[]> {
  try {
    const res = await fetch('https://remoteok.com/api', {
      headers: { 'User-Agent': 'Cadence-App/0.1' },
      signal: AbortSignal.timeout(8000),
    });
    if (!res.ok) return [];
    const json = (await res.json()) as Array<{
      position?: string;
      company?: string;
      location?: string;
      date?: string;
      url?: string;
      tags?: string[];
    }>;
    return (Array.isArray(json) ? json : [])
      .filter((j) => j.position && j.url)
      .slice(0, 60)
      .map((j) => ({
        company: j.company || 'Unknown',
        role: cheerio.load(j.position || '').text().trim(),
        location: j.location || 'Remote',
        source: 'remoteok',
        url: j.url!,
        tags: (j.tags || []).slice(0, 5).join(', '),
        postedAt: safeIsoDate(j.date),
      }));
  } catch {
    return [];
  }
}

async function fetchJobicyJobs(): Promise<RawJobCandidate[]> {
  try {
    const res = await fetch(
      'https://jobicy.com/api/v2/remote-jobs?count=50&industry=dev',
      { signal: AbortSignal.timeout(8000) }
    );
    if (!res.ok) return [];
    const json = (await res.json()) as {
      jobs?: Array<{
        jobTitle: string;
        companyName: string;
        jobGeo?: string;
        pubDate?: string;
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
      postedAt: safeIsoDate(j.pubDate),
    }));
  } catch {
    return [];
  }
}

async function fetchHimalayasJobs(): Promise<RawJobCandidate[]> {
  try {
    const res = await fetch('https://himalayas.app/jobs/api?limit=50', {
      signal: AbortSignal.timeout(8000),
    });
    if (!res.ok) return [];
    const json = (await res.json()) as {
      jobs?: Array<{
        title: string;
        companyName: string;
        locationRestrictions?: string[];
        pubDate?: number | string;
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
      postedAt: safeIsoDate(j.pubDate),
    }));
  } catch {
    return [];
  }
}

async function fetchWorkingNomadsJobs(): Promise<RawJobCandidate[]> {
  try {
    const res = await fetch('https://www.workingnomads.com/api/exposed_jobs/', {
      signal: AbortSignal.timeout(8000),
    });
    if (!res.ok) return [];
    const json = (await res.json()) as Array<{
      title?: string;
      company_name?: string;
      location?: string;
      pub_date?: string;
      url?: string;
      tags?: string;
      category_name?: string;
    }>;
    return (Array.isArray(json) ? json : [])
      .slice(0, 50)
      .filter((j) => j.title && j.url)
      .map((j) => ({
        company: j.company_name || 'Remote Company',
        role: cheerio.load(j.title || '').text().trim(),
        location: j.location || 'Remote',
        source: 'workingnomads',
        url: j.url!,
        tags: j.tags || j.category_name || 'Remote',
        postedAt: safeIsoDate(j.pub_date),
      }));
  } catch {
    return [];
  }
}

async function fetchWeWorkRemotelyRss(rssUrl: string): Promise<RawJobCandidate[]> {
  try {
    const res = await fetch(rssUrl, { signal: AbortSignal.timeout(8000) });
    if (!res.ok) return [];
    const xml = await res.text();
    const $ = cheerio.load(xml, { xmlMode: true });
    const items: RawJobCandidate[] = [];
    $('item').each((_, el) => {
      const rawTitle = $(el).find('title').text().trim();
      const link = $(el).find('link').text().trim();
      const pubDate = $(el).find('pubDate').text().trim();
      if (!rawTitle || !link) return;
      const parts = rawTitle.split(':');
      const company = parts.length > 1 ? parts[0].trim() : 'Remote Company';
      const role = parts.length > 1 ? parts.slice(1).join(':').trim() : rawTitle;
      items.push({
        company,
        role,
        location: 'Remote',
        source: 'weworkremotely',
        url: link,
        tags: 'Programming, Remote',
        postedAt: safeIsoDate(pubDate),
      });
    });
    return items.slice(0, 40);
  } catch {
    return [];
  }
}

async function fetchRemoteCoJobs(): Promise<RawJobCandidate[]> {
  try {
    const res = await fetch('https://remote.co/remote-jobs/developer/', {
      headers: {
        'User-Agent':
          'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36',
      },
      signal: AbortSignal.timeout(8000),
    });
    if (!res.ok) return [];
    const html = await res.text();
    const $ = cheerio.load(html);
    const items: RawJobCandidate[] = [];
    $('a[href*="/job/"]').each((_, el) => {
      const role = $(el).find('p.m-0, span.font-weight-bold').first().text().trim() || $(el).text().trim().split('\n')[0]?.trim();
      const href = $(el).attr('href');
      if (!role || !href || role.length < 3) return;
      const fullUrl = href.startsWith('http') ? href : `https://remote.co${href}`;
      items.push({
        company: 'Remote.co Listing',
        role: role.slice(0, 120),
        location: 'Remote',
        source: 'remote.co',
        url: fullUrl,
        tags: 'Remote, Developer',
        postedAt: new Date().toISOString(),
      });
    });
    return items.slice(0, 30);
  } catch {
    return [];
  }
}

async function fetchNoDeskJobs(): Promise<RawJobCandidate[]> {
  try {
    const res = await fetch('https://nodesk.co/remote-jobs/', {
      headers: {
        'User-Agent':
          'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36',
      },
      signal: AbortSignal.timeout(8000),
    });
    if (!res.ok) return [];
    const html = await res.text();
    const $ = cheerio.load(html);
    const items: RawJobCandidate[] = [];
    $('li.item, article').each((_, el) => {
      const role = $(el).find('h2, h3').first().text().trim();
      const company = $(el).find('h3, h4, .company').eq(1).text().trim() || 'NoDesk Remote';
      const href = $(el).find('a').first().attr('href');
      if (!role || !href) return;
      const fullUrl = href.startsWith('http') ? href : `https://nodesk.co${href}`;
      items.push({
        company,
        role,
        location: 'Remote',
        source: 'nodesk',
        url: fullUrl,
        tags: 'Remote',
        postedAt: new Date().toISOString(),
      });
    });
    return items.slice(0, 30);
  } catch {
    return [];
  }
}

async function fetchTheMusePage(level: string, page: number): Promise<RawJobCandidate[]> {
  try {
    const res = await fetch(
      `https://www.themuse.com/api/public/jobs?category=Software%20Engineering&level=${encodeURIComponent(
        level
      )}&page=${page}`,
      { signal: AbortSignal.timeout(8000) }
    );
    if (!res.ok) return [];
    const json = (await res.json()) as {
      results?: Array<{
        name: string;
        publication_date?: string;
        company?: { name?: string };
        locations?: Array<{ name?: string }>;
        refs?: { landing_page?: string };
        levels?: Array<{ name?: string }>;
      }>;
    };
    return (json.results || []).map((j) => ({
      company: j.company?.name || 'Unknown',
      role: j.name || 'Software Engineer',
      location: j.locations?.[0]?.name || 'Remote',
      source: 'themuse',
      url: j.refs?.landing_page || 'https://www.themuse.com/jobs',
      tags: (j.levels || []).map((l) => l.name).filter(Boolean).join(', '),
      postedAt: safeIsoDate(j.publication_date),
    }));
  } catch {
    return [];
  }
}

async function fetchLinkedInGuest(keywords: string, location: string): Promise<RawJobCandidate[]> {
  try {
    const url = `https://www.linkedin.com/jobs-guest/jobs/api/seeMoreJobPostings/search?keywords=${encodeURIComponent(
      keywords
    )}&location=${encodeURIComponent(location)}&sortBy=DD&start=0`;
    const res = await fetch(url, {
      headers: {
        'User-Agent':
          'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36',
      },
      signal: AbortSignal.timeout(8000),
    });
    if (!res.ok) return [];
    const html = await res.text();
    const $ = cheerio.load(html);
    const items: RawJobCandidate[] = [];
    $('li').each((_, el) => {
      const role = $(el).find('h3.base-search-card__title').text().trim();
      const company = $(el).find('h4.base-search-card__subtitle').text().trim();
      const loc = $(el).find('span.job-search-card__location').text().trim();
      const dt = $(el).find('time').attr('datetime');
      const link =
        $(el).find('a.base-card__full-link').attr('href') ||
        $(el).find('a').attr('href') ||
        '';
      if (role && company && link) {
        items.push({
          company,
          role,
          location: loc || location,
          source: 'linkedin',
          url: link.split('?')[0],
          tags: keywords,
          postedAt: safeIsoDate(dt),
        });
      }
    });
    return items;
  } catch {
    return [];
  }
}

async function fetchAshbyBoard(slug: string, company: string): Promise<RawJobCandidate[]> {
  try {
    const res = await fetch(
      `https://api.ashbyhq.com/posting-api/job-board/${slug}`,
      { signal: AbortSignal.timeout(7000) }
    );
    if (!res.ok) return [];
    const json = (await res.json()) as {
      jobs?: Array<{
        title: string;
        location?: string;
        publishedAt?: string;
        jobUrl?: string;
        department?: string;
      }>;
    };
    return (json.jobs || []).map((j) => ({
      company,
      role: j.title,
      location: j.location || 'Remote',
      source: 'ashby-ats',
      url: j.jobUrl || `https://jobs.ashbyhq.com/${slug}`,
      tags: j.department || 'Engineering',
      postedAt: safeIsoDate(j.publishedAt),
    }));
  } catch {
    return [];
  }
}

async function fetchGreenhouseBoard(slug: string, company: string): Promise<RawJobCandidate[]> {
  try {
    const res = await fetch(
      `https://boards-api.greenhouse.io/v1/boards/${slug}/jobs`,
      { signal: AbortSignal.timeout(7000) }
    );
    if (!res.ok) return [];
    const json = (await res.json()) as {
      jobs?: Array<{
        title: string;
        updated_at?: string;
        location?: { name?: string };
        absolute_url?: string;
      }>;
    };
    return (json.jobs || []).map((j) => ({
      company,
      role: j.title,
      location: j.location?.name || 'Remote',
      source: 'greenhouse-ats',
      url: j.absolute_url || `https://boards.greenhouse.io/${slug}`,
      tags: 'Engineering',
      postedAt: safeIsoDate(j.updated_at),
    }));
  } catch {
    return [];
  }
}

async function fetchLeverBoard(slug: string, company: string): Promise<RawJobCandidate[]> {
  try {
    const res = await fetch(
      `https://api.lever.co/v0/postings/${slug}?mode=json`,
      { signal: AbortSignal.timeout(7000) }
    );
    if (!res.ok) return [];
    const json = (await res.json()) as Array<{
      text?: string;
      createdAt?: number;
      hostedUrl?: string;
      categories?: { location?: string; team?: string; commitment?: string };
    }>;
    if (!Array.isArray(json)) return [];
    return json
      .filter((j) => j.text && j.hostedUrl)
      .map((j) => ({
        company,
        role: j.text!,
        location: j.categories?.location || 'Remote',
        source: 'lever-ats',
        url: j.hostedUrl!,
        tags: [j.categories?.team, j.categories?.commitment]
          .filter(Boolean)
          .join(', '),
        postedAt: safeIsoDate(j.createdAt),
      }));
  } catch {
    return [];
  }
}

async function fetchLocalIndiaBridge(
  query = 'software intern',
  jobType = 'internship'
): Promise<RawJobCandidate[]> {
  const baseUrl =
    process.env.LOCAL_JOB_SCRAPER_URL || 'http://127.0.0.1:8000/jobs/search';
  const sep = baseUrl.includes('?') ? '&' : '?';
  const url = `${baseUrl}${sep}q=${encodeURIComponent(
    query
  )}&location=India&country=India&job_type=${encodeURIComponent(jobType)}`;
  try {
    const res = await fetch(url, { signal: AbortSignal.timeout(4000) });
    if (!res.ok) return [];
    const data = (await res.json()) as Array<{
      title?: string;
      company?: string;
      location?: string;
      url?: string;
      postedAt?: string;
      skills?: string[];
      source?: string;
    }>;
    if (!Array.isArray(data)) return [];
    return data.map((j) => ({
      company: j.company || 'Startup',
      role: j.title || 'Software Intern',
      location: j.location || 'India / Remote',
      source: j.source || 'jobspy',
      url: j.url || baseUrl,
      tags: Array.isArray(j.skills) ? j.skills.slice(0, 5).join(', ') : '',
      postedAt: safeIsoDate(j.postedAt),
    }));
  } catch {
    return [];
  }
}

async function fetchFirecrawlSearch(
  firecrawlApiKey: string,
  userSkills: string[]
): Promise<RawJobCandidate[]> {
  const key = (firecrawlApiKey || process.env.FIRECRAWL_API_KEY || '').trim();
  if (!key) return [];

  const skillSuffix =
    userSkills.length > 0 ? ` ${userSkills.slice(0, 3).join(' ')}` : '';
  const queries = [
    `software engineer intern India${skillSuffix}`,
    `fresher software developer hiring${skillSuffix}`,
  ];

  const all: RawJobCandidate[] = [];
  for (const q of queries) {
    try {
      const res = await fetch('https://api.firecrawl.dev/v2/search', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${key}`,
        },
        body: JSON.stringify({
          query: q,
          limit: 10,
          tbs: 'qdr:w', // past week
        }),
        signal: AbortSignal.timeout(15000),
      });
      if (!res.ok) continue;
      const json = (await res.json()) as {
        data?:
          | Array<{ url?: string; title?: string; description?: string }>
          | { web?: Array<{ url?: string; title?: string; description?: string }> };
      };
      const items = Array.isArray(json.data) ? json.data : json.data?.web || [];
      for (const item of items) {
        if (!item.url || !item.title) continue;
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
        all.push({
          company,
          role: item.title.slice(0, 120),
          location: /india/i.test(`${item.title} ${item.description || ''}`)
            ? 'India'
            : 'Remote / Global',
          source: 'firecrawl-search',
          url: item.url,
          tags: item.description ? item.description.slice(0, 80) : q,
          postedAt: new Date().toISOString(),
        });
      }
    } catch {
      // skip failing query
    }
  }
  return all;
}

async function fetchFirecrawlCareers(
  firecrawlApiKey: string,
  firecrawlUrls: string[]
): Promise<RawJobCandidate[]> {
  const key = (firecrawlApiKey || process.env.FIRECRAWL_API_KEY || '').trim();
  if (!key || firecrawlUrls.length === 0) return [];

  const all: RawJobCandidate[] = [];
  for (const targetUrl of firecrawlUrls.slice(0, 10)) {
    try {
      const res = await fetch('https://api.firecrawl.dev/v2/scrape', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${key}`,
        },
        body: JSON.stringify({
          url: targetUrl,
          formats: ['extract'],
          extract: {
            prompt:
              'Extract all open software engineering, internship, fresher, or new-grad job listings from this career page.',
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
        signal: AbortSignal.timeout(15000),
      });

      if (!res.ok) continue;
      const json = (await res.json()) as {
        data?: {
          extract?: {
            jobs?: Array<{
              role?: string;
              company?: string;
              location?: string;
              url?: string;
              tags?: string;
            }>;
          };
        };
      };

      const extracted = json.data?.extract?.jobs || [];
      let fallbackCompany = 'Career Page';
      try {
        fallbackCompany = new URL(targetUrl).hostname.replace(/^www\./, '');
      } catch {
        // ignore
      }

      for (const j of extracted) {
        if (!j.role) continue;
        all.push({
          company: j.company || fallbackCompany,
          role: j.role.trim(),
          location: j.location || 'Remote / On-site',
          source: 'firecrawl',
          url: j.url && j.url.startsWith('http') ? j.url : targetUrl,
          tags: j.tags || 'Firecrawl Career Page',
          postedAt: new Date().toISOString(),
        });
      }
    } catch {
      // skip failing URL
    }
  }
  return all;
}

const NON_TECH_ROLE_REGEX =
  /\b(marketing|sales|business development|bdm|hr|human resources|recruiter|talent acquisition|content writer|copywriter|social media|seo|graphic design|account executive|customer support|operations|finance|accounting|brand ambassador|public relations)\b/i;

const NON_SKILL_TAG_REGEX =
  /^(remote|intern|internship|internships|hybrid|on-site|onsite|full-time|full time|part-time|part time|contract|freelance|fresher|entry level|entry-level|new grad|junior|india|usa|uk|europe|worldwide|anywhere|work from home|wfh|firecrawl career page|curated-feed)$/i;

function matchesSkillToken(haystack: string, skill: string): boolean {
  const escaped = skill.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  return new RegExp(`(?:^|[^a-z0-9])${escaped}(?:$|[^a-z0-9])`, 'i').test(haystack);
}

function filterAndScoreBatch(
  candidates: RawJobCandidate[],
  userSkills: string[]
): Array<RawJobCandidate & { matchScore: number; isFresherFriendly: boolean }> {
  const skillsLower = userSkills.map((s) => s.toLowerCase().trim()).filter(Boolean);
  const userWantsNonTech = skillsLower.some((s) => NON_TECH_ROLE_REGEX.test(s));

  return candidates
    .filter((c) => c.role && c.url && !SENIOR_REGEX.test(c.role))
    .filter((c) => userWantsNonTech || !NON_TECH_ROLE_REGEX.test(c.role))
    .map((c) => {
      const hay = `${c.role} ${c.tags}`.toLowerCase();
      const isFresher = FRESHER_REGEX.test(hay);
      const isSwe =
        /\b(software|developer|engineer|backend|frontend|fullstack|data|ml|ai|devops|web|sde|intern)\b/i.test(
          hay
        );

      const matchedSkills = skillsLower.filter((sk) => matchesSkillToken(hay, sk));
      let matchScore = isFresher ? (isSwe ? 88 : 82) : isSwe ? 74 : 62;
      if (matchedSkills.length > 0) {
        matchScore = Math.min(99, matchScore + matchedSkills.length * 4);
      }

      const cleanPortalTags = c.tags
        ? c.tags
            .split(/[,·]/)
            .map((t) => t.replace(/^Matches:\s*/i, '').trim())
            .filter((t) => Boolean(t) && !NON_SKILL_TAG_REGEX.test(t))
        : [];
      const combinedSkills = Array.from(
        new Set([...cleanPortalTags, ...matchedSkills])
      ).slice(0, 8);

      return {
        ...c,
        tags: combinedSkills.join(', '),
        matchScore,
        isFresherFriendly:
          skillsLower.length > 0
            ? matchedSkills.length > 0 && (isFresher || isSwe || userWantsNonTech)
            : isFresher || isSwe,
      };
    })
    .filter((c) => c.isFresherFriendly);
}

async function persistNewJobs(
  userId: string,
  jobsBatch: Array<
    RawJobCandidate & { matchScore: number; isFresherFriendly: boolean }
  >
): Promise<number> {
  if (jobsBatch.length === 0) return 0;
  const existing = await db
    .select()
    .from(scrapedJobs)
    .where(eq(scrapedJobs.userId, userId));
  const existingUrls = new Set(existing.map((e) => e.url));
  const now = new Date().toISOString();

  let added = 0;
  for (const job of jobsBatch) {
    if (existingUrls.has(job.url)) continue;
    existingUrls.add(job.url);
    await db.insert(scrapedJobs).values({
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
    });
    added += 1;
  }
  return added;
}

export function startBackgroundScrape(
  userId: string,
  userSkills: string[],
  options?: { firecrawlApiKey?: string; firecrawlUrls?: string[] }
): ScrapeStatus {
  const existingStatus = scrapeStatusByUser.get(userId);
  if (existingStatus?.isRunning) {
    return getScrapeStatus(userId);
  }

  const tasks: Array<{ name: string; run: () => Promise<RawJobCandidate[]> }> = [
    { name: 'LinkedIn (India Intern)', run: () => fetchLinkedInGuest('software engineer intern', 'India') },
    { name: 'LinkedIn (India Fresher)', run: () => fetchLinkedInGuest('software developer fresher', 'India') },
    { name: 'LinkedIn (Remote Intern)', run: () => fetchLinkedInGuest('software intern', 'Remote') },
    { name: 'WeWorkRemotely (Programming)', run: () => fetchWeWorkRemotelyRss('https://weworkremotely.com/categories/remote-programming-jobs.rss') },
    { name: 'WeWorkRemotely (Full-Stack)', run: () => fetchWeWorkRemotelyRss('https://weworkremotely.com/categories/remote-full-stack-programming-jobs.rss') },
    { name: 'WeWorkRemotely (Front-End)', run: () => fetchWeWorkRemotelyRss('https://weworkremotely.com/categories/remote-front-end-programming-jobs.rss') },
    { name: 'WeWorkRemotely (Back-End)', run: () => fetchWeWorkRemotelyRss('https://weworkremotely.com/categories/remote-back-end-programming-jobs.rss') },
    { name: 'RemoteOK', run: () => fetchRemoteOkJobs() },
    { name: 'Remotive (Software Dev)', run: () => fetchRemotiveCategory('software-dev') },
    { name: 'Remotive (Data & AI)', run: () => fetchRemotiveCategory('data') },
    { name: 'Himalayas', run: () => fetchHimalayasJobs() },
    { name: 'Working Nomads', run: () => fetchWorkingNomadsJobs() },
    { name: 'Remote.co (Developer)', run: () => fetchRemoteCoJobs() },
    { name: 'NoDesk (Remote)', run: () => fetchNoDeskJobs() },
    { name: 'Jobicy (Dev)', run: () => fetchJobicyJobs() },
    { name: 'Arbeitnow (Page 1)', run: () => fetchArbeitnowPage(1) },
    { name: 'Arbeitnow (Page 2)', run: () => fetchArbeitnowPage(2) },
    { name: 'The Muse (Internships)', run: () => fetchTheMusePage('Internship', 1) },
    { name: 'The Muse (Entry Level)', run: () => fetchTheMusePage('Entry Level', 1) },
    { name: 'Ashby: Linear', run: () => fetchAshbyBoard('linear', 'Linear') },
    { name: 'Ashby: Retool', run: () => fetchAshbyBoard('retool', 'Retool') },
    { name: 'Ashby: Perplexity', run: () => fetchAshbyBoard('perplexity', 'Perplexity') },
    { name: 'Ashby: Supabase', run: () => fetchAshbyBoard('supabase', 'Supabase') },
    { name: 'Ashby: Ramp', run: () => fetchAshbyBoard('ramp', 'Ramp') },
    { name: 'Ashby: Modal', run: () => fetchAshbyBoard('modal', 'Modal') },
    { name: 'Greenhouse: Stripe', run: () => fetchGreenhouseBoard('stripe', 'Stripe') },
    { name: 'Greenhouse: Databricks', run: () => fetchGreenhouseBoard('databricks', 'Databricks') },
    { name: 'Greenhouse: Discord', run: () => fetchGreenhouseBoard('discord', 'Discord') },
    { name: 'Greenhouse: Figma', run: () => fetchGreenhouseBoard('figma', 'Figma') },
    { name: 'Greenhouse: Cloudflare', run: () => fetchGreenhouseBoard('cloudflare', 'Cloudflare') },
    { name: 'Greenhouse: GitLab', run: () => fetchGreenhouseBoard('gitlab', 'GitLab') },
    { name: 'Greenhouse: MongoDB', run: () => fetchGreenhouseBoard('mongodb', 'MongoDB') },
    { name: 'Greenhouse: Postman', run: () => fetchGreenhouseBoard('postman', 'Postman') },
    { name: 'Lever: Plaid', run: () => fetchLeverBoard('plaid', 'Plaid') },
    { name: 'Lever: Palantir', run: () => fetchLeverBoard('palantir', 'Palantir') },
    { name: 'JobSpy Bridge (India Intern)', run: () => fetchLocalIndiaBridge('software intern', 'internship') },
    { name: 'JobSpy Bridge (India Fresher)', run: () => fetchLocalIndiaBridge('software developer fresher', 'fulltime') },
    ...(options?.firecrawlApiKey
      ? [
          {
            name: 'Firecrawl (Web Search)',
            run: () =>
              fetchFirecrawlSearch(options.firecrawlApiKey!, userSkills),
          },
        ]
      : []),
    ...(options?.firecrawlApiKey && (options.firecrawlUrls?.length || 0) > 0
      ? [
          {
            name: 'Firecrawl (Target Careers)',
            run: () =>
              fetchFirecrawlCareers(
                options.firecrawlApiKey!,
                options.firecrawlUrls!
              ),
          },
        ]
      : []),
  ];

  stopRequestedByUser.delete(userId);
  const status: ScrapeStatus = {
    isRunning: true,
    currentSource: tasks[0].name,
    sourcesDone: 0,
    totalSources: tasks.length,
    newJobsFound: 0,
    startedAt: new Date().toISOString(),
  };
  scrapeStatusByUser.set(userId, status);

  const deadline = Date.now() + 15 * 60 * 1000;

  (async () => {
    try {
      for (let i = 0; i < tasks.length; i++) {
        if (stopRequestedByUser.has(userId) || Date.now() > deadline) break;
        const task = tasks[i];
        status.currentSource = task.name;
        const raw = await task.run();
        const filtered = filterAndScoreBatch(raw, userSkills);
        const added = await persistNewJobs(userId, filtered);
        status.newJobsFound += added;
        status.sourcesDone = i + 1;
      }
    } catch (err) {
      console.error('Background scrape error:', err);
    } finally {
      status.isRunning = false;
      status.currentSource = stopRequestedByUser.has(userId) ? 'Stopped' : 'Completed';
    }
  })();

  return getScrapeStatus(userId);
}
