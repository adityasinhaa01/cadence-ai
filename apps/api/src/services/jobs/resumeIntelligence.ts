import crypto from 'node:crypto';
import type { JobPreferencesDTO, ResumeIntelligenceDTO } from '@cadence/shared';
import { getUserSettingsMap, upsertUserSettings } from '../auth.js';

export const SKILL_ALIAS_MAP: Record<string, string[]> = {
  javascript: ['JavaScript'],
  js: ['JavaScript'],
  ecmascript: ['JavaScript'],
  typescript: ['TypeScript'],
  ts: ['TypeScript'],
  nodejs: ['Node.js'],
  'node.js': ['Node.js'],
  node: ['Node.js'],
  reactjs: ['React'],
  'react.js': ['React'],
  react: ['React'],
  nextjs: ['Next.js'],
  'next.js': ['Next.js'],
  expressjs: ['Express'],
  'express.js': ['Express'],
  express: ['Express'],
  fastify: ['Fastify'],
  postgres: ['PostgreSQL'],
  postgresql: ['PostgreSQL'],
  mysql: ['MySQL'],
  sqlite: ['SQLite'],
  mongo: ['MongoDB'],
  mongodb: ['MongoDB'],
  redis: ['Redis'],
  python: ['Python'],
  django: ['Django'],
  fastapi: ['FastAPI'],
  flask: ['Flask'],
  java: ['Java'],
  'spring boot': ['Spring Boot'],
  springboot: ['Spring Boot'],
  'c++': ['C++'],
  cpp: ['C++'],
  'c#': ['C#'],
  csharp: ['C#'],
  golang: ['Go'],
  go: ['Go'],
  rust: ['Rust'],
  sql: ['SQL'],
  graphql: ['GraphQL'],
  rest: ['REST APIs'],
  'rest api': ['REST APIs'],
  'rest apis': ['REST APIs'],
  'restful services': ['REST APIs'],
  'restful api': ['REST APIs'],
  docker: ['Docker'],
  k8s: ['Kubernetes'],
  kubernetes: ['Kubernetes'],
  aws: ['AWS'],
  'amazon web services': ['AWS'],
  gcp: ['GCP'],
  'google cloud': ['GCP'],
  azure: ['Azure'],
  git: ['Git'],
  linux: ['Linux'],
  tailwind: ['Tailwind CSS'],
  'tailwind css': ['Tailwind CSS'],
  html: ['HTML'],
  css: ['CSS'],
  ml: ['Machine Learning'],
  'machine learning': ['Machine Learning'],
  pytorch: ['PyTorch'],
  tensorflow: ['TensorFlow'],
  langchain: ['LangChain'],
  genai: ['GenAI'],
  llm: ['LLMs'],
  llms: ['LLMs'],
  flutter: ['Flutter'],
  dart: ['Dart'],
  'react native': ['React Native'],
  electron: ['Electron'],
  mern: ['MongoDB', 'Express', 'React', 'Node.js'],
  mean: ['MongoDB', 'Express', 'Angular', 'Node.js'],
  lamp: ['Linux', 'Apache', 'MySQL', 'PHP'],
};

export const ALL_CANONICAL_SKILLS = Array.from(
  new Set(Object.values(SKILL_ALIAS_MAP).flat())
);

export const DEFAULT_JOB_PREFERENCES: JobPreferencesDTO = {
  preferredCountries: ['India', 'Remote'],
  preferredCities: ['Bengaluru', 'Hyderabad', 'Pune', 'Delhi NCR', 'Mumbai'],
  workModes: ['remote', 'hybrid', 'onsite'],
  employmentTypes: ['internship', 'fulltime'],
  minExperienceYears: 0,
  maxExperienceYears: 2,
  graduationYear: '',
  openToRelocation: true,
  careerTracks: ['Software Engineering', 'Backend Development', 'Full-Stack Development'],
  maxPostingAgeDays: 14,
  scanMode: 'deep',
  autoScanInterval: 'manual',
  firecrawlCreditBudget: 15,
  weights: {
    requiredSkills: 35,
    experienceEducation: 25,
    targetRole: 15,
    projectRelevance: 10,
    locationEligibility: 10,
    preferredSkills: 5,
  },
};

export function normalizeSkillList(rawSkills: string[]): {
  demonstrated: string[];
  inferred: string[];
  all: string[];
} {
  const demonstrated = new Set<string>();
  const inferred = new Set<string>();

  for (const raw of rawSkills) {
    const cleaned = raw.trim().toLowerCase();
    if (!cleaned) continue;
    const mapped = SKILL_ALIAS_MAP[cleaned];
    if (mapped) {
      if (mapped.length > 1) {
        for (const m of mapped) inferred.add(m);
      } else {
        demonstrated.add(mapped[0]);
      }
    } else {
      demonstrated.add(raw.trim());
    }
  }

  // Infer parent language/runtime from frameworks
  if (demonstrated.has('Spring Boot')) inferred.add('Java');
  if (demonstrated.has('FastAPI') || demonstrated.has('Django') || demonstrated.has('Flask')) {
    inferred.add('Python');
  }
  if (demonstrated.has('React') || demonstrated.has('Next.js') || demonstrated.has('Express')) {
    inferred.add('JavaScript');
  }

  const all = Array.from(new Set([...demonstrated, ...inferred]));
  return {
    demonstrated: Array.from(demonstrated),
    inferred: Array.from(inferred).filter((s) => !demonstrated.has(s)),
    all,
  };
}

export function extractSkillsFromText(text: string): {
  demonstrated: string[];
  inferred: string[];
  all: string[];
} {
  const lower = text.toLowerCase();
  const foundRaw: string[] = [];

  for (const alias of Object.keys(SKILL_ALIAS_MAP)) {
    const escaped = alias.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const regex = new RegExp(`(?:^|[^a-z0-9])${escaped}(?:$|[^a-z0-9])`, 'i');
    if (regex.test(lower)) {
      foundRaw.push(alias);
    }
  }
  return normalizeSkillList(foundRaw);
}

function detectRoleFamilies(skills: string[], explicitTracks: string[]): string[] {
  const set = new Set(skills.map((s) => s.toLowerCase()));
  const families = new Set<string>(['Software Engineering', ...explicitTracks]);

  const hasBackend = ['node.js', 'express', 'fastify', 'python', 'django', 'fastapi', 'java', 'spring boot', 'go', 'postgresql', 'mysql', 'mongodb'].some((k) => set.has(k));
  const hasFrontend = ['react', 'next.js', 'typescript', 'javascript', 'tailwind css', 'html', 'css'].some((k) => set.has(k));

  if (hasBackend) families.add('Backend Development');
  if (hasFrontend) families.add('Frontend Development');
  if (hasBackend && hasFrontend) families.add('Full-Stack Development');
  if (set.has('python') || set.has('fastapi') || set.has('django')) families.add('Python Development');
  if (set.has('java') || set.has('spring boot')) families.add('Java Development');
  if (['machine learning', 'pytorch', 'tensorflow', 'langchain', 'genai', 'llms'].some((k) => set.has(k))) {
    families.add('AI & ML Engineering');
  }
  if (['flutter', 'dart', 'react native'].some((k) => set.has(k))) families.add('Mobile Development');
  if (['docker', 'kubernetes', 'aws', 'gcp', 'azure', 'linux'].some((k) => set.has(k))) {
    families.add('DevOps & Cloud Engineering');
  }

  return Array.from(families);
}

export function generateSearchQueries(
  roleFamilies: string[],
  prefs: JobPreferencesDTO
): string[] {
  const queries: string[] = [];
  const wantsIntern = prefs.employmentTypes.includes('internship');
  const wantsFull = prefs.employmentTypes.includes('fulltime');

  const baseRoles: string[] = [];
  if (roleFamilies.includes('Software Engineering')) baseRoles.push('Software Engineer');
  if (roleFamilies.includes('Backend Development')) baseRoles.push('Backend Developer');
  if (roleFamilies.includes('Full-Stack Development')) baseRoles.push('Full Stack Developer');
  if (roleFamilies.includes('Frontend Development')) baseRoles.push('Frontend Developer');
  if (roleFamilies.includes('Python Development')) baseRoles.push('Python Developer');
  if (roleFamilies.includes('Java Development')) baseRoles.push('Java Developer');
  if (roleFamilies.includes('AI & ML Engineering')) baseRoles.push('AI Engineer', 'Machine Learning');
  if (roleFamilies.includes('Mobile Development')) baseRoles.push('Mobile Developer');
  if (roleFamilies.includes('DevOps & Cloud Engineering')) baseRoles.push('DevOps Engineer');

  for (const role of baseRoles.slice(0, 6)) {
    if (wantsIntern) queries.push(`${role} Intern`);
    if (wantsFull) {
      if (prefs.maxExperienceYears <= 1) {
        queries.push(`${role} Fresher`);
        queries.push(`Junior ${role}`);
      } else {
        queries.push(role);
      }
    }
  }
  if (wantsIntern) queries.push('SDE Intern');
  if (wantsFull && prefs.maxExperienceYears <= 1) queries.push('SDE 1', 'Graduate Engineer Trainee');

  return Array.from(new Set(queries)).slice(0, 12);
}

export async function getUserJobPreferences(userId: string): Promise<JobPreferencesDTO> {
  const map = await getUserSettingsMap(userId);
  if (!map.jobPreferencesJson) return { ...DEFAULT_JOB_PREFERENCES };
  try {
    const parsed = JSON.parse(map.jobPreferencesJson) as Partial<JobPreferencesDTO>;
    return {
      ...DEFAULT_JOB_PREFERENCES,
      ...parsed,
      weights: {
        ...DEFAULT_JOB_PREFERENCES.weights,
        ...(parsed.weights || {}),
      },
    };
  } catch {
    return { ...DEFAULT_JOB_PREFERENCES };
  }
}

export async function saveUserJobPreferences(
  userId: string,
  prefs: Partial<JobPreferencesDTO>
): Promise<JobPreferencesDTO> {
  const current = await getUserJobPreferences(userId);
  const merged: JobPreferencesDTO = {
    ...current,
    ...prefs,
    weights: {
      ...current.weights,
      ...(prefs.weights || {}),
    },
  };
  await upsertUserSettings(userId, { jobPreferencesJson: JSON.stringify(merged) });
  return merged;
}

export async function getUnifiedResumeIntelligence(
  userId: string
): Promise<ResumeIntelligenceDTO> {
  const map = await getUserSettingsMap(userId);
  const prefs = await getUserJobPreferences(userId);
  const rawResume = (map.userResumeText || '').trim();
  const explicitSkills = (map.resumeSkills || '')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);

  const hash = crypto
    .createHash('sha256')
    .update(
      JSON.stringify({
        rawResume,
        explicitSkills,
        careerTracks: prefs.careerTracks,
        employmentTypes: prefs.employmentTypes,
        maxExp: prefs.maxExperienceYears,
      })
    )
    .digest('hex')
    .slice(0, 16);

  if (map.resumeIntelligenceCache) {
    try {
      const cached = JSON.parse(map.resumeIntelligenceCache) as ResumeIntelligenceDTO;
      if (cached.hash === hash) return cached;
    } catch {
      // regenerate
    }
  }

  const fromText = rawResume ? extractSkillsFromText(rawResume) : { demonstrated: [], inferred: [], all: [] };
  const fromExplicit = normalizeSkillList(explicitSkills);

  const demonstratedSkills = Array.from(new Set([...fromExplicit.demonstrated, ...fromText.demonstrated]));
  const inferredSkills = Array.from(new Set([...fromExplicit.inferred, ...fromText.inferred])).filter(
    (s) => !demonstratedSkills.includes(s)
  );
  const normalizedSkills = Array.from(new Set([...demonstratedSkills, ...inferredSkills]));

  const roleFamilies = detectRoleFamilies(normalizedSkills, prefs.careerTracks);
  const generatedQueries = generateSearchQueries(roleFamilies, prefs);

  const gradMatch = rawResume.match(/\b(202[3-9]|2030)\b/);
  const graduationYear = prefs.graduationYear || (gradMatch ? gradMatch[1] : '');
  const experienceLevel =
    prefs.maxExperienceYears <= 0
      ? 'student_intern'
      : prefs.maxExperienceYears <= 1
        ? 'fresher_0_1'
        : 'junior_1_3';

  const result: ResumeIntelligenceDTO = {
    hash,
    demonstratedSkills,
    inferredSkills,
    normalizedSkills,
    roleFamilies,
    experienceLevel,
    graduationYear,
    generatedQueries,
    updatedAt: new Date().toISOString(),
  };

  await upsertUserSettings(userId, { resumeIntelligenceCache: JSON.stringify(result) });
  return result;
}
