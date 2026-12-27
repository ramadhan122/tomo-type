const { contextBridge, ipcRenderer } = require('electron');
contextBridge.exposeInMainWorld('api', {
  model: () => ipcRenderer.invoke('model'),
  onInput: fn => ipcRenderer.on('input', (_, type, value) => fn(type, value))
});
