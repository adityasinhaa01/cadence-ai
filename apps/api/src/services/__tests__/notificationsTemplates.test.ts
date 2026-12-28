import { describe, expect, it } from 'vitest';
import { renderNotificationMessage } from '../notifications/templates.js';
import { getVerificationGraceStatus } from '../auth.js';

describe('Playful Hinglish Notification Templates', () => {
  it('renders natural Roman-script Hinglish while preserving key context', () => {
    const leetcode = renderNotificationMessage('leetcode', 'hinglish', {
      count: 0,
      target: 2,
      streak: 5,
      variantSeed: 0,
    });
    expect(leetcode.title.length).toBeGreaterThan(0);
    expect(leetcode.body).toContain('0/2');
    expect(leetcode.body).toContain('5-day');

    const exam = renderNotificationMessage('exams', 'hinglish', {
      examName: 'Operating Systems',
      daysLeft: 3,
      variantSeed: 0,
    });
    expect(exam.title).toContain('Operating Systems');
    expect(exam.body).toContain('3d away');

    const cal = renderNotificationMessage('calendar', 'hinglish', {
      title: 'Mock Interview',
      timeLabel: '5:00 PM',
      variantSeed: 0,
    });
    expect(cal.title).toContain('Mock Interview');
    expect(cal.title).toContain('5:00 PM');

    const crm = renderNotificationMessage('crm', 'hinglish', {
      company: 'Stripe',
      title: 'OA Deadline',
      timeLabel: 'Tonight',
      variantSeed: 0,
    });
    expect(crm.title).toContain('Stripe');
    expect(crm.body).toContain('OA Deadline');
  });

  it('cycles through distinct variants per category', () => {
    const v0 = renderNotificationMessage('tasks', 'hinglish', {
      count: 3,
      title: 'Revise OS',
      variantSeed: 0,
    });
    const v1 = renderNotificationMessage('tasks', 'hinglish', {
      count: 3,
      title: 'Revise OS',
      variantSeed: 1,
    });
    expect(v0.title).not.toBe(v1.title);
  });
});

describe('Verification Grace Period', () => {
  it('is inactive by default when AUTH_VERIFICATION_GRACE_START is unset', () => {
    delete process.env.AUTH_VERIFICATION_GRACE_START;
    const status = getVerificationGraceStatus();
    expect(status.active).toBe(false);
    expect(status.expired).toBe(false);
  });

  it('tracks active window and expiration accurately', () => {
    const start = new Date('2027-01-01T00:00:00.000Z');
    process.env.AUTH_VERIFICATION_GRACE_START = start.toISOString();
    process.env.AUTH_VERIFICATION_GRACE_DAYS = '7';

    const day2 = getVerificationGraceStatus(start.getTime() + 2 * 24 * 60 * 60 * 1000);
    expect(day2.active).toBe(true);
    expect(day2.expired).toBe(false);
    expect(day2.daysRemaining).toBe(5);

    const day8 = getVerificationGraceStatus(start.getTime() + 8 * 24 * 60 * 60 * 1000);
    expect(day8.active).toBe(true);
    expect(day8.expired).toBe(true);
    expect(day8.daysRemaining).toBe(0);

    delete process.env.AUTH_VERIFICATION_GRACE_START;
  });
});
