import fs from 'node:fs'
import path from 'node:path'
import { execFile, spawnSync } from 'node:child_process'

const TYPE_BY_EXT = {
  // video
  mp4: 'clip', mov: 'clip', mkv: 'clip', webm: 'clip', avi: 'clip',
  m4v: 'clip', ts: 'clip', flv: 'clip', wmv: 'clip',
  // images
  jpg: 'thumbnail', jpeg: 'thumbnail', png: 'thumbnail', webp: 'thumbnail',
  gif: 'thumbnail', bmp: 'thumbnail',
  // audio (music by default; sfx/audio reserved for manual tagging)
  mp3: 'music', flac: 'music', m4a: 'music', aac: 'music', ogg: 'music',
  opus: 'music', wav: 'music', aiff: 'music'
}

export function typeForFile(filename) {
  const ext = path.extname(filename).slice(1).toLowerCase()
  return TYPE_BY_EXT[ext] || null
}

function walk(dir, out = []) {
  let entries
  try {
    entries = fs.readdirSync(dir, { withFileTypes: true })
  } catch {
    return out
  }
  for (const e of entries) {
    if (e.name.startsWith('.')) continue
    const p = path.join(dir, e.name)
    if (e.isDirectory()) walk(p, out)
    else if (e.isFile() && typeForFile(e.name)) out.push(p)
  }
  return out
}

let ffprobeChecked = false
let ffprobeAvailable = false

export function hasFfprobe() {
  if (!ffprobeChecked) {
    ffprobeChecked = true
    try {
      ffprobeAvailable =
        spawnSync('ffprobe', ['-version'], { timeout: 3000 }).status === 0
    } catch {
      ffprobeAvailable = false
    }
  }
  return ffprobeAvailable
}

export function probeDuration(filePath) {
  return new Promise((resolve) => {
    if (!hasFfprobe()) return resolve(null)
    execFile(
      'ffprobe',
      ['-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', filePath],
      { timeout: 15000 },
      (err, stdout) => {
        if (err) return resolve(null)
        const d = parseFloat(stdout.trim())
        resolve(Number.isFinite(d) ? d : null)
      }
    )
  })
}

export function insertAsset(db, filePath, duration) {
  const stat = fs.statSync(filePath)
  const info = db
    .prepare(
      `INSERT INTO assets (type, filename, path, size, duration)
       VALUES (?, ?, ?, ?, ?)`
    )
    .run(typeForFile(path.basename(filePath)), path.basename(filePath), filePath, stat.size, duration)
  return info.lastInsertRowid
}

// Recursively scan `root`, inserting files not already in the db.
// Never modifies, moves, or deletes the scanned files — read-only.
export async function scanFolder(db, root) {
  const files = walk(root)
  const existing = db.prepare('SELECT 1 FROM assets WHERE path = ?')
  let added = 0
  let skipped = 0

  for (const file of files) {
    if (existing.get(file)) {
      skipped++
      continue
    }
    const duration = await probeDuration(file)
    insertAsset(db, file, duration)
    added++
  }
  return { added, skipped, scanned: files.length }
}

// Add explicit file paths (e.g. from drag & drop). Accepts files and dirs.
export async function addFiles(db, paths) {
  const existing = db.prepare('SELECT 1 FROM assets WHERE path = ?')
  const files = []
  for (const p of paths) {
    try {
      const stat = fs.statSync(p)
      if (stat.isDirectory()) files.push(...walk(p))
      else if (stat.isFile() && typeForFile(path.basename(p))) files.push(p)
    } catch {}
  }
  let added = 0
  let skipped = 0
  const ids = []
  for (const file of files) {
    if (existing.get(file)) {
      skipped++
      continue
    }
    const duration = await probeDuration(file)
    ids.push(insertAsset(db, file, duration))
    added++
  }
  return { added, skipped, scanned: files.length, ids }
}
