import { app, BrowserWindow, dialog, ipcMain, protocol } from 'electron'
import path from 'node:path'
import fs from 'node:fs'
import { fileURLToPath } from 'node:url'
import { initDb } from './db.mjs'
import { scanFolder, addFiles } from './scan.js'
import { registerMediaProtocol } from './media.js'

const __dirname = path.dirname(fileURLToPath(import.meta.url))

// Must be registered before app is ready.
protocol.registerSchemesAsPrivileged([
  {
    scheme: 'media',
    privileges: { standard: true, secure: true, supportFetchAPI: true, stream: true }
  }
])

let db

// electron-vite emits the preload as .mjs in ESM projects
const preloadPath = ['index.mjs', 'index.js']
  .map((f) => path.join(__dirname, '../preload', f))
  .find((p) => fs.existsSync(p))

function createWindow() {
  const win = new BrowserWindow({
    width: 1280,
    height: 800,
    minWidth: 960,
    minHeight: 600,
    frame: false,
    backgroundColor: '#0d0b14',
    webPreferences: {
      preload: preloadPath,
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: false
    }
  })

  if (process.env.ELECTRON_RENDERER_URL) {
    win.loadURL(process.env.ELECTRON_RENDERER_URL)
  } else {
    win.loadFile(path.join(__dirname, '../renderer/index.html'))
  }
}

const ASSET_TYPES = ['clip', 'thumbnail', 'music', 'sfx', 'audio']

function registerIpc() {
  ipcMain.handle('hub:pick-folder', async () => {
    const result = await dialog.showOpenDialog({
      title: 'Select a folder of media',
      properties: ['openDirectory']
    })
    if (result.canceled || result.filePaths.length === 0) return null
    return result.filePaths[0]
  })

  ipcMain.handle('hub:scan-folder', async (_e, folder) => {
    if (!folder || typeof folder !== 'string') throw new Error('invalid folder')
    return scanFolder(db, folder)
  })

  ipcMain.handle('hub:add-files', async (_e, paths) => {
    if (!Array.isArray(paths)) throw new Error('invalid paths')
    return addFiles(db, paths.filter((p) => typeof p === 'string'))
  })

  ipcMain.handle('hub:list-assets', (_e, type) => {
    const rows = type && ASSET_TYPES.includes(type)
      ? db.prepare('SELECT * FROM assets WHERE type = ? ORDER BY created_at DESC').all(type)
      : db.prepare('SELECT * FROM assets ORDER BY created_at DESC').all()
    // flag rows whose file no longer exists on disk
    for (const r of rows) r.available = fs.existsSync(r.path)
    return rows
  })

  // Removes rows from the library only — original files are never touched.
  ipcMain.handle('hub:delete-assets', (_e, ids) => {
    if (!Array.isArray(ids) || !ids.length) return 0
    const stmt = db.prepare('DELETE FROM assets WHERE id = ?')
    let n = 0
    for (const id of ids) n += stmt.run(Number(id)).changes
    return n
  })

  ipcMain.handle('hub:set-asset-type', (_e, id, type) => {
    if (!ASSET_TYPES.includes(type)) throw new Error('invalid type')
    db.prepare('UPDATE assets SET type = ? WHERE id = ?').run(type, id)
    return db.prepare('SELECT * FROM assets WHERE id = ?').get(id)
  })

  ipcMain.handle('hub:list-asset-tags', () => {
    return db
      .prepare(
        `SELECT at.asset_id, t.name, t.id AS tag_id
         FROM asset_tags at JOIN tags t ON t.id = at.tag_id`
      )
      .all()
  })

  ipcMain.handle('hub:list-tags', () => {
    return db.prepare('SELECT * FROM tags ORDER BY name').all()
  })

  ipcMain.handle('hub:search', (_e, q) => {
    const like = `%${String(q || '').replace(/[%_]/g, '')}%`
    const assets = db
      .prepare('SELECT * FROM assets WHERE filename LIKE ? ORDER BY created_at DESC LIMIT 50')
      .all(like)
    const scripts = db
      .prepare('SELECT id, title, updated_at FROM scripts WHERE title LIKE ? OR body LIKE ? LIMIT 20')
      .all(like, like)
    return { assets, scripts }
  })

  // ---- scripts ----
  ipcMain.handle('hub:list-scripts', () => {
    return db.prepare('SELECT * FROM scripts ORDER BY updated_at DESC').all()
  })

  ipcMain.handle('hub:create-script', (_e, title) => {
    const info = db
      .prepare("INSERT INTO scripts (title) VALUES (?)")
      .run(title || 'Untitled script')
    return db.prepare('SELECT * FROM scripts WHERE id = ?').get(info.lastInsertRowid)
  })

  ipcMain.handle('hub:update-script', (_e, id, fields) => {
    const allowed = ['title', 'body', 'project_id']
    const sets = []
    const vals = []
    for (const k of allowed) {
      if (k in fields) {
        sets.push(`${k} = ?`)
        vals.push(fields[k])
      }
    }
    if (!sets.length) return null
    sets.push("updated_at = datetime('now')")
    vals.push(id)
    db.prepare(`UPDATE scripts SET ${sets.join(', ')} WHERE id = ?`).run(...vals)
    return db.prepare('SELECT * FROM scripts WHERE id = ?').get(id)
  })

  ipcMain.handle('hub:delete-script', (_e, id) => {
    db.prepare('DELETE FROM scripts WHERE id = ?').run(id)
  })

  ipcMain.handle('hub:script-assets', (_e, scriptId) => {
    return db
      .prepare(
        `SELECT a.* FROM assets a
         JOIN script_assets sa ON sa.asset_id = a.id
         WHERE sa.script_id = ? ORDER BY sa.rowid`
      )
      .all(scriptId)
  })

  ipcMain.handle('hub:attach-asset', (_e, scriptId, assetId) => {
    db.prepare('INSERT OR IGNORE INTO script_assets (script_id, asset_id) VALUES (?, ?)').run(
      scriptId, assetId
    )
  })

  ipcMain.handle('hub:detach-asset', (_e, scriptId, assetId) => {
    db.prepare('DELETE FROM script_assets WHERE script_id = ? AND asset_id = ?').run(
      scriptId, assetId
    )
  })

  // ---- projects ----
  ipcMain.handle('hub:list-projects', () => {
    return db
      .prepare(
        `SELECT p.*, COUNT(pa.asset_id) AS asset_count
         FROM projects p LEFT JOIN project_assets pa ON pa.project_id = p.id
         GROUP BY p.id ORDER BY p.created_at DESC`
      )
      .all()
  })

  ipcMain.handle('hub:create-project', (_e, title) => {
    const info = db.prepare('INSERT INTO projects (title) VALUES (?)').run(title || 'Untitled project')
    return db.prepare('SELECT * FROM projects WHERE id = ?').get(info.lastInsertRowid)
  })

  ipcMain.handle('hub:delete-project', (_e, id) => {
    db.prepare('DELETE FROM projects WHERE id = ?').run(id)
  })

  ipcMain.handle('hub:project-assets', (_e, projectId) => {
    return db
      .prepare(
        `SELECT a.* FROM assets a
         JOIN project_assets pa ON pa.asset_id = a.id
         WHERE pa.project_id = ? ORDER BY pa.rowid`
      )
      .all(projectId)
  })

  ipcMain.handle('hub:attach-project', (_e, projectId, assetId) => {
    db.prepare('INSERT OR IGNORE INTO project_assets (project_id, asset_id) VALUES (?, ?)').run(
      projectId, assetId
    )
  })

  ipcMain.handle('hub:detach-project', (_e, projectId, assetId) => {
    db.prepare('DELETE FROM project_assets WHERE project_id = ? AND asset_id = ?').run(
      projectId, assetId
    )
  })

  // ---- window controls (frameless) ----
  ipcMain.handle('win:minimize', (e) => BrowserWindow.fromWebContents(e.sender).minimize())
  ipcMain.handle('win:toggle-maximize', (e) => {
    const w = BrowserWindow.fromWebContents(e.sender)
    if (w.isMaximized()) w.unmaximize()
    else w.maximize()
  })
  ipcMain.handle('win:close', (e) => BrowserWindow.fromWebContents(e.sender).close())
  ipcMain.handle('win:is-maximized', (e) => BrowserWindow.fromWebContents(e.sender).isMaximized())
}

app.whenReady().then(() => {
  const dbPath = path.join(app.getPath('userData'), 'hub.db')
  db = initDb(dbPath)
  const thumbsDir = path.join(app.getPath('userData'), 'cache', 'thumbs')
  registerMediaProtocol(db, thumbsDir)
  registerIpc()
  createWindow()

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow()
  })
})

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit()
})
