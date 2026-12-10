import { motion } from 'framer-motion'

const TAG_COLORS = [
  'linear-gradient(135deg, rgba(126,231,255,.25), rgba(126,231,255,.08))',
  'linear-gradient(135deg, rgba(196,141,255,.28), rgba(196,141,255,.08))',
  'linear-gradient(135deg, rgba(110,231,183,.25), rgba(110,231,183,.08))',
  'linear-gradient(135deg, rgba(255,209,102,.25), rgba(255,209,102,.08))',
  'linear-gradient(135deg, rgba(255,143,171,.25), rgba(255,143,171,.08))',
  'linear-gradient(135deg, rgba(255,255,255,.18), rgba(255,255,255,.06))'
]

export function tagColor(name) {
  let h = 0
  for (const c of name) h = (h * 31 + c.charCodeAt(0)) >>> 0
  return TAG_COLORS[h % TAG_COLORS.length]
}

export function TagChips({ names = [] }) {
  if (!names.length) return null
  return (
    <div className="tag-chips">
      {names.map((n) => (
        <span key={n} className="tag-chip" style={{ background: tagColor(n) }}>
          {n}
        </span>
      ))}
    </div>
  )
}

export function EmptyState({ icon: Icon, title, sub }) {
  return (
    <motion.div
      className="empty-state"
      initial={{ opacity: 0, y: 12 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.4, ease: [0.22, 1, 0.36, 1] }}
    >
      <div className="empty-icon">
        <Icon size={28} strokeWidth={1.5} />
      </div>
      <h3>{title}</h3>
      {sub && <p>{sub}</p>}
    </motion.div>
  )
}

// Deterministic pseudo-random waveform bar heights.
export function Waveform({ seed = 1, playing = false }) {
  const bars = []
  let s = seed * 9301 + 49297
  for (let i = 0; i < 28; i++) {
    s = (s * 233280 + 9301) % 233280
    const h = 18 + ((s / 233280) * 82)
    bars.push(
      <span
        key={i}
        className={`wave-bar${playing ? ' playing' : ''}`}
        style={{
          height: `${h}%`,
          animationDelay: `${(i % 14) * 0.09}s`,
          animationDuration: `${0.9 + (i % 5) * 0.13}s`
        }}
      />
    )
  }
  return <div className="waveform">{bars}</div>
}

export function IconBtn({ icon: Icon, onClick, label, danger = false }) {
  return (
    <button
      className={`icon-btn${danger ? ' danger' : ''}`}
      onClick={onClick}
      title={label}
      aria-label={label}
    >
      <Icon size={15} />
    </button>
  )
}
