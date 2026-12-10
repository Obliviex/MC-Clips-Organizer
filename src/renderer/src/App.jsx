import { useCallback, useEffect, useMemo, useState } from 'react'
import { motion, AnimatePresence } from 'framer-motion'
import { FolderPlus, Film } from 'lucide-react'
import Background from './components/Background.jsx'
import Sidebar, { TitleBar } from './components/Chrome.jsx'
import Library, { AssetModal, Lightbox } from './components/Library.jsx'
import Scripts from './components/Scripts.jsx'
import Projects from './components/Projects.jsx'
import CommandPalette from './components/CommandPalette.jsx'
import { EmptyState } from './components/ui.jsx'

const EASE = [0.22, 1, 0.36, 1]

export default function App() {
  const [page, setPage] = useState('library')
  const [assets, setAssets] = useState([])
  const [tagLinks, setTagLinks] = useState([])
  const [paletteOpen, setPaletteOpen] = useState(false)
  const [viewer, setViewer] = useState(null) // { kind: 'video'|'image', asset }
  const [status, setStatus] = useState('')

  const refresh = useCallback(async () => {
    const [a, t] = await Promise.all([window.api.listAssets(), window.api.listAssetTags()])
    setAssets(a)
    setTagLinks(t)
  }, [])

  useEffect(() => {
    refresh()
  }, [refresh])

  useEffect(() => {
    const onKey = (e) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault()
        setPaletteOpen((o) => !o)
      }
      if (e.key === 'Escape') setPaletteOpen(false)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])

  const tagMap = useMemo(() => {
    const m = {}
    for (const l of tagLinks) {
      ;(m[l.asset_id] ||= []).push(l.name)
    }
    return m
  }, [tagLinks])

  const addFolder = async () => {
    const folder = await window.api.pickFolder()
    if (!folder) return
    setStatus(`Scanning ${folder}…`)
    const r = await window.api.scanFolder(folder)
    setStatus(`Scanned ${r.scanned}: ${r.added} added, ${r.skipped} already known.`)
    refresh()
    setTimeout(() => setStatus(''), 5000)
  }

  const openViewer = (v) => setViewer(v)

  return (
    <div className="app-shell">
      <Background />
      <TitleBar onPalette={() => setPaletteOpen(true)} />
      <div className="app-body">
        <Sidebar page={page} setPage={setPage} />
        <main className="app-main">
          <AnimatePresence mode="wait">
            <motion.div
              key={page}
              className="page-transition"
              initial={{ opacity: 0, y: 14 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -10 }}
              transition={{ duration: 0.3, ease: EASE }}
            >
              {page === 'library' || ['thumbnails', 'clips', 'music', 'audio', 'sfx'].includes(page) ? (
                <Library
                  page={page}
                  assets={assets}
                  tagMap={tagMap}
                  onChanged={refresh}
                  openViewer={openViewer}
                />
              ) : page === 'scripts' ? (
                <Scripts assets={assets} />
              ) : page === 'projects' ? (
                <Projects onChanged={refresh} />
              ) : (
                <div className="page">
                  <EmptyState icon={Film} title="Coming soon" />
                </div>
              )}
            </motion.div>
          </AnimatePresence>
        </main>
      </div>

      {status && <div className="status-toast glass">{status}</div>}

      {page === 'library' && (
        <button className="fab glass-btn" onClick={addFolder} title="Add folder">
          <FolderPlus size={18} />
        </button>
      )}

      <CommandPalette
        open={paletteOpen}
        onClose={() => setPaletteOpen(false)}
        onNavigate={setPage}
        onOpenAsset={openViewer}
      />

      <AnimatePresence>
        {viewer?.kind === 'video' && (
          <AssetModal asset={viewer.asset} onClose={() => setViewer(null)} onDeleted={refresh} />
        )}
        {viewer?.kind === 'image' && (
          <Lightbox asset={viewer.asset} onClose={() => setViewer(null)} onDeleted={refresh} />
        )}
      </AnimatePresence>
    </div>
  )
}
