import crypto from 'node:crypto';
import { FastifyReply, FastifyRequest } from 'fastify';
import { eq, and, gt, ne, or } from 'drizzle-orm';
import type { AppSettingsDTO, UserDTO, UserRole } from '@cadence/shared';
import { db } from '../db/index.js';
import { calendars, pushTokens, sessions, settings, users } from '../db/schema.js';
import { hashPasswordAsync, verifyPasswordAsync } from './passwordPolicy.js';

export { hashPasswordAsync, verifyPasswordAsync };

export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

export function verifyPassword(password: string, stored: string): boolean {
  const [salt, keyHex] = stored.split(':');
  if (!salt || !keyHex) return false;
  const keyBuf = Buffer.from(keyHex, 'hex');
  const derived = crypto.scryptSync(password, salt, 64);
  if (keyBuf.length !== derived.length) return false;
  return crypto.timingSafeEqual(keyBuf, derived);
}

export function makeInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return 'U';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

export function isEmailVerificationRequired(): boolean {
  if (process.env.AUTH_REQUIRE_EMAIL_VERIFICATION === 'true') {
    return true;
  }
  const grace = getVerificationGraceStatus();
  return grace.active && grace.expired;
}

export function getVerificationGraceStatus(nowMs = Date.now()): {
  active: boolean;
  expired: boolean;
  endsAt: string | null;
  daysRemaining: number;
} {
  const rawStart = (process.env.AUTH_VERIFICATION_GRACE_START || '').trim();
  if (!rawStart) {
    return { active: false, expired: false, endsAt: null, daysRemaining: 0 };
  }
  const startMs = Date.parse(rawStart);
  if (Number.isNaN(startMs)) {
    return { active: false, expired: false, endsAt: null, daysRemaining: 0 };
  }
  const daysRaw = Number(process.env.AUTH_VERIFICATION_GRACE_DAYS || 7);
  const graceDays = Number.isFinite(daysRaw) && daysRaw > 0 ? daysRaw : 7;
  const endsMs = startMs + graceDays * 24 * 60 * 60 * 1000;
  const remainingMs = endsMs - nowMs;
  return {
    active: true,
    expired: remainingMs <= 0,
    endsAt: new Date(endsMs).toISOString(),
    daysRemaining: remainingMs > 0 ? Math.ceil(remainingMs / (24 * 60 * 60 * 1000)) : 0,
  };
}

export function hashSessionToken(rawToken: string): string {
  const digest = crypto.createHash('sha256').update(rawToken).digest('hex');
  return `sha256:${digest}`;
}

export async function createSession(userId: string): Promise<string> {
  const rawToken = crypto.randomBytes(32).toString('hex');
  const storedToken = hashSessionToken(rawToken);
  const now = new Date();
  const expires = new Date(now.getTime() + 30 * 24 * 60 * 60 * 1000);
  await db.insert(sessions).values({
    token: storedToken,
    userId,
    createdAt: now.toISOString(),
    expiresAt: expires.toISOString(),
  });
  return rawToken;
}

export async function deleteSession(rawToken: string): Promise<void> {
  const hashed = hashSessionToken(rawToken);
  await db
    .delete(sessions)
    .where(or(eq(sessions.token, hashed), eq(sessions.token, rawToken)));
}

export async function deleteAllUserSessions(userId: string): Promise<void> {
  await db.delete(sessions).where(eq(sessions.userId, userId));
}

export async function deleteOtherUserSessions(
  userId: string,
  keepRawToken: string
): Promise<void> {
  const hashed = hashSessionToken(keepRawToken);
  await db
    .delete(sessions)
    .where(
      and(
        eq(sessions.userId, userId),
        ne(sessions.token, hashed),
        ne(sessions.token, keepRawToken)
      )
    );
}

export async function deactivateUserPushToken(userId: string, token: string): Promise<void> {
  await db
    .update(pushTokens)
    .set({ active: false, updatedAt: new Date().toISOString() })
    .where(and(eq(pushTokens.userId, userId), eq(pushTokens.token, token)));
}

export function extractToken(req: FastifyRequest): string | null {
  const authHeader = req.headers.authorization;
  if (typeof authHeader === 'string' && authHeader.startsWith('Bearer ')) {
    const token = authHeader.slice(7).trim();
    if (token) return token;
  }
  return null;
}

export async function getUserFromRequest(req: FastifyRequest): Promise<UserDTO | null> {
  const rawToken = extractToken(req);
  if (!rawToken) return null;

  const hashed = hashSessionToken(rawToken);
  const nowIso = new Date().toISOString();

  // Match hashed token (v0.1.6+) or legacy raw token during staged rollout.
  const [session] = await db
    .select()
    .from(sessions)
    .where(
      and(
        or(eq(sessions.token, hashed), eq(sessions.token, rawToken)),
        gt(sessions.expiresAt, nowIso)
      )
    )
    .limit(1);

  if (!session) return null;

  const [user] = await db
    .select({
      id: users.id,
      name: users.name,
      email: users.email,
      initials: users.initials,
      role: users.role,
      emailVerified: users.emailVerified,
      emailVerifiedAt: users.emailVerifiedAt,
      createdAt: users.createdAt,
    })
    .from(users)
    .where(eq(users.id, session.userId));

  if (!user) return null;
  return {
    id: user.id,
    name: user.name,
    email: user.email,
    initials: user.initials,
    role: (user.role === 'admin' ? 'admin' : 'user') as UserRole,
    emailVerified: Boolean(user.emailVerified),
    emailVerifiedAt: user.emailVerifiedAt || '',
    createdAt: user.createdAt,
  };
}

export async function requireUser(
  req: FastifyRequest,
  reply: FastifyReply
): Promise<UserDTO | null> {
  const user = await getUserFromRequest(req);
  if (!user) {
    reply.status(401).send({ error: 'Authentication required. Please sign in.' });
    return null;
  }
  if (isEmailVerificationRequired() && !user.emailVerified) {
    reply.status(403).send({
      code: 'EMAIL_NOT_VERIFIED',
      email: user.email,
      error: 'Email verification required before accessing your workspace.',
    });
    return null;
  }
  return user;
}

export async function requireAdmin(
  req: FastifyRequest,
  reply: FastifyReply
): Promise<UserDTO | null> {
  const user = await requireUser(req, reply);
  if (!user) return null;
  if (user.role !== 'admin') {
    reply.status(403).send({ error: 'Admin access required.' });
    return null;
  }
  return user;
}

export const DEFAULT_USER_SETTINGS: AppSettingsDTO = {
  theme: 'dark',
  accentColor: 'indigo',
  userName: 'Cadence User',
  userInitials: 'CU',
  geminiApiKey: '',
  geminiModel: 'gemini-3.5-flash-lite',
  leetcodeUsername: '',
  githubUsername: '',
  habitWarningTime: '22:00',
  resumeSkills: '',
  firecrawlApiKey: '',
  firecrawlUrls: '',
};

export async function getUserSettingsMap(userId: string): Promise<Record<string, string>> {
  const rows = await db.select().from(settings).where(eq(settings.userId, userId));
  const map: Record<string, string> = {};
  for (const r of rows) {
    map[r.key] = r.value;
  }
  return map;
}

export async function getUserSettingsDTO(userId: string): Promise<AppSettingsDTO> {
  const map = await getUserSettingsMap(userId);
  return {
    theme: (map.theme as AppSettingsDTO['theme']) || DEFAULT_USER_SETTINGS.theme,
    accentColor:
      (map.accentColor as AppSettingsDTO['accentColor']) || DEFAULT_USER_SETTINGS.accentColor,
    userName: map.userName || DEFAULT_USER_SETTINGS.userName,
    userInitials: map.userInitials || DEFAULT_USER_SETTINGS.userInitials,
    geminiApiKey: map.geminiApiKey ?? DEFAULT_USER_SETTINGS.geminiApiKey,
    geminiModel: map.geminiModel || DEFAULT_USER_SETTINGS.geminiModel,
    leetcodeUsername: map.leetcodeUsername ?? DEFAULT_USER_SETTINGS.leetcodeUsername,
    githubUsername: map.githubUsername ?? DEFAULT_USER_SETTINGS.githubUsername,
    habitWarningTime: map.habitWarningTime || DEFAULT_USER_SETTINGS.habitWarningTime,
    resumeSkills: map.resumeSkills ?? DEFAULT_USER_SETTINGS.resumeSkills,
    firecrawlApiKey: map.firecrawlApiKey ?? DEFAULT_USER_SETTINGS.firecrawlApiKey,
    firecrawlUrls: map.firecrawlUrls ?? DEFAULT_USER_SETTINGS.firecrawlUrls,
  };
}

export async function upsertUserSettings(
  userId: string,
  entries: Record<string, string | undefined>
): Promise<void> {
  const now = new Date().toISOString();
  for (const [key, value] of Object.entries(entries)) {
    if (value === undefined) continue;
    await db
      .insert(settings)
      .values({
        id: `${userId}:${key}`,
        userId,
        key,
        value: String(value),
        updatedAt: now,
      })
      .onConflictDoUpdate({
        target: settings.id,
        set: { value: String(value), updatedAt: now },
      });
  }
}

export async function resolveUserCalendarId(
  userId: string,
  preferredType: string
): Promise<string> {
  const userCals = await db
    .select()
    .from(calendars)
    .where(eq(calendars.userId, userId));
  const match = userCals.find((c) => c.type === preferredType);
  if (match) return match.id;
  if (userCals[0]) return userCals[0].id;
  const id = `cal-${userId}-${preferredType}`;
  await db.insert(calendars).values({
    id,
    userId,
    name: preferredType === 'exam' ? 'Exam Study & Revision' : 'Personal & Tasks',
    color: '#3b82f6',
    type: preferredType,
    isVisible: true,
    createdAt: new Date().toISOString(),
  });
  return id;
}
