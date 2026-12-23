import { useState } from 'react'
import { Check, Search, X } from 'lucide-react'
import { IconBtn, Modal } from './ui.jsx'
import { baseName, isAudio, mediaUrl, plural, TYPE, TYPES } from '../lib.js'

// Choose existing library files to attach to a project or script.
export default function Picker({ title, assets, exclude, onPick, onClose }) {
  const [q, setQ] = useState('')
  const [type, setType] = useState('all')
  const [sel, setSel] = useState([])
  const taken = new Set(exclude)
  const list = assets.filter((a) => !taken.has(a.id) && (type === 'all' || a.type === type) &&
    a.filename.toLowerCase().includes(q.trim().toLowerCase()))
  return (
    <Modal onClose={onClose} label={title} className="picker">
      <header><h2>{title}</h2><IconBtn icon={X} label="Close" onClick={onClose} /></header>
      <label className="field"><Search size={15} />
        <input autoFocus value={q} onChange={(e) => setQ(e.target.value)} placeholder="Filter by name" aria-label="Filter by name" /></label>
      <div className="wrap">
        {[{ id: 'all', label: 'Everything' }, ...TYPES].map((t) => (
          <button key={t.id} className={`chip${type === t.id ? ' on' : ''}`} aria-pressed={type === t.id} onClick={() => setType(t.id)}>{t.label}</button>
        ))}
      </div>
      <div className="picker-list">
        {list.map((a) => {
          const on = sel.includes(a.id)
          return (
            <button key={a.id} className={`row${on ? ' on' : ''}`} aria-pressed={on}
              onClick={() => setSel(on ? sel.filter((x) => x !== a.id) : [...sel, a.id])}>
              <MiniThumb asset={a} /><span>{baseName(a.filename)}</span><small>{TYPE[a.type].label}</small>
              <i className="tick">{on && <Check size={13} strokeWidth={3} />}</i>
            </button>
          )
        })}
        {!list.length && <p className="quiet">{assets.length ? 'Nothing left to add here.' : 'Your library is empty. Add some media first.'}</p>}
      </div>
      <footer><button className="btn primary" disabled={!sel.length} onClick={() => onPick(sel)}>
        {sel.length ? `Add ${plural(sel.length, 'file')}` : 'Add files'}</button></footer>
    </Modal>
  )
}

export function MiniThumb({ asset }) {
  const [bad, setBad] = useState(false)
  const { icon: Icon, tint } = TYPE[asset.type]
  return (
    <span className="mini" style={{ '--c': tint }}>
      {isAudio(asset) || bad || !asset.available ? <Icon size={15} />
        : <img src={mediaUrl(asset.id, 'thumb')} alt="" loading="lazy" onError={() => setBad(true)} />}
    </span>
  )
}
