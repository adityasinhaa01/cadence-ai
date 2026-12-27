import crypto from 'node:crypto';
import type { NotificationChannelId } from '@cadence/shared';

interface ServiceAccountCreds {
  projectId: string;
  clientEmail: string;
  privateKey: string;
}

let cachedAccessToken: { token: string; expiresAtMs: number } | null = null;

function loadFirebaseServiceAccount(): ServiceAccountCreds | null {
  let rawJson = (process.env.FIREBASE_SERVICE_ACCOUNT_JSON || '').trim();
  if (
    (rawJson.startsWith("'") && rawJson.endsWith("'")) ||
    (rawJson.startsWith('"') && rawJson.endsWith('"'))
  ) {
    rawJson = rawJson.slice(1, -1).trim();
  }
  if (rawJson) {
    try {
      const parsed = JSON.parse(rawJson) as {
        project_id?: string;
        client_email?: string;
        private_key?: string;
      };
      if (parsed.project_id && parsed.client_email && parsed.private_key) {
        return {
          projectId: parsed.project_id,
          clientEmail: parsed.client_email,
          privateKey: parsed.private_key.replace(/\\n/g, '\n'),
        };
      }
    } catch {
      return null;
    }
  }

  const projectId = (process.env.FIREBASE_PROJECT_ID || '').trim();
  const clientEmail = (process.env.FIREBASE_CLIENT_EMAIL || '').trim();
  const privateKey = (process.env.FIREBASE_PRIVATE_KEY || '').replace(/\\n/g, '\n').trim();
  if (projectId && clientEmail && privateKey) {
    return { projectId, clientEmail, privateKey };
  }
  return null;
}

export function getFcmStatus(): { configured: boolean; projectId?: string } {
  const creds = loadFirebaseServiceAccount();
  return creds ? { configured: true, projectId: creds.projectId } : { configured: false };
}

function base64UrlEncode(input: Buffer | string): string {
  return Buffer.from(input)
    .toString('base64')
    .replace(/=/g, '')
    .replace(/\+/g, '-')
    .replace(/\//g, '_');
}

async function getGoogleOAuthToken(creds: ServiceAccountCreds): Promise<string> {
  if (cachedAccessToken && Date.now() < cachedAccessToken.expiresAtMs - 60_000) {
    return cachedAccessToken.token;
  }

  const nowSec = Math.floor(Date.now() / 1000);
  const header = base64UrlEncode(JSON.stringify({ alg: 'RS256', typ: 'JWT' }));
  const payload = base64UrlEncode(
    JSON.stringify({
      iss: creds.clientEmail,
      scope: 'https://www.googleapis.com/auth/firebase.messaging',
      aud: 'https://oauth2.googleapis.com/token',
      iat: nowSec,
      exp: nowSec + 3600,
    })
  );
  const signingInput = `${header}.${payload}`;
  const signer = crypto.createSign('RSA-SHA256');
  signer.update(signingInput);
  const signature = base64UrlEncode(signer.sign(creds.privateKey));
  const assertion = `${signingInput}.${signature}`;

  const res = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer',
      assertion,
    }),
    signal: AbortSignal.timeout(10_000),
  });

  if (!res.ok) {
    throw new Error(`FCM OAuth token exchange failed: HTTP ${res.status}`);
  }
  const json = (await res.json()) as { access_token?: string; expires_in?: number };
  if (!json.access_token) {
    throw new Error('FCM OAuth response missing access_token');
  }

  cachedAccessToken = {
    token: json.access_token,
    expiresAtMs: Date.now() + (json.expires_in || 3600) * 1000,
  };
  return cachedAccessToken.token;
}

export interface FcmSendResult {
  sent: number;
  failed: number;
  invalidTokens: string[];
  error?: string;
}

export async function sendFcmPushToTokens(params: {
  tokens: string[];
  title: string;
  body: string;
  channelId: NotificationChannelId;
  data?: Record<string, string>;
}): Promise<FcmSendResult> {
  if (params.tokens.length === 0) {
    return { sent: 0, failed: 0, invalidTokens: [] };
  }
  const creds = loadFirebaseServiceAccount();
  if (!creds) {
    return {
      sent: 0,
      failed: 0,
      invalidTokens: [],
      error: 'FCM credentials not configured on backend',
    };
  }

  let accessToken: string;
  try {
    accessToken = await getGoogleOAuthToken(creds);
  } catch (err) {
    return {
      sent: 0,
      failed: params.tokens.length,
      invalidTokens: [],
      error: err instanceof Error ? err.message : 'OAuth error',
    };
  }

  let sent = 0;
  let failed = 0;
  const invalidTokens: string[] = [];
  const endpoint = `https://fcm.googleapis.com/v1/projects/${encodeURIComponent(
    creds.projectId
  )}/messages:send`;

  const androidPriority =
    params.channelId === 'calendar' || params.channelId === 'exams' ? 'HIGH' : 'NORMAL';

  await Promise.all(
    params.tokens.map(async (token) => {
      for (let attempt = 0; attempt < 2; attempt++) {
        try {
          const res = await fetch(endpoint, {
            method: 'POST',
            headers: {
              Authorization: `Bearer ${accessToken}`,
              'Content-Type': 'application/json',
            },
            body: JSON.stringify({
              message: {
                token,
                notification: {
                  title: params.title,
                  body: params.body,
                },
                data: params.data || {},
                android: {
                  priority: androidPriority,
                  notification: {
                    channel_id: `cadence_${params.channelId}`,
                    icon: 'ic_stat_cadence',
                    click_action: 'FCM_PLUGIN_ACTIVITY',
                  },
                },
              },
            }),
            signal: AbortSignal.timeout(10_000),
          });

          if (res.ok) {
            sent++;
            return;
          }
          const errText = await res.text().catch(() => '');
          if (
            res.status === 404 ||
            errText.includes('UNREGISTERED') ||
            errText.includes('INVALID_ARGUMENT')
          ) {
            failed++;
            invalidTokens.push(token);
            return;
          }
          if (res.status >= 500 && attempt === 0) {
            await new Promise((r) => setTimeout(r, 500));
            continue;
          }
          failed++;
          return;
        } catch {
          if (attempt === 0) {
            await new Promise((r) => setTimeout(r, 500));
            continue;
          }
          failed++;
        }
      }
    })
  );

  return { sent, failed, invalidTokens };
}
