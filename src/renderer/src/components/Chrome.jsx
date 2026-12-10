import {
  LayoutGrid, Image, Film, Music, AudioLines, FileText, FolderKanban,
  Search, Minus, Square, X, Copy
} from 'lucide-react'

export const NAV = [
  { id: 'library', label: 'Library', icon: LayoutGrid },
  { id: 'thumbnails', label: 'Thumbnails', icon: Image },
  { id: 'clips', label: 'Clips', icon: Film },
  { id: 'music', label: 'Music', icon: Music },
  { id: 'audio', label: 'Audio', icon: AudioLines },
  { id: 'scripts', label: 'Scripts', icon: FileText },
  { id: 'projects', label: 'Projects', icon: FolderKanban }
]

const TYPE_PAGES = {
  thumbnails: 'thumbnail',
  clips: 'clip',
  music: 'music',
  audio: 'audio',
  sfx: 'sfx'
}

export function TitleBar({ onPalette }) {
  return (
    <div className="titlebar">
      <div className="titlebar-drag">
        <span className="titlebar-logo">◆</span>
        <span className="titlebar-title">MC Content Hub</span>
      </div>
      <button className="titlebar-search glass-btn small" onClick={onPalette}>
        <Search size={13} /> Search <kbd>⌘K</kbd>
      </button>
      <div className="titlebar-controls">
        <button className="win-btn" onClick={() => window.api.minimize()} aria-label="Minimize">
          <Minus size={13} />
        </button>
        <button className="win-btn" onClick={() => window.api.toggleMaximize()} aria-label="Maximize">
          <Copy size={11} style={{ transform: 'rotate(90deg)' }} />
        </button>
        <button className="win-btn close" onClick={() => window.api.close()} aria-label="Close">
          <X size={14} />
        </button>
      </div>
    </div>
  )
}

export default function Sidebar({ page, setPage }) {
  return (
    <aside className="sidebar glass">
      <nav>
        {NAV.map(({ id, label, icon: Icon }) => (
          <button
            key={id}
            className={`nav-item${page === id ? ' active' : ''}`}
            onClick={() => setPage(id)}
          >
            <Icon size={17} strokeWidth={1.8} />
            <span>{label}</span>
          </button>
        ))}
      </nav>
      <div className="sidebar-footer">
        <span className="dot" /> Local library · offline
      </div>
    </aside>
  )
}

export { TYPE_PAGES }
