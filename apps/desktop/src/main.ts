import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { app, BrowserWindow, ipcMain, Menu, Notification, Tray, nativeImage, shell } from 'electron';
import { registerDesktopUpdater } from './updater.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
let mainWindow: BrowserWindow | null = null;
let tray: Tray | null = null;
let isQuitting = false;

app.setName('Cadence');
app.commandLine.appendSwitch('high-dpi-support', '1');
app.commandLine.appendSwitch('force-color-profile', 'srgb');

const gotSingleInstanceLock = app.requestSingleInstanceLock();
if (!gotSingleInstanceLock) {
  app.quit();
} else {
  app.on('second-instance', () => {
    if (mainWindow) {
      if (mainWindow.isMinimized()) mainWindow.restore();
      mainWindow.show();
      mainWindow.focus();
    }
  });
}

function resolveAppIconPath(): string | undefined {
  const packaged = path.join(__dirname, '../build/icon.png');
  if (fs.existsSync(packaged)) return packaged;
  const local = path.join(__dirname, '../../build/icon.png');
  return fs.existsSync(local) ? local : undefined;
}

function createWindow(): void {
  const iconPath = resolveAppIconPath();
  mainWindow = new BrowserWindow({
    width: 1400,
    height: 900,
    minWidth: 1024,
    minHeight: 680,
    title: 'Cadence',
    backgroundColor: '#0D0D0F',
    ...(iconPath ? { icon: iconPath } : {}),
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
    },
  });
  Menu.setApplicationMenu(null);

  const devUrl = process.env.CADENCE_WEB_URL || 'http://localhost:5173';
  if (!app.isPackaged) {
    let retries = 0;
    mainWindow.webContents.on('did-fail-load', () => {
      if (retries < 15 && mainWindow && !mainWindow.isDestroyed()) {
        retries += 1;
        setTimeout(() => {
          if (mainWindow && !mainWindow.isDestroyed()) {
            mainWindow.loadURL(devUrl);
          }
        }, 1000);
      }
    });
    mainWindow.loadURL(devUrl);
  } else {
    const packagedWeb = path.join(__dirname, '../web-dist/index.html');
    const fallbackWeb = path.join(__dirname, '../../web/dist/index.html');
    mainWindow.loadFile(fs.existsSync(packagedWeb) ? packagedWeb : fallbackWeb);
  }

  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    if (url.startsWith('http://') || url.startsWith('https://')) {
      shell.openExternal(url).catch(() => {});
    }
    return { action: 'deny' };
  });

  mainWindow.on('close', (e) => {
    if (!isQuitting && tray) {
      e.preventDefault();
      mainWindow?.hide();
    }
  });
}

function createTray(): void {
  const iconPath = resolveAppIconPath();
  const trayIcon = iconPath
    ? nativeImage.createFromPath(iconPath).resize({ width: 20, height: 20 })
    : nativeImage.createEmpty();
  tray = new Tray(trayIcon);
  tray.setToolTip('Cadence — Productivity & Placement Companion');

  const menu = Menu.buildFromTemplate([
    {
      label: 'Open Cadence',
      click: () => {
        mainWindow?.show();
        mainWindow?.focus();
      },
    },
    { type: 'separator' },
    {
      label: 'Quit Cadence',
      click: () => {
        isQuitting = true;
        app.quit();
      },
    },
  ]);

  tray.setContextMenu(menu);
  tray.on('click', () => {
    mainWindow?.show();
    mainWindow?.focus();
  });
}

ipcMain.on('cadence:notify', (_event, payload: { title: string; body: string }) => {
  if (Notification.isSupported()) {
    new Notification({
      title: payload.title,
      body: payload.body,
    }).show();
  }
});

function getTokenFilePath(): string {
  return path.join(app.getPath('userData'), 'auth-token.txt');
}

ipcMain.on('cadence:get-token', (event) => {
  try {
    const file = getTokenFilePath();
    if (fs.existsSync(file)) {
      const val = fs.readFileSync(file, 'utf8').trim();
      event.returnValue = val || null;
      return;
    }
  } catch {
    // ignore read error
  }
  event.returnValue = null;
});

ipcMain.on('cadence:set-token', (event, token: string | null) => {
  try {
    const file = getTokenFilePath();
    if (token) {
      fs.mkdirSync(path.dirname(file), { recursive: true });
      fs.writeFileSync(file, token, 'utf8');
    } else if (fs.existsSync(file)) {
      fs.unlinkSync(file);
    }
  } catch {
    // ignore write error
  }
  event.returnValue = true;
});

app.whenReady().then(() => {
  if (!gotSingleInstanceLock) return;
  createWindow();
  createTray();
  registerDesktopUpdater(() => mainWindow);

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) {
      createWindow();
    } else {
      mainWindow?.show();
    }
  });
});

app.on('before-quit', () => {
  isQuitting = true;
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') {
    app.quit();
  }
});
