import crypto from 'node:crypto';
import { FastifyInstance } from 'fastify';
import { eq } from 'drizzle-orm';
import { SignInSchema, SignUpSchema } from '@cadence/shared';
import { db, seedUserWorkspace } from '../db/index.js';
import { users } from '../db/schema.js';
import {
  createSession,
  deleteSession,
  extractToken,
  getUserFromRequest,
  hashPassword,
  makeInitials,
  upsertUserSettings,
  verifyPassword,
} from '../services/auth.js';

export async function authRoutes(app: FastifyInstance): Promise<void> {
  app.post('/api/auth/signup', async (req, reply) => {
    const parsed = SignUpSchema.safeParse(req.body);
    if (!parsed.success) {
      return reply.status(400).send({ error: parsed.error.flatten() });
    }

    const email = parsed.data.email.toLowerCase();
    const [existing] = await db.select().from(users).where(eq(users.email, email));
    if (existing) {
      return reply.status(409).send({ error: 'An account with this email already exists.' });
    }

    const existingUsers = await db.select({ id: users.id }).from(users);
    const isFirstUser = existingUsers.length === 0;

    const id = `usr-${crypto.randomUUID()}`;
    const initials = makeInitials(parsed.data.name);
    const role = isFirstUser ? ('admin' as const) : ('user' as const);
    const createdAt = new Date().toISOString();

    await db.insert(users).values({
      id,
      name: parsed.data.name,
      email,
      passwordHash: hashPassword(parsed.data.password),
      initials,
      role,
      createdAt,
    });

    await seedUserWorkspace(id, parsed.data.name, initials, isFirstUser);

    await upsertUserSettings(id, {
      userName: parsed.data.name,
      userInitials: initials,
      geminiApiKey: parsed.data.geminiApiKey?.trim() || undefined,
      firecrawlApiKey: parsed.data.firecrawlApiKey?.trim() || undefined,
      leetcodeUsername: parsed.data.leetcodeUsername?.trim() || undefined,
      githubUsername: parsed.data.githubUsername?.trim() || undefined,
    });

    const token = await createSession(id);
    return reply.status(201).send({
      user: { id, name: parsed.data.name, email, initials, role, createdAt },
      token,
    });
  });

  app.post('/api/auth/signin', async (req, reply) => {
    const parsed = SignInSchema.safeParse(req.body);
    if (!parsed.success) {
      return reply.status(400).send({ error: parsed.error.flatten() });
    }

    const email = parsed.data.email.toLowerCase();
    const [user] = await db.select().from(users).where(eq(users.email, email));
    if (!user || !verifyPassword(parsed.data.password, user.passwordHash)) {
      return reply.status(401).send({ error: 'Invalid email or password.' });
    }

    const token = await createSession(user.id);
    return {
      user: {
        id: user.id,
        name: user.name,
        email: user.email,
        initials: user.initials,
        role: user.role === 'admin' ? 'admin' : 'user',
        createdAt: user.createdAt,
      },
      token,
    };
  });

  app.get('/api/auth/me', async (req, reply) => {
    const user = await getUserFromRequest(req);
    if (!user) {
      return reply.status(401).send({ error: 'Not authenticated' });
    }
    return { user };
  });

  app.post('/api/auth/signout', async (req) => {
    const token = extractToken(req);
    if (token) {
      await deleteSession(token);
    }
    return { ok: true };
  });
}
