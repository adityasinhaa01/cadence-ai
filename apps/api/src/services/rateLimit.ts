import { eq, sql } from 'drizzle-orm';
import { db } from '../db/index.js';
import { authRateLimits } from '../db/schema.js';

export interface RateLimitResult {
  allowed: boolean;
  count: number;
  limit: number;
  retryAfterSeconds: number;
}

/**
 * Atomic, persistent DB-backed sliding/fixed window rate limiter.
 * Uses a single INSERT ... ON CONFLICT DO UPDATE statement so concurrent
 * requests cannot bypass the configured limit across async yields.
 */
export async function consumeRateLimit(params: {
  key: string;
  limit: number;
  windowMs: number;
  nowMs?: number;
}): Promise<RateLimitResult> {
  const nowMs = params.nowMs ?? Date.now();
  const nowIso = new Date(nowMs).toISOString();
  const expiresIso = new Date(nowMs + params.windowMs).toISOString();

  await db
    .insert(authRateLimits)
    .values({
      key: params.key,
      count: 1,
      windowStart: nowIso,
      expiresAt: expiresIso,
    })
    .onConflictDoUpdate({
      target: authRateLimits.key,
      set: {
        count: sql`CASE WHEN ${authRateLimits.expiresAt} <= ${nowIso} THEN 1 ELSE ${authRateLimits.count} + 1 END`,
        windowStart: sql`CASE WHEN ${authRateLimits.expiresAt} <= ${nowIso} THEN ${nowIso} ELSE ${authRateLimits.windowStart} END`,
        expiresAt: sql`CASE WHEN ${authRateLimits.expiresAt} <= ${nowIso} THEN ${expiresIso} ELSE ${authRateLimits.expiresAt} END`,
      },
    });

  const [row] = await db
    .select()
    .from(authRateLimits)
    .where(eq(authRateLimits.key, params.key));

  const count = row?.count ?? 1;
  const expiresMs = row ? new Date(row.expiresAt).getTime() : nowMs + params.windowMs;
  const retryAfterSeconds = Math.max(1, Math.ceil((expiresMs - nowMs) / 1000));

  return {
    allowed: count <= params.limit,
    count,
    limit: params.limit,
    retryAfterSeconds,
  };
}

export async function getEmailDailyLimit(): Promise<number> {
  const raw = Number(process.env.EMAIL_DAILY_LIMIT || 400);
  if (!Number.isFinite(raw) || raw < 1) return 400;
  return Math.floor(raw);
}

/**
 * Reserves one slot in the persistent global daily email sending budget
 * (UTC day key). Protects free Gmail SMTP quotas against abuse.
 */
export async function consumeDailyEmailBudget(nowMs = Date.now()): Promise<RateLimitResult> {
  const dayKey = new Date(nowMs).toISOString().slice(0, 10);
  const limit = await getEmailDailyLimit();
  return consumeRateLimit({
    key: `global:email_daily:${dayKey}`,
    limit,
    windowMs: 24 * 60 * 60 * 1000,
    nowMs,
  });
}

export async function resetRateLimitKey(key: string): Promise<void> {
  await db.delete(authRateLimits).where(eq(authRateLimits.key, key));
}
