import { contextBridge, ipcRenderer } from 'electron';

contextBridge.exposeInMainWorld('cadenceDesktop', {
  isElectron: true,
  notify: (title: string, body: string) => {
    ipcRenderer.send('cadence:notify', { title, body });
  },
});
