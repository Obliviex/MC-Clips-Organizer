import { useState } from 'react'
import { UploadCloud } from 'lucide-react'

// Extension -> asset type, mirrors src/main/scan.js TYPE_BY_EXT
const EXT_TYPE = {
  mp4: 'clip', mov: 'clip', mkv: 'clip', webm: 'clip', avi: 'clip',
  m4v: 'clip', ts: 'clip', flv: 'clip', wmv: 'clip',
  jpg: 'thumbnail', jpeg: 'thumbnail', png: 'thumbnail', webp: 'thumbnail',
  gif: 'thumbnail', bmp: 'thumbnail',
  mp3: 'music', flac: 'music', m4a: 'music', aac: 'music', ogg: 'music',
  opus: 'music', wav: 'music', aiff: 'music'
}

export const typeForFilename = (name) =>
  EXT_TYPE[(name.split('.').pop() || '').toLowerCase()] || null

const ACCEPT_LABEL = {
  clip: 'clips', thumbnail: 'thumbnails', music: 'music',
  sfx: 'sfx', audio: 'audio'
}

/**
 * The single reusable drop square. Always rendered — no conditional logic.
 * @param {string|null} acceptType  restrict to one asset type (type pages), null = all
 * @param {(paths: string[]) => void} onFiles
 * @param {(assetId: number) => void} [onAsset]  internal asset drag
 */
export default function DropSquare({ acceptType = null, onFiles, onAsset }) {
  const [over, setOver] = useState(false)

  const handleDrop = async (e) => {
    e.preventDefault()
    setOver(false)

    const assetId = e.dataTransfer.getData('application/x-mc-asset')
    if (assetId) {
      onAsset?.(Number(assetId))
      return
    }

    let paths = [...e.dataTransfer.files]
      .map((f) => window.api.getPathForFile(f))
      .filter(Boolean)

    if (acceptType) {
      paths = paths.filter((p) => typeForFilename(p) === acceptType)
    }
    if (paths.length) onFiles?.(paths)
  }

  return (
    <div
      className={`drop-square${over ? ' over' : ''}`}
      onDragOver={(e) => {
        const t = e.dataTransfer.types
        if (t.includes('Files') || t.includes('application/x-mc-asset')) {
          e.preventDefault()
          setOver(true)
        }
      }}
      onDragLeave={() => setOver(false)}
      onDrop={handleDrop}
      role="button"
      aria-label={acceptType ? `Drop ${ACCEPT_LABEL[acceptType] || acceptType} here` : 'Drop files here'}
    >
      <UploadCloud size={34} strokeWidth={1.6} />
      <span className="drop-square-text">
        {acceptType ? `Drop ${ACCEPT_LABEL[acceptType] || acceptType} here` : 'Drop files here'}
      </span>
      <span className="drop-square-sub">
        {acceptType ? 'auto-detected by type' : 'clips, thumbnails, music, audio, sfx'}
      </span>
    </div>
  )
}
