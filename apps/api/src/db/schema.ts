import { sqliteTable, text, integer, real } from 'drizzle-orm/sqlite-core';

export const users = sqliteTable('users', {
  id: text('id').primaryKey(),
  name: text('name').notNull(),
  email: text('email').notNull(),
  passwordHash: text('password_hash').notNull(),
  initials: text('initials').notNull().default('U'),
  role: text('role').notNull().default('user'),
  createdAt: text('created_at').notNull(),
});

export const sessions = sqliteTable('sessions', {
  token: text('token').primaryKey(),
  userId: text('user_id')
    .notNull()
    .references(() => users.id, { onDelete: 'cascade' }),
  expiresAt: text('expires_at').notNull(),
  createdAt: text('created_at').notNull(),
});

export const calendars = sqliteTable('calendars', {
  id: text('id').primaryKey(),
  userId: text('user_id').notNull().default('legacy-local'),
  name: text('name').notNull(),
  color: text('color').notNull(),
  type: text('type').notNull().default('personal'),
  isVisible: integer('is_visible', { mode: 'boolean' }).notNull().default(true),
  createdAt: text('created_at').notNull(),
});

export const events = sqliteTable('events', {
  id: text('id').primaryKey(),
  userId: text('user_id').notNull().default('legacy-local'),
  calendarId: text('calendar_id')
    .notNull()
    .references(() => calendars.id, { onDelete: 'cascade' }),
  title: text('title').notNull(),
  description: text('description'),
  startTime: text('start_time').notNull(),
  endTime: text('end_time').notNull(),
  allDay: integer('all_day', { mode: 'boolean' }).notNull().default(false),
  status: text('status').notNull().default('scheduled'),
  sourceModule: text('source_module').notNull().default('calendar'),
  metadataJson: text('metadata_json'),
  createdAt: text('created_at').notNull(),
  updatedAt: text('updated_at').notNull(),
});

export const settings = sqliteTable('settings', {
  id: text('id').primaryKey(),
  userId: text('user_id').notNull().default('legacy-local'),
  key: text('key').notNull(),
  value: text('value').notNull(),
  updatedAt: text('updated_at').notNull(),
});

export const examPlans = sqliteTable('exam_plans', {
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

export const examTopics = sqliteTable('exam_topics', {
  id: text('id').primaryKey(),
  planId: text('plan_id')
    .notNull()
    .references(() => examPlans.id, { onDelete: 'cascade' }),
  title: text('title').notNull(),
  weight: integer('weight').notNull().default(3),
  estimatedHours: real('estimated_hours').notNull().default(2),
  status: text('status').notNull().default('pending'),
  orderIndex: integer('order_index').notNull().default(0),
  createdAt: text('created_at').notNull(),
});

export const habits = sqliteTable('habits', {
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
  updatedAt: text('updated_at').notNull(),
});

export const applications = sqliteTable('applications', {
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

export const scrapedJobs = sqliteTable('scraped_jobs', {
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
});
