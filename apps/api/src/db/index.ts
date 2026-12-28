import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import Database from 'better-sqlite3';
import { createClient, type Client } from '@libsql/client';
import { drizzle as drizzleSqlite, type BetterSQLite3Database } from 'drizzle-orm/better-sqlite3';
import { drizzle as drizzleLibsql } from 'drizzle-orm/libsql';
import { drizzle as drizzlePg } from 'drizzle-orm/node-postgres';
import pg from 'pg';
import { asc, count, eq } from 'drizzle-orm';
import * as schema from './schema.js';
import {
  applications,
  calendars,
  events,
  habits,
  isPostgres,
  isTurso,
  examPlans,
  scrapedJobs,
  settings,
  users,
} from './schema.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(__dirname, '../../../..');

function resolveSqlitePath(): string {
  const raw = process.env.DATABASE_URL || './data/cadence.db';
  return path.isAbsolute(raw) ? raw : path.resolve(repoRoot, raw);
}

let sqlite: Database.Database | null = null;
let libsqlClient: Client | null = null;
let pgPool: pg.Pool | null = null;

function createDb(): BetterSQLite3Database<typeof schema> {
  if (isTurso) {
    const tursoUrl = (process.env.TURSO_DATABASE_URL || process.env.DATABASE_URL || '').trim();
    const authToken = process.env.TURSO_AUTH_TOKEN?.trim() || undefined;
    libsqlClient = createClient({
      url: tursoUrl,
      authToken,
    });
    return drizzleLibsql(libsqlClient, { schema }) as unknown as BetterSQLite3Database<
      typeof schema
    >;
  }

  if (isPostgres) {
    const connStr = process.env.DATABASE_URL!;
    const isLocalPg =
      connStr.includes('localhost') ||
      connStr.includes('127.0.0.1') ||
      connStr.includes('sslmode=disable');
    pgPool = new pg.Pool({
      connectionString: connStr,
      ssl: isLocalPg ? undefined : { rejectUnauthorized: false },
    });
    return drizzlePg(pgPool, { schema }) as unknown as BetterSQLite3Database<typeof schema>;
  }

  const dbPath = resolveSqlitePath();
  fs.mkdirSync(path.dirname(dbPath), { recursive: true });
  sqlite = new Database(dbPath);
  sqlite.pragma('journal_mode = WAL');
  sqlite.pragma('foreign_keys = ON');
  return drizzleSqlite(sqlite, { schema });
}

export const db = createDb();

async function initPostgresDatabase(): Promise<void> {
  if (!pgPool) return;
  await pgPool.query(`
    CREATE TABLE IF NOT EXISTS users (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      email TEXT NOT NULL UNIQUE,
      password_hash TEXT NOT NULL,
      initials TEXT NOT NULL DEFAULT 'U',
      role TEXT NOT NULL DEFAULT 'user',
      email_verified BOOLEAN NOT NULL DEFAULT false,
      email_verified_at TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL
    );

    ALTER TABLE users ADD COLUMN IF NOT EXISTS email_verified BOOLEAN NOT NULL DEFAULT false;
    ALTER TABLE users ADD COLUMN IF NOT EXISTS email_verified_at TEXT NOT NULL DEFAULT '';

    CREATE TABLE IF NOT EXISTS pending_registrations (
      id TEXT PRIMARY KEY,
      email TEXT NOT NULL UNIQUE,
      name TEXT NOT NULL,
      password_hash TEXT NOT NULL,
      initials TEXT NOT NULL DEFAULT 'U',
      metadata_json TEXT NOT NULL DEFAULT '{}',
      expires_at TEXT NOT NULL,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS email_verification_codes (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL DEFAULT '',
      pending_id TEXT NOT NULL DEFAULT '',
      email TEXT NOT NULL,
      purpose TEXT NOT NULL,
      code_hash TEXT NOT NULL,
      attempts INTEGER NOT NULL DEFAULT 0,
      max_attempts INTEGER NOT NULL DEFAULT 5,
      expires_at TEXT NOT NULL,
      consumed_at TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL
    );

    CREATE INDEX IF NOT EXISTS idx_evc_email_purpose_created
      ON email_verification_codes(email, purpose, created_at);

    CREATE TABLE IF NOT EXISTS auth_rate_limits (
      key TEXT PRIMARY KEY,
      count INTEGER NOT NULL DEFAULT 0,
      window_start TEXT NOT NULL,
      expires_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS sessions (
      token TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      expires_at TEXT NOT NULL,
      created_at TEXT NOT NULL
    );

    CREATE INDEX IF NOT EXISTS idx_sessions_user_id ON sessions(user_id);

    CREATE TABLE IF NOT EXISTS calendars (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL DEFAULT 'legacy-local',
      name TEXT NOT NULL,
      color TEXT NOT NULL,
      type TEXT NOT NULL DEFAULT 'personal',
      is_visible BOOLEAN NOT NULL DEFAULT TRUE,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS events (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL DEFAULT 'legacy-local',
      calendar_id TEXT NOT NULL REFERENCES calendars(id) ON DELETE CASCADE,
      title TEXT NOT NULL,
      description TEXT,
      start_time TEXT NOT NULL,
      end_time TEXT NOT NULL,
      all_day BOOLEAN NOT NULL DEFAULT FALSE,
      status TEXT NOT NULL DEFAULT 'scheduled',
      source_module TEXT NOT NULL DEFAULT 'calendar',
      metadata_json TEXT,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS settings (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL DEFAULT 'legacy-local',
      key TEXT NOT NULL,
      value TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE UNIQUE INDEX IF NOT EXISTS idx_settings_user_key ON settings(user_id, key);

    CREATE TABLE IF NOT EXISTS exam_plans (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL DEFAULT 'legacy-local',
      subject TEXT NOT NULL,
      exam_date TEXT NOT NULL,
      prep_start_date TEXT NOT NULL,
      syllabus_end_date TEXT NOT NULL DEFAULT '',
      daily_hours DOUBLE PRECISION NOT NULL,
      syllabus_text TEXT NOT NULL,
      pyqs_text TEXT NOT NULL DEFAULT '',
      study_source_type TEXT NOT NULL DEFAULT 'text',
      study_source_text TEXT NOT NULL DEFAULT '',
      exam_timetable_text TEXT NOT NULL DEFAULT '',
      generated_by TEXT NOT NULL DEFAULT 'local-fallback',
      is_registered_to_calendar BOOLEAN NOT NULL DEFAULT FALSE,
      planned_blocks_json TEXT NOT NULL DEFAULT '[]',
      status TEXT NOT NULL DEFAULT 'active',
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS exam_topics (
      id TEXT PRIMARY KEY,
      plan_id TEXT NOT NULL REFERENCES exam_plans(id) ON DELETE CASCADE,
      title TEXT NOT NULL,
      weight INTEGER NOT NULL DEFAULT 3,
      estimated_hours DOUBLE PRECISION NOT NULL DEFAULT 2,
      status TEXT NOT NULL DEFAULT 'pending',
      order_index INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS habits (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL DEFAULT 'legacy-local',
      name TEXT NOT NULL,
      type TEXT NOT NULL DEFAULT 'custom',
      target_count INTEGER NOT NULL DEFAULT 1,
      current_count INTEGER NOT NULL DEFAULT 0,
      streak INTEGER NOT NULL DEFAULT 0,
      goal_total_questions INTEGER NOT NULL DEFAULT 0,
      goal_days INTEGER NOT NULL DEFAULT 0,
      goal_solved_total INTEGER NOT NULL DEFAULT 0,
      last_verified_date TEXT NOT NULL DEFAULT '',
      last_status TEXT NOT NULL DEFAULT 'pending',
      last_details TEXT NOT NULL DEFAULT '',
      warning_time TEXT NOT NULL DEFAULT '22:00',
      alarm_enabled BOOLEAN NOT NULL DEFAULT TRUE,
      history_json TEXT NOT NULL DEFAULT '{}',
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS applications (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL DEFAULT 'legacy-local',
      company TEXT NOT NULL,
      role TEXT NOT NULL,
      location TEXT NOT NULL DEFAULT 'Remote',
      stage TEXT NOT NULL DEFAULT 'saved',
      oa_deadline TEXT,
      interview_time TEXT,
      job_url TEXT NOT NULL DEFAULT '',
      notes TEXT NOT NULL DEFAULT '',
      calendar_event_id TEXT,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS scraped_jobs (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL DEFAULT 'legacy-local',
      company TEXT NOT NULL,
      role TEXT NOT NULL,
      location TEXT NOT NULL DEFAULT 'Remote',
      source TEXT NOT NULL DEFAULT 'public-feed',
      url TEXT NOT NULL,
      match_score INTEGER NOT NULL DEFAULT 85,
      is_fresher_friendly BOOLEAN NOT NULL DEFAULT TRUE,
      tags TEXT NOT NULL DEFAULT '',
      saved_to_crm BOOLEAN NOT NULL DEFAULT FALSE,
      scheduled_apply BOOLEAN NOT NULL DEFAULT FALSE,
      posted_at TEXT NOT NULL DEFAULT '',
      scraped_at TEXT NOT NULL
    );

    CREATE INDEX IF NOT EXISTS idx_calendars_user_id ON calendars(user_id);
    CREATE INDEX IF NOT EXISTS idx_events_user_id ON events(user_id);
    CREATE INDEX IF NOT EXISTS idx_exam_plans_user_id ON exam_plans(user_id);
    CREATE INDEX IF NOT EXISTS idx_habits_user_id ON habits(user_id);
    CREATE INDEX IF NOT EXISTS idx_applications_user_id ON applications(user_id);
    CREATE INDEX IF NOT EXISTS idx_scraped_jobs_user_id ON scraped_jobs(user_id);
    ALTER TABLE habits ADD COLUMN IF NOT EXISTS history_json TEXT NOT NULL DEFAULT '{}';

    CREATE TABLE IF NOT EXISTS ai_conversations (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL DEFAULT 'legacy-local',
      title TEXT NOT NULL DEFAULT 'New Conversation',
      summary TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS ai_messages (
      id TEXT PRIMARY KEY,
      conversation_id TEXT NOT NULL REFERENCES ai_conversations(id) ON DELETE CASCADE,
      user_id TEXT NOT NULL DEFAULT 'legacy-local',
      role TEXT NOT NULL,
      content TEXT NOT NULL,
      cards_json TEXT NOT NULL DEFAULT '[]',
      pending_action_json TEXT NOT NULL DEFAULT '',
      tool_calls_json TEXT NOT NULL DEFAULT '[]',
      created_at TEXT NOT NULL
    );

    CREATE INDEX IF NOT EXISTS idx_ai_conv_user_id ON ai_conversations(user_id);
    CREATE INDEX IF NOT EXISTS idx_ai_msg_conv_id ON ai_messages(conversation_id);

    CREATE TABLE IF NOT EXISTS bulk_schedule_plans (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL DEFAULT 'legacy-local',
      conversation_id TEXT NOT NULL DEFAULT '',
      status TEXT NOT NULL DEFAULT 'pending',
      batch_size INTEGER NOT NULL DEFAULT 15,
      total_events INTEGER NOT NULL DEFAULT 0,
      completed_count INTEGER NOT NULL DEFAULT 0,
      failed_count INTEGER NOT NULL DEFAULT 0,
      items_json TEXT NOT NULL DEFAULT '[]',
      created_calendar_ids_json TEXT NOT NULL DEFAULT '[]',
      undone INTEGER NOT NULL DEFAULT 0,
      error TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_bulk_schedule_plans_user_id ON bulk_schedule_plans(user_id);

    ALTER TABLE scraped_jobs ADD COLUMN IF NOT EXISTS source_job_id TEXT NOT NULL DEFAULT '';
    ALTER TABLE scraped_jobs ADD COLUMN IF NOT EXISTS canonical_url TEXT NOT NULL DEFAULT '';
    ALTER TABLE scraped_jobs ADD COLUMN IF NOT EXISTS apply_url TEXT NOT NULL DEFAULT '';
    ALTER TABLE scraped_jobs ADD COLUMN IF NOT EXISTS additional_sources_json TEXT NOT NULL DEFAULT '[]';
    ALTER TABLE scraped_jobs ADD COLUMN IF NOT EXISTS description TEXT NOT NULL DEFAULT '';
    ALTER TABLE scraped_jobs ADD COLUMN IF NOT EXISTS required_skills_json TEXT NOT NULL DEFAULT '[]';
    ALTER TABLE scraped_jobs ADD COLUMN IF NOT EXISTS preferred_skills_json TEXT NOT NULL DEFAULT '[]';
    ALTER TABLE scraped_jobs ADD COLUMN IF NOT EXISTS experience_level TEXT NOT NULL DEFAULT 'unknown';
    ALTER TABLE scraped_jobs ADD COLUMN IF NOT EXISTS employment_type TEXT NOT NULL DEFAULT 'unknown';
    ALTER TABLE scraped_jobs ADD COLUMN IF NOT EXISTS work_mode TEXT NOT NULL DEFAULT 'unknown';
    ALTER TABLE scraped_jobs ADD COLUMN IF NOT EXISTS country TEXT NOT NULL DEFAULT 'unknown';
    ALTER TABLE scraped_jobs ADD COLUMN IF NOT EXISTS remote_eligibility TEXT NOT NULL DEFAULT 'unknown';
    ALTER TABLE scraped_jobs ADD COLUMN IF NOT EXISTS salary TEXT NOT NULL DEFAULT '';
    ALTER TABLE scraped_jobs ADD COLUMN IF NOT EXISTS eligibility_status TEXT NOT NULL DEFAULT 'eligibility_unverified';
    ALTER TABLE scraped_jobs ADD COLUMN IF NOT EXISTS match_explanation_json TEXT NOT NULL DEFAULT '{}';
    ALTER TABLE scraped_jobs ADD COLUMN IF NOT EXISTS is_active BOOLEAN NOT NULL DEFAULT true;
    ALTER TABLE scraped_jobs ADD COLUMN IF NOT EXISTS hidden_by_user BOOLEAN NOT NULL DEFAULT false;
    ALTER TABLE scraped_jobs ADD COLUMN IF NOT EXISTS first_seen_at TEXT NOT NULL DEFAULT '';
    ALTER TABLE scraped_jobs ADD COLUMN IF NOT EXISTS last_seen_at TEXT NOT NULL DEFAULT '';
    ALTER TABLE scraped_jobs ADD COLUMN IF NOT EXISTS last_verified_at TEXT NOT NULL DEFAULT '';

    CREATE TABLE IF NOT EXISTS job_scans (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL DEFAULT 'legacy-local',
      mode TEXT NOT NULL DEFAULT 'quick',
      status TEXT NOT NULL DEFAULT 'running',
      stats_json TEXT NOT NULL DEFAULT '{}',
      started_at TEXT NOT NULL,
      finished_at TEXT NOT NULL DEFAULT ''
    );

    CREATE TABLE IF NOT EXISTS ats_boards (
      id TEXT PRIMARY KEY,
      provider TEXT NOT NULL,
      slug TEXT NOT NULL,
      company TEXT NOT NULL,
      url TEXT NOT NULL,
      active BOOLEAN NOT NULL DEFAULT true,
      last_synced_at TEXT NOT NULL DEFAULT '',
      last_status TEXT NOT NULL DEFAULT 'pending'
    );

    CREATE INDEX IF NOT EXISTS idx_job_scans_user_id ON job_scans(user_id);
    CREATE INDEX IF NOT EXISTS idx_scraped_jobs_canonical ON scraped_jobs(user_id, canonical_url);
    CREATE UNIQUE INDEX IF NOT EXISTS idx_scraped_jobs_user_canonical_unique ON scraped_jobs(user_id, canonical_url) WHERE canonical_url <> '';
    ALTER TABLE events ADD COLUMN IF NOT EXISTS idempotency_key TEXT NOT NULL DEFAULT '';
    CREATE UNIQUE INDEX IF NOT EXISTS idx_events_user_idempotency
      ON events(user_id, idempotency_key) WHERE idempotency_key <> '';

    CREATE TABLE IF NOT EXISTS bulk_schedule_plans (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL DEFAULT 'legacy-local',
      conversation_id TEXT NOT NULL DEFAULT '',
      status TEXT NOT NULL DEFAULT 'pending',
      batch_size INTEGER NOT NULL DEFAULT 15,
      total_events INTEGER NOT NULL DEFAULT 0,
      completed_count INTEGER NOT NULL DEFAULT 0,
      failed_count INTEGER NOT NULL DEFAULT 0,
      items_json TEXT NOT NULL DEFAULT '[]',
      created_calendar_ids_json TEXT NOT NULL DEFAULT '[]',
      undone BOOLEAN NOT NULL DEFAULT false,
      error TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_bulk_schedule_plans_user_id ON bulk_schedule_plans(user_id);

    CREATE TABLE IF NOT EXISTS push_tokens (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL DEFAULT 'legacy-local',
      token TEXT NOT NULL,
      platform TEXT NOT NULL DEFAULT 'android',
      device_name TEXT NOT NULL DEFAULT 'Android Device',
      active BOOLEAN NOT NULL DEFAULT true,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );
    ALTER TABLE push_tokens ADD COLUMN IF NOT EXISTS app_version TEXT NOT NULL DEFAULT '';
    CREATE UNIQUE INDEX IF NOT EXISTS idx_push_tokens_user_token ON push_tokens(user_id, token);

    CREATE TABLE IF NOT EXISTS notification_inbox (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL DEFAULT 'legacy-local',
      category TEXT NOT NULL,
      channel_id TEXT NOT NULL DEFAULT 'system',
      title TEXT NOT NULL,
      body TEXT NOT NULL,
      deep_link_module TEXT NOT NULL DEFAULT 'calendar',
      deep_link_id TEXT NOT NULL DEFAULT '',
      dedupe_key TEXT NOT NULL DEFAULT '',
      is_read BOOLEAN NOT NULL DEFAULT false,
      delivery_status TEXT NOT NULL DEFAULT 'local_only',
      error_message TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL,
      read_at TEXT NOT NULL DEFAULT ''
    );
    CREATE INDEX IF NOT EXISTS idx_notif_user_created ON notification_inbox(user_id, created_at);
    CREATE UNIQUE INDEX IF NOT EXISTS idx_notif_user_dedupe ON notification_inbox(user_id, dedupe_key) WHERE dedupe_key <> '';
  `);
}

const SQLITE_SCHEMA_SQL = `
    CREATE TABLE IF NOT EXISTS users (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      email TEXT NOT NULL UNIQUE,
      password_hash TEXT NOT NULL,
      initials TEXT NOT NULL DEFAULT 'U',
      role TEXT NOT NULL DEFAULT 'user',
      email_verified INTEGER NOT NULL DEFAULT 0,
      email_verified_at TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS pending_registrations (
      id TEXT PRIMARY KEY,
      email TEXT NOT NULL UNIQUE,
      name TEXT NOT NULL,
      password_hash TEXT NOT NULL,
      initials TEXT NOT NULL DEFAULT 'U',
      metadata_json TEXT NOT NULL DEFAULT '{}',
      expires_at TEXT NOT NULL,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS email_verification_codes (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL DEFAULT '',
      pending_id TEXT NOT NULL DEFAULT '',
      email TEXT NOT NULL,
      purpose TEXT NOT NULL,
      code_hash TEXT NOT NULL,
      attempts INTEGER NOT NULL DEFAULT 0,
      max_attempts INTEGER NOT NULL DEFAULT 5,
      expires_at TEXT NOT NULL,
      consumed_at TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL
    );

    CREATE INDEX IF NOT EXISTS idx_evc_email_purpose_created
      ON email_verification_codes(email, purpose, created_at);

    CREATE TABLE IF NOT EXISTS auth_rate_limits (
      key TEXT PRIMARY KEY,
      count INTEGER NOT NULL DEFAULT 0,
      window_start TEXT NOT NULL,
      expires_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS sessions (
      token TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      expires_at TEXT NOT NULL,
      created_at TEXT NOT NULL
    );

    CREATE INDEX IF NOT EXISTS idx_sessions_user_id ON sessions(user_id);

    CREATE TABLE IF NOT EXISTS calendars (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL DEFAULT 'legacy-local',
      name TEXT NOT NULL,
      color TEXT NOT NULL,
      type TEXT NOT NULL DEFAULT 'personal',
      is_visible INTEGER NOT NULL DEFAULT 1,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS events (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL DEFAULT 'legacy-local',
      calendar_id TEXT NOT NULL REFERENCES calendars(id) ON DELETE CASCADE,
      title TEXT NOT NULL,
      description TEXT,
      start_time TEXT NOT NULL,
      end_time TEXT NOT NULL,
      all_day INTEGER NOT NULL DEFAULT 0,
      status TEXT NOT NULL DEFAULT 'scheduled',
      source_module TEXT NOT NULL DEFAULT 'calendar',
      metadata_json TEXT,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS settings (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL DEFAULT 'legacy-local',
      key TEXT NOT NULL,
      value TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS exam_plans (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL DEFAULT 'legacy-local',
      subject TEXT NOT NULL,
      exam_date TEXT NOT NULL,
      prep_start_date TEXT NOT NULL,
      syllabus_end_date TEXT NOT NULL DEFAULT '',
      daily_hours REAL NOT NULL,
      syllabus_text TEXT NOT NULL,
      pyqs_text TEXT NOT NULL DEFAULT '',
      study_source_type TEXT NOT NULL DEFAULT 'text',
      study_source_text TEXT NOT NULL DEFAULT '',
      exam_timetable_text TEXT NOT NULL DEFAULT '',
      generated_by TEXT NOT NULL DEFAULT 'local-fallback',
      is_registered_to_calendar INTEGER NOT NULL DEFAULT 0,
      planned_blocks_json TEXT NOT NULL DEFAULT '[]',
      status TEXT NOT NULL DEFAULT 'active',
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS exam_topics (
      id TEXT PRIMARY KEY,
      plan_id TEXT NOT NULL REFERENCES exam_plans(id) ON DELETE CASCADE,
      title TEXT NOT NULL,
      weight INTEGER NOT NULL DEFAULT 3,
      estimated_hours REAL NOT NULL DEFAULT 2,
      status TEXT NOT NULL DEFAULT 'pending',
      order_index INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS habits (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL DEFAULT 'legacy-local',
      name TEXT NOT NULL,
      type TEXT NOT NULL DEFAULT 'custom',
      target_count INTEGER NOT NULL DEFAULT 1,
      current_count INTEGER NOT NULL DEFAULT 0,
      streak INTEGER NOT NULL DEFAULT 0,
      goal_total_questions INTEGER NOT NULL DEFAULT 0,
      goal_days INTEGER NOT NULL DEFAULT 0,
      goal_solved_total INTEGER NOT NULL DEFAULT 0,
      last_verified_date TEXT NOT NULL DEFAULT '',
      last_status TEXT NOT NULL DEFAULT 'pending',
      last_details TEXT NOT NULL DEFAULT '',
      warning_time TEXT NOT NULL DEFAULT '22:00',
      alarm_enabled INTEGER NOT NULL DEFAULT 1,
      history_json TEXT NOT NULL DEFAULT '{}',
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS applications (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL DEFAULT 'legacy-local',
      company TEXT NOT NULL,
      role TEXT NOT NULL,
      location TEXT NOT NULL DEFAULT 'Remote',
      stage TEXT NOT NULL DEFAULT 'saved',
      oa_deadline TEXT,
      interview_time TEXT,
      job_url TEXT NOT NULL DEFAULT '',
      notes TEXT NOT NULL DEFAULT '',
      calendar_event_id TEXT,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS scraped_jobs (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL DEFAULT 'legacy-local',
      company TEXT NOT NULL,
      role TEXT NOT NULL,
      location TEXT NOT NULL DEFAULT 'Remote',
      source TEXT NOT NULL DEFAULT 'public-feed',
      url TEXT NOT NULL,
      match_score INTEGER NOT NULL DEFAULT 85,
      is_fresher_friendly INTEGER NOT NULL DEFAULT 1,
      tags TEXT NOT NULL DEFAULT '',
      saved_to_crm INTEGER NOT NULL DEFAULT 0,
      scheduled_apply INTEGER NOT NULL DEFAULT 0,
      posted_at TEXT NOT NULL DEFAULT '',
      scraped_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS ai_conversations (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL DEFAULT 'legacy-local',
      title TEXT NOT NULL DEFAULT 'New Conversation',
      summary TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS ai_messages (
      id TEXT PRIMARY KEY,
      conversation_id TEXT NOT NULL REFERENCES ai_conversations(id) ON DELETE CASCADE,
      user_id TEXT NOT NULL DEFAULT 'legacy-local',
      role TEXT NOT NULL,
      content TEXT NOT NULL,
      cards_json TEXT NOT NULL DEFAULT '[]',
      pending_action_json TEXT NOT NULL DEFAULT '',
      tool_calls_json TEXT NOT NULL DEFAULT '[]',
      created_at TEXT NOT NULL
    );

    CREATE INDEX IF NOT EXISTS idx_ai_conv_user_id ON ai_conversations(user_id);
    CREATE INDEX IF NOT EXISTS idx_ai_msg_conv_id ON ai_messages(conversation_id);

    CREATE TABLE IF NOT EXISTS bulk_schedule_plans (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL DEFAULT 'legacy-local',
      conversation_id TEXT NOT NULL DEFAULT '',
      status TEXT NOT NULL DEFAULT 'pending',
      batch_size INTEGER NOT NULL DEFAULT 15,
      total_events INTEGER NOT NULL DEFAULT 0,
      completed_count INTEGER NOT NULL DEFAULT 0,
      failed_count INTEGER NOT NULL DEFAULT 0,
      items_json TEXT NOT NULL DEFAULT '[]',
      created_calendar_ids_json TEXT NOT NULL DEFAULT '[]',
      undone INTEGER NOT NULL DEFAULT 0,
      error TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_bulk_schedule_plans_user_id ON bulk_schedule_plans(user_id);

    CREATE TABLE IF NOT EXISTS job_scans (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL DEFAULT 'legacy-local',
      mode TEXT NOT NULL DEFAULT 'quick',
      status TEXT NOT NULL DEFAULT 'running',
      stats_json TEXT NOT NULL DEFAULT '{}',
      started_at TEXT NOT NULL,
      finished_at TEXT NOT NULL DEFAULT ''
    );

    CREATE TABLE IF NOT EXISTS ats_boards (
      id TEXT PRIMARY KEY,
      provider TEXT NOT NULL,
      slug TEXT NOT NULL,
      company TEXT NOT NULL,
      url TEXT NOT NULL,
      active INTEGER NOT NULL DEFAULT 1,
      last_synced_at TEXT NOT NULL DEFAULT '',
      last_status TEXT NOT NULL DEFAULT 'pending'
    );

    CREATE INDEX IF NOT EXISTS idx_job_scans_user_id ON job_scans(user_id);
`;

async function initTursoDatabase(): Promise<void> {
  if (!libsqlClient) return;
  await libsqlClient.executeMultiple(`
    PRAGMA foreign_keys = ON;
    ${SQLITE_SCHEMA_SQL}
    CREATE UNIQUE INDEX IF NOT EXISTS idx_settings_user_key ON settings(user_id, key);
    CREATE INDEX IF NOT EXISTS idx_calendars_user_id ON calendars(user_id);
    CREATE INDEX IF NOT EXISTS idx_events_user_id ON events(user_id);
    CREATE INDEX IF NOT EXISTS idx_exam_plans_user_id ON exam_plans(user_id);
    CREATE INDEX IF NOT EXISTS idx_habits_user_id ON habits(user_id);
    CREATE INDEX IF NOT EXISTS idx_applications_user_id ON applications(user_id);
    CREATE INDEX IF NOT EXISTS idx_scraped_jobs_user_id ON scraped_jobs(user_id);
  `);

  const ensureTursoColumns = async (
    table: string,
    migrations: Array<[string, string]>
  ) => {
    const res = await libsqlClient!.execute(`PRAGMA table_info(${table})`);
    const existing = new Set(res.rows.map((r) => String(r.name)));
    for (const [col, def] of migrations) {
      if (!existing.has(col)) {
        await libsqlClient!.execute(`ALTER TABLE ${table} ADD COLUMN ${col} ${def}`);
      }
    }
  };

  await ensureTursoColumns('users', [
    ['role', `TEXT NOT NULL DEFAULT 'user'`],
    ['email_verified', 'INTEGER NOT NULL DEFAULT 0'],
    ['email_verified_at', `TEXT NOT NULL DEFAULT ''`],
  ]);

  await ensureTursoColumns('habits', [
    ['goal_total_questions', 'INTEGER NOT NULL DEFAULT 0'],
    ['goal_days', 'INTEGER NOT NULL DEFAULT 0'],
    ['goal_solved_total', 'INTEGER NOT NULL DEFAULT 0'],
    ['history_json', `TEXT NOT NULL DEFAULT '{}'`],
  ]);

  await ensureTursoColumns('exam_plans', [
    ['pyqs_text', `TEXT NOT NULL DEFAULT ''`],
    ['syllabus_end_date', `TEXT NOT NULL DEFAULT ''`],
    ['study_source_type', `TEXT NOT NULL DEFAULT 'text'`],
    ['study_source_text', `TEXT NOT NULL DEFAULT ''`],
    ['exam_timetable_text', `TEXT NOT NULL DEFAULT ''`],
    ['is_registered_to_calendar', 'INTEGER NOT NULL DEFAULT 0'],
  ]);

  await ensureTursoColumns('scraped_jobs', [
    ['posted_at', `TEXT NOT NULL DEFAULT ''`],
    ['source_job_id', `TEXT NOT NULL DEFAULT ''`],
    ['canonical_url', `TEXT NOT NULL DEFAULT ''`],
    ['apply_url', `TEXT NOT NULL DEFAULT ''`],
    ['additional_sources_json', `TEXT NOT NULL DEFAULT '[]'`],
    ['description', `TEXT NOT NULL DEFAULT ''`],
    ['required_skills_json', `TEXT NOT NULL DEFAULT '[]'`],
    ['preferred_skills_json', `TEXT NOT NULL DEFAULT '[]'`],
    ['experience_level', `TEXT NOT NULL DEFAULT 'unknown'`],
    ['employment_type', `TEXT NOT NULL DEFAULT 'unknown'`],
    ['work_mode', `TEXT NOT NULL DEFAULT 'unknown'`],
    ['country', `TEXT NOT NULL DEFAULT 'unknown'`],
    ['remote_eligibility', `TEXT NOT NULL DEFAULT 'unknown'`],
    ['salary', `TEXT NOT NULL DEFAULT ''`],
    ['eligibility_status', `TEXT NOT NULL DEFAULT 'eligibility_unverified'`],
    ['match_explanation_json', `TEXT NOT NULL DEFAULT '{}'`],
    ['is_active', 'INTEGER NOT NULL DEFAULT 1'],
    ['hidden_by_user', 'INTEGER NOT NULL DEFAULT 0'],
    ['first_seen_at', `TEXT NOT NULL DEFAULT ''`],
    ['last_seen_at', `TEXT NOT NULL DEFAULT ''`],
    ['last_verified_at', `TEXT NOT NULL DEFAULT ''`],
  ]);

  await ensureTursoColumns('push_tokens', [
    ['app_version', `TEXT NOT NULL DEFAULT ''`],
  ]);

  await ensureTursoColumns('events', [
    ['idempotency_key', `TEXT NOT NULL DEFAULT ''`],
  ]);

  await libsqlClient.executeMultiple(`
    CREATE INDEX IF NOT EXISTS idx_job_scans_user_id ON job_scans(user_id);
    CREATE INDEX IF NOT EXISTS idx_scraped_jobs_canonical ON scraped_jobs(user_id, canonical_url);
    CREATE UNIQUE INDEX IF NOT EXISTS idx_scraped_jobs_user_canonical_unique ON scraped_jobs(user_id, canonical_url) WHERE canonical_url <> '';
    CREATE UNIQUE INDEX IF NOT EXISTS idx_events_user_idempotency
      ON events(user_id, idempotency_key) WHERE idempotency_key <> '';

    CREATE TABLE IF NOT EXISTS bulk_schedule_plans (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL DEFAULT 'legacy-local',
      conversation_id TEXT NOT NULL DEFAULT '',
      status TEXT NOT NULL DEFAULT 'pending',
      batch_size INTEGER NOT NULL DEFAULT 15,
      total_events INTEGER NOT NULL DEFAULT 0,
      completed_count INTEGER NOT NULL DEFAULT 0,
      failed_count INTEGER NOT NULL DEFAULT 0,
      items_json TEXT NOT NULL DEFAULT '[]',
      created_calendar_ids_json TEXT NOT NULL DEFAULT '[]',
      undone BOOLEAN NOT NULL DEFAULT false,
      error TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_bulk_schedule_plans_user_id ON bulk_schedule_plans(user_id);

    CREATE TABLE IF NOT EXISTS push_tokens (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL DEFAULT 'legacy-local',
      token TEXT NOT NULL,
      platform TEXT NOT NULL DEFAULT 'android',
      device_name TEXT NOT NULL DEFAULT 'Android Device',
      app_version TEXT NOT NULL DEFAULT '',
      active INTEGER NOT NULL DEFAULT 1,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );
    CREATE UNIQUE INDEX IF NOT EXISTS idx_push_tokens_user_token ON push_tokens(user_id, token);

    CREATE TABLE IF NOT EXISTS notification_inbox (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL DEFAULT 'legacy-local',
      category TEXT NOT NULL,
      channel_id TEXT NOT NULL DEFAULT 'system',
      title TEXT NOT NULL,
      body TEXT NOT NULL,
      deep_link_module TEXT NOT NULL DEFAULT 'calendar',
      deep_link_id TEXT NOT NULL DEFAULT '',
      dedupe_key TEXT NOT NULL DEFAULT '',
      is_read INTEGER NOT NULL DEFAULT 0,
      delivery_status TEXT NOT NULL DEFAULT 'local_only',
      error_message TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL,
      read_at TEXT NOT NULL DEFAULT ''
    );
    CREATE INDEX IF NOT EXISTS idx_notif_user_created ON notification_inbox(user_id, created_at);
    CREATE UNIQUE INDEX IF NOT EXISTS idx_notif_user_dedupe ON notification_inbox(user_id, dedupe_key) WHERE dedupe_key <> '';
  `);
}

function initSqliteDatabase(): void {
  if (!sqlite) return;
  sqlite.exec(SQLITE_SCHEMA_SQL);

  const cols = sqlite
    .prepare(`PRAGMA table_info(exam_plans)`)
    .all() as { name: string }[];
  if (!cols.some((c) => c.name === 'pyqs_text')) {
    sqlite.exec(`ALTER TABLE exam_plans ADD COLUMN pyqs_text TEXT NOT NULL DEFAULT ''`);
  }
  if (!cols.some((c) => c.name === 'syllabus_end_date')) {
    sqlite.exec(
      `ALTER TABLE exam_plans ADD COLUMN syllabus_end_date TEXT NOT NULL DEFAULT ''`
    );
  }
  if (!cols.some((c) => c.name === 'study_source_type')) {
    sqlite.exec(
      `ALTER TABLE exam_plans ADD COLUMN study_source_type TEXT NOT NULL DEFAULT 'text'`
    );
  }
  if (!cols.some((c) => c.name === 'study_source_text')) {
    sqlite.exec(
      `ALTER TABLE exam_plans ADD COLUMN study_source_text TEXT NOT NULL DEFAULT ''`
    );
  }
  if (!cols.some((c) => c.name === 'exam_timetable_text')) {
    sqlite.exec(
      `ALTER TABLE exam_plans ADD COLUMN exam_timetable_text TEXT NOT NULL DEFAULT ''`
    );
  }
  if (!cols.some((c) => c.name === 'is_registered_to_calendar')) {
    sqlite.exec(
      `ALTER TABLE exam_plans ADD COLUMN is_registered_to_calendar INTEGER NOT NULL DEFAULT 0`
    );
  }

  const habitCols = sqlite
    .prepare(`PRAGMA table_info(habits)`)
    .all() as { name: string }[];
  if (!habitCols.some((c) => c.name === 'goal_total_questions')) {
    sqlite.exec(`ALTER TABLE habits ADD COLUMN goal_total_questions INTEGER NOT NULL DEFAULT 0`);
  }
  if (!habitCols.some((c) => c.name === 'goal_days')) {
    sqlite.exec(`ALTER TABLE habits ADD COLUMN goal_days INTEGER NOT NULL DEFAULT 0`);
  }
  if (!habitCols.some((c) => c.name === 'goal_solved_total')) {
    sqlite.exec(`ALTER TABLE habits ADD COLUMN goal_solved_total INTEGER NOT NULL DEFAULT 0`);
  }
  if (!habitCols.some((c) => c.name === 'history_json')) {
    sqlite.exec(`ALTER TABLE habits ADD COLUMN history_json TEXT NOT NULL DEFAULT '{}'`);
  }

  const jobCols = sqlite
    .prepare(`PRAGMA table_info(scraped_jobs)`)
    .all() as { name: string }[];
  const jobMigrations: Array<[string, string]> = [
    ['posted_at', `TEXT NOT NULL DEFAULT ''`],
    ['source_job_id', `TEXT NOT NULL DEFAULT ''`],
    ['canonical_url', `TEXT NOT NULL DEFAULT ''`],
    ['apply_url', `TEXT NOT NULL DEFAULT ''`],
    ['additional_sources_json', `TEXT NOT NULL DEFAULT '[]'`],
    ['description', `TEXT NOT NULL DEFAULT ''`],
    ['required_skills_json', `TEXT NOT NULL DEFAULT '[]'`],
    ['preferred_skills_json', `TEXT NOT NULL DEFAULT '[]'`],
    ['experience_level', `TEXT NOT NULL DEFAULT 'unknown'`],
    ['employment_type', `TEXT NOT NULL DEFAULT 'unknown'`],
    ['work_mode', `TEXT NOT NULL DEFAULT 'unknown'`],
    ['country', `TEXT NOT NULL DEFAULT 'unknown'`],
    ['remote_eligibility', `TEXT NOT NULL DEFAULT 'unknown'`],
    ['salary', `TEXT NOT NULL DEFAULT ''`],
    ['eligibility_status', `TEXT NOT NULL DEFAULT 'eligibility_unverified'`],
    ['match_explanation_json', `TEXT NOT NULL DEFAULT '{}'`],
    ['is_active', `INTEGER NOT NULL DEFAULT 1`],
    ['hidden_by_user', `INTEGER NOT NULL DEFAULT 0`],
    ['first_seen_at', `TEXT NOT NULL DEFAULT ''`],
    ['last_seen_at', `TEXT NOT NULL DEFAULT ''`],
    ['last_verified_at', `TEXT NOT NULL DEFAULT ''`],
  ];
  for (const [col, def] of jobMigrations) {
    if (!jobCols.some((c) => c.name === col)) {
      sqlite.exec(`ALTER TABLE scraped_jobs ADD COLUMN ${col} ${def}`);
    }
  }

  const eventCols = sqlite.prepare(`PRAGMA table_info(events)`).all() as { name: string }[];
  if (!eventCols.some((c) => c.name === 'idempotency_key')) {
    sqlite.exec(`ALTER TABLE events ADD COLUMN idempotency_key TEXT NOT NULL DEFAULT ''`);
  }
  sqlite.exec(
    `CREATE UNIQUE INDEX IF NOT EXISTS idx_events_user_idempotency ON events(user_id, idempotency_key) WHERE idempotency_key <> ''`,
  );

  try {
    sqlite.exec(`
      DELETE FROM scraped_jobs
      WHERE canonical_url <> ''
        AND rowid NOT IN (
          SELECT MIN(rowid)
          FROM scraped_jobs
          WHERE canonical_url <> ''
          GROUP BY user_id, canonical_url
        )
    `);
    sqlite.exec(
      `CREATE UNIQUE INDEX IF NOT EXISTS idx_scraped_jobs_user_canonical_unique ON scraped_jobs(user_id, canonical_url) WHERE canonical_url <> ''`
    );
  } catch {
    // ignore if table migration is not yet complete
  }

  const settingsCols = sqlite
    .prepare(`PRAGMA table_info(settings)`)
    .all() as { name: string }[];
  if (!settingsCols.some((c) => c.name === 'user_id')) {
    sqlite.exec(`
      CREATE TABLE settings_v2 (
        id TEXT PRIMARY KEY,
        user_id TEXT NOT NULL DEFAULT 'legacy-local',
        key TEXT NOT NULL,
        value TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );
      INSERT INTO settings_v2 (id, user_id, key, value, updated_at)
      SELECT 'legacy-local:' || key, 'legacy-local', key, value, updated_at FROM settings;
      DROP TABLE settings;
      ALTER TABLE settings_v2 RENAME TO settings;
    `);
  }
  sqlite.exec(
    `CREATE UNIQUE INDEX IF NOT EXISTS idx_settings_user_key ON settings(user_id, key)`
  );

  for (const tbl of [
    'calendars',
    'events',
    'exam_plans',
    'habits',
    'applications',
    'scraped_jobs',
  ]) {
    const tCols = sqlite.prepare(`PRAGMA table_info(${tbl})`).all() as { name: string }[];
    if (!tCols.some((c) => c.name === 'user_id')) {
      sqlite.exec(`ALTER TABLE ${tbl} ADD COLUMN user_id TEXT NOT NULL DEFAULT 'legacy-local'`);
    }
    sqlite.exec(`CREATE INDEX IF NOT EXISTS idx_${tbl}_user_id ON ${tbl}(user_id)`);
  }

  try {
    sqlite.exec(`
      CREATE TABLE IF NOT EXISTS push_tokens (
        id TEXT PRIMARY KEY,
        user_id TEXT NOT NULL DEFAULT 'legacy-local',
        token TEXT NOT NULL,
        platform TEXT NOT NULL DEFAULT 'android',
        device_name TEXT NOT NULL DEFAULT 'Android Device',
        app_version TEXT NOT NULL DEFAULT '',
        active INTEGER NOT NULL DEFAULT 1,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );
      CREATE UNIQUE INDEX IF NOT EXISTS idx_push_tokens_user_token ON push_tokens(user_id, token);

      CREATE TABLE IF NOT EXISTS notification_inbox (
        id TEXT PRIMARY KEY,
        user_id TEXT NOT NULL DEFAULT 'legacy-local',
        category TEXT NOT NULL,
        channel_id TEXT NOT NULL DEFAULT 'system',
        title TEXT NOT NULL,
        body TEXT NOT NULL,
        deep_link_module TEXT NOT NULL DEFAULT 'calendar',
        deep_link_id TEXT NOT NULL DEFAULT '',
        dedupe_key TEXT NOT NULL DEFAULT '',
        is_read INTEGER NOT NULL DEFAULT 0,
        delivery_status TEXT NOT NULL DEFAULT 'local_only',
        error_message TEXT NOT NULL DEFAULT '',
        created_at TEXT NOT NULL,
        read_at TEXT NOT NULL DEFAULT ''
      );
      CREATE INDEX IF NOT EXISTS idx_notif_user_created ON notification_inbox(user_id, created_at);
      CREATE UNIQUE INDEX IF NOT EXISTS idx_notif_user_dedupe ON notification_inbox(user_id, dedupe_key) WHERE dedupe_key <> '';
    `);
  } catch {
    // ignore
  }

  const userCols = sqlite.prepare(`PRAGMA table_info(users)`).all() as { name: string }[];
  if (!userCols.some((c) => c.name === 'role')) {
    sqlite.exec(`ALTER TABLE users ADD COLUMN role TEXT NOT NULL DEFAULT 'user'`);
  }
  if (!userCols.some((c) => c.name === 'email_verified')) {
    sqlite.exec(`ALTER TABLE users ADD COLUMN email_verified INTEGER NOT NULL DEFAULT 0`);
  }
  if (!userCols.some((c) => c.name === 'email_verified_at')) {
    sqlite.exec(`ALTER TABLE users ADD COLUMN email_verified_at TEXT NOT NULL DEFAULT ''`);
  }

  try {
    const pushCols = sqlite.prepare(`PRAGMA table_info(push_tokens)`).all() as { name: string }[];
    if (!pushCols.some((c) => c.name === 'app_version')) {
      sqlite.exec(`ALTER TABLE push_tokens ADD COLUMN app_version TEXT NOT NULL DEFAULT ''`);
    }
  } catch {
    // ignore
  }
}

export async function initDatabase(): Promise<void> {
  if (isTurso) {
    await initTursoDatabase();
  } else if (isPostgres) {
    await initPostgresDatabase();
  } else {
    initSqliteDatabase();
  }

  const [adminCountRow] = await db
    .select({ value: count() })
    .from(users)
    .where(eq(users.role, 'admin'));

  if ((adminCountRow?.value ?? 0) === 0) {
    const [firstUser] = await db
      .select({ id: users.id })
      .from(users)
      .orderBy(asc(users.createdAt))
      .limit(1);
    if (firstUser) {
      await db.update(users).set({ role: 'admin' }).where(eq(users.id, firstUser.id));
    }
  }

  await seedDefaultsIfEmpty();

  // Recover any bulk schedule plans interrupted by a server restart
  try {
    const { bulkSchedulePlans } = await import('./schema.js');
    const interrupted = await db
      .select()
      .from(bulkSchedulePlans)
      .where(eq(bulkSchedulePlans.status, 'running'));
    const now = new Date().toISOString();
    for (const plan of interrupted) {
      let items: Array<{ status: string }> = [];
      try {
        items = JSON.parse(plan.itemsJson || '[]');
      } catch {
        items = [];
      }
      const fixedItems = items.map((i) =>
        i.status === 'processing' ? { ...i, status: 'pending' } : i,
      );
      const completedCount = fixedItems.filter((i) => i.status === 'completed').length;
      await db
        .update(bulkSchedulePlans)
        .set({
          status: completedCount > 0 ? 'partial' : 'pending',
          itemsJson: JSON.stringify(fixedItems),
          error: 'Interrupted by server restart; ready to resume.',
          updatedAt: now,
        })
        .where(eq(bulkSchedulePlans.id, plan.id));
    }
  } catch {
    // ignore during initial boot
  }
}

function getMondayOfWeek(base: Date): Date {
  const d = new Date(base);
  const day = d.getDay(); // 0=Sun, 1=Mon
  const diff = day === 0 ? -6 : 1 - day;
  d.setDate(d.getDate() + diff);
  d.setHours(0, 0, 0, 0);
  return d;
}

function atDayHour(monday: Date, dayOffset: number, hour: number, minute = 0): string {
  const d = new Date(monday);
  d.setDate(monday.getDate() + dayOffset);
  d.setHours(hour, minute, 0, 0);
  return d.toISOString();
}

async function seedDefaultsIfEmpty(): Promise<void> {
  const now = new Date().toISOString();
  const [existingCals] = await db.select({ value: count() }).from(calendars);

  if ((existingCals?.value ?? 0) === 0) {
    const defaultCalendars = [
      { id: 'cal-exam', name: 'Exam Study & Revision', color: '#3b82f6', type: 'exam' },
      { id: 'cal-habit', name: 'LeetCode & GitHub Habits', color: '#10b981', type: 'habit' },
      { id: 'cal-internship', name: 'Internship Deadlines & OAs', color: '#6366f1', type: 'internship' },
      { id: 'cal-scraper', name: 'Job Scraper Recommendations', color: '#f59e0b', type: 'scraper' },
      { id: 'cal-personal', name: 'Personal & Tasks', color: '#64748b', type: 'personal' },
    ];

    for (const c of defaultCalendars) {
      await db
        .insert(calendars)
        .values({
          id: c.id,
          userId: 'legacy-local',
          name: c.name,
          color: c.color,
          type: c.type,
          isVisible: true,
          createdAt: now,
        })
        .onConflictDoNothing();
    }

    const monday = getMondayOfWeek(new Date());
    const sampleEvents = [
      {
        id: 'evt-1',
        calendarId: 'cal-exam',
        title: 'Study Block: OS Process Scheduling',
        description: 'AI Syllabus Planner - 52% covered',
        startTime: atDayHour(monday, 0, 9, 0),
        endTime: atDayHour(monday, 0, 11, 0),
        sourceModule: 'exam_planner',
      },
      {
        id: 'evt-2',
        calendarId: 'cal-habit',
        title: 'LeetCode: 2 Medium Trees',
        description: 'Daily coding habit target',
        startTime: atDayHour(monday, 0, 14, 0),
        endTime: atDayHour(monday, 0, 15, 30),
        sourceModule: 'habit_alarm',
      },
      {
        id: 'evt-3',
        calendarId: 'cal-internship',
        title: 'OA: Databricks SDE Intern (CRM Deadline)',
        description: '90-minute HackerRank assessment',
        startTime: atDayHour(monday, 0, 16, 0),
        endTime: atDayHour(monday, 0, 17, 0),
        sourceModule: 'crm',
      },
      {
        id: 'evt-4',
        calendarId: 'cal-exam',
        title: 'Revision: Spaced Repetition - OS Memory Mgmt',
        description: 'Active recall + past paper questions',
        startTime: atDayHour(monday, 1, 8, 0),
        endTime: atDayHour(monday, 1, 10, 0),
        sourceModule: 'exam_planner',
      },
      {
        id: 'evt-5',
        calendarId: 'cal-scraper',
        title: 'Scraper: Apply to Vercel SDE Intern',
        description: '1-click apply block from matched feed',
        startTime: atDayHour(monday, 1, 11, 30),
        endTime: atDayHour(monday, 1, 12, 30),
        sourceModule: 'scraper',
      },
      {
        id: 'evt-6',
        calendarId: 'cal-habit',
        title: 'GitHub Project Commit: Auth Service',
        description: 'Maintain daily commit streak',
        startTime: atDayHour(monday, 1, 14, 0),
        endTime: atDayHour(monday, 1, 16, 0),
        sourceModule: 'habit_alarm',
      },
      {
        id: 'evt-7',
        calendarId: 'cal-internship',
        title: 'Interview: Stripe SDE Intern (Round 1)',
        description: 'Technical pair programming',
        startTime: atDayHour(monday, 2, 13, 0),
        endTime: atDayHour(monday, 2, 14, 30),
        sourceModule: 'crm',
      },
      {
        id: 'evt-8',
        calendarId: 'cal-exam',
        title: 'OS Revision: Virtual Memory (Spaced Repetition)',
        description: 'Page replacement & TLB review',
        startTime: atDayHour(monday, 3, 9, 0),
        endTime: atDayHour(monday, 3, 11, 30),
        sourceModule: 'exam_planner',
      },
      {
        id: 'evt-9',
        calendarId: 'cal-habit',
        title: 'LeetCode Weekly Mock',
        description: 'Timed 90-min contest simulation',
        startTime: atDayHour(monday, 4, 15, 0),
        endTime: atDayHour(monday, 4, 16, 30),
        sourceModule: 'habit_alarm',
      },
      {
        id: 'evt-10',
        calendarId: 'cal-personal',
        title: 'Weekend Review & Catch-up Buffer',
        description: 'Auto-rebalance buffer for missed tasks',
        startTime: atDayHour(monday, 5, 7, 30),
        endTime: atDayHour(monday, 5, 9, 30),
        sourceModule: 'calendar',
      },
    ];

    for (const e of sampleEvents) {
      await db
        .insert(events)
        .values({
          id: e.id,
          userId: 'legacy-local',
          calendarId: e.calendarId,
          title: e.title,
          description: e.description,
          startTime: e.startTime,
          endTime: e.endTime,
          allDay: false,
          status: 'scheduled',
          sourceModule: e.sourceModule,
          createdAt: now,
          updatedAt: now,
        })
        .onConflictDoNothing();
    }
  }

  const [existingSettings] = await db.select({ value: count() }).from(settings);
  if ((existingSettings?.value ?? 0) === 0) {
    const defaults: Record<string, string> = {
      theme: 'dark',
      accentColor: 'indigo',
      userName: 'Aditya',
      userInitials: 'AR',
      geminiApiKey:
        process.env.GEMINI_API_KEY && process.env.GEMINI_API_KEY !== 'your_gemini_api_key_here'
          ? process.env.GEMINI_API_KEY
          : '',
      geminiModel: process.env.GEMINI_MODEL || 'gemini-3.5-flash-lite',
      leetcodeUsername: process.env.LEETCODE_USERNAME || '',
      githubUsername: process.env.GITHUB_USERNAME || '',
      habitWarningTime: process.env.HABIT_WARNING_TIME || '22:00',
    };
    for (const [k, v] of Object.entries(defaults)) {
      await db
        .insert(settings)
        .values({
          id: `legacy-local:${k}`,
          userId: 'legacy-local',
          key: k,
          value: v,
          updatedAt: now,
        })
        .onConflictDoNothing();
    }
  }

  const [existingHabits] = await db.select({ value: count() }).from(habits);
  if ((existingHabits?.value ?? 0) === 0) {
    await db
      .insert(habits)
      .values([
        {
          id: 'habit-leetcode',
          userId: 'legacy-local',
          name: 'LeetCode Daily Accepted',
          type: 'leetcode',
          targetCount: 1,
          currentCount: 0,
          streak: 0,
          lastVerifiedDate: '',
          lastStatus: 'pending',
          lastDetails: 'Set your LeetCode username in Settings to verify daily submissions',
          warningTime: '22:00',
          alarmEnabled: true,
          updatedAt: now,
        },
        {
          id: 'habit-github',
          userId: 'legacy-local',
          name: 'GitHub Daily Commits',
          type: 'github',
          targetCount: 1,
          currentCount: 0,
          streak: 0,
          lastVerifiedDate: '',
          lastStatus: 'pending',
          lastDetails: 'Set your GitHub username in Settings to verify daily commits',
          warningTime: '22:00',
          alarmEnabled: true,
          updatedAt: now,
        },
      ])
      .onConflictDoNothing();
  }

  const [existingApps] = await db.select({ value: count() }).from(applications);
  if ((existingApps?.value ?? 0) === 0) {
    await db
      .insert(applications)
      .values([
        {
          id: 'app-stripe',
          userId: 'legacy-local',
          company: 'Stripe',
          role: 'SDE Intern (Backend)',
          location: 'Remote / SF',
          stage: 'interview',
          oaDeadline: null,
          interviewTime: null,
          jobUrl: 'https://stripe.com/jobs',
          notes: 'Round 1 technical pair programming',
          calendarEventId: null,
          createdAt: now,
          updatedAt: now,
        },
        {
          id: 'app-databricks',
          userId: 'legacy-local',
          company: 'Databricks',
          role: 'Software Engineer Intern',
          location: 'Mountain View / Remote',
          stage: 'oa_test',
          oaDeadline: null,
          interviewTime: null,
          jobUrl: 'https://databricks.com/company/careers',
          notes: '90-min HackerRank OA',
          calendarEventId: null,
          createdAt: now,
          updatedAt: now,
        },
        {
          id: 'app-vercel',
          userId: 'legacy-local',
          company: 'Vercel',
          role: 'Frontend / Fullstack Intern',
          location: 'Remote',
          stage: 'applied',
          oaDeadline: null,
          interviewTime: null,
          jobUrl: 'https://vercel.com/careers',
          notes: 'Applied via careers portal',
          calendarEventId: null,
          createdAt: now,
          updatedAt: now,
        },
      ])
      .onConflictDoNothing();
  }

  const [existingJobs] = await db.select({ value: count() }).from(scrapedJobs);
  if ((existingJobs?.value ?? 0) === 0) {
    await db
      .insert(scrapedJobs)
      .values([
        {
          id: 'job-retool',
          userId: 'legacy-local',
          company: 'Retool',
          role: 'SDE Intern',
          location: 'Remote / SF',
          source: 'curated-feed',
          url: 'https://retool.com/careers',
          matchScore: 94,
          isFresherFriendly: true,
          tags: 'TypeScript, React, Intern',
          savedToCrm: false,
          scheduledApply: false,
          scrapedAt: now,
        },
        {
          id: 'job-vercel',
          userId: 'legacy-local',
          company: 'Vercel',
          role: 'Backend Intern',
          location: 'NYC / Remote',
          source: 'curated-feed',
          url: 'https://vercel.com/careers',
          matchScore: 91,
          isFresherFriendly: true,
          tags: 'Node.js, Next.js, Intern',
          savedToCrm: false,
          scheduledApply: false,
          scrapedAt: now,
        },
        {
          id: 'job-linear',
          userId: 'legacy-local',
          company: 'Linear',
          role: 'Product Engineering Intern / New Grad',
          location: 'Remote',
          source: 'curated-feed',
          url: 'https://linear.app/careers',
          matchScore: 89,
          isFresherFriendly: true,
          tags: 'TypeScript, New Grad',
          savedToCrm: false,
          scheduledApply: false,
          scrapedAt: now,
        },
      ])
      .onConflictDoNothing();
  }
}

export async function seedUserWorkspace(
  userId: string,
  name: string,
  initials: string,
  claimLegacy: boolean
): Promise<void> {
  const now = new Date().toISOString();

  if (claimLegacy) {
    await Promise.all([
      db.update(calendars).set({ userId }).where(eq(calendars.userId, 'legacy-local')),
      db.update(events).set({ userId }).where(eq(events.userId, 'legacy-local')),
      db.update(examPlans).set({ userId }).where(eq(examPlans.userId, 'legacy-local')),
      db.update(habits).set({ userId }).where(eq(habits.userId, 'legacy-local')),
      db.update(applications).set({ userId }).where(eq(applications.userId, 'legacy-local')),
      db.update(scrapedJobs).set({ userId }).where(eq(scrapedJobs.userId, 'legacy-local')),
    ]);

    const legacySettings = await db
      .select()
      .from(settings)
      .where(eq(settings.userId, 'legacy-local'));
    for (const s of legacySettings) {
      await db.delete(settings).where(eq(settings.id, s.id));
      await db
        .insert(settings)
        .values({
          id: `${userId}:${s.key}`,
          userId,
          key: s.key,
          value: s.value,
          updatedAt: s.updatedAt,
        })
        .onConflictDoUpdate({
          target: settings.id,
          set: { value: s.value, updatedAt: s.updatedAt },
        });
    }

    await db
      .insert(settings)
      .values({ id: `${userId}:userName`, userId, key: 'userName', value: name, updatedAt: now })
      .onConflictDoUpdate({
        target: settings.id,
        set: { value: name, updatedAt: now },
      });
    await db
      .insert(settings)
      .values({
        id: `${userId}:userInitials`,
        userId,
        key: 'userInitials',
        value: initials,
        updatedAt: now,
      })
      .onConflictDoUpdate({
        target: settings.id,
        set: { value: initials, updatedAt: now },
      });
    return;
  }

  const defaultCalendars = [
    { id: `cal-${userId}-exam`, name: 'Exam Study & Revision', color: '#3b82f6', type: 'exam' },
    { id: `cal-${userId}-habit`, name: 'LeetCode & GitHub Habits', color: '#10b981', type: 'habit' },
    { id: `cal-${userId}-internship`, name: 'Internship Deadlines & OAs', color: '#6366f1', type: 'internship' },
    { id: `cal-${userId}-scraper`, name: 'Job Scraper Recommendations', color: '#f59e0b', type: 'scraper' },
    { id: `cal-${userId}-personal`, name: 'Personal & Tasks', color: '#64748b', type: 'personal' },
  ];
  for (const c of defaultCalendars) {
    await db
      .insert(calendars)
      .values({
        id: c.id,
        userId,
        name: c.name,
        color: c.color,
        type: c.type,
        isVisible: true,
        createdAt: now,
      })
      .onConflictDoNothing();
  }

  await db
    .insert(habits)
    .values([
      {
        id: `habit-${userId}-leetcode`,
        userId,
        name: 'LeetCode Daily Accepted',
        type: 'leetcode',
        targetCount: 1,
        currentCount: 0,
        streak: 0,
        lastVerifiedDate: '',
        lastStatus: 'pending',
        lastDetails: 'Set your LeetCode username in Settings to verify daily submissions',
        warningTime: '22:00',
        alarmEnabled: true,
        updatedAt: now,
      },
      {
        id: `habit-${userId}-github`,
        userId,
        name: 'GitHub Daily Commits',
        type: 'github',
        targetCount: 1,
        currentCount: 0,
        streak: 0,
        lastVerifiedDate: '',
        lastStatus: 'pending',
        lastDetails: 'Set your GitHub username in Settings to verify daily commits',
        warningTime: '22:00',
        alarmEnabled: true,
        updatedAt: now,
      },
    ])
    .onConflictDoNothing();

  const defaultSettings: Record<string, string> = {
    theme: 'dark',
    accentColor: 'indigo',
    userName: name,
    userInitials: initials,
    geminiApiKey: '',
    geminiModel: 'gemini-3.5-flash-lite',
    leetcodeUsername: '',
    githubUsername: '',
    habitWarningTime: '22:00',
    resumeSkills: '',
    firecrawlApiKey: '',
    firecrawlUrls: '',
  };
  for (const [k, v] of Object.entries(defaultSettings)) {
    await db
      .insert(settings)
      .values({
        id: `${userId}:${k}`,
        userId,
        key: k,
        value: v,
        updatedAt: now,
      })
      .onConflictDoNothing();
  }
}
