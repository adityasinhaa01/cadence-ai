import { contextBridge, ipcRenderer } from 'electron';

contextBridge.exposeInMainWorld('cadenceDesktop', {
  isElectron: true,
  notify: (title: string, body: string) => {
    ipcRenderer.send('cadence:notify', { title, body });
  },
  getToken: (): string | null => ipcRenderer.sendSync('cadence:get-token'),
  setToken: (token: string | null): void => {
    ipcRenderer.sendSync('cadence:set-token', token);
  },
  updater: {
    getState: () => ipcRenderer.invoke('cadence:updater-get-state'),
    checkForUpdates: () => ipcRenderer.invoke('cadence:updater-check'),
    downloadUpdate: () => ipcRenderer.invoke('cadence:updater-download'),
    cancelDownload: () => ipcRenderer.invoke('cadence:updater-cancel'),
    quitAndInstall: () => ipcRenderer.invoke('cadence:updater-install'),
    onStatus: (cb: (payload: unknown) => void) => {
      const handler = (_event: unknown, payload: unknown) => cb(payload);
      ipcRenderer.on('cadence:update-status', handler);
      return () => {
        ipcRenderer.removeListener('cadence:update-status', handler);
      };
    },
  },
});
