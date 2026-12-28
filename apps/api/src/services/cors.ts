/**
 * Strict, fail-closed CORS origin evaluator for Cadence API.
 * - Rejects wildcard '*' and literal 'null' origins.
 * - In production, fails closed (denies all browser origins) if CORS_ORIGIN
 *   is missing or contains no valid explicit origins.
 * - Requests without an Origin header (native clients, curl, health checks)
 *   are not subject to browser CORS restrictions.
 */

const DEV_DEFAULT_ORIGINS = [
  'http://localhost:5173',
  'http://127.0.0.1:5173',
  'http://localhost:3000',
  'http://localhost:4173',
  'https://localhost',
];

export function parseCorsAllowlist(raw: string | undefined): {
  origins: string[];
  rejected: string[];
} {
  if (!raw || !raw.trim()) {
    return { origins: [], rejected: [] };
  }
  const origins: string[] = [];
  const rejected: string[] = [];

  for (const part of raw.split(',')) {
    const candidate = part.trim().replace(/\/+$/, '');
    if (!candidate) continue;
    if (candidate === '*' || candidate.toLowerCase() === 'null') {
      rejected.push(candidate);
      continue;
    }
    try {
      const parsed = new URL(candidate);
      if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
        rejected.push(candidate);
        continue;
      }
      origins.push(parsed.origin);
    } catch {
      rejected.push(candidate);
    }
  }

  return {
    origins: Array.from(new Set(origins)),
    rejected,
  };
}

export function createCorsOriginChecker(params: {
  isProduction: boolean;
  rawOrigins?: string;
}): {
  allowlist: string[];
  rejectedEntries: string[];
  failClosed: boolean;
  origin: (origin: string | undefined, cb: (err: Error | null, allow: boolean) => void) => void;
} {
  const { origins, rejected } = parseCorsAllowlist(params.rawOrigins);
  const failClosed = params.isProduction && origins.length === 0;
  const allowlist =
    origins.length > 0 ? origins : params.isProduction ? [] : DEV_DEFAULT_ORIGINS;
  const allowSet = new Set(allowlist);

  return {
    allowlist,
    rejectedEntries: rejected,
    failClosed,
    origin(reqOrigin, cb) {
      // Non-browser / native requests without an Origin header are unaffected by CORS.
      if (!reqOrigin) {
        cb(null, true);
        return;
      }
      if (reqOrigin === 'null' || reqOrigin === '*') {
        cb(null, false);
        return;
      }
      if (failClosed) {
        cb(null, false);
        return;
      }
      const normalized = reqOrigin.trim().replace(/\/+$/, '');
      cb(null, allowSet.has(normalized));
    },
  };
}
