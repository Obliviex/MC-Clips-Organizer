import { contextBridge, ipcRenderer } from 'electron'

contextBridge.exposeInMainWorld('api', {
  pickFolder: () => ipcRenderer.invoke('hub:pick-folder'),
  scanFolder: (folder) => ipcRenderer.invoke('hub:scan-folder', folder),
  listAssets: (type) => ipcRenderer.invoke('hub:list-assets', type)
})
