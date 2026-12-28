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

export function classifyFirecrawlStatus(status: number): {
  status: ProviderConnectionTestDTO['status'];
  message: string;
} {
  if (status >= 200 && status < 300) {
    return {
      status: 'connected',
      message: 'Firecrawl API v2 key verified successfully.',
    };
  }
  if (status === 401 || status === 403) {
    return {
      status: 'invalid_key',
      message: 'Firecrawl rejected this API key. Check key validity and account access.',
    };
  }
  if (status === 402) {
    return {
      status: 'quota_exhausted',
      message: 'Firecrawl credits are exhausted. Add credits or upgrade your Firecrawl plan.',
    };
  }
  if (status === 410) {
    return {
      status: 'deprecated_endpoint',
      message:
        'Firecrawl returned HTTP 410 (deprecated endpoint). Please update Cadence to use Firecrawl API v2.',
    };
  }
  if (status === 429) {
    return {
      status: 'rate_limited',
      message: 'Firecrawl rate limit reached. Please wait briefly before testing again.',
    };
  }
  return {
    status: 'unavailable',
    message: `Firecrawl returned HTTP ${status}. Service may be temporarily unavailable.`,
  };
}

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

    // Firecrawl v2 authenticated credit-usage endpoint (does not consume scrape credits)
    const apiKey = rawKey || (saved.firecrawlApiKey || '').trim() || (process.env.FIRECRAWL_API_KEY || '').trim();
    if (!apiKey) {
      return {
        provider,
        status: 'not_configured',
        message: 'No Firecrawl API key configured.',
      } satisfies ProviderConnectionTestDTO;
    }
    try {
      const resp = await fetch('https://api.firecrawl.dev/v2/team/credit-usage', {
        method: 'GET',
        headers: { Authorization: `Bearer ${apiKey}` },
        signal: AbortSignal.timeout(8_000),
      });
      const classified = classifyFirecrawlStatus(resp.status);
      return {
        provider,
        status: classified.status,
        message: classified.message,
      } satisfies ProviderConnectionTestDTO;
    } catch {
      return {
        provider,
        status: 'unavailable',
        message: 'Could not reach Firecrawl API. Check network connectivity.',
      } satisfies ProviderConnectionTestDTO;
    }
  });
}
