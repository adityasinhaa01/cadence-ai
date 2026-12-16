import crypto from 'node:crypto';
import cron from 'node-cron';
import { eq } from 'drizzle-orm';
import type { HabitAlarmDTO } from '@cadence/shared';
import { db } from '../db/index.js';
import { habits, settings } from '../db/schema.js';

export interface VerifierResult {
  countToday: number;
  details: string;
  configured: boolean;
}

const activeAlarms: HabitAlarmDTO[] = [];
const firedAlarmKeys = new Set<string>(); // `${habitId}:${YYYY-MM-DD}`

function todayDateKey(): string {
  const d = new Date();
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

function yesterdayDateKey(): string {
  const d = new Date();
  d.setDate(d.getDate() - 1);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

function dateKeyFromUnixSeconds(sec: number): string {
  const d = new Date(sec * 1000);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

function dateKeyFromIso(iso: string): string {
  const d = new Date(iso);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

export async function verifyLeetCodeToday(
  username: string
): Promise<VerifierResult> {
  const clean = username.trim();
  if (!clean) {
    return {
      countToday: 0,
      details: 'Set your LeetCode username in Settings to verify',
      configured: false,
    };
  }

  try {
    const res = await fetch('https://leetcode.com/graphql', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'User-Agent': 'Cadence-App/0.1',
        Referer: 'https://leetcode.com',
      },
      body: JSON.stringify({
        query: `query recentAcSubmissions($username: String!, $limit: Int!) {
          recentAcSubmissionList(username: $username, limit: $limit) {
            id
            title
            titleSlug
            timestamp
          }
        }`,
        variables: { username: clean, limit: 20 },
      }),
      signal: AbortSignal.timeout(8000),
    });

    if (!res.ok) {
      return {
        countToday: 0,
        details: `LeetCode API returned ${res.status}`,
        configured: true,
      };
    }

    const json = (await res.json()) as {
      data?: {
        recentAcSubmissionList?: Array<{
          title: string;
          timestamp: string;
        }>;
      };
    };

    const list = json.data?.recentAcSubmissionList || [];
    const today = todayDateKey();
    const todays = list.filter(
      (item) => dateKeyFromUnixSeconds(Number(item.timestamp)) === today
    );

    return {
      countToday: todays.length,
      details:
        todays.length > 0
          ? `Verified: ${todays.length} accepted today (${todays[0].title})`
          : `0 accepted submissions today for @${clean}`,
      configured: true,
    };
  } catch (err) {
    return {
      countToday: 0,
      details: `LeetCode check error: ${
        err instanceof Error ? err.message : 'Network error'
      }`,
      configured: true,
    };
  }
}

export async function verifyGitHubToday(
  username: string
): Promise<VerifierResult> {
  const clean = username.trim();
  if (!clean) {
    return {
      countToday: 0,
      details: 'Set your GitHub username in Settings to verify',
      configured: false,
    };
  }

  try {
    const res = await fetch(
      `https://api.github.com/users/${encodeURIComponent(clean)}/events/public?per_page=30`,
      {
        headers: {
          Accept: 'application/vnd.github+json',
          'User-Agent': 'Cadence-App/0.1',
        },
        signal: AbortSignal.timeout(8000),
      }
    );

    if (!res.ok) {
      return {
        countToday: 0,
        details: `GitHub API returned ${res.status}`,
        configured: true,
      };
    }

    const events = (await res.json()) as Array<{
      type: string;
      created_at: string;
      repo?: { name?: string };
      payload?: { size?: number; commits?: Array<unknown> };
    }>;

    const today = todayDateKey();
    let commitsToday = 0;
    let latestRepo = '';

    for (const evt of events) {
      if (dateKeyFromIso(evt.created_at) !== today) continue;
      if (evt.type === 'PushEvent') {
        const count =
          typeof evt.payload?.size === 'number'
            ? evt.payload.size
            : Array.isArray(evt.payload?.commits)
            ? evt.payload.commits.length
            : 1;
        commitsToday += Math.max(1, count);
        if (!latestRepo && evt.repo?.name) latestRepo = evt.repo.name;
      } else if (evt.type === 'PullRequestEvent') {
        commitsToday += 1;
        if (!latestRepo && evt.repo?.name) latestRepo = evt.repo.name;
      }
    }

    return {
      countToday: commitsToday,
      details:
        commitsToday > 0
          ? `Verified: ${commitsToday} commit/PR(s) today${
              latestRepo ? ` (${latestRepo})` : ''
            }`
          : `0 public commits/PRs today for @${clean}`,
      configured: true,
    };
  } catch (err) {
    return {
      countToday: 0,
      details: `GitHub check error: ${
        err instanceof Error ? err.message : 'Network error'
      }`,
      configured: true,
    };
  }
}

function isWithinWarningWindow(warningTime: string): boolean {
  const [hh, mm] = warningTime.split(':').map((n) => parseInt(n, 10));
  if (Number.isNaN(hh) || Number.isNaN(mm)) return false;
  const now = new Date();
  const nowMins = now.getHours() * 60 + now.getMinutes();
  const warnMins = hh * 60 + mm;
  // Trigger starting 60 minutes before warningTime through end of day
  return nowMins >= warnMins - 60;
}

export async function runHabitVerificationAndAlarmCheck(): Promise<void> {
  const settingRows = await db.select().from(settings);
  const settingMap: Record<string, string> = {};
  for (const s of settingRows) settingMap[s.key] = s.value;

  const lcUser =
    settingMap.leetcodeUsername || process.env.LEETCODE_USERNAME || '';
  const ghUser =
    settingMap.githubUsername || process.env.GITHUB_USERNAME || '';
  const globalWarn =
    settingMap.habitWarningTime || process.env.HABIT_WARNING_TIME || '22:00';

  const allHabits = await db.select().from(habits);
  const today = todayDateKey();
  const yesterday = yesterdayDateKey();
  const nowIso = new Date().toISOString();

  for (const h of allHabits) {
    let currentCount = h.currentCount;
    let lastDetails = h.lastDetails;
    let streak = h.streak;
    let lastVerifiedDate = h.lastVerifiedDate;

    // Reset daily counter if day rolled over
    if (h.type === 'custom' && lastVerifiedDate && lastVerifiedDate !== today) {
      currentCount = 0;
    }

    if (h.type === 'leetcode') {
      const res = await verifyLeetCodeToday(lcUser);
      currentCount = res.countToday;
      lastDetails = res.details;
    } else if (h.type === 'github') {
      const res = await verifyGitHubToday(ghUser);
      currentCount = res.countToday;
      lastDetails = res.details;
    }

    const met = currentCount >= h.targetCount;
    if (met) {
      if (lastVerifiedDate !== today) {
        streak = lastVerifiedDate === yesterday ? streak + 1 : Math.max(1, streak);
        lastVerifiedDate = today;
      }
    }

    const warnTime = h.warningTime || globalWarn;
    const warningActive = !met && h.alarmEnabled && isWithinWarningWindow(warnTime);
    const lastStatus = met ? 'met' : warningActive ? 'warning' : 'pending';

    if (warningActive) {
      const key = `${h.id}:${today}`;
      if (!firedAlarmKeys.has(key)) {
        firedAlarmKeys.add(key);
        activeAlarms.push({
          id: `alarm-${crypto.randomUUID().slice(0, 8)}`,
          habitId: h.id,
          title: `Cadence Pre-${warnTime} Habit Warning`,
          body: `${h.name}: ${currentCount}/${h.targetCount} completed today. Finish before ${warnTime} to keep your ${streak}d streak!`,
          triggeredAt: nowIso,
        });
      }
    }

    await db
      .update(habits)
      .set({
        currentCount,
        streak,
        lastVerifiedDate,
        lastStatus,
        lastDetails,
        updatedAt: nowIso,
      })
      .where(eq(habits.id, h.id));
  }
}

export function getActiveAlarms(): HabitAlarmDTO[] {
  return [...activeAlarms];
}

export function acknowledgeAlarms(ids?: string[]): void {
  if (!ids || ids.length === 0) {
    activeAlarms.length = 0;
    return;
  }
  const set = new Set(ids);
  for (let i = activeAlarms.length - 1; i >= 0; i--) {
    if (set.has(activeAlarms[i].id)) {
      activeAlarms.splice(i, 1);
    }
  }
}

export function triggerTestAlarm(): HabitAlarmDTO {
  const alarm: HabitAlarmDTO = {
    id: `alarm-${crypto.randomUUID().slice(0, 8)}`,
    habitId: 'habit-leetcode',
    title: 'Cadence Pre-10:00 PM Habit Warning',
    body: 'LeetCode Daily Accepted: 0/1 completed today. Solve 1 problem before 22:00 to protect your streak!',
    triggeredAt: new Date().toISOString(),
  };
  activeAlarms.push(alarm);
  return alarm;
}

let cronStarted = false;
export function startHabitCron(): void {
  if (cronStarted) return;
  cronStarted = true;

  // Run every 5 minutes
  cron.schedule('*/5 * * * *', () => {
    runHabitVerificationAndAlarmCheck().catch((err) =>
      console.error('Habit cron error:', err)
    );
  });
}
