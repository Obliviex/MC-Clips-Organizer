// Instant replay: runs the native recorder (native/replay.swift), owns its
// settings and shortcut, and puts saved clips in the library.
import { app, BrowserWindow, globalShortcut, ipcMain, shell, systemPreferences } from 'electron'
import { execFile, spawn } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
import readline from 'node:readline'

const helper = app.isPackaged
  ? path.join(process.resourcesPath, 'replay/replay')
  : path.join(app.getAppPath(), 'vendor/replay/replay')

const major = process.platform === 'darwin' ? parseInt(process.getSystemVersion(), 10) : 0
const supported = major >= 14 && process.arch === 'arm64'
const micSupported = major >= 15

// macOS ties these permissions to one exact build, because the app has no Apple
// certificate. After an update the old entry still looks switched on in System
// Settings but no longer counts, so it has to go before macOS will ask again.
const forgetPermission = (service) => new Promise((done) =>
  execFile('/usr/bin/tccutil', ['reset', service, 'com.example.mccontenthub'], (e) => {
    if (e) console.error('[replay]', e.message)
    done()
  }))

const DEFAULTS = { on: false, seconds: 30, height: 1080, fps: 60, mic: false, sound: true, target: 'game', key: 'Alt+R' }
// To make 4K part of Pro: leave 2160 out of `height` here unless Pro is active,
// and show the lock on its option in Replay.jsx.
const ALLOWED = {
  on: [true, false], mic: [true, false], sound: [true, false],
  seconds: [15, 30, 60, 120, 300], height: [720, 1080, 1440, 2160], fps: [30, 60, 120, 240], target: ['game', 'screen']
}

export function startReplay({ onClip }) {
  const file = path.join(app.getPath('userData'), 'replay.json')
  const folder = path.join(app.getPath('videos'), 'MC Clips Replays')
  let settings = { ...DEFAULTS }
  try { settings = { ...DEFAULTS, ...JSON.parse(fs.readFileSync(file, 'utf8')) } } catch {}
  let child = null
  let state = 'off'
  let message = null
  let keyTaken = false
  let keyOn = null

  const view = () => ({ supported, micSupported, settings, folder, state, message, keyTaken })
  const tell = () => BrowserWindow.getAllWindows().forEach((w) => w.webContents.send('replay:changed', view()))
  const send = (o) => { if (child?.stdin.writable) child.stdin.write(JSON.stringify(o) + '\n') }
  const setState = (s, m = null) => {
    state = s
    message = m
    // The shortcut is only taken from other apps while there is something to save.
    const want = s === 'recording' ? settings.key : null
    if (want !== keyOn) {
      if (keyOn) globalShortcut.unregister(keyOn)
      keyOn = null
      if (want) {
        try { if (globalShortcut.register(want, () => send({ cmd: 'save' }))) keyOn = want } catch {}
        keyTaken = !keyOn
      }
    }
    tell()
  }

  const onEvent = async (e) => {
    if (e.event === 'status') {
      if (e.state === 'permission' && !cleared()) return renew()
      setState(e.state, e.message)
    }
    else if (e.event === 'failed') { message = e.message; tell() }
    else if (e.event === 'saved') { message = null; await onClip(e.path) }
  }

  // Once per version: after that, a missing permission is the person's own choice.
  const cleared = () => !app.isPackaged || settings.clearedFor === app.getVersion()
  async function renew() {
    settings = { ...settings, clearedFor: app.getVersion() }
    fs.writeFileSync(file, JSON.stringify(settings))
    await forgetPermission('ScreenCapture')
    if (settings.mic) {
      await forgetPermission('Microphone')
      await systemPreferences.askForMediaAccess('microphone')
    }
    start()
  }

  function stop() {
    const c = child
    child = null
    c?.stdin.end() // it quits when the pipe closes
    setState('off')
  }

  function start() {
    stop()
    if (!supported || !settings.on) return
    const c = spawn(helper, [], { stdio: ['pipe', 'pipe', 'ignore'] })
    child = c
    state = 'waiting'
    c.stdin.on('error', () => {})
    const gone = () => { if (child === c) { child = null; setState('error', 'The recorder stopped. Turn instant replay off and on again.') } }
    c.on('error', gone)
    c.on('exit', gone)
    readline.createInterface({ input: c.stdout }).on('line', (line) => {
      if (child !== c) return
      try { onEvent(JSON.parse(line)).catch((e) => console.error('[replay]', e)) } catch {}
    })
    send({ cmd: 'start', ...settings, mic: settings.mic && micSupported, folder, ask: cleared() })
    tell()
  }

  ipcMain.handle('replay:get', view)
  ipcMain.handle('replay:set', async (_e, patch) => {
    const next = { ...settings }
    for (const [k, v] of Object.entries(patch || {})) {
      if (ALLOWED[k]?.includes(v)) next[k] = v
      else if (k === 'key' && typeof v === 'string' && /^((Command|Control|Alt|Shift)\+)*[A-Z0-9]+$/i.test(v)) next[k] = v
    }
    if (next.mic && !settings.mic) next.mic = await systemPreferences.askForMediaAccess('microphone')
    const micDenied = patch?.mic && !next.mic
    settings = next
    fs.writeFileSync(file, JSON.stringify(settings))
    // A new shortcut or the like doesn't need to throw away what is recorded.
    if (Object.keys(patch).every((k) => k === 'key')) setState(state, message)
    else start()
    return { ...view(), micDenied }
  })
  ipcMain.handle('replay:save', () => send({ cmd: 'save' }))
  // macOS only tells a fresh process that it now has permission.
  ipcMain.handle('replay:retry', () => { if (state === 'permission' || state === 'error') start(); return view() })
  ipcMain.handle('replay:permission', () =>
    shell.openExternal('x-apple.systempreferences:com.apple.preference.security?Privacy_ScreenCapture'))
  ipcMain.handle('replay:folder', () => { fs.mkdirSync(folder, { recursive: true }); return shell.openPath(folder) })

  start()
  return { stop }
}
