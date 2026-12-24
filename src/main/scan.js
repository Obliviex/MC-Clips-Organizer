import fs from 'node:fs'
import path from 'node:path'
import { runTool } from './ffmpeg.js'

const TYPE_BY_EXT = {
  // video
  mp4: 'clip', mov: 'clip', mkv: 'clip', webm: 'clip', avi: 'clip',
  m4v: 'clip', ts: 'clip', flv: 'clip', wmv: 'clip',
  // images
  jpg: 'thumbnail', jpeg: 'thumbnail', png: 'thumbnail', webp: 'thumbnail',
  gif: 'thumbnail', bmp: 'thumbnail',
  // audio (resolveType below refines this to sfx/audio where it can)
  mp3: 'music', flac: 'music', m4a: 'music', aac: 'music', ogg: 'music',
  opus: 'music', wav: 'music', aiff: 'music'
}

export const MEDIA_EXTENSIONS = Object.keys(TYPE_BY_EXT)

export function typeForFile(filename) {
  const ext = path.extname(filename).slice(1).toLowerCase()
  return TYPE_BY_EXT[ext] || null
}

export function walk(dir, out = []) {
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

export async function probeDuration(filePath) {
  const out = await runTool(
    'ffprobe',
    ['-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', filePath],
    15000
  )
  const d = parseFloat(out)
  return Number.isFinite(d) ? d : null
}

// Files added before ffmpeg was built in may have no length yet.
export async function fillDurations(db) {
  const rows = db.prepare("SELECT id, path FROM assets WHERE duration IS NULL AND type != 'thumbnail'").all()
  const save = db.prepare('UPDATE assets SET duration = ? WHERE id = ?')
  let filled = 0
  for (const { id, path: file } of rows) {
    if (!fs.existsSync(file)) continue
    const d = await probeDuration(file)
    if (d != null) filled += save.run(d, id).changes
  }
  return filled
}

// Decide which kind of audio a file is. Order: the shelf it was dropped on,
// then its folder/file name, then length (very short sounds are effects).
export function resolveType(filePath, duration, typeHint) {
  const type = typeForFile(filePath)
  if (type !== 'music') return type
  if (['music', 'sfx', 'audio'].includes(typeHint)) return typeHint
  const near = filePath.split(path.sep).slice(-2).join(' ').toLowerCase()
  if (/\b(sfx|sound ?(fx|effects?))\b/.test(near)) return 'sfx'
  if (/\b(vo|voice ?-?overs?|voice|narration|commentary)\b/.test(near)) return 'audio'
  if (duration != null && duration <= 8) return 'sfx'
  return 'music'
}

// Add files and folders (searched recursively) to the library. Strictly
// read-only on the originals. `ids` includes files that were already known, so
// callers can still attach them to a project or script.
export async function addFiles(db, paths, { typeHint = null, onProgress } = {}) {
  const files = new Set()
  for (const p of paths) {
    try {
      const stat = fs.statSync(p)
      if (stat.isDirectory()) walk(p).forEach((f) => files.add(f))
      else if (stat.isFile() && typeForFile(p)) files.add(p)
    } catch {}
  }

  const find = db.prepare('SELECT id FROM assets WHERE path = ?')
  const insert = db.prepare(
    'INSERT OR IGNORE INTO assets (type, filename, path, size, duration) VALUES (?, ?, ?, ?, ?)'
  )
  const list = [...files]
  const total = list.length
  const durations = new Map()
  const byPath = new Map()
  const counts = {}
  let added = 0
  let skipped = 0
  let next = 0
  let done = 0

  // Probe a few files at once (the slow part), then insert in the original
  // order so a batch always lands in the library the same way.
  const worker = async () => {
    while (next < total) {
      const file = list[next++]
      const probe = typeForFile(file) !== 'thumbnail' && !find.get(file)
      durations.set(file, probe ? await probeDuration(file) : null)
      onProgress?.(++done, total)
    }
  }
  await Promise.all(Array.from({ length: 4 }, worker))

  for (const file of list) {
    try {
      const known = find.get(file)
      if (known) {
        skipped++
        byPath.set(file, known.id)
        continue
      }
      const duration = durations.get(file)
      const type = resolveType(file, duration, typeHint)
      insert.run(type, path.basename(file), file, fs.statSync(file).size, duration)
      byPath.set(file, find.get(file).id)
      counts[type] = (counts[type] || 0) + 1
      added++
    } catch (e) {
      console.error('[import]', file, e.message) // vanished or unreadable; keep going
    }
  }

  const ids = [...files].map((f) => byPath.get(f)).filter(Boolean)
  return { added, skipped, scanned: total, counts, ids }
}
