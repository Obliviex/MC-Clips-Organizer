// ffmpeg and ffprobe ship inside the app (see scripts/build-ffmpeg.sh). If the
// built-in one can't handle a file, a copy installed on the Mac gets a try.
import { app } from 'electron'
import { execFile } from 'node:child_process'
import path from 'node:path'

const dir = app.isPackaged
  ? path.join(process.resourcesPath, 'ffmpeg')
  : path.join(app.getAppPath(), 'vendor/ffmpeg')

const run = (file, args, timeout) => new Promise((resolve) => {
  execFile(file, args, { timeout }, (err, stdout) => resolve({ ok: !err, stdout, stop: err?.killed }))
})

// Resolves to the program's output, or null if it failed.
export async function runTool(name, args, timeout) {
  let r = await run(path.join(dir, name), args, timeout)
  if (!r.ok && !r.stop) r = await run(name, args, timeout)
  return r.ok ? r.stdout : null
}
