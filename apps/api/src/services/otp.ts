import crypto from 'node:crypto';
import { and, desc, eq, gt, sql } from 'drizzle-orm';
import { db } from '../db/index.js';
import { emailVerificationCodes } from '../db/schema.js';
import { consumeRateLimit } from './rateLimit.js';

export type OtpPurpose = 'verify_signup' | 'verify_email' | 'reset_password' | 'change_email';

export const OTP_EXPIRY_MS = 10 * 60 * 1000; // 10 minutes
export const OTP_RESEND_COOLDOWN_SECONDS = 60;
export const OTP_MAX_ATTEMPTS = 5;
export const OTP_MAX_REQUESTS_PER_EMAIL_PER_HOUR = 5;

let ephemeralDevSecret: string | null = null;

function getOtpSecret(): string {
  const configured = (process.env.AUTH_OTP_SECRET || '').trim();
  if (configured.length >= 16) {
    return configured;
  }
  if (process.env.NODE_ENV === 'production') {
    throw new Error('AUTH_OTP_SECRET must be set to at least 16 characters in production.');
  }
  if (!ephemeralDevSecret) {
    ephemeralDevSecret = crypto.randomBytes(32).toString('hex');
  }
  return ephemeralDevSecret;
}

export function generateOtpCode(): string {
  return String(crypto.randomInt(100000, 1000000));
}

export function hashOtpCode(params: {
  email: string;
  purpose: OtpPurpose;
  code: string;
}): string {
  const secret = getOtpSecret();
  const payload = `${params.purpose}:${params.email.toLowerCase().trim()}:${params.code.trim()}`;
  return crypto.createHmac('sha256', secret).update(payload).digest('hex');
}

function constantTimeHexEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  try {
    return crypto.timingSafeEqual(Buffer.from(a, 'hex'), Buffer.from(b, 'hex'));
  } catch {
    return false;
  }
}

export type IssueOtpResult =
  | { ok: true; code: string; id: string; expiresAt: string }
  | {
      ok: false;
      errorCode: 'COOLDOWN' | 'EMAIL_RATE_LIMITED' | 'CONFIG_ERROR';
      retryAfterSeconds: number;
      errorMessage: string;
    };

export async function issueOtpChallenge(params: {
  email: string;
  purpose: OtpPurpose;
  userId?: string;
  pendingId?: string;
  skipCooldown?: boolean;
}): Promise<IssueOtpResult> {
  const normalizedEmail = params.email.toLowerCase().trim();
  const nowMs = Date.now();
  const nowIso = new Date(nowMs).toISOString();

  // Fail securely if secret missing in production before mutating DB.
  try {
    getOtpSecret();
  } catch (err) {
    return {
      ok: false,
      errorCode: 'CONFIG_ERROR',
      retryAfterSeconds: 60,
      errorMessage: err instanceof Error ? err.message : 'OTP configuration error.',
    };
  }

  // Per-email hourly cap
  const hourlyLimit = await consumeRateLimit({
    key: `email:otp_send:${params.purpose}:${normalizedEmail}`,
    limit: OTP_MAX_REQUESTS_PER_EMAIL_PER_HOUR,
    windowMs: 60 * 60 * 1000,
    nowMs,
  });
  if (!hourlyLimit.allowed) {
    return {
      ok: false,
      errorCode: 'EMAIL_RATE_LIMITED',
      retryAfterSeconds: hourlyLimit.retryAfterSeconds,
      errorMessage: 'Too many verification code requests. Please try again later.',
    };
  }

  // Enforce 60s resend cooldown unless explicitly skipped (e.g. brand-new signup)
  if (!params.skipCooldown) {
    const [latest] = await db
      .select({ createdAt: emailVerificationCodes.createdAt })
      .from(emailVerificationCodes)
      .where(
        and(
          eq(emailVerificationCodes.email, normalizedEmail),
          eq(emailVerificationCodes.purpose, params.purpose)
        )
      )
      .orderBy(desc(emailVerificationCodes.createdAt))
      .limit(1);

    if (latest) {
      const elapsedSeconds = Math.floor((nowMs - new Date(latest.createdAt).getTime()) / 1000);
      if (elapsedSeconds < OTP_RESEND_COOLDOWN_SECONDS) {
        const remaining = OTP_RESEND_COOLDOWN_SECONDS - elapsedSeconds;
        return {
          ok: false,
          errorCode: 'COOLDOWN',
          retryAfterSeconds: remaining,
          errorMessage: `Please wait ${remaining} seconds before requesting another code.`,
        };
      }
    }
  }

  // Invalidate any previous unused OTPs for this email + purpose
  await db
    .update(emailVerificationCodes)
    .set({ consumedAt: nowIso })
    .where(
      and(
        eq(emailVerificationCodes.email, normalizedEmail),
        eq(emailVerificationCodes.purpose, params.purpose),
        eq(emailVerificationCodes.consumedAt, '')
      )
    );

  const id = `otp-${crypto.randomUUID()}`;
  const code = generateOtpCode();
  const codeHash = hashOtpCode({ email: normalizedEmail, purpose: params.purpose, code });
  const expiresAt = new Date(nowMs + OTP_EXPIRY_MS).toISOString();

  await db.insert(emailVerificationCodes).values({
    id,
    userId: params.userId || '',
    pendingId: params.pendingId || '',
    email: normalizedEmail,
    purpose: params.purpose,
    codeHash,
    attempts: 0,
    maxAttempts: OTP_MAX_ATTEMPTS,
    expiresAt,
    consumedAt: '',
    createdAt: nowIso,
  });

  return { ok: true, code, id, expiresAt };
}

export async function invalidateOtpChallenge(id: string): Promise<void> {
  await db
    .update(emailVerificationCodes)
    .set({ consumedAt: new Date().toISOString() })
    .where(and(eq(emailVerificationCodes.id, id), eq(emailVerificationCodes.consumedAt, '')));
}

export type VerifyOtpResult =
  | { ok: true; recordId: string; userId: string; pendingId: string }
  | {
      ok: false;
      errorCode: 'INVALID_OTP' | 'EXPIRED_OTP' | 'TOO_MANY_ATTEMPTS' | 'NOT_FOUND';
      errorMessage: string;
      remainingAttempts?: number;
    };

/**
 * Verifies an OTP challenge using constant-time HMAC comparison and atomically
 * consumes it so concurrent requests cannot replay the same code.
 */
export async function verifyAndConsumeOtp(params: {
  email: string;
  purpose: OtpPurpose;
  code: string;
}): Promise<VerifyOtpResult> {
  const normalizedEmail = params.email.toLowerCase().trim();
  const nowIso = new Date().toISOString();

  const [challenge] = await db
    .select()
    .from(emailVerificationCodes)
    .where(
      and(
        eq(emailVerificationCodes.email, normalizedEmail),
        eq(emailVerificationCodes.purpose, params.purpose),
        eq(emailVerificationCodes.consumedAt, '')
      )
    )
    .orderBy(desc(emailVerificationCodes.createdAt))
    .limit(1);

  if (!challenge) {
    return {
      ok: false,
      errorCode: 'NOT_FOUND',
      errorMessage: 'No active verification code found. Please request a new code.',
    };
  }

  if (challenge.expiresAt <= nowIso) {
    await db
      .update(emailVerificationCodes)
      .set({ consumedAt: nowIso })
      .where(
        and(eq(emailVerificationCodes.id, challenge.id), eq(emailVerificationCodes.consumedAt, ''))
      );
    return {
      ok: false,
      errorCode: 'EXPIRED_OTP',
      errorMessage: 'This verification code has expired. Please request a new one.',
    };
  }

  if (challenge.attempts >= challenge.maxAttempts) {
    return {
      ok: false,
      errorCode: 'TOO_MANY_ATTEMPTS',
      errorMessage: 'Too many invalid attempts. Please request a new verification code.',
      remainingAttempts: 0,
    };
  }

  // Atomically reserve an attempt slot before comparing.
  const [attemptUpdated] = await db
    .update(emailVerificationCodes)
    .set({ attempts: sql`${emailVerificationCodes.attempts} + 1` })
    .where(
      and(
        eq(emailVerificationCodes.id, challenge.id),
        eq(emailVerificationCodes.consumedAt, ''),
        sql`${emailVerificationCodes.attempts} < ${challenge.maxAttempts}`
      )
    )
    .returning({ attempts: emailVerificationCodes.attempts });

  if (!attemptUpdated) {
    return {
      ok: false,
      errorCode: 'TOO_MANY_ATTEMPTS',
      errorMessage: 'Too many invalid attempts. Please request a new verification code.',
      remainingAttempts: 0,
    };
  }

  const expectedHash = hashOtpCode({
    email: normalizedEmail,
    purpose: params.purpose,
    code: params.code,
  });

  if (!constantTimeHexEqual(expectedHash, challenge.codeHash)) {
    const remaining = Math.max(0, challenge.maxAttempts - attemptUpdated.attempts);
    if (remaining === 0) {
      await db
        .update(emailVerificationCodes)
        .set({ consumedAt: nowIso })
        .where(eq(emailVerificationCodes.id, challenge.id));
    }
    return {
      ok: false,
      errorCode: remaining === 0 ? 'TOO_MANY_ATTEMPTS' : 'INVALID_OTP',
      errorMessage:
        remaining === 0
          ? 'Too many invalid attempts. Please request a new verification code.'
          : `Invalid verification code. ${remaining} ${remaining === 1 ? 'attempt' : 'attempts'} remaining.`,
      remainingAttempts: remaining,
    };
  }

  // Atomically consume the challenge so only ONE concurrent winner can succeed.
  const [consumed] = await db
    .update(emailVerificationCodes)
    .set({ consumedAt: nowIso })
    .where(
      and(
        eq(emailVerificationCodes.id, challenge.id),
        eq(emailVerificationCodes.consumedAt, ''),
        gt(emailVerificationCodes.expiresAt, nowIso)
      )
    )
    .returning({
      id: emailVerificationCodes.id,
      userId: emailVerificationCodes.userId,
      pendingId: emailVerificationCodes.pendingId,
    });

  if (!consumed) {
    return {
      ok: false,
      errorCode: 'NOT_FOUND',
      errorMessage: 'This verification code has already been used. Please request a new one.',
    };
  }

  return {
    ok: true,
    recordId: consumed.id,
    userId: consumed.userId,
    pendingId: consumed.pendingId,
  };
}
