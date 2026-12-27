import { FastifyInstance } from 'fastify';
import { extractText } from 'unpdf';
import { z } from 'zod';
import type { MarketAnalysisReportDTO, MarketExperienceLevel } from '@cadence/shared';
import {
  getUserSettingsMap,
  requireUser,
  upsertUserSettings,
} from '../services/auth.js';
import { runMarketAnalysis } from '../services/marketAnalysis.js';

const AnalyzeSchema = z.object({
  experienceLevel: z.enum([
    'student_intern',
    'fresher_0_1',
    'junior_1_3',
    'mid_3_5',
    'senior_5_plus',
  ]),
  targetRole: z.string().max(120).default('Software Engineer'),
  resumeText: z.string().max(50000).optional().default(''),
  projectsText: z.string().max(30000).optional().default(''),
});

export async function marketRoutes(app: FastifyInstance): Promise<void> {
  app.get('/api/market/latest', async (req, reply) => {
    const user = await requireUser(req, reply);
    if (!user) return;
    const map = await getUserSettingsMap(user.id);

    let report: MarketAnalysisReportDTO | null = null;
    if (map.marketAnalysisReport) {
      try {
        report = JSON.parse(map.marketAnalysisReport) as MarketAnalysisReportDTO;
      } catch {
        report = null;
      }
    }

    let savedInputs: {
      experienceLevel: MarketExperienceLevel;
      targetRole: string;
      resumeText: string;
      projectsText: string;
    } | null = null;
    if (map.marketAnalysisInputs) {
      try {
        savedInputs = JSON.parse(map.marketAnalysisInputs);
      } catch {
        savedInputs = null;
      }
    }

    return { report, savedInputs };
  });

  app.post('/api/market/extract-pdf', async (req, reply) => {
    const user = await requireUser(req, reply);
    if (!user) return;
    const parsed = z
      .object({ base64Pdf: z.string().min(10) })
      .safeParse(req.body);
    if (!parsed.success) {
      return reply.status(400).send({ error: parsed.error.flatten() });
    }
    const cleanB64 = parsed.data.base64Pdf.replace(/^data:[^;]+;base64,/, '');
    const buf = Buffer.from(cleanB64, 'base64');
    const result = await extractText(new Uint8Array(buf), { mergePages: true });
    const text = Array.isArray(result.text)
      ? result.text.join('\n')
      : String(result.text || '');
    return { text: text.trim() };
  });

  app.post('/api/market/analyze', async (req, reply) => {
    const user = await requireUser(req, reply);
    if (!user) return;

    const parsed = AnalyzeSchema.safeParse(req.body);
    if (!parsed.success) {
      return reply.status(400).send({ error: parsed.error.flatten() });
    }

    const map = await getUserSettingsMap(user.id);
    const resolvedResumeText =
      (parsed.data.resumeText || '').trim() || (map.userResumeText || '').trim();
    if (resolvedResumeText.length < 10) {
      return reply.status(400).send({
        error: 'Resume text is required. Upload your resume in Settings or paste it below.',
      });
    }

    const report = await runMarketAnalysis({
      experienceLevel: parsed.data.experienceLevel,
      targetRole: parsed.data.targetRole,
      resumeText: resolvedResumeText,
      projectsText: parsed.data.projectsText,
      firecrawlApiKey: map.firecrawlApiKey || process.env.FIRECRAWL_API_KEY || '',
      geminiApiKey: map.geminiApiKey || process.env.GEMINI_API_KEY || '',
      geminiModel: map.geminiModel || 'gemini-2.5-flash',
    });

    await upsertUserSettings(user.id, {
      marketAnalysisInputs: JSON.stringify({
        ...parsed.data,
        resumeText: resolvedResumeText,
      }),
      marketAnalysisReport: JSON.stringify(report),
    });

    return { report };
  });

  app.delete('/api/market/latest', async (req, reply) => {
    const user = await requireUser(req, reply);
    if (!user) return;
    await upsertUserSettings(user.id, {
      marketAnalysisInputs: '',
      marketAnalysisReport: '',
    });
    return { ok: true };
  });
}
