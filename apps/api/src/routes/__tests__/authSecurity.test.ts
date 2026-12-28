import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import Fastify, { FastifyInstance } from 'fastify';
import { eq } from 'drizzle-orm';
import type { EmailSendRequest, EmailSendResult, MailerProvider } from '../../services/mailer.js';

// Set up isolated temp SQLite database BEFORE importing db/routes.
const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'cadence-auth-test-'));
const dbPath = path.join(tmpDir, 'test.db');
process.env.DATABASE_URL = dbPath;
process.env.TURSO_DATABASE_URL = '';
process.env.AUTH_OTP_SECRET = 'test-otp-secret-key-at-least-32-bytes-long';
process.env.AUTH_REQUIRE_EMAIL_VERIFICATION = 'true';
process.env.EMAIL_DAILY_LIMIT = '100';

interface CapturedEmail {
  to: string;
  subject: string;
  text: string;
  purpose: EmailSendRequest['purpose'];
  code: string | null;
}

const capturedEmails: CapturedEmail[] = [];
let mockConfigured = true;
let mockFailNext: EmailSendResult | null = null;

const mockMailer: MailerProvider = {
  name: 'mock-smtp',
  isConfigured: () => mockConfigured,
  async send(req: EmailSendRequest): Promise<EmailSendResult> {
    if (mockFailNext) {
      const fail = mockFailNext;
      mockFailNext = null;
      return fail;
    }
    const match = req.template.text.match(/\b(\d{6})\b/);
    capturedEmails.push({
      to: req.to,
      subject: req.template.subject,
      text: req.template.text,
      purpose: req.purpose,
      code: match ? match[1] : null,
    });
    return { ok: true, provider: 'mock-smtp', messageId: `mock-${capturedEmails.length}` };
  },
};

let app: FastifyInstance;
let dbModule: typeof import('../../db/index.js');
let schemaModule: typeof import('../../db/schema.js');
let authService: typeof import('../../services/auth.js');
let mailerService: typeof import('../../services/mailer.js');
let rateLimitService: typeof import('../../services/rateLimit.js');

function latestCodeFor(email: string, purpose?: EmailSendRequest['purpose']): string {
  const matches = capturedEmails.filter(
    (m) => m.to.toLowerCase() === email.toLowerCase() && (!purpose || m.purpose === purpose) && m.code
  );
  if (matches.length === 0) {
    throw new Error(`No captured OTP email for ${email} (${purpose || 'any'})`);
  }
  return matches[matches.length - 1].code!;
}

beforeAll(async () => {
  dbModule = await import('../../db/index.js');
  schemaModule = await import('../../db/schema.js');
  authService = await import('../../services/auth.js');
  mailerService = await import('../../services/mailer.js');
  rateLimitService = await import('../../services/rateLimit.js');

  await dbModule.initDatabase();
  mailerService.setMailerProviderForTests(mockMailer);

  const { authRoutes } = await import('../auth.js');
  const { calendarRoutes } = await import('../calendars.js');
  app = Fastify({ logger: false, trustProxy: true });
  await app.register(authRoutes);
  await app.register(calendarRoutes);
  await app.ready();
});

beforeEach(async () => {
  capturedEmails.length = 0;
  mockConfigured = true;
  mockFailNext = null;
  process.env.AUTH_REQUIRE_EMAIL_VERIFICATION = 'true';
  process.env.EMAIL_DAILY_LIMIT = '100';
  await dbModule.db.delete(schemaModule.emailVerificationCodes);
  await dbModule.db.delete(schemaModule.pendingRegistrations);
  await dbModule.db.delete(schemaModule.authRateLimits);
  await dbModule.db.delete(schemaModule.pushTokens);
  await dbModule.db.delete(schemaModule.sessions);
  await dbModule.db.delete(schemaModule.users);
});

afterAll(async () => {
  mailerService.setMailerProviderForTests(null);
  await app.close();
  fs.rmSync(tmpDir, { recursive: true, force: true });
});

describe('Cadence v0.1.6 Auth Security Overhaul', () => {
  it('rejects short (<8), oversized (>128), and common passwords', async () => {
    const tooShort = await app.inject({
      method: 'POST',
      url: '/api/auth/signup',
      payload: { name: 'Short', email: 'short@example.com', password: 'abc1234' },
    });
    expect(tooShort.statusCode).toBe(400);

    const tooLong = await app.inject({
      method: 'POST',
      url: '/api/auth/signup',
      payload: { name: 'Long', email: 'long@example.com', password: 'a'.repeat(129) },
    });
    expect(tooLong.statusCode).toBe(400);

    const common = await app.inject({
      method: 'POST',
      url: '/api/auth/signup',
      payload: { name: 'Common', email: 'common@example.com', password: 'password123' },
    });
    expect(common.statusCode).toBe(400);
  });

  it('requires OTP before issuing a session and hashes stored session tokens', async () => {
    const email = 'alice@example.com';
    const signupRes = await app.inject({
      method: 'POST',
      url: '/api/auth/signup',
      payload: { name: 'Alice', email, password: 'correct horse battery staple' },
    });
    expect(signupRes.statusCode).toBe(202);
    const signupBody = signupRes.json();
    expect(signupBody.requiresVerification).toBe(true);
    expect(signupBody.token).toBeUndefined();

    // User must NOT exist in users table until OTP verified
    const [preUser] = await dbModule.db
      .select()
      .from(schemaModule.users)
      .where(eq(schemaModule.users.email, email));
    expect(preUser).toBeUndefined();

    const code = latestCodeFor(email, 'verify_signup');
    const verifyRes = await app.inject({
      method: 'POST',
      url: '/api/auth/verify-email',
      payload: { email, code },
    });
    expect(verifyRes.statusCode).toBe(200);
    const verifyBody = verifyRes.json();
    expect(verifyBody.token).toBeTruthy();
    expect(verifyBody.user.emailVerified).toBe(true);

    // Raw bearer token must NOT be stored plaintext in DB
    const [storedRaw] = await dbModule.db
      .select()
      .from(schemaModule.sessions)
      .where(eq(schemaModule.sessions.token, verifyBody.token));
    expect(storedRaw).toBeUndefined();

    const [storedHashed] = await dbModule.db
      .select()
      .from(schemaModule.sessions)
      .where(eq(schemaModule.sessions.token, authService.hashSessionToken(verifyBody.token)));
    expect(storedHashed).toBeDefined();

    // Replay of the same OTP must fail
    const replayRes = await app.inject({
      method: 'POST',
      url: '/api/auth/verify-email',
      payload: { email, code },
    });
    expect(replayRes.statusCode).toBe(400);

    // Protected route works with verified session
    const calRes = await app.inject({
      method: 'GET',
      url: '/api/calendars',
      headers: { authorization: `Bearer ${verifyBody.token}` },
    });
    expect(calRes.statusCode).toBe(200);
  });

  it('prevents account pre-hijacking via pending registrations', async () => {
    const email = 'victim@example.com';

    // Attacker tries to register victim's email with attacker password
    const atkRes = await app.inject({
      method: 'POST',
      url: '/api/auth/signup',
      payload: { name: 'Attacker', email, password: 'attacker-password-99' },
    });
    expect(atkRes.statusCode).toBe(202);
    const attackerCode = latestCodeFor(email, 'verify_signup');

    // Legitimate owner registers their own email with their own password
    const ownerRes = await app.inject({
      method: 'POST',
      url: '/api/auth/signup',
      payload: { name: 'Real Owner', email, password: 'real-owner-passphrase-42' },
    });
    expect(ownerRes.statusCode).toBe(202);
    const ownerCode = latestCodeFor(email, 'verify_signup');

    // Old attacker OTP must be invalidated
    const oldOtpRes = await app.inject({
      method: 'POST',
      url: '/api/auth/verify-email',
      payload: { email, code: attackerCode },
    });
    expect(oldOtpRes.statusCode).toBe(400);

    // Owner verifies with latest OTP
    const verifyRes = await app.inject({
      method: 'POST',
      url: '/api/auth/verify-email',
      payload: { email, code: ownerCode },
    });
    expect(verifyRes.statusCode).toBe(200);

    // Attacker password MUST NOT work
    const atkSignIn = await app.inject({
      method: 'POST',
      url: '/api/auth/signin',
      payload: { email, password: 'attacker-password-99' },
    });
    expect(atkSignIn.statusCode).toBe(401);

    // Legitimate owner password MUST work
    const ownerSignIn = await app.inject({
      method: 'POST',
      url: '/api/auth/signin',
      payload: { email, password: 'real-owner-passphrase-42' },
    });
    expect(ownerSignIn.statusCode).toBe(200);
  });

  it('prevents concurrent OTP verification bypasses', async () => {
    const email = 'race@example.com';
    await app.inject({
      method: 'POST',
      url: '/api/auth/signup',
      payload: { name: 'Race User', email, password: 'safe passphrase here' },
    });
    const code = latestCodeFor(email, 'verify_signup');

    const results = await Promise.all(
      Array.from({ length: 5 }, () =>
        app.inject({
          method: 'POST',
          url: '/api/auth/verify-email',
          payload: { email, code },
        })
      )
    );
    const successes = results.filter((r) => r.statusCode === 200);
    expect(successes.length).toBe(1);
  });

  it('enforces max 5 invalid attempts and rejects expired OTPs', async () => {
    const email = 'attempts@example.com';
    await app.inject({
      method: 'POST',
      url: '/api/auth/signup',
      payload: { name: 'Attempts', email, password: 'safe passphrase here' },
    });
    const validCode = latestCodeFor(email, 'verify_signup');
    const wrongCode = validCode === '000000' ? '111111' : '000000';

    for (let i = 0; i < 4; i++) {
      const r = await app.inject({
        method: 'POST',
        url: '/api/auth/verify-email',
        payload: { email, code: wrongCode },
      });
      expect(r.statusCode).toBe(400);
    }

    const fifth = await app.inject({
      method: 'POST',
      url: '/api/auth/verify-email',
      payload: { email, code: wrongCode },
    });
    expect(fifth.statusCode).toBe(429);

    // Valid code no longer accepted after lockout
    const afterLockout = await app.inject({
      method: 'POST',
      url: '/api/auth/verify-email',
      payload: { email, code: validCode },
    });
    expect(afterLockout.statusCode).toBe(400);

    // Expiry check
    const expiredEmail = 'expired@example.com';
    await app.inject({
      method: 'POST',
      url: '/api/auth/signup',
      payload: { name: 'Expired', email: expiredEmail, password: 'safe passphrase here' },
    });
    const expiredCode = latestCodeFor(expiredEmail, 'verify_signup');
    await dbModule.db
      .update(schemaModule.emailVerificationCodes)
      .set({ expiresAt: new Date(Date.now() - 60_000).toISOString() })
      .where(eq(schemaModule.emailVerificationCodes.email, expiredEmail));

    const expiredRes = await app.inject({
      method: 'POST',
      url: '/api/auth/verify-email',
      payload: { email: expiredEmail, code: expiredCode },
    });
    expect(expiredRes.statusCode).toBe(400);
    expect(expiredRes.json().code).toBe('EXPIRED_OTP');
  });

  it('enforces resend cooldown and uniform anti-enumeration responses', async () => {
    const email = 'cooldown@example.com';
    await app.inject({
      method: 'POST',
      url: '/api/auth/signup',
      payload: { name: 'Cooldown', email, password: 'safe passphrase here' },
    });

    const immediateResend = await app.inject({
      method: 'POST',
      url: '/api/auth/resend-verification',
      payload: { email },
    });
    expect(immediateResend.statusCode).toBe(429);

    // Forgot password returns identical 200 shape for nonexistent email
    const ghostForgot = await app.inject({
      method: 'POST',
      url: '/api/auth/forgot-password',
      payload: { email: 'does-not-exist@example.com' },
    });
    expect(ghostForgot.statusCode).toBe(200);
    expect(ghostForgot.json().ok).toBe(true);
  });

  it('resets password via OTP, revokes all sessions, and sends security alert', async () => {
    const email = 'reset@example.com';
    await app.inject({
      method: 'POST',
      url: '/api/auth/signup',
      payload: { name: 'Reset User', email, password: 'original passphrase 1' },
    });
    const signupCode = latestCodeFor(email, 'verify_signup');
    const verifyRes = await app.inject({
      method: 'POST',
      url: '/api/auth/verify-email',
      payload: { email, code: signupCode },
    });
    const oldToken = verifyRes.json().token as string;

    const forgotRes = await app.inject({
      method: 'POST',
      url: '/api/auth/forgot-password',
      payload: { email },
    });
    expect(forgotRes.statusCode).toBe(200);
    const resetCode = latestCodeFor(email, 'reset_password');

    const resetRes = await app.inject({
      method: 'POST',
      url: '/api/auth/reset-password',
      payload: { email, code: resetCode, newPassword: 'brand new passphrase 2' },
    });
    expect(resetRes.statusCode).toBe(200);

    // Old session MUST be revoked
    const meRes = await app.inject({
      method: 'GET',
      url: '/api/auth/me',
      headers: { authorization: `Bearer ${oldToken}` },
    });
    expect(meRes.statusCode).toBe(401);

    // Password-changed alert email was sent
    expect(capturedEmails.some((m) => m.to === email && m.purpose === 'password_changed')).toBe(
      true
    );

    // Sign in with new password works; old password fails
    const oldSignIn = await app.inject({
      method: 'POST',
      url: '/api/auth/signin',
      payload: { email, password: 'original passphrase 1' },
    });
    expect(oldSignIn.statusCode).toBe(401);

    const newSignIn = await app.inject({
      method: 'POST',
      url: '/api/auth/signin',
      payload: { email, password: 'brand new passphrase 2' },
    });
    expect(newSignIn.statusCode).toBe(200);
  });

  it('blocks unverified existing users on protected endpoints until verified', async () => {
    const email = 'legacy@example.com';
    const userId = 'usr-legacy-1';
    await dbModule.db.insert(schemaModule.users).values({
      id: userId,
      name: 'Legacy User',
      email,
      passwordHash: await authService.hashPasswordAsync('legacy passphrase 99'),
      initials: 'LU',
      role: 'user',
      emailVerified: false,
      emailVerifiedAt: '',
      createdAt: new Date().toISOString(),
    });
    const legacyToken = await authService.createSession(userId);

    const blockedCal = await app.inject({
      method: 'GET',
      url: '/api/calendars',
      headers: { authorization: `Bearer ${legacyToken}` },
    });
    expect(blockedCal.statusCode).toBe(403);
    expect(blockedCal.json().code).toBe('EMAIL_NOT_VERIFIED');

    const blockedSignIn = await app.inject({
      method: 'POST',
      url: '/api/auth/signin',
      payload: { email, password: 'legacy passphrase 99' },
    });
    expect(blockedSignIn.statusCode).toBe(403);
    expect(blockedSignIn.json().code).toBe('EMAIL_NOT_VERIFIED');

    // Unverified existing accounts MUST NOT be eligible for password-reset takeover.
    const unverifiedForgot = await app.inject({
      method: 'POST',
      url: '/api/auth/forgot-password',
      payload: { email },
    });
    expect(unverifiedForgot.statusCode).toBe(200);
    expect(
      capturedEmails.some((m) => m.to === email && m.purpose === 'reset_password')
    ).toBe(false);

    const resendRes = await app.inject({
      method: 'POST',
      url: '/api/auth/resend-verification',
      payload: { email },
    });
    expect(resendRes.statusCode).toBe(200);
    const code = latestCodeFor(email, 'verify_email');

    // Chained legacy takeover attempt 1: OTP alone MUST NOT verify or enable password reset.
    const otpOnlyVerify = await app.inject({
      method: 'POST',
      url: '/api/auth/verify-email',
      payload: { email, code },
    });
    expect(otpOnlyVerify.statusCode).toBe(401);
    expect(otpOnlyVerify.json().code).toBe('CREDENTIALS_REQUIRED');

    // Chained legacy takeover attempt 2: wrong password + valid OTP MUST fail (OTP preserved).
    const wrongPassVerify = await app.inject({
      method: 'POST',
      url: '/api/auth/verify-email',
      payload: { email, code, password: 'wrong-legacy-password' },
    });
    expect(wrongPassVerify.statusCode).toBe(401);
    expect(wrongPassVerify.json().code).toBe('INVALID_CREDENTIALS');

    // Account MUST still be unverified and ineligible for password reset.
    const stillUnverifiedForgot = await app.inject({
      method: 'POST',
      url: '/api/auth/forgot-password',
      payload: { email },
    });
    expect(stillUnverifiedForgot.statusCode).toBe(200);
    expect(
      capturedEmails.some((m) => m.to === email && m.purpose === 'reset_password')
    ).toBe(false);

    // Legitimate owner proves BOTH valid existing password AND OTP.
    // Still MUST NOT issue a session token inside verify-email.
    const verifyRes = await app.inject({
      method: 'POST',
      url: '/api/auth/verify-email',
      payload: { email, code, password: 'legacy passphrase 99' },
    });
    expect(verifyRes.statusCode).toBe(200);
    expect(verifyRes.json().verified).toBe(true);
    expect(verifyRes.json().requiresSignIn).toBe(true);
    expect(verifyRes.json().token).toBeUndefined();

    // Signing in with the real password now succeeds and unlocks existing data.
    const signInRes = await app.inject({
      method: 'POST',
      url: '/api/auth/signin',
      payload: { email, password: 'legacy passphrase 99' },
    });
    expect(signInRes.statusCode).toBe(200);
    const newToken = signInRes.json().token as string;

    const okCal = await app.inject({
      method: 'GET',
      url: '/api/calendars',
      headers: { authorization: `Bearer ${newToken}` },
    });
    expect(okCal.statusCode).toBe(200);
  });

  it('enforces persistent rate limiting on sign-in and fails securely when SMTP is down', async () => {
    const email = 'brute@example.com';
    for (let i = 0; i < 10; i++) {
      const r = await app.inject({
        method: 'POST',
        url: '/api/auth/signin',
        payload: { email, password: 'wrong-password-123' },
      });
      expect(r.statusCode).toBe(401);
    }
    const blocked = await app.inject({
      method: 'POST',
      url: '/api/auth/signin',
      payload: { email, password: 'wrong-password-123' },
    });
    expect(blocked.statusCode).toBe(429);

    // SMTP unconfigured returns 503 securely
    mockConfigured = false;
    const unconfiguredRes = await app.inject({
      method: 'POST',
      url: '/api/auth/signup',
      payload: { name: 'NoSmtp', email: 'nosmtp@example.com', password: 'valid passphrase 1' },
    });
    expect(unconfiguredRes.statusCode).toBe(503);

    // Quota exhaustion returns 429
    mockConfigured = true;
    process.env.EMAIL_DAILY_LIMIT = '1';
    const dayKey = new Date().toISOString().slice(0, 10);
    await rateLimitService.consumeRateLimit({
      key: `global:email_daily:${dayKey}`,
      limit: 1,
      windowMs: 86_400_000,
    });
    const quotaRes = await app.inject({
      method: 'POST',
      url: '/api/auth/signup',
      payload: { name: 'Quota', email: 'quota@example.com', password: 'valid passphrase 1' },
    });
    expect(quotaRes.statusCode).toBe(429);
  });

  it('deactivates only the signed-out device push token on signout', async () => {
    const email = 'push@example.com';
    await app.inject({
      method: 'POST',
      url: '/api/auth/signup',
      payload: { name: 'Push User', email, password: 'push passphrase 123' },
    });
    const code = latestCodeFor(email, 'verify_signup');
    const verifyRes = await app.inject({
      method: 'POST',
      url: '/api/auth/verify-email',
      payload: { email, code },
    });
    const { token, user } = verifyRes.json() as { token: string; user: { id: string } };
    const now = new Date().toISOString();

    await dbModule.db.insert(schemaModule.pushTokens).values([
      {
        id: 'pt-1',
        userId: user.id,
        token: 'fcm-token-device-one-12345',
        platform: 'android',
        deviceName: 'Phone 1',
        active: true,
        createdAt: now,
        updatedAt: now,
      },
      {
        id: 'pt-2',
        userId: user.id,
        token: 'fcm-token-device-two-67890',
        platform: 'android',
        deviceName: 'Phone 2',
        active: true,
        createdAt: now,
        updatedAt: now,
      },
    ]);

    const signoutRes = await app.inject({
      method: 'POST',
      url: '/api/auth/signout',
      headers: { authorization: `Bearer ${token}` },
      payload: { pushToken: 'fcm-token-device-one-12345' },
    });
    expect(signoutRes.statusCode).toBe(200);

    const rows = await dbModule.db
      .select()
      .from(schemaModule.pushTokens)
      .where(eq(schemaModule.pushTokens.userId, user.id));
    const d1 = rows.find((r) => r.id === 'pt-1');
    const d2 = rows.find((r) => r.id === 'pt-2');
    expect(Boolean(d1?.active)).toBe(false);
    expect(Boolean(d2?.active)).toBe(true);
  });

  it('supports secure email correction and revokes other active sessions', async () => {
    const oldEmail = 'old-addr@example.com';
    const newEmail = 'new-addr@example.com';
    await app.inject({
      method: 'POST',
      url: '/api/auth/signup',
      payload: { name: 'Mover', email: oldEmail, password: 'secure passphrase 77' },
    });
    const signupCode = latestCodeFor(oldEmail, 'verify_signup');
    const verifyRes = await app.inject({
      method: 'POST',
      url: '/api/auth/verify-email',
      payload: { email: oldEmail, code: signupCode },
    });
    const primaryToken = verifyRes.json().token as string;
    const secondSignIn = await app.inject({
      method: 'POST',
      url: '/api/auth/signin',
      payload: { email: oldEmail, password: 'secure passphrase 77' },
    });
    const otherSessionToken = secondSignIn.json().token as string;

    // Wrong password rejected
    const badReq = await app.inject({
      method: 'POST',
      url: '/api/auth/change-email/request',
      headers: { authorization: `Bearer ${primaryToken}` },
      payload: { newEmail, password: 'wrong-password-123' },
    });
    expect(badReq.statusCode).toBe(401);

    // Valid request sends OTP to proposed new email
    const goodReq = await app.inject({
      method: 'POST',
      url: '/api/auth/change-email/request',
      headers: { authorization: `Bearer ${primaryToken}` },
      payload: { newEmail, password: 'secure passphrase 77' },
    });
    expect(goodReq.statusCode).toBe(200);
    const changeCode = latestCodeFor(newEmail, 'change_email');

    // Confirm updates email, preserves current session, revokes other session
    const confirmRes = await app.inject({
      method: 'POST',
      url: '/api/auth/change-email/confirm',
      headers: { authorization: `Bearer ${primaryToken}` },
      payload: { newEmail, code: changeCode },
    });
    expect(confirmRes.statusCode).toBe(200);
    expect(confirmRes.json().user.email).toBe(newEmail);
    expect(confirmRes.json().user.emailVerified).toBe(true);

    const primaryMe = await app.inject({
      method: 'GET',
      url: '/api/auth/me',
      headers: { authorization: `Bearer ${primaryToken}` },
    });
    expect(primaryMe.statusCode).toBe(200);

    const otherMe = await app.inject({
      method: 'GET',
      url: '/api/auth/me',
      headers: { authorization: `Bearer ${otherSessionToken}` },
    });
    expect(otherMe.statusCode).toBe(401);
  });

  it('enforces verification grace period against existing sessions after expiration', async () => {
    const email = 'grace@example.com';
    const userId = 'usr-grace-1';
    await dbModule.db.insert(schemaModule.users).values({
      id: userId,
      name: 'Grace User',
      email,
      passwordHash: await authService.hashPasswordAsync('grace passphrase 88'),
      initials: 'GU',
      role: 'user',
      emailVerified: false,
      emailVerifiedAt: '',
      createdAt: new Date().toISOString(),
    });
    const sessionToken = await authService.createSession(userId);

    // Enforcement flag off; grace period inactive -> allowed
    process.env.AUTH_REQUIRE_EMAIL_VERIFICATION = 'false';
    delete process.env.AUTH_VERIFICATION_GRACE_START;
    const inactiveRes = await app.inject({
      method: 'GET',
      url: '/api/calendars',
      headers: { authorization: `Bearer ${sessionToken}` },
    });
    expect(inactiveRes.statusCode).toBe(200);

    // Active grace period (started now, 7 days) -> allowed
    process.env.AUTH_VERIFICATION_GRACE_START = new Date().toISOString();
    process.env.AUTH_VERIFICATION_GRACE_DAYS = '7';
    const activeRes = await app.inject({
      method: 'GET',
      url: '/api/calendars',
      headers: { authorization: `Bearer ${sessionToken}` },
    });
    expect(activeRes.statusCode).toBe(200);

    // Invalid grace start timestamp -> safely inactive
    process.env.AUTH_VERIFICATION_GRACE_START = 'not-a-date';
    const invalidRes = await app.inject({
      method: 'GET',
      url: '/api/calendars',
      headers: { authorization: `Bearer ${sessionToken}` },
    });
    expect(invalidRes.statusCode).toBe(200);

    // Expired grace period (started 8 days ago) -> blocked with 403
    process.env.AUTH_VERIFICATION_GRACE_START = new Date(
      Date.now() - 8 * 24 * 60 * 60 * 1000
    ).toISOString();
    const expiredRes = await app.inject({
      method: 'GET',
      url: '/api/calendars',
      headers: { authorization: `Bearer ${sessionToken}` },
    });
    expect(expiredRes.statusCode).toBe(403);
    expect(expiredRes.json().code).toBe('EMAIL_NOT_VERIFIED');

    // Clean up env
    delete process.env.AUTH_VERIFICATION_GRACE_START;
    process.env.AUTH_REQUIRE_EMAIL_VERIFICATION = 'true';
  });
});
