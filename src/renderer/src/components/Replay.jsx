import { useEffect, useState } from 'react'
import { FolderOpen, Scissors, ShieldCheck } from 'lucide-react'
import { EmptyState } from './ui.jsx'

const MODS = { Meta: 'Command', Control: 'Control', Alt: 'Alt', Shift: 'Shift' }
const SIGNS = { Command: '⌘', Control: '⌃', Alt: '⌥', Shift: '⇧' }
export const showKey = (key) => key.split('+').map((k) => SIGNS[k] || k).join(' ')

// e.code, because Option changes the letter that gets typed
const keyName = (code) => /^(Key[A-Z]|Digit\d|F\d{1,2})$/.test(code) ? code.replace(/^(Key|Digit)/, '') : null

const LENGTHS = [[15, '15 seconds'], [30, '30 seconds'], [60, '1 minute'], [120, '2 minutes'], [300, '5 minutes']]
const STATES = {
  off: ['Off', 'Turn it on, then just play.'],
  waiting: ['Waiting for Minecraft', 'Recording starts by itself when the game opens.'],
  recording: ['Recording', null],
  permission: ['Needs your permission', 'Allow screen recording for this app. macOS asks again after each update.'],
  error: ['Not recording', 'Something went wrong.']
}

// Compressed video plus sound, see the bit rate in native/replay.swift.
const memory = ({ seconds, height, fps }) => {
  const perPixel = height > 1440 || fps > 60 ? 0.08 : 0.13
  const frames = Math.min(fps, 60) * Math.sqrt(Math.max(fps, 60) / 60)
  const mb = (seconds + 4) * (height * height * 16 / 9 * frames * perPixel + 192e3) / 8e6
  return mb >= 1000 ? `${(mb / 1000).toFixed(1)} GB` : `${Math.round(mb / 10) * 10} MB`
}

function Row({ label, hint, children }) {
  return <label className="replay-row"><span>{label}{hint && <small>{hint}</small>}</span>{children}</label>
}

export default function Replay({ notify }) {
  const [r, setR] = useState(null)
  const [listening, setListening] = useState(false)
  useEffect(() => {
    window.api.getReplay().then(setR)
    const off = window.api.onReplayChanged(setR)
    const retry = () => window.api.retryReplay()
    window.addEventListener('focus', retry) // back from System Settings
    return () => { off(); window.removeEventListener('focus', retry) }
  }, [])

  const set = async (patch) => {
    const next = await window.api.setReplay(patch)
    setR(next)
    if (next.micDenied) notify('Allow the microphone in System Settings, Privacy & Security')
  }

  useEffect(() => {
    if (!listening) return
    const onKey = (e) => {
      e.preventDefault()
      e.stopPropagation()
      if (e.key === 'Escape') return setListening(false)
      if (MODS[e.key]) return
      const name = keyName(e.code)
      const mods = [e.ctrlKey && 'Control', e.altKey && 'Alt', e.shiftKey && 'Shift', e.metaKey && 'Command'].filter(Boolean)
      if (!name || (!mods.length && !/^F\d/.test(name))) return notify('Use a letter or number together with ⌘, ⌥ or ⌃, or an F key')
      setListening(false)
      set({ key: [...mods, name].join('+') })
    }
    window.addEventListener('keydown', onKey, true)
    return () => window.removeEventListener('keydown', onKey, true)
  }, [listening])

  if (!r) return null
  const s = r.settings
  const [title, sub] = STATES[r.state] || STATES.error
  const pick = (k) => (e) => set({ [k]: +e.target.value })

  return (
    <div className="page replay">
      <section className="page-head">
        <div>
          <h1>Instant <em>replay.</em></h1>
          <p>Something great just happened? Press a key and it's a clip.</p>
        </div>
        {r.supported && <button className="btn" onClick={() => window.api.openReplayFolder()}><FolderOpen size={15} /> Open clips folder</button>}
      </section>

      {!r.supported ? <EmptyState icon={Scissors} title="Not available on this computer" sub="Instant replay needs a Mac with Apple silicon and macOS 14 or newer." /> : <>
        <section className={`replay-now ${r.state}`}>
          <i className="dot" aria-hidden="true" />
          <div role="status">
            <strong>{title}</strong>
            <span>{r.message || sub || <>Press <kbd>{showKey(s.key)}</kbd> to keep the last {LENGTHS.find(([n]) => n === s.seconds)[1].replace(/^1 /, '')}.</>}</span>
          </div>
          {r.state === 'permission' && <button className="btn primary" onClick={() => window.api.openReplayPermission()}><ShieldCheck size={16} /> Open System Settings</button>}
          {r.state === 'recording' && <button className="btn primary" onClick={() => window.api.saveReplay()}><Scissors size={16} /> Clip it</button>}
          <label className="switch"><input type="checkbox" checked={s.on} onChange={(e) => set({ on: e.target.checked })} /> Instant replay</label>
        </section>

        <section>
          <h2>Clips</h2>
          <div className="replay-rows">
            <Row label="Shortcut" hint={r.keyTaken ? 'Another app uses this one. Pick a different shortcut.' : 'Works inside the game, also in full screen'}>
              <button className="btn" onClick={() => setListening(!listening)}>{listening ? 'Press the keys…' : showKey(s.key)}</button>
            </Row>
            <Row label="Length" hint={`Keeps about ${memory(s)} in memory while you play`}>
              <select value={s.seconds} onChange={pick('seconds')}>{LENGTHS.map(([n, l]) => <option key={n} value={n}>{l}</option>)}</select>
            </Row>
            <Row label="Sound when a clip is saved"><span className="switch"><input type="checkbox" checked={s.sound} onChange={(e) => set({ sound: e.target.checked })} /></span></Row>
          </div>
        </section>

        <section>
          <h2>Recording</h2>
          <div className="replay-rows">
            <Row label="Record" hint={s.target === 'game' ? 'Java Edition, from any launcher or client. Nothing else on your screen gets in the clip.' : 'Everything on your main screen, all the time'}>
              <select value={s.target} onChange={(e) => set({ target: e.target.value })}><option value="game">Only Minecraft</option><option value="screen">Whole screen</option></select>
            </Row>
            <Row label="Quality" hint={s.height === 2160 ? 'For real 4K, play in full screen on a 4K or larger display' : 'Lower is lighter on your Mac'}>
              <select value={s.height} onChange={pick('height')}>{[720, 1080, 1440, 2160].map((n) => <option key={n} value={n}>{n === 2160 ? '4K' : `${n}p`}</option>)}</select>
            </Row>
            <Row label="Frame rate of the clip" hint={s.fps > 60 ? `Up to ${s.fps}, if your game, screen and Mac can keep up${s.height === 2160 ? '. 4K often stays near 60' : ''}` : null}>
              <select value={s.fps} onChange={pick('fps')}>{[240, 120, 60, 30].map((n) => <option key={n} value={n}>{n} fps</option>)}</select>
            </Row>
            <Row label="Record my microphone" hint={r.micSupported ? 'Mixed with the game sound' : 'Needs macOS 15 or newer'}>
              <span className="switch"><input type="checkbox" disabled={!r.micSupported} checked={s.mic} onChange={(e) => set({ mic: e.target.checked })} /></span>
            </Row>
          </div>
          <p className="quiet">Changing these starts the recording over. Keep the app open while you play; its window can be closed. Clips stay on your Mac.</p>
        </section>
      </>}
    </div>
  )
}
