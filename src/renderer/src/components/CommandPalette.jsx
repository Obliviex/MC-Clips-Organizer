import { useEffect, useRef, useState } from 'react'
import { Clapperboard, FileText, Search } from 'lucide-react'
import { Modal } from './ui.jsx'
import { MiniThumb } from './Picker.jsx'
import { baseName, TYPE } from '../lib.js'

export default function CommandPalette({ onClose, go, openAsset }) {
  const [q, setQ] = useState('')
  const [rows, setRows] = useState([])
  const [at, setAt] = useState(0)
  const listRef = useRef(null)

  useEffect(() => {
    let live = true
    const t = setTimeout(async () => {
      const r = await window.api.search(q.trim())
      if (!live) return
      setAt(0)
      setRows([
        ...r.projects.map((p) => ({ key: `p${p.id}`, icon: <Clapperboard size={16} />, text: p.title, kind: 'Project', run: () => go('projects', p.id) })),
        ...r.scripts.map((s) => ({ key: `s${s.id}`, icon: <FileText size={16} />, text: s.title || 'Untitled script', kind: 'Script', run: () => go('scripts', s.id) })),
        ...r.assets.map((a) => ({ key: `a${a.id}`, icon: <MiniThumb asset={a} />, text: baseName(a.filename), kind: TYPE[a.type].label, run: () => openAsset(a, r.assets.map((x) => x.id)) }))
      ])
    }, 100)
    return () => { live = false; clearTimeout(t) }
  }, [q]) // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => { listRef.current?.children[at]?.scrollIntoView({ block: 'nearest' }) }, [at])

  const choose = (r) => { if (r) { onClose(); r.run() } }
  const onKeyDown = (e) => {
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault()
      if (rows.length) setAt((at + (e.key === 'ArrowDown' ? 1 : -1) + rows.length) % rows.length)
    }
    if (e.key === 'Enter') choose(rows[at])
  }

  return (
    <Modal onClose={onClose} label="Search everything" className="palette">
      <label className="field"><Search size={18} />
        <input autoFocus value={q} onChange={(e) => setQ(e.target.value)} onKeyDown={onKeyDown} placeholder="Search media, scripts and projects"
          role="combobox" aria-expanded="true" aria-controls="results" aria-activedescendant={rows[at] ? `r-${rows[at].key}` : undefined} aria-label="Search media, scripts and projects" />
      </label>
      <div className="picker-list" id="results" role="listbox" ref={listRef}>
        {rows.map((r, i) => (
          <div key={r.key} id={`r-${r.key}`} role="option" aria-selected={i === at} className={`row${i === at ? ' on' : ''}`} onMouseMove={() => at !== i && setAt(i)} onClick={() => choose(r)}>
            {r.icon}<span>{r.text}</span><small>{r.kind}</small>
          </div>
        ))}
        {!rows.length && <p className="quiet">{q ? `Nothing found for “${q}”` : 'Nothing in your library yet.'}</p>}
      </div>
    </Modal>
  )
}
