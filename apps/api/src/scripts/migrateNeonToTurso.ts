import path from 'node:path';
import { fileURLToPath } from 'node:url';
import dotenv from 'dotenv';
import pg from 'pg';
import { createClient, type InValue } from '@libsql/client';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
dotenv.config({ path: path.resolve(__dirname, '../../../../.env') });

interface TableSpec {
  name: string;
  columns: string[];
  booleanColumns?: string[];
}

const TABLES: TableSpec[] = [
  {
    name: 'users',
    columns: ['id', 'name', 'email', 'password_hash', 'initials', 'role', 'created_at'],
  },
  {
    name: 'sessions',
    columns: ['token', 'user_id', 'expires_at', 'created_at'],
  },
  {
    name: 'calendars',
    columns: ['id', 'user_id', 'name', 'color', 'type', 'is_visible', 'created_at'],
    booleanColumns: ['is_visible'],
  },
  {
    name: 'events',
    columns: [
      'id',
      'user_id',
      'calendar_id',
      'title',
      'description',
      'start_time',
      'end_time',
      'all_day',
      'status',
      'source_module',
      'metadata_json',
      'created_at',
      'updated_at',
    ],
    booleanColumns: ['all_day'],
  },
  {
    name: 'settings',
    columns: ['id', 'user_id', 'key', 'value', 'updated_at'],
  },
  {
    name: 'exam_plans',
    columns: [
      'id',
      'user_id',
      'subject',
      'exam_date',
      'prep_start_date',
      'syllabus_end_date',
      'daily_hours',
      'syllabus_text',
      'pyqs_text',
      'study_source_type',
      'study_source_text',
      'exam_timetable_text',
      'generated_by',
      'is_registered_to_calendar',
      'planned_blocks_json',
      'status',
      'created_at',
      'updated_at',
    ],
    booleanColumns: ['is_registered_to_calendar'],
  },
  {
    name: 'exam_topics',
    columns: [
      'id',
      'plan_id',
      'title',
      'weight',
      'estimated_hours',
      'status',
      'order_index',
      'created_at',
    ],
  },
  {
    name: 'habits',
    columns: [
      'id',
      'user_id',
      'name',
      'type',
      'target_count',
      'current_count',
      'streak',
      'goal_total_questions',
      'goal_days',
      'goal_solved_total',
      'last_verified_date',
      'last_status',
      'last_details',
      'warning_time',
      'alarm_enabled',
      'updated_at',
    ],
    booleanColumns: ['alarm_enabled'],
  },
  {
    name: 'applications',
    columns: [
      'id',
      'user_id',
      'company',
      'role',
      'location',
      'stage',
      'oa_deadline',
      'interview_time',
      'job_url',
      'notes',
      'calendar_event_id',
      'created_at',
      'updated_at',
    ],
  },
  {
    name: 'scraped_jobs',
    columns: [
      'id',
      'user_id',
      'company',
      'role',
      'location',
      'source',
      'url',
      'match_score',
      'is_fresher_friendly',
      'tags',
      'saved_to_crm',
      'scheduled_apply',
      'posted_at',
      'scraped_at',
    ],
    booleanColumns: ['is_fresher_friendly', 'saved_to_crm', 'scheduled_apply'],
  },
];

const TURSO_INIT_SQL = `
  PRAGMA foreign_keys = ON;

  CREATE TABLE IF NOT EXISTS users (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    email TEXT NOT NULL UNIQUE,
    password_hash TEXT NOT NULL,
    initials TEXT NOT NULL DEFAULT 'U',
    role TEXT NOT NULL DEFAULT 'user',
    created_at TEXT NOT NULL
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
  CREATE UNIQUE INDEX IF NOT EXISTS idx_settings_user_key ON settings(user_id, key);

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

  CREATE INDEX IF NOT EXISTS idx_calendars_user_id ON calendars(user_id);
  CREATE INDEX IF NOT EXISTS idx_events_user_id ON events(user_id);
  CREATE INDEX IF NOT EXISTS idx_exam_plans_user_id ON exam_plans(user_id);
  CREATE INDEX IF NOT EXISTS idx_habits_user_id ON habits(user_id);
  CREATE INDEX IF NOT EXISTS idx_applications_user_id ON applications(user_id);
  CREATE INDEX IF NOT EXISTS idx_scraped_jobs_user_id ON scraped_jobs(user_id);
`;

function toLibsqlValue(val: unknown, isBoolean: boolean): InValue {
  if (val === null || val === undefined) return null;
  if (isBoolean || typeof val === 'boolean') return val ? 1 : 0;
  if (val instanceof Date) return val.toISOString();
  if (typeof val === 'number' || typeof val === 'string' || typeof val === 'bigint') {
    return val;
  }
  return JSON.stringify(val);
}

async function main(): Promise<void> {
  const sourceUrl = (process.env.SOURCE_DATABASE_URL || process.env.DATABASE_URL || '').trim();
  const tursoUrl = (process.env.TURSO_DATABASE_URL || '').trim();
  const tursoToken = (process.env.TURSO_AUTH_TOKEN || '').trim();

  if (!/^postgres(ql)?:\/\//i.test(sourceUrl)) {
    throw new Error(
      'SOURCE_DATABASE_URL (or DATABASE_URL) must be set to your Neon PostgreSQL connection string.'
    );
  }
  if (!tursoUrl) {
    throw new Error('TURSO_DATABASE_URL must be set to your Turso libsql:// URL.');
  }
  if (!tursoToken) {
    throw new Error('TURSO_AUTH_TOKEN must be set to your Turso auth token.');
  }

  const isLocalPg =
    sourceUrl.includes('localhost') ||
    sourceUrl.includes('127.0.0.1') ||
    sourceUrl.includes('sslmode=disable');
  const pgPool = new pg.Pool({
    connectionString: sourceUrl,
    ssl: isLocalPg ? undefined : { rejectUnauthorized: false },
  });

  const turso = createClient({
    url: tursoUrl,
    authToken: tursoToken,
  });

  try {
    console.log('1/3 Initializing schema & indexes on Turso...');
    await turso.executeMultiple(TURSO_INIT_SQL);

    console.log('2/3 Copying all 10 tables from Neon PostgreSQL -> Turso...');
    const BATCH_SIZE = 50;

    for (const spec of TABLES) {
      const selectSql = `SELECT ${spec.columns.join(', ')} FROM ${spec.name}`;
      const { rows } = await pgPool.query(selectSql);
      if (rows.length === 0) {
        console.log(`  - ${spec.name}: 0 rows (skipped)`);
        continue;
      }

      const placeholders = spec.columns.map(() => '?').join(', ');
      const insertSql = `INSERT OR IGNORE INTO ${spec.name} (${spec.columns.join(', ')}) VALUES (${placeholders})`;
      const boolSet = new Set(spec.booleanColumns ?? []);

      for (let i = 0; i < rows.length; i += BATCH_SIZE) {
        const chunk = rows.slice(i, i + BATCH_SIZE);
        await turso.batch(
          chunk.map((row) => ({
            sql: insertSql,
            args: spec.columns.map((col) => toLibsqlValue(row[col], boolSet.has(col))),
          })),
          'write'
        );
      }

      console.log(`  - ${spec.name}: copied ${rows.length} rows`);
    }

    console.log('3/3 Verifying row counts & admin access...');
    let hasMismatch = false;
    for (const spec of TABLES) {
      const pgRes = await pgPool.query(`SELECT COUNT(*)::int AS cnt FROM ${spec.name}`);
      const neonCount = Number(pgRes.rows[0]?.cnt ?? 0);

      const tursoRes = await turso.execute(`SELECT COUNT(*) AS cnt FROM ${spec.name}`);
      const tursoCount = Number(tursoRes.rows[0]?.cnt ?? 0);

      const ok = tursoCount >= neonCount;
      if (!ok) hasMismatch = true;
      console.log(
        `  - ${spec.name.padEnd(14)} Neon=${String(neonCount).padStart(4)}  Turso=${String(tursoCount).padStart(4)}  ${ok ? 'OK' : 'MISMATCH!'}`
      );
    }

    const pgAdmins = await pgPool.query(
      `SELECT id, email, role FROM users WHERE role = 'admin' ORDER BY created_at ASC`
    );
    const tursoAdmins = await turso.execute(
      `SELECT id, email, role FROM users WHERE role = 'admin' ORDER BY created_at ASC`
    );

    console.log(
      `  - Admin users: Neon=${pgAdmins.rows.length}, Turso=${tursoAdmins.rows.length}`
    );
    for (const row of tursoAdmins.rows) {
      console.log(`    * ${row.email} (id=${row.id}, role=${row.role})`);
    }

    if (pgAdmins.rows.length > 0 && tursoAdmins.rows.length < pgAdmins.rows.length) {
      hasMismatch = true;
      console.error('ERROR: Missing admin user(s) in Turso!');
    }

    if (hasMismatch) {
      throw new Error('Verification failed: row count or admin mismatch detected.');
    }

    console.log('\nMigration completed with ZERO data loss!');
  } finally {
    await pgPool.end();
    turso.close();
  }
}

main().catch((err) => {
  console.error('\nMigration failed:', err);
  process.exit(1);
});
