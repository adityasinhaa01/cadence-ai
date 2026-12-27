import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import Fastify from 'fastify';
import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { AiBulkProgressDTO, UserDTO } from '@cadence/shared';
import type { AiProvider, AiProviderResponse } from '../provider.js';

const tmpDbPath = path.join(os.tmpdir(), `cadence-bulk-test-${process.pid}-${Date.now()}.db`);
process.env.DATABASE_URL = tmpDbPath;
delete process.env.TURSO_DATABASE_URL;
delete process.env.TURSO_AUTH_TOKEN;

let dbModule: typeof import('../../../db/index.js');
let schemaModule: typeof import('../../../db/schema.js');
let bulkModule: typeof import('../bulkScheduler.js');
let orchestratorModule: typeof import('../orchestrator.js');
let routesModule: typeof import('../../../routes/assistant.js');

const testUser: UserDTO = {
  id: 'usr-bulk-test',
  name: 'Bulk Tester',
  email: 'bulk@test.local',
  initials: 'BT',
  role: 'user',
  createdAt: new Date().toISOString(),
};

function generateScheduleText(count: number, startYear = 2027, startMonth = 'January'): string {
  const lines: string[] = [];
  let remaining = count;
  let day = 1;
  while (remaining > 0) {
    lines.push(`${day} ${startMonth} ${startYear}`);
    const slots = [
      '06:00 AM – 07:00 AM: OS – Session',
      '08:00 AM – 09:00 AM: AI – Session',
      '10:00 AM – 11:00 AM: OOP – Session',
      '12:00 PM – 01:00 PM: Compiler Design – Session',
      '02:00 PM – 03:00 PM: Software Engineering – Session',
    ];
    for (let s = 0; s < slots.length && remaining > 0; s++) {
      lines.push(`- ${slots[s]} #${count - remaining + 1}`);
      remaining -= 1;
    }
    day += 1;
    if (day > 28) {
      day = 1;
      startMonth = startMonth === 'January' ? 'February' : 'March';
    }
  }
  return lines.join('\n');
}

describe('Cadence AI Bulk Calendar Scheduler', () => {
  beforeAll(async () => {
    dbModule = await import('../../../db/index.js');
    schemaModule = await import('../../../db/schema.js');
    bulkModule = await import('../bulkScheduler.js');
    orchestratorModule = await import('../orchestrator.js');
    routesModule = await import('../../../routes/assistant.js');
    await dbModule.initDatabase();

    await dbModule.db.insert(schemaModule.users).values({
      id: testUser.id,
      name: testUser.name,
      email: testUser.email,
      passwordHash: 'hash',
      initials: testUser.initials,
      role: 'user',
      createdAt: testUser.createdAt,
    });
    await dbModule.db.insert(schemaModule.calendars).values({
      id: 'cal-bulk-exam',
      userId: testUser.id,
      name: 'Exam Study & Revision',
      color: '#3b82f6',
      type: 'exam',
      isVisible: true,
      createdAt: testUser.createdAt,
    });
  });

  afterAll(() => {
    try {
      fs.unlinkSync(tmpDbPath);
    } catch {
      // ignore
    }
  });

  it('handles cross-midnight, cross-year, 12h/24h formats, and timezone conversion', () => {
    const text = [
      '31 December 2026 — Thursday',
      '- 10:30 PM – 1:00 AM: New Year Eve OS Revision',
      '- 22:00 – 00:00: Midnight Boundary Slot',
    ].join('\n');

    const parsed = bulkModule.parseFlexibleScheduleText(text, 'Asia/Kolkata');
    expect(parsed).toHaveLength(2);

    // 31 Dec 2026 10:30 PM IST -> 17:00 UTC on Dec 31
    expect(parsed[0].startTime).toBe('2026-12-31T17:00:00.000Z');
    // 1 Jan 2027 01:00 AM IST -> 19:30 UTC on Dec 31
    expect(parsed[0].endTime).toBe('2026-12-31T19:30:00.000Z');

    // Verify in UTC timezone: 31 Dec 2026 10:30 PM - 1:00 AM -> 1 Jan 2027 01:00:00Z
    const utcParsed = bulkModule.parseFlexibleScheduleText(text, 'UTC');
    expect(utcParsed[0].startTime).toBe('2026-12-31T22:30:00.000Z');
    expect(utcParsed[0].endTime).toBe('2027-01-01T01:00:00.000Z');
    expect(utcParsed[1].endTime).toBe('2027-01-01T00:00:00.000Z');
  });

  it.each([1, 10, 50, 100, 500])(
    'schedules, batches, and DB-verifies %i events reliably',
    async (count) => {
      const uid = `usr-scale-${count}`;
      await dbModule.db.insert(schemaModule.users).values({
        id: uid,
        name: `Scale ${count}`,
        email: `scale-${count}@test.local`,
        passwordHash: 'h',
        initials: 'SC',
        role: 'user',
        createdAt: new Date().toISOString(),
      });

      const structuredEvents = Array.from({ length: count }, (_, idx) => {
        const dayOffset = Math.floor(idx / 5);
        const slotHour = (idx % 5) * 2 + 6;
        const base = new Date(Date.UTC(2027, 2, 1 + dayOffset, slotHour, 0, 0));
        const end = new Date(base.getTime() + 60 * 60 * 1000);
        return {
          title: `Scale Event #${idx + 1}`,
          startTime: base.toISOString(),
          endTime: end.toISOString(),
        };
      });

      const progressEvents: AiBulkProgressDTO[] = [];
      const startedAt = performance.now();
      const res = await bulkModule.createAndExecuteBulkSchedulePlan({
        userId: uid,
        structuredEvents,
        timezone: 'Asia/Kolkata',
        batchSize: 20,
        retryBaseDelayMs: 0,
        onProgress: (p) => progressEvents.push(p),
      });
      const elapsedMs = Math.round(performance.now() - startedAt);
      console.log(`[BENCHMARK] ${count} events scheduled & DB-verified in ${elapsedMs}ms`);

      expect(res.plan.status).toBe('completed');
      expect(res.plan.totalEvents).toBe(count);
      expect(res.plan.completedCount).toBe(count);
      expect(res.verifiedCount).toBe(count);
      expect(progressEvents[progressEvents.length - 1].completedCount).toBe(count);

      const dbRows = await dbModule.db
        .select()
        .from(schemaModule.events)
        .where(eq(schemaModule.events.userId, uid));
      expect(dbRows).toHaveLength(count);
    },
  );

  it('prevents duplicates via idempotency keys on repeated runs', async () => {
    const text = generateScheduleText(10, 2027, 'April');
    const first = await bulkModule.createAndExecuteBulkSchedulePlan({
      userId: testUser.id,
      naturalLanguageText: text,
      timezone: 'Asia/Kolkata',
      batchSize: 5,
      retryBaseDelayMs: 0,
    });
    expect(first.plan.completedCount).toBe(10);
    expect(first.skippedDuplicates).toBe(0);

    const second = await bulkModule.createAndExecuteBulkSchedulePlan({
      userId: testUser.id,
      naturalLanguageText: text,
      timezone: 'Asia/Kolkata',
      batchSize: 5,
      retryBaseDelayMs: 0,
    });
    expect(second.plan.completedCount).toBe(10);
    expect(second.skippedDuplicates).toBe(10);
  });

  it('retries transient failures, isolates partial batch failures, and supports independent retry + bulk undo', async () => {
    const uid = 'usr-partial-retry';
    await dbModule.db.insert(schemaModule.users).values({
      id: uid,
      name: 'Retry User',
      email: 'retry@test.local',
      passwordHash: 'h',
      initials: 'RU',
      role: 'user',
      createdAt: new Date().toISOString(),
    });
    await dbModule.db.insert(schemaModule.calendars).values({
      id: 'cal-unrelated',
      userId: uid,
      name: 'Personal',
      color: '#64748b',
      type: 'personal',
      isVisible: true,
      createdAt: new Date().toISOString(),
    });
    await dbModule.db.insert(schemaModule.events).values({
      id: 'evt-unrelated-keep',
      userId: uid,
      calendarId: 'cal-unrelated',
      title: 'Unrelated Existing Event',
      description: 'Must survive bulk undo',
      startTime: '2027-05-01T10:00:00.000Z',
      endTime: '2027-05-01T11:00:00.000Z',
      allDay: false,
      status: 'scheduled',
      sourceModule: 'calendar',
      metadataJson: '{}',
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    });

    const structuredEvents = Array.from({ length: 6 }, (_, i) => ({
      title: `Batch Item ${i + 1}`,
      startTime: `2027-05-02T0${i + 1}:00:00.000Z`,
      endTime: `2027-05-02T0${i + 2}:00:00.000Z`,
    }));

    const transientAttempts = new Map<string, number>();
    const initialRes = await bulkModule.createAndExecuteBulkSchedulePlan({
      userId: uid,
      structuredEvents,
      timezone: 'UTC',
      batchSize: 3,
      retryBaseDelayMs: 1,
      insertEventFn: async (row, item) => {
        const count = (transientAttempts.get(item.id) || 0) + 1;
        transientAttempts.set(item.id, count);
        // Item 2 has 1 transient failure then succeeds on retry
        if (item.title === 'Batch Item 2' && count === 1) {
          throw new Error('429 Rate Limit');
        }
        // Item 5 fails all 3 attempts initially
        if (item.title === 'Batch Item 5') {
          throw new Error('Simulated network interruption');
        }
        await dbModule.db.insert(schemaModule.events).values(row);
      },
    });

    expect(initialRes.plan.status).toBe('partial');
    expect(initialRes.plan.completedCount).toBe(5);
    expect(initialRes.plan.failedCount).toBe(1);

    // Retry only failed events
    const retryRes = await bulkModule.executeBulkPlanBatches({
      planId: initialRes.plan.id,
      userId: uid,
      retryBaseDelayMs: 1,
    });
    expect(retryRes.plan.status).toBe('completed');
    expect(retryRes.plan.completedCount).toBe(6);
    expect(retryRes.plan.failedCount).toBe(0);

    // Bulk undo deletes only the 6 plan events and preserves unrelated event
    const undoRes = await bulkModule.undoBulkSchedulePlan(initialRes.plan.id, uid);
    expect(undoRes.deletedCount).toBe(6);
    expect(undoRes.plan.undone).toBe(true);

    const remaining = await dbModule.db
      .select()
      .from(schemaModule.events)
      .where(eq(schemaModule.events.userId, uid));
    expect(remaining.map((r) => r.id)).toEqual(['evt-unrelated-keep']);
  });

  it('supports cancellation mid-execution while preserving already-created batches', async () => {
    const uid = 'usr-cancel-test';
    await dbModule.db.insert(schemaModule.users).values({
      id: uid,
      name: 'Cancel User',
      email: 'cancel@test.local',
      passwordHash: 'h',
      initials: 'CU',
      role: 'user',
      createdAt: new Date().toISOString(),
    });

    const controller = new AbortController();
    const structuredEvents = Array.from({ length: 10 }, (_, i) => ({
      title: `Cancel Event ${i + 1}`,
      startTime: `2027-06-01T${String(i + 8).padStart(2, '0')}:00:00.000Z`,
      endTime: `2027-06-01T${String(i + 9).padStart(2, '0')}:00:00.000Z`,
    }));

    const res = await bulkModule.createAndExecuteBulkSchedulePlan({
      userId: uid,
      structuredEvents,
      timezone: 'UTC',
      batchSize: 4,
      signal: controller.signal,
      retryBaseDelayMs: 0,
      onProgress: (p) => {
        if (p.completedCount >= 4) {
          controller.abort();
        }
      },
    });

    expect(res.plan.status).toBe('cancelled');
    expect(res.plan.completedCount).toBe(4);
    expect(res.plan.pendingCount).toBe(6);

    // Recover interrupted/cancelled execution by resuming pending items
    const resumed = await bulkModule.executeBulkPlanBatches({
      planId: res.plan.id,
      userId: uid,
      retryBaseDelayMs: 0,
    });
    expect(resumed.plan.status).toBe('completed');
    expect(resumed.plan.completedCount).toBe(10);
  });

  it('recovers from chunk extraction rate limits / truncation retries', async () => {
    let calls = 0;
    const { candidates } = await bulkModule.extractScheduleEvents({
      naturalLanguageText: Array.from({ length: 40 }, (_, i) => `Study block ${i + 1} tomorrow`).join('\n'),
      timezone: 'Asia/Kolkata',
      userId: testUser.id,
      chunkExtractFn: async (chunk) => {
        calls += 1;
        if (calls === 1) {
          throw new Error('429 Too Many Requests / truncated output');
        }
        const lineCount = chunk.split('\n').filter(Boolean).length;
        return Array.from({ length: Math.min(2, lineCount) }, (_, idx) => ({
          title: `Extracted ${calls}-${idx}`,
          startTime: `2027-07-0${calls}T0${idx + 1}:00:00.000Z`,
          endTime: `2027-07-0${calls}T0${idx + 2}:00:00.000Z`,
          calendarId: 'cal-exam',
          sourceModule: 'exam_planner' as const,
          generatedBy: 'gemini' as const,
        }));
      },
    });

    expect(calls).toBeGreaterThanOrEqual(3);
    expect(candidates.length).toBeGreaterThanOrEqual(2);
  });

  it('streams SSE bulk_progress events end-to-end through orchestrator', async () => {
    const schedule50 = generateScheduleText(50, 2027, 'August');
    let round = 0;
    const mockProvider: AiProvider = {
      async generateTurn(): Promise<AiProviderResponse> {
        round += 1;
        if (round === 1) {
          return {
            text: '',
            functionCalls: [
              {
                name: 'create_calendar_events',
                args: { naturalLanguageText: schedule50, batchSize: 15 },
              },
            ],
          };
        }
        return {
          text: 'All 50 study sessions have been created and verified.',
          functionCalls: [],
        };
      },
    };

    const streamedProgress: AiBulkProgressDTO[] = [];
    const turn = await orchestratorModule.runAssistantTurn({
      user: testUser,
      message: schedule50,
      context: { activeModule: 'calendar', timezone: 'Asia/Kolkata' },
      providerOverride: mockProvider,
      onEvent: (ev) => {
        if (ev.type === 'bulk_progress') {
          streamedProgress.push(ev.progress);
        }
      },
    });

    expect(turn.mutatedModules).toContain('calendar');
    expect(streamedProgress.length).toBeGreaterThanOrEqual(4);
    expect(streamedProgress[streamedProgress.length - 1].completedCount).toBe(50);
    expect(turn.message.cards?.some((c) => c.type === 'bulk_schedule')).toBe(true);
  });

  it('enforces DB-level idempotency unique index while allowing empty-key manual events', async () => {
    const uid = 'usr-db-idemp';
    await dbModule.db.insert(schemaModule.users).values({
      id: uid,
      name: 'Idemp User',
      email: 'idemp@test.local',
      passwordHash: 'h',
      initials: 'IU',
      role: 'user',
      createdAt: new Date().toISOString(),
    });
    await dbModule.db.insert(schemaModule.calendars).values({
      id: 'cal-db-idemp',
      userId: uid,
      name: 'Personal',
      color: '#64748b',
      type: 'personal',
      isVisible: true,
      createdAt: new Date().toISOString(),
    });

    // Multiple manual events with empty idempotencyKey must succeed
    await dbModule.db.insert(schemaModule.events).values({
      id: 'evt-manual-1',
      userId: uid,
      calendarId: 'cal-db-idemp',
      title: 'Manual 1',
      startTime: '2027-09-01T10:00:00.000Z',
      endTime: '2027-09-01T11:00:00.000Z',
      allDay: false,
      status: 'scheduled',
      sourceModule: 'calendar',
      idempotencyKey: '',
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    });
    await dbModule.db.insert(schemaModule.events).values({
      id: 'evt-manual-2',
      userId: uid,
      calendarId: 'cal-db-idemp',
      title: 'Manual 2',
      startTime: '2027-09-01T11:00:00.000Z',
      endTime: '2027-09-01T12:00:00.000Z',
      allDay: false,
      status: 'scheduled',
      sourceModule: 'calendar',
      idempotencyKey: '',
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    });

    // Duplicate non-empty idempotencyKey for same user must fail at DB level
    await dbModule.db.insert(schemaModule.events).values({
      id: 'evt-idemp-1',
      userId: uid,
      calendarId: 'cal-db-idemp',
      title: 'Bulk 1',
      startTime: '2027-09-02T10:00:00.000Z',
      endTime: '2027-09-02T11:00:00.000Z',
      allDay: false,
      status: 'scheduled',
      sourceModule: 'calendar',
      idempotencyKey: 'same-key-123',
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    });

    await expect(
      dbModule.db.insert(schemaModule.events).values({
        id: 'evt-idemp-2',
        userId: uid,
        calendarId: 'cal-db-idemp',
        title: 'Bulk 1',
        startTime: '2027-09-02T10:00:00.000Z',
        endTime: '2027-09-02T11:00:00.000Z',
        allDay: false,
        status: 'scheduled',
        sourceModule: 'calendar',
        idempotencyKey: 'same-key-123',
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      }),
    ).rejects.toThrow();
  });

  it('recovers interrupted running plans on server startup and completes them on resume', async () => {
    const uid = 'usr-startup-rec';
    await dbModule.db.insert(schemaModule.users).values({
      id: uid,
      name: 'Recovery User',
      email: 'rec@test.local',
      passwordHash: 'h',
      initials: 'RU',
      role: 'user',
      createdAt: new Date().toISOString(),
    });

    const planId = 'bplan-interrupted-1';
    const items = [
      {
        id: 'bitem-1',
        idempotencyKey: bulkModule.computeEventIdempotencyKey(uid, 'Rec 1', '2027-10-01T06:00:00.000Z', '2027-10-01T07:00:00.000Z'),
        title: 'Rec 1',
        startTime: '2027-10-01T06:00:00.000Z',
        endTime: '2027-10-01T07:00:00.000Z',
        timezone: 'UTC',
        sourceModule: 'calendar',
        status: 'processing',
        attempts: 1,
      },
      {
        id: 'bitem-2',
        idempotencyKey: bulkModule.computeEventIdempotencyKey(uid, 'Rec 2', '2027-10-01T08:00:00.000Z', '2027-10-01T09:00:00.000Z'),
        title: 'Rec 2',
        startTime: '2027-10-01T08:00:00.000Z',
        endTime: '2027-10-01T09:00:00.000Z',
        timezone: 'UTC',
        sourceModule: 'calendar',
        status: 'pending',
        attempts: 0,
      },
    ];

    await dbModule.db.insert(schemaModule.bulkSchedulePlans).values({
      id: planId,
      userId: uid,
      conversationId: '',
      status: 'running',
      batchSize: 15,
      totalEvents: 2,
      completedCount: 0,
      failedCount: 0,
      itemsJson: JSON.stringify(items),
      createdCalendarIdsJson: '[]',
      undone: false,
      error: '',
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    });

    // Simulate server restart
    await dbModule.initDatabase();

    const recovered = await bulkModule.getBulkSchedulePlan(planId, uid);
    expect(recovered?.status).toBe('pending');
    expect(recovered?.pendingCount).toBe(2);

    const resumed = await bulkModule.executeBulkPlanBatches({
      planId,
      userId: uid,
      retryBaseDelayMs: 0,
    });
    expect(resumed.plan.status).toBe('completed');
    expect(resumed.plan.completedCount).toBe(2);
  });

  it('flags extraction completeness warnings when time-slot hints exceed extracted count', async () => {
    const text = [
      '26 December 2026',
      '- 06:00 AM – 08:00 AM: OS Study',
      '- 09:00 AM – 11:00 AM: AI Study',
      'Also 12:00 PM - 02:00 PM without colon separator after time',
    ].join('\n');

    const { candidates, validationErrors } = await bulkModule.extractScheduleEvents({
      naturalLanguageText: text,
      timezone: 'Asia/Kolkata',
      userId: testUser.id,
      chunkExtractFn: async () => [],
    });
    expect(candidates).toHaveLength(2);
    expect(validationErrors.some((e) => e.includes('Heuristic note'))).toBe(true);
  });

  it('hybrid extraction passes only unresolved lines with date context to Gemini and avoids calls when complete', async () => {
    // 1. Pure structured schedule -> 0 Gemini calls even with config/color headers
    const pureStructured = [
      'Calendar configuration:',
      '- Time zone: Asia/Kolkata (IST)',
      '- Operating Systems: Blue',
      '26 December 2026 — Saturday',
      '- 06:00 AM – 08:00 AM: OS – CPU Scheduling',
      '- 10:00 PM – 12:00 AM: OS – Process Sync',
    ].join('\n');

    let geminiCalls = 0;
    const pureRes = await bulkModule.extractScheduleEvents({
      naturalLanguageText: pureStructured,
      timezone: 'Asia/Kolkata',
      userId: testUser.id,
      chunkExtractFn: async () => {
        geminiCalls += 1;
        return [];
      },
    });
    expect(geminiCalls).toBe(0);
    expect(pureRes.candidates).toHaveLength(2);

    // 2. Mixed structured + unstructured schedule -> only unresolved lines + date context sent to Gemini
    const mixed = [
      '26 December 2026 — Saturday',
      '- 06:00 AM – 08:00 AM: OS – CPU Scheduling',
      '- Also study DBMS from 3 PM to 5 PM',
      '31 December 2026 — Thursday',
      '- 10:30 PM – 1:00 AM: Compiler Design Midnight Session',
      '- Evening wrap-up after 8pm for 1 hour',
    ].join('\n');

    const receivedChunks: string[] = [];
    const mixedRes = await bulkModule.extractScheduleEvents({
      naturalLanguageText: mixed,
      timezone: 'Asia/Kolkata',
      userId: testUser.id,
      chunkExtractFn: async (chunk) => {
        receivedChunks.push(chunk);
        if (chunk.includes('26 December 2026')) {
          return [
            {
              title: 'DBMS Study',
              startTime: '2026-12-26T09:30:00.000Z',
              endTime: '2026-12-26T11:30:00.000Z',
              calendarId: 'cal-exam',
              sourceModule: 'exam_planner',
              generatedBy: 'gemini',
            },
            // Duplicate of deterministic 06:00-08:00 IST event -> must be deduplicated
            {
              title: 'OS – CPU Scheduling',
              startTime: '2026-12-26T00:30:00.000Z',
              endTime: '2026-12-26T02:30:00.000Z',
              calendarId: 'cal-exam',
              sourceModule: 'exam_planner',
              generatedBy: 'gemini',
            },
          ];
        }
        return [
          {
            title: 'Evening Wrap-Up',
            startTime: '2026-12-31T14:30:00.000Z',
            endTime: '2026-12-31T15:30:00.000Z',
            calendarId: 'cal-exam',
            sourceModule: 'exam_planner',
            generatedBy: 'gemini',
          },
        ];
      },
    });

    expect(receivedChunks).toHaveLength(2);
    expect(receivedChunks[0]).toContain('26 December 2026');
    expect(receivedChunks[0]).toContain('Also study DBMS from 3 PM to 5 PM');
    expect(receivedChunks[0]).not.toContain('OS – CPU Scheduling');
    expect(receivedChunks[1]).toContain('31 December 2026');
    expect(receivedChunks[1]).toContain('Evening wrap-up after 8pm for 1 hour');
    expect(receivedChunks[1]).not.toContain('Compiler Design Midnight Session');

    // 2 deterministic + 2 unique Gemini (duplicate OS skipped) = 4
    expect(mixedRes.candidates).toHaveLength(4);
    const midnightEvent = mixedRes.candidates.find((c) =>
      c.title.includes('Compiler Design Midnight Session'),
    );
    expect(midnightEvent?.startTime).toBe('2026-12-31T17:00:00.000Z');
    expect(midnightEvent?.endTime).toBe('2026-12-31T19:30:00.000Z');
  });

  it('rejects invalid calendar dates instead of silently rolling over', async () => {
    const invalidText = [
      '31 February 2026',
      '- 06:00 AM – 08:00 AM: Invalid Date Event',
      '2026-02-30',
      '- 09:00 AM – 10:00 AM: Also Invalid',
    ].join('\n');

    const res = await bulkModule.extractScheduleEvents({
      naturalLanguageText: invalidText,
      timezone: 'UTC',
      userId: testUser.id,
      chunkExtractFn: async () => [],
    });

    expect(res.candidates).toHaveLength(0);
    expect(res.validationErrors.some((e) => e.includes('31 February 2026'))).toBe(true);
    expect(res.validationErrors.some((e) => e.includes('2026-02-30'))).toBe(true);
  });

  it('enforces auth and strict user ownership on bulk-plan HTTP endpoints', async () => {
    const app = Fastify();
    await routesModule.assistantRoutes(app);

    const otherUser = {
      id: 'usr-bulk-other',
      name: 'Other User',
      email: 'other@test.local',
      passwordHash: 'h',
      initials: 'OU',
      role: 'user',
      createdAt: new Date().toISOString(),
    };
    await dbModule.db.insert(schemaModule.users).values(otherUser);
    await dbModule.db.insert(schemaModule.sessions).values({
      token: 'tok-bulk-other',
      userId: otherUser.id,
      expiresAt: new Date(Date.now() + 3600_000).toISOString(),
      createdAt: new Date().toISOString(),
    });
    await dbModule.db.insert(schemaModule.sessions).values({
      token: 'tok-bulk-owner',
      userId: testUser.id,
      expiresAt: new Date(Date.now() + 3600_000).toISOString(),
      createdAt: new Date().toISOString(),
    });

    const ownerPlans = await bulkModule.listUserBulkSchedulePlans(testUser.id);
    expect(ownerPlans.length).toBeGreaterThan(0);
    const targetPlanId = ownerPlans[0].id;

    // 1. Unauthenticated -> 401
    const unauth = await app.inject({ method: 'GET', url: `/api/assistant/bulk-plans/${targetPlanId}` });
    expect(unauth.statusCode).toBe(401);

    // 2. Cross-user GET / retry / undo -> 404
    const crossGet = await app.inject({
      method: 'GET',
      url: `/api/assistant/bulk-plans/${targetPlanId}`,
      headers: { authorization: 'Bearer tok-bulk-other' },
    });
    expect(crossGet.statusCode).toBe(404);

    const crossRetry = await app.inject({
      method: 'POST',
      url: `/api/assistant/bulk-plans/${targetPlanId}/retry`,
      headers: { authorization: 'Bearer tok-bulk-other' },
    });
    expect(crossRetry.statusCode).toBe(404);

    const crossUndo = await app.inject({
      method: 'POST',
      url: `/api/assistant/bulk-plans/${targetPlanId}/undo`,
      headers: { authorization: 'Bearer tok-bulk-other' },
    });
    expect(crossUndo.statusCode).toBe(404);

    // 3. Owner GET -> 200
    const ownerGet = await app.inject({
      method: 'GET',
      url: `/api/assistant/bulk-plans/${targetPlanId}`,
      headers: { authorization: 'Bearer tok-bulk-owner' },
    });
    expect(ownerGet.statusCode).toBe(200);

    await app.close();
  });
});
