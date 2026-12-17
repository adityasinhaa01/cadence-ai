import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { app, BrowserWindow, ipcMain, Menu, Notification, Tray, nativeImage, shell } from 'electron';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
let mainWindow: BrowserWindow | null = null;
let tray: Tray | null = null;
let isQuitting = false;

if (process.platform === 'linux') {
  const isWayland =
    Boolean(process.env.WAYLAND_DISPLAY) ||
    process.env.XDG_SESSION_TYPE === 'wayland';
  if (isWayland) {
    app.commandLine.appendSwitch(
      'enable-features',
      'UseOzonePlatform,WaylandWindowDecorations'
    );
    app.commandLine.appendSwitch('ozone-platform', 'wayland');
  } else {
    app.commandLine.appendSwitch('ozone-platform-hint', 'auto');
  }
}
app.commandLine.appendSwitch('force-color-profile', 'srgb');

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

app.whenReady().then(() => {
  createWindow();
  createTray();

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
