import type {
  JobEligibilityStatus,
  JobPreferencesDTO,
  RemoteEligibility,
  ResumeIntelligenceDTO,
} from '@cadence/shared';
import { extractSkillsFromText } from './resumeIntelligence.js';

export interface RawAdapterJob {
  sourceJobId?: string;
  company: string;
  role: string;
  location: string;
  source: string;
  url: string;
  applyUrl?: string;
  description?: string;
  tags?: string;
  salary?: string;
  postedAt?: string;
}

export interface NormalizedScoredJob {
  sourceJobId: string;
  canonicalUrl: string;
  applyUrl: string;
  company: string;
  role: string;
  location: string;
  country: string;
  workMode: 'remote' | 'hybrid' | 'onsite' | 'unknown';
  remoteEligibility: RemoteEligibility;
  employmentType: 'internship' | 'fulltime' | 'contract' | 'unknown';
  experienceLevel: 'intern' | 'fresher' | 'junior' | 'mid' | 'senior' | 'unknown';
  source: string;
  url: string;
  description: string;
  requiredSkills: string[];
  preferredSkills: string[];
  tags: string;
  salary: string;
  postedAt: string;
  matchScore: number;
  isFresherFriendly: boolean;
  eligibilityStatus: JobEligibilityStatus;
  matchExplanation: {
    matchingSkills: string[];
    missingRequired: string[];
    missingPreferred: string[];
    experienceAlignment: string;
    geographicEligibility: string;
    reason: string;
  };
  dedupeKey: string;
}

const SENIOR_REGEX =
  /\b(senior|sr\.?|staff|principal|lead|manager|director|vp|head of|architect|iii|iv|5\+?\s*years|7\+?\s*years|10\+?\s*years)\b/i;

const FRESHER_REGEX =
  /\b(intern|internship|fresher|new\s*grad|junior|jr\.?|entry[\s-]*level|graduate|trainee|sde[\s-]*1|sde[\s-]*i|associate|apprentice)\b/i;

const NON_TECH_ROLE_REGEX =
  /\b(marketing|sales|business development|bdm|hr|human resources|recruiter|talent acquisition|content writer|copywriter|social media|seo|graphic design|account executive|customer support|operations|finance|accounting|brand ambassador|public relations)\b/i;

const INDIA_REGEX =
  /\b(india|bengaluru|bangalore|mumbai|delhi|ncr|hyderabad|pune|chennai|noida|gurugram|gurgaon|kolkata|ahmedabad)\b/i;

export function canonicalizeJobUrl(rawUrl: string): string {
  try {
    const u = new URL(rawUrl.trim());
    u.hostname = u.hostname.toLowerCase();
    const dropParams = [
      'utm_source', 'utm_medium', 'utm_campaign', 'utm_term', 'utm_content',
      'ref', 'refId', 'trackingId', 'trk', 'fbclid', 'gclid', 'gh_src',
      'tk', 'bb', 'vjs', 'from', 'advn', 'alid', 'ad', 'pos', 'position',
      'pageNum', 'eBP', 'currentJobId', 'src',
    ];
    for (const p of dropParams) u.searchParams.delete(p);
    u.hash = '';
    const s = u.toString().replace(/\/+$/, '');
    return s;
  } catch {
    return rawUrl.trim();
  }
}

function detectCountryAndRemote(
  location: string,
  description: string
): {
  country: string;
  workMode: 'remote' | 'hybrid' | 'onsite' | 'unknown';
  remoteEligibility: RemoteEligibility;
} {
  const locLower = location.toLowerCase();
  const text = `${location} ${description.slice(0, 800)}`.toLowerCase();

  let workMode: 'remote' | 'hybrid' | 'onsite' | 'unknown' = 'unknown';
  if (/\bremote\b|work from home|wfh|anywhere/i.test(text)) workMode = 'remote';
  else if (/\bhybrid\b/i.test(text)) workMode = 'hybrid';
  else if (location.trim() && !/unknown/i.test(locLower)) workMode = 'onsite';

  let country = 'unknown';
  if (INDIA_REGEX.test(locLower)) country = 'India';
  else if (/\b(usa|united states|u\.s\.|us only|usa only|san francisco|new york|austin|seattle|boston|california)\b/i.test(locLower)) country = 'USA';
  else if (/\b(uk|united kingdom|london|uk only)\b/i.test(locLower)) country = 'UK';
  else if (/\b(germany|deutschland|berlin|munich|münchen|köln|cologne|hamburg|frankfurt|stuttgart|düsseldorf)\b/i.test(locLower)) country = 'Germany';
  else if (/\b(canada|toronto|vancouver)\b/i.test(locLower)) country = 'Canada';
  else if (/\b(worldwide|global|anywhere)\b/i.test(locLower)) country = 'Worldwide';

  let remoteEligibility: RemoteEligibility = 'unknown';
  if (workMode !== 'remote') {
    remoteEligibility = workMode === 'unknown' ? 'unknown' : 'onsite_hybrid';
  } else if (/\b(us only|usa only|united states only|u\.s\. only|emea|eu only|north america|apac|latam)\b/i.test(text)) {
    remoteEligibility = 'remote_region';
  } else if (/\b(worldwide|anywhere in the world|global remote|work from anywhere)\b/i.test(text)) {
    remoteEligibility = 'remote_worldwide';
  } else if (country !== 'unknown' && country !== 'Worldwide') {
    remoteEligibility = 'remote_country';
  }

  return { country, workMode, remoteEligibility };
}

export function normalizeAndScoreJob(
  raw: RawAdapterJob,
  resume: ResumeIntelligenceDTO,
  prefs: JobPreferencesDTO
): NormalizedScoredJob | null {
  const role = raw.role.trim();
  const company = raw.company.trim() || 'Unknown';
  const url = raw.url.trim();
  if (!role || !url) return null;

  const canonicalUrl = canonicalizeJobUrl(url);
  const applyUrl = raw.applyUrl ? canonicalizeJobUrl(raw.applyUrl) : canonicalUrl;
  const desc = (raw.description || '').trim().slice(0, 6000);
  const fullText = `${role}\n${raw.tags || ''}\n${desc}`;
  const fullLower = fullText.toLowerCase();

  // Filter obvious non-tech roles unless user's tracks include non-tech
  const userWantsNonTech = resume.normalizedSkills.some((s) => NON_TECH_ROLE_REGEX.test(s));
  if (!userWantsNonTech && NON_TECH_ROLE_REGEX.test(role)) {
    return null;
  }

  // Experience & employment classification
  const isSenior = SENIOR_REGEX.test(role);
  const isIntern = /\b(intern|internship|apprentice|trainee)\b/i.test(role);
  const isFresher = FRESHER_REGEX.test(fullLower);
  const employmentType: NormalizedScoredJob['employmentType'] = isIntern
    ? 'internship'
    : /\b(contract|freelance)\b/i.test(fullLower)
      ? 'contract'
      : 'fulltime';
  const experienceLevel: NormalizedScoredJob['experienceLevel'] = isSenior
    ? 'senior'
    : isIntern
      ? 'intern'
      : isFresher
        ? 'fresher'
        : desc.length > 80
          ? 'junior'
          : 'unknown';

  const { country, workMode, remoteEligibility } = detectCountryAndRemote(raw.location || 'Unknown', desc);

  // Extract normalized skills from title + tags + full description
  const extracted = extractSkillsFromText(fullText);
  const requiredSkills = extracted.all.slice(0, 12);
  const preferredSkills = extracted.inferred.slice(0, 6);

  const userSkillSet = new Set(resume.normalizedSkills.map((s) => s.toLowerCase()));
  const matchingSkills = requiredSkills.filter((s) => userSkillSet.has(s.toLowerCase()));
  const missingRequired = requiredSkills.filter((s) => !userSkillSet.has(s.toLowerCase()));
  const missingPreferred = preferredSkills.filter((s) => !userSkillSet.has(s.toLowerCase()));

  // Multi-factor weighted score (transparent & avoids inflation when desc is sparse)
  const w = prefs.weights;
  const weightSum = Math.max(
    1,
    w.requiredSkills + w.experienceEducation + w.targetRole + w.projectRelevance + w.locationEligibility + w.preferredSkills
  );

  const skillRatio =
    requiredSkills.length > 0
      ? matchingSkills.length / Math.min(requiredSkills.length, Math.max(3, userSkillSet.size))
      : 0.35; // neutral baseline when description lacks skill tags
  const skillPoints = Math.min(1, skillRatio) * w.requiredSkills;

  const expAligned =
    !isSenior && (isIntern || isFresher || prefs.maxExperienceYears >= 1);
  const expPoints = (isSenior ? 0.1 : expAligned ? 1.0 : 0.6) * w.experienceEducation;

  const roleAligned = resume.roleFamilies.some((fam) => {
    const token = fam.split(' ')[0].toLowerCase();
    return role.toLowerCase().includes(token) || /\b(software|developer|engineer|sde)\b/i.test(role);
  });
  const rolePoints = (roleAligned ? 1.0 : 0.4) * w.targetRole;

  const projectPoints = (matchingSkills.length >= 2 ? 0.9 : matchingSkills.length === 1 ? 0.6 : 0.3) * w.projectRelevance;

  // Geographic & remote eligibility (do NOT assume worldwide remote accepts India unless explicit)
  const wantsIndia = prefs.preferredCountries.some((c) => c.toLowerCase() === 'india');
  let geoAligned = false;
  let geoUnverified = false;
  let geoReason = 'Location/remote eligibility unverified';

  if (wantsIndia && country === 'India') {
    geoAligned = true;
    geoReason = `Matches India (${raw.location})`;
  } else if (remoteEligibility === 'remote_worldwide') {
    geoAligned = true;
    geoReason = 'Worldwide remote';
  } else if (wantsIndia && remoteEligibility === 'remote_region' && /us only|north america|eu only|emea/i.test(fullLower)) {
    geoAligned = false;
    geoReason = 'Restricted remote region (outside India)';
  } else if (workMode === 'remote' && remoteEligibility === 'unknown') {
    geoUnverified = true;
    geoReason = 'Remote region unverified';
  } else if (country === 'unknown') {
    geoUnverified = true;
  } else if (prefs.preferredCountries.some((c) => c.toLowerCase() === country.toLowerCase())) {
    geoAligned = true;
    geoReason = `Matches preferred country (${country})`;
  } else {
    geoReason = `Location (${country}) outside preferred countries`;
  }

  const geoPoints = (geoAligned ? 1.0 : geoUnverified ? 0.55 : 0.1) * w.locationEligibility;
  const prefPoints = (preferredSkills.length > 0 ? 0.7 : 0.4) * w.preferredSkills;

  // Sparse description penalty to avoid inflated scores
  const sparsePenalty = desc.length < 40 && requiredSkills.length === 0 ? 0.85 : 1.0;
  const rawScore = Math.round(((skillPoints + expPoints + rolePoints + projectPoints + geoPoints + prefPoints) / weightSum) * 100 * sparsePenalty);
  const matchScore = Math.max(10, Math.min(99, rawScore));

  // Separate Hard Eligibility Classification
  const hasExplicitForeignRestriction =
    wantsIndia &&
    /\b(us only|usa only|united states only|u\.s\. only|north america only|eu only|uk only)\b/i.test(
      `${raw.location || ''} ${fullLower}`
    );

  let eligibilityStatus: JobEligibilityStatus;
  if (isSenior && prefs.maxExperienceYears <= 2) {
    eligibilityStatus = 'ineligible';
  } else if (hasExplicitForeignRestriction) {
    eligibilityStatus = 'ineligible';
  } else if (!geoAligned && !geoUnverified && wantsIndia && country !== 'India' && workMode !== 'remote') {
    eligibilityStatus = 'ineligible';
  } else if (geoUnverified || experienceLevel === 'unknown') {
    eligibilityStatus = 'eligibility_unverified';
  } else if (matchScore >= 80 && matchingSkills.length >= 2) {
    eligibilityStatus = 'strong_match';
  } else if (matchScore >= 65) {
    eligibilityStatus = 'good_match';
  } else {
    eligibilityStatus = 'stretch';
  }

  const normCompany = company.toLowerCase().replace(/[^a-z0-9]/g, '');
  const normRole = role.toLowerCase().replace(/[^a-z0-9]/g, '');
  const normLoc = (country !== 'unknown' ? country : raw.location || 'remote').toLowerCase().replace(/[^a-z0-9]/g, '').slice(0, 20);
  const dedupeKey = `${normCompany}|${normRole}|${normLoc}|${employmentType}`;

  return {
    sourceJobId: raw.sourceJobId || '',
    canonicalUrl,
    applyUrl,
    company,
    role,
    location: raw.location || 'Remote',
    country,
    workMode,
    remoteEligibility,
    employmentType,
    experienceLevel,
    source: raw.source,
    url,
    description: desc,
    requiredSkills,
    preferredSkills,
    tags: requiredSkills.slice(0, 8).join(', '),
    salary: raw.salary || '',
    postedAt: raw.postedAt || new Date().toISOString(),
    matchScore,
    isFresherFriendly: eligibilityStatus !== 'ineligible',
    eligibilityStatus,
    matchExplanation: {
      matchingSkills,
      missingRequired: missingRequired.slice(0, 6),
      missingPreferred: missingPreferred.slice(0, 4),
      experienceAlignment: isSenior
        ? 'Senior role (exceeds experience range)'
        : isIntern
          ? 'Internship role'
          : isFresher
            ? 'Entry-level / fresher friendly'
            : 'Experience level unverified',
      geographicEligibility: geoReason,
      reason:
        matchingSkills.length > 0
          ? `Matches ${matchingSkills.join(', ')} (${geoReason})`
          : `Role alignment (${geoReason})`,
    },
    dedupeKey,
  };
}
