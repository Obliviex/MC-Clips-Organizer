import { useEffect, useRef, useState } from 'react'
import { motion } from 'framer-motion'
import { X, Plus, Star, Heart } from 'lucide-react'

export function EmptyState({ icon: Icon, title, sub, children }) {
  return (
    <div className="empty">
      {Icon && <Icon size={30} strokeWidth={1.5} />}
      <h3>{title}</h3>
      {sub && <p>{sub}</p>}
      {children}
    </div>
  )
}

export function IconBtn({ icon: Icon, label, danger, size = 16, ...rest }) {
  return (
    <button className={`icon-btn${danger ? ' danger' : ''}`} title={label} aria-label={label} {...rest}>
      <Icon size={size} />
    </button>
  )
}

export function HeartBtn({ on, onClick, label = 'Favorite', className = 'icon-btn', size = 18 }) {
  return (
    <button className={`${className} heart${on ? ' on' : ''}`} aria-pressed={!!on} aria-label={label} title={on ? 'Remove from favorites' : 'Add to favorites'} onClick={onClick}>
      <Heart size={size} fill={on ? 'currentColor' : 'none'} />
    </button>
  )
}

// Clicking the current rating again clears it.
export function Stars({ value, onChange }) {
  return (
    <div className="stars" role="group" aria-label="Rating">
      {[1, 2, 3, 4, 5].map((n) => (
        <button key={n} className={n <= value ? 'on' : ''} aria-pressed={n === value} aria-label={n === 1 ? '1 star' : `${n} stars`}
          title={n === value ? 'Clear rating' : undefined} onClick={() => onChange(n === value ? 0 : n)}>
          <Star size={20} fill="currentColor" strokeWidth={0} />
        </button>
      ))}
    </div>
  )
}

export function Modal({ onClose, label, className = '', children }) {
  const ref = useRef(null)
  const close = useRef(onClose)
  close.current = onClose
  useEffect(() => {
    const before = document.activeElement
    if (!ref.current.contains(before)) ref.current.focus()
    const onKey = (e) => {
      if (e.key === 'Escape') close.current()
      if (e.key !== 'Tab') return
      const items = [...ref.current.querySelectorAll('button, input, select, textarea, video')]
        .filter((el) => !el.disabled && el.offsetParent)
      const edge = e.shiftKey ? items[0] : items.at(-1)
      if (document.activeElement === edge || document.activeElement === ref.current && e.shiftKey) {
        e.preventDefault()
        ;(e.shiftKey ? items.at(-1) : items[0])?.focus()
      }
    }
    window.addEventListener('keydown', onKey)
    return () => {
      window.removeEventListener('keydown', onKey)
      before?.focus?.()
    }
  }, [])
  return (
    <motion.div className="backdrop" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}
      transition={{ duration: 0.15 }} onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <motion.div ref={ref} tabIndex={-1} role="dialog" aria-modal="true" aria-label={label}
        className={`modal ${className}`} initial={{ y: 26, scale: 0.95 }} animate={{ y: 0, scale: 1 }}
        exit={{ y: 14, scale: 0.97 }} transition={{ type: 'spring', stiffness: 360, damping: 32 }}>
        {children}
      </motion.div>
    </motion.div>
  )
}

export function TagInput({ allTags, onAdd, placeholder = 'Add a tag' }) {
  const [v, setV] = useState('')
  const submit = (e) => {
    e.preventDefault()
    if (v.trim()) onAdd(v.trim())
    setV('')
  }
  return (
    <form className="tag-input" onSubmit={submit}>
      <input value={v} onChange={(e) => setV(e.target.value)} placeholder={placeholder}
        aria-label={placeholder} list="all-tags" maxLength={40} />
      <button className="icon-btn" aria-label="Add tag" disabled={!v.trim()}><Plus size={15} /></button>
      <datalist id="all-tags">{allTags.map((t) => <option key={t} value={t} />)}</datalist>
    </form>
  )
}

export function Tag({ name, onRemove }) {
  return (
    <span className="tag">
      {name}
      {onRemove && <button onClick={onRemove} aria-label={`Remove tag ${name}`}><X size={11} /></button>}
    </span>
  )
}
