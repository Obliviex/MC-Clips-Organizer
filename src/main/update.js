// Update check against the public GitHub releases, a verified download, and
// the install. The window asks for the download as soon as a check finds
// something, so it is usually ready before anyone looks: the new app is copied next to the running one, the two trade
// places, and the app reopens. Where that isn't possible (no write access, or
// running straight from the DMG) the DMG opens for a manual install instead.
import { app, ipcMain, net, shell } from 'electron'
import { execFile, spawn } from 'node:child_process'
import { createHash } from 'node:crypto'
import { promisify } from 'node:util'
import fs from 'node:fs'
import path from 'node:path'

const REPO = 'mcclipsorganizer/mcclipsorganizer.github.io'
const ASSET = 'MC-Clips-Organizer.dmg'
const STAGE = '.mc-clips-update-'
const sh = promisify(execFile)

let found = null // the newer release, once a check has seen one
let ready = null // path of its downloaded, verified DMG
let downloading = null
let installing = null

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
  if (ready && ready.version !== version) ready = null
  found = { version, url: asset.browser_download_url, sha256: asset.digest.slice(7), size: asset.size }
  // only the "what changed" bullets, not the install notes under them
  const notes = String(release.body || '').split('Good to know')[0].split('\n')
    .filter((l) => l.startsWith('- ')).map((l) => l.slice(2).trim())
  return { current, version, notes, size: asset.size, auto: await canReplaceSelf() }
}

// Kept between launches, so closing the app before restarting into the update
// doesn't mean downloading it again.
const updatesDir = () => path.join(app.getPath('userData'), 'updates')

async function sha256Of(file) {
  const hash = createHash('sha256')
  for await (const chunk of fs.createReadStream(file)) hash.update(chunk)
  return hash.digest('hex')
}

async function download(onProgress) {
  const { version, url, sha256, size } = found
  const dir = updatesDir()
  const file = path.join(dir, `MC-Clips-Organizer-${version}.dmg`)
  if (fs.existsSync(file) && await sha256Of(file) === sha256) {
    ready = { version, file }
    return
  }
  // anything else in there is an older version or half a download
  await fs.promises.rm(dir, { recursive: true, force: true })
  await fs.promises.mkdir(dir, { recursive: true })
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
    await fs.promises.rm(dir, { recursive: true, force: true })
    throw err
  }
  await out.close()
  await fs.promises.rename(part, file)
  ready = { version, file }
}

// The .app this process runs from, or null when it can't replace itself:
// macOS runs quarantined apps from a read-only copy ("translocated"), and an
// app opened inside the DMG has nowhere to be replaced.
function ownBundle() {
  if (process.platform !== 'darwin' || !app.isPackaged) return null
  const bundle = path.resolve(app.getPath('exe'), '../../..')
  if (!bundle.endsWith('.app') || bundle.includes('/AppTranslocation/') || bundle.startsWith('/Volumes/')) return null
  return bundle
}

async function canReplaceSelf() {
  const bundle = ownBundle()
  if (!bundle) return false
  return fs.promises.access(path.dirname(bundle), fs.constants.W_OK).then(() => true, () => false)
}

const plist = async (bundle, key) =>
  (await sh('/usr/bin/plutil', ['-extract', key, 'raw', path.join(bundle, 'Contents/Info.plist')])).stdout.trim()

// Swaps in the new app. If anything goes wrong the current app is left as it was.
async function replaceSelf({ version, file }) {
  const current = ownBundle()
  if (!current) throw new Error('the app cannot replace itself from here')
  // a folder beside the app, so that swapping is a rename and can't half-finish
  const stage = await fs.promises.mkdtemp(path.join(path.dirname(current), STAGE))
  const mount = await fs.promises.mkdtemp(path.join(app.getPath('temp'), 'mc-clips-update-'))
  const fresh = path.join(stage, 'new.app')
  const old = path.join(stage, 'old.app')
  let mounted = false
  try {
    await sh('/usr/bin/hdiutil', ['attach', '-nobrowse', '-readonly', '-noautoopen', '-mountpoint', mount, file])
    mounted = true
    const source = (await fs.promises.readdir(mount)).find((f) => f.endsWith('.app'))
    if (!source) throw new Error('no app in the download')
    await sh('/usr/bin/ditto', [path.join(mount, source), fresh])
    await sh('/usr/bin/codesign', ['--verify', '--deep', '--strict', fresh])
    if (await plist(fresh, 'CFBundleIdentifier') !== await plist(current, 'CFBundleIdentifier') ||
        await plist(fresh, 'CFBundleShortVersionString') !== version) throw new Error('not the expected app')
    await fs.promises.rename(current, old)
    try {
      await fs.promises.rename(fresh, current)
    } catch (err) {
      await fs.promises.rename(old, current)
      throw err
    }
  } catch (err) {
    // never remove the stage while it holds the only copy of the app
    if (fs.existsSync(current)) await sh('/bin/rm', ['-rf', stage]).catch(() => {})
    throw err
  } finally {
    if (mounted) await sh('/usr/bin/hdiutil', ['detach', '-force', mount]).catch(() => {})
    await fs.promises.rmdir(mount).catch(() => {})
  }
  await fs.promises.rm(path.dirname(file), { recursive: true, force: true }).catch(() => {})
  return current
}

// Waits for this process to end, then opens the app again.
function reopen(bundle) {
  const script = 'i=0; while kill -0 "$1" 2>/dev/null && [ $i -lt 300 ]; do sleep 0.1; i=$((i+1)); done; ' +
    'for n in 1 2 3 4 5; do /usr/bin/open "$2" && exit 0; sleep 1; done'
  spawn('/bin/sh', ['-c', script, 'reopen', String(process.pid), bundle], { detached: true, stdio: 'ignore' }).unref()
}

// The replaced version stays until the new one has started, then goes. So does
// a download that has been installed by now, whichever way that happened.
async function removeOldVersion() {
  for (const f of await fs.promises.readdir(updatesDir()).catch(() => [])) {
    const version = f.match(/(\d+\.\d+\.\d+)\.dmg$/)?.[1]
    if (version && !isNewer(version, app.getVersion())) await fs.promises.rm(path.join(updatesDir(), f), { force: true })
  }
  const bundle = ownBundle()
  if (!bundle) return
  const dir = path.dirname(bundle)
  for (const f of await fs.promises.readdir(dir)) {
    if (f.startsWith(STAGE) && fs.existsSync(path.join(dir, f, 'old.app'))) {
      await sh('/bin/rm', ['-rf', path.join(dir, f)])
    }
  }
}

export function registerUpdateIpc() {
  removeOldVersion().catch((err) => console.error('Old version not removed:', err))
  ipcMain.handle('update:check', async () => {
    try { return await check() } catch { return { current: app.getVersion(), error: true } }
  })
  ipcMain.handle('update:download', async (e) => {
    if (!found) return false
    if (ready && !fs.existsSync(ready.file)) ready = null
    const send = (p) => { if (!e.sender.isDestroyed()) e.sender.send('update:progress', p) }
    try {
      // a newer release can turn up while an older one is still coming in
      while (ready?.version !== found.version) {
        downloading ||= download(send).finally(() => { downloading = null })
        await downloading
      }
      return true
    } catch (err) { console.error('Update download failed:', err); return false }
  })
  // true: replaced, and the app is closing to reopen as the new version
  ipcMain.handle('update:install', async () => {
    if (!ready) return false
    installing ||= replaceSelf(ready).finally(() => { installing = null })
    try {
      reopen(await installing)
      app.quit()
      return true
    } catch (err) {
      console.error('Automatic install failed:', err)
      return false
    }
  })
  // The app has to be closed before Finder can replace it.
  ipcMain.handle('update:manual', async () => {
    if (!ready) return false
    const file = path.join(app.getPath('downloads'), path.basename(ready.file))
    try { await fs.promises.copyFile(ready.file, file) } catch { return false }
    if (await shell.openPath(file)) return false
    app.quit()
    return true
  })
}
