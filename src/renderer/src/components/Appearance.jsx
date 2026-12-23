import { Check, Pipette, RotateCcw } from 'lucide-react'
import { ACCENTS, DEFAULTS, FONTS, THEMES } from '../appearance.js'

export default function Appearance({ value, onChange }) {
  const set = (patch) => onChange({ ...value, ...patch })
  const custom = !ACCENTS.some(([hex]) => hex === value.accent)
  const changed = Object.keys(DEFAULTS).some((k) => value[k] !== DEFAULTS[k])
  return (
    <div className="page appearance">
      <section className="page-head">
        <div>
          <h1>Make it <em>yours.</em></h1>
          <p>Changes apply right away and are remembered next time.</p>
        </div>
        <button className="btn" disabled={!changed} onClick={() => onChange(DEFAULTS)}><RotateCcw size={15} /> Reset</button>
      </section>

      <section>
        <h2 id="themes">Theme</h2>
        <div className="themes" role="group" aria-labelledby="themes">
          {THEMES.map((t) => (
            <button key={t.id} className={`theme${value.theme === t.id ? ' on' : ''}`} aria-pressed={value.theme === t.id} onClick={() => set({ theme: t.id })}>
              <span className="theme-view" aria-hidden="true" style={{
                background: t.glow
                  ? `radial-gradient(circle at 12% 0, ${t.glow[0]}, transparent 62%), radial-gradient(circle at 100% 40%, ${t.glow[1]}, transparent 60%), radial-gradient(circle at 45% 115%, ${t.glow[2]}, transparent 50%), ${t.bg}`
                  : t.bg
              }}>
                <i style={{ background: `rgb(${t.tint} / .16)` }} />
                <span>{[0, 1, 2].map((i) => <i key={i} style={{ background: i ? `rgb(${t.tint} / .13)` : 'var(--accent)' }} />)}</span>
              </span>
              <span className="theme-name">{t.label}{value.theme === t.id && <Check size={15} strokeWidth={3} />}</span>
            </button>
          ))}
        </div>
      </section>

      <section>
        <h2 id="accents">Accent color</h2>
        <div className="swatches" role="group" aria-labelledby="accents">
          {ACCENTS.map(([hex, name]) => (
            <button key={hex} className="swatch" style={{ '--s': hex }} title={name} aria-label={name} aria-pressed={value.accent === hex} onClick={() => set({ accent: hex })}>
              {value.accent === hex && <Check size={18} strokeWidth={3} />}
            </button>
          ))}
          <label className={`custom${custom ? ' on' : ''}`}>
            <input type="color" value={value.accent} aria-label="Custom accent color" onChange={(e) => set({ accent: e.target.value })} />
            <Pipette size={15} /> Custom
          </label>
        </div>
      </section>

      <section>
        <h2 id="fonts">Font</h2>
        <div className="fonts" role="group" aria-labelledby="fonts">
          {FONTS.map((f) => (
            <button key={f.id} className={`font${value.font === f.id ? ' on' : ''}`} aria-pressed={value.font === f.id} style={{ fontFamily: `${f.family}, sans-serif` }} onClick={() => set({ font: f.id })}>
              <strong>{f.label}</strong><span>Nether run, take 12</span>
            </button>
          ))}
        </div>
      </section>
    </div>
  )
}
