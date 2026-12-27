import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import type { AiActionCardDTO, BulkSchedulePlanDTO } from '@cadence/shared';
import { AiActionCards } from '../AiActionCards';

describe('AiActionCards bulk_schedule rendering', () => {
  const sampleCard: AiActionCardDTO = {
    id: 'card-bulk-1',
    type: 'bulk_schedule',
    title: 'Scheduled 40 Events',
    subtitle: '3 batch(es) · Verified in DB',
    items: [
      {
        planId: 'bplan-7f199537',
        status: 'completed',
        requestedCount: 40,
        totalEvents: 40,
        createdCount: 40,
        completedCount: 40,
        failedCount: 0,
        skippedDuplicates: 0,
        undone: false,
      },
    ],
    action: { label: 'Open Calendar', module: 'calendar' },
  };

  it('renders Requested, Created, Duplicates, Failed counts, status badge, and Undo Bulk Schedule button', () => {
    const html = renderToStaticMarkup(
      <AiActionCards
        cards={[sampleCard]}
        onNavigateModule={() => {}}
        onRefreshModules={() => {}}
        onUpdateConfirmation={() => {}}
      />,
    );

    expect(html).toContain('Plan: bplan-7f199537');
    expect(html).toContain('completed');
    expect(html).toContain('Requested: 40');
    expect(html).toContain('Created: 40');
    expect(html).toContain('Duplicates: 0');
    expect(html).toContain('Failed: 0');
    expect(html).toContain('Undo Bulk Schedule');
    expect(html).not.toContain('Retry Failed');
  });

  it('renders Retry Failed when failedCount > 0 and reflects live bulkPlansById undone state after reload', () => {
    const partialCard: AiActionCardDTO = {
      ...sampleCard,
      items: [
        {
          planId: 'bplan-partial-1',
          status: 'partial',
          requestedCount: 10,
          totalEvents: 10,
          createdCount: 8,
          completedCount: 8,
          failedCount: 2,
          skippedDuplicates: 1,
          undone: false,
        },
      ],
    };

    const partialHtml = renderToStaticMarkup(
      <AiActionCards
        cards={[partialCard]}
        onNavigateModule={() => {}}
        onRefreshModules={() => {}}
        onUpdateConfirmation={() => {}}
      />,
    );

    expect(partialHtml).toContain('partial');
    expect(partialHtml).toContain('Failed: 2');
    expect(partialHtml).toContain('Retry Failed');
    expect(partialHtml).toContain('Undo Bulk Schedule');

    const liveUndonePlan: BulkSchedulePlanDTO = {
      id: 'bplan-partial-1',
      status: 'partial',
      totalEvents: 10,
      completedCount: 8,
      failedCount: 2,
      pendingCount: 0,
      currentBatch: 1,
      totalBatches: 1,
      batchSize: 15,
      createdEventIds: [],
      createdCalendarIds: [],
      undone: true,
      createdAt: '2026-12-27T00:00:00.000Z',
      updatedAt: '2026-12-27T00:01:00.000Z',
    };

    const reloadedHtml = renderToStaticMarkup(
      <AiActionCards
        cards={[partialCard]}
        bulkPlansById={{ 'bplan-partial-1': liveUndonePlan }}
        onNavigateModule={() => {}}
        onRefreshModules={() => {}}
        onUpdateConfirmation={() => {}}
      />,
    );

    expect(reloadedHtml).toContain('undone');
    expect(reloadedHtml).not.toContain('Undo Bulk Schedule');
    expect(reloadedHtml).not.toContain('Retry Failed');
  });
});
