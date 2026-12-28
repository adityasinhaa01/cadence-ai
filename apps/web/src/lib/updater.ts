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
