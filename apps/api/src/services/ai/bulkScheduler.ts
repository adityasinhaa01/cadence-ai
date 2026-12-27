import crypto from 'node:crypto';
import { and, desc, eq, inArray } from 'drizzle-orm';
import type {
  AiBulkProgressDTO,
  BulkScheduleItemDTO,
  BulkSchedulePlanDTO,
  BulkSchedulePlanStatus,
  SourceModule,
} from '@cadence/shared';
import { db } from '../../db/index.js';
import { bulkSchedulePlans, calendars, events } from '../../db/schema.js';
import { resolveUserCalendarId } from '../auth.js';
import { parseQuickAddBatchWithGemini, type QuickAddParsedEvent } from '../gemini.js';

const MONTHS_MAP: Record<string, number> = {
  january: 0, jan: 0,
  february: 1, feb: 1,
  march: 2, mar: 2,
  april: 3, apr: 3,
  may: 4,
  june: 5, jun: 5,
  july: 6, jul: 6,
  august: 7, aug: 7,
  september: 8, sep: 8, sept: 8,
  october: 9, oct: 9,
  november: 10, nov: 10,
  december: 11, dec: 11,
};

const COLOR_HEX_MAP: Record<string, string> = {
  blue: '#2563eb',
  purple: '#9333ea',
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
  { pattern: /^(?:os|operating\s*systems?)\b/i, name: 'Operating Systems', color: '#2563eb' },
  { pattern: /^(?:ai|artificial\s*intelligence)\b/i, name: 'Artificial Intelligence', color: '#9333ea' },
  { pattern: /^(?:se|swe|software\s*engineering)\b/i, name: 'Software Engineering', color: '#16a34a' },
  { pattern: /^(?:oop|oops|object[-\s]*oriented\s*programming)\b/i, name: 'Object-Oriented Programming', color: '#ea580c' },
  { pattern: /^(?:cd|compiler\s*design)\b/i, name: 'Compiler Design', color: '#dc2626' },
  { pattern: /^(?:im|industrial\s*management)\b/i, name: 'Industrial Management', color: '#ca8a04' },
];

export interface NormalizedScheduleCandidate {
  title: string;
  description?: string;
  startTime: string;
  endTime: string;
  timezone: string;
  calendarId?: string;
  subjectName?: string;
  subjectColor?: string;
  sourceModule: SourceModule;
}

export function zonedDateTimeToUtcIso(
  year: number,
  monthIdx: number,
  day: number,
  hour: number,
  minute: number,
  timezone = 'Asia/Kolkata',
): string {
  const approxUtc = Date.UTC(year, monthIdx, day, hour, minute, 0);
  try {
    const fmt = new Intl.DateTimeFormat('en-US', {
      timeZone: timezone,
      hour12: false,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
    });
    const parts = fmt.formatToParts(new Date(approxUtc));
    const get = (t: string) => Number(parts.find((p) => p.type === t)?.value || 0);
    const asUtc = Date.UTC(
      get('year'),
      get('month') - 1,
      get('day'),
      get('hour') % 24,
      get('minute'),
      get('second'),
    );
    const offsetMs = asUtc - approxUtc;
    return new Date(approxUtc - offsetMs).toISOString();
  } catch {
    return new Date(approxUtc).toISOString();
  }
}

export function normalizeIsoInTimezone(raw: string, timezone = 'Asia/Kolkata'): string | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;
  if (/(?:Z|[+-]\d{2}:?\d{2})$/i.test(trimmed)) {
    const ms = new Date(trimmed).getTime();
    return Number.isNaN(ms) ? null : new Date(ms).toISOString();
  }
  const m = trimmed.match(/^(\d{4})-(\d{2})-(\d{2})(?:[T\s](\d{2}):(\d{2})(?::(\d{2}))?)?$/);
  if (m) {
    const y = Number(m[1]);
    const mo = Number(m[2]) - 1;
    const d = Number(m[3]);
    const h = Number(m[4] || 0);
    const min = Number(m[5] || 0);
    return zonedDateTimeToUtcIso(y, mo, d, h, min, timezone);
  }
  const ms = new Date(trimmed).getTime();
  return Number.isNaN(ms) ? null : new Date(ms).toISOString();
}

function parseTimeToken(raw: string): { hours: number; minutes: number } | null {
  const m12 = raw.trim().match(/^(\d{1,2}):(\d{2})\s*(AM|PM)$/i);
  if (m12) {
    let hours = parseInt(m12[1], 10);
    const minutes = parseInt(m12[2], 10);
    const period = m12[3].toUpperCase();
    if (hours < 1 || hours > 12 || minutes < 0 || minutes > 59) return null;
    if (period === 'PM' && hours !== 12) hours += 12;
    if (period === 'AM' && hours === 12) hours = 0;
    return { hours, minutes };
  }
  const m24 = raw.trim().match(/^(\d{1,2}):(\d{2})$/);
  if (m24) {
    const hours = parseInt(m24[1], 10);
    const minutes = parseInt(m24[2], 10);
    if (hours < 0 || hours > 23 || minutes < 0 || minutes > 59) return null;
    return { hours, minutes };
  }
  return null;
}

function isValidCalendarDate(year: number, monthIdx: number, day: number): boolean {
  if (monthIdx < 0 || monthIdx > 11 || day < 1 || day > 31) return false;
  const d = new Date(Date.UTC(year, monthIdx, day));
  return d.getUTCFullYear() === year && d.getUTCMonth() === monthIdx && d.getUTCDate() === day;
}

export interface HybridParseResult {
  candidates: NormalizedScheduleCandidate[];
  unresolvedChunks: string[];
  validationErrors: string[];
}

const UNRESOLVED_SCHEDULE_HINT_RE =
  /(?:\b\d{1,2}(?::\d{2})?\s*(?:am|pm)\b|\b\d{1,2}:\d{2}\b|\b(?:from|after|at|around|between)\s+\d{1,2}\b|\b\d+(?:\.\d+)?\s*(?:hr|hrs|hour|hours|min|mins|minutes)\b|\b(?:in\s+the\s+(?:morning|afternoon|evening)|at\s+night|midnight|noon|following\s+morning)\b|\b(?:schedule|session)\b.*\b(?:from|until|till|to)\b)/i;

const CONFIG_LINE_RE =
  /^(?:[-*•]\s*)?(?:time\s*zone|calendar\s+configuration|execution\s+instructions|avoid\s+creating\s+duplicate|do\s+not\s+(?:create|modify|shorten|reschedule|merge)|preserve\s+the\s+exact|events\s+ending\s+at\s+midnight|set\s+a\s+reminder|mark\s+every\s+event|use\s+subject-wise|[A-Za-z][A-Za-z0-9\s-]{2,40}\s*:\s*(?:Blue|Purple|Violet|Green|Orange|Red|Yellow|Amber|Indigo|Teal|Pink))\b/i;

export function parseFlexibleScheduleWithSpans(
  text: string,
  timezone = 'Asia/Kolkata',
  referenceIso?: string,
): HybridParseResult {
  const dateMatches: Array<{
    index: number;
    end: number;
    day: number;
    monthIdx: number;
    year: number;
    headerText: string;
  }> = [];
  const validationErrors: string[] = [];

  const pushDateMatch = (rawMatch: string, rawIndex: number, year: number, monthIdx: number, day: number) => {
    if (!isValidCalendarDate(year, monthIdx, day)) {
      validationErrors.push(`Invalid calendar date skipped: "${rawMatch.trim()}"`);
      return;
    }
    const leadingWs = rawMatch.length - rawMatch.trimStart().length;
    dateMatches.push({
      index: rawIndex + leadingWs,
      end: rawIndex + rawMatch.length,
      day,
      monthIdx,
      year,
      headerText: rawMatch.trim(),
    });
  };

  // 1) DD Month YYYY
  const dmyMonthRegex =
    /(?:^|[\s\n#*_-])(\d{1,2})\s+(January|February|March|April|May|June|July|August|September|October|November|December|Jan|Feb|Mar|Apr|Jun|Jul|Aug|Sep|Sept|Oct|Nov|Dec)\s+(\d{4})(?:\s*[—–-]\s*(?:Monday|Tuesday|Wednesday|Thursday|Friday|Saturday|Sunday))?/gi;
  let dm: RegExpExecArray | null;
  while ((dm = dmyMonthRegex.exec(text)) !== null) {
    const monthIdx = MONTHS_MAP[dm[2].toLowerCase()];
    if (monthIdx === undefined) continue;
    pushDateMatch(dm[0], dm.index, parseInt(dm[3], 10), monthIdx, parseInt(dm[1], 10));
  }

  // 2) Month DD, YYYY
  const mdyRegex =
    /(?:^|[\s\n#*_-])(January|February|March|April|May|June|July|August|September|October|November|December|Jan|Feb|Mar|Apr|Jun|Jul|Aug|Sep|Sept|Oct|Nov|Dec)\s+(\d{1,2}),?\s+(\d{4})/gi;
  while ((dm = mdyRegex.exec(text)) !== null) {
    const monthIdx = MONTHS_MAP[dm[1].toLowerCase()];
    if (monthIdx === undefined) continue;
    pushDateMatch(dm[0], dm.index, parseInt(dm[3], 10), monthIdx, parseInt(dm[2], 10));
  }

  // 3) YYYY-MM-DD (at start of line or header)
  const isoDateRegex = /(?:^|\n)\s*(?:[#*-]+\s*)?(\d{4})-(\d{2})-(\d{2})\b/g;
  while ((dm = isoDateRegex.exec(text)) !== null) {
    pushDateMatch(dm[0], dm.index, parseInt(dm[1], 10), parseInt(dm[2], 10) - 1, parseInt(dm[3], 10));
  }

  dateMatches.sort((a, b) => a.index - b.index);
  const dedupedDates: typeof dateMatches = [];
  for (const d of dateMatches) {
    const prev = dedupedDates[dedupedDates.length - 1];
    if (prev && d.index < prev.end) continue;
    dedupedDates.push(d);
  }

  if (dedupedDates.length === 0) {
    const refDate = referenceIso ? new Date(referenceIso) : new Date();
    const isTomorrow = /\btomorrow\b/i.test(text);
    const isToday = /\btoday\b/i.test(text);
    if (isTomorrow || isToday) {
      const target = new Date(refDate);
      if (isTomorrow) target.setUTCDate(target.getUTCDate() + 1);
      dedupedDates.push({
        index: 0,
        end: 0,
        day: target.getUTCDate(),
        monthIdx: target.getUTCMonth(),
        year: target.getUTCFullYear(),
        headerText: target.toISOString().slice(0, 10),
      });
    } else {
      return {
        candidates: [],
        unresolvedChunks: text.trim() ? splitTextIntoDateChunks(text, 30) : [],
        validationErrors,
      };
    }
  }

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
    /(?:^|[\s\n-])(\d{1,2}:\d{2}(?:\s*(?:AM|PM))?)\s*[–\-—]+\s*(\d{1,2}:\d{2}(?:\s*(?:AM|PM))?)\s*:\s*([^\n]+)/gi;

  const candidates: NormalizedScheduleCandidate[] = [];
  const parsedSpans: Array<{ start: number; end: number }> = [];

  for (let i = 0; i < dedupedDates.length; i++) {
    const cur = dedupedDates[i];
    const nextStart = i + 1 < dedupedDates.length ? dedupedDates[i + 1].index : text.length;
    const section = text.slice(cur.end, nextStart);

    slotRegex.lastIndex = 0;
    let sm: RegExpExecArray | null;
    while ((sm = slotRegex.exec(section)) !== null) {
      const startParsed = parseTimeToken(sm[1]);
      const endParsed = parseTimeToken(sm[2]);
      if (!startParsed || !endParsed) continue;

      const rawTitle = sm[3].replace(/\s*[-•]\s*$/, '').replace(/\s+/g, ' ').trim();
      if (!rawTitle) continue;

      const startIso = zonedDateTimeToUtcIso(
        cur.year,
        cur.monthIdx,
        cur.day,
        startParsed.hours,
        startParsed.minutes,
        timezone,
      );
      let endDay = cur.day;
      if (
        endParsed.hours < startParsed.hours ||
        (endParsed.hours === startParsed.hours && endParsed.minutes <= startParsed.minutes)
      ) {
        endDay += 1;
      }
      const endIso = zonedDateTimeToUtcIso(
        cur.year,
        cur.monthIdx,
        endDay,
        endParsed.hours,
        endParsed.minutes,
        timezone,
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

      parsedSpans.push({
        start: cur.end + sm.index,
        end: cur.end + sm.index + sm[0].length,
      });

      candidates.push({
        title: rawTitle,
        description: 'Created via Cadence AI',
        startTime: startIso,
        endTime: endIso,
        timezone,
        calendarId: 'cal-exam',
        subjectName,
        subjectColor,
        sourceModule: 'exam_planner',
      });
    }
  }

  // If deterministic found 0 events and no explicit invalid date errors blocked the whole text,
  // pass the full text in chunks to Gemini unless invalid dates were the only content.
  if (candidates.length === 0 && validationErrors.length === 0 && text.trim()) {
    return {
      candidates: [],
      unresolvedChunks: splitTextIntoDateChunks(text, 30),
      validationErrors,
    };
  }

  // Track unparsed lines with preserved date context
  const unresolvedChunks: string[] = [];
  const lines = text.split('\n');
  let cursor = 0;
  let activeDateHeader = dedupedDates[0]?.headerText || '';
  let datePtr = 0;
  const unresolvedGroups = new Map<string, string[]>();

  for (const line of lines) {
    const lineStart = cursor;
    const lineEnd = cursor + line.length;
    cursor = lineEnd + 1;

    while (datePtr < dedupedDates.length && dedupedDates[datePtr].index <= lineEnd) {
      if (dedupedDates[datePtr].end >= lineStart) {
        activeDateHeader = dedupedDates[datePtr].headerText;
      }
      datePtr += 1;
    }

    const trimmed = line.trim();
    if (!trimmed) continue;

    const isDateHeaderLine = dedupedDates.some(
      (d) => d.index >= lineStart && d.end <= lineEnd + 1,
    );
    if (isDateHeaderLine) continue;

    const isParsedLine = parsedSpans.some(
      (s) => s.start <= lineEnd && s.end >= lineStart && lineEnd - lineStart > 0,
    );
    if (isParsedLine) continue;

    if (CONFIG_LINE_RE.test(trimmed)) continue;
    if (!UNRESOLVED_SCHEDULE_HINT_RE.test(trimmed)) continue;

    const bucket = unresolvedGroups.get(activeDateHeader) || [];
    bucket.push(trimmed);
    unresolvedGroups.set(activeDateHeader, bucket);
  }

  for (const [dateHeader, groupLines] of unresolvedGroups.entries()) {
    const block = dateHeader ? `${dateHeader}\n${groupLines.join('\n')}` : groupLines.join('\n');
    unresolvedChunks.push(...splitTextIntoDateChunks(block, 30));
  }

  return { candidates, unresolvedChunks, validationErrors };
}

export function parseFlexibleScheduleText(
  text: string,
  timezone = 'Asia/Kolkata',
  referenceIso?: string,
): NormalizedScheduleCandidate[] {
  return parseFlexibleScheduleWithSpans(text, timezone, referenceIso).candidates;
}

export function computeEventIdempotencyKey(
  userId: string,
  title: string,
  startTime: string,
  endTime: string,
): string {
  return crypto
    .createHash('sha256')
    .update(`${userId}|${title.trim().toLowerCase()}|${startTime}|${endTime}`)
    .digest('hex')
    .slice(0, 24);
}

function splitTextIntoDateChunks(text: string, maxLinesPerChunk = 30): string[] {
  const lines = text.split('\n');
  if (lines.length <= maxLinesPerChunk) return [text];

  const chunks: string[] = [];
  let current: string[] = [];
  let currentDateHeader = '';
  const dateHeaderPattern =
    /^(?:#*\s*)?(?:\d{1,2}\s+[A-Za-z]+\s+\d{4}|[A-Za-z]+\s+\d{1,2},?\s+\d{4}|\d{4}-\d{2}-\d{2})/;

  for (const line of lines) {
    const trimmed = line.trim();
    if (dateHeaderPattern.test(trimmed)) {
      currentDateHeader = trimmed;
    }
    current.push(line);
    if (current.length >= maxLinesPerChunk) {
      chunks.push(current.join('\n'));
      current = currentDateHeader ? [currentDateHeader] : [];
    }
  }
  if (current.length > 0 && current.some((l) => l.trim().length > 0)) {
    chunks.push(current.join('\n'));
  }
  return chunks;
}

function countTimeSlotHints(text: string): number {
  const matches = text.match(/\b\d{1,2}:\d{2}(?:\s*(?:AM|PM))?\s*[–\-—]+\s*\d{1,2}:\d{2}(?:\s*(?:AM|PM))?/gi);
  return matches ? matches.length : 0;
}

export async function extractScheduleEvents(params: {
  naturalLanguageText?: string;
  structuredEvents?: Array<Record<string, unknown>>;
  timezone: string;
  userId: string;
  referenceIso?: string;
  chunkExtractFn?: (
    chunk: string,
    refIso: string,
    userId: string,
    timezone: string,
  ) => Promise<QuickAddParsedEvent[]>;
}): Promise<{ candidates: NormalizedScheduleCandidate[]; validationErrors: string[] }> {
  const candidates: NormalizedScheduleCandidate[] = [];
  const validationErrors: string[] = [];
  const seenCandidateKeys = new Set<string>();
  const refIso = params.referenceIso || new Date().toISOString();

  const pushUniqueCandidate = (c: NormalizedScheduleCandidate) => {
    const startMs = new Date(c.startTime).getTime();
    const endMs = new Date(c.endTime).getTime();
    if (!c.title.trim() || Number.isNaN(startMs) || Number.isNaN(endMs) || endMs <= startMs) {
      validationErrors.push(`Invalid or zero/negative time range for "${c.title || 'unnamed event'}"`);
      return;
    }
    const startIso = new Date(startMs).toISOString();
    const endIso = new Date(endMs).toISOString();
    const key = `${c.title.trim().toLowerCase()}|${startIso}|${endIso}`;
    if (seenCandidateKeys.has(key)) return;
    seenCandidateKeys.add(key);
    candidates.push({ ...c, title: c.title.trim(), startTime: startIso, endTime: endIso });
  };

  if (params.naturalLanguageText && params.naturalLanguageText.trim()) {
    const nl = params.naturalLanguageText.trim();
    const hybrid = parseFlexibleScheduleWithSpans(nl, params.timezone, refIso);
    validationErrors.push(...hybrid.validationErrors);
    for (const c of hybrid.candidates) {
      pushUniqueCandidate(c);
    }

    if (hybrid.unresolvedChunks.length > 0) {
      const extractor = params.chunkExtractFn || parseQuickAddBatchWithGemini;
      for (const chunk of hybrid.unresolvedChunks) {
        let lastErr: unknown;
        let parsedChunk: QuickAddParsedEvent[] | null = null;
        for (let attempt = 0; attempt < 3; attempt++) {
          try {
            parsedChunk = await extractor(chunk, refIso, params.userId, params.timezone);
            break;
          } catch (err) {
            lastErr = err;
            await new Promise((r) => setTimeout(r, 150 * 2 ** attempt));
          }
        }
        if (!parsedChunk) {
          validationErrors.push(
            `Unresolved schedule chunk failed: ${lastErr instanceof Error ? lastErr.message : 'Unknown error'}`,
          );
          continue;
        }
        if (parsedChunk.length === 0) {
          validationErrors.push(
            `No events extracted from unresolved schedule lines: "${chunk.split('\n').slice(0, 2).join(' ').slice(0, 80)}"`,
          );
          continue;
        }
        for (const evt of parsedChunk) {
          const startIso = normalizeIsoInTimezone(evt.startTime, params.timezone) || evt.startTime;
          const endIso = normalizeIsoInTimezone(evt.endTime, params.timezone) || evt.endTime;
          pushUniqueCandidate({
            title: evt.title,
            description: evt.description || 'Created via Cadence AI',
            startTime: startIso,
            endTime: endIso,
            timezone: params.timezone,
            calendarId: evt.calendarId,
            subjectName: evt.subjectName,
            subjectColor: evt.subjectColor,
            sourceModule: evt.sourceModule,
          });
        }
      }

      // Soft heuristic check only when unresolved lines were present
      const hintedSlots = countTimeSlotHints(nl);
      if (hintedSlots > candidates.length) {
        validationErrors.push(
          `Heuristic note: detected ~${hintedSlots} time-range hint(s) in input, extracted ${candidates.length} valid event(s).`,
        );
      }
    }
  }

  if (Array.isArray(params.structuredEvents)) {
    for (const raw of params.structuredEvents) {
      const title = typeof raw.title === 'string' ? raw.title.trim() : '';
      const rawStart = typeof raw.startTime === 'string' ? raw.startTime : '';
      const rawEnd = typeof raw.endTime === 'string' ? raw.endTime : '';
      if (!title || !rawStart || !rawEnd) {
        validationErrors.push(`Missing required fields for "${title || 'unnamed event'}"`);
        continue;
      }
      const startIso = normalizeIsoInTimezone(rawStart, params.timezone);
      const endIso = normalizeIsoInTimezone(rawEnd, params.timezone);
      if (!startIso || !endIso || new Date(endIso).getTime() <= new Date(startIso).getTime()) {
        validationErrors.push(`Invalid or zero/negative time range for "${title}"`);
        continue;
      }
      pushUniqueCandidate({
        title,
        description:
          typeof raw.description === 'string' && raw.description.trim()
            ? raw.description.trim()
            : 'Created via Cadence AI',
        startTime: startIso,
        endTime: endIso,
        timezone: params.timezone,
        subjectName: typeof raw.subjectName === 'string' ? raw.subjectName.trim() : undefined,
        subjectColor: typeof raw.subjectColor === 'string' ? raw.subjectColor.trim() : undefined,
        sourceModule: 'calendar',
      });
    }
  }

  return { candidates, validationErrors };
}

function rowToBulkPlanDTO(row: typeof bulkSchedulePlans.$inferSelect): BulkSchedulePlanDTO {
  let items: BulkScheduleItemDTO[] = [];
  let createdCalendarIds: string[] = [];
  try {
    items = JSON.parse(row.itemsJson || '[]') as BulkScheduleItemDTO[];
  } catch {
    items = [];
  }
  try {
    createdCalendarIds = JSON.parse(row.createdCalendarIdsJson || '[]') as string[];
  } catch {
    createdCalendarIds = [];
  }
  const completedItems = items.filter((i) => i.status === 'completed');
  const failedItems = items.filter((i) => i.status === 'failed');
  const pendingItems = items.filter((i) => i.status === 'pending' || i.status === 'processing');
  const totalBatches = Math.max(1, Math.ceil(items.length / Math.max(1, row.batchSize)));

  return {
    id: row.id,
    status: row.status as BulkSchedulePlanStatus,
    totalEvents: row.totalEvents,
    completedCount: completedItems.length,
    failedCount: failedItems.length,
    pendingCount: pendingItems.length,
    currentBatch: totalBatches,
    totalBatches,
    batchSize: row.batchSize,
    createdEventIds: completedItems
      .map((i) => i.createdEventId)
      .filter((id): id is string => Boolean(id)),
    createdCalendarIds,
    undone: Boolean(row.undone),
    error: row.error || undefined,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  };
}

export async function executeBulkPlanBatches(params: {
  planId: string;
  userId: string;
  signal?: AbortSignal;
  onProgress?: (progress: AiBulkProgressDTO) => void;
  insertEventFn?: (row: typeof events.$inferInsert, item: BulkScheduleItemDTO) => Promise<void>;
  retryBaseDelayMs?: number;
}): Promise<{
  plan: BulkSchedulePlanDTO;
  skippedDuplicates: number;
  conflictCount: number;
  verifiedCount: number;
}> {
  const [planRow] = await db
    .select()
    .from(bulkSchedulePlans)
    .where(and(eq(bulkSchedulePlans.id, params.planId), eq(bulkSchedulePlans.userId, params.userId)))
    .limit(1);

  if (!planRow) {
    throw new Error('Bulk schedule plan not found');
  }

  const items: BulkScheduleItemDTO[] = JSON.parse(planRow.itemsJson || '[]');
  const createdCalendarIds: string[] = JSON.parse(planRow.createdCalendarIdsJson || '[]');
  const batchSize = Math.max(1, Math.min(50, planRow.batchSize || 15));
  const retryDelay = params.retryBaseDelayMs ?? 120;

  // Load existing user events and calendars for idempotency + overlap detection
  const existingUserEvents = await db.select().from(events).where(eq(events.userId, params.userId));
  const existingByKey = new Map<string, string>();
  const existingIntervals: Array<{ startMs: number; endMs: number; title: string }> = [];
  for (const e of existingUserEvents) {
    const key = computeEventIdempotencyKey(params.userId, e.title, e.startTime, e.endTime);
    existingByKey.set(key, e.id);
    if (e.metadataJson) {
      try {
        const meta = JSON.parse(e.metadataJson) as { idempotencyKey?: string };
        if (meta.idempotencyKey) existingByKey.set(meta.idempotencyKey, e.id);
      } catch {
        // ignore
      }
    }
    if (e.status !== 'completed') {
      existingIntervals.push({
        startMs: new Date(e.startTime).getTime(),
        endMs: new Date(e.endTime).getTime(),
        title: e.title,
      });
    }
  }

  const userCals = await db.select().from(calendars).where(eq(calendars.userId, params.userId));
  const subjectCalMap = new Map<string, string>();
  for (const c of userCals) {
    subjectCalMap.set(c.name.trim().toLowerCase(), c.id);
  }

  const targetIndices = items
    .map((item, idx) => ({ item, idx }))
    .filter(({ item }) => item.status === 'pending' || item.status === 'failed' || item.status === 'processing')
    .map(({ idx }) => idx);

  const totalBatches = Math.max(1, Math.ceil(targetIndices.length / batchSize));
  let skippedDuplicates = 0;
  let conflictCount = 0;
  let cancelled = false;

  const persistState = async (status: BulkSchedulePlanStatus, currentBatch: number, message?: string) => {
    const completedCount = items.filter((i) => i.status === 'completed').length;
    const failedCount = items.filter((i) => i.status === 'failed').length;
    const remainingCount = items.filter((i) => i.status === 'pending' || i.status === 'processing').length;
    const now = new Date().toISOString();

    await db
      .update(bulkSchedulePlans)
      .set({
        status,
        completedCount,
        failedCount,
        itemsJson: JSON.stringify(items),
        createdCalendarIdsJson: JSON.stringify(createdCalendarIds),
        updatedAt: now,
      })
      .where(and(eq(bulkSchedulePlans.id, params.planId), eq(bulkSchedulePlans.userId, params.userId)));

    params.onProgress?.({
      planId: params.planId,
      status,
      totalEvents: items.length,
      completedCount,
      failedCount,
      remainingCount,
      currentBatch,
      totalBatches,
      message,
    });
  };

  await persistState('running', 1, `Scheduling ${items.length} events in ${totalBatches} batch(es)...`);

  for (let b = 0; b < totalBatches; b++) {
    if (params.signal?.aborted) {
      cancelled = true;
      break;
    }

    const batchSlice = targetIndices.slice(b * batchSize, (b + 1) * batchSize);
    for (const idx of batchSlice) {
      if (params.signal?.aborted) {
        cancelled = true;
        break;
      }

      const item = items[idx];
      item.status = 'processing';
      item.error = undefined;

      // Idempotency check
      const existingId = existingByKey.get(item.idempotencyKey);
      if (existingId) {
        item.status = 'completed';
        item.createdEventId = existingId;
        skippedDuplicates += 1;
        continue;
      }

      // Resolve calendar (subject-wise if provided)
      let targetCalId = item.calendarId;
      if (!targetCalId && item.subjectName && item.subjectColor) {
        const subKey = item.subjectName.trim().toLowerCase();
        const existingSubCal = subjectCalMap.get(subKey);
        if (existingSubCal) {
          targetCalId = existingSubCal;
        } else {
          const newCalId = `cal-${crypto.randomUUID().slice(0, 8)}`;
          await db.insert(calendars).values({
            id: newCalId,
            userId: params.userId,
            name: item.subjectName.trim(),
            color: item.subjectColor,
            type: 'exam',
            isVisible: true,
            createdAt: new Date().toISOString(),
          });
          subjectCalMap.set(subKey, newCalId);
          createdCalendarIds.push(newCalId);
          targetCalId = newCalId;
        }
      }
      if (!targetCalId) {
        targetCalId = await resolveUserCalendarId(
          params.userId,
          item.sourceModule === 'exam_planner' ? 'exam' : 'personal',
        );
      }
      item.calendarId = targetCalId;

      // Conflict detection (record warning without skipping/modifying)
      const sMs = new Date(item.startTime).getTime();
      const eMs = new Date(item.endTime).getTime();
      const conflict = existingIntervals.find((iv) => sMs < iv.endMs && eMs > iv.startMs);
      if (conflict) {
        item.conflictWarning = `Overlaps with "${conflict.title}"`;
        conflictCount += 1;
      }

      const eventId = `evt-${crypto.randomUUID().slice(0, 8)}`;
      const now = new Date().toISOString();
      const row: typeof events.$inferInsert = {
        id: eventId,
        userId: params.userId,
        calendarId: targetCalId,
        title: item.title,
        description: item.description || 'Created via Cadence AI',
        startTime: item.startTime,
        endTime: item.endTime,
        allDay: false,
        status: 'scheduled',
        sourceModule: item.sourceModule || 'calendar',
        metadataJson: JSON.stringify({
          createdBy: 'assistant',
          bulkPlanId: params.planId,
          idempotencyKey: item.idempotencyKey,
        }),
        idempotencyKey: item.idempotencyKey,
        createdAt: now,
        updatedAt: now,
      };

      let inserted = false;
      let duplicateFromDbConstraint = false;
      let existingConflictId: string | undefined;
      let lastErr: unknown;
      for (let attempt = 1; attempt <= 3; attempt++) {
        item.attempts += 1;
        try {
          if (params.insertEventFn) {
            await params.insertEventFn(row, item);
          } else {
            await db.insert(events).values(row);
          }
          inserted = true;
          break;
        } catch (err) {
          lastErr = err;
          const errMsg = err instanceof Error ? err.message : String(err);
          const isUniqueViolation =
            /UNIQUE constraint failed|SQLITE_CONSTRAINT_UNIQUE|duplicate key|23505/i.test(errMsg);
          if (isUniqueViolation) {
            const [existingRow] = await db
              .select({ id: events.id })
              .from(events)
              .where(
                and(
                  eq(events.userId, params.userId),
                  eq(events.idempotencyKey, item.idempotencyKey),
                ),
              )
              .limit(1);
            if (existingRow) {
              duplicateFromDbConstraint = true;
              existingConflictId = existingRow.id;
              break;
            }
          }
          if (attempt < 3 && retryDelay > 0) {
            await new Promise((r) => setTimeout(r, retryDelay * 2 ** (attempt - 1)));
          }
        }
      }

      if (duplicateFromDbConstraint && existingConflictId) {
        item.status = 'completed';
        item.createdEventId = existingConflictId;
        existingByKey.set(item.idempotencyKey, existingConflictId);
        skippedDuplicates += 1;
      } else if (inserted) {
        item.status = 'completed';
        item.createdEventId = eventId;
        existingByKey.set(item.idempotencyKey, eventId);
        existingIntervals.push({ startMs: sMs, endMs: eMs, title: item.title });
      } else {
        item.status = 'failed';
        item.error = lastErr instanceof Error ? lastErr.message : 'Insert failed';
      }
    }

    if (cancelled) {
      // Reset any in-flight 'processing' item back to 'pending'
      for (const item of items) {
        if (item.status === 'processing') item.status = 'pending';
      }
      break;
    }

    await persistState(
      'running',
      b + 1,
      `Batch ${b + 1}/${totalBatches} complete (${items.filter((i) => i.status === 'completed').length}/${items.length} scheduled)`,
    );
  }

  // Database verification against actual records
  const createdIds = items
    .filter((i) => i.status === 'completed' && i.createdEventId)
    .map((i) => i.createdEventId as string);
  let verifiedCount = 0;
  if (createdIds.length > 0) {
    const dbRows = await db
      .select({ id: events.id })
      .from(events)
      .where(and(eq(events.userId, params.userId), inArray(events.id, createdIds)));
    const dbSet = new Set(dbRows.map((r) => r.id));
    for (const item of items) {
      if (item.status === 'completed' && item.createdEventId) {
        if (dbSet.has(item.createdEventId)) {
          verifiedCount += 1;
        } else {
          item.status = 'failed';
          item.error = 'Database verification failed: event not found after insert';
        }
      }
    }
  }

  const completedCount = items.filter((i) => i.status === 'completed').length;
  const failedCount = items.filter((i) => i.status === 'failed').length;
  let finalStatus: BulkSchedulePlanStatus = 'completed';
  if (cancelled) {
    finalStatus = 'cancelled';
  } else if (failedCount > 0 && completedCount > 0) {
    finalStatus = 'partial';
  } else if (failedCount > 0 && completedCount === 0) {
    finalStatus = 'failed';
  }

  await persistState(
    finalStatus,
    totalBatches,
    cancelled
      ? `Cancelled after scheduling ${completedCount} of ${items.length} events.`
      : `Verified ${verifiedCount} of ${items.length} events in database.`,
  );

  const [updatedRow] = await db
    .select()
    .from(bulkSchedulePlans)
    .where(and(eq(bulkSchedulePlans.id, params.planId), eq(bulkSchedulePlans.userId, params.userId)))
    .limit(1);

  return {
    plan: rowToBulkPlanDTO(updatedRow),
    skippedDuplicates,
    conflictCount,
    verifiedCount,
  };
}

export async function createAndExecuteBulkSchedulePlan(params: {
  userId: string;
  conversationId?: string;
  naturalLanguageText?: string;
  structuredEvents?: Array<Record<string, unknown>>;
  timezone: string;
  batchSize?: number;
  signal?: AbortSignal;
  onProgress?: (progress: AiBulkProgressDTO) => void;
  chunkExtractFn?: (
    chunk: string,
    refIso: string,
    userId: string,
    timezone: string,
  ) => Promise<QuickAddParsedEvent[]>;
  insertEventFn?: (row: typeof events.$inferInsert, item: BulkScheduleItemDTO) => Promise<void>;
  retryBaseDelayMs?: number;
}): Promise<{
  plan: BulkSchedulePlanDTO;
  validationErrors: string[];
  skippedDuplicates: number;
  conflictCount: number;
  verifiedCount: number;
}> {
  const { candidates, validationErrors } = await extractScheduleEvents({
    naturalLanguageText: params.naturalLanguageText,
    structuredEvents: params.structuredEvents,
    timezone: params.timezone,
    userId: params.userId,
    chunkExtractFn: params.chunkExtractFn,
  });

  if (candidates.length === 0) {
    throw new Error(validationErrors[0] || 'No valid events could be extracted from the schedule.');
  }

  const now = new Date().toISOString();
  const planId = `bplan-${crypto.randomUUID().slice(0, 8)}`;
  const batchSize = Math.max(1, Math.min(50, params.batchSize ?? 15));

  const items: BulkScheduleItemDTO[] = candidates.map((c, idx) => ({
    id: `bitem-${idx + 1}`,
    idempotencyKey: computeEventIdempotencyKey(params.userId, c.title, c.startTime, c.endTime),
    title: c.title,
    description: c.description,
    startTime: c.startTime,
    endTime: c.endTime,
    timezone: c.timezone,
    subjectName: c.subjectName,
    subjectColor: c.subjectColor,
    sourceModule: c.sourceModule,
    status: 'pending',
    attempts: 0,
  }));

  await db.insert(bulkSchedulePlans).values({
    id: planId,
    userId: params.userId,
    conversationId: params.conversationId || '',
    status: 'pending',
    batchSize,
    totalEvents: items.length,
    completedCount: 0,
    failedCount: 0,
    itemsJson: JSON.stringify(items),
    createdCalendarIdsJson: '[]',
    undone: false,
    error: '',
    createdAt: now,
    updatedAt: now,
  });

  const execRes = await executeBulkPlanBatches({
    planId,
    userId: params.userId,
    signal: params.signal,
    onProgress: params.onProgress,
    insertEventFn: params.insertEventFn,
    retryBaseDelayMs: params.retryBaseDelayMs,
  });

  return {
    ...execRes,
    validationErrors,
  };
}

export async function undoBulkSchedulePlan(
  planId: string,
  userId: string,
): Promise<{ deletedCount: number; plan: BulkSchedulePlanDTO }> {
  const [planRow] = await db
    .select()
    .from(bulkSchedulePlans)
    .where(and(eq(bulkSchedulePlans.id, planId), eq(bulkSchedulePlans.userId, userId)))
    .limit(1);

  if (!planRow) {
    throw new Error('Bulk schedule plan not found');
  }
  if (planRow.undone) {
    return { deletedCount: 0, plan: rowToBulkPlanDTO(planRow) };
  }

  const items: BulkScheduleItemDTO[] = JSON.parse(planRow.itemsJson || '[]');
  const eventIds = items
    .map((i) => i.createdEventId)
    .filter((id): id is string => Boolean(id));

  let deletedCount = 0;
  if (eventIds.length > 0) {
    // Delete in chunks of 100 to respect SQLite bind parameter limits
    for (let i = 0; i < eventIds.length; i += 100) {
      const slice = eventIds.slice(i, i + 100);
      const deleted = await db
        .delete(events)
        .where(and(eq(events.userId, userId), inArray(events.id, slice)))
        .returning({ id: events.id });
      deletedCount += deleted.length;
    }
  }

  // Clean up any auto-created subject calendars that are now empty
  const createdCalIds: string[] = JSON.parse(planRow.createdCalendarIdsJson || '[]');
  for (const calId of createdCalIds) {
    const remaining = await db
      .select({ id: events.id })
      .from(events)
      .where(and(eq(events.userId, userId), eq(events.calendarId, calId)))
      .limit(1);
    if (remaining.length === 0) {
      await db
        .delete(calendars)
        .where(and(eq(calendars.id, calId), eq(calendars.userId, userId)));
    }
  }

  const now = new Date().toISOString();
  await db
    .update(bulkSchedulePlans)
    .set({ undone: true, updatedAt: now })
    .where(and(eq(bulkSchedulePlans.id, planId), eq(bulkSchedulePlans.userId, userId)));

  const [updatedRow] = await db
    .select()
    .from(bulkSchedulePlans)
    .where(and(eq(bulkSchedulePlans.id, planId), eq(bulkSchedulePlans.userId, userId)))
    .limit(1);

  return { deletedCount, plan: rowToBulkPlanDTO(updatedRow) };
}

export async function getBulkSchedulePlan(
  planId: string,
  userId: string,
): Promise<BulkSchedulePlanDTO | null> {
  const [row] = await db
    .select()
    .from(bulkSchedulePlans)
    .where(and(eq(bulkSchedulePlans.id, planId), eq(bulkSchedulePlans.userId, userId)))
    .limit(1);
  return row ? rowToBulkPlanDTO(row) : null;
}

export async function listUserBulkSchedulePlans(
  userId: string,
): Promise<BulkSchedulePlanDTO[]> {
  const rows = await db
    .select()
    .from(bulkSchedulePlans)
    .where(eq(bulkSchedulePlans.userId, userId))
    .orderBy(desc(bulkSchedulePlans.updatedAt))
    .limit(20);
  return rows.map(rowToBulkPlanDTO);
}
