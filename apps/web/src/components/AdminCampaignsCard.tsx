import { useEffect, useState } from 'react';
import { BellRing, Eye, History, Send } from 'lucide-react';
import { api } from '../lib/api';

type CampaignType = 'app_update' | 'verification_reminder';
type Milestone = 'grace_start' | 'days_3' | 'days_1' | 'expired';

export function AdminCampaignsCard() {
  const [type, setType] = useState<CampaignType>('app_update');
  const [targetVersion, setTargetVersion] = useState('0.1.6');
  const [milestone, setMilestone] = useState<Milestone>('grace_start');
  const [confirmed, setConfirmed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [preview, setPreview] = useState<{
    dedupeKey: string;
    title: string;
    body: string;
    eligibleUsers: number;
    eligibleDevices: number;
    skippedAlreadySent: number;
    skippedIneligible: number;
    updateFirstFallbackUsers: number;
  } | null>(null);
  const [sendMsg, setSendMsg] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [history, setHistory] = useState<
    Array<{
      dedupeKey: string;
      title: string;
      total: number;
      sent: number;
      failed: number;
      lastSentAt: string;
    }>
  >([]);

  const loadHistory = async () => {
    try {
      const res = await api.getAdminCampaignHistory();
      setHistory(res.history);
    } catch {
      // ignore
    }
  };

  useEffect(() => {
    void loadHistory();
  }, []);

  const handlePreview = async () => {
    setBusy(true);
    setError(null);
    setSendMsg(null);
    setConfirmed(false);
    try {
      const res = await api.previewAdminCampaign({
        type,
        targetVersion: type === 'app_update' ? targetVersion.trim() : undefined,
        milestone: type === 'verification_reminder' ? milestone : undefined,
      });
      setPreview(res.preview);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Preview failed.');
    } finally {
      setBusy(false);
    }
  };

  const handleSend = async () => {
    if (!preview || !confirmed || busy) return;
    setBusy(true);
    setError(null);
    setSendMsg(null);
    try {
      const res = await api.sendAdminCampaign({
        type,
        targetVersion: type === 'app_update' ? targetVersion.trim() : undefined,
        milestone: type === 'verification_reminder' ? milestone : undefined,
        confirm: true,
      });
      if (res.result.error) {
        setError(res.result.error);
      } else {
        setSendMsg(
          `Campaign complete: ${res.result.sent} sent, ${res.result.failed} failed, ${res.result.deactivatedTokens} stale tokens deactivated.`
        );
      }
      setConfirmed(false);
      await loadHistory();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Campaign send failed.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="rounded-2xl border border-stone-200 dark:border-zinc-800 bg-[#FAF9F7] dark:bg-[#161618] p-4 space-y-3">
      <div className="flex items-center gap-2">
        <BellRing className="w-4 h-4 text-emerald-500" />
        <div>
          <h2 className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">
            Targeted FCM Campaigns
          </h2>
          <p className="text-[11px] text-zinc-500 dark:text-zinc-400">
            Preview exact recipients, confirm explicitly, and track persistent deduplicated delivery.
          </p>
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <select
          value={type}
          onChange={(e) => {
            setType(e.target.value as CampaignType);
            setPreview(null);
            setConfirmed(false);
          }}
          className="px-3 py-2 rounded-lg border border-stone-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 text-xs"
        >
          <option value="app_update">App Update (outdated devices only)</option>
          <option value="verification_reminder">Email Verification Reminder (unverified only)</option>
        </select>

        {type === 'app_update' ? (
          <input
            type="text"
            value={targetVersion}
            onChange={(e) => {
              setTargetVersion(e.target.value);
              setPreview(null);
              setConfirmed(false);
            }}
            placeholder="0.1.6"
            className="w-28 px-3 py-2 rounded-lg border border-stone-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 text-xs font-mono-num"
          />
        ) : (
          <select
            value={milestone}
            onChange={(e) => {
              setMilestone(e.target.value as Milestone);
              setPreview(null);
              setConfirmed(false);
            }}
            className="px-3 py-2 rounded-lg border border-stone-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 text-xs"
          >
            <option value="grace_start">Grace Period Start</option>
            <option value="days_3">3 Days Remaining</option>
            <option value="days_1">1 Day Remaining</option>
            <option value="expired">Expired</option>
          </select>
        )}

        <button
          type="button"
          disabled={busy}
          onClick={() => void handlePreview()}
          className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-stone-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 text-xs font-medium hover:bg-stone-100 dark:hover:bg-zinc-800 cursor-pointer disabled:opacity-50"
        >
          <Eye className="w-3.5 h-3.5" />
          Preview Recipients
        </button>
      </div>

      {error && (
        <div role="alert" className="px-3 py-2 rounded-lg text-xs border border-rose-500/30 bg-rose-500/10 text-rose-600 dark:text-rose-300">
          {error}
        </div>
      )}
      {sendMsg && (
        <div role="status" className="px-3 py-2 rounded-lg text-xs border border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300">
          {sendMsg}
        </div>
      )}

      {preview && (
        <div className="p-3 rounded-xl border border-stone-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 space-y-2 text-xs">
          <div className="font-semibold text-zinc-900 dark:text-zinc-100">{preview.title}</div>
          <div className="text-[11px] text-zinc-500 dark:text-zinc-400">{preview.body}</div>
          <div className="flex flex-wrap gap-3 text-[11px] font-mono-num text-zinc-600 dark:text-zinc-300 pt-1">
            <span>Eligible users: <strong>{preview.eligibleUsers}</strong></span>
            <span>Devices: <strong>{preview.eligibleDevices}</strong></span>
            <span>Already sent: <strong>{preview.skippedAlreadySent}</strong></span>
            <span>Ineligible: <strong>{preview.skippedIneligible}</strong></span>
            {preview.updateFirstFallbackUsers > 0 && (
              <span>Update-first fallback: <strong>{preview.updateFirstFallbackUsers}</strong></span>
            )}
          </div>
          <label className="flex items-center gap-2 pt-1 text-[11px] text-zinc-700 dark:text-zinc-300 cursor-pointer">
            <input
              type="checkbox"
              checked={confirmed}
              onChange={(e) => setConfirmed(e.target.checked)}
            />
            I confirm sending this FCM campaign to {preview.eligibleUsers} user(s) ({preview.eligibleDevices} device(s)).
          </label>
          <button
            type="button"
            disabled={!confirmed || busy || preview.eligibleDevices === 0}
            onClick={() => void handleSend()}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold text-white cursor-pointer disabled:opacity-50"
            style={{ backgroundColor: 'var(--accent-color)' }}
          >
            <Send className="w-3.5 h-3.5" />
            Send Campaign
          </button>
        </div>
      )}

      {history.length > 0 && (
        <div className="pt-2 border-t border-stone-200 dark:border-zinc-800 space-y-1.5">
          <div className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-zinc-500 dark:text-zinc-400">
            <History className="w-3.5 h-3.5" />
            Campaign History
          </div>
          <div className="space-y-1">
            {history.map((h) => (
              <div
                key={h.dedupeKey}
                className="flex flex-wrap items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg bg-white dark:bg-zinc-900 border border-stone-200 dark:border-zinc-800 text-[11px]"
              >
                <span className="font-mono-num text-zinc-700 dark:text-zinc-200 truncate">
                  {h.dedupeKey}
                </span>
                <span className="font-mono-num text-zinc-500 dark:text-zinc-400">
                  {h.sent}/{h.total} sent · {h.failed} failed
                </span>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
