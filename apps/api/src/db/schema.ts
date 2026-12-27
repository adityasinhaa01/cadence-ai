import path from 'node:path';
import { fileURLToPath } from 'node:url';
import dotenv from 'dotenv';
import { sqliteTable, text, integer, real } from 'drizzle-orm/sqlite-core';
import {
  pgTable,
  text as pgText,
  integer as pgInteger,
  doublePrecision as pgReal,
  boolean as pgBoolean,
} from 'drizzle-orm/pg-core';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
dotenv.config({ path: path.resolve(__dirname, '../../../../.env') });

export const isTurso = Boolean(
  process.env.TURSO_DATABASE_URL?.trim() || /^libsql:\/\//i.test(process.env.DATABASE_URL || '')
);
export const isPostgres = !isTurso && /^postgres(ql)?:\/\//i.test(process.env.DATABASE_URL || '');

// ── SQLite Table Definitions (local development fallback) ───────────────────

const sqliteUsers = sqliteTable('users', {
  id: text('id').primaryKey(),
  name: text('name').notNull(),
  email: text('email').notNull(),
  passwordHash: text('password_hash').notNull(),
  initials: text('initials').notNull().default('U'),
  role: text('role').notNull().default('user'),
  createdAt: text('created_at').notNull(),
});

const sqliteSessions = sqliteTable('sessions', {
  token: text('token').primaryKey(),
  userId: text('user_id')
    .notNull()
    .references(() => sqliteUsers.id, { onDelete: 'cascade' }),
  expiresAt: text('expires_at').notNull(),
  createdAt: text('created_at').notNull(),
});

const sqliteCalendars = sqliteTable('calendars', {
  id: text('id').primaryKey(),
  userId: text('user_id').notNull().default('legacy-local'),
  name: text('name').notNull(),
  color: text('color').notNull(),
  type: text('type').notNull().default('personal'),
  isVisible: integer('is_visible', { mode: 'boolean' }).notNull().default(true),
  createdAt: text('created_at').notNull(),
});

const sqliteEvents = sqliteTable('events', {
  id: text('id').primaryKey(),
  userId: text('user_id').notNull().default('legacy-local'),
  calendarId: text('calendar_id')
    .notNull()
    .references(() => sqliteCalendars.id, { onDelete: 'cascade' }),
  title: text('title').notNull(),
  description: text('description'),
  startTime: text('start_time').notNull(),
  endTime: text('end_time').notNull(),
  allDay: integer('all_day', { mode: 'boolean' }).notNull().default(false),
  status: text('status').notNull().default('scheduled'),
  sourceModule: text('source_module').notNull().default('calendar'),
  metadataJson: text('metadata_json'),
  idempotencyKey: text('idempotency_key').notNull().default(''),
  createdAt: text('created_at').notNull(),
  updatedAt: text('updated_at').notNull(),
});


const sqlitePushTokens = sqliteTable('push_tokens', {
  id: text('id').primaryKey(),
  userId: text('user_id').notNull().default('legacy-local'),
  token: text('token').notNull(),
  platform: text('platform').notNull().default('android'),
  deviceName: text('device_name').notNull().default('Android Device'),
  active: integer('active', { mode: 'boolean' }).notNull().default(true),
  createdAt: text('created_at').notNull(),
  updatedAt: text('updated_at').notNull(),
});

const sqliteNotificationInbox = sqliteTable('notification_inbox', {
  id: text('id').primaryKey(),
  userId: text('user_id').notNull().default('legacy-local'),
  category: text('category').notNull(),
  channelId: text('channel_id').notNull().default('system'),
  title: text('title').notNull(),
  body: text('body').notNull(),
  deepLinkModule: text('deep_link_module').notNull().default('calendar'),
  deepLinkId: text('deep_link_id').notNull().default(''),
  dedupeKey: text('dedupe_key').notNull().default(''),
  isRead: integer('is_read', { mode: 'boolean' }).notNull().default(false),
  deliveryStatus: text('delivery_status').notNull().default('local_only'),
  errorMessage: text('error_message').notNull().default(''),
  createdAt: text('created_at').notNull(),
  readAt: text('read_at').notNull().default(''),
});

const sqliteSettings = sqliteTable('settings', {
  id: text('id').primaryKey(),
  userId: text('user_id').notNull().default('legacy-local'),
  key: text('key').notNull(),
  value: text('value').notNull(),
  updatedAt: text('updated_at').notNull(),
});

const sqliteExamPlans = sqliteTable('exam_plans', {
  id: text('id').primaryKey(),
  userId: text('user_id').notNull().default('legacy-local'),
  subject: text('subject').notNull(),
  examDate: text('exam_date').notNull(),
  prepStartDate: text('prep_start_date').notNull(),
  syllabusEndDate: text('syllabus_end_date').notNull().default(''),
  dailyHours: real('daily_hours').notNull(),
  syllabusText: text('syllabus_text').notNull(),
  pyqsText: text('pyqs_text').notNull().default(''),
  studySourceType: text('study_source_type').notNull().default('text'),
  studySourceText: text('study_source_text').notNull().default(''),
  examTimetableText: text('exam_timetable_text').notNull().default(''),
  generatedBy: text('generated_by').notNull().default('local-fallback'),
  isRegisteredToCalendar: integer('is_registered_to_calendar', { mode: 'boolean' })
    .notNull()
    .default(false),
  plannedBlocksJson: text('planned_blocks_json').notNull().default('[]'),
  status: text('status').notNull().default('active'),
  createdAt: text('created_at').notNull(),
  updatedAt: text('updated_at').notNull(),
});


const sqlitePushTokens = sqliteTable('push_tokens', {
  id: text('id').primaryKey(),
  userId: text('user_id').notNull().default('legacy-local'),
  token: text('token').notNull(),
  platform: text('platform').notNull().default('android'),
  deviceName: text('device_name').notNull().default('Android Device'),
  active: integer('active', { mode: 'boolean' }).notNull().default(true),
  createdAt: text('created_at').notNull(),
  updatedAt: text('updated_at').notNull(),
});

const sqliteNotificationInbox = sqliteTable('notification_inbox', {
  id: text('id').primaryKey(),
  userId: text('user_id').notNull().default('legacy-local'),
  category: text('category').notNull(),
  channelId: text('channel_id').notNull().default('system'),
  title: text('title').notNull(),
  body: text('body').notNull(),
  deepLinkModule: text('deep_link_module').notNull().default('calendar'),
  deepLinkId: text('deep_link_id').notNull().default(''),
  dedupeKey: text('dedupe_key').notNull().default(''),
  isRead: integer('is_read', { mode: 'boolean' }).notNull().default(false),
  deliveryStatus: text('delivery_status').notNull().default('local_only'),
  errorMessage: text('error_message').notNull().default(''),
  createdAt: text('created_at').notNull(),
  readAt: text('read_at').notNull().default(''),
});

const sqliteExamTopics = sqliteTable('exam_topics', {
  id: text('id').primaryKey(),
  planId: text('plan_id')
    .notNull()
    .references(() => sqliteExamPlans.id, { onDelete: 'cascade' }),
  title: text('title').notNull(),
  weight: integer('weight').notNull().default(3),
  estimatedHours: real('estimated_hours').notNull().default(2),
  status: text('status').notNull().default('pending'),
  orderIndex: integer('order_index').notNull().default(0),
  createdAt: text('created_at').notNull(),
});

const sqliteHabits = sqliteTable('habits', {
  id: text('id').primaryKey(),
  userId: text('user_id').notNull().default('legacy-local'),
  name: text('name').notNull(),
  type: text('type').notNull().default('custom'),
  targetCount: integer('target_count').notNull().default(1),
  currentCount: integer('current_count').notNull().default(0),
  streak: integer('streak').notNull().default(0),
  goalTotalQuestions: integer('goal_total_questions').notNull().default(0),
  goalDays: integer('goal_days').notNull().default(0),
  goalSolvedTotal: integer('goal_solved_total').notNull().default(0),
  lastVerifiedDate: text('last_verified_date').notNull().default(''),
  lastStatus: text('last_status').notNull().default('pending'),
  lastDetails: text('last_details').notNull().default(''),
  warningTime: text('warning_time').notNull().default('22:00'),
  alarmEnabled: integer('alarm_enabled', { mode: 'boolean' })
    .notNull()
    .default(true),
  historyJson: text('history_json').notNull().default('{}'),
  updatedAt: text('updated_at').notNull(),
});

const sqliteApplications = sqliteTable('applications', {
  id: text('id').primaryKey(),
  userId: text('user_id').notNull().default('legacy-local'),
  company: text('company').notNull(),
  role: text('role').notNull(),
  location: text('location').notNull().default('Remote'),
  stage: text('stage').notNull().default('saved'),
  oaDeadline: text('oa_deadline'),
  interviewTime: text('interview_time'),
  jobUrl: text('job_url').notNull().default(''),
  notes: text('notes').notNull().default(''),
  calendarEventId: text('calendar_event_id'),
  createdAt: text('created_at').notNull(),
  updatedAt: text('updated_at').notNull(),
});


const sqlitePushTokens = sqliteTable('push_tokens', {
  id: text('id').primaryKey(),
  userId: text('user_id').notNull().default('legacy-local'),
  token: text('token').notNull(),
  platform: text('platform').notNull().default('android'),
  deviceName: text('device_name').notNull().default('Android Device'),
  active: integer('active', { mode: 'boolean' }).notNull().default(true),
  createdAt: text('created_at').notNull(),
  updatedAt: text('updated_at').notNull(),
});

const sqliteNotificationInbox = sqliteTable('notification_inbox', {
  id: text('id').primaryKey(),
  userId: text('user_id').notNull().default('legacy-local'),
  category: text('category').notNull(),
  channelId: text('channel_id').notNull().default('system'),
  title: text('title').notNull(),
  body: text('body').notNull(),
  deepLinkModule: text('deep_link_module').notNull().default('calendar'),
  deepLinkId: text('deep_link_id').notNull().default(''),
  dedupeKey: text('dedupe_key').notNull().default(''),
  isRead: integer('is_read', { mode: 'boolean' }).notNull().default(false),
  deliveryStatus: text('delivery_status').notNull().default('local_only'),
  errorMessage: text('error_message').notNull().default(''),
  createdAt: text('created_at').notNull(),
  readAt: text('read_at').notNull().default(''),
});

const sqliteScrapedJobs = sqliteTable('scraped_jobs', {
  id: text('id').primaryKey(),
  userId: text('user_id').notNull().default('legacy-local'),
  company: text('company').notNull(),
  role: text('role').notNull(),
  location: text('location').notNull().default('Remote'),
  source: text('source').notNull().default('public-feed'),
  url: text('url').notNull(),
  matchScore: integer('match_score').notNull().default(85),
  isFresherFriendly: integer('is_fresher_friendly', { mode: 'boolean' })
    .notNull()
    .default(true),
  tags: text('tags').notNull().default(''),
  savedToCrm: integer('saved_to_crm', { mode: 'boolean' })
    .notNull()
    .default(false),
  scheduledApply: integer('scheduled_apply', { mode: 'boolean' })
    .notNull()
    .default(false),
  postedAt: text('posted_at').notNull().default(''),
  scrapedAt: text('scraped_at').notNull(),
  sourceJobId: text('source_job_id').notNull().default(''),
  canonicalUrl: text('canonical_url').notNull().default(''),
  applyUrl: text('apply_url').notNull().default(''),
  additionalSourcesJson: text('additional_sources_json').notNull().default('[]'),
  description: text('description').notNull().default(''),
  requiredSkillsJson: text('required_skills_json').notNull().default('[]'),
  preferredSkillsJson: text('preferred_skills_json').notNull().default('[]'),
  experienceLevel: text('experience_level').notNull().default('unknown'),
  employmentType: text('employment_type').notNull().default('unknown'),
  workMode: text('work_mode').notNull().default('unknown'),
  country: text('country').notNull().default('unknown'),
  remoteEligibility: text('remote_eligibility').notNull().default('unknown'),
  salary: text('salary').notNull().default(''),
  eligibilityStatus: text('eligibility_status').notNull().default('eligibility_unverified'),
  matchExplanationJson: text('match_explanation_json').notNull().default('{}'),
  isActive: integer('is_active', { mode: 'boolean' }).notNull().default(true),
  hiddenByUser: integer('hidden_by_user', { mode: 'boolean' }).notNull().default(false),
  firstSeenAt: text('first_seen_at').notNull().default(''),
  lastSeenAt: text('last_seen_at').notNull().default(''),
  lastVerifiedAt: text('last_verified_at').notNull().default(''),
});

const sqliteJobScans = sqliteTable('job_scans', {
  id: text('id').primaryKey(),
  userId: text('user_id').notNull().default('legacy-local'),
  mode: text('mode').notNull().default('quick'),
  status: text('status').notNull().default('running'),
  statsJson: text('stats_json').notNull().default('{}'),
  startedAt: text('started_at').notNull(),
  finishedAt: text('finished_at').notNull().default(''),
});

const sqliteAtsBoards = sqliteTable('ats_boards', {
  id: text('id').primaryKey(),
  provider: text('provider').notNull(),
  slug: text('slug').notNull(),
  company: text('company').notNull(),
  url: text('url').notNull(),
  active: integer('active', { mode: 'boolean' }).notNull().default(true),
  lastSyncedAt: text('last_synced_at').notNull().default(''),
  lastStatus: text('last_status').notNull().default('pending'),
});

const sqliteAiConversations = sqliteTable('ai_conversations', {
  id: text('id').primaryKey(),
  userId: text('user_id').notNull().default('legacy-local'),
  title: text('title').notNull().default('New Conversation'),
  summary: text('summary').notNull().default(''),
  createdAt: text('created_at').notNull(),
  updatedAt: text('updated_at').notNull(),
});


const sqlitePushTokens = sqliteTable('push_tokens', {
  id: text('id').primaryKey(),
  userId: text('user_id').notNull().default('legacy-local'),
  token: text('token').notNull(),
  platform: text('platform').notNull().default('android'),
  deviceName: text('device_name').notNull().default('Android Device'),
  active: integer('active', { mode: 'boolean' }).notNull().default(true),
  createdAt: text('created_at').notNull(),
  updatedAt: text('updated_at').notNull(),
});

const sqliteNotificationInbox = sqliteTable('notification_inbox', {
  id: text('id').primaryKey(),
  userId: text('user_id').notNull().default('legacy-local'),
  category: text('category').notNull(),
  channelId: text('channel_id').notNull().default('system'),
  title: text('title').notNull(),
  body: text('body').notNull(),
  deepLinkModule: text('deep_link_module').notNull().default('calendar'),
  deepLinkId: text('deep_link_id').notNull().default(''),
  dedupeKey: text('dedupe_key').notNull().default(''),
  isRead: integer('is_read', { mode: 'boolean' }).notNull().default(false),
  deliveryStatus: text('delivery_status').notNull().default('local_only'),
  errorMessage: text('error_message').notNull().default(''),
  createdAt: text('created_at').notNull(),
  readAt: text('read_at').notNull().default(''),
});

const sqliteAiMessages = sqliteTable('ai_messages', {
  id: text('id').primaryKey(),
  conversationId: text('conversation_id')
    .notNull()
    .references(() => sqliteAiConversations.id, { onDelete: 'cascade' }),
  userId: text('user_id').notNull().default('legacy-local'),
  role: text('role').notNull(),
  content: text('content').notNull(),
  cardsJson: text('cards_json').notNull().default('[]'),
  pendingActionJson: text('pending_action_json').notNull().default(''),
  toolCallsJson: text('tool_calls_json').notNull().default('[]'),
  createdAt: text('created_at').notNull(),
});

const sqliteBulkSchedulePlans = sqliteTable('bulk_schedule_plans', {
  id: text('id').primaryKey(),
  userId: text('user_id').notNull().default('legacy-local'),
  conversationId: text('conversation_id').notNull().default(''),
  status: text('status').notNull().default('pending'),
  batchSize: integer('batch_size').notNull().default(15),
  totalEvents: integer('total_events').notNull().default(0),
  completedCount: integer('completed_count').notNull().default(0),
  failedCount: integer('failed_count').notNull().default(0),
  itemsJson: text('items_json').notNull().default('[]'),
  createdCalendarIdsJson: text('created_calendar_ids_json').notNull().default('[]'),
  undone: integer('undone', { mode: 'boolean' }).notNull().default(false),
  error: text('error').notNull().default(''),
  createdAt: text('created_at').notNull(),
  updatedAt: text('updated_at').notNull(),
});

const sqlitePushTokens = sqliteTable('push_tokens', {
  id: text('id').primaryKey(),
  userId: text('user_id').notNull().default('legacy-local'),
  token: text('token').notNull(),
  platform: text('platform').notNull().default('android'),
  deviceName: text('device_name').notNull().default('Android Device'),
  active: integer('active', { mode: 'boolean' }).notNull().default(true),
  createdAt: text('created_at').notNull(),
  updatedAt: text('updated_at').notNull(),
});

const sqliteNotificationInbox = sqliteTable('notification_inbox', {
  id: text('id').primaryKey(),
  userId: text('user_id').notNull().default('legacy-local'),
  category: text('category').notNull(),
  channelId: text('channel_id').notNull().default('system'),
  title: text('title').notNull(),
  body: text('body').notNull(),
  deepLinkModule: text('deep_link_module').notNull().default('calendar'),
  deepLinkId: text('deep_link_id').notNull().default(''),
  dedupeKey: text('dedupe_key').notNull().default(''),
  isRead: integer('is_read', { mode: 'boolean' }).notNull().default(false),
  deliveryStatus: text('delivery_status').notNull().default('local_only'),
  errorMessage: text('error_message').notNull().default(''),
  createdAt: text('created_at').notNull(),
  readAt: text('read_at').notNull().default(''),
});

// ── PostgreSQL Table Definitions (Neon / Render production) ─────────────────

const pgUsers = pgTable('users', {
  id: pgText('id').primaryKey(),
  name: pgText('name').notNull(),
  email: pgText('email').notNull(),
  passwordHash: pgText('password_hash').notNull(),
  initials: pgText('initials').notNull().default('U'),
  role: pgText('role').notNull().default('user'),
  createdAt: pgText('created_at').notNull(),
});

const pgSessions = pgTable('sessions', {
  token: pgText('token').primaryKey(),
  userId: pgText('user_id')
    .notNull()
    .references(() => pgUsers.id, { onDelete: 'cascade' }),
  expiresAt: pgText('expires_at').notNull(),
  createdAt: pgText('created_at').notNull(),
});

const pgCalendars = pgTable('calendars', {
  id: pgText('id').primaryKey(),
  userId: pgText('user_id').notNull().default('legacy-local'),
  name: pgText('name').notNull(),
  color: pgText('color').notNull(),
  type: pgText('type').notNull().default('personal'),
  isVisible: pgBoolean('is_visible').notNull().default(true),
  createdAt: pgText('created_at').notNull(),
});

const pgEvents = pgTable('events', {
  id: pgText('id').primaryKey(),
  userId: pgText('user_id').notNull().default('legacy-local'),
  calendarId: pgText('calendar_id')
    .notNull()
    .references(() => pgCalendars.id, { onDelete: 'cascade' }),
  title: pgText('title').notNull(),
  description: pgText('description'),
  startTime: pgText('start_time').notNull(),
  endTime: pgText('end_time').notNull(),
  allDay: pgBoolean('all_day').notNull().default(false),
  status: pgText('status').notNull().default('scheduled'),
  sourceModule: pgText('source_module').notNull().default('calendar'),
  metadataJson: pgText('metadata_json'),
  idempotencyKey: pgText('idempotency_key').notNull().default(''),
  createdAt: pgText('created_at').notNull(),
  updatedAt: pgText('updated_at').notNull(),
});

const pgSettings = pgTable('settings', {
  id: pgText('id').primaryKey(),
  userId: pgText('user_id').notNull().default('legacy-local'),
  key: pgText('key').notNull(),
  value: pgText('value').notNull(),
  updatedAt: pgText('updated_at').notNull(),
});

const pgExamPlans = pgTable('exam_plans', {
  id: pgText('id').primaryKey(),
  userId: pgText('user_id').notNull().default('legacy-local'),
  subject: pgText('subject').notNull(),
  examDate: pgText('exam_date').notNull(),
  prepStartDate: pgText('prep_start_date').notNull(),
  syllabusEndDate: pgText('syllabus_end_date').notNull().default(''),
  dailyHours: pgReal('daily_hours').notNull(),
  syllabusText: pgText('syllabus_text').notNull(),
  pyqsText: pgText('pyqs_text').notNull().default(''),
  studySourceType: pgText('study_source_type').notNull().default('text'),
  studySourceText: pgText('study_source_text').notNull().default(''),
  examTimetableText: pgText('exam_timetable_text').notNull().default(''),
  generatedBy: pgText('generated_by').notNull().default('local-fallback'),
  isRegisteredToCalendar: pgBoolean('is_registered_to_calendar')
    .notNull()
    .default(false),
  plannedBlocksJson: pgText('planned_blocks_json').notNull().default('[]'),
  status: pgText('status').notNull().default('active'),
  createdAt: pgText('created_at').notNull(),
  updatedAt: pgText('updated_at').notNull(),
});

const pgExamTopics = pgTable('exam_topics', {
  id: pgText('id').primaryKey(),
  planId: pgText('plan_id')
    .notNull()
    .references(() => pgExamPlans.id, { onDelete: 'cascade' }),
  title: pgText('title').notNull(),
  weight: pgInteger('weight').notNull().default(3),
  estimatedHours: pgReal('estimated_hours').notNull().default(2),
  status: pgText('status').notNull().default('pending'),
  orderIndex: pgInteger('order_index').notNull().default(0),
  createdAt: pgText('created_at').notNull(),
});

const pgHabits = pgTable('habits', {
  id: pgText('id').primaryKey(),
  userId: pgText('user_id').notNull().default('legacy-local'),
  name: pgText('name').notNull(),
  type: pgText('type').notNull().default('custom'),
  targetCount: pgInteger('target_count').notNull().default(1),
  currentCount: pgInteger('current_count').notNull().default(0),
  streak: pgInteger('streak').notNull().default(0),
  goalTotalQuestions: pgInteger('goal_total_questions').notNull().default(0),
  goalDays: pgInteger('goal_days').notNull().default(0),
  goalSolvedTotal: pgInteger('goal_solved_total').notNull().default(0),
  lastVerifiedDate: pgText('last_verified_date').notNull().default(''),
  lastStatus: pgText('last_status').notNull().default('pending'),
  lastDetails: pgText('last_details').notNull().default(''),
  warningTime: pgText('warning_time').notNull().default('22:00'),
  alarmEnabled: pgBoolean('alarm_enabled').notNull().default(true),
  historyJson: pgText('history_json').notNull().default('{}'),
  updatedAt: pgText('updated_at').notNull(),
});

const pgApplications = pgTable('applications', {
  id: pgText('id').primaryKey(),
  userId: pgText('user_id').notNull().default('legacy-local'),
  company: pgText('company').notNull(),
  role: pgText('role').notNull(),
  location: pgText('location').notNull().default('Remote'),
  stage: pgText('stage').notNull().default('saved'),
  oaDeadline: pgText('oa_deadline'),
  interviewTime: pgText('interview_time'),
  jobUrl: pgText('job_url').notNull().default(''),
  notes: pgText('notes').notNull().default(''),
  calendarEventId: pgText('calendar_event_id'),
  createdAt: pgText('created_at').notNull(),
  updatedAt: pgText('updated_at').notNull(),
});

const pgScrapedJobs = pgTable('scraped_jobs', {
  id: pgText('id').primaryKey(),
  userId: pgText('user_id').notNull().default('legacy-local'),
  company: pgText('company').notNull(),
  role: pgText('role').notNull(),
  location: pgText('location').notNull().default('Remote'),
  source: pgText('source').notNull().default('public-feed'),
  url: pgText('url').notNull(),
  matchScore: pgInteger('match_score').notNull().default(85),
  isFresherFriendly: pgBoolean('is_fresher_friendly').notNull().default(true),
  tags: pgText('tags').notNull().default(''),
  savedToCrm: pgBoolean('saved_to_crm').notNull().default(false),
  scheduledApply: pgBoolean('scheduled_apply').notNull().default(false),
  postedAt: pgText('posted_at').notNull().default(''),
  scrapedAt: pgText('scraped_at').notNull(),
  sourceJobId: pgText('source_job_id').notNull().default(''),
  canonicalUrl: pgText('canonical_url').notNull().default(''),
  applyUrl: pgText('apply_url').notNull().default(''),
  additionalSourcesJson: pgText('additional_sources_json').notNull().default('[]'),
  description: pgText('description').notNull().default(''),
  requiredSkillsJson: pgText('required_skills_json').notNull().default('[]'),
  preferredSkillsJson: pgText('preferred_skills_json').notNull().default('[]'),
  experienceLevel: pgText('experience_level').notNull().default('unknown'),
  employmentType: pgText('employment_type').notNull().default('unknown'),
  workMode: pgText('work_mode').notNull().default('unknown'),
  country: pgText('country').notNull().default('unknown'),
  remoteEligibility: pgText('remote_eligibility').notNull().default('unknown'),
  salary: pgText('salary').notNull().default(''),
  eligibilityStatus: pgText('eligibility_status').notNull().default('eligibility_unverified'),
  matchExplanationJson: pgText('match_explanation_json').notNull().default('{}'),
  isActive: pgBoolean('is_active').notNull().default(true),
  hiddenByUser: pgBoolean('hidden_by_user').notNull().default(false),
  firstSeenAt: pgText('first_seen_at').notNull().default(''),
  lastSeenAt: pgText('last_seen_at').notNull().default(''),
  lastVerifiedAt: pgText('last_verified_at').notNull().default(''),
});

const pgJobScans = pgTable('job_scans', {
  id: pgText('id').primaryKey(),
  userId: pgText('user_id').notNull().default('legacy-local'),
  mode: pgText('mode').notNull().default('quick'),
  status: pgText('status').notNull().default('running'),
  statsJson: pgText('stats_json').notNull().default('{}'),
  startedAt: pgText('started_at').notNull(),
  finishedAt: pgText('finished_at').notNull().default(''),
});

const pgAtsBoards = pgTable('ats_boards', {
  id: pgText('id').primaryKey(),
  provider: pgText('provider').notNull(),
  slug: pgText('slug').notNull(),
  company: pgText('company').notNull(),
  url: pgText('url').notNull(),
  active: pgBoolean('active').notNull().default(true),
  lastSyncedAt: pgText('last_synced_at').notNull().default(''),
  lastStatus: pgText('last_status').notNull().default('pending'),
});

const pgAiConversations = pgTable('ai_conversations', {
  id: pgText('id').primaryKey(),
  userId: pgText('user_id').notNull().default('legacy-local'),
  title: pgText('title').notNull().default('New Conversation'),
  summary: pgText('summary').notNull().default(''),
  createdAt: pgText('created_at').notNull(),
  updatedAt: pgText('updated_at').notNull(),
});

const pgAiMessages = pgTable('ai_messages', {
  id: pgText('id').primaryKey(),
  conversationId: pgText('conversation_id')
    .notNull()
    .references(() => pgAiConversations.id, { onDelete: 'cascade' }),
  userId: pgText('user_id').notNull().default('legacy-local'),
  role: pgText('role').notNull(),
  content: pgText('content').notNull(),
  cardsJson: pgText('cards_json').notNull().default('[]'),
  pendingActionJson: pgText('pending_action_json').notNull().default(''),
  toolCallsJson: pgText('tool_calls_json').notNull().default('[]'),
  createdAt: pgText('created_at').notNull(),
});

const pgBulkSchedulePlans = pgTable('bulk_schedule_plans', {
  id: pgText('id').primaryKey(),
  userId: pgText('user_id').notNull().default('legacy-local'),
  conversationId: pgText('conversation_id').notNull().default(''),
  status: pgText('status').notNull().default('pending'),
  batchSize: pgInteger('batch_size').notNull().default(15),
  totalEvents: pgInteger('total_events').notNull().default(0),
  completedCount: pgInteger('completed_count').notNull().default(0),
  failedCount: pgInteger('failed_count').notNull().default(0),
  itemsJson: pgText('items_json').notNull().default('[]'),
  createdCalendarIdsJson: pgText('created_calendar_ids_json').notNull().default('[]'),
  undone: pgBoolean('undone').notNull().default(false),
  error: pgText('error').notNull().default(''),
  createdAt: pgText('created_at').notNull(),
  updatedAt: pgText('updated_at').notNull(),
});

const pgPushTokens = pgTable('push_tokens', {
  id: pgText('id').primaryKey(),
  userId: pgText('user_id').notNull().default('legacy-local'),
  token: pgText('token').notNull(),
  platform: pgText('platform').notNull().default('android'),
  deviceName: pgText('device_name').notNull().default('Android Device'),
  active: pgBoolean('active').notNull().default(true),
  createdAt: pgText('created_at').notNull(),
  updatedAt: pgText('updated_at').notNull(),
});

const pgNotificationInbox = pgTable('notification_inbox', {
  id: pgText('id').primaryKey(),
  userId: pgText('user_id').notNull().default('legacy-local'),
  category: pgText('category').notNull(),
  channelId: pgText('channel_id').notNull().default('system'),
  title: pgText('title').notNull(),
  body: pgText('body').notNull(),
  deepLinkModule: pgText('deep_link_module').notNull().default('calendar'),
  deepLinkId: pgText('deep_link_id').notNull().default(''),
  dedupeKey: pgText('dedupe_key').notNull().default(''),
  isRead: pgBoolean('is_read').notNull().default(false),
  deliveryStatus: pgText('delivery_status').notNull().default('local_only'),
  errorMessage: pgText('error_message').notNull().default(''),
  createdAt: pgText('created_at').notNull(),
  readAt: pgText('read_at').notNull().default(''),
});

// Unified runtime exports (typed against SQLite schema shape for Drizzle compatibility)
export const users = (isPostgres ? pgUsers : sqliteUsers) as unknown as typeof sqliteUsers;
export const sessions = (isPostgres ? pgSessions : sqliteSessions) as unknown as typeof sqliteSessions;
export const calendars = (isPostgres ? pgCalendars : sqliteCalendars) as unknown as typeof sqliteCalendars;
export const events = (isPostgres ? pgEvents : sqliteEvents) as unknown as typeof sqliteEvents;
export const settings = (isPostgres ? pgSettings : sqliteSettings) as unknown as typeof sqliteSettings;
export const examPlans = (isPostgres ? pgExamPlans : sqliteExamPlans) as unknown as typeof sqliteExamPlans;
export const examTopics = (isPostgres ? pgExamTopics : sqliteExamTopics) as unknown as typeof sqliteExamTopics;
export const habits = (isPostgres ? pgHabits : sqliteHabits) as unknown as typeof sqliteHabits;
export const applications = (isPostgres ? pgApplications : sqliteApplications) as unknown as typeof sqliteApplications;
export const scrapedJobs = (isPostgres ? pgScrapedJobs : sqliteScrapedJobs) as unknown as typeof sqliteScrapedJobs;
export const jobScans = (isPostgres ? pgJobScans : sqliteJobScans) as unknown as typeof sqliteJobScans;
export const atsBoards = (isPostgres ? pgAtsBoards : sqliteAtsBoards) as unknown as typeof sqliteAtsBoards;
export const aiConversations = (isPostgres ? pgAiConversations : sqliteAiConversations) as unknown as typeof sqliteAiConversations;
export const aiMessages = (isPostgres ? pgAiMessages : sqliteAiMessages) as unknown as typeof sqliteAiMessages;
export const bulkSchedulePlans = (isPostgres ? pgBulkSchedulePlans : sqliteBulkSchedulePlans) as unknown as typeof sqliteBulkSchedulePlans;
export const pushTokens = (isPostgres ? pgPushTokens : sqlitePushTokens) as unknown as typeof sqlitePushTokens;
export const notificationInbox = (isPostgres ? pgNotificationInbox : sqliteNotificationInbox) as unknown as typeof sqliteNotificationInbox;
