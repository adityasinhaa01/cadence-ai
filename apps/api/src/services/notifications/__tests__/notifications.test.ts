import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { renderNotificationMessage } from '../templates.js';

const tmpDbPath = path.join(
  os.tmpdir(),
  `cadence-notif-test-${process.pid}-${Date.now()}-${Math.random().toString(36).slice(2, 7)}.db`
);
process.env.DATABASE_URL = tmpDbPath;
delete process.env.TURSO_DATABASE_URL;
delete process.env.TURSO_AUTH_TOKEN;

let dbModule: typeof import('../../../db/index.js');
let schemaModule: typeof import('../../../db/schema.js');
let engineModule: typeof import('../engine.js');

describe('Cadence Notification Engine & Templates', () => {
  const userId = `usr-notif-${Date.now()}`;

  beforeAll(async () => {
    dbModule = await import('../../../db/index.js');
    schemaModule = await import('../../../db/schema.js');
    engineModule = await import('../engine.js');

    await dbModule.initDatabase();
    await dbModule.db
      .insert(schemaModule.users)
      .values({
        id: userId,
        name: 'Notif Tester',
        email: `notif-${Date.now()}@test.local`,
        passwordHash: 'hash',
        initials: 'NT',
        role: 'user',
        createdAt: new Date().toISOString(),
      })
      .onConflictDoNothing();
  });

  afterAll(() => {
    try {
      if (fs.existsSync(tmpDbPath)) fs.unlinkSync(tmpDbPath);
    } catch {
      // ignore
    }
  });

  it('renders witty, friendly, and professional templates using real contextual counts', () => {
    const witty = renderNotificationMessage('leetcode', 'witty', {
      count: 0,
      target: 1,
      streak: 5,
      variantSeed: 0,
    });
    expect(witty.title).toContain('5d LeetCode streak');
    expect(witty.channelId).toBe('coding');

    const pro = renderNotificationMessage('jobs', 'professional', { count: 4 });
    expect(pro.title).toBe('4 New High-Match Jobs');
    expect(pro.channelId).toBe('jobs');

    const friendly = renderNotificationMessage('exams', 'friendly', {
      examName: 'Operating Systems',
      daysLeft: 1,
    });
    expect(friendly.title).toContain('Operating Systems');
    expect(friendly.channelId).toBe('exams');
  });

  it('evaluates overnight quiet hours accurately in user timezone', () => {
    // 23:30 IST = 18:00 UTC -> inside 23:00..07:00 IST
    const nightUtc = new Date('2026-12-27T18:00:00.000Z');
    expect(engineModule.isInQuietHours(nightUtc, '23:00', '07:00', 'Asia/Kolkata')).toBe(true);

    // 14:00 IST = 08:30 UTC -> outside 23:00..07:00 IST
    const dayUtc = new Date('2026-12-27T08:30:00.000Z');
    expect(engineModule.isInQuietHours(dayUtc, '23:00', '07:00', 'Asia/Kolkata')).toBe(false);
  });

  it('deduplicates notifications by dedupeKey and tracks inbox read states', async () => {
    const first = await engineModule.dispatchUserNotification({
      userId,
      category: 'tasks',
      dedupeKey: 'task:dedupe-1',
      deepLinkModule: 'todo',
      context: { count: 2, title: 'Revise OS' },
      bypassQuietHours: true,
    });
    expect(first.delivered).toBe(true);
    expect(first.item?.title).toBeTruthy();

    const duplicate = await engineModule.dispatchUserNotification({
      userId,
      category: 'tasks',
      dedupeKey: 'task:dedupe-1',
      deepLinkModule: 'todo',
      context: { count: 2, title: 'Revise OS' },
      bypassQuietHours: true,
    });
    expect(duplicate.delivered).toBe(false);
    expect(duplicate.skippedReason).toBe('deduplicated');

    const inbox1 = await engineModule.listNotificationInbox(userId);
    expect(inbox1.unreadCount).toBe(1);

    await engineModule.markAllNotificationsRead(userId);
    const inbox2 = await engineModule.listNotificationInbox(userId);
    expect(inbox2.unreadCount).toBe(0);
  });

  it('registers push tokens and deactivates them on unregister/logout', async () => {
    const dev = await engineModule.registerPushToken({
      userId,
      token: 'fcm-token-abc-123456',
      platform: 'android',
      deviceName: 'Pixel 8',
    });
    expect(dev.active).toBe(true);

    await engineModule.unregisterPushToken(userId, 'fcm-token-abc-123456');
    const rows = await dbModule.db
      .select()
      .from(schemaModule.pushTokens)
      .where(
        (await import('drizzle-orm')).eq(schemaModule.pushTokens.id, dev.id)
      );
    expect(rows[0]?.active).toBe(false);
  });

  it('suppresses reminders when category is disabled or daily cap is reached', async () => {
    await engineModule.saveNotificationPreferences(userId, {
      maxPerDay: 1,
      categories: {
        ...engineModule.DEFAULT_NOTIFICATION_PREFERENCES.categories,
        github: false,
      },
    });

    const catDisabled = await engineModule.dispatchUserNotification({
      userId,
      category: 'github',
      dedupeKey: 'gh:disabled-test',
      deepLinkModule: 'habit_alarm',
      bypassQuietHours: true,
    });
    expect(catDisabled.delivered).toBe(false);
    expect(catDisabled.skippedReason).toBe('category_disabled');

    // Already sent 1 notification earlier in the day -> maxPerDay=1 caps the next one
    const capped = await engineModule.dispatchUserNotification({
      userId,
      category: 'leetcode',
      dedupeKey: 'lc:cap-test',
      deepLinkModule: 'habit_alarm',
      bypassQuietHours: true,
    });
    expect(capped.delivered).toBe(false);
    expect(capped.skippedReason).toBe('daily_cap_reached');
  });

  it('claims notification dispatch atomically under concurrent calls', async () => {
    await engineModule.saveNotificationPreferences(userId, {
      maxPerDay: 20,
      categories: { ...engineModule.DEFAULT_NOTIFICATION_PREFERENCES.categories },
    });

    const results = await Promise.all(
      Array.from({ length: 5 }, () =>
        engineModule.dispatchUserNotification({
          userId,
          category: 'calendar',
          dedupeKey: 'cal:concurrent-claim-1',
          deepLinkModule: 'calendar',
          context: { title: 'OS Exam', timeLabel: '10:00 AM' },
          bypassQuietHours: true,
        })
      )
    );

    const deliveredCount = results.filter((r) => r.delivered).length;
    const dedupedCount = results.filter((r) => r.skippedReason === 'deduplicated').length;
    expect(deliveredCount).toBe(1);
    expect(dedupedCount).toBe(4);
  });
});
