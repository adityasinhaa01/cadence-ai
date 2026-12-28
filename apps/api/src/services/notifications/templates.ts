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
    if (tone === 'hinglish') {
      return {
        channelId,
        title: pick([
          streak > 0 ? `Arre, ${streak}d LeetCode streak bachani hai! 🔥` : 'Ek LeetCode problem ho jaaye? 💻',
          'Algorithm khud solve nahi hoga dost 😄',
          'Bas ek AC aur, phir mast chill karna!',
        ]),
        body: `Aaj ka score: ${count}/${target} solved.${streak > 0 ? ` ${streak}-day streak tootne mat do!` : ' Thoda momentum banao.'}`,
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
    if (tone === 'hinglish') {
      return {
        channelId,
        title: pick([
          'Green square bula raha hai! 🟩',
          'Chhota sa commit hi push kar do yaar',
          'GitHub graph thoda akela lag raha hai 👀',
        ]),
        body: `Aaj ${count}/${target} contribution${count === 1 ? '' : 's'} hue hain.${streak > 0 ? ` ${streak}d streak zinda rakho!` : ''}`,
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
    if (tone === 'hinglish') {
      return {
        channelId,
        title: pick([
          `Bhai, ${count} task abhi baaki ${count === 1 ? 'hai' : 'hain'}! 📝`,
          'Chalo ek task niptate hain — easy win!',
          'To-do list yaad dila rahi hai, bhoolna mat 😉',
        ]),
        body: `Agla kaam: ${title}.`,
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
    if (tone === 'hinglish') {
      return {
        channelId,
        title: pick([
          `Time ho gaya: ${title} (${timeLabel}) ⏰`,
          `Agla session ${timeLabel} par: ${title}`,
          `Ready? ${title} bas shuru hone wala hai`,
        ]),
        body: `Tap karke ${timeLabel} wala block dekho.`,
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
    if (tone === 'hinglish') {
      return {
        channelId,
        title: pick([
          `${examName} aa raha hai — thoda revise kar lein? 📚`,
          `CGPA bachaane ka time: ${examName}`,
          `Chhota revision session, bada sukoon!`,
        ]),
        body: `${examName} (${daysText}). Exam Planner khol ke plan check karo.`,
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
    if (tone === 'hinglish') {
      return {
        channelId,
        title: pick([
          `${count} mast matching job${count === 1 ? '' : 's'} mili ${count === 1 ? 'hai' : 'hain'}! 🚀`,
          `Resume ka jaadu: ${count} fresh opening${count === 1 ? '' : 's'}`,
          'Naye roles aaye hain — ek nazar daal lo!',
        ]),
        body: 'Latest scan se naye matches ready hain. Pasand aaye toh CRM mein save karo.',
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
    if (tone === 'hinglish') {
      return {
        channelId,
        title: pick([
          `${company} ka follow-up yaad hai na? 💼`,
          `CRM check-in: ${company}`,
        ]),
        body: `${title} (${timeLabel}). Internship CRM khol ke ready ho jao.`,
      };
    }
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
    if (tone === 'hinglish') {
      return {
        channelId,
        title: pick([
          'Kya baat hai! Aaj ka target done 🎉',
          'Shabaash! Consistency top-notch hai.',
          'Ek aur goal khatam — chai break banta hai ☕',
        ]),
        body: title || 'Aaj ka goal successfully complete hua!',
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
    if (tone === 'hinglish') {
      return {
        channelId,
        title: pick([
          `Habit reminder: ${title} ✨`,
          `Aaj ${title} hua kya?`,
        ]),
        body: `Target ${count}/${target} aaj ke liye.`,
      };
    }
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
