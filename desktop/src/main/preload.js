const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('justconnect', {
  platform: process.platform,

  // Config & persistence
  getConfig: () => ipcRenderer.invoke('config:get'),
  getAuthMaterial: () => ipcRenderer.invoke('config:getAuthMaterial'),
  getDeviceSecret: () => ipcRenderer.invoke('config:getSecret'),
  updateConfig: (patch) => ipcRenderer.invoke('config:update', patch),
  setUnattendedPassword: (password) => ipcRenderer.invoke('config:setPassword', password),
  verifyUnattendedProof: (nonce, proof) => ipcRenderer.invoke('config:verifyProof', { nonce, proof }),

  // Address book & History
  upsertContact: (contact) => ipcRenderer.invoke('contacts:upsert', contact),
  removeContact: (id) => ipcRenderer.invoke('contacts:remove', id),
  addHistory: (entry) => ipcRenderer.invoke('history:add', entry),
  clearHistory: () => ipcRenderer.invoke('history:clear'),

  // Displays & Capture
  listDisplays: () => ipcRenderer.invoke('display:list'),
  prepareCapture: (opts) => ipcRenderer.invoke('display:prepareCapture', opts),
  setActiveDisplay: (index) => ipcRenderer.invoke('display:setActive', index),

  // Remote Input Execution (Host side)
  injectInput: (event) => ipcRenderer.send('input:inject', event),
  releaseAllInput: () => ipcRenderer.send('input:releaseAll'),
  runHostAction: (action) => ipcRenderer.send('input:action', action),

  // Clipboard
  readClipboard: () => ipcRenderer.invoke('clipboard:read'),
  writeClipboard: (text) => ipcRenderer.invoke('clipboard:write', text),
  setClipboardWatch: (enabled) => ipcRenderer.send('clipboard:watch', enabled),
  onClipboardChange: (cb) => {
    const listener = (_ev, text) => cb(text);
    ipcRenderer.on('clipboard:changed', listener);
    return () => ipcRenderer.removeListener('clipboard:changed', listener);
  },

  // File Transfer persistence
  saveReceivedFile: (name, buffer) => ipcRenderer.invoke('files:save', { name, buffer }),
  showFileInFolder: (filePath) => ipcRenderer.invoke('files:show', filePath),
  openDownloadsFolder: () => ipcRenderer.invoke('files:openFolder'),

  // Window / Shell
  bringToFront: () => ipcRenderer.send('window:bringToFront'),
  minimizeWindow: () => ipcRenderer.send('window:minimize'),
  toggleMaximizeWindow: () => ipcRenderer.send('window:toggleMaximize'),
  closeWindow: () => ipcRenderer.send('window:close'),
  quitApp: () => ipcRenderer.send('window:quit'),
  openExternal: (url) => ipcRenderer.invoke('shell:openExternal', url),
  getAppInfo: () => ipcRenderer.invoke('app:info')
});
