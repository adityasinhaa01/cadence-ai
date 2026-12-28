import crypto from 'node:crypto';
import { FastifyInstance } from 'fastify';
import { z } from 'zod';
import {
  UpdateSettingsSchema,
  type ConnectionStatusesDTO,
  type ProviderConnectionTestDTO,
} from '@cadence/shared';
import {
  getUserSettingsDTO,
  getUserSettingsMap,
  requireUser,
  upsertUserSettings,
} from '../services/auth.js';

const CONNECTION_STATUS_KEY = 'apiConnectionStatusJson';

const TestConnectionSchema = z.object({
  provider: z.enum(['gemini', 'firecrawl']),
  apiKey: z.string().max(300).optional(),
});

interface StoredProviderStatus {
  status: ProviderConnectionTestDTO['status'];
  message: string;
  lastCheckedAt: string;
  lastVerifiedAt?: string;
  fingerprint: string; // Strictly server-side; NEVER returned to clients.
}

type StoredConnectionMap = Partial<Record<'gemini' | 'firecrawl', StoredProviderStatus>>;

const inFlightTests = new Map<string, Promise<ProviderConnectionTestDTO>>();

function getFreshnessMs(): number {
  const hours = Number(process.env.CONNECTION_STATUS_FRESHNESS_HOURS || 24);
  if (!Number.isFinite(hours) || hours <= 0) return 24 * 60 * 60 * 1000;
  return hours * 60 * 60 * 1000;
}

export function computeCredentialFingerprint(
  provider: 'gemini' | 'firecrawl',
  apiKey: string,
  model?: string
): string {
  const payload = `${provider}:${apiKey.trim()}:${(model || '').trim()}`;
  return crypto.createHash('sha256').update(payload).digest('hex').slice(0, 32);
}

function parseStoredMap(raw: string | undefined): StoredConnectionMap {
  if (!raw) return {};
  try {
    const parsed = JSON.parse(raw);
    return typeof parsed === 'object' && parsed !== null ? (parsed as StoredConnectionMap) : {};
  } catch {
    return {};
  }
}

export function resolvePublicProviderStatus(params: {
  provider: 'gemini' | 'firecrawl';
  apiKey: string;
  model?: string;
  stored?: StoredProviderStatus;
  nowMs?: number;
}): ProviderConnectionTestDTO {
  const cleanKey = params.apiKey.trim();
  if (!cleanKey) {
    return {
      provider: params.provider,
      status: 'not_configured',
      message: `No ${params.provider === 'gemini' ? 'Gemini' : 'Firecrawl'} API key configured.`,
    };
  }

  const currentFp = computeCredentialFingerprint(params.provider, cleanKey, params.model);
  if (!params.stored || params.stored.fingerprint !== currentFp) {
    return {
      provider: params.provider,
      status: 'not_verified',
      message: 'API key configured but not yet verified.',
    };
  }

  const nowMs = params.nowMs ?? Date.now();
  const checkedMs = Date.parse(params.stored.lastCheckedAt);
  const isStale =
    !Number.isNaN(checkedMs) && nowMs - checkedMs > getFreshnessMs();

  return {
    provider: params.provider,
    status: isStale && params.stored.status === 'connected' ? 'stale' : params.stored.status,
    message:
      isStale && params.stored.status === 'connected'
        ? 'Verification is older than 24 hours. Click Test to revalidate.'
        : params.stored.message,
    lastCheckedAt: params.stored.lastCheckedAt,
    lastVerifiedAt: params.stored.lastVerifiedAt,
    isStale,
  };
}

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

async function runProviderProbe(
  provider: 'gemini' | 'firecrawl',
  apiKey: string
): Promise<{ status: ProviderConnectionTestDTO['status']; message: string }> {
  if (provider === 'gemini') {
    try {
      const resp = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models?pageSize=1&key=${encodeURIComponent(apiKey)}`,
        { signal: AbortSignal.timeout(8_000) }
      );
      if (resp.ok) {
        return { status: 'connected', message: 'Gemini API key verified successfully.' };
      }
      if (resp.status === 400 || resp.status === 401 || resp.status === 403) {
        return {
          status: 'invalid_key',
          message: 'Gemini rejected this API key. Check key validity and restrictions.',
        };
      }
      if (resp.status === 429) {
        return {
          status: 'rate_limited',
          message: 'Gemini quota or rate limit reached. Try again later.',
        };
      }
      return {
        status: 'unavailable',
        message: `Gemini returned HTTP ${resp.status}. Service may be temporarily unavailable.`,
      };
    } catch {
      return {
        status: 'unavailable',
        message: 'Could not reach Gemini API. Check network connectivity.',
      };
    }
  }

  try {
    const resp = await fetch('https://api.firecrawl.dev/v2/team/credit-usage', {
      method: 'GET',
      headers: { Authorization: `Bearer ${apiKey}` },
      signal: AbortSignal.timeout(8_000),
    });
    return classifyFirecrawlStatus(resp.status);
  } catch {
    return {
      status: 'unavailable',
      message: 'Could not reach Firecrawl API. Check network connectivity.',
    };
  }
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

  // Read-only cached status endpoint — NEVER triggers external provider API calls.
  app.get('/api/settings/connection-status', async (req, reply) => {
    const user = await requireUser(req, reply);
    if (!user) return;

    const [saved, rawMap] = await Promise.all([
      getUserSettingsDTO(user.id),
      getUserSettingsMap(user.id),
    ]);
    const storedMap = parseStoredMap(rawMap[CONNECTION_STATUS_KEY]);

    const geminiKey = (saved.geminiApiKey || '').trim() || (process.env.GEMINI_API_KEY || '').trim();
    const firecrawlKey =
      (saved.firecrawlApiKey || '').trim() || (process.env.FIRECRAWL_API_KEY || '').trim();

    const response: ConnectionStatusesDTO = {
      gemini: resolvePublicProviderStatus({
        provider: 'gemini',
        apiKey: geminiKey,
        model: saved.geminiModel,
        stored: storedMap.gemini,
      }),
      firecrawl: resolvePublicProviderStatus({
        provider: 'firecrawl',
        apiKey: firecrawlKey,
        stored: storedMap.firecrawl,
      }),
    };
    return response;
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
    const apiKey =
      provider === 'gemini'
        ? rawKey || (saved.geminiApiKey || '').trim() || (process.env.GEMINI_API_KEY || '').trim()
        : rawKey || (saved.firecrawlApiKey || '').trim() || (process.env.FIRECRAWL_API_KEY || '').trim();

    if (!apiKey) {
      return {
        provider,
        status: 'not_configured',
        message: `No ${provider === 'gemini' ? 'Gemini' : 'Firecrawl'} API key configured.`,
      } satisfies ProviderConnectionTestDTO;
    }

    const model = provider === 'gemini' ? saved.geminiModel : undefined;
    const fingerprint = computeCredentialFingerprint(provider, apiKey, model);
    const dedupeKey = `${user.id}:${provider}:${fingerprint}`;

    // Deduplicate concurrent tests for the exact same account + provider + credential.
    const existingInFlight = inFlightTests.get(dedupeKey);
    if (existingInFlight) {
      return existingInFlight;
    }

    const promise = (async (): Promise<ProviderConnectionTestDTO> => {
      const result = await runProviderProbe(provider, apiKey);
      const nowIso = new Date().toISOString();

      // Re-read current stored map to avoid clobbering sibling provider or newer key fingerprint.
      const [latestSaved, latestRawMap] = await Promise.all([
        getUserSettingsDTO(user.id),
        getUserSettingsMap(user.id),
      ]);
      const latestMap = parseStoredMap(latestRawMap[CONNECTION_STATUS_KEY]);
      const currentSavedKey =
        provider === 'gemini'
          ? (latestSaved.geminiApiKey || '').trim() || (process.env.GEMINI_API_KEY || '').trim()
          : (latestSaved.firecrawlApiKey || '').trim() || (process.env.FIRECRAWL_API_KEY || '').trim();
      const currentSavedFp = computeCredentialFingerprint(
        provider,
        currentSavedKey,
        provider === 'gemini' ? latestSaved.geminiModel : undefined
      );

      // Persist ONLY if credentials did not change while the request was in flight
      // (or when explicitly testing a freshly typed key that hasn't been saved yet).
      const prev = latestMap[provider];
      if (!rawKey || currentSavedFp === fingerprint) {
        // Never overwrite a previously verified credential as invalid on a temporary outage.
        const shouldPreserveLastVerified =
          prev?.fingerprint === fingerprint && result.status === 'unavailable';
        latestMap[provider] = {
          status: result.status,
          message: result.message,
          lastCheckedAt: nowIso,
          lastVerifiedAt:
            result.status === 'connected'
              ? nowIso
              : shouldPreserveLastVerified
              ? prev?.lastVerifiedAt
              : prev?.fingerprint === fingerprint
              ? prev?.lastVerifiedAt
              : undefined,
          fingerprint,
        };
        await upsertUserSettings(user.id, {
          [CONNECTION_STATUS_KEY]: JSON.stringify(latestMap),
        });
      }

      return {
        provider,
        status: result.status,
        message: result.message,
        lastCheckedAt: nowIso,
        lastVerifiedAt:
          result.status === 'connected' ? nowIso : prev?.lastVerifiedAt,
        isStale: false,
      };
    })().finally(() => {
      inFlightTests.delete(dedupeKey);
    });

    inFlightTests.set(dedupeKey, promise);
    return promise;
  });
}
