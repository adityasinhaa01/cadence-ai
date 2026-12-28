import crypto from 'node:crypto';
import { and, eq, inArray } from 'drizzle-orm';
import { db } from '../../db/index.js';
import { notificationInbox, pushTokens, users } from '../../db/schema.js';
import { sendFcmPushToTokens } from './fcm.js';

export type CampaignType = 'app_update' | 'verification_reminder';
export type VerificationMilestone = 'grace_start' | 'days_3' | 'days_1' | 'expired';

export interface CampaignInput {
  type: CampaignType;
  targetVersion?: string;
  milestone?: VerificationMilestone;
  releaseUrl?: string;
  cycleId?: string;
}

export interface CampaignRecipient {
  userId: string;
  email: string;
  tokens: string[];
  hasCompatibleClient: boolean;
  dedupeKey: string;
}

export interface CampaignPreviewResult {
  type: CampaignType;
  dedupeKey: string;
  title: string;
  body: string;
  eligibleUsers: number;
  eligibleDevices: number;
  skippedAlreadySent: number;
  skippedIneligible: number;
  updateFirstFallbackUsers: number;
}

export interface CampaignSendResult extends CampaignPreviewResult {
  sent: number;
  failed: number;
  deactivatedTokens: number;
  error?: string;
}

function compareSemverBasic(a: string, b: string): number | null {
  const parse = (v: string) => {
    const m = v.trim().replace(/^v/i, '').match(/^(\d+)\.(\d+)\.(\d+)/);
    return m ? [Number(m[1]), Number(m[2]), Number(m[3])] : null;
  };
  const pa = parse(a);
  const pb = parse(b);
  if (!pa || !pb) return null;
  for (let i = 0; i < 3; i++) {
    if (pa[i] !== pb[i]) return pa[i] < pb[i] ? -1 : 1;
  }
  return 0;
}

export function isDeviceOutdated(installedVersion: string, targetVersion: string): boolean {
  const cleanInstalled = (installedVersion || '').trim();
  if (!cleanInstalled) return true; // Legacy v0.1.5 and older tokens do not report appVersion yet.
  const cmp = compareSemverBasic(cleanInstalled, targetVersion);
  return cmp === -1;
}

function getGraceCycleId(explicit?: string): string {
  if (explicit && explicit.trim()) return explicit.trim().slice(0, 32);
  const raw = (process.env.AUTH_VERIFICATION_GRACE_START || '').trim();
  if (!raw) return 'manual';
  const parsed = Date.parse(raw);
  if (Number.isNaN(parsed)) return 'manual';
  return new Date(parsed).toISOString().slice(0, 10);
}

function buildCampaignCopy(input: CampaignInput): {
  dedupeKey: string;
  title: string;
  body: string;
  releaseUrl: string;
} {
  const targetVersion = (input.targetVersion || '0.1.6').trim().replace(/^v/i, '');
  const releaseUrl =
    (input.releaseUrl || '').trim() ||
    `https://github.com/adityasinhaa01/cadence-ai/releases/tag/v${targetVersion}`;

  if (input.type === 'app_update') {
    return {
      dedupeKey: `campaign:app_update:v${targetVersion}`,
      title: `Cadence v${targetVersion} is available`,
      body: 'Install the latest release for security improvements, email verification, and bug fixes.',
      releaseUrl,
    };
  }

  const milestone = input.milestone || 'grace_start';
  const copyByMilestone: Record<VerificationMilestone, { title: string; body: string }> = {
    grace_start: {
      title: 'Action required: Verify your Cadence email',
      body: 'Please verify your email address within 7 days to maintain uninterrupted access.',
    },
    days_3: {
      title: 'Reminder: 3 days left to verify your email',
      body: 'Verify your Cadence email address within 3 days to keep full account access.',
    },
    days_1: {
      title: 'Final reminder: 1 day left to verify your email',
      body: 'Please verify your Cadence email address today to avoid temporary access restriction.',
    },
    expired: {
      title: 'Email verification required to access Cadence',
      body: 'The verification grace period has ended. Verify your email address to restore access.',
    },
  };

  const cycleId = getGraceCycleId(input.cycleId);
  return {
    dedupeKey: `campaign:email_verify:${cycleId}:${milestone}`,
    ...copyByMilestone[milestone],
    releaseUrl,
  };
}

async function resolveRecipients(input: CampaignInput): Promise<{
  copy: ReturnType<typeof buildCampaignCopy>;
  recipients: CampaignRecipient[];
  skippedAlreadySent: number;
  skippedIneligible: number;
  updateFirstFallbackUsers: number;
}> {
  const copy = buildCampaignCopy(input);
  const targetVersion = (input.targetVersion || '0.1.6').trim().replace(/^v/i, '');

  const [allUsers, allTokens, existingInbox] = await Promise.all([
    db.select({ id: users.id, email: users.email, emailVerified: users.emailVerified }).from(users),
    db.select().from(pushTokens).where(eq(pushTokens.active, true)),
    db
      .select({
        userId: notificationInbox.userId,
        deliveryStatus: notificationInbox.deliveryStatus,
      })
      .from(notificationInbox)
      .where(eq(notificationInbox.dedupeKey, copy.dedupeKey)),
  ]);

  const alreadySentUsers = new Set(
    existingInbox
      .filter((r) => r.deliveryStatus === 'sent' || r.deliveryStatus === 'queued')
      .map((r) => r.userId)
  );
  const tokensByUser = new Map<string, typeof allTokens>();
  for (const t of allTokens) {
    const list = tokensByUser.get(t.userId) || [];
    list.push(t);
    tokensByUser.set(t.userId, list);
  }

  const recipients: CampaignRecipient[] = [];
  let skippedAlreadySent = 0;
  let skippedIneligible = 0;
  let updateFirstFallbackUsers = 0;

  for (const u of allUsers) {
    const userTokens = tokensByUser.get(u.id) || [];
    if (userTokens.length === 0) {
      skippedIneligible += 1;
      continue;
    }

    if (input.type === 'verification_reminder' && u.emailVerified) {
      skippedIneligible += 1;
      continue;
    }

    const eligibleTokens =
      input.type === 'app_update'
        ? userTokens.filter((t) => isDeviceOutdated(t.appVersion, targetVersion))
        : userTokens;

    if (eligibleTokens.length === 0) {
      skippedIneligible += 1;
      continue;
    }

    if (alreadySentUsers.has(u.id)) {
      skippedAlreadySent += 1;
      continue;
    }

    const hasCompatibleClient = eligibleTokens.some((t) => !isDeviceOutdated(t.appVersion, '0.1.6'));
    if (input.type === 'verification_reminder' && !hasCompatibleClient) {
      updateFirstFallbackUsers += 1;
    }

    recipients.push({
      userId: u.id,
      email: u.email,
      tokens: eligibleTokens.map((t) => t.token),
      hasCompatibleClient,
      dedupeKey: copy.dedupeKey,
    });
  }

  return {
    copy,
    recipients,
    skippedAlreadySent,
    skippedIneligible,
    updateFirstFallbackUsers,
  };
}

export async function previewCampaign(input: CampaignInput): Promise<CampaignPreviewResult> {
  const { copy, recipients, skippedAlreadySent, skippedIneligible, updateFirstFallbackUsers } =
    await resolveRecipients(input);

  return {
    type: input.type,
    dedupeKey: copy.dedupeKey,
    title: copy.title,
    body: copy.body,
    eligibleUsers: recipients.length,
    eligibleDevices: recipients.reduce((acc, r) => acc + r.tokens.length, 0),
    skippedAlreadySent,
    skippedIneligible,
    updateFirstFallbackUsers,
  };
}

export async function checkReleaseAssetAvailable(
  targetVersionOrUrl: string,
  explicitUrl?: string
): Promise<boolean> {
  // Check actual GitHub release APK asset via the Releases API (not just HTML page availability).
  const isVersion = /^\d+\.\d+\.\d+/.test(targetVersionOrUrl.trim().replace(/^v/i, ''));
  if (isVersion && !explicitUrl) {
    const cleanVer = targetVersionOrUrl.trim().replace(/^v/i, '');
    try {
      const apiRes = await fetch(
        `https://api.github.com/repos/adityasinhaa01/cadence-ai/releases/tags/v${cleanVer}`,
        {
          headers: { Accept: 'application/vnd.github+json' },
          signal: AbortSignal.timeout(6_000),
        }
      );
      if (!apiRes.ok) return false;
      const json = (await apiRes.json()) as {
        draft?: boolean;
        assets?: Array<{ name?: string; size?: number }>;
      };
      if (json.draft) return false;
      return Boolean(
        json.assets?.some((a) => typeof a.name === 'string' && a.name.endsWith('.apk') && (a.size || 0) > 0)
      );
    } catch {
      return false;
    }
  }
  const url = explicitUrl || targetVersionOrUrl;
  try {
    const res = await fetch(url, {
      method: 'HEAD',
      redirect: 'follow',
      signal: AbortSignal.timeout(6_000),
    });
    return res.ok;
  } catch {
    return false;
  }
}

export interface CampaignHistoryItem {
  dedupeKey: string;
  title: string;
  total: number;
  sent: number;
  failed: number;
  lastSentAt: string;
}

export async function getCampaignHistory(): Promise<CampaignHistoryItem[]> {
  const rows = await db
    .select({
      dedupeKey: notificationInbox.dedupeKey,
      title: notificationInbox.title,
      deliveryStatus: notificationInbox.deliveryStatus,
      createdAt: notificationInbox.createdAt,
    })
    .from(notificationInbox);

  const grouped = new Map<string, CampaignHistoryItem>();
  for (const r of rows) {
    if (!r.dedupeKey.startsWith('campaign:')) continue;
    const item = grouped.get(r.dedupeKey) || {
      dedupeKey: r.dedupeKey,
      title: r.title,
      total: 0,
      sent: 0,
      failed: 0,
      lastSentAt: r.createdAt,
    };
    item.total += 1;
    if (r.deliveryStatus === 'sent') item.sent += 1;
    if (r.deliveryStatus === 'failed') item.failed += 1;
    if (r.createdAt > item.lastSentAt) item.lastSentAt = r.createdAt;
    grouped.set(r.dedupeKey, item);
  }
  return Array.from(grouped.values()).sort((a, b) => b.lastSentAt.localeCompare(a.lastSentAt));
}

/**
 * Automatic verification milestone scheduler tick.
 * Strictly a no-op while AUTH_VERIFICATION_GRACE_START is unset or invalid.
 */
export async function runVerificationMilestoneTick(): Promise<CampaignSendResult | null> {
  const { getVerificationGraceStatus } = await import('../auth.js');
  const grace = getVerificationGraceStatus();
  if (!grace.active) return null;

  let milestone: VerificationMilestone;
  if (grace.expired) {
    milestone = 'expired';
  } else if (grace.daysRemaining <= 1) {
    milestone = 'days_1';
  } else if (grace.daysRemaining <= 3) {
    milestone = 'days_3';
  } else {
    milestone = 'grace_start';
  }

  return sendCampaign({ type: 'verification_reminder', milestone });
}

export async function sendCampaign(
  input: CampaignInput,
  deps?: {
    sender?: typeof sendFcmPushToTokens;
    skipAssetCheck?: boolean;
  }
): Promise<CampaignSendResult> {
  const sender = deps?.sender || sendFcmPushToTokens;
  const { copy, recipients, skippedAlreadySent, skippedIneligible, updateFirstFallbackUsers } =
    await resolveRecipients(input);

  // Verify actual GitHub release asset exists before sending any app_update campaign.
  if (input.type === 'app_update' && !deps?.skipAssetCheck) {
    const available = await checkReleaseAssetAvailable(
      input.releaseUrl ? input.releaseUrl : input.targetVersion || '0.1.6',
      input.releaseUrl
    );
    if (!available) {
      return {
        type: input.type,
        dedupeKey: copy.dedupeKey,
        title: copy.title,
        body: copy.body,
        eligibleUsers: recipients.length,
        eligibleDevices: recipients.reduce((acc, r) => acc + r.tokens.length, 0),
        skippedAlreadySent,
        skippedIneligible,
        updateFirstFallbackUsers,
        sent: 0,
        failed: 0,
        deactivatedTokens: 0,
        error: `Release asset is not available yet at ${copy.releaseUrl}. Aborting campaign.`,
      };
    }
  }

  let sent = 0;
  let failed = 0;
  let deactivatedTokens = 0;
  const now = new Date().toISOString();

  for (const r of recipients) {
    // Persistent deduplication claim in notification_inbox (unique on user_id + dedupe_key).
    // Allows retrying a previously failed delivery without duplicating sent/queued entries.
    const inboxId = `ntf-${crypto.randomUUID()}`;
    const existingRows = await db
      .select({ id: notificationInbox.id, deliveryStatus: notificationInbox.deliveryStatus })
      .from(notificationInbox)
      .where(
        and(
          eq(notificationInbox.userId, r.userId),
          eq(notificationInbox.dedupeKey, copy.dedupeKey)
        )
      )
      .limit(1);

    let claimedId = inboxId;
    if (existingRows[0]) {
      if (existingRows[0].deliveryStatus !== 'failed') {
        continue;
      }
      claimedId = existingRows[0].id;
      await db
        .update(notificationInbox)
        .set({ deliveryStatus: 'queued', errorMessage: '' })
        .where(eq(notificationInbox.id, claimedId));
    } else {
      const inserted = await db
        .insert(notificationInbox)
        .values({
          id: inboxId,
          userId: r.userId,
          category: 'system',
          channelId: 'system',
          title: copy.title,
          body:
            input.type === 'verification_reminder' && !r.hasCompatibleClient
              ? 'Please update Cadence to v0.1.6 to verify your email address and secure your account.'
              : copy.body,
          deepLinkModule:
            input.type === 'verification_reminder' && r.hasCompatibleClient
              ? 'verify_email'
              : 'settings',
          deepLinkId: copy.dedupeKey,
          dedupeKey: copy.dedupeKey,
          isRead: false,
          deliveryStatus: 'queued',
          errorMessage: '',
          createdAt: now,
          readAt: '',
        })
        .onConflictDoNothing()
        .returning({ id: notificationInbox.id });

      if (inserted.length === 0) {
        continue;
      }
    }

    const bodyText =
      input.type === 'verification_reminder' && !r.hasCompatibleClient
        ? 'Please update Cadence to v0.1.6 to verify your email address and secure your account.'
        : copy.body;

    const dataPayload: Record<string, string> =
      input.type === 'app_update' || !r.hasCompatibleClient
        ? {
            deepLinkModule: 'app_update',
            externalUrl: copy.releaseUrl,
            campaignKey: copy.dedupeKey,
          }
        : {
            deepLinkModule: 'verify_email',
            campaignKey: copy.dedupeKey,
          };

    const res = await sender({
      tokens: r.tokens,
      title: copy.title,
      body: bodyText,
      channelId: 'system',
      data: dataPayload,
    });

    sent += res.sent;
    failed += res.failed;

    if (res.invalidTokens.length > 0) {
      await db
        .update(pushTokens)
        .set({ active: false, updatedAt: new Date().toISOString() })
        .where(and(eq(pushTokens.userId, r.userId), inArray(pushTokens.token, res.invalidTokens)));
      deactivatedTokens += res.invalidTokens.length;
    }

    await db
      .update(notificationInbox)
      .set({
        deliveryStatus: res.sent > 0 ? 'sent' : 'failed',
        errorMessage: res.error || '',
      })
      .where(eq(notificationInbox.id, claimedId));
  }

  return {
    type: input.type,
    dedupeKey: copy.dedupeKey,
    title: copy.title,
    body: copy.body,
    eligibleUsers: recipients.length,
    eligibleDevices: recipients.reduce((acc, r) => acc + r.tokens.length, 0),
    skippedAlreadySent,
    skippedIneligible,
    updateFirstFallbackUsers,
    sent,
    failed,
    deactivatedTokens,
  };
}
