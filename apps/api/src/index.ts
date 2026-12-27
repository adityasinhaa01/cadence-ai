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

const __dirname = path.dirname(fileURLToPath(import.meta.url));
dotenv.config({ path: path.resolve(__dirname, '../../../.env') });

const PORT = Number(process.env.PORT || 3001);
const HOST = process.env.HOST || '0.0.0.0';

async function main() {
  await initDatabase();

  const app = Fastify({
    logger: true,
    bodyLimit: 25 * 1024 * 1024, // 25MB for multi-page PDF base64 uploads
  });
  const corsOrigins = process.env.CORS_ORIGIN
    ? process.env.CORS_ORIGIN.split(',')
        .map((s) => s.trim())
        .filter(Boolean)
    : null;
  await app.register(cors, {
    origin: corsOrigins && corsOrigins.length > 0 ? corsOrigins : true,
    methods: ['GET', 'POST', 'PATCH', 'PUT', 'DELETE', 'OPTIONS'],
    credentials: true,
  });

  app.get('/api/health', async () => ({
    status: 'ok',
    service: 'cadence-api',
    timestamp: new Date().toISOString(),
  }));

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
