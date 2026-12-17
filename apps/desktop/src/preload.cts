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
});
