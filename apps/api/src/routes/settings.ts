import { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { UpdateSettingsSchema, type ProviderConnectionTestDTO } from '@cadence/shared';
import {
  getUserSettingsDTO,
  requireUser,
  upsertUserSettings,
} from '../services/auth.js';

const TestConnectionSchema = z.object({
  provider: z.enum(['gemini', 'firecrawl']),
  apiKey: z.string().max(300).optional(),
});

export async function settingsRoutes(app: FastifyInstance): Promise<void> {
  app.get('/api/settings', async (req, reply) => {
    const user = await requireUser(req, reply);
    if (!user) return;
    const result = await getUserSettingsDTO(user.id);
    return { settings: result };
  });

  app.put('/api/settings', async (req, reply) => {
    const user = await requireUser(req, reply);
    if (!user) return;

    const parsed = UpdateSettingsSchema.safeParse(req.body);
    if (!parsed.success) {
      return reply.status(400).send({ error: parsed.error.flatten() });
    }

    const patch: Record<string, string | undefined> = {};
    for (const [key, value] of Object.entries(parsed.data)) {
      if (value !== undefined) patch[key] = String(value);
    }
    await upsertUserSettings(user.id, patch);

    const result = await getUserSettingsDTO(user.id);
    return { settings: result };
  });

  app.post('/api/settings/test-connection', async (req, reply) => {
    const user = await requireUser(req, reply);
    if (!user) return;

    const parsed = TestConnectionSchema.safeParse(req.body);
    if (!parsed.success) {
      return reply.status(400).send({ error: 'Invalid provider test request.' });
    }

    const saved = await getUserSettingsDTO(user.id);
    const { provider } = parsed.data;
    const rawKey = (parsed.data.apiKey ?? '').trim();

    if (provider === 'gemini') {
      const apiKey = rawKey || (saved.geminiApiKey || '').trim() || (process.env.GEMINI_API_KEY || '').trim();
      if (!apiKey) {
        const res: ProviderConnectionTestDTO = {
          provider,
          status: 'not_configured',
          message: 'No Gemini API key configured.',
        };
        return res;
      }
      try {
        const resp = await fetch(
          `https://generativelanguage.googleapis.com/v1beta/models?pageSize=1&key=${encodeURIComponent(apiKey)}`,
          { signal: AbortSignal.timeout(8_000) }
        );
        if (resp.ok) {
          return {
            provider,
            status: 'connected',
            message: 'Gemini API key verified successfully.',
          } satisfies ProviderConnectionTestDTO;
        }
        if (resp.status === 400 || resp.status === 401 || resp.status === 403) {
          return {
            provider,
            status: 'invalid_key',
            message: 'Gemini rejected this API key. Check key validity and restrictions.',
          } satisfies ProviderConnectionTestDTO;
        }
        if (resp.status === 429) {
          return {
            provider,
            status: 'rate_limited',
            message: 'Gemini quota or rate limit reached. Try again later.',
          } satisfies ProviderConnectionTestDTO;
        }
        return {
          provider,
          status: 'unavailable',
          message: `Gemini returned HTTP ${resp.status}. Try again shortly.`,
        } satisfies ProviderConnectionTestDTO;
      } catch {
        return {
          provider,
          status: 'unavailable',
          message: 'Could not reach Gemini API. Check network connectivity.',
        } satisfies ProviderConnectionTestDTO;
      }
    }

    // Firecrawl test using lightweight credit/usage endpoint (does not burn credits)
    const apiKey = rawKey || (saved.firecrawlApiKey || '').trim() || (process.env.FIRECRAWL_API_KEY || '').trim();
    if (!apiKey) {
      return {
        provider,
        status: 'not_configured',
        message: 'No Firecrawl API key configured.',
      } satisfies ProviderConnectionTestDTO;
    }
    try {
      const resp = await fetch('https://api.firecrawl.dev/v1/team/credit-usage', {
        headers: { Authorization: `Bearer ${apiKey}` },
        signal: AbortSignal.timeout(8_000),
      });
      if (resp.ok) {
        return {
          provider,
          status: 'connected',
          message: 'Firecrawl API key verified successfully.',
        } satisfies ProviderConnectionTestDTO;
      }
      if (resp.status === 401 || resp.status === 403) {
        return {
          provider,
          status: 'invalid_key',
          message: 'Firecrawl rejected this API key.',
        } satisfies ProviderConnectionTestDTO;
      }
      if (resp.status === 429) {
        return {
          provider,
          status: 'rate_limited',
          message: 'Firecrawl rate limit reached.',
        } satisfies ProviderConnectionTestDTO;
      }
      return {
        provider,
        status: 'unavailable',
        message: `Firecrawl returned HTTP ${resp.status}. Try again shortly.`,
      } satisfies ProviderConnectionTestDTO;
    } catch {
      return {
        provider,
        status: 'unavailable',
        message: 'Could not reach Firecrawl API.',
      } satisfies ProviderConnectionTestDTO;
    }
  });
}
