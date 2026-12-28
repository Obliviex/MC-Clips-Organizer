import { app, BrowserWindow, clipboard, dialog, ipcMain, protocol, shell } from 'electron'
import path from 'node:path'
import fs from 'node:fs'
import { fileURLToPath } from 'node:url'
import { initDb } from './db.mjs'
import { addFiles, fillDurations, typeForFile, probeDuration, MEDIA_EXTENSIONS } from './scan.js'
import { registerMediaProtocol, clearMediaCache } from './media.js'
import { registerUpdateIpc } from './update.js'
import { startReplay } from './replay.js'
import { startPro } from '@pro/main.js'

const __dirname = path.dirname(fileURLToPath(import.meta.url))

// Apps opened from Finder don't inherit the shell PATH, so Homebrew's ffmpeg
// (only a fallback, see ffmpeg.js) would not be found without this.
if (process.platform === 'darwin') {
  process.env.PATH = [process.env.PATH, '/opt/homebrew/bin', '/usr/local/bin'].filter(Boolean).join(':')
}

// Must be registered before app is ready.
protocol.registerSchemesAsPrivileged([
  {
    scheme: 'media',
    privileges: { standard: true, secure: true, supportFetchAPI: true, stream: true, corsEnabled: true }
  }
])

let db
let cacheDir
let pro
let replay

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
    ...(process.platform === 'darwin'
      ? { titleBarStyle: 'hidden', trafficLightPosition: { x: 28, y: 32 } }
      : { frame: false }),
    backgroundColor: '#000000',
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
const AUDIO_TYPES = ['music', 'sfx', 'audio']

const ASSET_SELECT = `SELECT a.*, m.artist, m.license, m.credit_text, m.needs_credit
  FROM assets a LEFT JOIN music_meta m ON m.asset_id = a.id`

// Flag rows whose file no longer exists on disk.
const markAvailable = (row) => ({ ...row, available: fs.existsSync(row.path) })
const withAvailability = (rows) => rows.map(markAvailable)

// A clip saved by instant replay goes straight into the library, tagged.
async function addReplay(file) {
  const result = await addFiles(db, [file])
  tagAssets(result.ids, 'replay')
  pro.added()
  BrowserWindow.getAllWindows().forEach((w) => w.webContents.send('hub:library-changed', result))
}

function tagAssets(ids, name) {
  const tag = String(name || '').trim().toLowerCase().slice(0, 40)
  if (!tag || !Array.isArray(ids)) return
  db.transaction(() => {
    db.prepare('INSERT OR IGNORE INTO tags (name) VALUES (?)').run(tag)
    const { id: tagId } = db.prepare('SELECT id FROM tags WHERE name = ?').get(tag)
    const link = db.prepare('INSERT OR IGNORE INTO asset_tags (asset_id, tag_id) VALUES (?, ?)')
    for (const id of ids) link.run(id, tagId)
  })()
}

function registerIpc() {
  ipcMain.handle('hub:pick-folder', async () => {
    const result = await dialog.showOpenDialog({
      title: 'Select a folder of media',
      properties: ['openDirectory']
    })
    if (result.canceled || result.filePaths.length === 0) return null
    return result.filePaths[0]
  })

  ipcMain.handle('hub:pick-files', async () => {
    const result = await dialog.showOpenDialog({
      title: 'Add media files',
      properties: ['openFile', 'multiSelections'],
      filters: [{ name: 'Media', extensions: MEDIA_EXTENSIONS }]
    })
    return result.canceled ? [] : result.filePaths
  })

  // `typeHint` is the shelf the files were dropped on (see resolveType in scan.js).
  ipcMain.handle('hub:add-files', async (e, paths, typeHint) => {
    if (!Array.isArray(paths)) throw new Error('invalid paths')
    const result = await addFiles(db, paths.filter((p) => typeof p === 'string'), {
      typeHint: ASSET_TYPES.includes(typeHint) ? typeHint : null,
      onProgress: (done, total) => {
        if (!e.sender.isDestroyed()) e.sender.send('hub:import-progress', { done, total })
      }
    })
    pro.added()
    return result
  })

  ipcMain.handle('hub:list-assets', (_e, type) => {
    const rows = type && ASSET_TYPES.includes(type)
      ? db.prepare(`${ASSET_SELECT} WHERE a.type = ? ORDER BY a.created_at DESC, a.id DESC`).all(type)
      : db.prepare(`${ASSET_SELECT} ORDER BY a.created_at DESC, a.id DESC`).all()
    return withAvailability(rows)
  })

  // Removes rows from the library only — original files are never touched.
  ipcMain.handle('hub:delete-assets', (_e, ids) => {
    if (!Array.isArray(ids) || !ids.length) return 0
    const stmt = db.prepare('DELETE FROM assets WHERE id = ?')
    let n = 0
    for (const id of ids) {
      pro.removing(Number(id))
      n += stmt.run(Number(id)).changes
      clearMediaCache(cacheDir, Number(id))
    }
    return n
  })

  // Type changes stay within a file's own medium: audio can move between
  // music, sfx and audio, but a video can't become a thumbnail.
  ipcMain.handle('hub:update-assets', (_e, ids, fields) => {
    if (!Array.isArray(ids)) throw new Error('invalid ids')
    const { type, used, favorite, rating } = fields || {}
    if (type !== undefined && !AUDIO_TYPES.includes(type)) throw new Error('invalid type')
    if (rating !== undefined && !(Number.isInteger(rating) && rating >= 0 && rating <= 5)) throw new Error('invalid rating')
    db.transaction(() => {
      for (const id of ids) {
        if (type !== undefined) {
          db.prepare(
            "UPDATE assets SET type = ? WHERE id = ? AND type IN ('music','sfx','audio')"
          ).run(type, id)
        }
        if (used !== undefined) {
          db.prepare('UPDATE assets SET used = ? WHERE id = ?').run(used ? 1 : 0, id)
        }
        if (favorite !== undefined) {
          db.prepare('UPDATE assets SET favorite = ? WHERE id = ?').run(favorite ? 1 : 0, id)
        }
        if (rating !== undefined) {
          db.prepare('UPDATE assets SET rating = ? WHERE id = ?').run(rating, id)
        }
      }
    })()
  })

  ipcMain.handle('hub:tag-assets', (_e, ids, name) => tagAssets(ids, name))

  ipcMain.handle('hub:untag-asset', (_e, id, name) => {
    db.prepare(
      'DELETE FROM asset_tags WHERE asset_id = ? AND tag_id = (SELECT id FROM tags WHERE name = ?)'
    ).run(id, name)
    db.prepare('DELETE FROM tags WHERE id NOT IN (SELECT tag_id FROM asset_tags)').run()
  })

  ipcMain.handle('hub:set-credit', (_e, id, f) => {
    db.prepare(
      `INSERT INTO music_meta (asset_id, artist, license, credit_text, needs_credit)
       VALUES (@id, @artist, @license, @credit_text, @needs_credit)
       ON CONFLICT(asset_id) DO UPDATE SET artist = @artist, license = @license,
         credit_text = @credit_text, needs_credit = @needs_credit`
    ).run({
      id,
      artist: f.artist || null,
      license: f.license || null,
      credit_text: f.credit_text || null,
      needs_credit: f.needs_credit ? 1 : 0
    })
  })

  ipcMain.handle('hub:reveal', (_e, id) => {
    const a = db.prepare('SELECT path FROM assets WHERE id = ?').get(id)
    if (a && fs.existsSync(a.path)) shell.showItemInFolder(a.path)
  })

  // Point a library entry at a file that was moved or renamed on disk.
  ipcMain.handle('hub:relink', async (_e, id) => {
    const asset = db.prepare('SELECT * FROM assets WHERE id = ?').get(id)
    if (!asset) return { ok: false }
    const result = await dialog.showOpenDialog({
      title: `Find ${asset.filename}`,
      properties: ['openFile'],
      filters: [{ name: 'Media', extensions: MEDIA_EXTENSIONS }]
    })
    const file = result.filePaths[0]
    if (result.canceled || !file) return { ok: false }
    const kind = typeForFile(file)
    const same = AUDIO_TYPES.includes(asset.type) ? kind === 'music' : kind === asset.type
    if (!same) return { ok: false, error: 'That is a different kind of file.' }
    if (db.prepare('SELECT 1 FROM assets WHERE path = ? AND id != ?').get(file, id)) {
      return { ok: false, error: 'That file is already in your library.' }
    }
    const duration = kind === 'thumbnail' ? null : await probeDuration(file)
    db.prepare('UPDATE assets SET path = ?, filename = ?, size = ?, duration = ? WHERE id = ?').run(
      file, path.basename(file), fs.statSync(file).size, duration, id
    )
    clearMediaCache(cacheDir, id)
    return { ok: true }
  })

  ipcMain.handle('hub:copy-text', (_e, text) => clipboard.writeText(String(text)))

  ipcMain.handle('hub:asset-projects', (_e, id) =>
    db.prepare('SELECT project_id FROM project_assets WHERE asset_id = ?').all(id).map((r) => r.project_id)
  )

  ipcMain.handle('hub:list-asset-tags', () => {
    return db
      .prepare(
        `SELECT at.asset_id, t.name, t.id AS tag_id
         FROM asset_tags at JOIN tags t ON t.id = at.tag_id`
      )
      .all()
  })

  ipcMain.handle('hub:search', (_e, q) => {
    const like = `%${String(q || '').replace(/[%_]/g, '')}%`
    const assets = db
      .prepare(
        `${ASSET_SELECT} WHERE a.filename LIKE @like OR a.id IN (
           SELECT at.asset_id FROM asset_tags at JOIN tags t ON t.id = at.tag_id WHERE t.name LIKE @like)
         ORDER BY a.created_at DESC LIMIT 40`
      )
      .all({ like })
    const scripts = db
      .prepare('SELECT id, title, updated_at FROM scripts WHERE title LIKE ? OR body LIKE ? LIMIT 20')
      .all(like, like)
    const projects = db
      .prepare('SELECT id, title FROM projects WHERE title LIKE ? OR notes LIKE ? LIMIT 20')
      .all(like, like)
    return { assets: withAvailability(assets), scripts, projects }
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
        `${ASSET_SELECT}
         JOIN script_assets sa ON sa.asset_id = a.id
         WHERE sa.script_id = ? ORDER BY sa.rowid`
      )
      .all(scriptId)
      .map(markAvailable)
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
        `SELECT p.*,
           (SELECT COUNT(*) FROM project_assets pa WHERE pa.project_id = p.id) AS asset_count,
           (SELECT COUNT(*) FROM scripts s WHERE s.project_id = p.id) AS script_count,
           (SELECT a.id FROM assets a JOIN project_assets pa ON pa.asset_id = a.id
             WHERE pa.project_id = p.id AND a.type IN ('thumbnail','clip')
             ORDER BY a.type = 'thumbnail' DESC, pa.rowid LIMIT 1) AS cover_id
         FROM projects p ORDER BY p.created_at DESC, p.id DESC`
      )
      .all()
  })

  ipcMain.handle('hub:create-project', (_e, title) => {
    const info = db.prepare('INSERT INTO projects (title) VALUES (?)').run(title || 'Untitled project')
    return db.prepare('SELECT * FROM projects WHERE id = ?').get(info.lastInsertRowid)
  })

  ipcMain.handle('hub:update-project', (_e, id, fields) => {
    for (const k of ['title', 'notes']) {
      if (k in fields) db.prepare(`UPDATE projects SET ${k} = ? WHERE id = ?`).run(fields[k], id)
    }
  })

  ipcMain.handle('hub:delete-project', (_e, id) => {
    db.prepare('DELETE FROM projects WHERE id = ?').run(id)
  })

  ipcMain.handle('hub:project-assets', (_e, projectId) => {
    return db
      .prepare(
        `${ASSET_SELECT}
         JOIN project_assets pa ON pa.asset_id = a.id
         WHERE pa.project_id = ? ORDER BY pa.rowid`
      )
      .all(projectId)
      .map(markAvailable)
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
  const dbPath = process.env.MC_HUB_DB || path.join(app.getPath('userData'), 'hub.db')
  db = initDb(dbPath)
  // Not "cache": on case-insensitive disks that is Chromium's own Cache folder,
  // which it wipes.
  cacheDir = path.join(app.getPath('userData'), 'media-cache')
  registerMediaProtocol(db, cacheDir)
  registerIpc()
  registerUpdateIpc()
  pro = startPro({ db })
  replay = startReplay({ onClip: addReplay })
  createWindow()
  fillDurations(db).then((n) => {
    if (n) BrowserWindow.getAllWindows().forEach((w) => w.webContents.send('hub:library-changed'))
  })

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow()
  })
})

app.on('will-quit', () => { replay?.stop(); pro?.stop() })

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit()
})
