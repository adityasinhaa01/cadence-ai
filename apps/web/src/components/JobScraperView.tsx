import { useState, useEffect, ChangeEvent } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { MOTION_SPRING, MOTION_VARIANTS } from '../lib/motion';
import {
  Search,
  RefreshCw,
  BookmarkPlus,
  CalendarPlus,
  ExternalLink,
  Check,
  Upload,
  X,
  Square,
  SlidersHorizontal,
  Tag,
  Trash2,
  Activity,
  EyeOff,
  MoreVertical,
} from 'lucide-react';
import type {
  JobCredentialStatusDTO,
  JobEligibilityStatus,
  JobScanMode,
  JobScanStatsDTO,
  JobSourceDiagnosticDTO,
  ScrapedJobDTO,
} from '@cadence/shared';
import { api } from '../lib/api';
import { BottomSheet, DropdownMenu, Select, useIsMobileViewport } from './ui';

interface JobScraperViewProps {
  jobs: ScrapedJobDTO[];
  resumeSkills: string;
  hasFirecrawlKey?: boolean;
  onOpenSettings?: () => void;
  onRefreshAll: () => Promise<void>;
}

const INDIA_REGEX =
  /\b(india|bengaluru|bangalore|mumbai|delhi|ncr|hyderabad|pune|chennai|noida|gurugram|gurgaon|kolkata|ahmedabad)\b/i;
const USA_REGEX =
  /\b(usa|u\.s\.|united states|san francisco|sf|new york|nyc|seattle|austin|boston|california)\b/i;
const EUROPE_REGEX =
  /\b(europe|eu|uk|united kingdom|london|berlin|germany|france|netherlands|amsterdam|ireland|dublin|spain|poland)\b/i;

type LocationFilter = 'india' | 'outside_india' | 'usa' | 'europe' | 'worldwide';
type ExperienceFilter = 'intern' | 'fresher' | 'mid';
type WorkModeFilter = 'remote' | 'hybrid' | 'onsite';
type JobSortBy = 'newest' | 'match';

function formatRelativePosted(iso: string): string {
  if (!iso) return '';
  const ts = new Date(iso).getTime();
  if (Number.isNaN(ts)) return '';
  const diffMins = Math.max(0, Math.floor((Date.now() - ts) / 60_000));
  if (diffMins < 5) return 'Just now';
  if (diffMins < 60) return `${diffMins}m ago`;
  const diffHrs = Math.floor(diffMins / 60);
  if (diffHrs < 24) return `${diffHrs}h ago`;
  const diffDays = Math.floor(diffHrs / 24);
  if (diffDays < 30) return `${diffDays}d ago`;
  const diffMonths = Math.floor(diffDays / 30);
  return `${diffMonths}mo ago`;
}

function toggleInList<T>(list: T[], val: T): T[] {
  return list.includes(val) ? list.filter((x) => x !== val) : [...list, val];
}

export function JobScraperView({
  jobs,
  resumeSkills,
  hasFirecrawlKey,
  onOpenSettings,
  onRefreshAll,
}: JobScraperViewProps) {
  const [scraping, setScraping] = useState(false);
  const [scrapeProgress, setScrapeProgress] = useState<{
    isRunning: boolean;
    currentSource: string;
    sourcesDone: number;
    totalSources: number;
    newJobsFound: number;
  } | null>(null);
  const [uploadingResume, setUploadingResume] = useState(false);
  const [settingsResumeName, setSettingsResumeName] = useState<string | null>(null);
  const [query, setQuery] = useState('');
  const [newSkill, setNewSkill] = useState('');
  const [banner, setBanner] = useState<string | null>(null);
  const [showFilters, setShowFilters] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const isMobile = useIsMobileViewport();
  const [showDiagnostics, setShowDiagnostics] = useState(false);
  const [scanMode, setScanMode] = useState<JobScanMode>('deep');
  const [scanStats, setScanStats] = useState<JobScanStatsDTO | null>(null);
  const [restrictedSources, setRestrictedSources] = useState<JobSourceDiagnosticDTO[]>([]);
  const [sourceCredentials, setSourceCredentials] = useState<JobCredentialStatusDTO[]>([]);
  const [eligibilityFilter, setEligibilityFilter] = useState<'all' | JobEligibilityStatus>('all');
  const [page, setPage] = useState(1);
  const [selectedJobId, setSelectedJobId] = useState<string | null>(null);
  const [locationFilters, setLocationFilters] = useState<LocationFilter[]>([]);
  const [expFilters, setExpFilters] = useState<ExperienceFilter[]>([]);
  const [workModeFilters, setWorkModeFilters] = useState<WorkModeFilter[]>([]);
  const [sortBy, setSortBy] = useState<JobSortBy>('newest');
  const [serverJobs, setServerJobs] = useState<ScrapedJobDTO[]>(jobs);
  const [serverPage, setServerPage] = useState(1);
  const [serverTotalCount, setServerTotalCount] = useState(jobs.length);
  const [serverTotalStored, setServerTotalStored] = useState(jobs.length);
  const [serverHasMore, setServerHasMore] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);

  const loadJobsPage = async (targetPage: number, append: boolean) => {
    setLoadingMore(true);
    try {
      const res = await api.getJobs({
        q: query.trim() || undefined,
        eligibility: eligibilityFilter !== 'all' ? eligibilityFilter : undefined,
        sortBy: sortBy === 'newest' ? 'newest' : 'match',
        page: targetPage,
        limit: 50,
      });
      if (res.scanStats) setScanStats(res.scanStats);
      setServerTotalCount(res.totalCount ?? res.jobs.length);
      setServerTotalStored(res.totalStored ?? res.jobs.length);
      setServerHasMore(Boolean(res.hasMore));
      setServerPage(targetPage);
      setServerJobs((prev) => {
        if (!append) return res.jobs;
        const seen = new Set(prev.map((j) => j.id));
        return [...prev, ...res.jobs.filter((j) => !seen.has(j.id))];
      });
    } catch {
      // keep existing rows on transient error
    } finally {
      setLoadingMore(false);
    }
  };

  useEffect(() => {
    void loadJobsPage(1, false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [query, eligibilityFilter, sortBy, jobs.length]);

  useEffect(() => {
    api
      .getResume()
      .then((res) => {
        if (res.resume?.rawText) {
          setSettingsResumeName(res.resume.fileName);
        }
      })
      .catch(() => { });
  }, []);

  useEffect(() => {
    if (!scrapeProgress?.isRunning) return;
    const id = setInterval(async () => {
      try {
        const res = await api.getJobs({ limit: 200 });
        if (res.scanStats) setScanStats(res.scanStats);
        if (res.status) {
          setScrapeProgress(res.status);
          if (!res.status.isRunning) {
            setScraping(false);
            setBanner(
              `Scan finished: +${res.status.newJobsFound} new relevant unique job(s) across ${res.status.sourcesDone} sources.`
            );
          }
        }
        await onRefreshAll();
      } catch {
        // ignore transient poll error
      }
    }, 2000);
    return () => clearInterval(id);
  }, [scrapeProgress?.isRunning, onRefreshAll]);

  const openDiagnosticsDrawer = async () => {
    setShowDiagnostics(true);
    try {
      const res = await api.getJobSources();
      setRestrictedSources(res.restricted);
      setSourceCredentials(res.credentials || []);
      if (res.diagnostics.length > 0 && !scanStats) {
        const jobsRes = await api.getJobs({ limit: 20 });
        if (jobsRes.scanStats) setScanStats(jobsRes.scanStats);
      }
    } catch {
      // ignore
    }
  };

  const handleRetryFailedSources = async () => {
    setScraping(true);
    setBanner(null);
    try {
      const res = await api.retryFailedJobSources();
      if (res.scanStats) setScanStats(res.scanStats);
      setScrapeProgress({
        isRunning: res.status.isRunning,
        currentSource: res.status.currentSource,
        sourcesDone: res.status.sourcesDone,
        totalSources: res.status.totalSources,
        newJobsFound: res.status.newJobsFound,
      });
      setBanner(`Retrying ${res.status.totalSources} failed or timed-out source(s)…`);
    } catch (err) {
      setScraping(false);
      setBanner(err instanceof Error ? err.message : 'Retry failed');
    }
  };

  const skills = resumeSkills
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);

  async function handleResumeUpload(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploadingResume(true);
    setBanner(null);
    try {
      let text = '';
      if (file.type === 'application/pdf' || file.name.endsWith('.pdf')) {
        const base64 = await new Promise<string>((resolve, reject) => {
          const reader = new FileReader();
          reader.onload = () => resolve(String(reader.result || ''));
          reader.onerror = () => reject(new Error('Failed to read resume'));
          reader.readAsDataURL(file);
        });
        const extracted = await api.extractPdfText(file.name, base64);
        text = extracted.text;
      } else {
        text = await file.text();
      }

      if (!text.trim()) {
        throw new Error('Could not extract text from resume');
      }

      const res = await api.uploadResumeText(text);
      await onRefreshAll();
      setBanner(
        `Extracted ${res.skills.length} skills from ${file.name} (${res.extractedBy}). Click "Scrape Fresh Roles" to match jobs!`
      );
    } catch (err) {
      setBanner(err instanceof Error ? err.message : 'Resume upload failed');
    } finally {
      setUploadingResume(false);
      e.target.value = '';
    }
  }

  async function handleRemoveSkill(skillToRemove: string) {
    const next = skills.filter((s) => s !== skillToRemove).join(', ');
    await api.updateSettings({ resumeSkills: next });
    await onRefreshAll();
  }

  async function handleAddSkill() {
    const trimmed = newSkill.trim();
    if (!trimmed) return;
    const next = Array.from(new Set([...skills, trimmed])).join(', ');
    await api.updateSettings({ resumeSkills: next });
    setNewSkill('');
    await onRefreshAll();
  }

  async function handleScrapeNow() {
    setScraping(true);
    setBanner(null);
    try {
      const res = await api.scrapeJobs({ mode: scanMode });
      if (res.scanStats) setScanStats(res.scanStats);
      setScrapeProgress(res.status);
      setBanner(
        `Started ${scanMode} resume-driven scan across ${res.status.totalSources} source adapters…`
      );
    } catch (err) {
      setScraping(false);
      setBanner(err instanceof Error ? err.message : 'Job scrape failed');
    }
  }

  async function handleStopScrape() {
    await api.stopScrape();
    setScraping(false);
    setScrapeProgress((p) => (p ? { ...p, isRunning: false } : null));
    await onRefreshAll();
    setBanner('Stopped background job scraper.');
  }

  async function handleSaveToCrm(jobId: string) {
    await api.saveJobToCrm(jobId);
    await onRefreshAll();
    setBanner('Saved role to Internship CRM.');
  }

  async function handleScheduleApply(jobId: string) {
    await api.scheduleJobApply(jobId);
    await onRefreshAll();
    setBanner('Scheduled 45-min Apply block on your Calendar.');
  }

  async function handleClearJobs() {
    if (jobs.length === 0) return;
    if (!window.confirm('Clear all fetched jobs from the Job Scraper?')) return;
    setBanner(null);
    await api.clearJobs();
    await onRefreshAll();
    setBanner('Cleared all fetched jobs.');
  }

  const filtered = serverJobs.filter((j) => {
    const q = query.trim().toLowerCase();
    if (q) {
      const textMatch =
        j.company.toLowerCase().includes(q) ||
        j.role.toLowerCase().includes(q) ||
        j.tags.toLowerCase().includes(q) ||
        j.location.toLowerCase().includes(q) ||
        j.source.toLowerCase().includes(q);
      if (!textMatch) return false;
    }

    const locText = `${j.location} ${j.tags}`;
    if (locationFilters.length > 0) {
      const isIndia = INDIA_REGEX.test(locText);
      const isUsa = USA_REGEX.test(locText);
      const isEurope = EUROPE_REGEX.test(locText);
      const isWorldwide = /\b(worldwide|anywhere|global)\b/i.test(locText);

      const matchesLoc = locationFilters.some((lf) => {
        if (lf === 'india') return isIndia;
        if (lf === 'outside_india') return !isIndia;
        if (lf === 'usa') return isUsa;
        if (lf === 'europe') return isEurope;
        if (lf === 'worldwide') return isWorldwide;
        return false;
      });
      if (!matchesLoc) return false;
    }

    const roleText = `${j.role} ${j.tags}`.toLowerCase();
    if (expFilters.length > 0) {
      const isIntern = /\b(intern|internship|trainee|apprentice)\b/i.test(
        roleText
      );
      const isFresher =
        /\b(fresher|new\s*grad|junior|jr\.?|entry|graduate|associate|sde[\s-]*1|0-1)\b/i.test(
          roleText
        );
      const matchesExp = expFilters.some((ef) => {
        if (ef === 'intern') return isIntern;
        if (ef === 'fresher') return isFresher;
        if (ef === 'mid') return !isIntern && !isFresher;
        return false;
      });
      if (!matchesExp) return false;
    }

    const modeText = `${j.location} ${j.role} ${j.tags}`.toLowerCase();
    if (workModeFilters.length > 0) {
      const isHybrid = /\bhybrid\b/i.test(modeText);
      const isRemote =
        !isHybrid && /\b(remote|wfh|work from home|anywhere)\b/i.test(modeText);
      const isOnsite = !isHybrid && !isRemote;

      const matchesMode = workModeFilters.some((wm) => {
        if (wm === 'remote') return isRemote;
        if (wm === 'hybrid') return isHybrid;
        if (wm === 'onsite') return isOnsite;
        return false;
      });
      if (!matchesMode) return false;
    }

    if (eligibilityFilter !== 'all' && j.eligibilityStatus !== eligibilityFilter) {
      return false;
    }

    return true;
  }).sort((a, b) => {
    if (sortBy === 'newest') {
      const ta = new Date(a.postedAt || a.scrapedAt).getTime() || 0;
      const tb = new Date(b.postedAt || b.scrapedAt).getTime() || 0;
      if (tb !== ta) return tb - ta;
    }
    return b.matchScore - a.matchScore;
  });

  const PAGE_SIZE = 50;
  const totalPages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const safePage = Math.min(page, totalPages);
  // Render all loaded server pages cleanly (no hidden 24-job or 100-job ceiling).
  const pagedJobs = filtered;

  const activeFilterCount =
    locationFilters.length + expFilters.length + workModeFilters.length + (eligibilityFilter !== 'all' ? 1 : 0);

  return (
    <div className="flex-1 overflow-y-auto bg-[var(--bg-app)] p-4 sm:p-6">
      <div className="w-full space-y-5">
        {/* Header */}
        <div className="flex flex-wrap items-center justify-between gap-4 pb-4 border-b border-stone-200 dark:border-zinc-800">
          <div>
            <div className="flex items-center gap-2">
              <Search
                className="w-5 h-5"
                style={{ color: 'var(--accent-color)' }}
              />
              <h1 className="text-[18px] font-semibold tracking-tight text-zinc-900 dark:text-zinc-100">
                Job & Internship Scraper
              </h1>
            </div>
            <p className="text-[13px] text-zinc-500 dark:text-zinc-400 mt-0.5">
              Aggregates Remotive, Arbeitnow, Jobicy, Himalayas, The Muse, Ashby & Greenhouse ATS feeds.
            </p>
          </div>

          {/* Mobile Action Bar + Overflow Menu */}
          <div className="flex md:hidden items-center gap-2 w-full">
            {scraping || scrapeProgress?.isRunning ? (
              <button
                onClick={handleStopScrape}
                className="flex-1 inline-flex items-center justify-center gap-1.5 min-h-[44px] px-3.5 py-2 rounded-[8px] text-[13px] font-medium bg-rose-600 text-white hover:bg-rose-700 cursor-pointer"
              >
                <Square className="w-3.5 h-3.5 fill-current shrink-0" />
                Stop ({scrapeProgress?.sourcesDone ?? 0}/{scrapeProgress?.totalSources ?? 30})
              </button>
            ) : (
              <button
                onClick={handleScrapeNow}
                className="flex-1 inline-flex items-center justify-center gap-1.5 min-h-[44px] px-3.5 py-2 rounded-[8px] text-[13px] font-medium text-white hover:opacity-90 cursor-pointer"
                style={{ backgroundColor: 'var(--accent-color)' }}
              >
                <RefreshCw className="w-3.5 h-3.5 shrink-0" />
                Scrape Roles
              </button>
            )}

            <DropdownMenu
              open={mobileMenuOpen}
              onOpenChange={setMobileMenuOpen}
              title="Job Scraper Actions"
              trigger={
                <button
                  type="button"
                  onClick={() => setMobileMenuOpen(true)}
                  aria-label="More scraper actions"
                  className="min-w-[44px] min-h-[44px] flex items-center justify-center rounded-[8px] border border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-primary)] cursor-pointer"
                >
                  <MoreVertical className="w-4 h-4" />
                </button>
              }
            >
              <div className="space-y-2">
                <div>
                  <div className="text-[11px] font-medium text-[var(--text-muted)] mb-1">
                    Scan Mode
                  </div>
                  <Select
                    label="Scan Mode"
                    value={scanMode}
                    disabled={scraping || scrapeProgress?.isRunning}
                    onChange={(val) => setScanMode(val as JobScanMode)}
                    options={[
                      { value: 'quick', label: 'Quick Scan' },
                      { value: 'deep', label: 'Deep Scan' },
                      { value: 'comprehensive', label: 'Comprehensive' },
                    ]}
                  />
                </div>
                {!settingsResumeName && (
                  <label className="w-full min-h-[44px] px-3 rounded-[8px] border border-[var(--border-subtle)] bg-[var(--bg-app)] flex items-center gap-2 text-[13px] font-medium cursor-pointer">
                    <Upload className="w-4 h-4 shrink-0" />
                    <span>{uploadingResume ? 'Extracting…' : 'Upload Resume'}</span>
                    <input
                      type="file"
                      accept=".pdf,.txt,.md"
                      onChange={(e) => {
                        setMobileMenuOpen(false);
                        void handleResumeUpload(e);
                      }}
                      className="hidden"
                      disabled={uploadingResume}
                    />
                  </label>
                )}
                {onOpenSettings && (
                  <button
                    type="button"
                    onClick={() => {
                      setMobileMenuOpen(false);
                      onOpenSettings();
                    }}
                    className="w-full min-h-[44px] px-3 rounded-[8px] border border-[var(--border-subtle)] bg-[var(--bg-app)] text-left text-[13px] font-medium cursor-pointer"
                  >
                    {hasFirecrawlKey ? 'Firecrawl Settings ✓' : 'Configure Firecrawl'}
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => {
                    setMobileMenuOpen(false);
                    openDiagnosticsDrawer();
                  }}
                  className="w-full min-h-[44px] px-3 rounded-[8px] border border-[var(--border-subtle)] bg-[var(--bg-app)] flex items-center gap-2 text-[13px] font-medium cursor-pointer"
                >
                  <Activity className="w-4 h-4 shrink-0" />
                  <span>Source Diagnostics</span>
                </button>
                {jobs.length > 0 && (
                  <button
                    type="button"
                    onClick={() => {
                      setMobileMenuOpen(false);
                      void handleClearJobs();
                    }}
                    className="w-full min-h-[44px] px-3 rounded-[8px] border border-rose-500/30 bg-rose-500/10 text-rose-600 dark:text-rose-400 flex items-center gap-2 text-[13px] font-medium cursor-pointer"
                  >
                    <Trash2 className="w-4 h-4 shrink-0" />
                    <span>Clear All Jobs</span>
                  </button>
                )}
              </div>
            </DropdownMenu>
          </div>

          {/* Desktop Action Toolbar */}
          <div className="hidden md:flex flex-wrap items-center gap-2 min-w-0 max-w-full">
            {settingsResumeName ? (
              onOpenSettings && (
                <button
                  type="button"
                  onClick={onOpenSettings}
                  className="inline-flex items-center gap-1.5 min-h-[34px] px-3 py-1.5 rounded-lg text-[12px] font-medium border border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 hover:bg-emerald-500/15 cursor-pointer"
                  title={`Using resume from Settings: ${settingsResumeName}`}
                >
                  <Check className="w-3.5 h-3.5 shrink-0" />
                  <span className="truncate max-w-[140px]">Resume: {settingsResumeName}</span>
                </button>
              )
            ) : (
              <label className="inline-flex items-center gap-1.5 min-h-[40px] md:min-h-[34px] px-3 py-1.5 rounded-lg text-[13px] font-medium border border-stone-200 dark:border-zinc-800 bg-[#FAF9F7] dark:bg-zinc-900 hover:bg-stone-100 dark:hover:bg-zinc-800 cursor-pointer">
                <Upload className="w-3.5 h-3.5 shrink-0" />
                <span>
                  {uploadingResume ? 'Extracting…' : 'Upload Resume'}
                </span>
                <input
                  type="file"
                  accept=".pdf,.txt,.md"
                  onChange={handleResumeUpload}
                  className="hidden"
                  disabled={uploadingResume}
                />
              </label>
            )}

            {onOpenSettings && (
              <button
                type="button"
                onClick={onOpenSettings}
                className="min-h-[40px] md:min-h-[34px] px-3 py-1.5 rounded-lg text-[12px] font-medium border border-stone-200 dark:border-zinc-800 bg-[#FAF9F7] dark:bg-zinc-900 hover:bg-stone-100 dark:hover:bg-zinc-800 cursor-pointer"
                title="Configure Firecrawl API Key & Target Career URLs"
              >
                {hasFirecrawlKey ? 'Firecrawl ✓' : 'Firecrawl'}
              </button>
            )}

            {jobs.length > 0 && (
              <button
                type="button"
                onClick={handleClearJobs}
                className="inline-flex items-center gap-1.5 min-h-[40px] md:min-h-[34px] px-3 py-1.5 rounded-lg text-[12px] font-medium border border-rose-200/80 dark:border-rose-500/30 bg-rose-50/70 dark:bg-rose-500/10 text-rose-600 dark:text-rose-400 hover:bg-rose-100 dark:hover:bg-rose-500/20 cursor-pointer"
                title="Clear all fetched jobs"
              >
                <Trash2 className="w-3.5 h-3.5 shrink-0" />
                Clear
              </button>
            )}

            <Select
              label="Scan Mode"
              size="sm"
              value={scanMode}
              disabled={scraping || scrapeProgress?.isRunning}
              onChange={(val) => setScanMode(val as JobScanMode)}
              options={[
                { value: 'quick', label: 'Quick Scan' },
                { value: 'deep', label: 'Deep Scan' },
                { value: 'comprehensive', label: 'Comprehensive' },
              ]}
              className="w-[140px]"
            />

            <button
              type="button"
              onClick={openDiagnosticsDrawer}
              className="inline-flex items-center gap-1 min-h-[40px] md:min-h-[34px] px-2.5 py-1.5 rounded-md text-[12px] font-medium border border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-secondary)] hover:bg-[var(--bg-elevated)] cursor-pointer"
              title="View source diagnostics"
            >
              <Activity className="w-3.5 h-3.5 shrink-0" />
              Sources
            </button>

            {scraping || scrapeProgress?.isRunning ? (
              <button
                onClick={handleStopScrape}
                className="inline-flex items-center gap-1.5 min-h-[40px] md:min-h-[34px] px-3.5 py-1.5 rounded-lg text-[13px] font-medium bg-rose-600 text-white hover:bg-rose-700 cursor-pointer"
              >
                <Square className="w-3.5 h-3.5 fill-current shrink-0" />
                Stop ({scrapeProgress?.sourcesDone ?? 0}/
                {scrapeProgress?.totalSources ?? 30})
              </button>
            ) : (
              <button
                onClick={handleScrapeNow}
                className="inline-flex items-center gap-1.5 min-h-[40px] md:min-h-[34px] px-3.5 py-1.5 rounded-lg text-[13px] font-medium text-white hover:opacity-90 cursor-pointer"
                style={{ backgroundColor: 'var(--accent-color)' }}
              >
                <RefreshCw className="w-3.5 h-3.5 shrink-0" />
                Scrape Fresh Roles
              </button>
            )}
          </div>
        </div>

        {/* Collapsible Resume Skills Bar */}
        {showFilters && (
          <div className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-3.5 space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-1.5 text-[12px] font-medium text-zinc-700 dark:text-zinc-300">
                <Tag className="w-3.5 h-3.5 text-amber-500" />
                <span>Resume Skills Filter ({skills.length})</span>
              </div>
              <div className="flex items-center gap-1.5">
                <label htmlFor="scraper-add-skill" className="sr-only">
                  Add resume skill
                </label>
                <input
                  id="scraper-add-skill"
                  type="text"
                  value={newSkill}
                  onChange={(e) => setNewSkill(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      handleAddSkill();
                    }
                  }}
                  placeholder="Add skill…"
                  className="w-28 px-2 py-1 rounded-md border border-stone-200 dark:border-zinc-700 bg-white dark:bg-zinc-950 text-[11px]"
                />
                <button
                  type="button"
                  onClick={handleAddSkill}
                  className="px-2 py-1 rounded-md text-[11px] font-medium border border-stone-200 dark:border-zinc-700 bg-white dark:bg-zinc-950 hover:bg-stone-50 dark:hover:bg-zinc-800 cursor-pointer"
                >
                  Add
                </button>
              </div>
            </div>

            {skills.length === 0 ? (
              <p className="text-[12px] text-zinc-500 dark:text-zinc-400">
                Upload your resume (PDF/TXT) above to extract your tech stack and match jobs to your skills.
              </p>
            ) : (
              <div className="flex flex-wrap gap-1.5">
                {skills.map((sk) => (
                  <span
                    key={sk}
                    className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] font-medium bg-white dark:bg-zinc-800 border border-stone-200 dark:border-zinc-700 text-zinc-700 dark:text-zinc-200"
                  >
                    {sk}
                    <button
                      type="button"
                      onClick={() => handleRemoveSkill(sk)}
                      className="text-zinc-400 hover:text-rose-500 cursor-pointer"
                    >
                      <X className="w-3 h-3" />
                    </button>
                  </span>
                ))}
              </div>
            )}
          </div>
        )}

        {scrapeProgress?.isRunning && (
          <div className="px-4 py-2.5 rounded-lg text-[12px] font-mono-num bg-[var(--bg-surface)] border border-[var(--border-subtle)] text-[var(--text-primary)] flex flex-wrap items-center justify-between gap-2">
            <span>
              Scanning: {scrapeProgress.currentSource} ({scrapeProgress.sourcesDone}/
              {scrapeProgress.totalSources})
              {scanStats ? ` · Queries: ${scanStats.queriesExecuted} · Raw: ${scanStats.rawDiscovered} · Merged: ${scanStats.duplicatesMerged}` : ''}
            </span>
            <span className="text-emerald-600 dark:text-emerald-400 font-semibold">
              +{scrapeProgress.newJobsFound} new unique
            </span>
          </div>
        )}

        {banner && (
          <div className="px-4 py-2.5 rounded-xl text-[13px] font-medium bg-[#FAF9F7] dark:bg-zinc-900 border border-stone-200 dark:border-zinc-800 text-zinc-800 dark:text-zinc-200">
            {banner}
          </div>
        )}

        {/* Search + Multi-Filter Toggle */}
        <div className="space-y-2.5">
          <div className="flex flex-wrap items-center gap-2">
            <label htmlFor="scraper-search-query" className="sr-only">
              Search jobs
            </label>
            <input
              id="scraper-search-query"
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search company, role, location, or tech stack…"
              className="w-full sm:flex-1 sm:min-w-[200px] min-h-[44px] md:min-h-[36px] px-3.5 py-2 rounded-[8px] border border-stone-200 dark:border-zinc-800 bg-[#FAF9F7] dark:bg-zinc-900 text-[13px]"
            />
            <Select
              label="Sort jobs"
              size="sm"
              value={sortBy}
              onChange={(val) => setSortBy(val as JobSortBy)}
              options={[
                { value: 'newest', label: 'Sort: Newest Posted' },
                { value: 'match', label: 'Sort: Best Match' },
              ]}
              className="flex-1 sm:flex-initial sm:w-[170px]"
            />
            <button
              type="button"
              onClick={() => setShowFilters((v) => !v)}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-stone-200 dark:border-zinc-800 bg-[#FAF9F7] dark:bg-zinc-900 text-[12px] font-medium text-zinc-700 dark:text-zinc-300 hover:bg-stone-100 dark:hover:bg-zinc-800 cursor-pointer"
            >
              <SlidersHorizontal className="w-3.5 h-3.5" />
              <span>
                Filters{activeFilterCount > 0 ? ` (${activeFilterCount})` : ''}
              </span>
            </button>
            <span className="text-[12px] font-mono-num text-zinc-500 dark:text-zinc-400">
              {filtered.length}/{jobs.length} roles
            </span>
          </div>

          {showFilters && isMobile && (
            <BottomSheet
              open={showFilters}
              onClose={() => setShowFilters(false)}
              title="Filter Jobs"
            >
              <div className="space-y-4 text-[12px]">
                <div className="flex items-center justify-between">
                  <span className="text-[11px] font-medium text-zinc-500 dark:text-zinc-400">
                    Combine filters
                  </span>
                  {activeFilterCount > 0 && (
                    <button
                      type="button"
                      onClick={() => {
                        setLocationFilters([]);
                        setExpFilters([]);
                        setWorkModeFilters([]);
                      }}
                      className="text-[12px] text-rose-600 dark:text-rose-400 font-medium cursor-pointer"
                    >
                      Clear all
                    </button>
                  )}
                </div>
                <div className="space-y-2">
                  <div className="font-semibold text-zinc-700 dark:text-zinc-300">
                    Area / Country
                  </div>
                  <div className="flex flex-wrap gap-2">
                    {(
                      [
                        { id: 'india', label: 'India' },
                        { id: 'outside_india', label: 'Outside India' },
                        { id: 'usa', label: 'USA' },
                        { id: 'europe', label: 'Europe / UK' },
                        { id: 'worldwide', label: 'Worldwide' },
                      ] as const
                    ).map((opt) => {
                      const active = locationFilters.includes(opt.id);
                      return (
                        <button
                          key={opt.id}
                          type="button"
                          onClick={() =>
                            setLocationFilters((prev) => toggleInList(prev, opt.id))
                          }
                          className={`min-h-[38px] px-3 py-1.5 rounded-[8px] font-medium border transition cursor-pointer ${active
                            ? 'bg-zinc-900 text-white border-zinc-900 dark:bg-zinc-100 dark:text-zinc-900 dark:border-zinc-100'
                            : 'bg-white dark:bg-zinc-950 text-zinc-600 dark:text-zinc-300 border-stone-200 dark:border-zinc-700'
                            }`}
                        >
                          {opt.label}
                        </button>
                      );
                    })}
                  </div>
                </div>
                <div className="space-y-2">
                  <div className="font-semibold text-zinc-700 dark:text-zinc-300">
                    Work Mode
                  </div>
                  <div className="flex flex-wrap gap-2">
                    {(
                      [
                        { id: 'remote', label: 'Remote' },
                        { id: 'hybrid', label: 'Hybrid' },
                        { id: 'onsite', label: 'On-site' },
                      ] as const
                    ).map((opt) => {
                      const active = workModeFilters.includes(opt.id);
                      return (
                        <button
                          key={opt.id}
                          type="button"
                          onClick={() =>
                            setWorkModeFilters((prev) => toggleInList(prev, opt.id))
                          }
                          className={`min-h-[38px] px-3 py-1.5 rounded-[8px] font-medium border transition cursor-pointer ${active
                            ? 'bg-zinc-900 text-white border-zinc-900 dark:bg-zinc-100 dark:text-zinc-900 dark:border-zinc-100'
                            : 'bg-white dark:bg-zinc-950 text-zinc-600 dark:text-zinc-300 border-stone-200 dark:border-zinc-700'
                            }`}
                        >
                          {opt.label}
                        </button>
                      );
                    })}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setShowFilters(false)}
                  className="w-full min-h-[44px] rounded-[8px] text-[13px] font-medium text-white cursor-pointer"
                  style={{ backgroundColor: 'var(--accent-color)' }}
                >
                  Show {filtered.length} Role(s)
                </button>
              </div>
            </BottomSheet>
          )}

          {showFilters && !isMobile && (
            <div className="p-3.5 rounded-xl border border-stone-200 dark:border-zinc-800 bg-[#FAF9F7] dark:bg-zinc-900/60 space-y-3">
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-medium text-zinc-500 dark:text-zinc-400">
                  Multi-select filters (combine any)
                </span>
                {activeFilterCount > 0 && (
                  <button
                    type="button"
                    onClick={() => {
                      setLocationFilters([]);
                      setExpFilters([]);
                      setWorkModeFilters([]);
                    }}
                    className="text-[11px] text-rose-600 dark:text-rose-400 hover:underline cursor-pointer"
                  >
                    Clear all
                  </button>
                )}
              </div>

              <div className="grid grid-cols-1 md:grid-cols-3 gap-3 text-[11px]">
                {/* Location / Area */}
                <div className="space-y-1.5">
                  <div className="font-medium text-zinc-600 dark:text-zinc-400">
                    Area / Country
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {(
                      [
                        { id: 'india', label: 'India' },
                        { id: 'outside_india', label: 'Outside India' },
                        { id: 'usa', label: 'USA' },
                        { id: 'europe', label: 'Europe / UK' },
                        { id: 'worldwide', label: 'Worldwide' },
                      ] as const
                    ).map((opt) => {
                      const active = locationFilters.includes(opt.id);
                      return (
                        <button
                          key={opt.id}
                          type="button"
                          onClick={() =>
                            setLocationFilters((prev) =>
                              toggleInList(prev, opt.id)
                            )
                          }
                          className={`px-2 py-1 rounded-md font-medium border transition cursor-pointer ${active
                            ? 'bg-zinc-900 text-white border-zinc-900 dark:bg-zinc-100 dark:text-zinc-900 dark:border-zinc-100'
                            : 'bg-white dark:bg-zinc-950 text-zinc-600 dark:text-zinc-300 border-stone-200 dark:border-zinc-700 hover:bg-stone-50'
                            }`}
                        >
                          {opt.label}
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Experience */}
                <div className="space-y-1.5">
                  <div className="font-medium text-zinc-600 dark:text-zinc-400">
                    Experience Level
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {(
                      [
                        { id: 'intern', label: 'Intern' },
                        { id: 'fresher', label: 'Fresher / Entry (0–1y)' },
                        { id: 'mid', label: '1–3+ yrs / General' },
                      ] as const
                    ).map((opt) => {
                      const active = expFilters.includes(opt.id);
                      return (
                        <button
                          key={opt.id}
                          type="button"
                          onClick={() =>
                            setExpFilters((prev) => toggleInList(prev, opt.id))
                          }
                          className={`px-2 py-1 rounded-md font-medium border transition cursor-pointer ${active
                            ? 'bg-zinc-900 text-white border-zinc-900 dark:bg-zinc-100 dark:text-zinc-900 dark:border-zinc-100'
                            : 'bg-white dark:bg-zinc-950 text-zinc-600 dark:text-zinc-300 border-stone-200 dark:border-zinc-700 hover:bg-stone-50'
                            }`}
                        >
                          {opt.label}
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Work Mode */}
                <div className="space-y-1.5">
                  <div className="font-medium text-zinc-600 dark:text-zinc-400">
                    Work Mode
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {(
                      [
                        { id: 'remote', label: 'Remote' },
                        { id: 'hybrid', label: 'Hybrid' },
                        { id: 'onsite', label: 'On-site' },
                      ] as const
                    ).map((opt) => {
                      const active = workModeFilters.includes(opt.id);
                      return (
                        <button
                          key={opt.id}
                          type="button"
                          onClick={() =>
                            setWorkModeFilters((prev) =>
                              toggleInList(prev, opt.id)
                            )
                          }
                          className={`px-2 py-1 rounded-md font-medium border transition cursor-pointer ${active
                            ? 'bg-zinc-900 text-white border-zinc-900 dark:bg-zinc-100 dark:text-zinc-900 dark:border-zinc-100'
                            : 'bg-white dark:bg-zinc-950 text-zinc-600 dark:text-zinc-300 border-stone-200 dark:border-zinc-700 hover:bg-stone-50'
                            }`}
                        >
                          {opt.label}
                        </button>
                      );
                    })}
                  </div>
                </div>
              </div>
            </div>
          )}
        </div>

        {/* Eligibility Quick Tabs */}
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="inline-flex flex-wrap rounded-md border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-0.5">
            {(
              [
                { id: 'all', label: `All (${jobs.length})` },
                { id: 'strong_match', label: 'Strong Match' },
                { id: 'good_match', label: 'Good Match' },
                { id: 'stretch', label: 'Stretch' },
                { id: 'eligibility_unverified', label: 'Unverified' },
              ] as const
            ).map((tab) => {
              const active = eligibilityFilter === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => {
                    setEligibilityFilter(tab.id);
                    setPage(1);
                  }}
                  className={`relative px-2.5 py-1 rounded text-[11.5px] font-medium cursor-pointer transition-colors ${active
                    ? 'text-[var(--text-primary)]'
                    : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
                    }`}
                >
                  {active && (
                    <motion.span
                      layoutId="scraper-eligibility-pill"
                      transition={MOTION_SPRING.snappy}
                      className="absolute inset-0 rounded bg-[var(--bg-elevated)]"
                    />
                  )}
                  <span className="relative z-10">{tab.label}</span>
                </button>
              );
            })}
          </div>

          {totalPages > 1 && (
            <div className="flex items-center gap-1.5 text-[11.5px] font-mono-num text-[var(--text-muted)]">
              <button
                type="button"
                disabled={safePage <= 1}
                onClick={() => setPage((p) => Math.max(1, p - 1))}
                className="px-2 py-1 rounded border border-[var(--border-subtle)] bg-[var(--bg-surface)] disabled:opacity-40 cursor-pointer"
              >
                Prev
              </button>
              <span>
                Page {safePage}/{totalPages}
              </span>
              <button
                type="button"
                disabled={safePage >= totalPages}
                onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                className="px-2 py-1 rounded border border-[var(--border-subtle)] bg-[var(--bg-surface)] disabled:opacity-40 cursor-pointer"
              >
                Next
              </button>
            </div>
          )}
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          {pagedJobs.map((job) => (
            <div
              key={job.id}
              onClick={() => setSelectedJobId(job.id)}
              className={`rounded-lg border bg-[var(--bg-surface)] p-4 flex flex-col justify-between gap-3 cursor-pointer transition hover:border-[var(--text-muted)] ${selectedJobId === job.id
                ? 'border-[var(--text-primary)]'
                : 'border-[var(--border-subtle)]'
                }`}
            >
              <div className="space-y-1.5">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="text-[14px] font-semibold text-zinc-900 dark:text-zinc-100 truncate">
                      {job.role}
                    </div>
                    <div className="text-[12px] text-zinc-600 dark:text-zinc-300">
                      {job.company} · {job.location}
                    </div>
                  </div>
                  <span className="shrink-0 px-2 py-0.5 rounded text-[11px] font-mono-num font-semibold bg-emerald-50 text-emerald-700 border border-emerald-200/80 dark:bg-emerald-500/10 dark:text-emerald-300 dark:border-emerald-500/20">
                    {job.matchScore}%
                  </span>
                </div>

                <div className="flex flex-wrap items-center gap-1.5 text-[11px] text-zinc-500 dark:text-zinc-400">
                  <span className="px-1.5 py-0.5 rounded bg-stone-200/70 dark:bg-zinc-800 font-mono-num">
                    {job.source}
                  </span>
                  {(job.postedAt || job.scrapedAt) && (
                    <span className="px-1.5 py-0.5 rounded bg-stone-100 dark:bg-zinc-800/70 font-mono-num">
                      {formatRelativePosted(job.postedAt || job.scrapedAt)}
                    </span>
                  )}
                </div>

                {(() => {
                  const skillPills = (job.tags || '')
                    .split(/[,·]/)
                    .map((t) => t.replace(/^Matches:\s*/i, '').trim())
                    .filter(
                      (t) =>
                        Boolean(t) &&
                        !/^(remote|intern|internship|internships|hybrid|on-site|onsite|full-time|full time|part-time|part time|contract|freelance|fresher|entry level|entry-level|new grad|junior|india|usa|uk|europe|worldwide|anywhere|work from home|wfh|firecrawl career page|curated-feed)$/i.test(
                          t
                        )
                    )
                    .slice(0, 6);

                  if (skillPills.length === 0) return null;
                  return (
                    <div className="flex flex-wrap items-center gap-1 pt-0.5">
                      <span className="text-[10.5px] font-medium text-zinc-500 dark:text-zinc-400 mr-0.5">
                        Skills:
                      </span>
                      {skillPills.map((sk) => (
                        <span
                          key={sk}
                          className="px-1.5 py-0.5 rounded bg-stone-100 dark:bg-zinc-800 text-[10.5px] font-medium text-zinc-700 dark:text-zinc-300 border border-stone-200/70 dark:border-zinc-700/70"
                        >
                          {sk}
                        </span>
                      ))}
                    </div>
                  );
                })()}
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 pt-2.5 border-t border-stone-200/70 dark:border-zinc-800">
                <div className="flex items-center gap-2">
                  <button
                    onClick={() => handleSaveToCrm(job.id)}
                    disabled={job.savedToCrm}
                    className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-[11px] font-medium cursor-pointer ${job.savedToCrm
                      ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-500/10 dark:text-emerald-300'
                      : 'border border-stone-200 dark:border-zinc-700 bg-white dark:bg-zinc-950 hover:bg-stone-50 dark:hover:bg-zinc-800'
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
                    className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-[11px] font-medium cursor-pointer ${job.scheduledApply
                      ? 'bg-amber-50 text-amber-700 dark:bg-amber-500/10 dark:text-amber-300'
                      : 'border border-stone-200 dark:border-zinc-700 bg-white dark:bg-zinc-950 hover:bg-stone-50 dark:hover:bg-zinc-800'
                      }`}
                  >
                    <CalendarPlus className="w-3 h-3" />
                    {job.scheduledApply ? 'Scheduled' : 'Schedule Apply'}
                  </button>
                </div>

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={async (e) => {
                      e.stopPropagation();
                      await api.hideJob(job.id, true);
                      await onRefreshAll();
                    }}
                    className="p-1 rounded text-[var(--text-muted)] hover:text-[var(--text-primary)] cursor-pointer"
                    title="Hide job"
                  >
                    <EyeOff className="w-3.5 h-3.5" />
                  </button>
                  <a
                    href={job.url}
                    target="_blank"
                    rel="noreferrer"
                    onClick={(e) => e.stopPropagation()}
                    className="inline-flex items-center gap-1 text-[11px] text-[var(--text-muted)] hover:text-[var(--text-primary)]"
                  >
                    Open <ExternalLink className="w-3 h-3" />
                  </a>
                </div>
              </div>
            </div>
          ))}
        </div>

        {/* Server-Side Pagination & Accurate Counts */}
        <div className="pt-2 pb-6 flex flex-col sm:flex-row items-center justify-between gap-3 border-t border-stone-200/80 dark:border-zinc-800/80 text-[12px]">
          <div className="text-[var(--text-muted)] font-mono-num">
            Showing <strong className="text-[var(--text-primary)]">{pagedJobs.length}</strong> of{' '}
            <strong className="text-[var(--text-primary)]">{serverTotalCount}</strong> matching ·{' '}
            <strong className="text-[var(--text-primary)]">{serverTotalStored}</strong> total stored
          </div>
          {serverHasMore && (
            <button
              type="button"
              disabled={loadingMore}
              onClick={() => void loadJobsPage(serverPage + 1, true)}
              className="px-4 py-2 rounded-lg border border-stone-300 dark:border-zinc-700 bg-white dark:bg-zinc-900 text-xs font-semibold text-zinc-800 dark:text-zinc-100 hover:bg-stone-100 dark:hover:bg-zinc-800 transition cursor-pointer disabled:opacity-50"
            >
              {loadingMore ? 'Loading more...' : 'Load More (50 more)'}
            </button>
          )}
        </div>

        {/* Source Diagnostics Drawer */}
        <AnimatePresence>
          {showDiagnostics && (
            <motion.div
              key="job-diagnostics-drawer"
              initial={MOTION_VARIANTS.drawerRight.initial}
              animate={MOTION_VARIANTS.drawerRight.animate}
              exit={MOTION_VARIANTS.drawerRight.exit}
              transition={MOTION_VARIANTS.drawerRight.transition}
              className="fixed inset-y-0 right-0 z-50 w-full max-w-lg border-l border-[var(--border-subtle)] bg-[var(--bg-surface)] shadow-2xl p-5 overflow-y-auto space-y-4"
            >
              <div className="flex items-center justify-between">
                <div>
                  <h3 className="text-[15px] font-semibold text-[var(--text-primary)]">
                    Source Diagnostics &amp; Coverage
                  </h3>
                  <p className="text-[11.5px] text-[var(--text-muted)]">
                    Real-time adapter yield, errors, and restricted portals.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setShowDiagnostics(false)}
                  className="p-1 rounded text-[var(--text-muted)] hover:text-[var(--text-primary)] cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              {scanStats && (
                <div className="space-y-2">
                  <div className="grid grid-cols-3 gap-2 text-[11.5px] font-mono-num">
                    <div className="p-2.5 rounded-md border border-[var(--border-subtle)] bg-[var(--bg-app)]">
                      <div className="text-[var(--text-muted)]">Raw</div>
                      <div className="font-semibold text-[var(--text-primary)]">{scanStats.rawDiscovered}</div>
                    </div>
                    <div className="p-2.5 rounded-md border border-[var(--border-subtle)] bg-[var(--bg-app)]">
                      <div className="text-[var(--text-muted)]">Merged</div>
                      <div className="font-semibold text-[var(--text-primary)]">{scanStats.duplicatesMerged}</div>
                    </div>
                    <div className="p-2.5 rounded-md border border-[var(--border-subtle)] bg-[var(--bg-app)]">
                      <div className="text-[var(--text-muted)]">New Unique</div>
                      <div className="font-semibold text-emerald-500">{scanStats.newJobsFound}</div>
                    </div>
                  </div>
                  {(scanStats.diagnostics || []).some((d) =>
                    ['failed', 'timed_out', 'rate_limited', 'unavailable'].includes(d.status)
                  ) &&
                    !scraping && (
                      <button
                        type="button"
                        onClick={() => void handleRetryFailedSources()}
                        className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-md border border-[var(--border-subtle)] bg-[var(--bg-elevated)] text-[12px] font-medium text-[var(--text-primary)] hover:opacity-90 cursor-pointer"
                      >
                        <RefreshCw className="w-3.5 h-3.5" />
                        Retry Failed / Timed-Out Sources
                      </button>
                    )}
                </div>
              )}

              {sourceCredentials.length > 0 && (
              <div className="space-y-1.5">
                <div className="text-[11px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
                  Credential-Dependent Sources
                </div>
                {sourceCredentials.map((cred) => (
                  <div
                    key={cred.sourceId}
                    className="p-2 rounded-md border border-[var(--border-subtle)] bg-[var(--bg-app)] text-[11.5px] space-y-0.5"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-medium text-[var(--text-primary)]">{cred.sourceName}</span>
                      <span
                        className={`px-1.5 py-0.5 rounded text-[10px] font-mono-num ${
                          cred.configured
                            ? 'bg-emerald-500/15 text-emerald-500'
                            : 'bg-amber-500/15 text-amber-500'
                        }`}
                      >
                        {cred.configured ? 'Configured' : 'Not Configured'}
                      </span>
                    </div>
                    {!cred.configured && (
                      <div className="text-[11px] text-[var(--text-muted)]">
                        {cred.setupInstructions} ({cred.envVars.join(', ')})
                      </div>
                    )}
                  </div>
                ))}
              </div>
            )}

            <div className="space-y-2">
              {(scanStats?.diagnostics || restrictedSources).map((d) => (
                <div
                  key={d.sourceId}
                  className="p-2.5 rounded-md border border-[var(--border-subtle)] bg-[var(--bg-app)] text-[12px] space-y-1"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-medium text-[var(--text-primary)] truncate">
                      {d.sourceName}
                    </span>
                    <span
                      className={`px-1.5 py-0.5 rounded text-[10px] font-mono-num ${
                        d.status === 'completed' || d.status === 'working'
                          ? 'bg-emerald-500/15 text-emerald-500'
                          : d.status === 'completed_empty' || d.status === 'running'
                            ? 'bg-sky-500/15 text-sky-400'
                            : d.status === 'credential_required' || d.status === 'rate_limited' || d.status === 'timed_out'
                              ? 'bg-amber-500/15 text-amber-500'
                              : d.status === 'failed' || d.status === 'restricted' || d.status === 'unavailable'
                                ? 'bg-rose-500/15 text-rose-400'
                                : 'bg-[var(--bg-elevated)] text-[var(--text-secondary)]'
                      }`}
                    >
                      {d.status}
                    </span>
                  </div>
                  <div className="text-[11px] font-mono-num text-[var(--text-muted)]">
                    Planned: {d.queriesPlanned ?? d.queriesExecuted} · Executed: {d.queriesExecuted} · Pages: {d.pagesFetched ?? d.queriesExecuted}
                    {typeof d.durationMs === 'number' && d.durationMs > 0 ? ` · ${d.durationMs}ms` : ''}
                  </div>
                  <div className="text-[11px] font-mono-num text-[var(--text-muted)]">
                    Raw: {d.rawResults} · Relevant: {d.relevantResults} · Existing Dupes: {d.existingDuplicates ?? 0} · New: {d.uniqueResults}
                  </div>
                  {d.error && (
                    <div className="text-[11px] text-amber-500">{d.error}</div>
                  )}
                </div>
              ))}
            </div>
            </motion.div>
              )}
            </AnimatePresence>

        {/* Job Detail Drawer */}
          <AnimatePresence>
            {(() => {
              const selectedJob = jobs.find((j) => j.id === selectedJobId);
              if (!selectedJob) return null;
              return (
                <motion.div
                  key={selectedJob.id}
                  initial={MOTION_VARIANTS.drawerRight.initial}
                  animate={MOTION_VARIANTS.drawerRight.animate}
                  exit={MOTION_VARIANTS.drawerRight.exit}
                  transition={MOTION_VARIANTS.drawerRight.transition}
                  className="fixed inset-y-0 right-0 z-50 w-full max-w-md border-l border-[var(--border-subtle)] bg-[var(--bg-surface)] shadow-2xl p-5 overflow-y-auto space-y-4"
                >
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <h3 className="text-[16px] font-semibold text-[var(--text-primary)]">
                        {selectedJob.role}
                      </h3>
                      <p className="text-[13px] text-[var(--text-secondary)] mt-0.5">
                        {selectedJob.company} · {selectedJob.location}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => setSelectedJobId(null)}
                      className="p-1 rounded text-[var(--text-muted)] hover:text-[var(--text-primary)] cursor-pointer"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  </div>

                  <div className="grid grid-cols-2 gap-2 text-[12px]">
                    <div className="p-2.5 rounded-md border border-[var(--border-subtle)] bg-[var(--bg-app)]">
                      <div className="text-[11px] text-[var(--text-muted)]">Match Score</div>
                      <div className="font-semibold font-mono-num text-emerald-600 dark:text-emerald-400">
                        {selectedJob.matchScore}%
                      </div>
                    </div>
                    <div className="p-2.5 rounded-md border border-[var(--border-subtle)] bg-[var(--bg-app)]">
                      <div className="text-[11px] text-[var(--text-muted)]">Source</div>
                      <div className="font-medium text-[var(--text-primary)] truncate">
                        {selectedJob.source}
                      </div>
                    </div>
                    <div className="p-2.5 rounded-md border border-[var(--border-subtle)] bg-[var(--bg-app)]">
                      <div className="text-[11px] text-[var(--text-muted)]">Posted</div>
                      <div className="font-mono-num text-[var(--text-primary)]">
                        {selectedJob.postedAt
                          ? new Date(selectedJob.postedAt).toLocaleDateString()
                          : 'Unknown'}
                      </div>
                    </div>
                    <div className="p-2.5 rounded-md border border-[var(--border-subtle)] bg-[var(--bg-app)]">
                      <div className="text-[11px] text-[var(--text-muted)]">Scraped</div>
                      <div className="font-mono-num text-[var(--text-primary)]">
                        {new Date(selectedJob.scrapedAt).toLocaleDateString()}
                      </div>
                    </div>
                  </div>

                  {selectedJob.tags && (
                    <div className="space-y-1.5">
                      <div className="text-[11.5px] font-semibold text-[var(--text-secondary)]">
                        Skills &amp; Tags
                      </div>
                      <div className="flex flex-wrap gap-1.5">
                        {selectedJob.tags
                          .split(',')
                          .map((t) => t.trim())
                          .filter(Boolean)
                          .map((tag) => (
                            <span
                              key={tag}
                              className="px-2 py-0.5 rounded bg-[var(--bg-app)] border border-[var(--border-subtle)] text-[11px] text-[var(--text-secondary)]"
                            >
                              {tag}
                            </span>
                          ))}
                      </div>
                    </div>
                  )}

                  <div className="pt-3 border-t border-[var(--border-subtle)] flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() => handleSaveToCrm(selectedJob.id)}
                      disabled={selectedJob.savedToCrm}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-[12px] font-medium text-white disabled:opacity-50 cursor-pointer"
                      style={{ backgroundColor: 'var(--accent-color)' }}
                    >
                      <BookmarkPlus className="w-3.5 h-3.5" />
                      {selectedJob.savedToCrm ? 'Saved in CRM' : 'Save to CRM'}
                    </button>
                    <button
                      type="button"
                      onClick={() => handleScheduleApply(selectedJob.id)}
                      disabled={selectedJob.scheduledApply}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md border border-[var(--border-subtle)] bg-[var(--bg-app)] text-[12px] font-medium text-[var(--text-primary)] disabled:opacity-50 cursor-pointer"
                    >
                      <CalendarPlus className="w-3.5 h-3.5" />
                      {selectedJob.scheduledApply ? 'Scheduled' : 'Schedule Apply'}
                    </button>
                    <a
                      href={selectedJob.url}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md border border-[var(--border-subtle)] text-[12px] text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                    >
                      Open <ExternalLink className="w-3.5 h-3.5" />
                    </a>
                  </div>
                </motion.div>
              );
            })()}
          </AnimatePresence>
      </div>
    </div>
  );
}
