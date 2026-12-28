import type {
  AdminOverviewDTO,
  AdminUserDetailDTO,
  AiBulkProgressDTO,
  AiContextPayloadDTO,
  AiConversationDTO,
  AiMessageDTO,
  AiPendingConfirmationDTO,
  ApplicationDTO,
  ApplicationStage,
  AppSettingsDTO,
  AuthResponseDTO,
  BulkSchedulePlanDTO,
  CalendarDTO,
  CalendarEventDTO,
  CalendarType,
  CodingAnalyticsDTO,
  ConnectionStatusesDTO,
  EventStatus,
  ExamPlanDTO,
  ExamTopicDTO,
  ExamTopicStatus,
  HabitAlarmDTO,
  HabitDTO,
  JobCredentialStatusDTO,
  JobPreferencesDTO,
  JobScanMode,
  JobScanStatsDTO,
  JobSourceDiagnosticDTO,
  MarketAnalysisReportDTO,
  MarketExperienceLevel,
  NotificationInboxItemDTO,
  NotificationPreferencesDTO,
  ProviderConnectionTestDTO,
  PushDeviceDTO,
  ReleaseAnnouncementDTO,
  ResumeIntelligenceDTO,
  ScrapedJobDTO,
  SignUpResponseDTO,
  StudySourceType,
  UserDTO,
  UserResumeDTO,
  UserRole,
  VerificationGraceDTO,
  VerifyEmailResponseDTO,
  VersionInfoDTO,
} from '@cadence/shared';

const DEFAULT_PROD_API_ORIGIN = 'https://cadence-ai-060a12554a2f.herokuapp.com';

const ENV_API_ORIGIN = (
  import.meta.env.VITE_API_URL ||
  (import.meta.env.PROD ? DEFAULT_PROD_API_ORIGIN : '')
)
  .trim()
  .replace(/\/+$/, '');

function getApiBase(): string {
  try {
    const override = localStorage.getItem('cadence_api_url')?.trim().replace(/\/+$/, '');
    if (override) return `${override}/api`;
  } catch {
    // ignore storage errors
  }
  return ENV_API_ORIGIN ? `${ENV_API_ORIGIN}/api` : '/api';
}
const TOKEN_KEY = 'cadence_auth_token';

export function getAuthToken(): string | null {
  try {
    const desktopToken = window.cadenceDesktop?.getToken?.();
    if (desktopToken) return desktopToken;
    return localStorage.getItem(TOKEN_KEY);
  } catch {
    return null;
  }
}

export function setAuthToken(token: string | null): void {
  try {
    window.cadenceDesktop?.setToken?.(token);
  } catch {
    // ignore desktop token store error
  }
  try {
    if (token) {
      localStorage.setItem(TOKEN_KEY, token);
    } else {
      localStorage.removeItem(TOKEN_KEY);
    }
  } catch {
    // ignore storage errors
  }
}

let unauthorizedHandler: (() => void) | null = null;
export function setUnauthorizedHandler(fn: (() => void) | null): void {
  unauthorizedHandler = fn;
}

export class ApiError extends Error {
  status: number;
  code?: string;
  email?: string;
  retryAfterSeconds?: number;
  remainingAttempts?: number;

  constructor(
    message: string,
    opts: {
      status: number;
      code?: string;
      email?: string;
      retryAfterSeconds?: number;
      remainingAttempts?: number;
    }
  ) {
    super(message);
    this.name = 'ApiError';
    this.status = opts.status;
    this.code = opts.code;
    this.email = opts.email;
    this.retryAfterSeconds = opts.retryAfterSeconds;
    this.remainingAttempts = opts.remainingAttempts;
  }
}

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const headers: Record<string, string> = {};
  if (init?.body !== undefined) {
    headers['Content-Type'] = 'application/json';
  }
  const token = getAuthToken();
  if (token) {
    headers['Authorization'] = `Bearer ${token}`;
  }
  const res = await fetch(`${getApiBase()}${path}`, {
    ...init,
    headers: {
      ...headers,
      ...(init?.headers as Record<string, string> | undefined),
    },
  });
  if (res.status === 401 && !path.startsWith('/auth/')) {
    setAuthToken(null);
    unauthorizedHandler?.();
  }
  if (!res.ok) {
    const body = await res.text();
    let msg = body || `Request failed: ${res.status}`;
    let code: string | undefined;
    let email: string | undefined;
    let retryAfterSeconds: number | undefined;
    let remainingAttempts: number | undefined;
    try {
      const parsed = JSON.parse(body);
      if (parsed && typeof parsed.error === 'string') {
        msg = parsed.error;
      }
      if (parsed && typeof parsed.code === 'string') code = parsed.code;
      if (parsed && typeof parsed.email === 'string') email = parsed.email;
      if (parsed && typeof parsed.retryAfterSeconds === 'number') {
        retryAfterSeconds = parsed.retryAfterSeconds;
      }
      if (parsed && typeof parsed.remainingAttempts === 'number') {
        remainingAttempts = parsed.remainingAttempts;
      }
    } catch {
      // keep raw text
    }
    throw new ApiError(msg, {
      status: res.status,
      code,
      email,
      retryAfterSeconds,
      remainingAttempts,
    });
  }
  return res.json() as Promise<T>;
}

export const api = {
  health: () => request<{ status: string; service: string }>('/health'),

  signUp: (data: {
    name: string;
    email: string;
    password: string;
    geminiApiKey?: string;
    firecrawlApiKey?: string;
    leetcodeUsername?: string;
    githubUsername?: string;
  }) =>
    request<SignUpResponseDTO>('/auth/signup', {
      method: 'POST',
      body: JSON.stringify(data),
    }),
  verifyEmail: (data: { email: string; code: string; password?: string }) =>
    request<VerifyEmailResponseDTO>('/auth/verify-email', {
      method: 'POST',
      body: JSON.stringify(data),
    }),
  requestEmailChange: (data: { newEmail: string; password: string }) =>
    request<{ ok: boolean; message: string; resendCooldownSeconds: number }>(
      '/auth/change-email/request',
      {
        method: 'POST',
        body: JSON.stringify(data),
      }
    ),
  confirmEmailChange: (data: { newEmail: string; code: string }) =>
    request<{ ok: boolean; user: UserDTO; message: string }>(
      '/auth/change-email/confirm',
      {
        method: 'POST',
        body: JSON.stringify(data),
      }
    ),
  getVersionInfo: (opts?: { testToken?: string | null }) => {
    const token = opts?.testToken?.trim();
    if (token) {
      return request<VersionInfoDTO>('/version?channel=test', {
        headers: { 'x-update-test-token': token },
      });
    }
    return request<VersionInfoDTO>('/version');
  },
  resendVerification: (email: string) =>
    request<{ ok: boolean; message: string; resendCooldownSeconds: number }>(
      '/auth/resend-verification',
      {
        method: 'POST',
        body: JSON.stringify({ email }),
      }
    ),
  forgotPassword: (email: string) =>
    request<{ ok: boolean; message: string; resendCooldownSeconds: number }>(
      '/auth/forgot-password',
      {
        method: 'POST',
        body: JSON.stringify({ email }),
      }
    ),
  resetPassword: (data: { email: string; code: string; newPassword: string }) =>
    request<{ ok: boolean; message: string }>('/auth/reset-password', {
      method: 'POST',
      body: JSON.stringify(data),
    }),
  signIn: (data: { email: string; password: string }) =>
    request<AuthResponseDTO>('/auth/signin', {
      method: 'POST',
      body: JSON.stringify(data),
    }),
  getMe: () =>
    request<{ user: UserDTO; gracePeriod?: VerificationGraceDTO }>('/auth/me'),
  signOut: (pushToken?: string) =>
    request<{ ok: boolean }>('/auth/signout', {
      method: 'POST',
      body: JSON.stringify(pushToken ? { pushToken } : {}),
    }),

  getAdminOverview: () => request<AdminOverviewDTO>('/admin/overview'),
  getAdminUserDetail: (userId: string) =>
    request<AdminUserDetailDTO>(`/admin/users/${userId}`),
  updateAdminUserRole: (userId: string, role: UserRole) =>
    request<{ ok: boolean; role: UserRole }>(`/admin/users/${userId}/role`, {
      method: 'PATCH',
      body: JSON.stringify({ role }),
    }),
  deleteAdminUser: (userId: string) =>
    request<{ ok: boolean }>(`/admin/users/${userId}`, {
      method: 'DELETE',
    }),
  previewAdminCampaign: (payload: {
    type: 'app_update' | 'verification_reminder';
    targetVersion?: string;
    milestone?: 'grace_start' | 'days_3' | 'days_1' | 'expired';
  }) =>
    request<{
      preview: {
        type: 'app_update' | 'verification_reminder';
        dedupeKey: string;
        title: string;
        body: string;
        eligibleUsers: number;
        eligibleDevices: number;
        skippedAlreadySent: number;
        skippedIneligible: number;
        updateFirstFallbackUsers: number;
      };
    }>('/admin/campaigns/preview', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  sendAdminCampaign: (payload: {
    type: 'app_update' | 'verification_reminder';
    targetVersion?: string;
    milestone?: 'grace_start' | 'days_3' | 'days_1' | 'expired';
    confirm: true;
  }) =>
    request<{
      result: {
        dedupeKey: string;
        eligibleUsers: number;
        eligibleDevices: number;
        sent: number;
        failed: number;
        deactivatedTokens: number;
        error?: string;
      };
    }>('/admin/campaigns/send', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  getAdminCampaignHistory: () =>
    request<{
      history: Array<{
        dedupeKey: string;
        title: string;
        total: number;
        sent: number;
        failed: number;
        lastSentAt: string;
      }>;
    }>('/admin/campaigns/history'),

  getCalendars: () => request<{ calendars: CalendarDTO[] }>('/calendars'),
  createCalendar: (data: { name: string; color: string; type: CalendarType }) =>
    request<{ calendar: CalendarDTO }>('/calendars', {
      method: 'POST',
      body: JSON.stringify(data),
    }),
  updateCalendar: (
    id: string,
    data: Partial<Pick<CalendarDTO, 'name' | 'color' | 'isVisible'>>
  ) =>
    request<{ calendar: CalendarDTO }>(`/calendars/${id}`, {
      method: 'PATCH',
      body: JSON.stringify(data),
    }),
  deleteCalendar: (id: string) =>
    request<{ ok: boolean }>(`/calendars/${id}`, { method: 'DELETE' }),

  getEvents: (params?: { start?: string; end?: string; calendarId?: string }) => {
    const q = new URLSearchParams();
    if (params?.start) q.set('start', params.start);
    if (params?.end) q.set('end', params.end);
    if (params?.calendarId) q.set('calendarId', params.calendarId);
    const qs = q.toString();
    return request<{ events: CalendarEventDTO[] }>(`/events${qs ? `?${qs}` : ''}`);
  },
  createEvent: (data: {
    calendarId: string;
    title: string;
    description?: string | null;
    startTime: string;
    endTime: string;
    allDay?: boolean;
    status?: EventStatus;
  }) =>
    request<{ event: CalendarEventDTO }>('/events', {
      method: 'POST',
      body: JSON.stringify(data),
    }),
  quickAddEvent: (text: string) =>
    request<{
      event: CalendarEventDTO | null;
      events?: CalendarEventDTO[];
      createdCount?: number;
      skippedDuplicates?: number;
    }>('/events/quick-add', {
      method: 'POST',
      body: JSON.stringify({ text, referenceDate: new Date().toISOString() }),
    }),
  updateEvent: (
    id: string,
    data: Partial<
      Pick<
        CalendarEventDTO,
        'calendarId' | 'title' | 'description' | 'startTime' | 'endTime' | 'allDay' | 'status'
      >
    >
  ) =>
    request<{ event: CalendarEventDTO }>(`/events/${id}`, {
      method: 'PATCH',
      body: JSON.stringify(data),
    }),
  deleteEvent: (id: string) =>
    request<{ ok: boolean }>(`/events/${id}`, { method: 'DELETE' }),
  resetEvents: () => request<{ ok: boolean }>('/events', { method: 'DELETE' }),

  getSettings: () => request<{ settings: AppSettingsDTO }>('/settings'),
  updateSettings: (data: Partial<AppSettingsDTO>) =>
    request<{ settings: AppSettingsDTO }>('/settings', {
      method: 'PUT',
      body: JSON.stringify(data),
    }),
  getConnectionStatuses: () =>
    request<ConnectionStatusesDTO>('/settings/connection-status'),
  testApiConnection: (provider: 'gemini' | 'firecrawl', apiKey?: string) =>
    request<ProviderConnectionTestDTO>('/settings/test-connection', {
      method: 'POST',
      body: JSON.stringify({ provider, apiKey: apiKey?.trim() || undefined }),
    }),

  getExamPlans: () => request<{ plans: ExamPlanDTO[] }>('/exam-plans'),
  extractPdfText: (fileName: string, base64Data: string) =>
    request<{ text: string }>('/exam-plans/extract-pdf', {
      method: 'POST',
      body: JSON.stringify({ fileName, base64Data }),
    }),
  createExamPlan: (data: {
    subject: string;
    examDate: string;
    prepStartDate: string;
    syllabusEndDate?: string;
    dailyHours: number;
    syllabusText: string;
    pyqsText?: string;
    studySourceType?: StudySourceType;
    studySourceText?: string;
    examTimetableText?: string;
  }) =>
    request<{ plan: ExamPlanDTO; blocksGenerated: number; generatedBy: string }>(
      '/exam-plans',
      {
        method: 'POST',
        body: JSON.stringify(data),
      }
    ),
  registerExamPlan: (id: string) =>
    request<{ plan: ExamPlanDTO; eventsCreated: number; alreadyRegistered?: boolean }>(
      `/exam-plans/${id}/register`,
      { method: 'POST' }
    ),
  rebalanceExamPlan: (id: string) =>
    request<{
      plan: ExamPlanDTO;
      eventsCreated: number;
      missedCount: number;
      generatedBy?: string;
    }>(`/exam-plans/${id}/rebalance`, { method: 'POST' }),
  updateExamTopic: (topicId: string, status: ExamTopicStatus) =>
    request<{ topic: ExamTopicDTO }>(`/exam-plans/topics/${topicId}`, {
      method: 'PATCH',
      body: JSON.stringify({ status }),
    }),
  deleteExamPlan: (id: string) =>
    request<{ ok: boolean }>(`/exam-plans/${id}`, { method: 'DELETE' }),

  getHabits: () =>
    request<{ habits: HabitDTO[]; alarms: HabitAlarmDTO[] }>('/habits'),
  getCodingAnalytics: () =>
    request<CodingAnalyticsDTO>('/habits/analytics'),
  createHabit: (data: {
    name: string;
    targetCount: number;
    warningTime: string;
    alarmEnabled: boolean;
  }) =>
    request<{ habit: HabitDTO }>('/habits', {
      method: 'POST',
      body: JSON.stringify(data),
    }),
  verifyHabits: () =>
    request<{ habits: HabitDTO[]; alarms: HabitAlarmDTO[] }>('/habits/verify', {
      method: 'POST',
    }),
  testHabitAlarm: () =>
    request<{ alarm: HabitAlarmDTO }>('/habits/test-alarm', {
      method: 'POST',
    }),
  ackAlarms: (ids?: string[]) =>
    request<{ ok: boolean }>('/habits/alarms/ack', {
      method: 'POST',
      body: JSON.stringify({ ids }),
    }),
  updateHabit: (
    id: string,
    data: Partial<
      Pick<
        HabitDTO,
        | 'name'
        | 'targetCount'
        | 'currentCount'
        | 'goalTotalQuestions'
        | 'goalDays'
        | 'goalSolvedTotal'
        | 'warningTime'
        | 'alarmEnabled'
      >
    >
  ) =>
    request<{ habit: HabitDTO }>(`/habits/${id}`, {
      method: 'PATCH',
      body: JSON.stringify(data),
    }),
  deleteHabit: (id: string) =>
    request<{ ok: boolean }>(`/habits/${id}`, { method: 'DELETE' }),

  getApplications: () =>
    request<{ applications: ApplicationDTO[] }>('/applications'),
  createApplication: (data: {
    company: string;
    role: string;
    location?: string;
    stage?: ApplicationStage;
    oaDeadline?: string | null;
    interviewTime?: string | null;
    jobUrl?: string;
    notes?: string;
  }) =>
    request<{ application: ApplicationDTO }>('/applications', {
      method: 'POST',
      body: JSON.stringify(data),
    }),
  updateApplication: (
    id: string,
    data: Partial<
      Pick<
        ApplicationDTO,
        | 'company'
        | 'role'
        | 'location'
        | 'stage'
        | 'oaDeadline'
        | 'interviewTime'
        | 'jobUrl'
        | 'notes'
      >
    >
  ) =>
    request<{ application: ApplicationDTO }>(`/applications/${id}`, {
      method: 'PATCH',
      body: JSON.stringify(data),
    }),
  deleteApplication: (id: string) =>
    request<{ ok: boolean }>(`/applications/${id}`, { method: 'DELETE' }),

  getJobs: (params?: {
    q?: string;
    eligibility?: string;
    sortBy?: 'match' | 'newest';
    page?: number;
    limit?: number | 'all';
  }) => {
    const qs = new URLSearchParams();
    if (params?.q) qs.set('q', params.q);
    if (params?.eligibility) qs.set('eligibility', params.eligibility);
    if (params?.sortBy) qs.set('sortBy', params.sortBy);
    if (params?.page) qs.set('page', String(params.page));
    if (params?.limit) qs.set('limit', String(params.limit));
    const suffix = qs.toString() ? `?${qs.toString()}` : '';
    return request<{
      jobs: ScrapedJobDTO[];
      totalCount?: number;
      totalStored?: number;
      page?: number;
      hasMore?: boolean;
      scanStats?: JobScanStatsDTO | null;
      status?: {
        isRunning: boolean;
        currentSource: string;
        sourcesDone: number;
        totalSources: number;
        newJobsFound: number;
      };
    }>(`/jobs${suffix}`);
  },
  getJobPreferences: () =>
    request<{ preferences: JobPreferencesDTO; intelligence: ResumeIntelligenceDTO }>(
      '/jobs/preferences'
    ),
  updateJobPreferences: (prefs: Partial<JobPreferencesDTO>) =>
    request<{ preferences: JobPreferencesDTO; intelligence: ResumeIntelligenceDTO }>(
      '/jobs/preferences',
      {
        method: 'PUT',
        body: JSON.stringify(prefs),
      }
    ),
  getJobSources: () =>
    request<{
      adapters: Array<{
        id: string;
        name: string;
        status: string;
        supportsPagination: boolean;
        minMode: JobScanMode;
      }>;
      restricted: JobSourceDiagnosticDTO[];
      diagnostics: JobSourceDiagnosticDTO[];
      credentials?: JobCredentialStatusDTO[];
    }>('/jobs/sources'),
  retryFailedJobSources: () =>
    request<{
      started: boolean;
      scanStats?: JobScanStatsDTO;
      status: {
        isRunning: boolean;
        currentSource: string;
        sourcesDone: number;
        totalSources: number;
        newJobsFound: number;
      };
    }>('/jobs/scrape/retry-failed', {
      method: 'POST',
    }),
  uploadResumeText: (text: string) =>
    request<{
      skills: string[];
      resumeSkills: string;
      extractedBy: string;
      intelligence?: ResumeIntelligenceDTO;
    }>('/jobs/resume', {
      method: 'POST',
      body: JSON.stringify({ text }),
    }),
  scrapeJobs: (options?: { mode?: JobScanMode }) =>
    request<{
      started: boolean;
      scanStats?: JobScanStatsDTO;
      status: {
        isRunning: boolean;
        currentSource: string;
        sourcesDone: number;
        totalSources: number;
        newJobsFound: number;
      };
    }>('/jobs/scrape', {
      method: 'POST',
      body: JSON.stringify(options || {}),
    }),
  hideJob: (id: string, hidden = true) =>
    request<{ ok: boolean }>(`/jobs/${id}/hide`, {
      method: 'POST',
      body: JSON.stringify({ hidden }),
    }),
  stopScrape: () =>
    request<{ stopped: boolean }>('/jobs/scrape/stop', { method: 'POST' }),
  clearJobs: () =>
    request<{ ok: boolean }>('/jobs', { method: 'DELETE' }),

  getLatestMarketAnalysis: () =>
    request<{
      report: MarketAnalysisReportDTO | null;
      savedInputs: {
        experienceLevel: MarketExperienceLevel;
        targetRole: string;
        resumeText: string;
        projectsText: string;
      } | null;
    }>('/market/latest'),
  extractMarketResumePdf: (base64Pdf: string) =>
    request<{ text: string }>('/market/extract-pdf', {
      method: 'POST',
      body: JSON.stringify({ base64Pdf }),
    }),
  analyzeMarket: (data: {
    experienceLevel: MarketExperienceLevel;
    targetRole: string;
    resumeText: string;
    projectsText: string;
  }) =>
    request<{ report: MarketAnalysisReportDTO }>('/market/analyze', {
      method: 'POST',
      body: JSON.stringify(data),
    }),
  clearMarketAnalysis: () =>
    request<{ ok: boolean }>('/market/latest', { method: 'DELETE' }),

  // --- Notifications & Push Devices ---
  getNotificationPreferences: () =>
    request<{
      preferences: NotificationPreferencesDTO;
      fcm: { configured: boolean; projectId?: string };
    }>('/notifications/preferences'),
  updateNotificationPreferences: (patch: Partial<NotificationPreferencesDTO>) =>
    request<{ preferences: NotificationPreferencesDTO }>('/notifications/preferences', {
      method: 'PUT',
      body: JSON.stringify(patch),
    }),
  registerPushDevice: (payload: {
    token: string;
    platform?: 'android' | 'web';
    deviceName?: string;
    appVersion?: string;
  }) =>
    request<{ device: PushDeviceDTO }>('/notifications/devices/register', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  unregisterPushDevice: (token: string) =>
    request<{ ok: boolean }>('/notifications/devices/unregister', {
      method: 'POST',
      body: JSON.stringify({ token }),
    }),
  getNotificationInbox: (limit = 40) =>
    request<{ items: NotificationInboxItemDTO[]; unreadCount: number }>(
      `/notifications/inbox?limit=${limit}`
    ),
  markNotificationRead: (id: string) =>
    request<{ ok: boolean }>(`/notifications/inbox/${id}/read`, { method: 'POST' }),
  markAllNotificationsRead: () =>
    request<{ ok: boolean }>('/notifications/inbox/read-all', { method: 'POST' }),
  sendTestNotification: (category = 'leetcode') =>
    request<{
      delivered: boolean;
      skippedReason?: string;
      item?: NotificationInboxItemDTO;
      fcm: { configured: boolean; projectId?: string };
    }>('/notifications/test', {
      method: 'POST',
      body: JSON.stringify({ category }),
    }),
  saveJobToCrm: (id: string) =>
    request<{ application: ApplicationDTO }>(`/jobs/${id}/save-to-crm`, {
      method: 'POST',
    }),
  scheduleJobApply: (id: string) =>
    request<{ event: CalendarEventDTO }>(`/jobs/${id}/schedule-apply`, {
      method: 'POST',
    }),

  getLatestRelease: () =>
    request<{ announcement: ReleaseAnnouncementDTO | null }>('/release/latest'),
  announceRelease: (data: {
    version: string;
    title: string;
    notes: string;
    downloadUrl?: string;
  }) =>
    request<{ announcement: ReleaseAnnouncementDTO }>('/admin/release/announce', {
      method: 'POST',
      body: JSON.stringify(data),
    }),
  clearReleaseAnnouncement: () =>
    request<{ ok: boolean }>('/admin/release/announce', {
      method: 'DELETE',
    }),

  // --- Resume & AI Assistant ---
  getResume: () => request<{ resume: UserResumeDTO | null }>('/resume'),
  uploadResume: (data: { fileName: string; base64Content?: string; rawText?: string }) =>
    request<{ resume: UserResumeDTO }>('/resume/upload', {
      method: 'POST',
      body: JSON.stringify(data),
    }),
  deleteResume: () => request<{ ok: boolean }>('/resume', { method: 'DELETE' }),

  getAssistantConversations: () =>
    request<{ conversations: AiConversationDTO[] }>('/assistant/conversations'),
  getAssistantConversation: (id: string) =>
    request<{ conversation: AiConversationDTO; messages: AiMessageDTO[] }>(
      `/assistant/conversations/${id}`
    ),
  renameAssistantConversation: (id: string, title: string) =>
    request<{ conversation: AiConversationDTO }>(`/assistant/conversations/${id}`, {
      method: 'PATCH',
      body: JSON.stringify({ title }),
    }),
  deleteAssistantConversation: (id: string) =>
    request<{ ok: boolean }>(`/assistant/conversations/${id}`, { method: 'DELETE' }),

  confirmAssistantAction: (confirmationId: string) =>
    request<{
      confirmation: AiPendingConfirmationDTO;
      summary: string;
      mutatedModules: string[];
    }>(`/assistant/confirm/${confirmationId}`, { method: 'POST' }),
  cancelAssistantAction: (confirmationId: string) =>
    request<{ confirmation: AiPendingConfirmationDTO }>(
      `/assistant/cancel/${confirmationId}`,
      { method: 'POST' }
    ),
  undoAssistantAction: (confirmationId: string) =>
    request<{
      confirmation: AiPendingConfirmationDTO;
      summary: string;
      mutatedModules: string[];
    }>(`/assistant/undo/${confirmationId}`, { method: 'POST' }),
  listBulkSchedulePlans: () =>
    request<{ plans: BulkSchedulePlanDTO[] }>('/assistant/bulk-plans'),
  getBulkSchedulePlan: (planId: string) =>
    request<{ plan: BulkSchedulePlanDTO }>(`/assistant/bulk-plans/${planId}`),
  retryBulkSchedulePlan: (planId: string) =>
    request<{
      plan: BulkSchedulePlanDTO;
      summary: string;
      mutatedModules: string[];
    }>(`/assistant/bulk-plans/${planId}/retry`, { method: 'POST' }),
  undoBulkSchedulePlan: (planId: string) =>
    request<{
      plan: BulkSchedulePlanDTO;
      deletedCount: number;
      summary: string;
      mutatedModules: string[];
    }>(`/assistant/bulk-plans/${planId}/undo`, { method: 'POST' }),
};

export type AssistantStreamEvent =
  | { type: 'meta'; conversationId: string; title: string }
  | { type: 'status'; label: string; tool?: string }
  | { type: 'bulk_progress'; progress: AiBulkProgressDTO }
  | { type: 'delta'; text: string }
  | {
      type: 'done';
      conversation: AiConversationDTO;
      message: AiMessageDTO;
      mutatedModules: string[];
    }
  | { type: 'error'; error: string };

export async function streamAssistantChat(params: {
  conversationId?: string;
  message: string;
  context?: AiContextPayloadDTO;
  signal?: AbortSignal;
  onEvent: (ev: AssistantStreamEvent) => void;
}): Promise<void> {
  const token = getAuthToken();
  const res = await fetch(`${getApiBase()}/assistant/chat`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    credentials: 'include',
    signal: params.signal,
    body: JSON.stringify({
      conversationId: params.conversationId,
      message: params.message,
      context: params.context,
    }),
  });

  if (res.status === 401) {
    setAuthToken(null);
    unauthorizedHandler?.();
    throw new Error('Unauthorized');
  }

  if (!res.ok) {
    let errMsg = `Request failed (${res.status})`;
    try {
      const json = (await res.json()) as { error?: string };
      if (json?.error) errMsg = json.error;
    } catch {
      // ignore
    }
    throw new Error(errMsg);
  }

  const reader = res.body?.getReader();
  if (!reader) throw new Error('Streaming response body unavailable');

  const decoder = new TextDecoder();
  let buffer = '';

  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });

    let idx = buffer.indexOf('\n\n');
    while (idx !== -1) {
      const rawBlock = buffer.slice(0, idx).trim();
      buffer = buffer.slice(idx + 2);
      if (rawBlock) {
        for (const line of rawBlock.split('\n')) {
          if (line.startsWith('data:')) {
            const jsonStr = line.slice(5).trim();
            if (jsonStr) {
              try {
                const parsed = JSON.parse(jsonStr) as AssistantStreamEvent;
                params.onEvent(parsed);
              } catch {
                // ignore malformed chunk
              }
            }
          }
        }
      }
      idx = buffer.indexOf('\n\n');
    }
  }
}
