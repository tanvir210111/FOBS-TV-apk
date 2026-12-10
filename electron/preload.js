const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('FobsDesktop', {
  isDesktopApp: true,
  platform: 'win32',
  version: '3.3.4',
  toggleFullscreen: () => ipcRenderer.invoke('fobs:toggle-fullscreen'),
  setFullscreen: (flag) => ipcRenderer.invoke('fobs:set-fullscreen', !!flag),
  isFullscreen: () => ipcRenderer.invoke('fobs:is-fullscreen'),
  setKeepAwake: (active) => ipcRenderer.send('fobs:keep-awake', !!active),
  openExternal: (url) => ipcRenderer.invoke('fobs:open-external', String(url || '')),
  reloadApp: () => ipcRenderer.send('fobs:reload-app'),
  clearCacheAndReload: () => ipcRenderer.invoke('fobs:clear-cache-reload')
});
