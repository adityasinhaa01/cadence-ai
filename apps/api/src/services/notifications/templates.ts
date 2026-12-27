import type {
  NotificationCategory,
  NotificationChannelId,
  NotificationTone,
} from '@cadence/shared';

export interface NotificationTemplateContext {
  count?: number;
  streak?: number;
  target?: number;
  title?: string;
  timeLabel?: string;
  examName?: string;
  company?: string;
  daysLeft?: number;
  variantSeed?: number;
}

export interface RenderedNotification {
  title: string;
  body: string;
  channelId: NotificationChannelId;
}

export function categoryToChannelId(category: NotificationCategory): NotificationChannelId {
  switch (category) {
    case 'calendar':
      return 'calendar';
    case 'tasks':
      return 'tasks';
    case 'leetcode':
    case 'github':
    case 'habits':
      return 'coding';
    case 'exams':
      return 'exams';
    case 'crm':
    case 'jobs':
      return 'jobs';
    case 'achievements':
      return 'achievements';
    default:
      return 'system';
  }
}

export function renderNotificationMessage(
  category: NotificationCategory,
  tone: NotificationTone,
  ctx: NotificationTemplateContext = {}
): RenderedNotification {
  const channelId = categoryToChannelId(category);
  const seed = Math.abs(ctx.variantSeed ?? Math.floor(Date.now() / 60_000));
  const pick = <T,>(arr: T[]): T => arr[seed % arr.length];

  const count = ctx.count ?? 1;
  const streak = ctx.streak ?? 0;
  const target = ctx.target ?? 1;
  const title = ctx.title || 'Scheduled item';
  const timeLabel = ctx.timeLabel || 'soon';
  const examName = ctx.examName || 'your upcoming exam';
  const company = ctx.company || 'a saved company';

  if (category === 'leetcode') {
    if (tone === 'professional') {
      return {
        channelId,
        title: streak > 0 ? `LeetCode Reminder (${streak}d streak)` : 'Daily LeetCode Goal Pending',
        body: `You have solved ${count}/${target} problems today. Complete your target before midnight.`,
      };
    }
    if (tone === 'friendly') {
      return {
        channelId,
        title: streak > 0 ? `Keep your ${streak}-day LeetCode streak going!` : 'Quick LeetCode check-in',
        body: `Just ${Math.max(1, target - count)} problem(s) left to hit today's goal. You've got this.`,
      };
    }
    return {
      channelId,
      title: pick([
        streak > 0 ? `Your ${streak}d LeetCode streak is sweating` : 'LeetCode is waiting',
        'One problem stands between you and glory',
        "The algorithm won't solve itself, unfortunately",
      ]),
      body: `Goal: ${count}/${target} solved today.${streak > 0 ? ` Protect that ${streak}-day streak.` : ''}`,
    };
  }

  if (category === 'github') {
    if (tone === 'professional') {
      return {
        channelId,
        title: streak > 0 ? `GitHub Activity (${streak}d streak)` : 'Daily GitHub Goal Pending',
        body: `${count}/${target} contributions recorded today. Push your planned work to keep your goal on track.`,
      };
    }
    if (tone === 'friendly') {
      return {
        channelId,
        title: 'Time for a small GitHub contribution',
        body: `You are at ${count}/${target} contributions today${streak > 0 ? ` (${streak}d streak)` : ''}. Even a small commit counts!`,
      };
    }
    return {
      channelId,
      title: pick([
        'GitHub is looking a little lonely',
        'Your contribution graph misses you',
        'Ship something small. Future you will approve.',
      ]),
      body: `${count}/${target} contributions today.${streak > 0 ? ` Keep the ${streak}d green streak alive.` : ''}`,
    };
  }

  if (category === 'tasks') {
    if (tone === 'professional') {
      return {
        channelId,
        title: `${count} Pending Task${count === 1 ? '' : 's'}`,
        body: count > 0 ? `Next up: ${title}. Review your task list to stay on schedule.` : 'All tasks completed.',
      };
    }
    if (tone === 'friendly') {
      return {
        channelId,
        title: `You have ${count} task${count === 1 ? '' : 's'} left today`,
        body: `Up next: ${title}. Knocking out one now will feel great.`,
      };
    }
    return {
      channelId,
      title: pick([
        "Plot twist: the tasks won't do themselves",
        `${count} task${count === 1 ? '' : 's'} left. Main character moment?`,
        'Your to-do list is requesting attention',
      ]),
      body: `Top item: ${title}.`,
    };
  }

  if (category === 'calendar') {
    if (tone === 'professional') {
      return {
        channelId,
        title: `Upcoming: ${title}`,
        body: `Scheduled at ${timeLabel}.`,
      };
    }
    if (tone === 'friendly') {
      return {
        channelId,
        title: `Heads up: ${title} starts at ${timeLabel}`,
        body: 'Tap to view your schedule details.',
      };
    }
    return {
      channelId,
      title: pick([
        `Up next at ${timeLabel}: ${title}`,
        `Calendar ping: ${title}`,
        `Time check — ${title} starts ${timeLabel}`,
      ]),
      body: `Tap to jump straight into your ${timeLabel} block.`,
    };
  }

  if (category === 'exams') {
    const daysText = typeof ctx.daysLeft === 'number' ? `${ctx.daysLeft}d away` : 'coming up';
    if (tone === 'professional') {
      return {
        channelId,
        title: `Exam Reminder: ${examName}`,
        body: `${examName} is ${daysText}. Review your remaining syllabus topics.`,
      };
    }
    if (tone === 'friendly') {
      return {
        channelId,
        title: `${examName} is ${daysText}`,
        body: 'A focused revision session today will make tomorrow much easier.',
      };
    }
    return {
      channelId,
      title: pick([
        `Academic boss battle approaching: ${examName}`,
        'Revision time. Your future CGPA is watching.',
        `${examName} called. It says start revising.`,
      ]),
      body: `${examName} is ${daysText}. Open Exam Planner to review your plan.`,
    };
  }

  if (category === 'jobs') {
    if (tone === 'professional') {
      return {
        channelId,
        title: `${count} New High-Match Job${count === 1 ? '' : 's'}`,
        body: 'Your latest resume-driven job scan found new relevant openings.',
      };
    }
    if (tone === 'friendly') {
      return {
        channelId,
        title: `${count} fresh role${count === 1 ? '' : 's'} match your resume`,
        body: 'Take a look when you have a minute and save your favorites to CRM.',
      };
    }
    return {
      channelId,
      title: pick([
        `Fresh opportunities just dropped (${count})`,
        `Your resume has ${count} new admirer${count === 1 ? '' : 's'}`,
        `${count} new role${count === 1 ? '' : 's'} entered the chat`,
      ]),
      body: 'Grouped from your latest resume scan — tap to inspect matches.',
    };
  }

  if (category === 'crm') {
    return {
      channelId,
      title: tone === 'witty' ? `Application check-in: ${company}` : `CRM Deadline: ${company}`,
      body: `${title} (${timeLabel}). Open Internship CRM to prepare.`,
    };
  }

  if (category === 'achievements') {
    if (tone === 'professional') {
      return {
        channelId,
        title: 'Daily Goal Completed',
        body: title || 'You met your daily target.',
      };
    }
    return {
      channelId,
      title: pick([
        'Look at you being productive!',
        'Consistency looks good on you.',
        'Another goal crushed. Nicely done.',
      ]),
      body: title || 'Daily target verified!',
    };
  }

  if (category === 'habits') {
    return {
      channelId,
      title: tone === 'witty' ? `Habit check: ${title}` : `Habit Reminder: ${title}`,
      body: `Target ${count}/${target} today.`,
    };
  }

  return {
    channelId: 'system',
    title: title || 'Cadence Update',
    body: ctx.timeLabel || 'You have a new notification in Cadence.',
  };
}
