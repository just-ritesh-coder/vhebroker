'use strict';

const { contextBridge, ipcRenderer } = require('electron');

/**
 * Minimal secure IPC bridge exposed to the React renderer via window.appInfo
 * contextIsolation: true ensures renderer code cannot access Node.js APIs directly.
 */
contextBridge.exposeInMainWorld('appInfo', {
  getVersion: () => ipcRenderer.invoke('app:getVersion'),
  saveQuotationPdf: () => ipcRenderer.invoke('quote:savePdf'),
  saveLoadPdf: (fileName, data) => ipcRenderer.invoke('load:savePdf', { fileName, data }),
});
