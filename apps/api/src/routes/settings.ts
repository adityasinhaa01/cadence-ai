import { FastifyInstance } from 'fastify';
import { UpdateSettingsSchema } from '@cadence/shared';
import {
  getUserSettingsDTO,
  requireUser,
  upsertUserSettings,
} from '../services/auth.js';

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
}
