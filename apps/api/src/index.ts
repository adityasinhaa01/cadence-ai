import path from 'node:path';
import { fileURLToPath } from 'node:url';
import dotenv from 'dotenv';
import Fastify from 'fastify';
import cors from '@fastify/cors';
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
import { startHabitCron } from './services/verifiers.js';
import { startJobSpyBridge } from './services/jobspyProcess.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
dotenv.config({ path: path.resolve(__dirname, '../../../.env') });

const PORT = Number(process.env.PORT || 3001);

async function main() {
  initDatabase();

  const app = Fastify({
    logger: true,
    bodyLimit: 25 * 1024 * 1024, // 25MB for multi-page PDF base64 uploads
  });
  await app.register(cors, {
    origin: true,
    methods: ['GET', 'POST', 'PATCH', 'PUT', 'DELETE', 'OPTIONS'],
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
  startHabitCron();
  startJobSpyBridge();

  await app.listen({ port: PORT, host: '127.0.0.1' });
  app.log.info(`Cadence API listening on http://127.0.0.1:${PORT}`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
