import { Film, Image, Music, Zap, Mic } from 'lucide-react'

export const mediaUrl = (id, kind = 'asset') => `media://localhost/${kind}/${id}`

// Shades of the accent, so media types stay in the chosen colour.
export const TYPES = [
  { id: 'clip', label: 'Clips', one: 'clip', icon: Film, tint: 'color-mix(in oklab, var(--accent) 90%, white)' },
  { id: 'thumbnail', label: 'Thumbnails', one: 'thumbnail', icon: Image, tint: 'color-mix(in oklab, var(--accent) 65%, white)' },
  { id: 'music', label: 'Music', one: 'track', icon: Music, tint: 'color-mix(in oklab, var(--accent) 78%, white)' },
  { id: 'sfx', label: 'Sound FX', one: 'sound', icon: Zap, tint: 'color-mix(in oklab, var(--accent) 55%, white)' },
  { id: 'audio', label: 'Voice', one: 'recording', icon: Mic, tint: 'color-mix(in oklab, var(--accent) 45%, white)' }
]
export const TYPE = Object.fromEntries(TYPES.map((t) => [t.id, t]))
export const AUDIO_TYPES = ['music', 'sfx', 'audio']
export const isAudio = (a) => AUDIO_TYPES.includes(a?.type)

export const baseName = (f) => f.replace(/\.[^.]+$/, '')
export const plural = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`

export function formatSize(bytes) {
  if (bytes == null) return ''
  if (bytes >= 1e9) return `${(bytes / 1e9).toFixed(1)} GB`
  if (bytes >= 1e6) return `${(bytes / 1e6).toFixed(bytes < 1e7 ? 1 : 0)} MB`
  return `${Math.max(1, Math.round(bytes / 1e3))} KB`
}

export function formatTime(sec) {
  if (sec == null || !Number.isFinite(sec)) return ''
  const s = Math.round(sec)
  const h = Math.floor(s / 3600)
  const m = Math.floor((s % 3600) / 60)
  const ss = String(s % 60).padStart(2, '0')
  return h ? `${h}:${String(m).padStart(2, '0')}:${ss}` : `${m}:${ss}`
}

// SQLite stores UTC without a zone marker.
export const parseDate = (s) => new Date(s.replace(' ', 'T') + 'Z')

export const isTyping = (e) => /^(INPUT|TEXTAREA|SELECT)$/.test(e.target.tagName)

export function creditLine(a) {
  if (a.credit_text?.trim()) return a.credit_text.trim()
  if (!a.artist?.trim()) return null
  return `"${baseName(a.filename)}" by ${a.artist.trim()}${a.license?.trim() ? ` (${a.license.trim()})` : ''}`
}
