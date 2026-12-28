import { app, type BrowserWindow, ipcMain } from 'electron';
import electronUpdaterPkg from 'electron-updater';

const { autoUpdater, CancellationToken } = electronUpdaterPkg;

export type DesktopUpdateMode =
  | 'auto' // Windows NSIS, Linux AppImage (real electron-updater in-app update)
  | 'deb_manual' // Linux DEB requires root/pkexec package-manager authorization
  | 'macos_unsigned' // macOS Squirrel.Mac requires Developer ID signing + notarization
  | 'dev'; // Unpackaged dev session

export interface DesktopUpdaterState {
  supported: boolean;
  mode: DesktopUpdateMode;
  platform: NodeJS.Platform;
  version: string;
  reason?: string;
}

export interface DesktopUpdateProgressPayload {
  status:
    | 'checking'
    | 'available'
    | 'not-available'
    | 'downloading'
    | 'downloaded'
    | 'cancelled'
    | 'error';
  version?: string;
  percent?: number;
  bytesPerSecond?: number;
  transferred?: number;
  total?: number;
  releaseNotes?: string;
  message?: string;
}

let activeCancelToken: InstanceType<typeof CancellationToken> | null = null;
let initialized = false;

export function getDesktopUpdaterState(): DesktopUpdaterState {
  const version = app.getVersion();
  const platform = process.platform;

  if (!app.isPackaged) {
    return {
      supported: false,
      mode: 'dev',
      platform,
      version,
      reason: 'In-app auto-updater is disabled in unpackaged development builds.',
    };
  }

  if (platform === 'linux') {
    if (process.env.APPIMAGE) {
      return {
        supported: true,
        mode: 'auto',
        platform,
        version,
      };
    }
    return {
      supported: false,
      mode: 'deb_manual',
      platform,
      version,
      reason:
        'DEB installations require administrator authorization via your package manager (e.g. sudo apt install ./Cadence.deb or pkexec). AppImage builds support direct in-app updates.',
    };
  }

  if (platform === 'darwin') {
    return {
      supported: false,
      mode: 'macos_unsigned',
      platform,
      version,
      reason:
        'macOS auto-update (Squirrel.Mac) requires Apple Developer ID code signing and notarization certificates in CI. Those prerequisites are not configured yet.',
    };
  }

  // Windows (NSIS installer supports full electron-updater flow; unsigned builds may trigger SmartScreen).
  return {
    supported: true,
    mode: 'auto',
    platform,
    version,
  };
}

function sendStatus(win: BrowserWindow | null, payload: DesktopUpdateProgressPayload): void {
  if (win && !win.isDestroyed()) {
    win.webContents.send('cadence:update-status', payload);
  }
}

function normalizeNotes(notes: unknown): string {
  if (typeof notes === 'string') return notes;
  if (Array.isArray(notes)) {
    return notes
      .map((entry) =>
        typeof entry === 'object' && entry && 'note' in entry ? String((entry as { note: unknown }).note || '') : ''
      )
      .filter(Boolean)
      .join('\n\n');
  }
  return '';
}

export function registerDesktopUpdater(getMainWindow: () => BrowserWindow | null): void {
  if (initialized) return;
  initialized = true;

  autoUpdater.autoDownload = false;
  autoUpdater.autoInstallOnAppQuit = false;
  autoUpdater.allowDowngrade = false;
  autoUpdater.allowPrerelease = false;

  // Isolated test update channel support (never advertised to production builds).
  const testFeedUrl = (process.env.CADENCE_UPDATE_CHANNEL_URL || '').trim();
  if (testFeedUrl.startsWith('https://')) {
    autoUpdater.setFeedURL({
      provider: 'generic',
      url: testFeedUrl,
    });
  }

  autoUpdater.on('checking-for-update', () => {
    sendStatus(getMainWindow(), { status: 'checking', message: 'Checking for updates...' });
  });

  autoUpdater.on('update-available', (info) => {
    sendStatus(getMainWindow(), {
      status: 'available',
      version: info.version,
      releaseNotes: normalizeNotes(info.releaseNotes),
      message: `Update v${info.version} is available.`,
    });
  });

  autoUpdater.on('update-not-available', (info) => {
    sendStatus(getMainWindow(), {
      status: 'not-available',
      version: info.version,
      message: 'You are up to date.',
    });
  });

  autoUpdater.on('download-progress', (progress) => {
    sendStatus(getMainWindow(), {
      status: 'downloading',
      percent: Math.round(progress.percent),
      bytesPerSecond: progress.bytesPerSecond,
      transferred: progress.transferred,
      total: progress.total,
      message: 'Downloading update...',
    });
  });

  autoUpdater.on('update-downloaded', (info) => {
    activeCancelToken = null;
    sendStatus(getMainWindow(), {
      status: 'downloaded',
      version: info.version,
      percent: 100,
      releaseNotes: normalizeNotes(info.releaseNotes),
      message: `Update v${info.version} ready to install.`,
    });
  });

  autoUpdater.on('error', (err) => {
    activeCancelToken = null;
    sendStatus(getMainWindow(), {
      status: 'error',
      message: err?.message || 'Update check or download failed.',
    });
  });

  ipcMain.handle('cadence:updater-get-state', () => getDesktopUpdaterState());

  ipcMain.handle('cadence:updater-check', async () => {
    const state = getDesktopUpdaterState();
    if (!state.supported) {
      return { ok: false, state, error: state.reason };
    }
    try {
      const result = await autoUpdater.checkForUpdates();
      return {
        ok: true,
        state,
        version: result?.updateInfo?.version || state.version,
        releaseNotes: normalizeNotes(result?.updateInfo?.releaseNotes),
      };
    } catch (err) {
      return {
        ok: false,
        state,
        error: err instanceof Error ? err.message : 'Failed to check for updates.',
      };
    }
  });

  ipcMain.handle('cadence:updater-download', async () => {
    const state = getDesktopUpdaterState();
    if (!state.supported) {
      return { ok: false, error: state.reason || 'In-app update not supported on this package type.' };
    }
    if (activeCancelToken) {
      return { ok: false, error: 'An update download is already in progress.' };
    }
    activeCancelToken = new CancellationToken();
    try {
      await autoUpdater.downloadUpdate(activeCancelToken);
      return { ok: true };
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Download failed.';
      if (/cancel/i.test(msg)) {
        sendStatus(getMainWindow(), { status: 'cancelled', message: 'Download cancelled.' });
        return { ok: false, cancelled: true, error: 'Download cancelled.' };
      }
      return { ok: false, error: msg };
    } finally {
      activeCancelToken = null;
    }
  });

  ipcMain.handle('cadence:updater-cancel', () => {
    if (activeCancelToken) {
      activeCancelToken.cancel();
      activeCancelToken = null;
      sendStatus(getMainWindow(), { status: 'cancelled', message: 'Download cancelled.' });
      return { cancelled: true };
    }
    return { cancelled: false };
  });

  ipcMain.handle('cadence:updater-install', () => {
    const state = getDesktopUpdaterState();
    if (!state.supported) {
      return { ok: false, error: state.reason };
    }
    autoUpdater.quitAndInstall(false, true);
    return { ok: true };
  });
}
