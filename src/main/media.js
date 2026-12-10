import { protocol } from 'electron'
import fs from 'node:fs'
import path from 'node:path'
import { execFile } from 'node:child_process'
import { Readable } from 'node:stream'

const MIME = {
  '.mp4': 'video/mp4', '.mov': 'video/quicktime', '.mkv': 'video/x-matroska',
  '.webm': 'video/webm', '.avi': 'video/x-msvideo', '.m4v': 'video/mp4',
  '.ts': 'video/mp2t', '.flv': 'video/x-flv', '.wmv': 'video/x-ms-wmv',
  '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.png': 'image/png',
  '.webp': 'image/webp', '.gif': 'image/gif', '.bmp': 'image/bmp',
  '.mp3': 'audio/mpeg', '.flac': 'audio/flac', '.m4a': 'audio/mp4',
  '.aac': 'audio/aac', '.ogg': 'audio/ogg', '.opus': 'audio/ogg',
  '.wav': 'audio/wav', '.aiff': 'audio/aiff'
}

function mimeFor(p) {
  return MIME[path.extname(p).toLowerCase()] || 'application/octet-stream'
}

function parseRange(header, size) {
  const m = /^bytes=(\d*)-(\d*)$/.exec(header || '')
  if (!m) return null
  let start = m[1] ? parseInt(m[1], 10) : 0
  let end = m[2] ? parseInt(m[2], 10) : size - 1
  if (m[1] === '' && m[2]) {
    // suffix range: last N bytes
    start = Math.max(0, size - parseInt(m[2], 10))
    end = size - 1
  }
  if (start >= size || end >= size) end = size - 1
  if (start > end) return null
  return { start, end }
}

function fileResponse(filePath, req) {
  const stat = fs.statSync(filePath)
  const size = stat.size
  const type = mimeFor(filePath)
  const range = parseRange(req.headers.get('range'), size)

  const headers = {
    'Content-Type': type,
    'Accept-Ranges': 'bytes',
    'Cache-Control': 'no-cache'
  }

  if (range) {
    const { start, end } = range
    headers['Content-Range'] = `bytes ${start}-${end}/${size}`
    headers['Content-Length'] = end - start + 1
    const stream = fs.createReadStream(filePath, { start, end })
    return new Response(Readable.toWeb(stream), { status: 206, headers })
  }

  headers['Content-Length'] = size
  return new Response(Readable.toWeb(fs.createReadStream(filePath)), { headers })
}

const pendingThumbs = new Map()
const pendingPlay = new Map()

// Containers Chromium can play directly.
const DIRECT_EXT = new Set(['.mp4', '.m4v', '.mov', '.webm'])

// Remux unsupported containers (mkv/avi/wmv/ts/flv...) to a cached mp4.
// Stream copy only — fast, no re-encode.
function ensurePlaybackCopy(db, cacheDir, assetId) {
  const asset = db.prepare('SELECT path FROM assets WHERE id = ?').get(assetId)
  if (!asset || !fs.existsSync(asset.path)) return Promise.resolve(null)
  const ext = path.extname(asset.path).toLowerCase()
  if (DIRECT_EXT.has(ext)) return Promise.resolve(asset.path)

  const out = path.join(cacheDir, `play-${assetId}.mp4`)
  if (fs.existsSync(out) && fs.statSync(out).size > 0) return Promise.resolve(out)
  if (pendingPlay.has(assetId)) return pendingPlay.get(assetId)

  const p = new Promise((resolve) => {
    execFile(
      'ffmpeg',
      ['-y', '-i', asset.path, '-c', 'copy', '-movflags', '+faststart', out],
      { timeout: 300000 },
      (err) => {
        resolve(!err && fs.existsSync(out) && fs.statSync(out).size > 0 ? out : null)
      }
    )
  }).finally(() => pendingPlay.delete(assetId))
  pendingPlay.set(assetId, p)
  return p
}

function ensureThumb(db, thumbsDir, assetId) {
  const out = path.join(thumbsDir, `asset-${assetId}.jpg`)
  if (fs.existsSync(out)) return Promise.resolve(out)
  if (pendingThumbs.has(assetId)) return pendingThumbs.get(assetId)
  const p = new Promise((resolve) => {
    const asset = db.prepare('SELECT path, type FROM assets WHERE id = ?').get(assetId)
    if (!asset || asset.type !== 'clip' || !fs.existsSync(asset.path)) return resolve(null)
    execFile(
      'ffmpeg',
      ['-y', '-ss', '00:00:01', '-i', asset.path, '-frames:v', '1',
       '-vf', 'scale=640:-2', '-q:v', '4', out],
      { timeout: 20000 },
      (err) => resolve(err ? null : fs.existsSync(out) ? out : null)
    )
  }).finally(() => pendingThumbs.delete(assetId))
  pendingThumbs.set(assetId, p)
  return p
}

export function registerMediaProtocol(db, thumbsDir) {
  fs.mkdirSync(thumbsDir, { recursive: true })
  const playDir = path.join(path.dirname(thumbsDir), 'playback')
  fs.mkdirSync(playDir, { recursive: true })

  protocol.handle('media', async (req) => {
    try {
      const url = new URL(req.url)
      const parts = url.pathname.split('/').filter(Boolean)
      const kind = parts[0]
      const id = parseInt(parts[1], 10)
      if (!id) return new Response('not found', { status: 404 })

      const asset = db.prepare('SELECT * FROM assets WHERE id = ?').get(id)
      if (!asset) return new Response('not found', { status: 404 })

      if (kind === 'play') {
        const file = await ensurePlaybackCopy(db, playDir, id)
        if (!file) return new Response('transcode failed', { status: 422 })
        return fileResponse(file, req)
      }

      if (kind === 'asset') {
        if (!fs.existsSync(asset.path)) return new Response('missing file', { status: 404 })
        return fileResponse(asset.path, req)
      }

      if (kind === 'thumb') {
        if (asset.type === 'thumbnail') {
          if (!fs.existsSync(asset.path)) return new Response('missing file', { status: 404 })
          return fileResponse(asset.path, req)
        }
        if (asset.type !== 'clip') return new Response('no thumb', { status: 404 })
        const thumb = await ensureThumb(db, thumbsDir, id)
        if (!thumb) return new Response('no thumb', { status: 404 })
        return fileResponse(thumb, req)
      }

      return new Response('not found', { status: 404 })
    } catch (e) {
      console.error('[media]', req.url, e)
      return new Response(String(e), { status: 500 })
    }
  })
}
