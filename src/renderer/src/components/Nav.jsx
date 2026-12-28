import { AnimatePresence, motion } from 'framer-motion'
import { ArrowDownToLine, Search, Plus, FolderPlus, FilePlus, Minus, RotateCw, Square, X } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'

const PAGES = [['library', 'Library'], ['scripts', 'Scripts'], ['projects', 'Projects'], ['replay', 'Replay'], ['appearance', 'Appearance']]
const mac = window.api.platform === 'darwin'

export default function Nav({ page, go, onSearch, onAddFiles, onAddFolder, extras, update, updateReady, onUpdate }) {
  const [menu, setMenu] = useState(false)
  const ref = useRef(null)
  useEffect(() => {
    if (!menu) return
    const off = (e) => { if (e.key === 'Escape' || (e.type === 'mousedown' && !ref.current.contains(e.target))) setMenu(false) }
    window.addEventListener('mousedown', off)
    window.addEventListener('keydown', off)
    return () => { window.removeEventListener('mousedown', off); window.removeEventListener('keydown', off) }
  }, [menu])

  return (
    <header className={`nav${mac ? ' mac' : ''}${update ? ' has-update' : ''}`}>
      <span className="logo">MC Clips Organizer</span>
      <nav aria-label="Main">
        {PAGES.map(([id, label]) => (
          <button key={id} className={page === id ? 'on' : ''} aria-current={page === id ? 'page' : undefined}
            onClick={() => go(id)}>
            {page === id && <motion.i className="glider" layoutId="page" transition={{ type: 'spring', stiffness: 420, damping: 36 }} />}
            <span>{label}</span>
          </button>
        ))}
      </nav>
      {update && <button className="btn update-btn" title={`Version ${update.version} is ${updateReady ? 'ready' : 'available'}`} onClick={onUpdate}>
        {updateReady ? <><RotateCw size={16} /> Restart to update</> : <><ArrowDownToLine size={16} /> Update</>}
      </button>}
      <button className="search-btn" aria-label="Search everything" onClick={onSearch}>
        <Search size={15} /> <span>Search everything</span> <kbd>{mac ? '⌘K' : 'Ctrl K'}</kbd>
      </button>
      <div className="add-wrap" ref={ref}>
        <button className="btn primary" aria-expanded={menu} aria-haspopup="menu" onClick={() => setMenu(!menu)}>
          <Plus size={16} strokeWidth={2.6} /> Add media
        </button>
        <AnimatePresence>{menu && (
          <motion.div className="menu" role="menu" initial={{ opacity: 0, y: -8, scale: 0.96 }} animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: -6, scale: 0.97 }} transition={{ duration: 0.18, ease: [0.22, 1, 0.36, 1] }}>
            <button role="menuitem" onClick={() => { setMenu(false); onAddFiles() }}><FilePlus size={16} /> Choose files</button>
            <button role="menuitem" onClick={() => { setMenu(false); onAddFolder() }}><FolderPlus size={16} /> Choose a folder</button>
            {extras.map(({ icon: Icon, label, badge, onClick }) => (
              <button key={label} role="menuitem" onClick={() => { setMenu(false); onClick() }}><Icon size={16} /> {label} {badge && <span className="badge">{badge}</span>}</button>
            ))}
          </motion.div>
        )}</AnimatePresence>
      </div>
      {!mac && (
        <div className="win-controls">
          <button onClick={() => window.api.minimize()} aria-label="Minimize"><Minus size={14} /></button>
          <button onClick={() => window.api.toggleMaximize()} aria-label="Maximize"><Square size={11} /></button>
          <button onClick={() => window.api.close()} aria-label="Close"><X size={15} /></button>
        </div>
      )}
    </header>
  )
}
