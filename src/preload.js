const { contextBridge, ipcRenderer } = require('electron');

const CHANNELS = new Set(['config', 'windows', 'cursor', 'command', 'pause']);

contextBridge.exposeInMainWorld('nevada', {
  on(channel, fn) {
    if (CHANNELS.has(channel)) ipcRenderer.on(channel, (_event, data) => fn(data));
  },
});
