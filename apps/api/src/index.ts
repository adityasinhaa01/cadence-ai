import path from 'node:path';
import { fileURLToPath } from 'node:url';
import dotenv from 'dotenv';
import Fastify from 'fastify';
import cors from '@fastify/cors';
import cron from 'node-cron';
import { initDatabase } from './db/index.js';
import { authRoutes } from './routes/auth.js';
import { adminRoutes } from './routes/admin.js';
import { calendarRoutes } from './routes/calendars.js';
import { eventRoutes } from './routes/events.js';
import { settingsRoutes } from './routes/settings.js';
import { examPlanRoutes } from './routes/examPlans.js';
import { habitRoutes } from './routes/habits.js';
import { applicationRoutes } from './routes/applications.js';
import { jobRoutes } from './routes/jobs.js';
import { marketRoutes } from './routes/market.js';
import { assistantRoutes } from './routes/assistant.js';
import { notificationRoutes } from './routes/notifications.js';
import { startHabitCron } from './services/verifiers.js';
import { startNotificationScheduler } from './services/notifications/engine.js';
import { startJobSpyBridge } from './services/jobspyProcess.js';
import { createCorsOriginChecker } from './services/cors.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
dotenv.config({ path: path.resolve(__dirname, '../../../.env') });

const PORT = Number(process.env.PORT || 3001);
const HOST = process.env.HOST || '0.0.0.0';

async function main() {
  await initDatabase();

  const trustProxyRaw = process.env.TRUST_PROXY_HOPS;
  const maxProxyHops =
    trustProxyRaw !== undefined && trustProxyRaw.trim() !== '' && Number.isFinite(Number(trustProxyRaw))
      ? Math.max(0, Math.floor(Number(trustProxyRaw)))
      : 1;
  // Trust only the configured proxy hop count (default: 1 for Heroku router)
  // so client-spoofed X-Forwarded-For headers cannot bypass IP rate limits.
  const trustProxy =
    trustProxyRaw === 'false'
      ? false
      : (_address: string, hop: number) => hop <= maxProxyHops;

  const app = Fastify({
    logger: true,
    trustProxy,
    bodyLimit: 25 * 1024 * 1024, // 25MB for multi-page PDF base64 uploads
  });
  const corsConfig = createCorsOriginChecker({
    isProduction: process.env.NODE_ENV === 'production',
    rawOrigins: process.env.CORS_ORIGIN,
  });
  if (corsConfig.rejectedEntries.length > 0) {
    app.log.warn(
      { rejected: corsConfig.rejectedEntries },
      'Ignored invalid CORS_ORIGIN entries (wildcards, null, and non-http(s) values are rejected).'
    );
  }
  if (corsConfig.failClosed) {
    app.log.error(
      'CORS_ORIGIN is missing or empty in production; failing closed and denying all browser cross-origin requests.'
    );
  }
  await app.register(cors, {
    origin: corsConfig.origin,
    methods: ['GET', 'POST', 'PATCH', 'PUT', 'DELETE', 'OPTIONS'],
    credentials: true,
  });

  app.get('/api/health', async () => ({
    status: 'ok',
    service: 'cadence-api',
    timestamp: new Date().toISOString(),
  }));

  app.get('/api/version', async () => {
    const latestVersion = (process.env.APP_LATEST_VERSION || '0.1.6').trim();
    const minSupportedVersion = (process.env.APP_MIN_SUPPORTED_VERSION || '').trim() || null;
    const forceUpdate = process.env.APP_FORCE_UPDATE === 'true' && Boolean(minSupportedVersion);
    const releasesUrl =
      (process.env.APP_RELEASES_URL || '').trim() ||
      'https://github.com/adityasinhaa01/cadence-ai/releases/latest';
    return {
      latestVersion,
      minSupportedVersion,
      forceUpdate,
      releasesUrl,
      androidVersionCode: 106,
      downloadUrls: {
        android: `https://github.com/adityasinhaa01/cadence-ai/releases/download/v${latestVersion}/Cadence-${latestVersion}-Android.apk`,
        windows: releasesUrl,
        macos: releasesUrl,
        linux: releasesUrl,
      },
    };
  });

  await app.register(authRoutes);
  await app.register(adminRoutes);
  await app.register(calendarRoutes);
  await app.register(eventRoutes);
  await app.register(settingsRoutes);
  await app.register(examPlanRoutes);
  await app.register(habitRoutes);
  await app.register(applicationRoutes);
  await app.register(jobRoutes);
  await app.register(marketRoutes);
  await app.register(assistantRoutes);
  await app.register(notificationRoutes);
  startHabitCron();
  startNotificationScheduler();
  startJobSpyBridge();

  await app.listen({ port: PORT, host: HOST });
  app.log.info(`Cadence API listening on http://${HOST}:${PORT}`);

  const pingBaseUrl = (
    process.env.SELF_PING_URL ||
    process.env.RENDER_EXTERNAL_URL ||
    ''
  )
    .trim()
    .replace(/\/+$/, '');

  if (pingBaseUrl) {
    const healthUrl = `${pingBaseUrl}/api/health`;
    cron.schedule('*/10 * * * *', async () => {
      try {
        const res = await fetch(healthUrl, { signal: AbortSignal.timeout(10_000) });
        app.log.info({ healthUrl, status: res.status }, 'Keep-alive self-ping');
      } catch (err) {
        app.log.warn({ err, healthUrl }, 'Keep-alive self-ping failed');
      }
    });
    app.log.info({ healthUrl }, 'Keep-alive ping scheduled every 10 minutes');
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
