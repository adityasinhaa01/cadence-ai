import { GoogleGenAI } from '@google/genai';
import { z } from 'zod';
import { eq } from 'drizzle-orm';
import type { SourceModule } from '@cadence/shared';
import { db } from '../db/index.js';
import { settings } from '../db/schema.js';
import { parseQuickAddText, type ParsedQuickAdd } from '../utils/quickAddParser.js';

export interface GeneratedTopic {
  title: string;
  weight: number; // 1..5
  estimatedHours: number;
}

export interface GeneratedBlock {
  topicTitle: string;
  blockType: 'study' | 'revision' | 'checkpoint';
  title: string;
  description: string;
  startTime: string; // ISO 8601
  endTime: string; // ISO 8601
}

export interface ExamScheduleResult {
  topics: GeneratedTopic[];
  blocks: GeneratedBlock[];
  generatedBy: 'gemini' | 'local-fallback';
}

const QuickAddAiSchema = z.object({
  title: z.string().min(1),
  startTime: z.string().min(1),
  endTime: z.string().min(1),
  calendarId: z.enum([
    'cal-exam',
    'cal-habit',
    'cal-internship',
    'cal-scraper',
    'cal-personal',
  ]),
  sourceModule: z.enum([
    'calendar',
    'exam_planner',
    'habit_alarm',
    'crm',
    'scraper',
  ]),
  description: z.string().optional(),
  subjectName: z.string().optional(),
  subjectColor: z.string().optional(),
});

const QuickAddBatchAiSchema = z.object({
  events: z.array(QuickAddAiSchema).min(1),
});

const ExamScheduleAiSchema = z.object({
  topics: z
    .array(
      z.object({
        title: z.string().min(1),
        weight: z.number().int().min(1).max(5),
        estimatedHours: z.number().min(0.5).max(20),
      })
    )
    .min(1),
  blocks: z
    .array(
      z.object({
        topicTitle: z.string().min(1),
        blockType: z.enum(['study', 'revision', 'checkpoint']),
        title: z.string().min(1),
        description: z.string().default(''),
        startTime: z.string().min(1),
        endTime: z.string().min(1),
      })
    )
    .min(1),
});

async function getGeminiConfig(userId?: string): Promise<{ apiKey: string; model: string }> {
  const rows = userId
    ? await db.select().from(settings).where(eq(settings.userId, userId))
    : await db.select().from(settings);
  const map: Record<string, string> = {};
  for (const r of rows) map[r.key] = r.value;

  const envKey =
    !userId &&
      process.env.GEMINI_API_KEY &&
      process.env.GEMINI_API_KEY !== 'your_gemini_api_key_here'
      ? process.env.GEMINI_API_KEY
      : '';

  return {
    apiKey: (map.geminiApiKey || envKey || '').trim(),
    model: (map.geminiModel || process.env.GEMINI_MODEL || 'gemini-3.5-flash-lite').trim(),
  };
}

function extractJsonObject(raw: string): unknown {
  const trimmed = raw.trim();
  const fenced = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/i);
  const candidate = fenced ? fenced[1].trim() : trimmed;
  return JSON.parse(candidate);
}

export interface QuickAddParsedEvent extends ParsedQuickAdd {
  description?: string;
  subjectName?: string;
  subjectColor?: string;
  generatedBy: 'gemini' | 'local-fallback';
}

const COLOR_HEX_MAP: Record<string, string> = {
  blue: '#2563eb',
  purple: '#7c3aed',
  violet: '#7c3aed',
  green: '#16a34a',
  orange: '#ea580c',
  red: '#dc2626',
  yellow: '#ca8a04',
  amber: '#d97706',
  indigo: '#4f46e5',
  teal: '#0d9488',
  pink: '#db2777',
};

const SUBJECT_ALIAS_COLORS: Array<{ pattern: RegExp; name: string; color: string }> = [
  { pattern: /^(os|operating systems?)\b/i, name: 'Operating Systems', color: '#2563eb' },
  { pattern: /^(ai|artificial intelligence)\b/i, name: 'Artificial Intelligence', color: '#7c3aed' },
  { pattern: /^(se|swe|software engineering)\b/i, name: 'Software Engineering', color: '#16a34a' },
  { pattern: /^(oop|object-oriented programming)\b/i, name: 'Object-Oriented Programming', color: '#ea580c' },
  { pattern: /^(cd|compiler design)\b/i, name: 'Compiler Design', color: '#dc2626' },
  { pattern: /^(im|industrial management)\b/i, name: 'Industrial Management', color: '#ca8a04' },
];

const MONTHS_MAP: Record<string, number> = {
  january: 0,
  february: 1,
  march: 2,
  april: 3,
  may: 4,
  june: 5,
  july: 6,
  august: 7,
  september: 8,
  october: 9,
  november: 10,
  december: 11,
};

function parse12HourTime(timeStr: string): { hours: number; minutes: number } | null {
  const m = timeStr.trim().match(/^(\d{1,2}):(\d{2})\s*(AM|PM)$/i);
  if (!m) return null;
  let hours = parseInt(m[1], 10);
  const minutes = parseInt(m[2], 10);
  const meridiem = m[3].toUpperCase();
  if (meridiem === 'AM') {
    if (hours === 12) hours = 0;
  } else {
    if (hours !== 12) hours += 12;
  }
  return { hours, minutes };
}

function toIstIso(year: number, monthIdx: number, day: number, hours: number, minutes: number): string {
  // Construct UTC ms for IST (+05:30) wall-clock time
  const utcMs = Date.UTC(year, monthIdx, day, hours, minutes, 0, 0) - (5 * 60 + 30) * 60_000;
  return new Date(utcMs).toISOString();
}

export function parseStructuredScheduleFallback(text: string): QuickAddParsedEvent[] {
  const dateRegex =
    /(?:^|[\s\n])(\d{1,2})\s+(January|February|March|April|May|June|July|August|September|October|November|December)\s+(\d{4})(?:\s*[—–-]\s*(?:Monday|Tuesday|Wednesday|Thursday|Friday|Saturday|Sunday))?/gi;

  const dateMatches: Array<{ index: number; end: number; day: number; monthIdx: number; year: number }> = [];
  let dm: RegExpExecArray | null;
  while ((dm = dateRegex.exec(text)) !== null) {
    const monthIdx = MONTHS_MAP[dm[2].toLowerCase()];
    if (monthIdx === undefined) continue;
    dateMatches.push({
      index: dm.index,
      end: dm.index + dm[0].length,
      day: parseInt(dm[1], 10),
      monthIdx,
      year: parseInt(dm[3], 10),
    });
  }

  if (dateMatches.length === 0) return [];

  // Extract custom subject -> color mappings if user specified any
  const customSubjectColors: Array<{ name: string; color: string }> = [];
  const colorRuleRegex =
    /([A-Za-z][A-Za-z0-9\s-]{2,40}?)\s*:\s*(Blue|Purple|Violet|Green|Orange|Red|Yellow|Amber|Indigo|Teal|Pink)\b/gi;
  let cm: RegExpExecArray | null;
  while ((cm = colorRuleRegex.exec(text)) !== null) {
    const hex = COLOR_HEX_MAP[cm[2].toLowerCase()];
    if (hex) {
      customSubjectColors.push({ name: cm[1].trim(), color: hex });
    }
  }

  const slotRegex =
    /(?:^|[\s\n-])(\d{1,2}:\d{2}\s*(?:AM|PM))\s*[–\-—]+\s*(\d{1,2}:\d{2}\s*(?:AM|PM))\s*:\s*([\s\S]+?)(?=(?:[\s\n-]\d{1,2}:\d{2}\s*(?:AM|PM)\s*[–\-—]+\s*\d{1,2}:\d{2}\s*(?:AM|PM)\s*:)|(?:Execution instructions:)|$)/gi;

  const results: QuickAddParsedEvent[] = [];

  for (let i = 0; i < dateMatches.length; i++) {
    const cur = dateMatches[i];
    const nextStart = i + 1 < dateMatches.length ? dateMatches[i + 1].index : text.length;
    const section = text.slice(cur.end, nextStart);

    slotRegex.lastIndex = 0;
    let sm: RegExpExecArray | null;
    while ((sm = slotRegex.exec(section)) !== null) {
      const startParsed = parse12HourTime(sm[1]);
      const endParsed = parse12HourTime(sm[2]);
      if (!startParsed || !endParsed) continue;

      const rawTitle = sm[3].replace(/\s*[-•]\s*$/, '').replace(/\s+/g, ' ').trim();
      if (!rawTitle) continue;

      const startIso = toIstIso(
        cur.year,
        cur.monthIdx,
        cur.day,
        startParsed.hours,
        startParsed.minutes
      );
      let endDay = cur.day;
      if (
        endParsed.hours < startParsed.hours ||
        (endParsed.hours === startParsed.hours && endParsed.minutes <= startParsed.minutes)
      ) {
        endDay += 1;
      }
      const endIso = toIstIso(
        cur.year,
        cur.monthIdx,
        endDay,
        endParsed.hours,
        endParsed.minutes
      );

      let subjectName: string | undefined;
      let subjectColor: string | undefined;

      for (const alias of SUBJECT_ALIAS_COLORS) {
        if (alias.pattern.test(rawTitle)) {
          subjectName = alias.name;
          subjectColor = alias.color;
          break;
        }
      }
      if (!subjectColor) {
        for (const custom of customSubjectColors) {
          if (rawTitle.toLowerCase().includes(custom.name.toLowerCase())) {
            subjectName = custom.name;
            subjectColor = custom.color;
            break;
          }
        }
      }

      results.push({
        title: rawTitle,
        startTime: startIso,
        endTime: endIso,
        calendarId: 'cal-exam',
        sourceModule: 'exam_planner',
        description: 'Busy · Reminder 10m before',
        subjectName,
        subjectColor,
        generatedBy: 'local-fallback',
      });
    }
  }

  return results;
}

export async function parseQuickAddBatchWithGemini(
  text: string,
  referenceIso?: string,
  userId?: string,
  timezone = 'Asia/Kolkata'
): Promise<QuickAddParsedEvent[]> {
  const structured = parseStructuredScheduleFallback(text);
  if (structured.length >= 2) {
    return structured;
  }

  const { apiKey, model } = await getGeminiConfig(userId);
  const ref = referenceIso || new Date().toISOString();

  if (!apiKey) {
    return [{ ...parseQuickAddText(text, ref), generatedBy: 'local-fallback' }];
  }

  try {
    const client = new GoogleGenAI({ apiKey });
    const prompt = `You are a calendar scheduling parser for Cadence, an IT student productivity app.
Reference current ISO timestamp: ${ref}
User timezone: ${timezone}
User input: "${text}"

If the user input describes ONE event, return { "events": [ { ... } ] }.
If the user input lists MULTIPLE study sessions or time slots, return ALL of them in { "events": [ ... ] } without skipping, merging, or shortening any slot.

Return ONLY valid JSON (no markdown) matching:
{
  "events": [
    {
      "title": "concise event title",
      "startTime": "ISO 8601 timestamp with exact offset for ${timezone} (e.g. +05:30 for Asia/Kolkata; NEVER use Z for local times)",
      "endTime": "ISO 8601 timestamp with exact offset for ${timezone}",
      "calendarId": "cal-exam" | "cal-habit" | "cal-internship" | "cal-scraper" | "cal-personal",
      "sourceModule": "calendar" | "exam_planner" | "habit_alarm" | "crm" | "scraper",
      "description": "short optional note",
      "subjectName": "optional subject name if subject color coding is requested",
      "subjectColor": "optional hex color like #2563eb if color coding is requested"
    }
  ]
}
Rules:
- Events ending at 12:00 AM / midnight must end at 00:00 on the FOLLOWING day.
- Map exam/study/revision/OS/AI/SE/OOP/Compiler/Management to cal-exam + exam_planner.
- Map LeetCode/GitHub/DSA/coding habits to cal-habit + habit_alarm.
- Map OA/interview/internship to cal-internship + crm.
- Map job apply/scraper to cal-scraper + scraper.
- Otherwise cal-personal + calendar.
- Default duration is 60 minutes if unspecified.`;

    const interaction = await client.interactions.create({
      model,
      input: prompt,
      store: false,
    });

    if (!interaction.output_text) {
      throw new Error('Empty response from Gemini');
    }

    const parsed = QuickAddBatchAiSchema.parse(extractJsonObject(interaction.output_text));
    return parsed.events.map((evt) => ({
      title: evt.title,
      startTime: new Date(evt.startTime).toISOString(),
      endTime: new Date(evt.endTime).toISOString(),
      calendarId: evt.calendarId,
      sourceModule: evt.sourceModule as SourceModule,
      description: evt.description,
      subjectName: evt.subjectName,
      subjectColor: evt.subjectColor,
      generatedBy: 'gemini' as const,
    }));
  } catch (err) {
    console.warn('Gemini batch quick-add failed, falling back to local parser:', err);
    if (structured.length > 0) return structured;
    return [{ ...parseQuickAddText(text, ref), generatedBy: 'local-fallback' }];
  }
}

export async function parseQuickAddWithGemini(
  text: string,
  referenceIso?: string,
  userId?: string
): Promise<ParsedQuickAdd & { description?: string; generatedBy: 'gemini' | 'local-fallback' }> {
  const batch = await parseQuickAddBatchWithGemini(text, referenceIso, userId);
  return batch[0];
}

function buildLocalFallbackSchedule(params: {
  subject: string;
  examDate: string;
  prepStartDate: string;
  dailyHours: number;
  topics: GeneratedTopic[];
}): ExamScheduleResult {
  const start = new Date(`${params.prepStartDate}T09:00:00`);
  const end = new Date(`${params.examDate}T23:59:59`);
  const totalDays = Math.max(
    1,
    Math.ceil((end.getTime() - start.getTime()) / (24 * 60 * 60 * 1000))
  );

  const blocks: GeneratedBlock[] = [];
  const slotHours = Math.min(Math.max(params.dailyHours, 1), 4);

  params.topics.forEach((topic, idx) => {
    const dayOffset = Math.min(
      totalDays - 1,
      Math.floor((idx / Math.max(params.topics.length, 1)) * Math.max(totalDays - 1, 1))
    );
    const studyStart = new Date(start);
    studyStart.setDate(start.getDate() + dayOffset);
    studyStart.setHours(9, 0, 0, 0);
    const studyEnd = new Date(
      studyStart.getTime() + Math.min(topic.estimatedHours, slotHours) * 3600_000
    );

    blocks.push({
      topicTitle: topic.title,
      blockType: 'study',
      title: `Study: ${params.subject} — ${topic.title}`,
      description: `Weight ${topic.weight}/5 · Est. ${topic.estimatedHours}h`,
      startTime: studyStart.toISOString(),
      endTime: studyEnd.toISOString(),
    });

    // Add spaced-repetition revision block 2 days later (or 1 day before exam)
    const revOffset = Math.min(totalDays - 1, dayOffset + 2);
    const revStart = new Date(start);
    revStart.setDate(start.getDate() + revOffset);
    revStart.setHours(18, 0, 0, 0);
    const revEnd = new Date(revStart.getTime() + 60 * 60_000);

    blocks.push({
      topicTitle: topic.title,
      blockType: 'revision',
      title: `Revision (Spaced Rep): ${topic.title}`,
      description: `Active recall for ${params.subject}`,
      startTime: revStart.toISOString(),
      endTime: revEnd.toISOString(),
    });
  });

  return {
    topics: params.topics,
    blocks,
    generatedBy: 'local-fallback',
  };
}

function parseSyllabusLocally(
  syllabusText: string,
  pyqsText = ''
): GeneratedTopic[] {
  const lines = syllabusText
    .split(/\r?\n|;|•/)
    .map((l) => l.replace(/^[-*\d.)\s]+/, '').trim())
    .filter((l) => l.length >= 3);

  const unique = Array.from(new Set(lines)).slice(0, 14);
  if (unique.length === 0) {
    return [{ title: 'Core Concepts & Past Papers', weight: 4, estimatedHours: 2 }];
  }

  const pyqLower = pyqsText.toLowerCase();
  return unique.map((title, idx) => {
    const words = title
      .toLowerCase()
      .split(/\s+/)
      .filter((w) => w.length >= 4);
    const inPyq =
      pyqLower.length > 0 && words.some((w) => pyqLower.includes(w));
    const baseWeight = Math.min(5, Math.max(2, 5 - (idx % 3)));
    return {
      title: title.slice(0, 90),
      weight: inPyq ? 5 : baseWeight,
      estimatedHours: 2,
    };
  });
}

function matchStudySourceLine(
  topicTitle: string,
  studySourceText: string
): string | null {
  if (!studySourceText.trim()) return null;
  const lines = studySourceText
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);
  const words = topicTitle
    .toLowerCase()
    .split(/\s+/)
    .filter((w) => w.length >= 4);
  const match = lines.find((line) => {
    const lower = line.toLowerCase();
    return words.some((w) => lower.includes(w));
  });
  return match || null;
}

interface ParsedVideoItem {
  title: string;
  durationMins: number;
  url?: string;
}

function parseDurationMinutes(text: string): number {
  // Match "1h 20m", "1.5h", "45m", "45 mins", or "1:15:00" / "45:20"
  const hms = text.match(/\b(\d{1,2}):(\d{2}):(\d{2})\b/);
  if (hms) {
    return (
      parseInt(hms[1], 10) * 60 +
      parseInt(hms[2], 10) +
      Math.round(parseInt(hms[3], 10) / 60)
    );
  }
  const ms = text.match(/\b(\d{1,3}):(\d{2})\b/);
  if (ms) {
    return parseInt(ms[1], 10) + Math.round(parseInt(ms[2], 10) / 60);
  }
  const hm = text.match(/(\d+(?:\.\d+)?)\s*h(?:r|rs|our|ours)?(?:\s*(\d+)\s*m)?/i);
  if (hm) {
    return Math.round(parseFloat(hm[1]) * 60 + (hm[2] ? parseInt(hm[2], 10) : 0));
  }
  const mOnly = text.match(/(\d+)\s*(?:m|min|mins|minute|minutes)\b/i);
  if (mOnly) {
    return parseInt(mOnly[1], 10);
  }
  return 45;
}

function parseVideosFromStudySource(studySourceText: string): ParsedVideoItem[] {
  const trimmed = studySourceText.trim();
  if (!trimmed) return [];

  // Check for "N videos" / "N lectures" shorthand when there's only 1-2 lines
  const lines = trimmed
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);

  if (lines.length <= 2) {
    const countMatch = trimmed.match(/(\d+)\s*(?:videos?|lectures?|parts?|episodes?)\b/i);
    if (countMatch) {
      const count = Math.min(30, Math.max(1, parseInt(countMatch[1], 10)));
      const dur = parseDurationMinutes(trimmed);
      return Array.from({ length: count }, (_, i) => ({
        title: `Lecture Video ${i + 1}`,
        durationMins: dur,
      }));
    }
  }

  return lines.slice(0, 30).map((line, idx) => {
    const urlMatch = line.match(/https?:\/\/\S+/i);
    const url = urlMatch ? urlMatch[0] : undefined;
    const durationMins = Math.min(180, Math.max(15, parseDurationMinutes(line)));
    const cleanTitle = line
      .replace(/https?:\/\/\S+/gi, '')
      .replace(/\(\s*\d{1,3}:\d{2}(?::\d{2})?\s*\)/g, '')
      .replace(/^[-*\d.)\s]+/, '')
      .replace(/[-–|]+\s*$/, '')
      .trim();
    return {
      title: cleanTitle || `Video ${idx + 1}`,
      durationMins,
      url,
    };
  });
}

function buildVideoTimetableBlocks(params: {
  subject: string;
  examDate: string;
  prepStartDate: string;
  dailyHours: number;
  topics: GeneratedTopic[];
  videos: ParsedVideoItem[];
}): GeneratedBlock[] {
  const start = new Date(`${params.prepStartDate}T09:00:00`);
  const end = new Date(`${params.examDate}T23:59:59`);
  const totalDays = Math.max(
    1,
    Math.ceil((end.getTime() - start.getTime()) / (24 * 60 * 60 * 1000))
  );
  const dailyMinsBudget = Math.max(60, Math.round(params.dailyHours * 60));

  const blocks: GeneratedBlock[] = [];
  let dayIdx = 0;
  let usedMinsToday = 0;

  params.videos.forEach((vid, idx) => {
    if (usedMinsToday + vid.durationMins > dailyMinsBudget && dayIdx < totalDays - 1) {
      dayIdx += 1;
      usedMinsToday = 0;
    }

    const blockStart = new Date(start);
    blockStart.setDate(start.getDate() + Math.min(dayIdx, totalDays - 1));
    blockStart.setHours(9, 0, 0, 0);
    blockStart.setMinutes(blockStart.getMinutes() + usedMinsToday);

    const blockEnd = new Date(blockStart.getTime() + vid.durationMins * 60_000);
    usedMinsToday += vid.durationMins + 15; // 15m break between videos

    const matchedTopic =
      params.topics[idx % Math.max(params.topics.length, 1)]?.title ||
      params.subject;

    blocks.push({
      topicTitle: matchedTopic,
      blockType: 'study',
      title: `Watch: ${vid.title}`,
      description: `${params.subject} · ${vid.durationMins} min${vid.url ? ` · ${vid.url}` : ''
        }`,
      startTime: blockStart.toISOString(),
      endTime: blockEnd.toISOString(),
    });

    // Schedule spaced-repetition revision 2 days later
    const revDay = Math.min(totalDays - 1, dayIdx + 2);
    const revStart = new Date(start);
    revStart.setDate(start.getDate() + revDay);
    revStart.setHours(18, 0, 0, 0);
    const revEnd = new Date(revStart.getTime() + 45 * 60_000);

    blocks.push({
      topicTitle: matchedTopic,
      blockType: 'revision',
      title: `Revise: ${vid.title}`,
      description: `Spaced repetition & notes review for ${matchedTopic}`,
      startTime: revStart.toISOString(),
      endTime: revEnd.toISOString(),
    });
  });

  return blocks;
}

const MONTHS: Record<string, number> = {
  jan: 0, january: 0,
  feb: 1, february: 1,
  mar: 2, march: 2,
  apr: 3, april: 3,
  may: 4,
  jun: 5, june: 5,
  jul: 6, july: 6,
  aug: 7, august: 7,
  sep: 8, sept: 8, september: 8,
  oct: 9, october: 9,
  nov: 10, november: 10,
  dec: 11, december: 11,
};

function toDateKey(d: Date): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

function extractOtherExamDates(
  timetableText: string,
  subject: string,
  referenceDate: string
): Set<string> {
  const blocked = new Set<string>();
  if (!timetableText.trim()) return blocked;
  const refYear = new Date(`${referenceDate}T00:00:00`).getFullYear();
  const subjectLower = subject.toLowerCase();

  for (const rawLine of timetableText.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line) continue;
    // Skip lines that are for THIS subject's own exam
    if (subjectLower.length >= 3 && line.toLowerCase().includes(subjectLower)) {
      continue;
    }

    // Match ISO YYYY-MM-DD
    const iso = line.match(/\b(\d{4}-\d{2}-\d{2})\b/);
    if (iso) {
      blocked.add(iso[1]);
      continue;
    }

    // Match "Dec 22" or "22 Dec" or "22 December 2026"
    const mdy = line.match(
      /\b(jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|jun(?:e)?|jul(?:y)?|aug(?:ust)?|sep(?:t|tember)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)\s+(\d{1,2})(?:,?\s*(\d{4}))?\b/i
    );
    if (mdy) {
      const m = MONTHS[mdy[1].toLowerCase()];
      const day = parseInt(mdy[2], 10);
      const yr = mdy[3] ? parseInt(mdy[3], 10) : refYear;
      if (m !== undefined) {
        blocked.add(toDateKey(new Date(yr, m, day)));
        continue;
      }
    }

    const dmy = line.match(
      /\b(\d{1,2})\s+(jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|jun(?:e)?|jul(?:y)?|aug(?:ust)?|sep(?:t|tember)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)(?:\s+(\d{4}))?\b/i
    );
    if (dmy) {
      const day = parseInt(dmy[1], 10);
      const m = MONTHS[dmy[2].toLowerCase()];
      const yr = dmy[3] ? parseInt(dmy[3], 10) : refYear;
      if (m !== undefined) {
        blocked.add(toDateKey(new Date(yr, m, day)));
      }
    }
  }
  return blocked;
}

function enforceDailyBudgetAndNonOverlap(
  blocks: GeneratedBlock[],
  params: {
    subject: string;
    prepStartDate: string;
    syllabusEndDate: string;
    examDate: string;
    dailyHours: number;
    videos: ParsedVideoItem[];
    topics: GeneratedTopic[];
    otherExamDates: Set<string>;
  }
): GeneratedBlock[] {
  const dailyMinsBudget = Math.max(60, Math.round(params.dailyHours * 60));
  const startBase = new Date(`${params.prepStartDate}T09:00:00`);
  const syllabusEnd = new Date(`${params.syllabusEndDate}T23:59:59`);
  const examEnd = new Date(`${params.examDate}T23:59:59`);

  const studyWindowDays = Math.max(
    1,
    Math.ceil((syllabusEnd.getTime() - startBase.getTime()) / 86400_000)
  );
  const totalExamDays = Math.max(
    studyWindowDays,
    Math.ceil((examEnd.getTime() - startBase.getTime()) / 86400_000)
  );

  // Separate study/watch blocks from revision/checkpoint blocks
  const studyBlocks = blocks.filter((b) => b.blockType === 'study');
  const otherBlocks = blocks.filter((b) => b.blockType !== 'study');

  // 1. Pack study/watch blocks strictly inside [prepStartDate, syllabusEndDate]
  let dayIdx = 0;
  let usedMinsToday = 0;
  const packedStudy: GeneratedBlock[] = [];
  const topicLastStudyDay = new Map<string, number>();

  for (const blk of studyBlocks) {
    let durMins = Math.max(
      30,
      Math.round(
        (new Date(blk.endTime).getTime() - new Date(blk.startTime).getTime()) /
        60_000
      )
    );

    if (params.videos.length > 0 && /^watch:/i.test(blk.title)) {
      const clean = blk.title.replace(/^watch:\s*/i, '').toLowerCase();
      const matchedVid = params.videos.find(
        (v) =>
          v.title.toLowerCase() === clean ||
          clean.includes(v.title.toLowerCase()) ||
          v.title.toLowerCase().includes(clean)
      );
      if (matchedVid) {
        durMins = Math.max(durMins, matchedVid.durationMins);
      }
    }

    if (usedMinsToday > 0 && usedMinsToday + durMins > dailyMinsBudget) {
      dayIdx += 1;
      usedMinsToday = 0;
    }

    const effectiveDay = Math.min(dayIdx, studyWindowDays - 1);
    const slotStart = new Date(startBase);
    slotStart.setDate(startBase.getDate() + effectiveDay);
    slotStart.setHours(9, 0, 0, 0);
    slotStart.setMinutes(slotStart.getMinutes() + usedMinsToday);

    const slotEnd = new Date(slotStart.getTime() + durMins * 60_000);
    usedMinsToday += durMins + 10;

    topicLastStudyDay.set(blk.topicTitle.toLowerCase(), effectiveDay);
    packedStudy.push({
      ...blk,
      startTime: slotStart.toISOString(),
      endTime: slotEnd.toISOString(),
    });
  }

  // 2. Pack revision & checkpoint blocks, avoiding other exam dates
  const usedRevMinsByDay = new Map<number, number>();
  const packedOther: GeneratedBlock[] = [];

  const isBlockedDay = (dIdx: number): boolean => {
    const d = new Date(startBase);
    d.setDate(startBase.getDate() + dIdx);
    return params.otherExamDates.has(toDateKey(d));
  };

  for (const blk of otherBlocks) {
    const durMins = Math.min(
      90,
      Math.max(
        30,
        Math.round(
          (new Date(blk.endTime).getTime() - new Date(blk.startTime).getTime()) /
          60_000
        )
      )
    );

    let targetDay: number;
    if (blk.blockType === 'checkpoint') {
      targetDay = Math.max(0, totalExamDays - 2);
    } else {
      const studiedDay =
        topicLastStudyDay.get(blk.topicTitle.toLowerCase()) ?? 0;
      targetDay = Math.min(totalExamDays - 2, studiedDay + 2);
    }

    // Advance past other exam dates or full days
    while (
      targetDay < totalExamDays - 1 &&
      (isBlockedDay(targetDay) ||
        (usedRevMinsByDay.get(targetDay) || 0) + durMins > 120)
    ) {
      targetDay += 1;
    }

    const offsetMins = usedRevMinsByDay.get(targetDay) || 0;
    const revStart = new Date(startBase);
    revStart.setDate(startBase.getDate() + targetDay);
    revStart.setHours(18, 0, 0, 0);
    revStart.setMinutes(revStart.getMinutes() + offsetMins);

    const revEnd = new Date(revStart.getTime() + durMins * 60_000);
    usedRevMinsByDay.set(targetDay, offsetMins + durMins + 10);

    packedOther.push({
      ...blk,
      startTime: revStart.toISOString(),
      endTime: revEnd.toISOString(),
    });
  }

  // 3. Fill free gap days in the Revision Window (syllabusEndDate+1 .. examDate-1)
  //    with intensive revision & PYQ practice cycles for high-weight topics!
  if (totalExamDays > studyWindowDays) {
    const sortedTopics = [...params.topics].sort((a, b) => b.weight - a.weight);
    let topicCursor = 0;

    for (let d = studyWindowDays; d < totalExamDays - 1; d++) {
      if (isBlockedDay(d)) continue; // Skip days occupied by other exams

      const topic = sortedTopics[topicCursor % Math.max(sortedTopics.length, 1)];
      topicCursor += 1;
      if (!topic) continue;

      const revStart = new Date(startBase);
      revStart.setDate(startBase.getDate() + d);
      revStart.setHours(10, 0, 0, 0);
      const revMins = Math.min(120, dailyMinsBudget);
      const revEnd = new Date(revStart.getTime() + revMins * 60_000);

      packedOther.push({
        topicTitle: topic.title,
        blockType: 'revision',
        title: `Intensive Revision & PYQs: ${topic.title}`,
        description: `Gap-day revision cycle for ${params.subject} (Weight ${topic.weight}/5)`,
        startTime: revStart.toISOString(),
        endTime: revEnd.toISOString(),
      });
    }
  }

  return [...packedStudy, ...packedOther].sort((a, b) =>
    a.startTime.localeCompare(b.startTime)
  );
}

export async function generateExamSchedule(input: {
  subject: string;
  examDate: string;
  prepStartDate: string;
  syllabusEndDate?: string;
  dailyHours: number;
  syllabusText: string;
  pyqsText?: string;
  studySourceType?: string;
  studySourceText?: string;
  examTimetableText?: string;
  userId?: string;
}): Promise<ExamScheduleResult> {
  const { apiKey, model } = await getGeminiConfig(input.userId);
  const syllabusEndDate = input.syllabusEndDate || input.examDate;
  const pyqs = (input.pyqsText || '').trim();
  const sourceType = input.studySourceType || 'text';
  const sourceText = (input.studySourceText || '').trim();
  const timetableText = (input.examTimetableText || '').trim();
  const otherExamDates = extractOtherExamDates(
    timetableText,
    input.subject,
    input.prepStartDate
  );

  const parsedVideos =
    sourceType === 'youtube_playlist' && sourceText
      ? parseVideosFromStudySource(sourceText)
      : [];

  if (!apiKey) {
    const topics = parseSyllabusLocally(input.syllabusText, pyqs);
    if (parsedVideos.length > 0) {
      const rawBlocks = buildVideoTimetableBlocks({
        subject: input.subject,
        examDate: syllabusEndDate,
        prepStartDate: input.prepStartDate,
        dailyHours: input.dailyHours,
        topics,
        videos: parsedVideos,
      });
      return {
        topics,
        blocks: enforceDailyBudgetAndNonOverlap(rawBlocks, {
          subject: input.subject,
          prepStartDate: input.prepStartDate,
          syllabusEndDate,
          examDate: input.examDate,
          dailyHours: input.dailyHours,
          videos: parsedVideos,
          topics,
          otherExamDates,
        }),
        generatedBy: 'local-fallback',
      };
    }
    const result = buildLocalFallbackSchedule({
      ...input,
      examDate: syllabusEndDate,
      topics,
    });
    if (sourceText) {
      result.blocks = result.blocks.map((b) => {
        if (b.blockType !== 'study') return b;
        const matched = matchStudySourceLine(b.topicTitle, sourceText);
        return matched
          ? { ...b, description: `${b.description} · Source: ${matched.slice(0, 80)}` }
          : b;
      });
    }
    result.blocks = enforceDailyBudgetAndNonOverlap(result.blocks, {
      subject: input.subject,
      prepStartDate: input.prepStartDate,
      syllabusEndDate,
      examDate: input.examDate,
      dailyHours: input.dailyHours,
      videos: [],
      topics,
      otherExamDates,
    });
    return result;
  }

  try {
    const client = new GoogleGenAI({ apiKey });
    const prompt = `You are an expert AI academic planner for Cadence.
Subject: ${input.subject}
Prep Start Date: ${input.prepStartDate}
Syllabus Completion End Date: ${syllabusEndDate} (ALL new syllabus/lecture blocks MUST finish by this date!)
Final Exam Date: ${input.examDate} (Between ${syllabusEndDate} and ${input.examDate}, schedule intensive revision & PYQ cycles!)
Daily Study Budget (hours/day): ${input.dailyHours}

1. Syllabus:
"""
${input.syllabusText.slice(0, 10000)}
"""

2. Previous Year Questions (PYQs) — use these to boost weights (4-5) for high-frequency/repeated topics:
"""
${pyqs ? pyqs.slice(0, 8000) : 'None provided'}
"""

3. Study Source (type: ${sourceType}) — if a YouTube playlist, video count (e.g. "10 videos"), or list of videos with durations/links is provided, you MUST schedule explicit "Watch: <Video Title/Number>" blocks in the timetable for each video, using its exact duration and placing them before/paired with the corresponding topic's revision blocks:
"""
${sourceText ? sourceText.slice(0, 8000) : 'None provided'}
"""

4. Full Examination Timetable — avoid scheduling heavy ${input.subject} blocks on days occupied by OTHER exams, and maximize free gap days between exams for revision:
"""
${timetableText ? timetableText.slice(0, 4000) : 'None provided'}
"""

Break the syllabus into 4-12 weighted topics (weight 1=easy/low-yield to 5=critical/high-yield based on syllabus + PYQs, estimatedHours 1-6).
Then generate a realistic timetable of "study" blocks (completed by ${syllabusEndDate}), spaced-repetition "revision" blocks (continuing through the revision window up to ${input.examDate}), plus a final "checkpoint" review before ${input.examDate}.
STRICT SCHEDULING RULES:
- NEVER overlap two blocks on the same day.
- The total duration of "study" / "Watch:" blocks on any single day MUST NOT exceed ${input.dailyHours} hours (${Math.round(input.dailyHours * 60)} minutes).

Return ONLY valid JSON matching:
{
  "topics": [{ "title": "...", "weight": 4, "estimatedHours": 2.5 }],
  "blocks": [{ "topicTitle": "...", "blockType": "study"|"revision"|"checkpoint", "title": "...", "description": "...", "startTime": "ISO 8601", "endTime": "ISO 8601" }]
}`;

    const interaction = await client.interactions.create({
      model,
      input: prompt,
      store: false,
    });

    if (!interaction.output_text) {
      throw new Error('Empty response from Gemini');
    }

    const parsed = ExamScheduleAiSchema.parse(extractJsonObject(interaction.output_text));
    const normalized = parsed.blocks.map((b) => ({
      ...b,
      startTime: new Date(b.startTime).toISOString(),
      endTime: new Date(b.endTime).toISOString(),
    }));
    return {
      topics: parsed.topics,
      blocks: enforceDailyBudgetAndNonOverlap(normalized, {
        subject: input.subject,
        prepStartDate: input.prepStartDate,
        syllabusEndDate,
        examDate: input.examDate,
        dailyHours: input.dailyHours,
        videos: parsedVideos,
        topics: parsed.topics,
        otherExamDates,
      }),
      generatedBy: 'gemini',
    };
  } catch (err) {
    console.warn('Gemini exam schedule failed, using local fallback:', err);
    const topics = parseSyllabusLocally(input.syllabusText, pyqs);
    const rawBlocks =
      parsedVideos.length > 0
        ? buildVideoTimetableBlocks({
          subject: input.subject,
          examDate: syllabusEndDate,
          prepStartDate: input.prepStartDate,
          dailyHours: input.dailyHours,
          topics,
          videos: parsedVideos,
        })
        : buildLocalFallbackSchedule({
          ...input,
          examDate: syllabusEndDate,
          topics,
        }).blocks;
    return {
      topics,
      blocks: enforceDailyBudgetAndNonOverlap(rawBlocks, {
        subject: input.subject,
        prepStartDate: input.prepStartDate,
        syllabusEndDate,
        examDate: input.examDate,
        dailyHours: input.dailyHours,
        videos: parsedVideos,
        topics,
        otherExamDates,
      }),
      generatedBy: 'local-fallback',
    };
  }
}

export async function rebalanceExamSchedule(input: {
  subject: string;
  examDate: string;
  todayDate: string;
  dailyHours: number;
  remainingTopics: GeneratedTopic[];
  missedCount: number;
  userId?: string;
}): Promise<{ blocks: GeneratedBlock[]; generatedBy: 'gemini' | 'local-fallback' }> {
  const { apiKey, model } = await getGeminiConfig(input.userId);
  if (!apiKey) {
    const fallback = buildLocalFallbackSchedule({
      subject: input.subject,
      examDate: input.examDate,
      prepStartDate: input.todayDate,
      dailyHours: input.dailyHours,
      topics: input.remainingTopics,
    });
    return { blocks: fallback.blocks, generatedBy: 'local-fallback' };
  }

  try {
    const client = new GoogleGenAI({ apiKey });
    const prompt = `You are an AI study schedule rebalancer for Cadence.
Subject: ${input.subject}
Today's Date: ${input.todayDate}
Exam Date: ${input.examDate}
Daily Study Budget: ${input.dailyHours} hours/day
Missed Sessions to Catch Up: ${input.missedCount}

Remaining Uncompleted Topics:
${JSON.stringify(input.remainingTopics, null, 2)}

Redistribute these remaining topics into prioritized "study" and spaced-repetition "revision" blocks between ${input.todayDate} and ${input.examDate}. Prioritize higher-weight topics first.

Return ONLY valid JSON:
{
  "topics": ${JSON.stringify(input.remainingTopics)},
  "blocks": [{ "topicTitle": "...", "blockType": "study"|"revision"|"checkpoint", "title": "...", "description": "...", "startTime": "ISO 8601", "endTime": "ISO 8601" }]
}`;

    const interaction = await client.interactions.create({
      model,
      input: prompt,
      store: false,
    });

    if (!interaction.output_text) {
      throw new Error('Empty response from Gemini');
    }

    const parsed = ExamScheduleAiSchema.parse(extractJsonObject(interaction.output_text));
    return {
      blocks: parsed.blocks.map((b) => ({
        ...b,
        startTime: new Date(b.startTime).toISOString(),
        endTime: new Date(b.endTime).toISOString(),
      })),
      generatedBy: 'gemini',
    };
  } catch (err) {
    console.warn('Gemini rebalance failed, using local fallback:', err);
    const fallback = buildLocalFallbackSchedule({
      subject: input.subject,
      examDate: input.examDate,
      prepStartDate: input.todayDate,
      dailyHours: input.dailyHours,
      topics: input.remainingTopics,
    });
    return { blocks: fallback.blocks, generatedBy: 'local-fallback' };
  }
}
