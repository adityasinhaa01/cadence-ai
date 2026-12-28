import type { ReleaseAssetMetaDTO, VersionInfoDTO } from '@cadence/shared';
import type { ClientPlatform } from './semver';

export interface UpdateProgressEvent {
  phase: 'downloading' | 'verifying' | 'installing' | 'permission_required' | 'cancelled';
  progress: number;
  bytesDownloaded: number;
  totalBytes: number;
  message: string;
}

export interface InstalledAndroidInfo {
  packageName: string;
  versionName: string;
  versionCode: number;
}

interface CadenceUpdaterBridge {
  getInstalledInfo: () => Promise<InstalledAndroidInfo>;
  canRequestPackageInstalls: () => Promise<{ allowed: boolean }>;
  openInstallPermissionSettings: () => Promise<{ opened: boolean }>;
  cancelDownload: () => Promise<{ cancelled: boolean }>;
  installCachedApk: () => Promise<{ status: 'installing' | 'permission_required' }>;
  downloadAndInstallApk: (opts: {
    url: string;
    expectedSha256?: string | null;
    expectedPackageName?: string;
    minVersionCode?: number;
  }) => Promise<{ status: 'installing' | 'permission_required' | 'cancelled'; versionCode?: number }>;
  addListener?: (
    eventName: 'updateProgress' | 'installPermissionResumed',
    cb: (data: UpdateProgressEvent & { permissionGranted?: boolean }) => void
  ) => Promise<{ remove: () => Promise<void> }> | { remove: () => void };
}

interface CapacitorGlobal {
  isNativePlatform?: () => boolean;
  Plugins?: {
    CadenceUpdater?: CadenceUpdaterBridge;
  };
  registerPlugin?: <T>(name: string) => T;
}

const TEST_TOKEN_STORAGE_KEY = 'cadence_update_test_token';
const DISMISSED_VERSION_KEY = 'cadence_dismissed_update_version';
const LAST_CHECK_STORAGE_KEY = 'cadence_last_update_check_at';

export function getUpdateTestToken(): string | null {
  try {
    const val = localStorage.getItem(TEST_TOKEN_STORAGE_KEY)?.trim();
    return val || null;
  } catch {
    return null;
  }
}

export function setUpdateTestToken(token: string | null): void {
  try {
    const clean = token?.trim();
    if (clean) {
      localStorage.setItem(TEST_TOKEN_STORAGE_KEY, clean);
    } else {
      localStorage.removeItem(TEST_TOKEN_STORAGE_KEY);
    }
    // Reset check cooldown so switching channels takes effect immediately.
    localStorage.removeItem(LAST_CHECK_STORAGE_KEY);
  } catch {
    // ignore storage errors
  }
}

export function isUpdateVersionDismissedForSession(version: string): boolean {
  try {
    return sessionStorage.getItem(DISMISSED_VERSION_KEY) === version;
  } catch {
    return false;
  }
}

export function dismissUpdateVersionForSession(version: string): void {
  try {
    sessionStorage.setItem(DISMISSED_VERSION_KEY, version);
  } catch {
    // ignore storage errors
  }
}

export function shouldAutoCheckForUpdates(minIntervalMs = 15 * 60 * 1000): boolean {
  try {
    const last = Number(localStorage.getItem(LAST_CHECK_STORAGE_KEY) || '0');
    return !Number.isFinite(last) || Date.now() - last >= minIntervalMs;
  } catch {
    return true;
  }
}

export function markAutoUpdateCheckNow(): void {
  try {
    localStorage.setItem(LAST_CHECK_STORAGE_KEY, String(Date.now()));
  } catch {
    // ignore storage errors
  }
}

export function getNativeUpdater(): CadenceUpdaterBridge | null {
  if (typeof window === 'undefined') return null;
  const cap = (window as unknown as { Capacitor?: CapacitorGlobal }).Capacitor;
  if (!cap?.isNativePlatform?.()) return null;
  if (cap.Plugins?.CadenceUpdater) return cap.Plugins.CadenceUpdater;
  if (typeof cap.registerPlugin === 'function') {
    try {
      return cap.registerPlugin<CadenceUpdaterBridge>('CadenceUpdater');
    } catch {
      return null;
    }
  }
  return null;
}

export function formatBytes(bytes?: number | null): string {
  if (!bytes || bytes <= 0) return '';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export function resolvePlatformAsset(
  info: VersionInfoDTO,
  platform: ClientPlatform
): { asset: ReleaseAssetMetaDTO | null; url: string; label: string } {
  const assets = info.assets || {};
  switch (platform) {
    case 'android':
      return {
        asset: assets.android || null,
        url: assets.android?.url || info.downloadUrls.android || info.releasesUrl,
        label: 'Android APK',
      };
    case 'windows':
      return {
        asset: assets.windows || null,
        url: assets.windows?.url || info.downloadUrls.windows || info.releasesUrl,
        label: 'Windows Installer',
      };
    case 'macos':
      return {
        asset: assets.macos || null,
        url: assets.macos?.url || info.downloadUrls.macos || info.releasesUrl,
        label: 'macOS DMG',
      };
    case 'linux':
      return {
        asset: assets.linuxAppImage || assets.linuxDeb || null,
        url:
          assets.linuxAppImage?.url ||
          assets.linuxDeb?.url ||
          info.downloadUrls.linux ||
          info.releasesUrl,
        label: assets.linuxAppImage ? 'Linux AppImage' : assets.linuxDeb ? 'Linux DEB' : 'Linux',
      };
    default:
      return {
        asset: null,
        url: info.releasesUrl,
        label: 'Web App',
      };
  }
}
