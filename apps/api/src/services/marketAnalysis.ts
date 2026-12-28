import crypto from 'node:crypto';
import { GoogleGenAI } from '@google/genai';
import type {
  MarketAnalysisReportDTO,
  MarketDomainRadarDTO,
  MarketExperienceLevel,
  MarketSkillItemDTO,
  MarketTechStackTrendDTO,
} from '@cadence/shared';

const EXPERIENCE_LABELS: Record<MarketExperienceLevel, string> = {
  student_intern: 'Student / Intern',
  fresher_0_1: 'Fresher / New Grad (0–1 yr)',
  junior_1_3: 'Junior Engineer (1–3 yrs)',
  mid_3_5: 'Mid-Level Engineer (3–5 yrs)',
  senior_5_plus: 'Senior / Staff Engineer (5+ yrs)',
};

interface CrawledSource {
  title: string;
  url: string;
  snippet: string;
}

async function crawlMarketWithFirecrawl(
  firecrawlApiKey: string,
  experienceLevel: MarketExperienceLevel,
  targetRole: string
): Promise<{ sources: CrawledSource[]; usedFirecrawl: boolean }> {
  const key = (firecrawlApiKey || process.env.FIRECRAWL_API_KEY || '').trim();
  const expLabel = EXPERIENCE_LABELS[experienceLevel];
  const roleLabel = targetRole.trim() || 'Software Engineer';

  const sources: CrawledSource[] = [];
  const seenUrls = new Set<string>();

  if (key) {
    const queries = [
      `top in-demand ${roleLabel} tech stack skills hiring trends 2026`,
      `most wanted developer skills ${expLabel} ${roleLabel} job market`,
      `future of IT software engineering hiring AI skills roadmap 2026 2027`,
    ];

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
            limit: 6,
            scrapeOptions: {
              formats: ['markdown'],
              onlyMainContent: true,
            },
          }),
          signal: AbortSignal.timeout(20_000),
        });
        if (!res.ok) continue;
        const json = (await res.json()) as {
          data?:
            | Array<{ url?: string; title?: string; description?: string; markdown?: string }>
            | { web?: Array<{ url?: string; title?: string; description?: string; markdown?: string }> };
        };
        const items = Array.isArray(json.data) ? json.data : json.data?.web || [];

        for (const item of items) {
          if (!item.url || seenUrls.has(item.url)) continue;
          seenUrls.add(item.url);
          const snippet = (item.markdown || item.description || '')
            .replace(/\s+/g, ' ')
            .trim()
            .slice(0, 600);
          sources.push({
            title: (item.title || item.url).slice(0, 140),
            url: item.url,
            snippet,
          });
        }
      } catch {
        // continue with remaining queries
      }
    }
  }

  if (sources.length > 0) {
    return { sources: sources.slice(0, 16), usedFirecrawl: true };
  }

  // Live public fallback via HackerNews Algolia if Firecrawl key is missing/rate-limited
  try {
    const hnRes = await fetch(
      `https://hn.algolia.com/api/v1/search?query=${encodeURIComponent(
        `${roleLabel} hiring tech stack skills`
      )}&tags=story&hitsPerPage=8`,
      { signal: AbortSignal.timeout(8000) }
    );
    if (hnRes.ok) {
      const hnJson = (await hnRes.json()) as {
        hits?: Array<{ title?: string; url?: string; objectID?: string }>;
      };
      for (const h of hnJson.hits || []) {
        const url =
          h.url || `https://news.ycombinator.com/item?id=${h.objectID || ''}`;
        if (!h.title || seenUrls.has(url)) continue;
        seenUrls.add(url);
        sources.push({
          title: h.title.slice(0, 140),
          url,
          snippet: `Hacker News industry discussion: ${h.title}`,
        });
      }
    }
  } catch {
    // ignore fallback network errors
  }

  return { sources: sources.slice(0, 12), usedFirecrawl: false };
}

function clampScore(n: unknown, fallback = 50): number {
  const num = Number(n);
  if (!Number.isFinite(num)) return fallback;
  return Math.min(100, Math.max(0, Math.round(num)));
}

function buildLocalMarketFallback(params: {
  experienceLevel: MarketExperienceLevel;
  targetRole: string;
  resumeText: string;
  projectsText: string;
  sources: CrawledSource[];
  usedFirecrawl: boolean;
}): MarketAnalysisReportDTO {
  const combined = `${params.resumeText}\n${params.projectsText}`.toLowerCase();

  const benchmarkSkills: Array<{
    skill: string;
    regex: RegExp;
    category: string;
    demand: number;
    hype: number;
    reason: string;
  }> = [
    {
      skill: 'TypeScript',
      regex: /\b(typescript|ts)\b/i,
      category: 'Languages',
      demand: 92,
      hype: 86,
      reason: 'Default typed standard for modern web, APIs, and full-stack teams.',
    },
    {
      skill: 'Python',
      regex: /\bpython\b/i,
      category: 'Languages',
      demand: 94,
      hype: 92,
      reason: 'Dominates AI/LLM tooling, backend services, and data pipelines.',
    },
    {
      skill: 'React / Next.js',
      regex: /\b(react|next\.?js)\b/i,
      category: 'Frontend',
      demand: 90,
      hype: 84,
      reason: 'Highest hiring volume across product startups and SaaS.',
    },
    {
      skill: 'Node.js / Fastify / Express',
      regex: /\b(node\.?js|fastify|express|nest\.?js)\b/i,
      category: 'Backend',
      demand: 84,
      hype: 74,
      reason: 'Widely adopted for scalable REST/WebSocket backends.',
    },
    {
      skill: 'PostgreSQL / SQL',
      regex: /\b(postgres|postgresql|sql|mysql|sqlite|turso)\b/i,
      category: 'Databases',
      demand: 91,
      hype: 78,
      reason: 'Core production data modeling and query optimization requirement.',
    },
    {
      skill: 'Docker & Containers',
      regex: /\b(docker|kubernetes|k8s|container)\b/i,
      category: 'Cloud & DevOps',
      demand: 86,
      hype: 80,
      reason: 'Expected baseline for reproducible deployments and CI/CD.',
    },
    {
      skill: 'AWS / Cloud Infra',
      regex: /\b(aws|gcp|azure|cloud|terraform|ci\/cd)\b/i,
      category: 'Cloud & DevOps',
      demand: 88,
      hype: 82,
      reason: 'Production hosting, serverless, and observability skills differentiate candidates.',
    },
    {
      skill: 'AI / LLM Engineering (RAG & Agents)',
      regex: /\b(llm|rag|openai|gemini|langchain|ai|agent|vector)\b/i,
      category: 'AI & Data',
      demand: 85,
      hype: 97,
      reason: 'Fastest-growing differentiator across fresher and mid-level hiring.',
    },
    {
      skill: 'System Design & Caching (Redis)',
      regex: /\b(redis|kafka|queue|system design|microservice|distributed)\b/i,
      category: 'Architecture',
      demand: 82,
      hype: 79,
      reason: 'Separates production-ready engineers from basic CRUD builders.',
    },
    {
      skill: 'Automated Testing (Playwright / Jest / Vitest)',
      regex: /\b(jest|vitest|playwright|cypress|pytest|unit test)\b/i,
      category: 'Quality',
      demand: 76,
      hype: 70,
      reason: 'Signals engineering rigor and maintainability in team codebases.',
    },
  ];

  const strongSkills: MarketSkillItemDTO[] = [];
  const skillsToGain: MarketSkillItemDTO[] = [];

  for (const item of benchmarkSkills) {
    const hasSkill = item.regex.test(combined);
    if (hasSkill) {
      strongSkills.push({
        skill: item.skill,
        category: item.category,
        marketDemand: item.demand,
        hypeScore: item.hype,
        userLevel: 78,
        status: 'strong',
        reason: item.reason,
      });
    } else {
      skillsToGain.push({
        skill: item.skill,
        category: item.category,
        marketDemand: item.demand,
        hypeScore: item.hype,
        userLevel: 15,
        status: 'missing',
        reason: item.reason,
      });
    }
  }

  const matchedRatio = strongSkills.length / benchmarkSkills.length;
  const projectSourceLength =
    params.projectsText.trim().length > 0
      ? params.projectsText.trim().length
      : Math.round(params.resumeText.trim().length * 0.35);
  const projectLenScore = Math.min(100, Math.round((projectSourceLength / 450) * 100));
  const readinessScore = Math.min(95, Math.max(28, Math.round(matchedRatio * 75 + projectLenScore * 0.25)));
  const marketAlignmentScore = Math.min(95, Math.max(25, Math.round(matchedRatio * 100)));

  const domainRadar: MarketDomainRadarDTO[] = [
    {
      domain: 'Backend & APIs',
      userScore: /\b(node|python|java|go|fastapi|express|spring|api)\b/i.test(combined) ? 78 : 32,
      marketDemand: 90,
    },
    {
      domain: 'Frontend & UI',
      userScore: /\b(react|next|vue|tailwind|typescript|css|html)\b/i.test(combined) ? 76 : 30,
      marketDemand: 85,
    },
    {
      domain: 'Databases',
      userScore: /\b(sql|postgres|mongo|redis|drizzle|prisma)\b/i.test(combined) ? 74 : 28,
      marketDemand: 88,
    },
    {
      domain: 'Cloud & DevOps',
      userScore: /\b(docker|aws|gcp|linux|ci|github actions|kubernetes)\b/i.test(combined) ? 70 : 22,
      marketDemand: 84,
    },
    {
      domain: 'AI / LLM Stack',
      userScore: /\b(gemini|openai|llm|rag|langchain|ml|pytorch)\b/i.test(combined) ? 75 : 20,
      marketDemand: 92,
    },
    {
      domain: 'Testing & Scale',
      userScore: /\b(test|vitest|jest|playwright|redis|kafka)\b/i.test(combined) ? 68 : 24,
      marketDemand: 79,
    },
  ];

  const techTrends: MarketTechStackTrendDTO[] = [
    {
      stack: 'TypeScript + Next.js / React',
      demandScore: 92,
      hypeScore: 85,
      rewardScore: 90,
      horizon: 'learn_now',
      whyLearn: 'Highest volume of product engineering roles and rapid full-stack shipping.',
    },
    {
      stack: 'Python + FastAPI + LLM/RAG Agents',
      demandScore: 88,
      hypeScore: 98,
      rewardScore: 96,
      horizon: 'rising_2026',
      whyLearn: 'Fastest salary and interview callback multiplier in AI-native teams.',
    },
    {
      stack: 'Docker + CI/CD + Cloud (AWS/GCP)',
      demandScore: 86,
      hypeScore: 79,
      rewardScore: 87,
      horizon: 'learn_now',
      whyLearn: 'Required to deploy, monitor, and scale real projects beyond localhost.',
    },
    {
      stack: 'PostgreSQL + Redis + Event Queues',
      demandScore: 89,
      hypeScore: 76,
      rewardScore: 88,
      horizon: 'learn_now',
      whyLearn: 'Core backend interview and production reliability differentiator.',
    },
    {
      stack: 'Go / Rust High-Throughput Services',
      demandScore: 72,
      hypeScore: 88,
      rewardScore: 84,
      horizon: 'future_bet',
      whyLearn: 'Increasingly rewarded for infrastructure, fintech, and AI runtime tooling.',
    },
  ];

  return {
    id: `mkt-${crypto.randomUUID().slice(0, 8)}`,
    generatedAt: new Date().toISOString(),
    experienceLevel: params.experienceLevel,
    targetRole: params.targetRole.trim() || 'Software Engineer',
    readinessScore,
    marketAlignmentScore,
    projectDepthScore: Math.max(25, projectLenScore),
    summary: `Evaluated your ${EXPERIENCE_LABELS[params.experienceLevel]} profile against ${params.sources.length} live market signals. You already match ${strongSkills.length} high-demand skills; adding the top ${Math.min(3, skillsToGain.length)} missing stacks will sharply boost interview conversion.`,
    strongSkills,
    skillsToGain: skillsToGain.slice(0, 6),
    domainRadar,
    techTrends,
    futureOfHiring: [
      'AI-assisted coding is now baseline; companies screen for system architecture, debugging depth, and end-to-end ownership.',
      'Production-deployed projects with real users, telemetry, and CI/CD outperform generic clone tutorials.',
      'Full-stack fluency + AI workflow integration (RAG, structured outputs, tool calling) commands the highest callback rate for freshers and early-career engineers.',
      'Data modeling, SQL performance, and cloud containerization remain non-negotiable across backend interviews.',
    ],
    projectRecommendations: [
      'Add live deployment links, architecture diagrams, and measurable metrics (latency, throughput, users) to your top 2 projects.',
      'Incorporate automated integration tests and Dockerized setup so recruiters can verify engineering rigor quickly.',
      'Build or extend one project with real-time streaming, caching (Redis), or AI agent/RAG orchestration.',
    ],
    crawledSources: params.sources,
    usedFirecrawl: params.usedFirecrawl,
    analyzedBy: 'local-fallback',
  };
}

export async function runMarketAnalysis(params: {
  experienceLevel: MarketExperienceLevel;
  targetRole: string;
  resumeText: string;
  projectsText: string;
  firecrawlApiKey?: string;
  geminiApiKey?: string;
  geminiModel?: string;
}): Promise<MarketAnalysisReportDTO> {
  const { sources, usedFirecrawl } = await crawlMarketWithFirecrawl(
    params.firecrawlApiKey || '',
    params.experienceLevel,
    params.targetRole
  );

  const geminiKey = (params.geminiApiKey || process.env.GEMINI_API_KEY || '').trim();
  if (!geminiKey) {
    return buildLocalMarketFallback({
      ...params,
      sources,
      usedFirecrawl,
    });
  }

  try {
    const ai = new GoogleGenAI({ apiKey: geminiKey });
    const model = (params.geminiModel || 'gemini-2.5-flash').trim();
    const expLabel = EXPERIENCE_LABELS[params.experienceLevel];
    const roleLabel = params.targetRole.trim() || 'Software Engineer';

    const sourcesText = sources
      .map((s, i) => `[${i + 1}] ${s.title} (${s.url})\n${s.snippet}`)
      .join('\n\n');

    const prompt = `You are a Principal Tech Hiring & Market Intelligence Analyst.
Analyze the candidate's profile against LIVE crawled internet market trends and return a STRICT JSON object (no markdown fences).

Candidate Experience Level: ${expLabel}
Target Role: ${roleLabel}

Candidate Resume:
${params.resumeText.slice(0, 7000)}

Candidate Projects:
${
  params.projectsText.trim()
    ? params.projectsText.slice(0, 4500)
    : 'Not provided separately — extract and evaluate the projects listed in the Candidate Resume above.'
}

Live Crawled Web Market Data (${usedFirecrawl ? 'via Firecrawl' : 'via Live Tech Feed'}):
${sourcesText || 'No external sources available; use current 2026 software industry hiring standards.'}

Return JSON with this EXACT structure:
{
  "readinessScore": number (0-100),
  "marketAlignmentScore": number (0-100),
  "projectDepthScore": number (0-100),
  "summary": "2-3 sentence executive assessment tailored to their experience level",
  "strongSkills": [
    { "skill": "string", "category": "string", "marketDemand": 0-100, "hypeScore": 0-100, "userLevel": 0-100, "status": "strong", "reason": "string" }
  ],
  "skillsToGain": [
    { "skill": "string", "category": "string", "marketDemand": 0-100, "hypeScore": 0-100, "userLevel": 0-100, "status": "missing" | "improve", "reason": "string" }
  ],
  "domainRadar": [
    { "domain": "Backend & APIs", "userScore": 0-100, "marketDemand": 0-100 },
    { "domain": "Frontend & UI", "userScore": 0-100, "marketDemand": 0-100 },
    { "domain": "Databases", "userScore": 0-100, "marketDemand": 0-100 },
    { "domain": "Cloud & DevOps", "userScore": 0-100, "marketDemand": 0-100 },
    { "domain": "AI / LLM Stack", "userScore": 0-100, "marketDemand": 0-100 },
    { "domain": "System Design & Testing", "userScore": 0-100, "marketDemand": 0-100 }
  ],
  "techTrends": [
    { "stack": "string", "demandScore": 0-100, "hypeScore": 0-100, "rewardScore": 0-100, "horizon": "learn_now" | "rising_2026" | "future_bet", "whyLearn": "string" }
  ],
  "futureOfHiring": ["4-5 concrete, specific insights about the future of IT hiring & industry shifts for this experience level"],
  "projectRecommendations": ["3-4 actionable ways to upgrade their listed projects to match industry hiring standards"]
}
Provide 5-8 items in strongSkills, 5-7 in skillsToGain, 6 in domainRadar, and 5-6 in techTrends.`;

    const response = await ai.models.generateContent({
      model,
      contents: prompt,
      config: { responseMimeType: 'application/json' },
    });

    const rawText = (response.text || '').trim();
    const cleaned = rawText.replace(/^```json\s*/i, '').replace(/```$/, '').trim();
    const parsed = JSON.parse(cleaned) as Partial<MarketAnalysisReportDTO>;

    const normSkill = (
      s: Partial<MarketSkillItemDTO>,
      defaultStatus: 'strong' | 'missing'
    ): MarketSkillItemDTO => ({
      skill: String(s.skill || 'Skill'),
      category: String(s.category || 'Core'),
      marketDemand: clampScore(s.marketDemand, 80),
      hypeScore: clampScore(s.hypeScore, 75),
      userLevel: clampScore(s.userLevel, defaultStatus === 'strong' ? 80 : 20),
      status:
        s.status === 'strong' || s.status === 'improve' || s.status === 'missing'
          ? s.status
          : defaultStatus,
      reason: String(s.reason || ''),
    });

    return {
      id: `mkt-${crypto.randomUUID().slice(0, 8)}`,
      generatedAt: new Date().toISOString(),
      experienceLevel: params.experienceLevel,
      targetRole: roleLabel,
      readinessScore: clampScore(parsed.readinessScore, 65),
      marketAlignmentScore: clampScore(parsed.marketAlignmentScore, 65),
      projectDepthScore: clampScore(parsed.projectDepthScore, 60),
      summary: String(parsed.summary || 'Market analysis completed.'),
      strongSkills: Array.isArray(parsed.strongSkills)
        ? parsed.strongSkills.map((s) => normSkill(s, 'strong'))
        : [],
      skillsToGain: Array.isArray(parsed.skillsToGain)
        ? parsed.skillsToGain.map((s) => normSkill(s, 'missing'))
        : [],
      domainRadar: Array.isArray(parsed.domainRadar)
        ? parsed.domainRadar.map((d) => ({
            domain: String(d.domain || 'Domain'),
            userScore: clampScore(d.userScore, 40),
            marketDemand: clampScore(d.marketDemand, 85),
          }))
        : [],
      techTrends: Array.isArray(parsed.techTrends)
        ? parsed.techTrends.map((t) => ({
            stack: String(t.stack || 'Stack'),
            demandScore: clampScore(t.demandScore, 80),
            hypeScore: clampScore(t.hypeScore, 80),
            rewardScore: clampScore(t.rewardScore, 82),
            horizon:
              t.horizon === 'learn_now' ||
              t.horizon === 'rising_2026' ||
              t.horizon === 'future_bet'
                ? t.horizon
                : 'learn_now',
            whyLearn: String(t.whyLearn || ''),
          }))
        : [],
      futureOfHiring: Array.isArray(parsed.futureOfHiring)
        ? parsed.futureOfHiring.map(String)
        : [],
      projectRecommendations: Array.isArray(parsed.projectRecommendations)
        ? parsed.projectRecommendations.map(String)
        : [],
      crawledSources: sources,
      usedFirecrawl,
      analyzedBy: 'gemini',
    };
  } catch {
    return buildLocalMarketFallback({
      ...params,
      sources,
      usedFirecrawl,
    });
  }
}
