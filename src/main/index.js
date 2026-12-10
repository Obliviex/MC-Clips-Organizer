import { app, BrowserWindow, dialog, ipcMain } from 'electron'
import path from 'node:path'
import fs from 'node:fs'
import { fileURLToPath } from 'node:url'
import { initDb } from './db.mjs'
import { scanFolder } from './scan.js'

const __dirname = path.dirname(fileURLToPath(import.meta.url))

// electron-vite emits the preload as .mjs in ESM projects
const preloadPath = ['index.mjs', 'index.js']
  .map((f) => path.join(__dirname, '../preload', f))
  .find((p) => fs.existsSync(p))

let db

function createWindow() {
  const win = new BrowserWindow({
    width: 1100,
    height: 720,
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

  ipcMain.handle('hub:list-assets', (_e, type) => {
    const valid = ['clip', 'thumbnail', 'music', 'sfx', 'audio']
    if (type && valid.includes(type)) {
      return db
        .prepare('SELECT * FROM assets WHERE type = ? ORDER BY created_at DESC')
        .all(type)
    }
    return db.prepare('SELECT * FROM assets ORDER BY created_at DESC').all()
  })
}

app.whenReady().then(() => {
  db = initDb(path.join(app.getPath('userData'), 'hub.db'))
  registerIpc()
  createWindow()

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow()
  })
})

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit()
})
