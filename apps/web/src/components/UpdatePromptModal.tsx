import React, { useEffect, useState } from 'react';
import { Download, RefreshCw, X } from 'lucide-react';
import type { VersionInfoDTO } from '@cadence/shared';
import { api } from '../lib/api';
import { detectClientPlatform, isNewerVersion } from '../lib/semver';
import {
  dismissUpdateVersionForSession,
  formatBytes,
  getNativeUpdater,
  getUpdateTestToken,
  isUpdateVersionDismissedForSession,
  markAutoUpdateCheckNow,
  resolvePlatformAsset,
  shouldAutoCheckForUpdates,
  type UpdateProgressEvent,
} from '../lib/updater';

const AUTO_CHECK_INTERVAL_MS = 4 * 60 * 60 * 1000; // 4 hours

interface UpdatePromptModalProps {
  onOpenSettingsUpdates: () => void;
}

export function UpdatePromptModal({ onOpenSettingsUpdates }: UpdatePromptModalProps) {
  const [availableInfo, setAvailableInfo] = useState<VersionInfoDTO | null>(null);
  const [desktopVersion, setDesktopVersion] = useState<string | null>(null);
  const [desktopNotes, setDesktopNotes] = useState<string>('');
  const [desktopReady, setDesktopReady] = useState(false);
  const [progress, setProgress] = useState<UpdateProgressEvent | null>(null);
  const [desktopPct, setDesktopPct] = useState<number | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [needsPermission, setNeedsPermission] = useState(false);

  const clientPlatform = detectClientPlatform();
  const nativeUpdater = getNativeUpdater();
  const desktopUpdater = typeof window !== 'undefined' ? window.cadenceDesktop?.updater : undefined;

  useEffect(() => {
    let active = true;

    const runCheck = async (force = false) => {
      if (document.visibilityState === 'hidden') return;
      if (!force && !shouldAutoCheckForUpdates()) return;
      markAutoUpdateCheckNow();

      // Windows NSIS / Linux AppImage via electron-updater
      if (desktopUpdater) {
        try {
          const state = await desktopUpdater.getState();
          if (state.mode === 'auto' && active) {
            const res = await desktopUpdater.checkForUpdates();
            if (
              active &&
              res.ok &&
              res.version &&
              isNewerVersion(state.version, res.version) &&
              !isUpdateVersionDismissedForSession(res.version)
            ) {
              setDesktopVersion(res.version);
              setDesktopNotes(res.releaseNotes || '');
            }
            return;
          }
        } catch {
          // ignore silent background check errors
        }
      }

      // Android native & Web via /api/version (using developer test token header if configured)
      try {
        let installedVer = (import.meta.env.VITE_APP_VERSION || '').trim() || '0.1.6';
        let installedCode = 0;
        if (nativeUpdater) {
          try {
            const nativeInfo = await nativeUpdater.getInstalledInfo();
            if (nativeInfo?.versionName) installedVer = nativeInfo.versionName;
            if (nativeInfo?.versionCode) installedCode = nativeInfo.versionCode;
          } catch {
            // fallback to bundled version
          }
        }
        const testToken = getUpdateTestToken();
        const info = await api.getVersionInfo({ testToken });
        if (!active) return;

        const newer =
          isNewerVersion(installedVer, info.latestVersion) ||
          (installedCode > 0 && info.androidVersionCode > installedCode);
        if (newer && !isUpdateVersionDismissedForSession(info.latestVersion)) {
          setAvailableInfo(info);
        }
      } catch {
        // Silent failure on automatic background check
      }
    };

    // Initial check on startup (short delay so initial render stays fast)
    const startupTimer = window.setTimeout(() => {
      void runCheck(true);
    }, 1800);

    // Periodic recheck while app is active
    const interval = window.setInterval(() => {
      void runCheck(false);
    }, AUTO_CHECK_INTERVAL_MS);

    let unsubscribeDesktop: (() => void) | undefined;
    if (desktopUpdater) {
      unsubscribeDesktop = desktopUpdater.onStatus((payload) => {
        if (!active) return;
        if (payload.status === 'downloading') {
          setDesktopPct(payload.percent ?? 0);
        } else if (payload.status === 'downloaded') {
          setBusy(false);
          setDesktopPct(100);
          setDesktopReady(true);
        } else if (payload.status === 'cancelled' || payload.status === 'error') {
          setBusy(false);
          setDesktopPct(null);
          if (payload.status === 'error' && payload.message) setError(payload.message);
        }
      });
    }

    return () => {
      active = false;
      window.clearTimeout(startupTimer);
      window.clearInterval(interval);
      if (unsubscribeDesktop) unsubscribeDesktop();
    };
  }, [desktopUpdater, nativeUpdater]);

  if (!availableInfo && !desktopVersion) return null;

  const displayVersion = desktopVersion || availableInfo!.latestVersion;
  const notes = desktopVersion ? desktopNotes : availableInfo?.releaseNotes || '';
  const androidAsset =
    availableInfo && clientPlatform === 'android'
      ? resolvePlatformAsset(availableInfo, 'android').asset
      : null;
  const sizeLabel = formatBytes(androidAsset?.size);

  const handleDismiss = () => {
    dismissUpdateVersionForSession(displayVersion);
    setAvailableInfo(null);
    setDesktopVersion(null);
  };

  const handleAction = async () => {
    setError(null);
    if (desktopVersion && desktopUpdater) {
      if (desktopReady) {
        await desktopUpdater.quitAndInstall();
        return;
      }
      setBusy(true);
      setDesktopPct(0);
      const res = await desktopUpdater.downloadUpdate();
      if (!res.ok && !res.cancelled && res.error) {
        setError(res.error);
        setBusy(false);
      }
      return;
    }

    if (clientPlatform === 'web') {
      window.location.reload();
      return;
    }

    if (clientPlatform === 'android' && nativeUpdater && availableInfo && androidAsset?.url) {
      if (!androidAsset.sha256) {
        setError('Update is missing SHA-256 integrity metadata and was blocked.');
        return;
      }
      setBusy(true);
      setNeedsPermission(false);
      setProgress({
        phase: 'downloading',
        progress: 0,
        bytesDownloaded: 0,
        totalBytes: androidAsset.size,
        message: 'Starting download...',
      });
      let listener: { remove: () => void | Promise<void> } | null = null;
      try {
        if (nativeUpdater.addListener) {
          listener = await nativeUpdater.addListener('updateProgress', (ev) => {
            setProgress(ev);
          });
        }
        const res = await nativeUpdater.downloadAndInstallApk({
          url: androidAsset.url,
          expectedSha256: androidAsset.sha256,
          expectedPackageName: 'com.cadence.app',
          minVersionCode: availableInfo.androidVersionCode,
        });
        if (res.status === 'permission_required') {
          setNeedsPermission(true);
        } else if (res.status === 'cancelled') {
          setProgress(null);
        }
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Update failed.');
        setProgress(null);
      } finally {
        setBusy(false);
        if (listener) {
          try {
            await listener.remove();
          } catch {}
        }
      }
      return;
    }

    handleDismiss();
    onOpenSettingsUpdates();
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Cadence update available"
      className="fixed inset-0 z-[120] flex items-end sm:items-center justify-center bg-black/50 p-3"
    >
      <div className="w-full max-w-md rounded-2xl border border-stone-200 dark:border-zinc-800 bg-white dark:bg-zinc-950 p-4 shadow-xl space-y-3">
        <div className="flex items-start justify-between gap-2">
          <div>
            <h3 className="text-sm font-semibold text-slate-900 dark:text-zinc-100">
              Update Available · v{displayVersion}
            </h3>
            <p className="text-[11px] text-slate-500 dark:text-zinc-400">
              {sizeLabel ? `Download size: ${sizeLabel}` : 'A newer version of Cadence is ready.'}
            </p>
          </div>
          <button
            type="button"
            onClick={handleDismiss}
            aria-label="Dismiss update prompt"
            className="p-1 rounded-md text-slate-400 hover:text-slate-600 dark:hover:text-zinc-200 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {notes && (
          <pre className="max-h-36 overflow-y-auto whitespace-pre-wrap rounded-lg border border-stone-200 dark:border-zinc-800 bg-stone-50 dark:bg-zinc-900 p-2.5 text-[11px] text-slate-600 dark:text-zinc-300 font-sans">
            {notes}
          </pre>
        )}

        {error && (
          <p className="text-[11px] text-rose-600 dark:text-rose-400">{error}</p>
        )}

        {(progress || desktopPct !== null) && (
          <div className="space-y-1">
            <div className="flex items-center justify-between text-[10px] text-slate-600 dark:text-zinc-300">
              <span>{progress ? progress.message : desktopReady ? 'Ready to install' : 'Downloading...'}</span>
              <span>{progress ? `${progress.progress}%` : `${desktopPct ?? 0}%`}</span>
            </div>
            <div className="h-1.5 rounded-full bg-stone-200 dark:bg-zinc-800 overflow-hidden">
              <div
                className="h-full bg-emerald-500 transition-all duration-150"
                style={{ width: `${Math.max(5, progress ? progress.progress : desktopPct ?? 0)}%` }}
              />
            </div>
          </div>
        )}

        {needsPermission && nativeUpdater && (
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => void nativeUpdater.openInstallPermissionSettings()}
              className="px-2.5 py-1 rounded-lg bg-amber-600 hover:bg-amber-500 text-white text-[11px] font-medium cursor-pointer"
            >
              Allow Unknown Apps
            </button>
            <button
              type="button"
              onClick={() => void nativeUpdater.installCachedApk()}
              className="px-2.5 py-1 rounded-lg border border-stone-300 dark:border-zinc-700 text-[11px] font-medium text-slate-700 dark:text-zinc-200 cursor-pointer"
            >
              Retry Install
            </button>
          </div>
        )}

        <div className="flex items-center justify-end gap-2 pt-1">
          <button
            type="button"
            onClick={handleDismiss}
            className="px-3 py-1.5 rounded-lg text-xs font-medium text-slate-600 dark:text-zinc-300 hover:bg-stone-100 dark:hover:bg-zinc-800 cursor-pointer"
          >
            Remind Me Later
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={() => void handleAction()}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-medium cursor-pointer disabled:opacity-50"
          >
            {clientPlatform === 'web' || desktopReady ? (
              <RefreshCw className="w-3.5 h-3.5" />
            ) : (
              <Download className="w-3.5 h-3.5" />
            )}
            {busy
              ? 'Updating...'
              : desktopReady
              ? 'Install & Restart'
              : clientPlatform === 'web'
              ? 'Refresh to Update'
              : 'Download & Install'}
          </button>
        </div>
      </div>
    </div>
  );
}
