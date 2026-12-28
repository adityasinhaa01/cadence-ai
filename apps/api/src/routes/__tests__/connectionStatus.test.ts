import { describe, expect, it } from 'vitest';
import {
  computeCredentialFingerprint,
  resolvePublicProviderStatus,
} from '../settings.js';

describe('Persistent API connection status resolution', () => {
  it('returns not_configured when key is empty', () => {
    const res = resolvePublicProviderStatus({
      provider: 'gemini',
      apiKey: '',
      model: 'gemini-3.5-flash-lite',
    });
    expect(res.status).toBe('not_configured');
  });

  it('preserves connected status while fresh and never exposes fingerprint', () => {
    const fp = computeCredentialFingerprint('firecrawl', 'fc-secret-key-123');
    const now = Date.now();
    const res = resolvePublicProviderStatus({
      provider: 'firecrawl',
      apiKey: 'fc-secret-key-123',
      stored: {
        status: 'connected',
        message: 'Verified.',
        lastCheckedAt: new Date(now - 60_000).toISOString(),
        lastVerifiedAt: new Date(now - 60_000).toISOString(),
        fingerprint: fp,
      },
      nowMs: now,
    });
    expect(res.status).toBe('connected');
    expect(res.isStale).toBe(false);
    expect((res as unknown as Record<string, unknown>).fingerprint).toBeUndefined();
  });

  it('invalidates cached status when API key or model changes', () => {
    const oldFp = computeCredentialFingerprint('gemini', 'AIza-old-key', 'gemini-2.5-flash');
    const now = Date.now();
    const changedKey = resolvePublicProviderStatus({
      provider: 'gemini',
      apiKey: 'AIza-new-key',
      model: 'gemini-2.5-flash',
      stored: {
        status: 'connected',
        message: 'Verified.',
        lastCheckedAt: new Date(now).toISOString(),
        fingerprint: oldFp,
      },
      nowMs: now,
    });
    expect(changedKey.status).toBe('not_verified');

    const changedModel = resolvePublicProviderStatus({
      provider: 'gemini',
      apiKey: 'AIza-old-key',
      model: 'gemini-3.5-flash-lite',
      stored: {
        status: 'connected',
        message: 'Verified.',
        lastCheckedAt: new Date(now).toISOString(),
        fingerprint: oldFp,
      },
      nowMs: now,
    });
    expect(changedModel.status).toBe('not_verified');
  });

  it('marks status as stale after 24-hour freshness window while keeping lastVerifiedAt', () => {
    const fp = computeCredentialFingerprint('firecrawl', 'fc-key-456');
    const verifiedAt = new Date('2026-12-26T00:00:00.000Z');
    const nowMs = verifiedAt.getTime() + 26 * 60 * 60 * 1000;
    const res = resolvePublicProviderStatus({
      provider: 'firecrawl',
      apiKey: 'fc-key-456',
      stored: {
        status: 'connected',
        message: 'Verified.',
        lastCheckedAt: verifiedAt.toISOString(),
        lastVerifiedAt: verifiedAt.toISOString(),
        fingerprint: fp,
      },
      nowMs,
    });
    expect(res.status).toBe('stale');
    expect(res.isStale).toBe(true);
    expect(res.lastVerifiedAt).toBe(verifiedAt.toISOString());
  });
});
