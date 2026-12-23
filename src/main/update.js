// Update check against the public GitHub releases, and a verified download.
// The app isn't signed with an Apple certificate, so macOS won't let it replace
// itself; instead the new DMG is downloaded, checked and opened.
import { app, ipcMain, net, shell } from 'electron'
import { createHash } from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'

const REPO = 'mcclipsorganizer/mcclipsorganizer.github.io'
const ASSET = 'MC-Clips-Organizer.dmg'

let found = null // the newer release, once a check has seen one
let ready = null // path of its downloaded, verified DMG
let downloading = null

export function isNewer(a, b) {
  const [x, y] = [a, b].map((v) => v.split('.').map(Number))
  for (let i = 0; i < 3; i++) if ((x[i] || 0) !== (y[i] || 0)) return (x[i] || 0) > (y[i] || 0)
  return false
}

async function check() {
  const current = app.getVersion()
  const res = await net.fetch(`https://api.github.com/repos/${REPO}/releases/latest`, {
    headers: { Accept: 'application/vnd.github+json' },
    signal: AbortSignal.timeout(15000)
  })
  if (!res.ok) throw new Error(`GitHub answered ${res.status}`)
  const release = await res.json()
  const version = String(release.tag_name).replace(/^v/, '')
  const asset = release.assets?.find((a) => a.name === ASSET)
  const valid = /^\d+\.\d+\.\d+$/.test(version) &&
    asset?.browser_download_url.startsWith(`https://github.com/${REPO}/releases/download/`) &&
    /^sha256:[0-9a-f]{64}$/.test(asset.digest)
  if (!valid || !isNewer(version, current)) return { current, version: null }
  if (found?.version !== version) ready = null
  found = { version, url: asset.browser_download_url, sha256: asset.digest.slice(7), size: asset.size }
  // only the "what changed" bullets, not the install notes under them
  const notes = String(release.body || '').split('Good to know')[0].split('\n')
    .filter((l) => l.startsWith('- ')).map((l) => l.slice(2).trim())
  return { current, version, notes, size: asset.size }
}

async function download(onProgress) {
  const { version, url, sha256, size } = found
  const file = path.join(app.getPath('downloads'), `MC-Clips-Organizer-${version}.dmg`)
  const part = `${file}.part`
  const hash = createHash('sha256')
  const out = await fs.promises.open(part, 'w')
  try {
    const res = await net.fetch(url)
    if (!res.ok) throw new Error(`GitHub answered ${res.status}`)
    let done = 0
    let shown = -1
    for await (const chunk of res.body) {
      hash.update(chunk)
      await out.writeFile(chunk)
      done += chunk.length
      const percent = Math.min(100, Math.floor((done / size) * 100))
      if (percent !== shown) onProgress((shown = percent))
    }
    if (hash.digest('hex') !== sha256) throw new Error('the download was damaged')
  } catch (err) {
    await out.close()
    await fs.promises.rm(part, { force: true })
    throw err
  }
  await out.close()
  await fs.promises.rename(part, file)
  ready = file
}

export function registerUpdateIpc() {
  ipcMain.handle('update:check', async () => {
    try { return await check() } catch { return { current: app.getVersion(), error: true } }
  })
  ipcMain.handle('update:download', async (e) => {
    if (!found) return false
    if (ready && fs.existsSync(ready)) return true
    const send = (p) => { if (!e.sender.isDestroyed()) e.sender.send('update:progress', p) }
    downloading ||= download(send).finally(() => { downloading = null })
    try { await downloading; return true } catch (err) { console.error('Update download failed:', err); return false }
  })
  // The app has to be closed before Finder can replace it.
  ipcMain.handle('update:install', async () => {
    if (!ready || await shell.openPath(ready)) return false
    app.quit()
    return true
  })
}
