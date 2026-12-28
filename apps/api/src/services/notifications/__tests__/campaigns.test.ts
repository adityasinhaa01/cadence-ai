import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { eq } from 'drizzle-orm';

const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'cadence-campaign-test-'));
process.env.DATABASE_URL = path.join(tmpDir, 'campaigns.db');
process.env.TURSO_DATABASE_URL = '';

let dbModule: typeof import('../../../db/index.js');
let schemaModule: typeof import('../../../db/schema.js');
let campaigns: typeof import('../campaigns.js');

beforeAll(async () => {
  dbModule = await import('../../../db/index.js');
  schemaModule = await import('../../../db/schema.js');
  campaigns = await import('../campaigns.js');
  await dbModule.initDatabase();
});

beforeEach(async () => {
  await dbModule.db.delete(schemaModule.notificationInbox);
  await dbModule.db.delete(schemaModule.pushTokens);
  await dbModule.db.delete(schemaModule.users);
});

afterAll(() => {
  fs.rmSync(tmpDir, { recursive: true, force: true });
});

describe('FCM Update & Email Verification Campaigns', () => {
  it('targets only outdated devices, deactivates stale tokens, and deduplicates across reruns', async () => {
    const now = new Date().toISOString();
    await dbModule.db.insert(schemaModule.users).values([
      {
        id: 'u-old',
        name: 'Old Device',
        email: 'old@example.com',
        passwordHash: 'hash',
        initials: 'OD',
        role: 'user',
        emailVerified: true,
        emailVerifiedAt: now,
        createdAt: now,
      },
      {
        id: 'u-new',
        name: 'New Device',
        email: 'new@example.com',
        passwordHash: 'hash',
        initials: 'ND',
        role: 'user',
        emailVerified: true,
        emailVerifiedAt: now,
        createdAt: now,
      },
    ]);
    await dbModule.db.insert(schemaModule.pushTokens).values([
      {
        id: 't-old',
        userId: 'u-old',
        token: 'tok-old-device-123456',
        platform: 'android',
        deviceName: 'Old Phone',
        appVersion: '0.1.5',
        active: true,
        createdAt: now,
        updatedAt: now,
      },
      {
        id: 't-stale',
        userId: 'u-old',
        token: 'tok-stale-device-123456',
        platform: 'android',
        deviceName: 'Stale Phone',
        appVersion: '',
        active: true,
        createdAt: now,
        updatedAt: now,
      },
      {
        id: 't-new',
        userId: 'u-new',
        token: 'tok-new-device-123456',
        platform: 'android',
        deviceName: 'Updated Phone',
        appVersion: '0.1.6',
        active: true,
        createdAt: now,
        updatedAt: now,
      },
    ]);

    const preview = await campaigns.previewCampaign({
      type: 'app_update',
      targetVersion: '0.1.6',
    });
    expect(preview.eligibleUsers).toBe(1);
    expect(preview.eligibleDevices).toBe(2);

    const calls: Array<Record<string, unknown>> = [];
    const sendRes = await campaigns.sendCampaign(
      { type: 'app_update', targetVersion: '0.1.6' },
      {
        skipAssetCheck: true,
        sender: async (p) => {
          calls.push(p as unknown as Record<string, unknown>);
          return {
            sent: 1,
            failed: 1,
            invalidTokens: ['tok-stale-device-123456'],
          };
        },
      }
    );
    expect(sendRes.sent).toBe(1);
    expect(sendRes.deactivatedTokens).toBe(1);
    expect(calls.length).toBe(1);

    // Stale token was marked inactive
    const [staleRow] = await dbModule.db
      .select()
      .from(schemaModule.pushTokens)
      .where(eq(schemaModule.pushTokens.id, 't-stale'));
    expect(Boolean(staleRow?.active)).toBe(false);

    // Rerunning same campaign sends zero duplicates
    const secondRes = await campaigns.sendCampaign(
      { type: 'app_update', targetVersion: '0.1.6' },
      { skipAssetCheck: true, sender: async () => ({ sent: 1, failed: 0, invalidTokens: [] }) }
    );
    expect(secondRes.eligibleUsers).toBe(0);
    expect(secondRes.skippedAlreadySent).toBe(1);
    expect(secondRes.sent).toBe(0);
  });

  it('sends verification reminders only to unverified accounts with update-first fallback for older clients', async () => {
    const now = new Date().toISOString();
    await dbModule.db.insert(schemaModule.users).values([
      {
        id: 'u-verified',
        name: 'Verified',
        email: 'verified@example.com',
        passwordHash: 'hash',
        initials: 'VR',
        role: 'user',
        emailVerified: true,
        emailVerifiedAt: now,
        createdAt: now,
      },
      {
        id: 'u-unverified-old',
        name: 'Unverified Old',
        email: 'unv-old@example.com',
        passwordHash: 'hash',
        initials: 'UO',
        role: 'user',
        emailVerified: false,
        emailVerifiedAt: '',
        createdAt: now,
      },
      {
        id: 'u-unverified-new',
        name: 'Unverified New',
        email: 'unv-new@example.com',
        passwordHash: 'hash',
        initials: 'UN',
        role: 'user',
        emailVerified: false,
        emailVerifiedAt: '',
        createdAt: now,
      },
    ]);
    await dbModule.db.insert(schemaModule.pushTokens).values([
      {
        id: 'tv',
        userId: 'u-verified',
        token: 'tok-verified-123456',
        platform: 'android',
        deviceName: 'Phone V',
        appVersion: '0.1.6',
        active: true,
        createdAt: now,
        updatedAt: now,
      },
      {
        id: 'tuo',
        userId: 'u-unverified-old',
        token: 'tok-unv-old-123456',
        platform: 'android',
        deviceName: 'Phone UO',
        appVersion: '0.1.5',
        active: true,
        createdAt: now,
        updatedAt: now,
      },
      {
        id: 'tun',
        userId: 'u-unverified-new',
        token: 'tok-unv-new-123456',
        platform: 'android',
        deviceName: 'Phone UN',
        appVersion: '0.1.6',
        active: true,
        createdAt: now,
        updatedAt: now,
      },
    ]);

    const preview = await campaigns.previewCampaign({
      type: 'verification_reminder',
      milestone: 'days_3',
    });
    expect(preview.eligibleUsers).toBe(2);
    expect(preview.updateFirstFallbackUsers).toBe(1);

    const payloads: Array<{ body: string; data?: Record<string, string> }> = [];
    const sendRes = await campaigns.sendCampaign(
      { type: 'verification_reminder', milestone: 'days_3' },
      {
        sender: async (p) => {
          payloads.push({ body: p.body, data: p.data });
          return { sent: p.tokens.length, failed: 0, invalidTokens: [] };
        },
      }
    );
    expect(sendRes.sent).toBe(2);
    expect(payloads.some((p) => p.data?.deepLinkModule === 'verify_email')).toBe(true);
    expect(payloads.some((p) => p.data?.externalUrl?.includes('releases/tag/v0.1.6'))).toBe(true);

    // Separate migration cycle gets a fresh dedupe key and can send again
    const nextCycle = await campaigns.previewCampaign({
      type: 'verification_reminder',
      milestone: 'days_3',
      cycleId: '2027-02-01',
    });
    expect(nextCycle.eligibleUsers).toBe(2);
    expect(nextCycle.dedupeKey).toContain('2027-02-01');
  });

  it('aborts app_update campaign when release asset URL is unavailable', async () => {
    const res = await campaigns.sendCampaign({
      type: 'app_update',
      targetVersion: '9.9.9',
      releaseUrl: 'https://invalid.local.test/nonexistent-asset.apk',
    });
    expect(res.sent).toBe(0);
    expect(res.error).toContain('not available');
  });
});
