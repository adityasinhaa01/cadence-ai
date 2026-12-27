import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import {
  Button,
  Checkbox,
  DatePicker,
  DateRangePicker,
  DateTimePicker,
  IconButton,
  Input,
  Radio,
  SegmentedControl,
  Select,
  Switch,
  TimePicker,
} from '../ui';
import { EventModal } from '../EventModal';
import { JobScraperView } from '../JobScraperView';

describe('Mobile UI Design System & Native Control Replacement', () => {
  it('renders all shared primitives with accessible roles and zero native select/date/time elements', () => {
    const html = renderToStaticMarkup(
      <div>
        <Button variant="primary">Save</Button>
        <IconButton label="Add">
          <span>+</span>
        </IconButton>
        <Input placeholder="Search" />
        <Checkbox checked={true} onChange={() => {}} label="Smart scroll" />
        <Radio checked={true} onChange={() => {}} label="Option A" />
        <Switch checked={false} onChange={() => {}} label="Toggle" />
        <SegmentedControl
          value="day"
          options={[
            { value: 'day', label: 'Day' },
            { value: 'week', label: 'Week' },
          ]}
          onChange={() => {}}
        />
        <Select
          label="Stage"
          value="saved"
          onChange={() => {}}
          options={[{ value: 'saved', label: 'Saved' }]}
        />
        <DatePicker value="2027-01-06" onChange={() => {}} label="Start Date" />
        <TimePicker value="09:30" onChange={() => {}} label="Start Time" />
        <DateRangePicker
          startDate="2027-01-01"
          endDate="2027-01-07"
          onChange={() => {}}
        />
        <DateTimePicker value="2027-01-06T15:00" onChange={() => {}} label="Event Start" />
      </div>,
    );

    expect(html).not.toContain('<select');
    expect(html).not.toContain('type="date"');
    expect(html).not.toContain('type="time"');
    expect(html).not.toContain('type="datetime-local"');
    expect(html).toContain('role="checkbox"');
    expect(html).toContain('role="radio"');
    expect(html).toContain('role="switch"');
    expect(html).toContain('aria-haspopup="listbox"');
    expect(html).toContain('min-h-[44px]');
    expect(html).toContain('min-w-[48px]');
  });

  it('EventModal uses custom DateTimePicker and Select without native pickers', () => {
    const html = renderToStaticMarkup(
      <EventModal
        calendars={[
          {
            id: 'cal-1',
            name: 'Exam Study',
            color: '#2563eb',
            type: 'exam',
            isVisible: true,
            createdAt: '2026-12-27T00:00:00.000Z',
          },
        ]}
        onClose={() => {}}
        onSave={async () => {}}
      />,
    );

    expect(html).not.toContain('<select');
    expect(html).not.toContain('type="datetime-local"');
    expect(html).toContain('Exam Study');
  });

  it('JobScraperView toolbar wraps cleanly without native select elements', () => {
    const html = renderToStaticMarkup(
      <JobScraperView
        jobs={[]}
        resumeSkills="TypeScript, React"
        onRefreshAll={async () => {}}
      />,
    );

    expect(html).not.toContain('<select');
    expect(html).toContain('flex-wrap');
    expect(html).toContain('Scrape Fresh Roles');
  });
});
