import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import Database from 'better-sqlite3';
import { drizzle } from 'drizzle-orm/better-sqlite3';
import * as schema from './schema.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(__dirname, '../../../..');

function resolveDbPath(): string {
  const raw = process.env.DATABASE_URL || './data/cadence.db';
  return path.isAbsolute(raw) ? raw : path.resolve(repoRoot, raw);
}

const dbPath = resolveDbPath();
fs.mkdirSync(path.dirname(dbPath), { recursive: true });

const sqlite = new Database(dbPath);
sqlite.pragma('journal_mode = WAL');
sqlite.pragma('foreign_keys = ON');

export const db = drizzle(sqlite, { schema });

export function initDatabase(): void {
  sqlite.exec(`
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

    CREATE INDEX IF NOT EXISTS idx_events_start_time ON events(start_time);
    CREATE INDEX IF NOT EXISTS idx_events_calendar_id ON events(calendar_id);

    CREATE TABLE IF NOT EXISTS settings (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL DEFAULT 'legacy-local',
      key TEXT NOT NULL,
      value TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS exam_plans (
      id TEXT PRIMARY KEY,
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

    CREATE INDEX IF NOT EXISTS idx_exam_topics_plan_id ON exam_topics(plan_id);

    CREATE TABLE IF NOT EXISTS habits (
      id TEXT PRIMARY KEY,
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
  `);

  // Ensure new Milestone 2 columns exist on pre-existing local SQLite DBs
  const cols = sqlite
    .prepare(`PRAGMA table_info(exam_plans)`)
    .all() as { name: string }[];
  const colNames = new Set(cols.map((c) => c.name));
  if (!colNames.has('pyqs_text')) {
    sqlite.exec(`ALTER TABLE exam_plans ADD COLUMN pyqs_text TEXT NOT NULL DEFAULT ''`);
  }
  if (!colNames.has('study_source_type')) {
    sqlite.exec(
      `ALTER TABLE exam_plans ADD COLUMN study_source_type TEXT NOT NULL DEFAULT 'text'`
    );
  }
  if (!colNames.has('study_source_text')) {
    sqlite.exec(
      `ALTER TABLE exam_plans ADD COLUMN study_source_text TEXT NOT NULL DEFAULT ''`
    );
  }
  if (!colNames.has('is_registered_to_calendar')) {
    sqlite.exec(
      `ALTER TABLE exam_plans ADD COLUMN is_registered_to_calendar INTEGER NOT NULL DEFAULT 0`
    );
  }
  if (!colNames.has('planned_blocks_json')) {
    sqlite.exec(
      `ALTER TABLE exam_plans ADD COLUMN planned_blocks_json TEXT NOT NULL DEFAULT '[]'`
    );
  }
  if (!colNames.has('syllabus_end_date')) {
    sqlite.exec(
      `ALTER TABLE exam_plans ADD COLUMN syllabus_end_date TEXT NOT NULL DEFAULT ''`
    );
  }
  if (!colNames.has('exam_timetable_text')) {
    sqlite.exec(
      `ALTER TABLE exam_plans ADD COLUMN exam_timetable_text TEXT NOT NULL DEFAULT ''`
    );
  }

  const habitCols = sqlite
    .prepare(`PRAGMA table_info(habits)`)
    .all() as { name: string }[];
  const habitColNames = new Set(habitCols.map((c) => c.name));
  if (!habitColNames.has('goal_total_questions')) {
    sqlite.exec(
      `ALTER TABLE habits ADD COLUMN goal_total_questions INTEGER NOT NULL DEFAULT 0`
    );
  }
  if (!habitColNames.has('goal_days')) {
    sqlite.exec(
      `ALTER TABLE habits ADD COLUMN goal_days INTEGER NOT NULL DEFAULT 0`
    );
  }
  if (!habitColNames.has('goal_solved_total')) {
    sqlite.exec(
      `ALTER TABLE habits ADD COLUMN goal_solved_total INTEGER NOT NULL DEFAULT 0`
    );
  }

  const jobCols = sqlite
    .prepare(`PRAGMA table_info(scraped_jobs)`)
    .all() as { name: string }[];
  const jobColNames = new Set(jobCols.map((c) => c.name));
  if (!jobColNames.has('posted_at')) {
    sqlite.exec(
      `ALTER TABLE scraped_jobs ADD COLUMN posted_at TEXT NOT NULL DEFAULT ''`
    );
  }

  // Migrate settings table to multi-user (id, user_id, key, value, updated_at) if needed
  const settingsCols = sqlite
    .prepare(`PRAGMA table_info(settings)`)
    .all() as { name: string }[];
  const settingsColNames = new Set(settingsCols.map((c) => c.name));
  if (!settingsColNames.has('user_id')) {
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

  // Add user_id column to all multi-tenant tables if missing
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

  const userCols = sqlite.prepare(`PRAGMA table_info(users)`).all() as { name: string }[];
  if (!userCols.some((c) => c.name === 'role')) {
    sqlite.exec(`ALTER TABLE users ADD COLUMN role TEXT NOT NULL DEFAULT 'user'`);
  }
  const adminCount = sqlite
    .prepare(`SELECT COUNT(*) as count FROM users WHERE role = 'admin'`)
    .get() as { count: number };
  if (adminCount.count === 0) {
    const firstUser = sqlite
      .prepare(`SELECT id FROM users ORDER BY created_at ASC LIMIT 1`)
      .get() as { id: string } | undefined;
    if (firstUser) {
      sqlite.prepare(`UPDATE users SET role = 'admin' WHERE id = ?`).run(firstUser.id);
    }
  }

  seedDefaultsIfEmpty();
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

function seedDefaultsIfEmpty(): void {
  const now = new Date().toISOString();
  const existingCals = sqlite.prepare('SELECT COUNT(*) as count FROM calendars').get() as {
    count: number;
  };

  if (existingCals.count === 0) {
    const defaultCalendars = [
      { id: 'cal-exam', name: 'Exam Study & Revision', color: '#3b82f6', type: 'exam' },
      { id: 'cal-habit', name: 'LeetCode & GitHub Habits', color: '#10b981', type: 'habit' },
      { id: 'cal-internship', name: 'Internship Deadlines & OAs', color: '#6366f1', type: 'internship' },
      { id: 'cal-scraper', name: 'Job Scraper Recommendations', color: '#f59e0b', type: 'scraper' },
      { id: 'cal-personal', name: 'Personal & Tasks', color: '#64748b', type: 'personal' },
    ];

    const insertCal = sqlite.prepare(
      'INSERT INTO calendars (id, name, color, type, is_visible, created_at) VALUES (?, ?, ?, ?, 1, ?)'
    );
    for (const c of defaultCalendars) {
      insertCal.run(c.id, c.name, c.color, c.type, now);
    }

    // Seed sample events for the current week so the workspace feels alive on first launch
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

    const insertEvent = sqlite.prepare(
      `INSERT INTO events (id, calendar_id, title, description, start_time, end_time, all_day, status, source_module, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, 0, 'scheduled', ?, ?, ?)`
    );
    for (const e of sampleEvents) {
      insertEvent.run(
        e.id,
        e.calendarId,
        e.title,
        e.description,
        e.startTime,
        e.endTime,
        e.sourceModule,
        now,
        now
      );
    }
  }

  const existingSettings = sqlite.prepare('SELECT COUNT(*) as count FROM settings').get() as {
    count: number;
  };
  if (existingSettings.count === 0) {
    const defaults: Record<string, string> = {
      theme: 'light',
      accentColor: 'indigo',
      userName: 'Aditya',
      userInitials: 'AR',
      geminiApiKey: process.env.GEMINI_API_KEY && process.env.GEMINI_API_KEY !== 'your_gemini_api_key_here' ? process.env.GEMINI_API_KEY : '',
      geminiModel: process.env.GEMINI_MODEL || 'gemini-3.5-flash-lite',
      leetcodeUsername: process.env.LEETCODE_USERNAME || '',
      githubUsername: process.env.GITHUB_USERNAME || '',
      habitWarningTime: process.env.HABIT_WARNING_TIME || '22:00',
    };
    const insertSetting = sqlite.prepare(
      'INSERT INTO settings (id, user_id, key, value, updated_at) VALUES (?, ?, ?, ?, ?)'
    );
    for (const [k, v] of Object.entries(defaults)) {
      insertSetting.run(`legacy-local:${k}`, 'legacy-local', k, v, now);
    }
  }

  const existingHabits = sqlite
    .prepare('SELECT COUNT(*) as count FROM habits')
    .get() as { count: number };
  if (existingHabits.count === 0) {
    const insertHabit = sqlite.prepare(
      `INSERT INTO habits (id, name, type, target_count, current_count, streak, last_verified_date, last_status, last_details, warning_time, alarm_enabled, updated_at)
       VALUES (?, ?, ?, ?, 0, 0, '', 'pending', ?, '22:00', 1, ?)`
    );
    insertHabit.run(
      'habit-leetcode',
      'LeetCode Daily Accepted',
      'leetcode',
      1,
      'Set your LeetCode username in Settings to verify daily submissions',
      now
    );
    insertHabit.run(
      'habit-github',
      'GitHub Daily Commits',
      'github',
      1,
      'Set your GitHub username in Settings to verify daily commits',
      now
    );
  }

  const existingApps = sqlite
    .prepare('SELECT COUNT(*) as count FROM applications')
    .get() as { count: number };
  if (existingApps.count === 0) {
    const insertApp = sqlite.prepare(
      `INSERT INTO applications (id, company, role, location, stage, oa_deadline, interview_time, job_url, notes, calendar_event_id, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, NULL, ?, ?)`
    );
    insertApp.run(
      'app-stripe',
      'Stripe',
      'SDE Intern (Backend)',
      'Remote / SF',
      'interview',
      null,
      null,
      'https://stripe.com/jobs',
      'Round 1 technical pair programming',
      now,
      now
    );
    insertApp.run(
      'app-databricks',
      'Databricks',
      'Software Engineer Intern',
      'Mountain View / Remote',
      'oa_test',
      null,
      null,
      'https://databricks.com/company/careers',
      '90-min HackerRank OA',
      now,
      now
    );
    insertApp.run(
      'app-vercel',
      'Vercel',
      'Frontend / Fullstack Intern',
      'Remote',
      'applied',
      null,
      null,
      'https://vercel.com/careers',
      'Applied via careers portal',
      now,
      now
    );
  }

  const existingJobs = sqlite
    .prepare('SELECT COUNT(*) as count FROM scraped_jobs')
    .get() as { count: number };
  if (existingJobs.count === 0) {
    const insertJob = sqlite.prepare(
      `INSERT INTO scraped_jobs (id, company, role, location, source, url, match_score, is_fresher_friendly, tags, saved_to_crm, scheduled_apply, scraped_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, 1, ?, 0, 0, ?)`
    );
    insertJob.run(
      'job-retool',
      'Retool',
      'SDE Intern',
      'Remote / SF',
      'curated-feed',
      'https://retool.com/careers',
      94,
      'TypeScript, React, Intern',
      now
    );
    insertJob.run(
      'job-vercel',
      'Vercel',
      'Backend Intern',
      'NYC / Remote',
      'curated-feed',
      'https://vercel.com/careers',
      91,
      'Node.js, Next.js, Intern',
      now
    );
    insertJob.run(
      'job-linear',
      'Linear',
      'Product Engineering Intern / New Grad',
      'Remote',
      'curated-feed',
      'https://linear.app/careers',
      89,
      'TypeScript, New Grad',
      now
    );
  }
}

export function seedUserWorkspace(
  userId: string,
  name: string,
  initials: string,
  claimLegacy: boolean
): void {
  const now = new Date().toISOString();

  if (claimLegacy) {
    for (const tbl of [
      'calendars',
      'events',
      'exam_plans',
      'habits',
      'applications',
      'scraped_jobs',
    ]) {
      sqlite.prepare(`UPDATE ${tbl} SET user_id = ? WHERE user_id = 'legacy-local'`).run(userId);
    }
    sqlite
      .prepare(
        `UPDATE settings SET user_id = ?, id = ? || ':' || key WHERE user_id = 'legacy-local'`
      )
      .run(userId, userId);

    // Ensure userName & userInitials reflect the registered user if still default
    sqlite
      .prepare(
        `INSERT INTO settings (id, user_id, key, value, updated_at) VALUES (?, ?, 'userName', ?, ?)
         ON CONFLICT(user_id, key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at`
      )
      .run(`${userId}:userName`, userId, name, now);
    sqlite
      .prepare(
        `INSERT INTO settings (id, user_id, key, value, updated_at) VALUES (?, ?, 'userInitials', ?, ?)
         ON CONFLICT(user_id, key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at`
      )
      .run(`${userId}:userInitials`, userId, initials, now);
    return;
  }

  const defaultCalendars = [
    { id: `cal-${userId}-exam`, name: 'Exam Study & Revision', color: '#3b82f6', type: 'exam' },
    { id: `cal-${userId}-habit`, name: 'LeetCode & GitHub Habits', color: '#10b981', type: 'habit' },
    { id: `cal-${userId}-internship`, name: 'Internship Deadlines & OAs', color: '#6366f1', type: 'internship' },
    { id: `cal-${userId}-scraper`, name: 'Job Scraper Recommendations', color: '#f59e0b', type: 'scraper' },
    { id: `cal-${userId}-personal`, name: 'Personal & Tasks', color: '#64748b', type: 'personal' },
  ];
  const insertCal = sqlite.prepare(
    'INSERT OR IGNORE INTO calendars (id, user_id, name, color, type, is_visible, created_at) VALUES (?, ?, ?, ?, ?, 1, ?)'
  );
  for (const c of defaultCalendars) {
    insertCal.run(c.id, userId, c.name, c.color, c.type, now);
  }

  const insertHabit = sqlite.prepare(
    `INSERT OR IGNORE INTO habits (id, user_id, name, type, target_count, current_count, streak, last_verified_date, last_status, last_details, warning_time, alarm_enabled, updated_at)
     VALUES (?, ?, ?, ?, ?, 0, 0, '', 'pending', ?, '22:00', 1, ?)`
  );
  insertHabit.run(
    `habit-${userId}-leetcode`,
    userId,
    'LeetCode Daily Accepted',
    'leetcode',
    1,
    'Set your LeetCode username in Settings to verify daily submissions',
    now
  );
  insertHabit.run(
    `habit-${userId}-github`,
    userId,
    'GitHub Daily Commits',
    'github',
    1,
    'Set your GitHub username in Settings to verify daily commits',
    now
  );

  const defaultSettings: Record<string, string> = {
    theme: 'light',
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
  const insertSetting = sqlite.prepare(
    `INSERT OR IGNORE INTO settings (id, user_id, key, value, updated_at) VALUES (?, ?, ?, ?, ?)`
  );
  for (const [k, v] of Object.entries(defaultSettings)) {
    insertSetting.run(`${userId}:${k}`, userId, k, v, now);
  }
}
