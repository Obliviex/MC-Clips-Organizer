import { useEffect, useRef, useState } from 'react'
import { motion, AnimatePresence } from 'framer-motion'
import { Search, Film, Image as ImageIcon, Music, FileText, CornerDownLeft } from 'lucide-react'

const TYPE_ICON = { clip: Film, thumbnail: ImageIcon, music: Music, sfx: Music, audio: Music }
const EASE = [0.22, 1, 0.36, 1]

const RESULT_PAGE = {
  clip: 'clips',
  thumbnail: 'thumbnails',
  music: 'music',
  sfx: 'sfx',
  audio: 'audio'
}

export default function CommandPalette({ open, onClose, onNavigate, onOpenAsset }) {
  const [q, setQ] = useState('')
  const [results, setResults] = useState({ assets: [], scripts: [] })
  const inputRef = useRef(null)

  useEffect(() => {
    if (open) {
      setQ('')
      setResults({ assets: [], scripts: [] })
      setTimeout(() => inputRef.current?.focus(), 30)
    }
  }, [open])

  useEffect(() => {
    if (!open) return
    const t = setTimeout(async () => {
      setResults(await window.api.search(q))
    }, 150)
    return () => clearTimeout(t)
  }, [q, open])

  const chooseAsset = (a) => {
    onClose()
    if (a.type === 'clip') onOpenAsset({ kind: 'video', asset: a })
    else if (a.type === 'thumbnail') onOpenAsset({ kind: 'image', asset: a })
    else onNavigate(RESULT_PAGE[a.type] || 'library')
  }

  const total = results.assets.length + results.scripts.length

  return (
    <AnimatePresence>
      {open && (
        <motion.div
          className="palette-backdrop"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          onClick={onClose}
        >
          <motion.div
            className="palette glass"
            initial={{ opacity: 0, y: -16, scale: 0.97 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: -10, scale: 0.98 }}
            transition={{ duration: 0.22, ease: EASE }}
            onClick={(e) => e.stopPropagation()}
          >
            <div className="palette-input">
              <Search size={16} />
              <input
                ref={inputRef}
                value={q}
                onChange={(e) => setQ(e.target.value)}
                placeholder="Search assets and scripts…"
              />
              <kbd>esc</kbd>
            </div>
            <div className="palette-results">
              {results.scripts.length > 0 && (
                <div className="palette-group">
                  <span className="palette-label">Scripts</span>
                  {results.scripts.map((s) => (
                    <button
                      key={`s${s.id}`}
                      className="palette-item"
                      onClick={() => { onClose(); onNavigate('scripts') }}
                    >
                      <FileText size={14} />
                      <span>{s.title || 'Untitled'}</span>
                    </button>
                  ))}
                </div>
              )}
              {results.assets.length > 0 && (
                <div className="palette-group">
                  <span className="palette-label">Assets</span>
                  {results.assets.map((a) => {
                    const Icon = TYPE_ICON[a.type] || Music
                    return (
                      <button key={`a${a.id}`} className="palette-item" onClick={() => chooseAsset(a)}>
                        <Icon size={14} />
                        <span>{a.filename}</span>
                        <span className="palette-type">{a.type}</span>
                      </button>
                    )
                  })}
                </div>
              )}
              {q && total === 0 && (
                <div className="palette-empty">No results for “{q}”</div>
              )}
              {!q && total === 0 && (
                <div className="palette-empty">
                  <CornerDownLeft size={13} /> Type to search your library
                </div>
              )}
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  )
}
