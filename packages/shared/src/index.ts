import { z } from 'zod';

export const CalendarTypeSchema = z.enum([
  'exam',
  'habit',
  'internship',
  'scraper',
  'personal',
]);
export type CalendarType = z.infer<typeof CalendarTypeSchema>;

export const EventStatusSchema = z.enum([
  'scheduled',
  'completed',
  'missed',
  'cancelled',
]);
export type EventStatus = z.infer<typeof EventStatusSchema>;

export const SourceModuleSchema = z.enum([
  'calendar',
  'exam_planner',
  'habit_alarm',
  'crm',
  'scraper',
]);
export type SourceModule = z.infer<typeof SourceModuleSchema>;

export const ThemeModeSchema = z.enum(['light', 'dark']);
export type ThemeMode = z.infer<typeof ThemeModeSchema>;

export const AccentPresetSchema = z.enum([
  'indigo',
  'blue',
  'emerald',
  'violet',
  'rose',
]);
export type AccentPreset = z.infer<typeof AccentPresetSchema>;

export interface CalendarDTO {
  id: string;
  name: string;
  color: string;
  type: CalendarType;
  isVisible: boolean;
  createdAt: string;
}

export interface CalendarEventDTO {
  id: string;
  calendarId: string;
  title: string;
  description: string | null;
  startTime: string; // ISO 8601
  endTime: string; // ISO 8601
  allDay: boolean;
  status: EventStatus;
  sourceModule: SourceModule;
  metadataJson: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface AppSettingsDTO {
  theme: ThemeMode;
  accentColor: AccentPreset;
  userName: string;
  userInitials: string;
  geminiApiKey: string;
  geminiModel: string;
  leetcodeUsername: string;
  githubUsername: string;
  habitWarningTime: string;
  resumeSkills: string;
  firecrawlApiKey: string;
  firecrawlUrls: string;
}

export const CreateCalendarSchema = z.object({
  name: z.string().min(1).max(80),
  color: z.string().regex(/^#[0-9a-fA-F]{6}$/),
  type: CalendarTypeSchema.default('personal'),
  isVisible: z.boolean().default(true),
});

export const UpdateCalendarSchema = z.object({
  name: z.string().min(1).max(80).optional(),
  color: z.string().regex(/^#[0-9a-fA-F]{6}$/).optional(),
  isVisible: z.boolean().optional(),
});

export const CreateEventSchema = z.object({
  calendarId: z.string().min(1),
  title: z.string().min(1).max(200),
  description: z.string().max(2000).nullable().optional(),
  startTime: z.string().datetime({ offset: true }).or(z.string().min(1)),
  endTime: z.string().datetime({ offset: true }).or(z.string().min(1)),
  allDay: z.boolean().default(false),
  status: EventStatusSchema.default('scheduled'),
  sourceModule: SourceModuleSchema.default('calendar'),
  metadataJson: z.string().nullable().optional(),
});

export const UpdateEventSchema = z.object({
  calendarId: z.string().min(1).optional(),
  title: z.string().min(1).max(200).optional(),
  description: z.string().max(2000).nullable().optional(),
  startTime: z.string().min(1).optional(),
  endTime: z.string().min(1).optional(),
  allDay: z.boolean().optional(),
  status: EventStatusSchema.optional(),
});

export const QuickAddSchema = z.object({
  text: z.string().min(1).max(20000),
  referenceDate: z.string().optional(),
});

export const UpdateSettingsSchema = z.object({
  theme: ThemeModeSchema.optional(),
  accentColor: AccentPresetSchema.optional(),
  userName: z.string().min(1).max(80).optional(),
  userInitials: z.string().min(1).max(4).optional(),
  geminiApiKey: z.string().max(200).optional(),
  geminiModel: z.string().min(1).max(80).optional(),
  leetcodeUsername: z.string().max(80).optional(),
  githubUsername: z.string().max(80).optional(),
  habitWarningTime: z.string().regex(/^\d{2}:\d{2}$/).optional(),
  resumeSkills: z.string().max(2000).optional(),
  firecrawlApiKey: z.string().max(200).optional(),
  firecrawlUrls: z.string().max(5000).optional(),
});

export const ACCENT_COLORS: Record<
  AccentPreset,
  { label: string; hex: string; ring: string }
> = {
  indigo: { label: 'Indigo', hex: '#4f46e5', ring: '#6366f1' },
  blue: { label: 'Blue', hex: '#2563eb', ring: '#3b82f6' },
  emerald: { label: 'Emerald', hex: '#059669', ring: '#10b981' },
  violet: { label: 'Violet', hex: '#7c3aed', ring: '#8b5cf6' },
  rose: { label: 'Rose', hex: '#e11d48', ring: '#f43f5e' },
};

// --- Milestone 2: AI Exam & Syllabus Planner ---

export const ExamTopicStatusSchema = z.enum(['pending', 'scheduled', 'completed']);
export type ExamTopicStatus = z.infer<typeof ExamTopicStatusSchema>;

export interface ExamTopicDTO {
  id: string;
  planId: string;
  title: string;
  weight: number; // 1..5
  estimatedHours: number;
  status: ExamTopicStatus;
  orderIndex: number;
  createdAt: string;
}

export const StudySourceTypeSchema = z.enum(['text', 'pdf', 'youtube_playlist']);
export type StudySourceType = z.infer<typeof StudySourceTypeSchema>;

export interface ExamPlannedBlockDTO {
  topicTitle: string;
  blockType: 'study' | 'revision' | 'checkpoint';
  title: string;
  description: string;
  startTime: string;
  endTime: string;
}

export interface ExamPlanDTO {
  id: string;
  subject: string;
  examDate: string; // YYYY-MM-DD
  prepStartDate: string; // YYYY-MM-DD
  syllabusEndDate: string; // YYYY-MM-DD
  dailyHours: number;
  syllabusText: string;
  pyqsText: string;
  studySourceType: StudySourceType;
  studySourceText: string;
  examTimetableText: string;
  generatedBy: string;
  isRegisteredToCalendar: boolean;
  plannedBlocks: ExamPlannedBlockDTO[];
  status: 'active' | 'completed' | 'archived';
  createdAt: string;
  updatedAt: string;
  topics: ExamTopicDTO[];
}

export const CreateExamPlanSchema = z.object({
  subject: z.string().min(1).max(120),
  examDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  prepStartDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  syllabusEndDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  dailyHours: z.number().min(0.5).max(16),
  syllabusText: z.string().min(5).max(50000),
  pyqsText: z.string().max(50000).optional().default(''),
  studySourceType: StudySourceTypeSchema.optional().default('text'),
  studySourceText: z.string().max(50000).optional().default(''),
  examTimetableText: z.string().max(50000).optional().default(''),
});

export const UpdateExamTopicSchema = z.object({
  status: ExamTopicStatusSchema,
});

export const ExtractPdfSchema = z.object({
  fileName: z.string().min(1),
  base64Data: z.string().min(1),
});

// --- Milestone 3: Verified Coding & Habit Alarms ---

export const HabitTypeSchema = z.enum(['leetcode', 'github', 'custom']);
export type HabitType = z.infer<typeof HabitTypeSchema>;

export const HabitStatusSchema = z.enum(['met', 'pending', 'warning']);
export type HabitStatus = z.infer<typeof HabitStatusSchema>;

export interface HabitDTO {
  id: string;
  name: string;
  type: HabitType;
  targetCount: number;
  currentCount: number;
  streak: number;
  goalTotalQuestions: number;
  goalDays: number;
  goalSolvedTotal: number;
  lastVerifiedDate: string;
  lastStatus: HabitStatus;
  lastDetails: string;
  warningTime: string;
  alarmEnabled: boolean;
  historyJson?: string;
  updatedAt: string;
}

export interface HabitAlarmDTO {
  id: string;
  habitId: string;
  title: string;
  body: string;
  triggeredAt: string;
}

export interface HeatmapDayDTO {
  date: string; // YYYY-MM-DD
  count: number;
  level: 0 | 1 | 2 | 3 | 4;
}

export interface LeetCodeStatsDTO {
  username: string;
  totalSolved: number;
  easySolved: number;
  easyTotal: number;
  mediumSolved: number;
  mediumTotal: number;
  hardSolved: number;
  hardTotal: number;
  heatmap: HeatmapDayDTO[];
}

export interface GitHubStatsDTO {
  username: string;
  totalContributions: number;
  heatmap: HeatmapDayDTO[];
}

export interface CodingAnalyticsDTO {
  leetcode: LeetCodeStatsDTO | null;
  github: GitHubStatsDTO | null;
}

export const CreateHabitSchema = z.object({
  name: z.string().min(1).max(100),
  targetCount: z.number().int().min(1).max(50).default(1),
  warningTime: z.string().regex(/^\d{2}:\d{2}$/).default('22:00'),
  alarmEnabled: z.boolean().default(true),
});

export const UpdateHabitSchema = z.object({
  name: z.string().min(1).max(100).optional(),
  targetCount: z.number().int().min(1).max(50).optional(),
  currentCount: z.number().int().min(0).max(500).optional(),
  goalTotalQuestions: z.number().int().min(0).max(5000).optional(),
  goalDays: z.number().int().min(0).max(3650).optional(),
  goalSolvedTotal: z.number().int().min(0).max(5000).optional(),
  warningTime: z.string().regex(/^\d{2}:\d{2}$/).optional(),
  alarmEnabled: z.boolean().optional(),
});

// --- Milestone 4: Internship & Placement CRM + Job Scraper ---

export const ApplicationStageSchema = z.enum([
  'saved',
  'applied',
  'oa_test',
  'interview',
  'offer',
  'rejected',
]);
export type ApplicationStage = z.infer<typeof ApplicationStageSchema>;

export interface ApplicationDTO {
  id: string;
  company: string;
  role: string;
  location: string;
  stage: ApplicationStage;
  oaDeadline: string | null;
  interviewTime: string | null;
  jobUrl: string;
  notes: string;
  calendarEventId: string | null;
  createdAt: string;
  updatedAt: string;
}

export const CreateApplicationSchema = z.object({
  company: z.string().min(1).max(120),
  role: z.string().min(1).max(160),
  location: z.string().max(120).optional().default('Remote'),
  stage: ApplicationStageSchema.default('saved'),
  oaDeadline: z.string().nullable().optional(),
  interviewTime: z.string().nullable().optional(),
  jobUrl: z.string().max(500).optional().default(''),
  notes: z.string().max(2000).optional().default(''),
});

export const UpdateApplicationSchema = z.object({
  company: z.string().min(1).max(120).optional(),
  role: z.string().min(1).max(160).optional(),
  location: z.string().max(120).optional(),
  stage: ApplicationStageSchema.optional(),
  oaDeadline: z.string().nullable().optional(),
  interviewTime: z.string().nullable().optional(),
  jobUrl: z.string().max(500).optional(),
  notes: z.string().max(2000).optional(),
});

export type JobScanMode = 'quick' | 'deep' | 'comprehensive';

export type JobEligibilityStatus =
  | 'strong_match'
  | 'good_match'
  | 'stretch'
  | 'eligibility_unverified'
  | 'ineligible';

export type RemoteEligibility =
  | 'remote_worldwide'
  | 'remote_country'
  | 'remote_region'
  | 'onsite_hybrid'
  | 'unknown';

export interface ScrapedJobDTO {
  id: string;
  company: string;
  role: string;
  location: string;
  source: string;
  url: string;
  matchScore: number;
  isFresherFriendly: boolean;
  tags: string;
  savedToCrm: boolean;
  scheduledApply: boolean;
  postedAt: string;
  scrapedAt: string;
  // Extended normalized job discovery fields
  sourceJobId?: string;
  canonicalUrl?: string;
  applyUrl?: string;
  additionalSources?: string[];
  description?: string;
  requiredSkills?: string[];
  preferredSkills?: string[];
  experienceLevel?: string;
  employmentType?: string;
  workMode?: string;
  country?: string;
  remoteEligibility?: RemoteEligibility;
  salary?: string;
  eligibilityStatus?: JobEligibilityStatus;
  matchExplanation?: {
    matchingSkills: string[];
    missingRequired: string[];
    missingPreferred: string[];
    experienceAlignment: string;
    geographicEligibility: string;
    reason: string;
  };
  isActive?: boolean;
  hiddenByUser?: boolean;
  firstSeenAt?: string;
  lastSeenAt?: string;
  lastVerifiedAt?: string;
}

export interface JobPreferencesDTO {
  preferredCountries: string[];
  preferredCities: string[];
  workModes: Array<'remote' | 'hybrid' | 'onsite'>;
  employmentTypes: Array<'internship' | 'fulltime'>;
  minExperienceYears: number;
  maxExperienceYears: number;
  graduationYear: string;
  openToRelocation: boolean;
  careerTracks: string[];
  maxPostingAgeDays: number;
  scanMode: JobScanMode;
  autoScanInterval: 'manual' | '6h' | '12h' | '24h';
  firecrawlCreditBudget: number;
  weights: {
    requiredSkills: number;
    experienceEducation: number;
    targetRole: number;
    projectRelevance: number;
    locationEligibility: number;
    preferredSkills: number;
  };
}

export type JobSourceStatus =
  | 'ready'
  | 'queued'
  | 'running'
  | 'completed'
  | 'completed_empty'
  | 'skipped'
  | 'credential_required'
  | 'rate_limited'
  | 'timed_out'
  | 'failed'
  | 'restricted'
  | 'unsupported'
  | 'working'
  | 'unavailable';

export interface JobSourceDiagnosticDTO {
  sourceId: string;
  sourceName: string;
  status: JobSourceStatus;
  queriesPlanned?: number;
  queriesExecuted: number;
  pagesFetched?: number;
  rawResults: number;
  uniqueResults: number;
  existingDuplicates?: number;
  relevantResults: number;
  durationMs?: number;
  error?: string;
  lastSuccessfulScanAt?: string | null;
}

export interface JobCredentialStatusDTO {
  sourceId: string;
  sourceName: string;
  configured: boolean;
  envVars: string[];
  setupInstructions: string;
  lastSuccessfulScanAt?: string | null;
}

export interface JobScanStatsDTO {
  scanId: string;
  mode: JobScanMode;
  isRunning: boolean;
  currentSource: string;
  sourcesDone: number;
  sourcesSucceeded?: number;
  totalSources: number;
  queriesExecuted: number;
  rawDiscovered: number;
  duplicatesMerged: number;
  rejectedByEligibility: number;
  relevantUnique: number;
  newJobsFound: number;
  sourceFailures: number;
  elapsedMs: number;
  startedAt: string | null;
  finishedAt?: string | null;
  diagnostics: JobSourceDiagnosticDTO[];
}

export interface AtsBoardDTO {
  id: string;
  provider: 'greenhouse' | 'lever' | 'ashby' | 'smartrecruiters';
  slug: string;
  company: string;
  url: string;
  active: boolean;
  lastSyncedAt?: string;
  lastStatus?: string;
}

export interface ResumeIntelligenceDTO {
  hash: string;
  demonstratedSkills: string[];
  inferredSkills: string[];
  normalizedSkills: string[];
  roleFamilies: string[];
  experienceLevel: string;
  graduationYear: string;
  generatedQueries: string[];
  updatedAt: string;
}

// --- Multi-User Auth ---

export type UserRole = 'admin' | 'user';

export interface UserDTO {
  id: string;
  name: string;
  email: string;
  initials: string;
  role: UserRole;
  emailVerified?: boolean;
  emailVerifiedAt?: string;
  createdAt: string;
}

export interface AdminUserSummaryDTO {
  id: string;
  name: string;
  email: string;
  initials: string;
  role: UserRole;
  createdAt: string;
  lastActiveAt: string;
  hasGeminiKey: boolean;
  hasFirecrawlKey: boolean;
  leetcodeUsername: string;
  githubUsername: string;
  calendarsCount: number;
  eventsCount: number;
  completedEventsCount: number;
  examPlansCount: number;
  habitsCount: number;
  maxStreak: number;
  applicationsCount: number;
  applicationsByStage: Record<string, number>;
  scrapedJobsCount: number;
  savedJobsCount: number;
}

export interface AdminOverviewDTO {
  totals: {
    users: number;
    events: number;
    examPlans: number;
    habits: number;
    applications: number;
    scrapedJobs: number;
    geminiConfiguredUsers: number;
    firecrawlConfiguredUsers: number;
  };
  users: AdminUserSummaryDTO[];
}

export interface AdminUserDetailDTO {
  user: UserDTO;
  settings: {
    theme: string;
    accentColor: string;
    geminiModel: string;
    hasGeminiKey: boolean;
    hasFirecrawlKey: boolean;
    leetcodeUsername: string;
    githubUsername: string;
    habitWarningTime: string;
    resumeSkills: string;
  };
  calendars: CalendarDTO[];
  events: CalendarEventDTO[];
  examPlans: ExamPlanDTO[];
  habits: HabitDTO[];
  applications: ApplicationDTO[];
  scrapedJobs: ScrapedJobDTO[];
}

export const PASSWORD_MIN_LENGTH = 8;
export const PASSWORD_MAX_LENGTH = 128;
export const OTP_LENGTH = 6;

export const PasswordSchema = z
  .string()
  .min(PASSWORD_MIN_LENGTH, `Password must be at least ${PASSWORD_MIN_LENGTH} characters.`)
  .max(PASSWORD_MAX_LENGTH, `Password must be at most ${PASSWORD_MAX_LENGTH} characters.`);

export const OtpCodeSchema = z
  .string()
  .trim()
  .regex(/^\d{6}$/, 'Enter the 6-digit verification code.');

export interface AuthResponseDTO {
  user: UserDTO;
  token: string;
}

export interface AuthPendingVerificationDTO {
  requiresVerification: true;
  email: string;
  message: string;
  resendCooldownSeconds: number;
}

export interface AuthVerifiedNeedsSignInDTO {
  verified: true;
  requiresSignIn: true;
  email: string;
  message: string;
}

export type SignUpResponseDTO = AuthResponseDTO | AuthPendingVerificationDTO;
export type VerifyEmailResponseDTO = AuthResponseDTO | AuthVerifiedNeedsSignInDTO;

export const SignUpSchema = z.object({
  name: z.string().trim().min(1).max(80),
  email: z.string().trim().email().max(160),
  password: PasswordSchema,
  geminiApiKey: z.string().max(300).optional(),
  firecrawlApiKey: z.string().max(300).optional(),
  leetcodeUsername: z.string().max(80).optional(),
  githubUsername: z.string().max(80).optional(),
});

export const SignInSchema = z.object({
  email: z.string().trim().email().max(160),
  password: z.string().min(1).max(PASSWORD_MAX_LENGTH),
});

export const VerifyEmailSchema = z.object({
  email: z.string().trim().email().max(160),
  code: OtpCodeSchema,
  password: z.string().min(1).max(PASSWORD_MAX_LENGTH).optional(),
});

export const ResendVerificationSchema = z.object({
  email: z.string().trim().email().max(160),
});

export const ForgotPasswordSchema = z.object({
  email: z.string().trim().email().max(160),
});

export const ResetPasswordSchema = z.object({
  email: z.string().trim().email().max(160),
  code: OtpCodeSchema,
  newPassword: PasswordSchema,
});

export const ChangeEmailRequestSchema = z.object({
  newEmail: z.string().trim().email().max(160),
  password: z.string().min(1).max(PASSWORD_MAX_LENGTH),
});

export const ChangeEmailConfirmSchema = z.object({
  newEmail: z.string().trim().email().max(160),
  code: OtpCodeSchema,
});

export interface VerificationGraceDTO {
  active: boolean;
  expired: boolean;
  endsAt: string | null;
  daysRemaining: number;
}

export interface ReleaseAssetMetaDTO {
  name: string;
  size: number;
  url: string;
  sha256?: string | null;
}

/**
 * Centralized permanently monotonic Android versionCode strategy:
 *   versionCode = major * 1_000_000 + minor * 10_000 + patch * 100 + channelOffset
 *
 * Channel offsets:
 *   - Pre-release / test builds (e.g. `0.1.6-test.1`, `0.1.6-rc.2`): 1..98 (clamped)
 *   - Stable release builds (no prerelease suffix, e.g. `0.1.6`):   99
 *
 * Guarantees strict monotonicity across historical and future builds:
 *   v0.1.5 (105) < legacy test (1060, 1061) < 0.1.6-test.1 (10601)
 *   < 0.1.6-test.2 (10602) < stable v0.1.6 (10699) < 0.1.7-test.1 (10701)
 *   < stable v0.1.7 (10799).
 */
export function computeAndroidVersionCode(version: string): number {
  const clean = version.trim().replace(/^v/i, '');
  const match = clean.match(/^(\d+)\.(\d+)\.(\d+)(?:-([0-9A-Za-z.-]+))?$/);
  if (!match) return 1;
  const maj = Number(match[1]) || 0;
  const min = Number(match[2]) || 0;
  const pat = Number(match[3]) || 0;
  const prerelease = match[4] || '';

  let channelOffset = 99; // Stable release
  if (prerelease) {
    const numMatch = prerelease.match(/(\d+)$/);
    const n = numMatch ? Number(numMatch[1]) : 1;
    channelOffset = Math.min(98, Math.max(1, n));
  }

  const code = maj * 1_000_000 + min * 10_000 + pat * 100 + channelOffset;
  return code > 0 ? code : 1;
}

export interface VersionInfoDTO {
  latestVersion: string;
  minSupportedVersion: string | null;
  forceUpdate: boolean;
  releasesUrl: string;
  releaseNotes?: string;
  publishedAt?: string | null;
  androidVersionCode: number;
  downloadUrls: {
    android: string;
    windows: string;
    macos: string;
    linux: string;
  };
  assets?: {
    android?: ReleaseAssetMetaDTO | null;
    windows?: ReleaseAssetMetaDTO | null;
    macos?: ReleaseAssetMetaDTO | null;
    linuxAppImage?: ReleaseAssetMetaDTO | null;
    linuxDeb?: ReleaseAssetMetaDTO | null;
  };
}

export interface ReleaseAnnouncementDTO {
  id: string;
  version: string;
  title: string;
  notes: string;
  downloadUrl: string;
  publishedAt: string;
}

export type MarketExperienceLevel =
  | 'student_intern'
  | 'fresher_0_1'
  | 'junior_1_3'
  | 'mid_3_5'
  | 'senior_5_plus';

export interface MarketSkillItemDTO {
  skill: string;
  category: string;
  marketDemand: number;
  hypeScore: number;
  userLevel: number;
  status: 'strong' | 'improve' | 'missing';
  reason: string;
}

export interface MarketDomainRadarDTO {
  domain: string;
  userScore: number;
  marketDemand: number;
}

export interface MarketTechStackTrendDTO {
  stack: string;
  demandScore: number;
  hypeScore: number;
  rewardScore: number;
  horizon: 'learn_now' | 'rising_2026' | 'future_bet';
  whyLearn: string;
}

export interface MarketAnalysisReportDTO {
  id: string;
  generatedAt: string;
  experienceLevel: MarketExperienceLevel;
  targetRole: string;
  readinessScore: number;
  marketAlignmentScore: number;
  projectDepthScore: number;
  summary: string;
  strongSkills: MarketSkillItemDTO[];
  skillsToGain: MarketSkillItemDTO[];
  domainRadar: MarketDomainRadarDTO[];
  techTrends: MarketTechStackTrendDTO[];
  futureOfHiring: string[];
  projectRecommendations: string[];
  crawledSources: Array<{ title: string; url: string; snippet: string }>;
  usedFirecrawl: boolean;
  analyzedBy: 'gemini' | 'local-fallback';
}

export type AiActionCardType =
  | 'calendar_events'
  | 'task_list'
  | 'exam_summary'
  | 'coding_stats'
  | 'crm_summary'
  | 'job_list'
  | 'market_summary'
  | 'resume_review'
  | 'daily_briefing'
  | 'confirmation_preview'
  | 'bulk_schedule';

export interface AiActionCardDTO {
  id: string;
  type: AiActionCardType;
  title: string;
  subtitle?: string;
  items: Array<Record<string, unknown>>;
  action?: {
    label: string;
    module?: string;
  };
}

export interface AiPendingConfirmationDTO {
  id: string;
  actionType: string;
  summary: string;
  previewItems: string[];
  payload: Record<string, unknown>;
  status: 'pending' | 'confirmed' | 'cancelled' | 'undone';
}

export interface AiToolCallTraceDTO {
  name: string;
  status: 'ok' | 'error';
  summary: string;
}

export interface AiMessageDTO {
  id: string;
  conversationId: string;
  role: 'user' | 'assistant';
  content: string;
  cards?: AiActionCardDTO[];
  pendingConfirmation?: AiPendingConfirmationDTO | null;
  toolTraces?: AiToolCallTraceDTO[];
  createdAt: string;
}

export interface AiConversationDTO {
  id: string;
  title: string;
  summary: string;
  createdAt: string;
  updatedAt: string;
}

export interface AiContextPayloadDTO {
  activeModule: string;
  selectedDate?: string;
  selectedRangeStart?: string;
  selectedRangeEnd?: string;
  selectedEventId?: string;
  selectedJobId?: string;
  selectedApplicationId?: string;
  timezone?: string;
}

export type BulkScheduleItemStatus = 'pending' | 'processing' | 'completed' | 'failed';
export type BulkSchedulePlanStatus =
  | 'pending'
  | 'running'
  | 'completed'
  | 'partial'
  | 'failed'
  | 'cancelled';

export interface BulkScheduleItemDTO {
  id: string;
  idempotencyKey: string;
  title: string;
  description?: string;
  startTime: string;
  endTime: string;
  timezone: string;
  calendarId?: string;
  subjectName?: string;
  subjectColor?: string;
  sourceModule: SourceModule;
  status: BulkScheduleItemStatus;
  createdEventId?: string;
  error?: string;
  attempts: number;
  conflictWarning?: string;
}

export interface BulkSchedulePlanDTO {
  id: string;
  status: BulkSchedulePlanStatus;
  totalEvents: number;
  completedCount: number;
  failedCount: number;
  pendingCount: number;
  currentBatch: number;
  totalBatches: number;
  batchSize: number;
  createdEventIds: string[];
  createdCalendarIds: string[];
  undone: boolean;
  error?: string;
  createdAt: string;
  updatedAt: string;
}

export interface AiBulkProgressDTO {
  planId: string;
  status: BulkSchedulePlanStatus;
  totalEvents: number;
  completedCount: number;
  failedCount: number;
  remainingCount: number;
  currentBatch: number;
  totalBatches: number;
  message?: string;
}

export interface UserResumeDTO {
  fileName: string;
  rawText: string;
  updatedAt: string;
}

// --- Intelligent Background & Push Notifications ---

export type NotificationTone = 'professional' | 'friendly' | 'witty' | 'hinglish';

export type ProviderConnectionState =
  | 'not_configured'
  | 'not_verified'
  | 'connected'
  | 'invalid_key'
  | 'quota_exhausted'
  | 'deprecated_endpoint'
  | 'rate_limited'
  | 'stale'
  | 'unavailable';

export interface ProviderConnectionTestDTO {
  provider: 'gemini' | 'firecrawl';
  status: ProviderConnectionState;
  message: string;
  lastCheckedAt?: string;
  lastVerifiedAt?: string;
  isStale?: boolean;
}

export interface ConnectionStatusesDTO {
  gemini: ProviderConnectionTestDTO;
  firecrawl: ProviderConnectionTestDTO;
}

export type NotificationCategory =
  | 'leetcode'
  | 'github'
  | 'tasks'
  | 'calendar'
  | 'exams'
  | 'habits'
  | 'crm'
  | 'jobs'
  | 'achievements'
  | 'system';

export type NotificationChannelId =
  | 'calendar'
  | 'tasks'
  | 'coding'
  | 'exams'
  | 'jobs'
  | 'achievements'
  | 'system';

export interface NotificationPreferencesDTO {
  masterEnabled: boolean;
  tone: NotificationTone;
  timezone: string;
  quietHoursStart: string; // HH:MM
  quietHoursEnd: string;   // HH:MM
  dailyDigestEnabled: boolean;
  dailyDigestTime: string; // HH:MM
  maxPerDay: number;
  streakReminderTime: string; // HH:MM
  calendarReminderMinutes: number;
  categories: Record<NotificationCategory, boolean>;
}

export interface NotificationInboxItemDTO {
  id: string;
  category: NotificationCategory;
  channelId: NotificationChannelId;
  title: string;
  body: string;
  deepLinkModule: string;
  deepLinkId?: string;
  isRead: boolean;
  deliveryStatus: 'queued' | 'sent' | 'local_only' | 'failed';
  createdAt: string;
  readAt?: string;
}

export interface PushDeviceDTO {
  id: string;
  platform: 'android' | 'web';
  deviceName: string;
  active: boolean;
  updatedAt: string;
}


