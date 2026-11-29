const { contextBridge, ipcRenderer } = require('electron')
const invoke = (operation, input) => ipcRenderer.invoke(`atlas:${operation}`, input).then(result => {
  if (!result.ok) throw new Error(result.error)
  return result.value
})

contextBridge.exposeInMainWorld('atlas', {
  load: () => invoke('load'),
  save: input => invoke('save', input),
  state: input => invoke('state', input),
  position: input => invoke('position', input),
  preferences: input => invoke('preferences', input),
  chooseExcel: () => invoke('chooseExcel'),
  previewExcel: input => invoke('previewExcel', input),
  commitExcel: input => invoke('commitExcel', input),
  clearExcel: () => invoke('clearExcel'),
  startSync: input => invoke('startSync', input),
  cancelSync: () => invoke('cancelSync'),
  onSync: callback => {
    const listener = (_event, data) => callback(data)
    ipcRenderer.on('atlas:sync-progress', listener)
    return () => ipcRenderer.removeListener('atlas:sync-progress', listener)
  },
  createBackup: () => invoke('createBackup'),
  chooseBackup: () => invoke('chooseBackup'),
  restoreBackup: () => invoke('restoreBackup'),
  capture: () => invoke('capture'),
  savePng: () => invoke('savePng'),
  fullscreen: () => invoke('fullscreen'),
  mail: id => invoke('mail', id),
  source: id => invoke('source', id)
})
