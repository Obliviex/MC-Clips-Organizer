import { contextBridge, ipcRenderer, webUtils } from 'electron'
import { proApi } from '@pro/preload.js'

contextBridge.exposeInMainWorld('api', {
  pickFolder: () => ipcRenderer.invoke('hub:pick-folder'),
  pickFiles: () => ipcRenderer.invoke('hub:pick-files'),
  addFiles: (paths, typeHint) => ipcRenderer.invoke('hub:add-files', paths, typeHint),
  onImportProgress: (cb) => {
    const fn = (_e, p) => cb(p)
    ipcRenderer.on('hub:import-progress', fn)
    return () => ipcRenderer.removeListener('hub:import-progress', fn)
  },
  onLibraryChanged: (cb) => {
    const fn = (_e, result) => cb(result)
    ipcRenderer.on('hub:library-changed', fn)
    return () => ipcRenderer.removeListener('hub:library-changed', fn)
  },
  listAssets: (type) => ipcRenderer.invoke('hub:list-assets', type),
  updateAssets: (ids, fields) => ipcRenderer.invoke('hub:update-assets', ids, fields),
  tagAssets: (ids, name) => ipcRenderer.invoke('hub:tag-assets', ids, name),
  untagAsset: (id, name) => ipcRenderer.invoke('hub:untag-asset', id, name),
  setCredit: (id, fields) => ipcRenderer.invoke('hub:set-credit', id, fields),
  reveal: (id) => ipcRenderer.invoke('hub:reveal', id),
  relink: (id) => ipcRenderer.invoke('hub:relink', id),
  assetProjects: (id) => ipcRenderer.invoke('hub:asset-projects', id),
  copyText: (text) => ipcRenderer.invoke('hub:copy-text', text),
  deleteAssets: (ids) => ipcRenderer.invoke('hub:delete-assets', ids),
  listAssetTags: () => ipcRenderer.invoke('hub:list-asset-tags'),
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
  updateProject: (id, fields) => ipcRenderer.invoke('hub:update-project', id, fields),
  deleteProject: (id) => ipcRenderer.invoke('hub:delete-project', id),
  projectAssets: (projectId) => ipcRenderer.invoke('hub:project-assets', projectId),
  attachProject: (projectId, assetId) => ipcRenderer.invoke('hub:attach-project', projectId, assetId),
  detachProject: (projectId, assetId) => ipcRenderer.invoke('hub:detach-project', projectId, assetId),

  checkUpdate: () => ipcRenderer.invoke('update:check'),
  downloadUpdate: () => ipcRenderer.invoke('update:download'),
  installUpdate: () => ipcRenderer.invoke('update:install'),
  openUpdate: () => ipcRenderer.invoke('update:manual'),
  onUpdateProgress: (cb) => {
    const fn = (_e, p) => cb(p)
    ipcRenderer.on('update:progress', fn)
    return () => ipcRenderer.removeListener('update:progress', fn)
  },

  getReplay: () => ipcRenderer.invoke('replay:get'),
  setReplay: (patch) => ipcRenderer.invoke('replay:set', patch),
  saveReplay: () => ipcRenderer.invoke('replay:save'),
  retryReplay: () => ipcRenderer.invoke('replay:retry'),
  openReplayPermission: () => ipcRenderer.invoke('replay:permission'),
  openReplayFolder: () => ipcRenderer.invoke('replay:folder'),
  onReplayChanged: (cb) => {
    const fn = (_e, r) => cb(r)
    ipcRenderer.on('replay:changed', fn)
    return () => ipcRenderer.removeListener('replay:changed', fn)
  },

  ...proApi(ipcRenderer),

  platform: process.platform,
  getPathForFile: (file) => webUtils.getPathForFile(file),

  minimize: () => ipcRenderer.invoke('win:minimize'),
  toggleMaximize: () => ipcRenderer.invoke('win:toggle-maximize'),
  close: () => ipcRenderer.invoke('win:close'),
  isMaximized: () => ipcRenderer.invoke('win:is-maximized')
})
