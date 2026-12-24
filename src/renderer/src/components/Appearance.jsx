import { useState } from 'react'
import { Check, Pipette, Plus, RotateCcw, Trash2 } from 'lucide-react'
import { ACCENTS, BOLD, DEFAULTS, FONTS, SIZE, THEMES } from '../appearance.js'
import { addUserFont, removeUserFont } from '../userFonts.js'

function Slider({ label, shown, ...input }) {
  return <label className="slider">{label}<output>{shown}</output><input type="range" aria-valuetext={shown} {...input} /></label>
}

export default function Appearance({ value, onChange, userFonts, setUserFonts, notify, version, checkUpdate, onUpdate, pro }) {
  const [checking, setChecking] = useState(false)
  const lookForUpdate = async () => {
    setChecking(true)
    const r = await checkUpdate()
    setChecking(false)
    if (r.version) onUpdate()
    else notify(r.error ? "Couldn't check for updates. Are you online?" : 'You have the newest version')
  }

  const addFont = async (e) => {
    const file = e.target.files[0]
    e.target.value = '' // so the same file can be picked again
    if (!file) return
    try {
      const font = await addUserFont(file)
      setUserFonts((all) => [...all, font])
      set({ font: font.id })
    } catch { notify("That file couldn't be used as a font") }
  }
  const removeFont = async (f) => {
    if (value.font === f.id) set({ font: DEFAULTS.font })
    setUserFonts((all) => all.filter((x) => x.id !== f.id))
    await removeUserFont(f.id)
  }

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
        <div className="sliders">
          <Slider label="Size" shown={`${value.size}%`} {...SIZE} value={value.size} onChange={(e) => set({ size: +e.target.value })} />
          <Slider label="Boldness" shown={value.bold ? `${value.bold > 0 ? '+' : ''}${value.bold / 2}%` : 'Normal'} {...BOLD} value={value.bold} onChange={(e) => set({ bold: +e.target.value })} />
        </div>
        <div className="fonts" role="group" aria-labelledby="fonts">
          {[...FONTS, ...userFonts].map((f) => (
            <div key={f.id} className="font-cell">
              <button className={`font${value.font === f.id ? ' on' : ''}`} aria-pressed={value.font === f.id} onClick={() => set({ font: f.id })}
                style={{ fontFamily: `${f.family}, sans-serif`, '--weight': f.weight ?? 1, fontSynthesisWeight: f.user ? 'auto' : 'none' }}>
                <strong>{f.label}</strong><span>Nether run, take 12</span>
              </button>
              {f.user && <button className="icon-btn danger" aria-label={`Remove ${f.label}`} title="Remove" onClick={() => removeFont(f)}><Trash2 size={15} /></button>}
            </div>
          ))}
          <label className="font add">
            <input type="file" accept=".ttf,.otf,.woff,.woff2" aria-label="Add a font" onChange={addFont} />
            <Plus size={20} /><div><strong>Add a font</strong><span>TTF, OTF or WOFF file</span></div>
          </label>
        </div>
      </section>

      {pro}

      <section>
        <h2>Updates</h2>
        <div className="version">
          <button className="btn" disabled={checking} onClick={lookForUpdate}>Check for updates</button>
          {version && <span>You have version {version}</span>}
        </div>
        <p className="quiet licenses">Video previews use FFmpeg, included under the LGPL 2.1 license.</p>
      </section>
    </div>
  )
}
