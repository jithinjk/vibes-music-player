const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('electronAPI', {
  minimize: () => ipcRenderer.invoke('minimize'),
  maximize: () => ipcRenderer.invoke('maximize'),
  close: () => ipcRenderer.invoke('close'),
  openExternal: (url) => ipcRenderer.invoke('open-external', url),
  browseLocalMusic: () => ipcRenderer.invoke('browse-local-music')
});
