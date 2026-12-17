const { contextBridge, ipcRenderer } = require('electron')

const subscribe = (channel, cb) => {
  const listener = (_event, ...args) => cb(...args)
  ipcRenderer.on(channel, listener)
  return () => ipcRenderer.removeListener(channel, listener)
}

contextBridge.exposeInMainWorld('wb', {
  platform: process.platform,
  chromeVersion: process.versions.chrome,
  getSites: () => ipcRenderer.invoke('sites:list'),
  saveSites: (payload) => ipcRenderer.invoke('sites:save', payload),
  resetSites: () => ipcRenderer.invoke('sites:reset'),
  clearSiteData: (id) => ipcRenderer.invoke('sites:clear-data', id == null ? null : id),
  reloadSites: () => ipcRenderer.invoke('sites:reload'),
  openExternal: (url) => ipcRenderer.invoke('open-external', url),
  openDataDir: () => ipcRenderer.invoke('open-data-dir'),
  onSitesChanged: (cb) => subscribe('sites-changed', () => cb()),
  onSitesError: (cb) => subscribe('sites-error', (message) => cb(message)),
  onOpenSettings: (cb) => subscribe('open-settings', () => cb()),
})
