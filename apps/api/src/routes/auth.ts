import crypto from 'node:crypto';
import { FastifyInstance } from 'fastify';
import { asc, count, eq } from 'drizzle-orm';
import {
  ChangeEmailConfirmSchema,
  ChangeEmailRequestSchema,
  ForgotPasswordSchema,
  ResendVerificationSchema,
  ResetPasswordSchema,
  SignInSchema,
  SignUpSchema,
  VerifyEmailSchema,
} from '@cadence/shared';
import { db, seedUserWorkspace } from '../db/index.js';
import { pendingRegistrations, users } from '../db/schema.js';
import {
  createSession,
  deactivateUserPushToken,
  deleteAllUserSessions,
  deleteOtherUserSessions,
  deleteSession,
  extractToken,
  getUserFromRequest,
  getVerificationGraceStatus,
  hashPasswordAsync,
  isEmailVerificationRequired,
  makeInitials,
  upsertUserSettings,
  verifyPasswordAsync,
} from '../services/auth.js';
import {
  DUMMY_PASSWORD_HASH,
  validateNewPassword,
} from '../services/passwordPolicy.js';
import {
  invalidateOtpChallenge,
  issueOtpChallenge,
  OTP_RESEND_COOLDOWN_SECONDS,
  verifyAndConsumeOtp,
} from '../services/otp.js';
import {
  buildPasswordChangedEmailTemplate,
  buildPasswordResetEmailTemplate,
  buildVerificationEmailTemplate,
} from '../services/emailTemplates.js';
import { sendEmail } from '../services/mailer.js';
import { consumeRateLimit, resetRateLimitKey } from '../services/rateLimit.js';

const PENDING_REGISTRATION_TTL_MS = 24 * 60 * 60 * 1000;

const UNIFORM_SIGNUP_MESSAGE =
  'If this email can be registered, we have sent a 6-digit verification code to your inbox.';
const UNIFORM_RESET_MESSAGE =
  'If an account exists for this email, a 6-digit password reset code has been sent.';

function getClientIp(req: { ip?: string }): string {
  return (req.ip || 'unknown').trim().slice(0, 100);
}

interface PendingMetadata {
  geminiApiKey?: string;
  firecrawlApiKey?: string;
  leetcodeUsername?: string;
  githubUsername?: string;
}

function parsePendingMetadata(raw: string): PendingMetadata {
  try {
    const parsed = JSON.parse(raw);
    return typeof parsed === 'object' && parsed !== null ? (parsed as PendingMetadata) : {};
  } catch {
    return {};
  }
}

/**
 * Ensures the earliest user becomes admin once when bootstrapping an empty DB,
 * avoiding the concurrent-signup double-admin race condition.
 */
async function ensureFirstAdminAssigned(): Promise<void> {
  const [adminCountRow] = await db
    .select({ value: count() })
    .from(users)
    .where(eq(users.role, 'admin'));

  if ((adminCountRow?.value ?? 0) > 0) return;

  const [earliest] = await db
    .select({ id: users.id })
    .from(users)
    .orderBy(asc(users.createdAt), asc(users.id))
    .limit(1);

  if (earliest) {
    await db.update(users).set({ role: 'admin' }).where(eq(users.id, earliest.id));
  }
}

export async function authRoutes(app: FastifyInstance): Promise<void> {
  app.post('/api/auth/signup', async (req, reply) => {
    const parsed = SignUpSchema.safeParse(req.body);
    if (!parsed.success) {
      return reply.status(400).send({ error: parsed.error.issues[0]?.message || 'Invalid signup input.' });
    }

    const passwordCheck = validateNewPassword(parsed.data.password);
    if (!passwordCheck.valid) {
      return reply.status(400).send({ error: passwordCheck.error });
    }

    const ip = getClientIp(req);
    const ipLimit = await consumeRateLimit({
      key: `ip:signup:${ip}`,
      limit: 20,
      windowMs: 60 * 60 * 1000,
    });
    if (!ipLimit.allowed) {
      reply.header('Retry-After', String(ipLimit.retryAfterSeconds));
      return reply.status(429).send({
        error: 'Too many signup attempts. Please try again later.',
        retryAfterSeconds: ipLimit.retryAfterSeconds,
      });
    }

    const email = parsed.data.email.toLowerCase().trim();
    const [existingUser] = await db
      .select({ id: users.id, emailVerified: users.emailVerified })
      .from(users)
      .where(eq(users.email, email));

    // Anti-enumeration & pre-hijacking protection:
    // Never reveal whether an account already exists and never overwrite an existing user's password.
    if (existingUser) {
      if (!existingUser.emailVerified) {
        // Silently allow the real inbox owner to receive a fresh verification OTP.
        const otp = await issueOtpChallenge({
          email,
          purpose: 'verify_email',
          userId: existingUser.id,
        });
        if (otp.ok) {
          await sendEmail({
            to: email,
            purpose: 'verify_email',
            template: buildVerificationEmailTemplate({
              code: otp.code,
              isExistingUser: true,
            }),
          });
        }
      }
      return reply.status(202).send({
        requiresVerification: true,
        email,
        message: UNIFORM_SIGNUP_MESSAGE,
        resendCooldownSeconds: OTP_RESEND_COOLDOWN_SECONDS,
      });
    }

    // Store unverified registrations in pending_registrations (NOT users) so an attacker
    // cannot pre-hijack or permanently lock someone else's email address.
    const nowMs = Date.now();
    const nowIso = new Date(nowMs).toISOString();
    const expiresAt = new Date(nowMs + PENDING_REGISTRATION_TTL_MS).toISOString();
    const pendingId = `pend-${crypto.randomUUID()}`;
    const initials = makeInitials(parsed.data.name);
    const passwordHash = await hashPasswordAsync(parsed.data.password);
    const metadata: PendingMetadata = {
      geminiApiKey: parsed.data.geminiApiKey?.trim() || undefined,
      firecrawlApiKey: parsed.data.firecrawlApiKey?.trim() || undefined,
      leetcodeUsername: parsed.data.leetcodeUsername?.trim() || undefined,
      githubUsername: parsed.data.githubUsername?.trim() || undefined,
    };

    await db
      .insert(pendingRegistrations)
      .values({
        id: pendingId,
        email,
        name: parsed.data.name,
        passwordHash,
        initials,
        metadataJson: JSON.stringify(metadata),
        expiresAt,
        createdAt: nowIso,
        updatedAt: nowIso,
      })
      .onConflictDoUpdate({
        target: pendingRegistrations.email,
        set: {
          id: pendingId,
          name: parsed.data.name,
          passwordHash,
          initials,
          metadataJson: JSON.stringify(metadata),
          expiresAt,
          updatedAt: nowIso,
        },
      });

    const otp = await issueOtpChallenge({
      email,
      purpose: 'verify_signup',
      pendingId,
      skipCooldown: true,
    });

    if (!otp.ok) {
      const status = otp.errorCode === 'CONFIG_ERROR' ? 503 : 429;
      if (otp.errorCode !== 'CONFIG_ERROR') {
        reply.header('Retry-After', String(otp.retryAfterSeconds));
      }
      return reply.status(status).send({
        error: otp.errorMessage,
        code: otp.errorCode,
        retryAfterSeconds: otp.retryAfterSeconds,
      });
    }

    const sendRes = await sendEmail({
      to: email,
      purpose: 'verify_signup',
      template: buildVerificationEmailTemplate({
        code: otp.code,
        isExistingUser: false,
      }),
    });

    if (!sendRes.ok) {
      await invalidateOtpChallenge(otp.id);
      const status = sendRes.errorCode === 'QUOTA_EXCEEDED' ? 429 : 503;
      return reply.status(status).send({
        error: sendRes.errorMessage || 'Unable to send verification email right now.',
        code: sendRes.errorCode,
      });
    }

    return reply.status(202).send({
      requiresVerification: true,
      email,
      message: UNIFORM_SIGNUP_MESSAGE,
      resendCooldownSeconds: OTP_RESEND_COOLDOWN_SECONDS,
    });
  });

  app.post('/api/auth/verify-email', async (req, reply) => {
    const parsed = VerifyEmailSchema.safeParse(req.body);
    if (!parsed.success) {
      return reply.status(400).send({ error: parsed.error.issues[0]?.message || 'Invalid verification request.' });
    }

    const ip = getClientIp(req);
    const ipLimit = await consumeRateLimit({
      key: `ip:verify_email:${ip}`,
      limit: 30,
      windowMs: 15 * 60 * 1000,
    });
    if (!ipLimit.allowed) {
      reply.header('Retry-After', String(ipLimit.retryAfterSeconds));
      return reply.status(429).send({
        error: 'Too many verification attempts. Please try again later.',
        retryAfterSeconds: ipLimit.retryAfterSeconds,
      });
    }

    const email = parsed.data.email.toLowerCase().trim();
    const nowIso = new Date().toISOString();

    const [existingUser] = await db
      .select()
      .from(users)
      .where(eq(users.email, email));

    // Existing unverified user verification flow (pre-v0.1.6 migration).
    // Security: Require BOTH email OTP ownership AND proof of existing account
    // credentials (valid password OR active authenticated session for this user)
    // before transitioning emailVerified to true. This blocks the chained takeover:
    // unverified account -> OTP verify -> emailVerified=true -> forgot/reset password.
    if (existingUser) {
      if (existingUser.emailVerified) {
        return reply.status(400).send({
          code: 'ALREADY_VERIFIED',
          error: 'This email is already verified. Please sign in.',
        });
      }

      const sessionUser = await getUserFromRequest(req);
      const hasMatchingSession = sessionUser?.id === existingUser.id;
      const suppliedPassword = parsed.data.password;

      if (!hasMatchingSession) {
        if (!suppliedPassword) {
          return reply.status(401).send({
            code: 'CREDENTIALS_REQUIRED',
            error:
              'Please enter your existing account password along with the verification code. If you forgot your password, contact the administrator for recovery.',
          });
        }
        const passwordOk = await verifyPasswordAsync(suppliedPassword, existingUser.passwordHash);
        if (!passwordOk) {
          return reply.status(401).send({
            code: 'INVALID_CREDENTIALS',
            error: 'Incorrect account password. Email verification was not completed.',
          });
        }
      }

      const verifyRes = await verifyAndConsumeOtp({
        email,
        purpose: 'verify_email',
        code: parsed.data.code,
      });

      if (!verifyRes.ok) {
        const status = verifyRes.errorCode === 'TOO_MANY_ATTEMPTS' ? 429 : 400;
        return reply.status(status).send({
          code: verifyRes.errorCode,
          error: verifyRes.errorMessage,
          remainingAttempts: verifyRes.remainingAttempts,
        });
      }

      await db
        .update(users)
        .set({ emailVerified: true, emailVerifiedAt: nowIso })
        .where(eq(users.id, existingUser.id));

      return reply.status(200).send({
        verified: true,
        requiresSignIn: true,
        email: existingUser.email,
        message: 'Email verified. Please sign in with your password to access your workspace.',
      });
    }

    // New registration verification flow (pending_registrations)
    const [pending] = await db
      .select()
      .from(pendingRegistrations)
      .where(eq(pendingRegistrations.email, email));

    if (!pending || pending.expiresAt <= nowIso) {
      return reply.status(400).send({
        code: 'EXPIRED_OTP',
        error: 'Registration session expired or not found. Please create your account again.',
      });
    }

    const verifyRes = await verifyAndConsumeOtp({
      email,
      purpose: 'verify_signup',
      code: parsed.data.code,
    });

    if (!verifyRes.ok) {
      const status = verifyRes.errorCode === 'TOO_MANY_ATTEMPTS' ? 429 : 400;
      return reply.status(status).send({
        code: verifyRes.errorCode,
        error: verifyRes.errorMessage,
        remainingAttempts: verifyRes.remainingAttempts,
      });
    }

    // Verify OTP was strictly bound to this exact pending registration transaction.
    if (verifyRes.pendingId && verifyRes.pendingId !== pending.id) {
      return reply.status(400).send({
        code: 'INVALID_OTP',
        error: 'This code does not match your latest registration request. Please use the newest code.',
      });
    }

    const id = `usr-${crypto.randomUUID()}`;
    const metadata = parsePendingMetadata(pending.metadataJson);

    await db.insert(users).values({
      id,
      name: pending.name,
      email,
      passwordHash: pending.passwordHash,
      initials: pending.initials,
      role: 'user',
      emailVerified: true,
      emailVerifiedAt: nowIso,
      createdAt: nowIso,
    });

    await ensureFirstAdminAssigned();
    const [createdUser] = await db
      .select({ role: users.role })
      .from(users)
      .where(eq(users.id, id));
    const finalRole = createdUser?.role === 'admin' ? ('admin' as const) : ('user' as const);

    await seedUserWorkspace(id, pending.name, pending.initials, finalRole === 'admin');
    await upsertUserSettings(id, {
      userName: pending.name,
      userInitials: pending.initials,
      geminiApiKey: metadata.geminiApiKey,
      firecrawlApiKey: metadata.firecrawlApiKey,
      leetcodeUsername: metadata.leetcodeUsername,
      githubUsername: metadata.githubUsername,
    });

    await db.delete(pendingRegistrations).where(eq(pendingRegistrations.email, email));

    const token = await createSession(id);
    return reply.status(200).send({
      user: {
        id,
        name: pending.name,
        email,
        initials: pending.initials,
        role: finalRole,
        emailVerified: true,
        emailVerifiedAt: nowIso,
        createdAt: nowIso,
      },
      token,
    });
  });

  app.post('/api/auth/resend-verification', async (req, reply) => {
    const parsed = ResendVerificationSchema.safeParse(req.body);
    if (!parsed.success) {
      return reply.status(400).send({ error: parsed.error.issues[0]?.message || 'Invalid email address.' });
    }

    const ip = getClientIp(req);
    const ipLimit = await consumeRateLimit({
      key: `ip:resend_verification:${ip}`,
      limit: 20,
      windowMs: 60 * 60 * 1000,
    });
    if (!ipLimit.allowed) {
      reply.header('Retry-After', String(ipLimit.retryAfterSeconds));
      return reply.status(429).send({
        error: 'Too many requests. Please try again later.',
        retryAfterSeconds: ipLimit.retryAfterSeconds,
      });
    }

    const email = parsed.data.email.toLowerCase().trim();
    const [existingUser] = await db
      .select({ id: users.id, emailVerified: users.emailVerified })
      .from(users)
      .where(eq(users.email, email));

    if (existingUser && !existingUser.emailVerified) {
      const otp = await issueOtpChallenge({
        email,
        purpose: 'verify_email',
        userId: existingUser.id,
      });
      if (!otp.ok) {
        const status = otp.errorCode === 'CONFIG_ERROR' ? 503 : 429;
        if (otp.errorCode !== 'CONFIG_ERROR') {
          reply.header('Retry-After', String(otp.retryAfterSeconds));
        }
        return reply.status(status).send({
          code: otp.errorCode,
          error: otp.errorMessage,
          retryAfterSeconds: otp.retryAfterSeconds,
        });
      }
      const sendRes = await sendEmail({
        to: email,
        purpose: 'verify_email',
        template: buildVerificationEmailTemplate({ code: otp.code, isExistingUser: true }),
      });
      if (!sendRes.ok) {
        await invalidateOtpChallenge(otp.id);
        return reply.status(sendRes.errorCode === 'QUOTA_EXCEEDED' ? 429 : 503).send({
          code: sendRes.errorCode,
          error: sendRes.errorMessage,
        });
      }
      return {
        ok: true,
        message: 'A new verification code has been sent to your email.',
        resendCooldownSeconds: OTP_RESEND_COOLDOWN_SECONDS,
      };
    }

    const [pending] = await db
      .select({ id: pendingRegistrations.id, expiresAt: pendingRegistrations.expiresAt })
      .from(pendingRegistrations)
      .where(eq(pendingRegistrations.email, email));

    if (pending && pending.expiresAt > new Date().toISOString()) {
      const otp = await issueOtpChallenge({
        email,
        purpose: 'verify_signup',
        pendingId: pending.id,
      });
      if (!otp.ok) {
        const status = otp.errorCode === 'CONFIG_ERROR' ? 503 : 429;
        if (otp.errorCode !== 'CONFIG_ERROR') {
          reply.header('Retry-After', String(otp.retryAfterSeconds));
        }
        return reply.status(status).send({
          code: otp.errorCode,
          error: otp.errorMessage,
          retryAfterSeconds: otp.retryAfterSeconds,
        });
      }
      const sendRes = await sendEmail({
        to: email,
        purpose: 'verify_signup',
        template: buildVerificationEmailTemplate({ code: otp.code, isExistingUser: false }),
      });
      if (!sendRes.ok) {
        await invalidateOtpChallenge(otp.id);
        return reply.status(sendRes.errorCode === 'QUOTA_EXCEEDED' ? 429 : 503).send({
          code: sendRes.errorCode,
          error: sendRes.errorMessage,
        });
      }
    }

    // Uniform response prevents enumeration of verified / unknown emails.
    return {
      ok: true,
      message: 'If this email is awaiting verification, a new code has been sent.',
      resendCooldownSeconds: OTP_RESEND_COOLDOWN_SECONDS,
    };
  });

  app.post('/api/auth/signin', async (req, reply) => {
    const parsed = SignInSchema.safeParse(req.body);
    if (!parsed.success) {
      return reply.status(400).send({ error: parsed.error.issues[0]?.message || 'Invalid credentials.' });
    }

    const ip = getClientIp(req);
    const email = parsed.data.email.toLowerCase().trim();

    const [ipLimit, emailLimit] = await Promise.all([
      consumeRateLimit({ key: `ip:signin:${ip}`, limit: 30, windowMs: 15 * 60 * 1000 }),
      consumeRateLimit({ key: `email:signin:${email}`, limit: 10, windowMs: 15 * 60 * 1000 }),
    ]);

    if (!ipLimit.allowed || !emailLimit.allowed) {
      const retryAfter = Math.max(
        ipLimit.allowed ? 0 : ipLimit.retryAfterSeconds,
        emailLimit.allowed ? 0 : emailLimit.retryAfterSeconds
      );
      reply.header('Retry-After', String(retryAfter || 60));
      return reply.status(429).send({
        error: 'Too many sign-in attempts. Please wait and try again.',
        retryAfterSeconds: retryAfter || 60,
      });
    }

    const [user] = await db.select().from(users).where(eq(users.email, email));
    const passwordMatches = await verifyPasswordAsync(
      parsed.data.password,
      user ? user.passwordHash : DUMMY_PASSWORD_HASH
    );

    if (!user || !passwordMatches) {
      return reply.status(401).send({ error: 'Invalid email or password.' });
    }

    await resetRateLimitKey(`email:signin:${email}`);

    if (isEmailVerificationRequired() && !user.emailVerified) {
      return reply.status(403).send({
        code: 'EMAIL_NOT_VERIFIED',
        email: user.email,
        error: 'Please verify your email address before signing in.',
      });
    }

    const token = await createSession(user.id);
    return {
      user: {
        id: user.id,
        name: user.name,
        email: user.email,
        initials: user.initials,
        role: user.role === 'admin' ? 'admin' : 'user',
        emailVerified: Boolean(user.emailVerified),
        emailVerifiedAt: user.emailVerifiedAt || '',
        createdAt: user.createdAt,
      },
      token,
    };
  });

  app.post('/api/auth/forgot-password', async (req, reply) => {
    const parsed = ForgotPasswordSchema.safeParse(req.body);
    if (!parsed.success) {
      return reply.status(400).send({ error: parsed.error.issues[0]?.message || 'Invalid email address.' });
    }

    const ip = getClientIp(req);
    const ipLimit = await consumeRateLimit({
      key: `ip:forgot_password:${ip}`,
      limit: 15,
      windowMs: 60 * 60 * 1000,
    });
    if (!ipLimit.allowed) {
      reply.header('Retry-After', String(ipLimit.retryAfterSeconds));
      return reply.status(429).send({
        error: 'Too many password reset requests. Please try again later.',
        retryAfterSeconds: ipLimit.retryAfterSeconds,
      });
    }

    const email = parsed.data.email.toLowerCase().trim();
    const [user] = await db
      .select({ id: users.id, emailVerified: users.emailVerified })
      .from(users)
      .where(eq(users.email, email));

    // Only verified accounts are eligible for self-service password reset.
    // Unverified accounts cannot be taken over via email reset alone (and we
    // still return the uniform 200 response to prevent account enumeration).
    if (user && user.emailVerified) {
      const otp = await issueOtpChallenge({
        email,
        purpose: 'reset_password',
        userId: user.id,
      });
      if (otp.ok) {
        const sendRes = await sendEmail({
          to: email,
          purpose: 'reset_password',
          template: buildPasswordResetEmailTemplate({ code: otp.code }),
        });
        if (!sendRes.ok) {
          await invalidateOtpChallenge(otp.id);
        }
      }
    }

    // Always return a uniform response to prevent account enumeration.
    return {
      ok: true,
      message: UNIFORM_RESET_MESSAGE,
      resendCooldownSeconds: OTP_RESEND_COOLDOWN_SECONDS,
    };
  });

  app.post('/api/auth/reset-password', async (req, reply) => {
    const parsed = ResetPasswordSchema.safeParse(req.body);
    if (!parsed.success) {
      return reply.status(400).send({ error: parsed.error.issues[0]?.message || 'Invalid reset request.' });
    }

    const passwordCheck = validateNewPassword(parsed.data.newPassword);
    if (!passwordCheck.valid) {
      return reply.status(400).send({ error: passwordCheck.error });
    }

    const ip = getClientIp(req);
    const ipLimit = await consumeRateLimit({
      key: `ip:reset_password:${ip}`,
      limit: 20,
      windowMs: 15 * 60 * 1000,
    });
    if (!ipLimit.allowed) {
      reply.header('Retry-After', String(ipLimit.retryAfterSeconds));
      return reply.status(429).send({
        error: 'Too many attempts. Please try again later.',
        retryAfterSeconds: ipLimit.retryAfterSeconds,
      });
    }

    const email = parsed.data.email.toLowerCase().trim();
    const [user] = await db
      .select({ id: users.id, emailVerified: users.emailVerified })
      .from(users)
      .where(eq(users.email, email));

    if (!user || !user.emailVerified) {
      return reply.status(400).send({
        code: 'INVALID_OTP',
        error: 'Invalid or expired reset code.',
      });
    }

    const verifyRes = await verifyAndConsumeOtp({
      email,
      purpose: 'reset_password',
      code: parsed.data.code,
    });

    if (!verifyRes.ok) {
      const status = verifyRes.errorCode === 'TOO_MANY_ATTEMPTS' ? 429 : 400;
      return reply.status(status).send({
        code: verifyRes.errorCode,
        error: verifyRes.errorMessage,
        remainingAttempts: verifyRes.remainingAttempts,
      });
    }

    const newHash = await hashPasswordAsync(parsed.data.newPassword);
    const nowIso = new Date().toISOString();
    const updatePayload: {
      passwordHash: string;
      emailVerified: boolean;
      emailVerifiedAt?: string;
    } = {
      passwordHash: newHash,
      emailVerified: true,
    };
    if (!user.emailVerified) {
      updatePayload.emailVerifiedAt = nowIso;
    }
    await db
      .update(users)
      .set(updatePayload)
      .where(eq(users.id, user.id));

    // Revoke all existing sessions after a password change.
    await deleteAllUserSessions(user.id);

    // Best-effort security notification email.
    await sendEmail({
      to: email,
      purpose: 'password_changed',
      template: buildPasswordChangedEmailTemplate(),
    }).catch(() => undefined);

    return {
      ok: true,
      message: 'Your password has been reset. Please sign in with your new password.',
    };
  });

  app.get('/api/auth/me', async (req, reply) => {
    const user = await getUserFromRequest(req);
    if (!user) {
      return reply.status(401).send({ error: 'Not authenticated' });
    }
    const gracePeriod = getVerificationGraceStatus();
    if (isEmailVerificationRequired() && !user.emailVerified) {
      return reply.status(403).send({
        code: 'EMAIL_NOT_VERIFIED',
        email: user.email,
        gracePeriod,
        error: 'Email verification required.',
      });
    }
    return { user, gracePeriod };
  });

  app.post('/api/auth/change-email/request', async (req, reply) => {
    const sessionUser = await getUserFromRequest(req);
    if (!sessionUser) {
      return reply.status(401).send({ error: 'Authentication required. Please sign in.' });
    }

    const parsed = ChangeEmailRequestSchema.safeParse(req.body);
    if (!parsed.success) {
      return reply.status(400).send({
        error: parsed.error.issues[0]?.message || 'Invalid email change request.',
      });
    }

    const ip = getClientIp(req);
    const [ipLimit, userLimit] = await Promise.all([
      consumeRateLimit({ key: `ip:change_email:${ip}`, limit: 15, windowMs: 60 * 60 * 1000 }),
      consumeRateLimit({ key: `user:change_email:${sessionUser.id}`, limit: 5, windowMs: 60 * 60 * 1000 }),
    ]);
    if (!ipLimit.allowed || !userLimit.allowed) {
      const retryAfter = Math.max(
        ipLimit.allowed ? 0 : ipLimit.retryAfterSeconds,
        userLimit.allowed ? 0 : userLimit.retryAfterSeconds
      );
      reply.header('Retry-After', String(retryAfter || 60));
      return reply.status(429).send({
        error: 'Too many email change requests. Please try again later.',
        retryAfterSeconds: retryAfter || 60,
      });
    }

    const [fullUser] = await db
      .select({ id: users.id, email: users.email, passwordHash: users.passwordHash })
      .from(users)
      .where(eq(users.id, sessionUser.id));
    if (!fullUser) {
      return reply.status(401).send({ error: 'Account not found.' });
    }

    const passwordOk = await verifyPasswordAsync(parsed.data.password, fullUser.passwordHash);
    if (!passwordOk) {
      return reply.status(401).send({
        code: 'INVALID_CREDENTIALS',
        error: 'Incorrect current password.',
      });
    }

    const newEmail = parsed.data.newEmail.toLowerCase().trim();
    if (newEmail === fullUser.email.toLowerCase().trim()) {
      return reply.status(400).send({
        error: 'Please enter a different email address.',
      });
    }

    // Anti-enumeration: never confirm whether the proposed email belongs to another account.
    const [conflict] = await db
      .select({ id: users.id })
      .from(users)
      .where(eq(users.email, newEmail));
    if (!conflict) {
      const otp = await issueOtpChallenge({
        email: newEmail,
        purpose: 'change_email',
        userId: fullUser.id,
      });
      if (!otp.ok) {
        const status = otp.errorCode === 'CONFIG_ERROR' ? 503 : 429;
        if (otp.errorCode !== 'CONFIG_ERROR') {
          reply.header('Retry-After', String(otp.retryAfterSeconds));
        }
        return reply.status(status).send({
          code: otp.errorCode,
          error: otp.errorMessage,
          retryAfterSeconds: otp.retryAfterSeconds,
        });
      }
      const sendRes = await sendEmail({
        to: newEmail,
        purpose: 'change_email',
        template: buildVerificationEmailTemplate({ code: otp.code, isExistingUser: true }),
      });
      if (!sendRes.ok) {
        await invalidateOtpChallenge(otp.id);
        return reply.status(sendRes.errorCode === 'QUOTA_EXCEEDED' ? 429 : 503).send({
          code: sendRes.errorCode,
          error: sendRes.errorMessage,
        });
      }
    }

    return {
      ok: true,
      message: 'If this email address is available, a 6-digit verification code has been sent to it.',
      resendCooldownSeconds: OTP_RESEND_COOLDOWN_SECONDS,
    };
  });

  app.post('/api/auth/change-email/confirm', async (req, reply) => {
    const rawToken = extractToken(req);
    const sessionUser = await getUserFromRequest(req);
    if (!sessionUser || !rawToken) {
      return reply.status(401).send({ error: 'Authentication required. Please sign in.' });
    }

    const parsed = ChangeEmailConfirmSchema.safeParse(req.body);
    if (!parsed.success) {
      return reply.status(400).send({
        error: parsed.error.issues[0]?.message || 'Invalid email confirmation request.',
      });
    }

    const ip = getClientIp(req);
    const ipLimit = await consumeRateLimit({
      key: `ip:change_email_confirm:${ip}`,
      limit: 20,
      windowMs: 15 * 60 * 1000,
    });
    if (!ipLimit.allowed) {
      reply.header('Retry-After', String(ipLimit.retryAfterSeconds));
      return reply.status(429).send({
        error: 'Too many attempts. Please try again later.',
        retryAfterSeconds: ipLimit.retryAfterSeconds,
      });
    }

    const newEmail = parsed.data.newEmail.toLowerCase().trim();
    const verifyRes = await verifyAndConsumeOtp({
      email: newEmail,
      purpose: 'change_email',
      code: parsed.data.code,
    });

    if (!verifyRes.ok) {
      const status = verifyRes.errorCode === 'TOO_MANY_ATTEMPTS' ? 429 : 400;
      return reply.status(status).send({
        code: verifyRes.errorCode,
        error: verifyRes.errorMessage,
        remainingAttempts: verifyRes.remainingAttempts,
      });
    }

    // Bind OTP strictly to this authenticated account ID.
    if (verifyRes.userId !== sessionUser.id) {
      return reply.status(400).send({
        code: 'INVALID_OTP',
        error: 'This verification code does not belong to your account.',
      });
    }

    const [conflict] = await db
      .select({ id: users.id })
      .from(users)
      .where(eq(users.email, newEmail));
    if (conflict && conflict.id !== sessionUser.id) {
      return reply.status(409).send({
        code: 'EMAIL_TAKEN',
        error: 'Unable to update email address. Please choose a different email.',
      });
    }

    const nowIso = new Date().toISOString();
    try {
      await db
        .update(users)
        .set({ email: newEmail, emailVerified: true, emailVerifiedAt: nowIso })
        .where(eq(users.id, sessionUser.id));
    } catch {
      return reply.status(409).send({
        code: 'EMAIL_TAKEN',
        error: 'Unable to update email address. Please choose a different email.',
      });
    }

    // Revoke all OTHER active sessions while preserving the current verified session.
    await deleteOtherUserSessions(sessionUser.id, rawToken);

    return {
      ok: true,
      user: {
        ...sessionUser,
        email: newEmail,
        emailVerified: true,
        emailVerifiedAt: nowIso,
      },
      message: 'Your email address has been updated and verified. Other active sessions were signed out.',
    };
  });

  app.post('/api/auth/signout', async (req) => {
    const token = extractToken(req);
    const user = token ? await getUserFromRequest(req) : null;
    const body = (req.body || {}) as { pushToken?: unknown };
    if (user && typeof body.pushToken === 'string' && body.pushToken.trim().length >= 10) {
      await deactivateUserPushToken(user.id, body.pushToken.trim()).catch(() => undefined);
    }
    if (token) {
      await deleteSession(token);
    }
    return { ok: true };
  });
}
