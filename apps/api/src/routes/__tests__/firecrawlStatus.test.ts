import { describe, expect, it } from 'vitest';
import { classifyFirecrawlStatus } from '../settings.js';

describe('Firecrawl v2 connection status classification', () => {
  it('classifies 2xx as connected', () => {
    expect(classifyFirecrawlStatus(200).status).toBe('connected');
  });

  it('classifies 401/403 as invalid_key', () => {
    expect(classifyFirecrawlStatus(401).status).toBe('invalid_key');
    expect(classifyFirecrawlStatus(403).status).toBe('invalid_key');
  });

  it('classifies 402 as quota_exhausted', () => {
    expect(classifyFirecrawlStatus(402).status).toBe('quota_exhausted');
  });

  it('classifies 410 as deprecated_endpoint and NEVER as unavailable', () => {
    const res = classifyFirecrawlStatus(410);
    expect(res.status).toBe('deprecated_endpoint');
    expect(res.status).not.toBe('unavailable');
    expect(res.message.toLowerCase()).not.toContain('retry');
  });

  it('classifies 429 as rate_limited and 5xx as unavailable', () => {
    expect(classifyFirecrawlStatus(429).status).toBe('rate_limited');
    expect(classifyFirecrawlStatus(500).status).toBe('unavailable');
    expect(classifyFirecrawlStatus(503).status).toBe('unavailable');
  });
});
