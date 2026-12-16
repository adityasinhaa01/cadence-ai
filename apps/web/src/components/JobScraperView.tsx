import { useState } from 'react';
import {
  Search,
  RefreshCw,
  BookmarkPlus,
  CalendarPlus,
  ExternalLink,
  Check,
} from 'lucide-react';
import type { ScrapedJobDTO } from '@cadence/shared';
import { api } from '../lib/api';

interface JobScraperViewProps {
  jobs: ScrapedJobDTO[];
  onRefreshAll: () => Promise<void>;
}

export function JobScraperView({ jobs, onRefreshAll }: JobScraperViewProps) {
  const [scraping, setScraping] = useState(false);
  const [query, setQuery] = useState('');
  const [banner, setBanner] = useState<string | null>(null);

  async function handleScrapeNow() {
    setScraping(true);
    setBanner(null);
    try {
      const res = await api.scrapeJobs();
      await onRefreshAll();
      setBanner(
        `Scraped ${res.scrapedCount} new fresher/intern role(s) (filtered via ${res.filteredBy}).`
      );
    } catch (err) {
      setBanner(err instanceof Error ? err.message : 'Job scrape failed');
    } finally {
      setScraping(false);
    }
  }

  async function handleSaveToCrm(jobId: string) {
    await api.saveJobToCrm(jobId);
    await onRefreshAll();
    setBanner('Saved role to Internship CRM!');
  }

  async function handleScheduleApply(jobId: string) {
    await api.scheduleJobApply(jobId);
    await onRefreshAll();
    setBanner('Scheduled 45-min Apply block on your Calendar!');
  }

  const filtered = jobs.filter((j) => {
    const q = query.trim().toLowerCase();
    if (!q) return true;
    return (
      j.company.toLowerCase().includes(q) ||
      j.role.toLowerCase().includes(q) ||
      j.tags.toLowerCase().includes(q)
    );
  });

  return (
    <div className="flex-1 overflow-y-auto bg-white dark:bg-[#111113] p-6 sm:p-8">
      <div className="max-w-5xl mx-auto space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <div className="flex items-center gap-2">
              <Search
                className="w-5 h-5"
                style={{ color: 'var(--accent-color)' }}
              />
              <h1 className="text-lg font-semibold text-slate-900 dark:text-slate-100">
                Fresher & Intern Job Scraper
              </h1>
            </div>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              Aggregates open IT intern/new-grad roles, filters out senior listings, and offers 1-click Save to CRM or Schedule Apply.
            </p>
          </div>

          <button
            onClick={handleScrapeNow}
            disabled={scraping}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-semibold text-white shadow-xs hover:opacity-90 disabled:opacity-50 cursor-pointer"
            style={{ backgroundColor: 'var(--accent-color)' }}
          >
            <RefreshCw
              className={`w-3.5 h-3.5 ${scraping ? 'animate-spin' : ''}`}
            />
            {scraping ? 'Scraping Feeds...' : 'Scrape Fresh Roles'}
          </button>
        </div>

        {banner && (
          <div className="px-4 py-2.5 rounded-xl text-xs font-medium bg-indigo-50 text-indigo-800 border border-indigo-200 dark:bg-indigo-500/10 dark:text-indigo-300 dark:border-indigo-500/20">
            {banner}
          </div>
        )}

        <input
          type="text"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Filter by company, role, or tech stack (e.g., TypeScript, Intern, Backend)..."
          className="w-full px-3.5 py-2 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900 text-xs"
        />

        <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
          {filtered.map((job) => (
            <div
              key={job.id}
              className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-900/60 p-4 flex flex-col justify-between gap-3"
            >
              <div className="space-y-1.5">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="text-sm font-semibold text-slate-900 dark:text-slate-100 truncate">
                      {job.role}
                    </div>
                    <div className="text-xs text-slate-600 dark:text-slate-300">
                      {job.company} · {job.location}
                    </div>
                  </div>
                  <span className="shrink-0 px-2 py-0.5 rounded-full text-[11px] font-semibold bg-emerald-50 text-emerald-700 border border-emerald-200 dark:bg-emerald-500/10 dark:text-emerald-300 dark:border-emerald-500/20">
                    {job.matchScore}% Match
                  </span>
                </div>

                <div className="flex flex-wrap items-center gap-1.5 text-[10px] text-slate-500 dark:text-slate-400">
                  <span className="px-1.5 py-0.5 rounded bg-slate-200/70 dark:bg-slate-800">
                    {job.source}
                  </span>
                  {job.tags && <span>{job.tags}</span>}
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-200/70 dark:border-slate-800">
                <div className="flex items-center gap-2">
                  <button
                    onClick={() => handleSaveToCrm(job.id)}
                    disabled={job.savedToCrm}
                    className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-[11px] font-medium cursor-pointer ${
                      job.savedToCrm
                        ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-500/10 dark:text-emerald-300'
                        : 'border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 hover:bg-slate-50 dark:hover:bg-slate-800'
                    }`}
                  >
                    {job.savedToCrm ? (
                      <>
                        <Check className="w-3 h-3" /> Saved
                      </>
                    ) : (
                      <>
                        <BookmarkPlus className="w-3 h-3" /> Save to CRM
                      </>
                    )}
                  </button>

                  <button
                    onClick={() => handleScheduleApply(job.id)}
                    disabled={job.scheduledApply}
                    className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-[11px] font-medium cursor-pointer ${
                      job.scheduledApply
                        ? 'bg-amber-50 text-amber-700 dark:bg-amber-500/10 dark:text-amber-300'
                        : 'border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 hover:bg-slate-50 dark:hover:bg-slate-800'
                    }`}
                  >
                    <CalendarPlus className="w-3 h-3" />
                    {job.scheduledApply ? 'Scheduled' : 'Schedule Apply'}
                  </button>
                </div>

                <a
                  href={job.url}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1 text-[11px] text-indigo-600 dark:text-indigo-400 hover:underline"
                >
                  Open <ExternalLink className="w-3 h-3" />
                </a>
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
