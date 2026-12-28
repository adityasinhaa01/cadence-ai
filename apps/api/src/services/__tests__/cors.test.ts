import { describe, expect, it } from 'vitest';
import { createCorsOriginChecker, parseCorsAllowlist } from '../cors.js';

function checkOrigin(
  checker: ReturnType<typeof createCorsOriginChecker>,
  origin: string | undefined
): boolean {
  let result = false;
  checker.origin(origin, (_err, allow) => {
    result = allow;
  });
  return result;
}

describe('Strict Fail-Closed CORS', () => {
  it('parses valid origins and rejects wildcards, null, and malformed entries', () => {
    const parsed = parseCorsAllowlist(
      'https://cadence-ai-plum.vercel.app/, https://localhost, *, null, ftp://bad.example.com, not-a-url'
    );
    expect(parsed.origins).toEqual([
      'https://cadence-ai-plum.vercel.app',
      'https://localhost',
    ]);
    expect(parsed.rejected).toEqual(['*', 'null', 'ftp://bad.example.com', 'not-a-url']);
  });

  it('fails closed in production when CORS_ORIGIN is missing or invalid', () => {
    const missing = createCorsOriginChecker({ isProduction: true, rawOrigins: undefined });
    expect(missing.failClosed).toBe(true);
    expect(checkOrigin(missing, 'https://evil.example.com')).toBe(false);
    expect(checkOrigin(missing, 'https://cadence-ai-plum.vercel.app')).toBe(false);
    expect(checkOrigin(missing, 'null')).toBe(false);
    // Native/server requests with no Origin header still pass
    expect(checkOrigin(missing, undefined)).toBe(true);

    const invalid = createCorsOriginChecker({ isProduction: true, rawOrigins: '*,null' });
    expect(invalid.failClosed).toBe(true);
    expect(checkOrigin(invalid, 'https://evil.example.com')).toBe(false);
  });

  it('allows only exact allowlisted production origins (Web + Android Capacitor)', () => {
    const prod = createCorsOriginChecker({
      isProduction: true,
      rawOrigins: 'https://cadence-ai-plum.vercel.app,https://localhost',
    });
    expect(prod.failClosed).toBe(false);
    expect(checkOrigin(prod, 'https://cadence-ai-plum.vercel.app')).toBe(true);
    expect(checkOrigin(prod, 'https://localhost')).toBe(true);
    expect(checkOrigin(prod, undefined)).toBe(true);

    // Must reject untrusted, dev, wildcard, and null origins in production
    expect(checkOrigin(prod, 'https://evil.example.com')).toBe(false);
    expect(checkOrigin(prod, 'http://localhost:5173')).toBe(false);
    expect(checkOrigin(prod, 'https://cadence-ai-plum.vercel.app.evil.com')).toBe(false);
    expect(checkOrigin(prod, 'null')).toBe(false);
    expect(checkOrigin(prod, '*')).toBe(false);
  });

  it('allows local dev origins only outside production when unset', () => {
    const dev = createCorsOriginChecker({ isProduction: false, rawOrigins: undefined });
    expect(dev.failClosed).toBe(false);
    expect(checkOrigin(dev, 'http://localhost:5173')).toBe(true);
    expect(checkOrigin(dev, 'https://localhost')).toBe(true);
    expect(checkOrigin(dev, 'https://evil.example.com')).toBe(false);
    expect(checkOrigin(dev, 'null')).toBe(false);
  });
});
