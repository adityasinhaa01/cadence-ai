import crypto from 'node:crypto';
import * as cheerio from 'cheerio';
import cron from 'node-cron';
import { eq } from 'drizzle-orm';
import type {
  CodingAnalyticsDTO,
  GitHubStatsDTO,
  HabitAlarmDTO,
  HeatmapDayDTO,
  LeetCodeStatsDTO,
} from '@cadence/shared';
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

interface LiveGitHubContributions {
  totalContributions: number;
  contributions: HeatmapDayDTO[];
}

async function fetchLiveGitHubContributions(
  username: string
): Promise<LiveGitHubContributions | null> {
  try {
    const res = await fetch(
      `https://github.com/users/${encodeURIComponent(username)}/contributions`,
      {
        headers: {
          'User-Agent': 'Cadence-App/0.1',
          'Cache-Control': 'no-cache',
          Pragma: 'no-cache',
        },
        signal: AbortSignal.timeout(8000),
      }
    );
    if (!res.ok) return null;

    const html = await res.text();
    const $ = cheerio.load(html);

    const tooltipCounts = new Map<string, number>();
    $('tool-tip[for]').each((_, el) => {
      const targetId = $(el).attr('for');
      if (!targetId) return;
      const text = $(el).text().trim().replace(/,/g, '');
      const m = text.match(/^(\d+)\s+contribution/i);
      tooltipCounts.set(targetId, m ? Number(m[1]) : 0);
    });

    const contributions: HeatmapDayDTO[] = [];
    $('td.ContributionCalendar-day[data-date]').each((_, el) => {
      const date = $(el).attr('data-date')?.trim();
      if (!date) return;
      const id = $(el).attr('id') || '';
      const rawLevel = Number($(el).attr('data-level') ?? 0);
      const level = (Math.min(4, Math.max(0, Number.isFinite(rawLevel) ? rawLevel : 0)) as
        | 0
        | 1
        | 2
        | 3
        | 4);
      const count = tooltipCounts.get(id) ?? (level > 0 ? level : 0);
      contributions.push({ date, count, level });
    });

    if (contributions.length === 0) return null;

    contributions.sort((a, b) => a.date.localeCompare(b.date));
    const headingText = $('h2').text().replace(/,/g, '');
    const totalMatch = headingText.match(/(\d+)\s+contributions?\s+in/i);
    const totalContributions = totalMatch
      ? Number(totalMatch[1])
      : contributions.reduce((acc, c) => acc + c.count, 0);

    return { totalContributions, contributions };
  } catch {
    return null;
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
    const [eventsSettled, liveContrib] = await Promise.all([
      fetch(
        `https://api.github.com/users/${encodeURIComponent(clean)}/events/public?per_page=30`,
        {
          headers: {
            Accept: 'application/vnd.github+json',
            'User-Agent': 'Cadence-App/0.1',
            'Cache-Control': 'no-cache',
          },
          signal: AbortSignal.timeout(8000),
        }
      ).then(
        (value) => ({ status: 'fulfilled' as const, value }),
        (reason) => ({ status: 'rejected' as const, reason })
      ),
      fetchLiveGitHubContributions(clean),
    ]);

    const today = todayDateKey();
    const utcToday = new Date().toISOString().slice(0, 10);
    let commitsToday = 0;
    let latestRepo = '';
    let eventsOk = false;

    if (eventsSettled.status === 'fulfilled' && eventsSettled.value.ok) {
      eventsOk = true;
      const events = (await eventsSettled.value.json()) as Array<{
        type: string;
        created_at: string;
        repo?: { name?: string };
        payload?: { size?: number; commits?: Array<unknown> };
      }>;

      for (const evt of events) {
        const evtDate = dateKeyFromIso(evt.created_at);
        if (evtDate !== today && evtDate !== utcToday) continue;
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
    }

    let contribToday = 0;
    let contribOk = false;
    if (liveContrib) {
      contribOk = true;
      for (const entry of liveContrib.contributions) {
        if (entry.date === today || entry.date === utcToday) {
          contribToday = Math.max(contribToday, entry.count || 0);
        }
      }
    } else {
      try {
        const fallbackRes = await fetch(
          `https://github-contributions-api.jogruber.de/v4/${encodeURIComponent(clean)}?y=last`,
          {
            headers: { 'User-Agent': 'Cadence-App/0.1', 'Cache-Control': 'no-cache' },
            signal: AbortSignal.timeout(8000),
          }
        );
        if (fallbackRes.ok) {
          contribOk = true;
          const json = (await fallbackRes.json()) as {
            contributions?: Array<{ date: string; count: number; level: number }>;
          };
          for (const entry of json.contributions || []) {
            if (entry.date === today || entry.date === utcToday) {
              contribToday = Math.max(contribToday, entry.count || 0);
            }
          }
        }
      } catch {
        // Fallback failed as well; handled below via eventsOk/contribOk.
      }
    }

    if (!eventsOk && !contribOk) {
      const status =
        eventsSettled.status === 'fulfilled' ? eventsSettled.value.status : 'network error';
      return {
        countToday: 0,
        details: `GitHub API returned ${status}`,
        configured: true,
      };
    }

    const totalToday = Math.max(commitsToday, contribToday);
    return {
      countToday: totalToday,
      details:
        totalToday > 0
          ? `Verified: ${totalToday} contribution(s) today${
              latestRepo ? ` (${latestRepo})` : ' (synced with GitHub graph)'
            }`
          : `0 contributions today for @${clean}`,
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

function computeStreakFromHeatmap(days: HeatmapDayDTO[], minTarget: number): number {
  const byDate = new Map<string, number>();
  for (const d of days) {
    byDate.set(d.date, d.count || 0);
  }
  const today = todayDateKey();
  const yesterday = yesterdayDateKey();
  const startDate =
    (byDate.get(today) ?? 0) >= minTarget
      ? today
      : (byDate.get(yesterday) ?? 0) >= minTarget
      ? yesterday
      : null;
  if (!startDate) return 0;

  let streak = 0;
  const cursor = new Date(`${startDate}T12:00:00Z`);
  for (let i = 0; i < 366; i++) {
    const key = cursor.toISOString().slice(0, 10);
    if ((byDate.get(key) ?? 0) >= minTarget) {
      streak += 1;
      cursor.setUTCDate(cursor.getUTCDate() - 1);
    } else {
      break;
    }
  }
  return streak;
}

export async function runHabitVerificationAndAlarmCheck(
  targetUserId?: string
): Promise<void> {
  if (!targetUserId) {
    const allUserRows = await db.select({ userId: habits.userId }).from(habits);
    const distinctUsers = [...new Set(allUserRows.map((r) => r.userId))];
    for (const uid of distinctUsers) {
      await runHabitVerificationAndAlarmCheck(uid);
    }
    return;
  }

  const settingRows = await db
    .select()
    .from(settings)
    .where(eq(settings.userId, targetUserId));
  const settingMap: Record<string, string> = {};
  for (const s of settingRows) settingMap[s.key] = s.value;

  const lcUser = settingMap.leetcodeUsername || '';
  const ghUser = settingMap.githubUsername || '';
  const globalWarn = settingMap.habitWarningTime || '22:00';

  const allHabits = await db
    .select()
    .from(habits)
    .where(eq(habits.userId, targetUserId));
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
      const [res, lcAnalytics] = await Promise.all([
        verifyLeetCodeToday(lcUser),
        lcUser ? fetchLeetCodeAnalytics(lcUser) : Promise.resolve(null),
      ]);
      currentCount = res.countToday;
      lastDetails = res.details;
      if (lcAnalytics) {
        streak = computeStreakFromHeatmap(lcAnalytics.heatmap, Math.max(1, h.targetCount));
      } else if (currentCount < h.targetCount && lastVerifiedDate !== today && lastVerifiedDate !== yesterday) {
        streak = 0;
      }
    } else if (h.type === 'github') {
      const [res, ghAnalytics] = await Promise.all([
        verifyGitHubToday(ghUser),
        ghUser ? fetchGitHubAnalytics(ghUser) : Promise.resolve(null),
      ]);
      currentCount = res.countToday;
      lastDetails = res.details;
      if (ghAnalytics) {
        streak = computeStreakFromHeatmap(ghAnalytics.heatmap, Math.max(1, h.targetCount));
      } else if (currentCount < h.targetCount && lastVerifiedDate !== today && lastVerifiedDate !== yesterday) {
        streak = 0;
      }
    }

    const met = currentCount >= h.targetCount;
    if (met) {
      if (h.type === 'custom' && lastVerifiedDate !== today) {
        streak = lastVerifiedDate === yesterday ? streak + 1 : 1;
      }
      lastVerifiedDate = today;
    } else if (h.type === 'custom' && lastVerifiedDate !== today && lastVerifiedDate !== yesterday) {
      streak = 0;
    }

    let historyJson = h.historyJson || '{}';
    if (h.type === 'custom') {
      try {
        const parsed = JSON.parse(historyJson) as Record<string, number>;
        if (currentCount > 0 || parsed[today] !== undefined) {
          parsed[today] = currentCount;
          historyJson = JSON.stringify(parsed);
        }
      } catch {
        historyJson = JSON.stringify(currentCount > 0 ? { [today]: currentCount } : {});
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
        historyJson,
        updatedAt: nowIso,
      })
      .where(eq(habits.id, h.id));
  }
}

export function getActiveAlarms(_userId?: string): HabitAlarmDTO[] {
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

function buildLastNDaysGrid(
  countsByDate: Map<string, number>,
  days = 182
): HeatmapDayDTO[] {
  const result: HeatmapDayDTO[] = [];
  const today = new Date();
  const pad = (n: number) => String(n).padStart(2, '0');

  for (let i = days - 1; i >= 0; i--) {
    const d = new Date(today);
    d.setDate(today.getDate() - i);
    const key = `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(
      d.getDate()
    )}`;
    const count = countsByDate.get(key) || 0;
    const level: 0 | 1 | 2 | 3 | 4 =
      count === 0 ? 0 : count === 1 ? 1 : count <= 3 ? 2 : count <= 6 ? 3 : 4;
    result.push({ date: key, count, level });
  }
  return result;
}

export async function fetchLeetCodeAnalytics(
  username: string
): Promise<LeetCodeStatsDTO | null> {
  const clean = username.trim();
  if (!clean) return null;

  try {
    const res = await fetch('https://leetcode.com/graphql', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'User-Agent': 'Cadence-App/0.1',
        Referer: 'https://leetcode.com',
      },
      body: JSON.stringify({
        query: `query userAnalytics($username: String!) {
          allQuestionsCount {
            difficulty
            count
          }
          matchedUser(username: $username) {
            submitStats {
              acSubmissionNum {
                difficulty
                count
              }
            }
            userCalendar {
              submissionCalendar
            }
          }
        }`,
        variables: { username: clean },
      }),
      signal: AbortSignal.timeout(9000),
    });
    if (!res.ok) return null;

    const json = (await res.json()) as {
      data?: {
        allQuestionsCount?: Array<{ difficulty: string; count: number }>;
        matchedUser?: {
          submitStats?: {
            acSubmissionNum?: Array<{ difficulty: string; count: number }>;
          };
          userCalendar?: {
            submissionCalendar?: string;
          };
        };
      };
    };

    const user = json.data?.matchedUser;
    if (!user) return null;

    const totalByDiff = new Map<string, number>();
    for (const q of json.data?.allQuestionsCount || []) {
      totalByDiff.set(q.difficulty, q.count);
    }
    const solvedByDiff = new Map<string, number>();
    for (const s of user.submitStats?.acSubmissionNum || []) {
      solvedByDiff.set(s.difficulty, s.count);
    }

    const countsByDate = new Map<string, number>();
    const rawCal = user.userCalendar?.submissionCalendar;
    if (rawCal) {
      const parsed = JSON.parse(rawCal) as Record<string, number>;
      for (const [tsStr, cnt] of Object.entries(parsed)) {
        const key = dateKeyFromUnixSeconds(Number(tsStr));
        countsByDate.set(key, (countsByDate.get(key) || 0) + Number(cnt));
      }
    }

    return {
      username: clean,
      totalSolved: solvedByDiff.get('All') || 0,
      easySolved: solvedByDiff.get('Easy') || 0,
      easyTotal: totalByDiff.get('Easy') || 800,
      mediumSolved: solvedByDiff.get('Medium') || 0,
      mediumTotal: totalByDiff.get('Medium') || 1700,
      hardSolved: solvedByDiff.get('Hard') || 0,
      hardTotal: totalByDiff.get('Hard') || 750,
      heatmap: buildLastNDaysGrid(countsByDate, 182),
    };
  } catch {
    return null;
  }
}

export async function fetchGitHubAnalytics(
  username: string
): Promise<GitHubStatsDTO | null> {
  const clean = username.trim();
  if (!clean) return null;

  const liveContrib = await fetchLiveGitHubContributions(clean);
  if (liveContrib) {
    return {
      username: clean,
      totalContributions: liveContrib.totalContributions,
      heatmap: liveContrib.contributions.slice(-182),
    };
  }

  try {
    const res = await fetch(
      `https://github-contributions-api.jogruber.de/v4/${encodeURIComponent(
        clean
      )}?y=last`,
      { signal: AbortSignal.timeout(9000) }
    );
    if (!res.ok) return null;

    const json = (await res.json()) as {
      total?: { lastYear?: number };
      contributions?: Array<{
        date: string;
        count: number;
        level: 0 | 1 | 2 | 3 | 4;
      }>;
    };

    const contribs = (json.contributions || []).slice(-182);
    const total =
      json.total?.lastYear ??
      contribs.reduce((acc, c) => acc + (c.count || 0), 0);

    return {
      username: clean,
      totalContributions: total,
      heatmap: contribs.map((c) => ({
        date: c.date,
        count: c.count,
        level: c.level,
      })),
    };
  } catch {
    return null;
  }
}

export async function getCodingAnalytics(
  userId?: string
): Promise<CodingAnalyticsDTO> {
  const settingRows = userId
    ? await db.select().from(settings).where(eq(settings.userId, userId))
    : await db.select().from(settings);
  const map: Record<string, string> = {};
  for (const s of settingRows) map[s.key] = s.value;

  const lcUser = map.leetcodeUsername || '';
  const ghUser = map.githubUsername || '';

  const [leetcode, github] = await Promise.all([
    fetchLeetCodeAnalytics(lcUser),
    fetchGitHubAnalytics(ghUser),
  ]);

  return { leetcode, github };
}
