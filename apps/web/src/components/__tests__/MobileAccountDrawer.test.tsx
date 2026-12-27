import { describe, expect, it, vi } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { MobileAccountDrawer } from '../MobileAccountDrawer';

const baseSettings = {
  theme: 'dark' as const,
  accentColor: 'emerald' as const,
  userName: 'Aditya Sinha',
  userInitials: 'AS',
  geminiApiKey: '',
  geminiModel: 'gemini-2.5-flash',
  leetcodeUsername: 'adityasinhaa01',
  githubUsername: 'adityasinhaa01',
  habitWarningTime: '22:00',
  resumeSkills: '',
  firecrawlApiKey: '',
  firecrawlUrls: '',
};

const baseUser = {
  id: 'usr-1',
  name: 'Aditya Sinha',
  email: 'aditya.verylongemail@example.edu.in',
  initials: 'AS',
  role: 'user' as const,
  createdAt: '2026-01-01T00:00:00.000Z',
};

describe('MobileAccountDrawer', () => {
  it('renders profile, coding, productivity, and schedule without redundant module nav for regular users', () => {
    const now = new Date();
    const later = new Date(now.getTime() + 60 * 60 * 1000);
    const yesterday = new Date(now.getTime() - 48 * 60 * 60 * 1000);

    const html = renderToStaticMarkup(
      <MobileAccountDrawer
        open={true}
        onClose={vi.fn()}
        currentUser={baseUser}
        settings={baseSettings}
        apiConnected={true}
        appVersion="0.1.4"
        habits={[
          {
            id: 'h-lc',
            name: 'LeetCode Daily',
            type: 'leetcode',
            targetCount: 2,
            currentCount: 1,
            streak: 5,
            goalTotalQuestions: 150,
            goalDays: 60,
            goalSolvedTotal: 62,
            lastVerifiedDate: '2026-12-27',
            lastStatus: 'pending',
            lastDetails: '',
            warningTime: '22:00',
            alarmEnabled: true,
            updatedAt: now.toISOString(),
          },
          {
            id: 'h-gh',
            name: 'GitHub Daily',
            type: 'github',
            targetCount: 1,
            currentCount: 3,
            streak: 7,
            goalTotalQuestions: 0,
            goalDays: 0,
            goalSolvedTotal: 0,
            lastVerifiedDate: '2026-12-27',
            lastStatus: 'met',
            lastDetails: '',
            warningTime: '22:00',
            alarmEnabled: true,
            updatedAt: now.toISOString(),
          },
        ]}
        events={[
          {
            id: 'e-1',
            title: 'OS Revision',
            description: '',
            calendarId: 'cal-1',
            status: 'completed',
            allDay: false,
            sourceModule: 'calendar',
            metadataJson: '{}',
            startTime: now.toISOString(),
            endTime: later.toISOString(),
            createdAt: now.toISOString(),
            updatedAt: now.toISOString(),
          },
          {
            id: 'e-2',
            title: 'Compiler Design PYQs',
            description: '',
            calendarId: 'cal-1',
            status: 'scheduled',
            allDay: false,
            sourceModule: 'calendar',
            metadataJson: '{}',
            startTime: later.toISOString(),
            endTime: new Date(later.getTime() + 30 * 60 * 1000).toISOString(),
            createdAt: now.toISOString(),
            updatedAt: now.toISOString(),
          },
          {
            id: 'e-overdue',
            title: 'Old Task',
            description: '',
            calendarId: 'cal-1',
            status: 'scheduled',
            allDay: false,
            sourceModule: 'calendar',
            metadataJson: '{}',
            startTime: yesterday.toISOString(),
            endTime: yesterday.toISOString(),
            createdAt: yesterday.toISOString(),
            updatedAt: yesterday.toISOString(),
          },
        ]}
        examPlans={[]}
        isAdmin={false}
        onOpenModule={vi.fn()}
        onOpenSettings={vi.fn()}
        onOpenDonate={vi.fn()}
        onOpenContact={vi.fn()}
        onSignOut={vi.fn()}
      />
    );

    expect(html).toContain('Aditya Sinha');
    expect(html).toContain('aditya.verylongemail@example.edu.in');
    expect(html).toContain('50%');
    expect(html).toContain('1/2');
    expect(html).toContain('Compiler Design PYQs');
    expect(html).toContain('Cadence v0.1.4');
    expect(html).not.toContain('Admin Console');
    expect(html).not.toContain('Job Scraper');
    expect(html).not.toContain('Internship CRM');
    expect(html).not.toContain('Market Intel');
  });

  it('renders Admin Console exclusively when isAdmin is true', () => {
    const html = renderToStaticMarkup(
      <MobileAccountDrawer
        open={true}
        onClose={vi.fn()}
        currentUser={{ ...baseUser, role: 'admin' }}
        settings={baseSettings}
        apiConnected={true}
        appVersion="0.1.4"
        habits={[]}
        events={[]}
        examPlans={[]}
        isAdmin={true}
        onOpenModule={vi.fn()}
        onOpenSettings={vi.fn()}
        onOpenDonate={vi.fn()}
        onOpenContact={vi.fn()}
        onSignOut={vi.fn()}
      />
    );

    expect(html).toContain('Admin Console');
  });
});
