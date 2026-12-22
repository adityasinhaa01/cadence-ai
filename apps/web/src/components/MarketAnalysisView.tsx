import { useState, useEffect, FormEvent, ChangeEvent } from 'react';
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
} from 'lucide-react';
import type {
  MarketAnalysisReportDTO,
  MarketDomainRadarDTO,
  MarketExperienceLevel,
  MarketTechStackTrendDTO,
} from '@cadence/shared';
import { api } from '../lib/api';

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
  const [projectsText, setProjectsText] = useState('');
  const [uploadingPdf, setUploadingPdf] = useState(false);
  const [analyzing, setAnalyzing] = useState(false);
  const [report, setReport] = useState<MarketAnalysisReportDTO | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    api
      .getLatestMarketAnalysis()
      .then((res) => {
        if (res.report) setReport(res.report);
        if (res.savedInputs) {
          setExperienceLevel(res.savedInputs.experienceLevel);
          setTargetRole(res.savedInputs.targetRole);
          setResumeText(res.savedInputs.resumeText);
          setProjectsText(res.savedInputs.projectsText);
        }
      })
      .catch(() => {
        // ignore initial load error
      });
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

  async function handleAnalyze(e: FormEvent) {
    e.preventDefault();
    if (analyzing) return;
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
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Market analysis failed');
    } finally {
      setAnalyzing(false);
    }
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

          <div className="flex items-center gap-2">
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

        {/* Input Form */}
        <form
          onSubmit={handleAnalyze}
          className="rounded-2xl border border-stone-200 dark:border-zinc-800 bg-[#FAF9F7] dark:bg-zinc-900/60 p-5 space-y-4"
        >
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium text-zinc-600 dark:text-zinc-400 mb-1">
                Experience Level
              </label>
              <select
                value={experienceLevel}
                onChange={(e) =>
                  setExperienceLevel(e.target.value as MarketExperienceLevel)
                }
                className="w-full px-3 py-2 rounded-lg border border-stone-200 dark:border-zinc-700 bg-white dark:bg-zinc-950 text-xs text-zinc-900 dark:text-zinc-100"
              >
                {EXPERIENCE_OPTIONS.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </select>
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
                  Your Resume (Paste text or upload PDF)
                </label>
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
              </div>
              <textarea
                rows={5}
                required
                minLength={10}
                value={resumeText}
                onChange={(e) => setResumeText(e.target.value)}
                placeholder="Paste your resume content (skills, coursework, internships, tools)..."
                className="w-full px-3 py-2 rounded-lg border border-stone-200 dark:border-zinc-700 bg-white dark:bg-zinc-950 text-xs text-zinc-900 dark:text-zinc-100"
              />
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

        {/* Graphical Dashboard */}
        {report && (
          <div className="space-y-6">
            {/* Summary Banner */}
            <div className="rounded-2xl border border-stone-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 p-5 space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <Compass className="w-4 h-4 text-indigo-500" />
                  <h2 className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">
                    Executive Market Assessment · {report.targetRole}
                  </h2>
                </div>
                <div className="flex items-center gap-2 text-[11px]">
                  <span className="px-2 py-0.5 rounded-full bg-indigo-500/15 text-indigo-600 dark:text-indigo-300 font-medium">
                    {report.usedFirecrawl ? 'Firecrawl Live Crawl' : 'Live Tech Feed'}
                  </span>
                  <span className="px-2 py-0.5 rounded-full bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 font-medium">
                    {report.analyzedBy === 'gemini' ? 'Gemini AI' : 'Benchmark Engine'}
                  </span>
                </div>
              </div>
              <p className="text-xs text-zinc-600 dark:text-zinc-300 leading-relaxed">
                {report.summary}
              </p>
            </div>

            {/* 3 Score Gauges */}
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              <ScoreGauge
                label="Overall Market Readiness"
                value={report.readinessScore}
                strokeColor="#6366f1"
                subtitle="Combined hiring readiness for your level"
              />
              <ScoreGauge
                label="Skill Alignment"
                value={report.marketAlignmentScore}
                strokeColor="#10b981"
                subtitle="Overlap with live in-demand stacks"
              />
              <ScoreGauge
                label="Project Depth Score"
                value={report.projectDepthScore}
                strokeColor="#f59e0b"
                subtitle="Architecture & production signal"
              />
            </div>

            {/* Radar + Demand vs Hype Matrix */}
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
              <div className="rounded-2xl border border-stone-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 p-5 space-y-3">
                <div>
                  <h3 className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">
                    Profile vs. Market Demand Radar
                  </h3>
                  <p className="text-[11px] text-zinc-500 dark:text-zinc-400">
                    Compares your current coverage against live hiring expectations across 6 domains.
                  </p>
                </div>
                <DomainRadarChart domains={report.domainRadar} />
              </div>

              <div className="rounded-2xl border border-stone-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 p-5 space-y-3">
                <div>
                  <h3 className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">
                    Tech Stack Demand vs. Hype Matrix
                  </h3>
                  <p className="text-[11px] text-zinc-500 dark:text-zinc-400">
                    Top-right stacks offer the highest immediate demand and future growth reward.
                  </p>
                </div>
                <TechTrendMatrixChart trends={report.techTrends} />
              </div>
            </div>

            {/* Skill Gap Bar Chart + Strong Skills */}
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
              {/* Skills to Gain */}
              <div className="rounded-2xl border border-stone-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 p-5 space-y-4">
                <div className="flex items-center gap-2">
                  <AlertCircle className="w-4 h-4 text-amber-500" />
                  <div>
                    <h3 className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">
                      Priority Skills to Gain (Hiring ROI)
                    </h3>
                    <p className="text-[11px] text-zinc-500 dark:text-zinc-400">
                      Market demand bar vs. your current level
                    </p>
                  </div>
                </div>

                <div className="space-y-3">
                  {report.skillsToGain.map((s) => (
                    <div key={s.skill} className="space-y-1">
                      <div className="flex items-center justify-between text-xs">
                        <span className="font-semibold text-zinc-800 dark:text-zinc-100">
                          {s.skill}{' '}
                          <span className="text-[10px] font-normal text-zinc-400">
                            · {s.category}
                          </span>
                        </span>
                        <span className="font-mono-num text-[11px] text-emerald-600 dark:text-emerald-400 font-semibold">
                          Demand {s.marketDemand}% · Hype {s.hypeScore}%
                        </span>
                      </div>
                      <div className="relative w-full h-2.5 rounded-full bg-stone-200 dark:bg-zinc-800 overflow-hidden">
                        <div
                          className="absolute inset-y-0 left-0 rounded-full bg-emerald-500/35"
                          style={{ width: `${s.marketDemand}%` }}
                        />
                        <div
                          className="absolute inset-y-0 left-0 rounded-full bg-indigo-500"
                          style={{ width: `${s.userLevel}%` }}
                        />
                      </div>
                      {s.reason && (
                        <p className="text-[11px] text-zinc-500 dark:text-zinc-400">
                          {s.reason}
                        </p>
                      )}
                    </div>
                  ))}
                </div>
              </div>

              {/* Strong Skills */}
              <div className="rounded-2xl border border-stone-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 p-5 space-y-4">
                <div className="flex items-center gap-2">
                  <CheckCircle2 className="w-4 h-4 text-emerald-500" />
                  <div>
                    <h3 className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">
                      Your Market-Validated Strengths
                    </h3>
                    <p className="text-[11px] text-zinc-500 dark:text-zinc-400">
                      Skills already present in your resume &amp; projects
                    </p>
                  </div>
                </div>

                {report.strongSkills.length === 0 ? (
                  <p className="text-xs text-zinc-400">
                    Add more technical stack details to your resume/projects to surface matched skills.
                  </p>
                ) : (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    {report.strongSkills.map((s) => (
                      <div
                        key={s.skill}
                        className="p-3 rounded-xl border border-stone-200/80 dark:border-zinc-800 bg-[#FAF9F7] dark:bg-zinc-950/60 space-y-1.5"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-xs font-semibold text-zinc-900 dark:text-zinc-100 truncate">
                            {s.skill}
                          </span>
                          <span className="px-1.5 py-0.5 rounded text-[10px] font-mono-num font-semibold bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 shrink-0">
                            {s.marketDemand}%
                          </span>
                        </div>
                        <div className="w-full h-1.5 rounded-full bg-stone-200 dark:bg-zinc-800 overflow-hidden">
                          <div
                            className="h-full rounded-full bg-emerald-500"
                            style={{ width: `${s.marketDemand}%` }}
                          />
                        </div>
                        {s.reason && (
                          <p className="text-[10px] text-zinc-500 dark:text-zinc-400 line-clamp-2">
                            {s.reason}
                          </p>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>

            {/* Most Rewarding Tech Stacks to Learn Today */}
            <div className="rounded-2xl border border-stone-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 p-5 space-y-3">
              <div className="flex items-center gap-2">
                <Layers className="w-4 h-4 text-indigo-500" />
                <h3 className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">
                  Most Rewarding Tech Stacks to Learn Today
                </h3>
              </div>
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
                {report.techTrends.map((t, idx) => (
                  <div
                    key={t.stack}
                    className="p-3.5 rounded-xl border border-stone-200/80 dark:border-zinc-800 bg-[#FAF9F7] dark:bg-zinc-950/60 space-y-2"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <span className="text-xs font-semibold text-zinc-900 dark:text-zinc-100">
                        {idx + 1}. {t.stack}
                      </span>
                      <span className="px-2 py-0.5 rounded-full text-[10px] font-mono-num font-semibold bg-indigo-500/15 text-indigo-600 dark:text-indigo-300 shrink-0">
                        Reward {t.rewardScore}%
                      </span>
                    </div>
                    <p className="text-[11px] text-zinc-600 dark:text-zinc-300 leading-relaxed">
                      {t.whyLearn}
                    </p>
                  </div>
                ))}
              </div>
            </div>

            {/* Future of Hiring + Project Recommendations */}
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
              <div className="rounded-2xl border border-stone-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 p-5 space-y-3">
                <div className="flex items-center gap-2">
                  <Rocket className="w-4 h-4 text-emerald-500" />
                  <h3 className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">
                    Future of IT &amp; Hiring Outlook
                  </h3>
                </div>
                <ul className="space-y-2">
                  {report.futureOfHiring.map((item, i) => (
                    <li
                      key={i}
                      className="text-xs text-zinc-600 dark:text-zinc-300 flex items-start gap-2"
                    >
                      <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 mt-1.5 shrink-0" />
                      <span>{item}</span>
                    </li>
                  ))}
                </ul>
              </div>

              <div className="rounded-2xl border border-stone-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 p-5 space-y-3">
                <div className="flex items-center gap-2">
                  <Sparkles className="w-4 h-4 text-amber-500" />
                  <h3 className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">
                    Project Upgrade Recommendations
                  </h3>
                </div>
                <ul className="space-y-2">
                  {report.projectRecommendations.map((item, i) => (
                    <li
                      key={i}
                      className="text-xs text-zinc-600 dark:text-zinc-300 flex items-start gap-2"
                    >
                      <span className="w-1.5 h-1.5 rounded-full bg-amber-500 mt-1.5 shrink-0" />
                      <span>{item}</span>
                    </li>
                  ))}
                </ul>
              </div>
            </div>

            {/* Crawled Web Sources */}
            {report.crawledSources.length > 0 && (
              <div className="rounded-2xl border border-stone-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 p-5 space-y-3">
                <div className="flex items-center gap-2">
                  <Globe className="w-4 h-4 text-zinc-500" />
                  <h3 className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">
                    Live Crawled Market Sources ({report.crawledSources.length})
                  </h3>
                </div>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
                  {report.crawledSources.map((src) => (
                    <a
                      key={src.url}
                      href={src.url}
                      target="_blank"
                      rel="noreferrer"
                      className="p-2.5 rounded-xl border border-stone-200/80 dark:border-zinc-800 hover:bg-[#FAF9F7] dark:hover:bg-zinc-800/60 flex items-center justify-between gap-2 transition"
                    >
                      <div className="min-w-0">
                        <div className="text-xs font-medium text-zinc-800 dark:text-zinc-200 truncate">
                          {src.title}
                        </div>
                        <div className="text-[10px] text-zinc-400 truncate">
                          {src.url}
                        </div>
                      </div>
                      <ExternalLink className="w-3.5 h-3.5 text-zinc-400 shrink-0" />
                    </a>
                  ))}
                </div>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
