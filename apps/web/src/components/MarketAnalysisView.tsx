import { useState, useEffect, FormEvent, ChangeEvent } from 'react';
import { motion } from 'motion/react';
import { MOTION_SPRING } from '../lib/motion';
import {
  TrendingUp,
  Upload,
  Sparkles,
  ExternalLink,
  CheckCircle2,
  AlertCircle,
  Compass,
  Layers,
  Rocket,
  Globe,
  RefreshCw,
  Trash2,
  MoreVertical,
  Settings,
  FileText,
} from 'lucide-react';
import type {
  MarketAnalysisReportDTO,
  MarketDomainRadarDTO,
  MarketExperienceLevel,
  MarketTechStackTrendDTO,
} from '@cadence/shared';
import { api } from '../lib/api';
import { DropdownMenu, Select } from './ui';

interface MarketAnalysisViewProps {
  hasFirecrawlKey: boolean;
  hasGeminiKey: boolean;
  onOpenSettings: () => void;
}

const EXPERIENCE_OPTIONS: { value: MarketExperienceLevel; label: string }[] = [
  { value: 'student_intern', label: 'Student / Intern' },
  { value: 'fresher_0_1', label: 'Fresher / New Grad (0–1 yr)' },
  { value: 'junior_1_3', label: 'Junior Engineer (1–3 yrs)' },
  { value: 'mid_3_5', label: 'Mid-Level Engineer (3–5 yrs)' },
  { value: 'senior_5_plus', label: 'Senior / Staff (5+ yrs)' },
];

function ScoreGauge({
  label,
  value,
  strokeColor,
  subtitle,
}: {
  label: string;
  value: number;
  strokeColor: string;
  subtitle: string;
}) {
  const r = 36;
  const c = 2 * Math.PI * r;
  const pct = Math.min(100, Math.max(0, value));
  const offset = c - (pct / 100) * c;

  return (
    <div className="rounded-2xl border border-stone-200 dark:border-zinc-800 bg-[#FAF9F7] dark:bg-zinc-900/60 p-4 flex items-center gap-4">
      <div className="relative w-20 h-20 shrink-0">
        <svg viewBox="0 0 88 88" className="w-20 h-20 -rotate-90">
          <circle
            cx="44"
            cy="44"
            r={r}
            fill="none"
            stroke="currentColor"
            strokeWidth="7"
            className="text-stone-200 dark:text-zinc-800"
          />
          <circle
            cx="44"
            cy="44"
            r={r}
            fill="none"
            stroke={strokeColor}
            strokeWidth="7"
            strokeLinecap="round"
            strokeDasharray={c}
            strokeDashoffset={offset}
          />
        </svg>
        <div className="absolute inset-0 flex items-center justify-center text-sm font-bold font-mono-num text-zinc-900 dark:text-zinc-100">
          {pct}%
        </div>
      </div>
      <div className="min-w-0">
        <div className="text-xs font-semibold text-zinc-900 dark:text-zinc-100">
          {label}
        </div>
        <div className="text-[11px] text-zinc-500 dark:text-zinc-400 mt-0.5">
          {subtitle}
        </div>
      </div>
    </div>
  );
}

function DomainRadarChart({ domains }: { domains: MarketDomainRadarDTO[] }) {
  if (domains.length < 3) return null;
  const size = 300;
  const cx = size / 2;
  const cy = size / 2;
  const maxR = 102;
  const n = domains.length;

  const pointAt = (idx: number, val: number) => {
    const angle = (Math.PI * 2 * idx) / n - Math.PI / 2;
    const dist = (Math.min(100, Math.max(0, val)) / 100) * maxR;
    return {
      x: cx + dist * Math.cos(angle),
      y: cy + dist * Math.sin(angle),
    };
  };

  const toPoints = (vals: number[]) =>
    vals
      .map((v, i) => {
        const p = pointAt(i, v);
        return `${p.x.toFixed(1)},${p.y.toFixed(1)}`;
      })
      .join(' ');

  const marketPoly = toPoints(domains.map((d) => d.marketDemand));
  const userPoly = toPoints(domains.map((d) => d.userScore));

  return (
    <div className="flex flex-col items-center">
      <svg viewBox={`0 0 ${size} ${size}`} className="w-full max-w-[300px]">
        {[25, 50, 75, 100].map((ring) => (
          <polygon
            key={ring}
            points={toPoints(domains.map(() => ring))}
            fill="none"
            stroke="currentColor"
            strokeWidth="1"
            className="text-stone-200 dark:text-zinc-800"
          />
        ))}

        {domains.map((d, i) => {
          const outer = pointAt(i, 100);
          const lbl = pointAt(i, 121);
          return (
            <g key={d.domain}>
              <line
                x1={cx}
                y1={cy}
                x2={outer.x}
                y2={outer.y}
                stroke="currentColor"
                strokeWidth="1"
                className="text-stone-200 dark:text-zinc-800"
              />
              <text
                x={lbl.x}
                y={lbl.y}
                textAnchor="middle"
                dominantBaseline="middle"
                className="fill-zinc-600 dark:fill-zinc-400 text-[9.5px] font-medium"
              >
                {d.domain.length > 15 ? `${d.domain.slice(0, 14)}…` : d.domain}
              </text>
            </g>
          );
        })}

        <polygon
          points={marketPoly}
          fill="rgba(16, 185, 129, 0.16)"
          stroke="#10b981"
          strokeWidth="2"
        />
        <polygon
          points={userPoly}
          fill="rgba(99, 102, 241, 0.24)"
          stroke="#6366f1"
          strokeWidth="2"
        />
      </svg>

      <div className="flex items-center gap-4 text-[11px] text-zinc-600 dark:text-zinc-400">
        <span className="inline-flex items-center gap-1.5">
          <span className="w-2.5 h-2.5 rounded-xs bg-indigo-500" />
          Your Profile
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="w-2.5 h-2.5 rounded-xs bg-emerald-500" />
          Market Demand
        </span>
      </div>
    </div>
  );
}

function TechTrendMatrixChart({ trends }: { trends: MarketTechStackTrendDTO[] }) {
  if (trends.length === 0) return null;
  const w = 440;
  const h = 230;
  const padL = 42;
  const padR = 20;
  const padT = 18;
  const padB = 34;
  const plotW = w - padL - padR;
  const plotH = h - padT - padB;

  const horizonColor = (hz: MarketTechStackTrendDTO['horizon']) => {
    if (hz === 'learn_now') return '#10b981';
    if (hz === 'rising_2026') return '#6366f1';
    return '#f59e0b';
  };

  return (
    <div className="space-y-2">
      <svg viewBox={`0 0 ${w} ${h}`} className="w-full">
        {[0, 25, 50, 75, 100].map((v) => {
          const y = padT + plotH - (v / 100) * plotH;
          const x = padL + (v / 100) * plotW;
          return (
            <g key={v}>
              <line
                x1={padL}
                y1={y}
                x2={padL + plotW}
                y2={y}
                stroke="currentColor"
                strokeWidth="1"
                strokeDasharray="3 3"
                className="text-stone-200 dark:text-zinc-800"
              />
              <line
                x1={x}
                y1={padT}
                x2={x}
                y2={padT + plotH}
                stroke="currentColor"
                strokeWidth="1"
                strokeDasharray="3 3"
                className="text-stone-200 dark:text-zinc-800"
              />
              <text
                x={padL - 8}
                y={y + 3}
                textAnchor="end"
                className="fill-zinc-400 text-[9px] font-mono-num"
              >
                {v}
              </text>
              <text
                x={x}
                y={padT + plotH + 14}
                textAnchor="middle"
                className="fill-zinc-400 text-[9px] font-mono-num"
              >
                {v}
              </text>
            </g>
          );
        })}

        <text
          x={padL + plotW / 2}
          y={h - 4}
          textAnchor="middle"
          className="fill-zinc-500 dark:fill-zinc-400 text-[10px] font-medium"
        >
          Current Hiring Demand (%) →
        </text>
        <text
          x={12}
          y={padT + plotH / 2}
          textAnchor="middle"
          transform={`rotate(-90 12 ${padT + plotH / 2})`}
          className="fill-zinc-500 dark:fill-zinc-400 text-[10px] font-medium"
        >
          Hype / Future Growth (%) →
        </text>

        {trends.map((t, idx) => {
          const cx = padL + (Math.min(100, Math.max(5, t.demandScore)) / 100) * plotW;
          const cy = padT + plotH - (Math.min(100, Math.max(5, t.hypeScore)) / 100) * plotH;
          const radius = 7 + (t.rewardScore / 100) * 8;
          const color = horizonColor(t.horizon);
          return (
            <g key={t.stack}>
              <circle
                cx={cx}
                cy={cy}
                r={radius}
                fill={color}
                fillOpacity={0.28}
                stroke={color}
                strokeWidth="2"
              />
              <text
                x={cx}
                y={cy + 3}
                textAnchor="middle"
                className="fill-zinc-900 dark:fill-zinc-100 text-[9px] font-bold font-mono-num"
              >
                {idx + 1}
              </text>
            </g>
          );
        })}
      </svg>

      <div className="flex flex-wrap items-center gap-3 text-[11px] text-zinc-500 dark:text-zinc-400">
        <span className="inline-flex items-center gap-1.5">
          <span className="w-2.5 h-2.5 rounded-full bg-emerald-500" />
          Learn Today
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="w-2.5 h-2.5 rounded-full bg-indigo-500" />
          Rising in 2026
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="w-2.5 h-2.5 rounded-full bg-amber-500" />
          Future Bet
        </span>
        <span className="text-[10px] opacity-80">(Bubble size = Learning Reward)</span>
      </div>
    </div>
  );
}

export function MarketAnalysisView({
  hasFirecrawlKey,
  hasGeminiKey,
  onOpenSettings,
}: MarketAnalysisViewProps) {
  const [experienceLevel, setExperienceLevel] =
    useState<MarketExperienceLevel>('fresher_0_1');
  const [targetRole, setTargetRole] = useState('Full-Stack / Backend SDE');
  const [resumeText, setResumeText] = useState('');
  const [settingsResumeName, setSettingsResumeName] = useState<string | null>(null);
  const [projectsText, setProjectsText] = useState('');
  const [uploadingPdf, setUploadingPdf] = useState(false);
  const [analyzing, setAnalyzing] = useState(false);
  const [report, setReport] = useState<MarketAnalysisReportDTO | null>(null);
  const [showConfig, setShowConfig] = useState(true);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [activeTab, setActiveTab] = useState<
    'overview' | 'demand' | 'gaps' | 'roadmap' | 'projects' | 'sources'
  >('overview');
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    Promise.allSettled([api.getLatestMarketAnalysis(), api.getResume()]).then(
      ([marketRes, resumeRes]) => {
        if (marketRes.status === 'fulfilled') {
          const res = marketRes.value;
          if (res.report) {
            setReport(res.report);
            setShowConfig(false);
          }
          if (res.savedInputs) {
            setExperienceLevel(res.savedInputs.experienceLevel);
            setTargetRole(res.savedInputs.targetRole);
            setResumeText(res.savedInputs.resumeText);
            setProjectsText(res.savedInputs.projectsText);
          }
        }
        if (resumeRes.status === 'fulfilled' && resumeRes.value.resume?.rawText) {
          setSettingsResumeName(resumeRes.value.resume.fileName);
          setResumeText((prev) => prev.trim() ? prev : resumeRes.value.resume!.rawText);
        }
      },
    );
  }, []);

  async function handleResumeFile(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploadingPdf(true);
    setError(null);
    try {
      if (file.name.toLowerCase().endsWith('.pdf')) {
        const reader = new FileReader();
        const b64: string = await new Promise((resolve, reject) => {
          reader.onload = () => resolve(String(reader.result || ''));
          reader.onerror = () => reject(new Error('Failed to read PDF'));
          reader.readAsDataURL(file);
        });
        const { text } = await api.extractMarketResumePdf(b64);
        setResumeText(text);
      } else {
        const txt = await file.text();
        setResumeText(txt);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not extract resume text');
    } finally {
      setUploadingPdf(false);
      e.target.value = '';
    }
  }

  async function runMarketAnalysis() {
    if (analyzing) return;
    if (!resumeText.trim() && !settingsResumeName) {
      setShowConfig(true);
      setError('Please add your resume in Settings or below before running analysis.');
      return;
    }
    if (projectsText.trim().length < 5) {
      setShowConfig(true);
      setError('Please add a brief description of your projects below before running analysis.');
      return;
    }
    setAnalyzing(true);
    setError(null);
    try {
      const res = await api.analyzeMarket({
        experienceLevel,
        targetRole: targetRole.trim() || 'Software Engineer',
        resumeText,
        projectsText,
      });
      setReport(res.report);
      setShowConfig(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Market analysis failed');
    } finally {
      setAnalyzing(false);
    }
  }

  async function handleAnalyze(e: FormEvent) {
    e.preventDefault();
    await runMarketAnalysis();
  }

  async function handleClear() {
    if (!window.confirm('Clear your saved Market Intel evaluation and inputs?')) {
      return;
    }
    setError(null);
    await api.clearMarketAnalysis();
    setReport(null);
    setResumeText('');
    setProjectsText('');
  }

  return (
    <div className="flex-1 overflow-y-auto bg-white dark:bg-[#111113] p-4 sm:p-6 lg:p-8">
      <div className="w-full space-y-6">
        {/* Header */}
        <div className="flex flex-wrap items-center justify-between gap-4 pb-4 border-b border-stone-200 dark:border-zinc-800">
          <div>
            <div className="flex items-center gap-2">
              <TrendingUp
                className="w-5 h-5"
                style={{ color: 'var(--accent-color)' }}
              />
              <h1 className="text-[18px] font-semibold tracking-tight text-zinc-900 dark:text-zinc-100">
                Market &amp; Job Intelligence
              </h1>
            </div>
            <p className="text-[13px] text-zinc-500 dark:text-zinc-400 mt-0.5">
              Crawls live web hiring trends via Firecrawl &amp; benchmarks your experience, resume, and projects against industry standards.
            </p>
          </div>

          {/* Mobile Action Bar + Overflow Menu (matches Job Scraper) */}
          <div className="flex md:hidden items-center gap-2 w-full">
            <button
              type="button"
              disabled={analyzing}
              onClick={() => void runMarketAnalysis()}
              className="flex-1 inline-flex items-center justify-center gap-1.5 min-h-[44px] px-3.5 py-2 rounded-[8px] text-[13px] font-medium text-white hover:opacity-90 disabled:opacity-50 cursor-pointer"
              style={{ backgroundColor: 'var(--accent-color)' }}
            >
              {analyzing ? (
                <RefreshCw className="w-3.5 h-3.5 animate-spin shrink-0" />
              ) : (
                <Sparkles className="w-3.5 h-3.5 shrink-0" />
              )}
              {analyzing ? 'Analyzing Market…' : 'Run Market Analysis'}
            </button>

            <DropdownMenu
              open={mobileMenuOpen}
              onOpenChange={setMobileMenuOpen}
              title="Market Intel Actions"
              trigger={
                <button
                  type="button"
                  onClick={() => setMobileMenuOpen(true)}
                  aria-label="More market intel actions"
                  className="min-w-[44px] min-h-[44px] flex items-center justify-center rounded-[8px] border border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-primary)] cursor-pointer"
                >
                  <MoreVertical className="w-4 h-4" />
                </button>
              }
            >
              <div className="space-y-2">
                <button
                  type="button"
                  onClick={() => {
                    setMobileMenuOpen(false);
                    onOpenSettings();
                  }}
                  className="w-full min-h-[44px] px-3 rounded-[8px] border border-[var(--border-subtle)] bg-[var(--bg-app)] flex items-center gap-2 text-[13px] font-medium cursor-pointer"
                >
                  <Settings className="w-4 h-4 shrink-0" />
                  <span className="truncate">
                    API Keys (Firecrawl {hasFirecrawlKey ? '✓' : '·'} / Gemini {hasGeminiKey ? '✓' : '·'})
                  </span>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    setMobileMenuOpen(false);
                    setShowConfig((v) => !v);
                  }}
                  className="w-full min-h-[44px] px-3 rounded-[8px] border border-[var(--border-subtle)] bg-[var(--bg-app)] flex items-center gap-2 text-[13px] font-medium cursor-pointer"
                >
                  <FileText className="w-4 h-4 shrink-0" />
                  <span>
                    {settingsResumeName
                      ? `Configure Inputs (${settingsResumeName})`
                      : showConfig
                        ? 'Hide Resume & Config'
                        : 'Configure Resume & Projects'}
                  </span>
                </button>

                {(report || resumeText.trim() || projectsText.trim()) && (
                  <button
                    type="button"
                    onClick={() => {
                      setMobileMenuOpen(false);
                      void handleClear();
                    }}
                    className="w-full min-h-[44px] px-3 rounded-[8px] border border-rose-500/30 bg-rose-500/10 text-rose-600 dark:text-rose-400 flex items-center gap-2 text-[13px] font-medium cursor-pointer"
                  >
                    <Trash2 className="w-4 h-4 shrink-0" />
                    <span>Clear Evaluation</span>
                  </button>
                )}
              </div>
            </DropdownMenu>
          </div>

          {/* Desktop Action Toolbar */}
          <div className="hidden md:flex items-center gap-2">
            {report && (
              <button
                type="button"
                onClick={() => setShowConfig((v) => !v)}
                className="px-3 py-1.5 rounded-md text-xs font-medium border border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-primary)] hover:bg-[var(--bg-elevated)] cursor-pointer"
              >
                {showConfig ? 'Hide Config' : 'Configure & Re-run'}
              </button>
            )}
            {(report || resumeText.trim() || projectsText.trim()) && (
              <button
                type="button"
                onClick={handleClear}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium border border-rose-200/80 dark:border-rose-500/30 bg-rose-50/70 dark:bg-rose-500/10 text-rose-600 dark:text-rose-400 hover:bg-rose-100 dark:hover:bg-rose-500/20 cursor-pointer"
                title="Clear Market Intel evaluation"
              >
                <Trash2 className="w-3.5 h-3.5" />
                Clear
              </button>
            )}
            <button
              type="button"
              onClick={onOpenSettings}
              className="px-3 py-1.5 rounded-lg text-xs font-medium border border-stone-200 dark:border-zinc-800 bg-[#FAF9F7] dark:bg-zinc-900 hover:bg-stone-100 dark:hover:bg-zinc-800 cursor-pointer"
            >
              Firecrawl: {hasFirecrawlKey ? 'Connected ✓' : 'Set Key'} · Gemini:{' '}
              {hasGeminiKey ? 'Connected ✓' : 'Set Key'}
            </button>
          </div>
        </div>

        {/* Collapsible Input Form */}
        {showConfig && (
        <form
          onSubmit={handleAnalyze}
          className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5 space-y-4"
        >
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium text-zinc-600 dark:text-zinc-400 mb-1">
                Experience Level
              </label>
              <Select
                label="Experience Level"
                value={experienceLevel}
                onChange={(val) => setExperienceLevel(val as MarketExperienceLevel)}
                options={EXPERIENCE_OPTIONS}
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-zinc-600 dark:text-zinc-400 mb-1">
                Target Role / Track
              </label>
              <input
                type="text"
                required
                value={targetRole}
                onChange={(e) => setTargetRole(e.target.value)}
                placeholder="e.g., Full-Stack SDE, AI Engineer, Backend Developer"
                className="w-full px-3 py-2 rounded-lg border border-stone-200 dark:border-zinc-700 bg-white dark:bg-zinc-950 text-xs text-zinc-900 dark:text-zinc-100"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            <div>
              <div className="flex items-center justify-between mb-1">
                <label className="text-xs font-medium text-zinc-600 dark:text-zinc-400">
                  Your Resume
                </label>
                {!settingsResumeName && (
                  <label className="inline-flex items-center gap-1 text-[11px] font-medium text-indigo-600 dark:text-indigo-400 hover:underline cursor-pointer">
                    <Upload className="w-3 h-3" />
                    {uploadingPdf ? 'Extracting PDF…' : 'Upload PDF/TXT'}
                    <input
                      type="file"
                      accept=".pdf,.txt,.md"
                      onChange={handleResumeFile}
                      className="hidden"
                      disabled={uploadingPdf}
                    />
                  </label>
                )}
              </div>
              {settingsResumeName ? (
                <div className="rounded-lg border border-emerald-500/30 bg-emerald-500/5 px-3 py-3 flex items-center justify-between gap-2">
                  <div className="min-w-0">
                    <div className="text-xs font-medium text-zinc-900 dark:text-zinc-100 truncate">
                      Using resume from Settings: {settingsResumeName}
                    </div>
                    <div className="text-[11px] text-zinc-500 dark:text-zinc-400 mt-0.5">
                      Automatically synced with your profile.
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={onOpenSettings}
                    className="shrink-0 px-2.5 py-1.5 rounded-md border border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[11px] font-medium text-zinc-700 dark:text-zinc-200 hover:bg-[var(--bg-elevated)] cursor-pointer"
                  >
                    Manage
                  </button>
                </div>
              ) : (
                <textarea
                  rows={5}
                  required
                  minLength={10}
                  value={resumeText}
                  onChange={(e) => setResumeText(e.target.value)}
                  placeholder="Paste your resume content (skills, coursework, internships, tools)..."
                  className="w-full px-3 py-2 rounded-lg border border-stone-200 dark:border-zinc-700 bg-white dark:bg-zinc-950 text-xs text-zinc-900 dark:text-zinc-100"
                />
              )}
            </div>

            <div>
              <label className="block text-xs font-medium text-zinc-600 dark:text-zinc-400 mb-1">
                Your Projects &amp; Tech Stack Used
              </label>
              <textarea
                rows={5}
                required
                minLength={5}
                value={projectsText}
                onChange={(e) => setProjectsText(e.target.value)}
                placeholder="Describe your top 2-4 projects, architecture, databases, deployments, and tech stack..."
                className="w-full px-3 py-2 rounded-lg border border-stone-200 dark:border-zinc-700 bg-white dark:bg-zinc-950 text-xs text-zinc-900 dark:text-zinc-100"
              />
            </div>
          </div>

          {error && (
            <div className="px-3 py-2 rounded-lg text-xs font-medium bg-rose-50 text-rose-700 border border-rose-200 dark:bg-rose-500/10 dark:text-rose-300 dark:border-rose-500/20">
              {error}
            </div>
          )}

          <div className="flex flex-wrap items-center justify-between gap-3">
            <span className="text-[11px] text-zinc-500 dark:text-zinc-400">
              {hasFirecrawlKey
                ? 'Live Firecrawl web search + markdown scraping enabled.'
                : 'Tip: Add your Firecrawl API key in Settings for deep live web crawling.'}
            </span>
            <button
              type="submit"
              disabled={analyzing}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-lg text-xs font-semibold text-white shadow-xs hover:opacity-90 disabled:opacity-50 cursor-pointer"
              style={{ backgroundColor: 'var(--accent-color)' }}
            >
              {analyzing ? (
                <RefreshCw className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <Sparkles className="w-3.5 h-3.5" />
              )}
              {analyzing
                ? 'Crawling Internet & Analyzing…'
                : 'Run Market & Skill Analysis'}
            </button>
          </div>
        </form>
        )}

        {/* Research Workspace */}
        {report && (
          <div className="space-y-5">
            <div className="inline-flex flex-wrap rounded-md border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-0.5">
              {(
                [
                  { id: "overview", label: "Overview" },
                  { id: "demand", label: "Skill Demand" },
                  { id: "gaps", label: "Skill Gaps" },
                  { id: "roadmap", label: "Career Roadmap" },
                  { id: "projects", label: "Project Recommendations" },
                  { id: "sources", label: `Sources (${report.crawledSources.length})` },
                ] as const
              ).map((tab) => {
                const active = activeTab === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setActiveTab(tab.id)}
                    className={`relative px-3 py-1 rounded text-[12px] font-medium cursor-pointer transition-colors ${
                      active
                        ? "text-[var(--text-primary)]"
                        : "text-[var(--text-muted)] hover:text-[var(--text-primary)]"
                    }`}
                  >
                    {active && (
                      <motion.span
                        layoutId="market-tab-pill"
                        transition={MOTION_SPRING.snappy}
                        className="absolute inset-0 rounded bg-[var(--bg-elevated)]"
                      />
                    )}
                    <span className="relative z-10">{tab.label}</span>
                  </button>
                );
              })}
            </div>

            {activeTab === "overview" && (
              <div className="space-y-5">
                <div className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5 space-y-2">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <Compass className="w-4 h-4" style={{ color: "var(--accent-color)" }} />
                      <h2 className="text-sm font-semibold text-[var(--text-primary)]">
                        Executive Assessment · {report.targetRole}
                      </h2>
                    </div>
                    <div className="flex flex-wrap items-center gap-2 text-[11px] text-[var(--text-muted)]">
                      <span>Generated: {new Date(report.generatedAt).toLocaleDateString()}</span>
                      <span>·</span>
                      <span>{report.crawledSources.length} sources</span>
                      <span>·</span>
                      <span className="px-2 py-0.5 rounded bg-[var(--bg-elevated)] text-[var(--text-secondary)] font-medium">
                        {report.analyzedBy === "gemini" ? "AI Synthesis" : "Heuristic Benchmark"}
                      </span>
                    </div>
                  </div>
                  <p className="text-xs text-[var(--text-secondary)] leading-relaxed">
                    {report.summary}
                  </p>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                  <ScoreGauge
                    label="Market Readiness (Heuristic)"
                    value={report.readinessScore}
                    strokeColor="#0d9488"
                    subtitle="Estimated alignment from resume & crawled sources"
                  />
                  <ScoreGauge
                    label="Skill Alignment (Heuristic)"
                    value={report.marketAlignmentScore}
                    strokeColor="#10b981"
                    subtitle="Overlap with observed in-demand stacks"
                  />
                  <ScoreGauge
                    label="Project Depth (Heuristic)"
                    value={report.projectDepthScore}
                    strokeColor="#f59e0b"
                    subtitle="Estimated architecture & production signal"
                  />
                </div>
              </div>
            )}

            {activeTab === "demand" && (
              <div className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5 space-y-3">
                <h3 className="text-sm font-semibold text-[var(--text-primary)]">
                  Observed Technology Demand &amp; Stack Trends
                </h3>
                <div className="space-y-2.5">
                  {report.techTrends.map((t) => (
                    <div key={t.stack} className="space-y-1">
                      <div className="flex items-center justify-between text-[12px]">
                        <span className="font-medium text-[var(--text-primary)]">{t.stack}</span>
                        <span className="text-[11px] font-mono-num text-[var(--text-muted)]">
                          Demand {t.demandScore}% · Hype {t.hypeScore}% · {t.horizon.replace("_", " ")}
                        </span>
                      </div>
                      <div className="w-full h-2 rounded-full bg-[var(--bg-elevated)] overflow-hidden">
                        <div
                          className="h-full rounded-full"
                          style={{
                            width: `${Math.min(100, Math.max(0, t.demandScore))}%`,
                            backgroundColor: "var(--accent-color)",
                          }}
                        />
                      </div>
                      <p className="text-[11px] text-[var(--text-muted)]">{t.whyLearn}</p>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {activeTab === "gaps" && (
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                <div className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5 space-y-3">
                  <div className="flex items-center gap-2">
                    <CheckCircle2 className="w-4 h-4 text-emerald-500" />
                    <h3 className="text-sm font-semibold text-[var(--text-primary)]">
                      Demonstrated Skills ({report.strongSkills.length})
                    </h3>
                  </div>
                  <div className="space-y-2">
                    {report.strongSkills.map((s) => (
                      <div
                        key={s.skill}
                        className="p-2.5 rounded-md border border-[var(--border-subtle)] bg-[var(--bg-app)] space-y-1"
                      >
                        <div className="flex items-center justify-between text-[12px]">
                          <span className="font-semibold text-[var(--text-primary)]">{s.skill}</span>
                          <span className="text-[11px] font-mono-num text-emerald-600 dark:text-emerald-400">
                            Demand {s.marketDemand}%
                          </span>
                        </div>
                        <p className="text-[11px] text-[var(--text-muted)]">{s.reason}</p>
                      </div>
                    ))}
                  </div>
                </div>

                <div className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5 space-y-3">
                  <div className="flex items-center gap-2">
                    <AlertCircle className="w-4 h-4 text-amber-500" />
                    <h3 className="text-sm font-semibold text-[var(--text-primary)]">
                      Missing / Needs Improvement ({report.skillsToGain.length})
                    </h3>
                  </div>
                  <div className="space-y-2">
                    {report.skillsToGain.map((s) => (
                      <div
                        key={s.skill}
                        className="p-2.5 rounded-md border border-[var(--border-subtle)] bg-[var(--bg-app)] space-y-1"
                      >
                        <div className="flex items-center justify-between text-[12px]">
                          <span className="font-semibold text-[var(--text-primary)]">{s.skill}</span>
                          <span className="text-[11px] font-mono-num text-amber-600 dark:text-amber-400">
                            {s.status} · Demand {s.marketDemand}%
                          </span>
                        </div>
                        <p className="text-[11px] text-[var(--text-muted)]">{s.reason}</p>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            )}

            {activeTab === "roadmap" && (
              <div className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5 space-y-3">
                <div className="flex items-center gap-2">
                  <Rocket className="w-4 h-4 text-emerald-500" />
                  <h3 className="text-sm font-semibold text-[var(--text-primary)]">
                    Prioritized Career Roadmap &amp; Hiring Outlook
                  </h3>
                </div>
                <ul className="space-y-2">
                  {report.futureOfHiring.map((item, i) => (
                    <li
                      key={i}
                      className="p-2.5 rounded-md border border-[var(--border-subtle)] bg-[var(--bg-app)] text-xs text-[var(--text-secondary)] flex items-start gap-2"
                    >
                      <span className="px-1.5 py-0.5 rounded bg-[var(--bg-elevated)] text-[10px] font-mono-num text-[var(--text-primary)] shrink-0">
                        #{i + 1}
                      </span>
                      <span>{item}</span>
                    </li>
                  ))}
                </ul>
              </div>
            )}

            {activeTab === "projects" && (
              <div className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5 space-y-3">
                <div className="flex items-center gap-2">
                  <Sparkles className="w-4 h-4 text-amber-500" />
                  <h3 className="text-sm font-semibold text-[var(--text-primary)]">
                    Project Recommendations
                  </h3>
                </div>
                <ul className="space-y-2">
                  {report.projectRecommendations.map((item, i) => (
                    <li
                      key={i}
                      className="p-2.5 rounded-md border border-[var(--border-subtle)] bg-[var(--bg-app)] text-xs text-[var(--text-secondary)] flex items-start gap-2"
                    >
                      <span className="w-1.5 h-1.5 rounded-full bg-amber-500 mt-1.5 shrink-0" />
                      <span>{item}</span>
                    </li>
                  ))}
                </ul>
              </div>
            )}

            {activeTab === "sources" && (
              <div className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5 space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <Globe className="w-4 h-4 text-[var(--text-muted)]" />
                    <h3 className="text-sm font-semibold text-[var(--text-primary)]">
                      Crawled Market Sources ({report.crawledSources.length})
                    </h3>
                  </div>
                  <span className="text-[11px] text-[var(--text-muted)]">
                    Collected {new Date(report.generatedAt).toLocaleString()}
                  </span>
                </div>
                {report.crawledSources.length === 0 ? (
                  <p className="text-xs text-[var(--text-muted)]">
                    No external URLs were crawled for this run.
                  </p>
                ) : (
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
                    {report.crawledSources.map((src) => (
                      <a
                        key={src.url}
                        href={src.url}
                        target="_blank"
                        rel="noreferrer"
                        className="p-2.5 rounded-md border border-[var(--border-subtle)] bg-[var(--bg-app)] hover:bg-[var(--bg-elevated)] flex items-center justify-between gap-2 transition"
                      >
                        <div className="min-w-0">
                          <div className="text-xs font-medium text-[var(--text-primary)] truncate">
                            {src.title}
                          </div>
                          <div className="text-[10px] text-[var(--text-muted)] truncate">
                            {src.url}
                          </div>
                        </div>
                        <ExternalLink className="w-3.5 h-3.5 text-[var(--text-muted)] shrink-0" />
                      </a>
                    ))}
                  </div>
                )}
              </div>
            )}

            <div className="hidden">
              <DomainRadarChart domains={report.domainRadar} />
              <TechTrendMatrixChart trends={report.techTrends} />
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
