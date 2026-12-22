import { GraduationCap, Terminal, Briefcase, Search, ShieldCheck, ArrowLeft, TrendingUp } from 'lucide-react';
import type { ActiveModule } from './LeftSidebar';

interface ModulePlaceholderProps {
  module: Exclude<ActiveModule, 'calendar' | 'todo'>;
  onBackToCalendar: () => void;
}

const META = {
  exam_planner: {
    title: 'AI Exam & Syllabus Planner',
    milestone: 'Milestone 2',
    icon: GraduationCap,
    color: 'text-blue-500',
    description:
      'Upload your syllabus (PDF or text), set exam dates and daily study hours, and let Gemini 3.5 Flash-Lite generate weighted study blocks, spaced-repetition reviews, and automatic missed-session rebalancing.',
  },
  habit_alarm: {
    title: 'Verified Coding & Habit Alarms',
    milestone: 'Milestone 3',
    icon: Terminal,
    color: 'text-emerald-500',
    description:
      'Automatically verify daily accepted LeetCode submissions and GitHub commits. Triggers native desktop warning alarms before 10:00 PM if your daily goal is incomplete.',
  },
  crm: {
    title: 'Internship & Placement CRM',
    milestone: 'Milestone 4',
    icon: Briefcase,
    color: 'text-indigo-500',
    description:
      'Track applications across Saved → Applied → OA / Test → Interview → Offer / Rejected, with OA deadlines and interview rounds automatically synced onto your Cadence calendar.',
  },
  scraper: {
    title: 'Fresher Job & Internship Scraper',
    milestone: 'Milestone 4',
    icon: Search,
    color: 'text-amber-500',
    description:
      'Scrapes open fresher, intern, and new-grad IT roles from public job boards and ATS feeds, filters out senior roles using Gemini, and lets you Save to CRM or Schedule Apply in 1 click.',
  },
  market: {
    title: 'Market & Job Intelligence',
    milestone: 'Market Intel',
    icon: TrendingUp,
    color: 'text-indigo-500',
    description:
      'Crawls live web hiring trends with Firecrawl and benchmarks your experience level, resume, and projects against industry demand.',
  },
  admin: {
    title: 'Admin Platform Console',
    milestone: 'Admin',
    icon: ShieldCheck,
    color: 'text-indigo-500',
    description:
      'Admin-only platform console for inspecting user accounts, tracking metrics, coding streaks, exam plans, and job applications.',
  },
} as const;

export function ModulePlaceholder({
  module,
  onBackToCalendar,
}: ModulePlaceholderProps) {
  const info = META[module];
  const Icon = info.icon;

  return (
    <div className="flex-1 flex items-center justify-center p-8 bg-white dark:bg-slate-950">
      <div className="max-w-md w-full rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/60 p-7 text-center space-y-4">
        <div className="mx-auto w-12 h-12 rounded-xl bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 flex items-center justify-center shadow-2xs">
          <Icon className={`w-6 h-6 ${info.color}`} />
        </div>
        <div className="inline-flex items-center px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-slate-200/80 dark:bg-slate-800 text-slate-700 dark:text-slate-300">
          Coming in {info.milestone}
        </div>
        <h2 className="text-lg font-semibold text-slate-900 dark:text-slate-100">
          {info.title}
        </h2>
        <p className="text-xs leading-relaxed text-slate-600 dark:text-slate-400">
          {info.description}
        </p>
        <button
          onClick={onBackToCalendar}
          className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg text-xs font-medium text-white shadow-xs hover:opacity-90 cursor-pointer"
          style={{ backgroundColor: 'var(--accent-color)' }}
        >
          <ArrowLeft className="w-3.5 h-3.5" />
          Back to Calendar & Tasks
        </button>
      </div>
    </div>
  );
}
