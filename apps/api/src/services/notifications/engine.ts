import crypto from 'node:crypto';
import cron from 'node-cron';
import { and, desc, eq } from 'drizzle-orm';
import type {
  NotificationCategory,
  NotificationInboxItemDTO,
  NotificationPreferencesDTO,
  PushDeviceDTO,
} from '@cadence/shared';
import { db } from '../../db/index.js';
import {
  applications,
  events,
  examPlans,
  habits,
  notificationInbox,
  pushTokens,
  users,
} from '../../db/schema.js';
import { getUserSettingsMap, upsertUserSettings } from '../auth.js';
import { sendFcmPushToTokens } from './fcm.js';
import {
  renderNotificationMessage,
  type NotificationTemplateContext,
} from './templates.js';

export const DEFAULT_NOTIFICATION_PREFERENCES: NotificationPreferencesDTO = {
  masterEnabled: true,
  tone: 'witty',
  timezone: 'Asia/Kolkata',
  quietHoursStart: '23:00',
  quietHoursEnd: '07:00',
  dailyDigestEnabled: true,
  dailyDigestTime: '08:30',
  maxPerDay: 8,
  streakReminderTime: '21:00',
  calendarReminderMinutes: 15,
  categories: {
    leetcode: true,
    github: true,
    tasks: true,
    calendar: true,
    exams: true,
    habits: true,
    crm: true,
    jobs: true,
    achievements: true,
    system: true,
  },
};

export async function getNotificationPreferences(
  userId: string
): Promise<NotificationPreferencesDTO> {
  const map = await getUserSettingsMap(userId);
  if (!map.notificationPreferencesJson) {
    return {
      ...DEFAULT_NOTIFICATION_PREFERENCES,
      categories: { ...DEFAULT_NOTIFICATION_PREFERENCES.categories },
    };
  }
  try {
    const parsed = JSON.parse(map.notificationPreferencesJson) as Partial<NotificationPreferencesDTO>;
    return {
      ...DEFAULT_NOTIFICATION_PREFERENCES,
      ...parsed,
      categories: {
        ...DEFAULT_NOTIFICATION_PREFERENCES.categories,
        ...(parsed.categories || {}),
      },
    };
  } catch {
    return {
      ...DEFAULT_NOTIFICATION_PREFERENCES,
      categories: { ...DEFAULT_NOTIFICATION_PREFERENCES.categories },
    };
  }
}

export async function saveNotificationPreferences(
  userId: string,
  patch: Partial<Omit<NotificationPreferencesDTO, 'categories'>> & {
    categories?: Partial<Record<NotificationCategory, boolean>>;
  }
): Promise<NotificationPreferencesDTO> {
  const current = await getNotificationPreferences(userId);
  const next: NotificationPreferencesDTO = {
    ...current,
    ...patch,
    categories: {
      ...current.categories,
      ...(patch.categories || {}),
    },
  };
  await upsertUserSettings(userId, {
    notificationPreferencesJson: JSON.stringify(next),
  });
  return next;
}

export async function registerPushToken(params: {
  userId: string;
  token: string;
  platform?: 'android' | 'web';
  deviceName?: string;
  appVersion?: string;
}): Promise<PushDeviceDTO> {
  const now = new Date().toISOString();
  const cleanToken = params.token.trim();
  const existing = await db
    .select()
    .from(pushTokens)
    .where(and(eq(pushTokens.userId, params.userId), eq(pushTokens.token, cleanToken)))
    .limit(1);

  if (existing[0]) {
    await db
      .update(pushTokens)
      .set({
        active: true,
        platform: params.platform || existing[0].platform,
        deviceName: params.deviceName || existing[0].deviceName,
        appVersion: (params.appVersion || '').trim() || existing[0].appVersion || '',
        updatedAt: now,
      })
      .where(eq(pushTokens.id, existing[0].id));
    return {
      id: existing[0].id,
      platform: (params.platform || existing[0].platform) as 'android' | 'web',
      deviceName: params.deviceName || existing[0].deviceName,
      active: true,
      updatedAt: now,
    };
  }

  const row = {
    id: `dev-${crypto.randomUUID().slice(0, 8)}`,
    userId: params.userId,
    token: cleanToken,
    platform: params.platform || 'android',
    deviceName: params.deviceName || 'Android Device',
    appVersion: (params.appVersion || '').trim(),
    active: true,
    createdAt: now,
    updatedAt: now,
  };
  await db.insert(pushTokens).values(row).onConflictDoNothing();
  return {
    id: row.id,
    platform: row.platform as 'android' | 'web',
    deviceName: row.deviceName,
    active: true,
    updatedAt: now,
  };
}

export async function unregisterPushToken(userId: string, token: string): Promise<void> {
  const clean = token.trim();
  if (!clean) return;
  await db
    .update(pushTokens)
    .set({ active: false, updatedAt: new Date().toISOString() })
    .where(and(eq(pushTokens.userId, userId), eq(pushTokens.token, clean)));
}

export function getZonedClockParts(
  date: Date,
  timeZone: string
): { ymd: string; hm: string; minutesOfDay: number } {
  try {
    const fmt = new Intl.DateTimeFormat('en-CA', {
      timeZone,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
    });
    const parts = Object.fromEntries(fmt.formatToParts(date).map((p) => [p.type, p.value]));
    const hh = parts.hour === '24' ? '00' : parts.hour;
    const mm = parts.minute;
    const ymd = `${parts.year}-${parts.month}-${parts.day}`;
    return {
      ymd,
      hm: `${hh}:${mm}`,
      minutesOfDay: Number(hh) * 60 + Number(mm),
    };
  } catch {
    const hh = String(date.getUTCHours()).padStart(2, '0');
    const mm = String(date.getUTCMinutes()).padStart(2, '0');
    return {
      ymd: date.toISOString().slice(0, 10),
      hm: `${hh}:${mm}`,
      minutesOfDay: date.getUTCHours() * 60 + date.getUTCMinutes(),
    };
  }
}

function parseHmMinutes(hm: string): number {
  const [h, m] = hm.split(':').map(Number);
  if (!Number.isFinite(h) || !Number.isFinite(m)) return 0;
  return h * 60 + m;
}

export function isInQuietHours(
  date: Date,
  quietStart: string,
  quietEnd: string,
  timezone: string
): boolean {
  const { minutesOfDay } = getZonedClockParts(date, timezone);
  const start = parseHmMinutes(quietStart);
  const end = parseHmMinutes(quietEnd);
  if (start === end) return false;
  if (start < end) {
    return minutesOfDay >= start && minutesOfDay < end;
  }
  // Overnight quiet hours (e.g. 23:00 -> 07:00)
  return minutesOfDay >= start || minutesOfDay < end;
}

export async function dispatchUserNotification(params: {
  userId: string;
  category: NotificationCategory;
  dedupeKey: string;
  deepLinkModule: string;
  deepLinkId?: string;
  context?: NotificationTemplateContext;
  bypassQuietHours?: boolean;
  bypassDailyCap?: boolean;
}): Promise<{ delivered: boolean; skippedReason?: string; item?: NotificationInboxItemDTO }> {
  const prefs = await getNotificationPreferences(params.userId);
  if (!prefs.masterEnabled) {
    return { delivered: false, skippedReason: 'master_disabled' };
  }
  if (prefs.categories[params.category] === false) {
    return { delivered: false, skippedReason: 'category_disabled' };
  }

  const now = new Date();
  if (
    !params.bypassQuietHours &&
    isInQuietHours(now, prefs.quietHoursStart, prefs.quietHoursEnd, prefs.timezone)
  ) {
    return { delivered: false, skippedReason: 'quiet_hours' };
  }

  if (params.dedupeKey) {
    const existing = await db
      .select()
      .from(notificationInbox)
      .where(
        and(
          eq(notificationInbox.userId, params.userId),
          eq(notificationInbox.dedupeKey, params.dedupeKey)
        )
      )
      .limit(1);
    if (existing[0]) {
      return { delivered: false, skippedReason: 'deduplicated' };
    }
  }

  if (!params.bypassDailyCap) {
    const { ymd } = getZonedClockParts(now, prefs.timezone);
    const recent = await db
      .select()
      .from(notificationInbox)
      .where(eq(notificationInbox.userId, params.userId))
      .orderBy(desc(notificationInbox.createdAt))
      .limit(30);
    const sentToday = recent.filter(
      (n) => getZonedClockParts(new Date(n.createdAt), prefs.timezone).ymd === ymd
    ).length;
    if (sentToday >= Math.max(1, prefs.maxPerDay)) {
      return { delivered: false, skippedReason: 'daily_cap_reached' };
    }
  }

  const rendered = renderNotificationMessage(params.category, prefs.tone, params.context);
  const id = `notif-${crypto.randomUUID().slice(0, 8)}`;
  const nowIso = now.toISOString();

  // Atomic claim: insert queued row first using UNIQUE(user_id, dedupe_key)
  const row = {
    id,
    userId: params.userId,
    category: params.category,
    channelId: rendered.channelId,
    title: rendered.title,
    body: rendered.body,
    deepLinkModule: params.deepLinkModule,
    deepLinkId: params.deepLinkId || '',
    dedupeKey: params.dedupeKey,
    isRead: false,
    deliveryStatus: 'queued',
    errorMessage: '',
    createdAt: nowIso,
    readAt: '',
  };
  await db.insert(notificationInbox).values(row).onConflictDoNothing();

  if (params.dedupeKey) {
    const claimed = await db
      .select({ id: notificationInbox.id })
      .from(notificationInbox)
      .where(
        and(
          eq(notificationInbox.userId, params.userId),
          eq(notificationInbox.dedupeKey, params.dedupeKey)
        )
      )
      .limit(1);
    if (!claimed[0] || claimed[0].id !== id) {
      return { delivered: false, skippedReason: 'deduplicated' };
    }
  }

  const activeDevices = await db
    .select()
    .from(pushTokens)
    .where(and(eq(pushTokens.userId, params.userId), eq(pushTokens.active, true)));

  let deliveryStatus: NotificationInboxItemDTO['deliveryStatus'] = 'local_only';
  let errorMessage = '';

  if (activeDevices.length > 0) {
    const fcmRes = await sendFcmPushToTokens({
      tokens: activeDevices.map((d) => d.token),
      title: rendered.title,
      body: rendered.body,
      channelId: rendered.channelId,
      data: {
        notificationId: id,
        category: params.category,
        deepLinkModule: params.deepLinkModule,
        deepLinkId: params.deepLinkId || '',
      },
    });
    if (fcmRes.invalidTokens.length > 0) {
      for (const bad of fcmRes.invalidTokens) {
        await unregisterPushToken(params.userId, bad);
      }
    }
    if (fcmRes.sent > 0) deliveryStatus = 'sent';
    else if (fcmRes.failed > 0) {
      deliveryStatus = 'failed';
      errorMessage = fcmRes.error || 'Push delivery failed';
    } else if (fcmRes.error) {
      errorMessage = fcmRes.error;
    }
  }

  await db
    .update(notificationInbox)
    .set({ deliveryStatus, errorMessage })
    .where(eq(notificationInbox.id, id));

  return {
    delivered: true,
    item: {
      id: row.id,
      category: params.category,
      channelId: rendered.channelId,
      title: row.title,
      body: row.body,
      deepLinkModule: row.deepLinkModule,
      deepLinkId: row.deepLinkId || undefined,
      isRead: false,
      deliveryStatus,
      createdAt: nowIso,
    },
  };
}

export async function listNotificationInbox(
  userId: string,
  limit = 40
): Promise<{ items: NotificationInboxItemDTO[]; unreadCount: number }> {
  const rows = await db
    .select()
    .from(notificationInbox)
    .where(eq(notificationInbox.userId, userId))
    .orderBy(desc(notificationInbox.createdAt))
    .limit(Math.min(100, Math.max(1, limit)));

  const items: NotificationInboxItemDTO[] = rows.map((r) => ({
    id: r.id,
    category: r.category as NotificationCategory,
    channelId: r.channelId as NotificationInboxItemDTO['channelId'],
    title: r.title,
    body: r.body,
    deepLinkModule: r.deepLinkModule,
    deepLinkId: r.deepLinkId || undefined,
    isRead: r.isRead,
    deliveryStatus: r.deliveryStatus as NotificationInboxItemDTO['deliveryStatus'],
    createdAt: r.createdAt,
    readAt: r.readAt || undefined,
  }));

  return {
    items,
    unreadCount: items.filter((i) => !i.isRead).length,
  };
}

export async function markNotificationRead(userId: string, id: string): Promise<void> {
  await db
    .update(notificationInbox)
    .set({ isRead: true, readAt: new Date().toISOString() })
    .where(and(eq(notificationInbox.userId, userId), eq(notificationInbox.id, id)));
}

export async function markAllNotificationsRead(userId: string): Promise<void> {
  await db
    .update(notificationInbox)
    .set({ isRead: true, readAt: new Date().toISOString() })
    .where(and(eq(notificationInbox.userId, userId), eq(notificationInbox.isRead, false)));
}

export async function runScheduledNotificationChecks(): Promise<{ checkedUsers: number; sent: number }> {
  const allUsers = await db.select({ id: users.id }).from(users);
  let sent = 0;
  const now = new Date();
  const nowMs = now.getTime();

  for (const u of allUsers) {
    try {
      const prefs = await getNotificationPreferences(u.id);
      if (!prefs.masterEnabled) continue;
      const { ymd, minutesOfDay } = getZonedClockParts(now, prefs.timezone);

      // 1. Upcoming Calendar Events within configured reminder window
      if (prefs.categories.calendar) {
        const userEvents = await db
          .select()
          .from(events)
          .where(eq(events.userId, u.id));
        const windowMs = Math.max(5, prefs.calendarReminderMinutes) * 60_000;
        for (const evt of userEvents) {
          if (evt.status === 'completed' || evt.status === 'cancelled') continue;
          const startMs = new Date(evt.startTime).getTime();
          if (Number.isNaN(startMs)) continue;
          const diff = startMs - nowMs;
          if (diff > 0 && diff <= windowMs) {
            const timeLabel = new Intl.DateTimeFormat('en-US', {
              timeZone: prefs.timezone,
              hour: 'numeric',
              minute: '2-digit',
            }).format(new Date(evt.startTime));
            const res = await dispatchUserNotification({
              userId: u.id,
              category: 'calendar',
              dedupeKey: `cal:${evt.id}:${evt.startTime.slice(0, 16)}`,
              deepLinkModule: 'calendar',
              deepLinkId: evt.id,
              context: { title: evt.title, timeLabel },
            });
            if (res.delivered) sent++;
          }
        }
      }

      // 2. LeetCode & GitHub streak-at-risk reminders at or after user's streakReminderTime (with restart catch-up)
      const streakTargetMin = parseHmMinutes(prefs.streakReminderTime);
      if (minutesOfDay >= streakTargetMin && minutesOfDay < 23 * 60 + 55) {
        const userHabits = await db
          .select()
          .from(habits)
          .where(eq(habits.userId, u.id));
        for (const h of userHabits) {
          if (!h.alarmEnabled || h.currentCount >= h.targetCount) continue;
          if (h.type === 'leetcode' && prefs.categories.leetcode) {
            const res = await dispatchUserNotification({
              userId: u.id,
              category: 'leetcode',
              dedupeKey: `lc:streak:${ymd}`,
              deepLinkModule: 'habit_alarm',
              context: {
                count: h.currentCount,
                target: h.targetCount,
                streak: h.streak,
              },
            });
            if (res.delivered) sent++;
          } else if (h.type === 'github' && prefs.categories.github) {
            const res = await dispatchUserNotification({
              userId: u.id,
              category: 'github',
              dedupeKey: `gh:streak:${ymd}`,
              deepLinkModule: 'habit_alarm',
              context: {
                count: h.currentCount,
                target: h.targetCount,
                streak: h.streak,
              },
            });
            if (res.delivered) sent++;
          }
        }
      }

      // 3. Upcoming Exam reminders (within 2 days)
      if (prefs.categories.exams) {
        const plans = await db
          .select()
          .from(examPlans)
          .where(eq(examPlans.userId, u.id));
        for (const p of plans) {
          if (p.status !== 'active' || !p.examDate) continue;
          const examMs = new Date(`${p.examDate}T09:00:00`).getTime();
          const daysLeft = Math.ceil((examMs - nowMs) / 86_400_000);
          if (daysLeft >= 0 && daysLeft <= 2) {
            const res = await dispatchUserNotification({
              userId: u.id,
              category: 'exams',
              dedupeKey: `exam:${p.id}:${ymd}`,
              deepLinkModule: 'exam_planner',
              deepLinkId: p.id,
              context: { examName: p.subject, daysLeft },
            });
            if (res.delivered) sent++;
          }
        }
      }

      // 4. CRM OA / Interview reminders within 24h
      if (prefs.categories.crm) {
        const apps = await db
          .select()
          .from(applications)
          .where(eq(applications.userId, u.id));
        for (const app of apps) {
          const checkIso = app.interviewTime || app.oaDeadline;
          if (!checkIso) continue;
          const targetMs = new Date(checkIso).getTime();
          const diff = targetMs - nowMs;
          if (diff > 0 && diff <= 24 * 3600_000) {
            const res = await dispatchUserNotification({
              userId: u.id,
              category: 'crm',
              dedupeKey: `crm:${app.id}:${ymd}`,
              deepLinkModule: 'crm',
              deepLinkId: app.id,
              context: {
                company: app.company,
                title: app.interviewTime ? `Interview: ${app.role}` : `OA Deadline: ${app.role}`,
                timeLabel: checkIso.slice(0, 10),
              },
            });
            if (res.delivered) sent++;
          }
        }
      }
    } catch {
      // isolate per-user failures
    }
  }

  return { checkedUsers: allUsers.length, sent };
}

let notifCronStarted = false;
export function startNotificationScheduler(): void {
  if (notifCronStarted) return;
  notifCronStarted = true;
  // Immediate startup recovery check for any reminders missed during dyno restart
  setTimeout(() => {
    void runScheduledNotificationChecks().catch((err) => {
      console.error('[NotificationScheduler] startup recovery error:', err);
    });
  }, 5000);
  cron.schedule('*/5 * * * *', () => {
    void runScheduledNotificationChecks().catch((err) => {
      console.error('[NotificationScheduler] error:', err);
    });
    // Strictly a no-op while AUTH_VERIFICATION_GRACE_START is unset.
    void import('./campaigns.js')
      .then((m) => m.runVerificationMilestoneTick())
      .catch((err) => {
        console.error('[VerificationMilestone] error:', err);
      });
  });
}
