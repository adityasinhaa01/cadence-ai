import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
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
      const res = await bulkModule.createAndExecuteBulkSchedulePlan({
        userId: uid,
        structuredEvents,
        timezone: 'Asia/Kolkata',
        batchSize: 20,
        retryBaseDelayMs: 0,
        onProgress: (p) => progressEvents.push(p),
      });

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
});
