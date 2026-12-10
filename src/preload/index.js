import { contextBridge, ipcRenderer, webUtils } from 'electron'

contextBridge.exposeInMainWorld('api', {
  pickFolder: () => ipcRenderer.invoke('hub:pick-folder'),
  scanFolder: (folder) => ipcRenderer.invoke('hub:scan-folder', folder),
  addFiles: (paths) => ipcRenderer.invoke('hub:add-files', paths),
  listAssets: (type) => ipcRenderer.invoke('hub:list-assets', type),
  setAssetType: (id, type) => ipcRenderer.invoke('hub:set-asset-type', id, type),
  deleteAssets: (ids) => ipcRenderer.invoke('hub:delete-assets', ids),
  listAssetTags: () => ipcRenderer.invoke('hub:list-asset-tags'),
  listTags: () => ipcRenderer.invoke('hub:list-tags'),
  search: (q) => ipcRenderer.invoke('hub:search', q),

  listScripts: () => ipcRenderer.invoke('hub:list-scripts'),
  createScript: (title) => ipcRenderer.invoke('hub:create-script', title),
  updateScript: (id, fields) => ipcRenderer.invoke('hub:update-script', id, fields),
  deleteScript: (id) => ipcRenderer.invoke('hub:delete-script', id),
  scriptAssets: (scriptId) => ipcRenderer.invoke('hub:script-assets', scriptId),
  attachAsset: (scriptId, assetId) => ipcRenderer.invoke('hub:attach-asset', scriptId, assetId),
  detachAsset: (scriptId, assetId) => ipcRenderer.invoke('hub:detach-asset', scriptId, assetId),

  listProjects: () => ipcRenderer.invoke('hub:list-projects'),
  createProject: (title) => ipcRenderer.invoke('hub:create-project', title),
  deleteProject: (id) => ipcRenderer.invoke('hub:delete-project', id),
  projectAssets: (projectId) => ipcRenderer.invoke('hub:project-assets', projectId),
  attachProject: (projectId, assetId) => ipcRenderer.invoke('hub:attach-project', projectId, assetId),
  detachProject: (projectId, assetId) => ipcRenderer.invoke('hub:detach-project', projectId, assetId),

  getPathForFile: (file) => webUtils.getPathForFile(file),

  minimize: () => ipcRenderer.invoke('win:minimize'),
  toggleMaximize: () => ipcRenderer.invoke('win:toggle-maximize'),
  close: () => ipcRenderer.invoke('win:close'),
  isMaximized: () => ipcRenderer.invoke('win:is-maximized')
})
