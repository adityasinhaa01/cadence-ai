import { FastifyInstance } from 'fastify';
import { AppSettingsDTO, UpdateSettingsSchema } from '@cadence/shared';
import { db } from '../db/index.js';
import { settings } from '../db/schema.js';

const DEFAULT_SETTINGS: AppSettingsDTO = {
  theme: 'light',
  accentColor: 'indigo',
  userName: 'Aditya',
  userInitials: 'AR',
  geminiApiKey: '',
  geminiModel: 'gemini-3.5-flash-lite',
  leetcodeUsername: '',
  githubUsername: '',
  habitWarningTime: '22:00',
  resumeSkills: '',
  firecrawlApiKey: '',
  firecrawlUrls: '',
};

export async function settingsRoutes(app: FastifyInstance): Promise<void> {
  app.get('/api/settings', async () => {
    const rows = await db.select().from(settings);
    const map: Record<string, string> = {};
    for (const row of rows) {
      map[row.key] = row.value;
    }
    const result: AppSettingsDTO = {
      theme: (map.theme as AppSettingsDTO['theme']) || DEFAULT_SETTINGS.theme,
      accentColor:
        (map.accentColor as AppSettingsDTO['accentColor']) || DEFAULT_SETTINGS.accentColor,
      userName: map.userName || DEFAULT_SETTINGS.userName,
      userInitials: map.userInitials || DEFAULT_SETTINGS.userInitials,
      geminiApiKey: map.geminiApiKey ?? DEFAULT_SETTINGS.geminiApiKey,
      geminiModel: map.geminiModel || DEFAULT_SETTINGS.geminiModel,
      leetcodeUsername: map.leetcodeUsername ?? DEFAULT_SETTINGS.leetcodeUsername,
      githubUsername: map.githubUsername ?? DEFAULT_SETTINGS.githubUsername,
      habitWarningTime: map.habitWarningTime || DEFAULT_SETTINGS.habitWarningTime,
      resumeSkills: map.resumeSkills ?? DEFAULT_SETTINGS.resumeSkills,
      firecrawlApiKey:
        map.firecrawlApiKey ??
        process.env.FIRECRAWL_API_KEY ??
        DEFAULT_SETTINGS.firecrawlApiKey,
      firecrawlUrls: map.firecrawlUrls ?? DEFAULT_SETTINGS.firecrawlUrls,
    };
    return { settings: result };
  });

  app.put('/api/settings', async (req, reply) => {
    const parsed = UpdateSettingsSchema.safeParse(req.body);
    if (!parsed.success) {
      return reply.status(400).send({ error: parsed.error.flatten() });
    }

    const now = new Date().toISOString();
    for (const [key, value] of Object.entries(parsed.data)) {
      if (value === undefined) continue;
      await db
        .insert(settings)
        .values({ key, value: String(value), updatedAt: now })
        .onConflictDoUpdate({
          target: settings.key,
          set: { value: String(value), updatedAt: now },
        });
    }

    const rows = await db.select().from(settings);
    const map: Record<string, string> = {};
    for (const row of rows) {
      map[row.key] = row.value;
    }
    return {
      settings: {
        ...DEFAULT_SETTINGS,
        ...map,
      },
    };
  });
}
