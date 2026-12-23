import { useEffect, useRef, useState } from 'react'
import { Download, RotateCw } from 'lucide-react'
import { Modal } from './ui.jsx'
import { formatSize } from '../lib.js'

// step: offer -> loading -> installing, then the app reopens by itself.
// ready: already downloaded in the background. now: skip the offer, the click on
// "Restart to update" was the yes.
// failed can be retried; manual is for when the app can't replace itself.
export default function Update({ info, ready, now, onClose }) {
  const [step, setStep] = useState(now ? 'installing' : 'offer')
  const [percent, setPercent] = useState(0)
  const open = useRef(true)
  useEffect(() => window.api.onUpdateProgress(setPercent), [])
  useEffect(() => { open.current = true; return () => { open.current = false } }, [])

  const update = async () => {
    setPercent(0)
    setStep(ready ? 'installing' : 'loading')
    if (!await window.api.downloadUpdate()) return setStep('failed')
    // closed meanwhile: keep the download, but don't quit on someone who chose Later
    if (!open.current) return
    setStep('installing')
    if (!await window.api.installUpdate()) setStep('manual')
  }
  const started = useRef(false)
  useEffect(() => {
    if (!now || started.current) return
    started.current = true
    update()
  }, [])
  const manual = async () => { if (!await window.api.openUpdate()) setStep('failed') }
  const busy = step === 'loading' || step === 'installing'

  return (
    <Modal onClose={step === 'installing' ? () => {} : onClose} label={`Update to version ${info.version}`} className="update">
      <h2>Version {info.version} is here</h2>
      <p className="quiet">You have {info.current}.</p>
      {step !== 'manual' && info.notes.length > 0 && <ul>{info.notes.map((n) => <li key={n}>{n}</li>)}</ul>}
      {step === 'offer' && <p className="quiet">The app closes and reopens by itself. Your library and settings stay as they are.</p>}
      {step === 'loading' && <label className="loading">Downloading, {percent}% <progress max="100" value={percent} /></label>}
      {step === 'installing' && <label className="loading">Installing, the app will reopen in a moment <progress /></label>}
      {step === 'failed' && <p className="bad" role="alert">The update didn't download. Check your internet connection and try again.</p>}
      {step === 'manual' && <>
        <p role="alert">The app couldn't replace itself, so this update needs one step from you:</p>
        <ol>
          <li>The app closes and the update opens.</li>
          <li>Drag MC Clips Organizer into Applications and choose Replace.</li>
          <li>Open the app again. Your library and settings stay as they are.</li>
        </ol>
      </>}
      <footer>
        <button className="btn" disabled={step === 'installing'} onClick={onClose}>Later</button>
        {step === 'manual'
          ? <button className="btn primary" onClick={manual}>Quit and open the update</button>
          : <button className="btn primary" disabled={busy} onClick={update}>{ready ? <RotateCw size={16} /> : <Download size={16} />} {step === 'failed' ? 'Try again' : ready ? 'Restart to update' : `Update now (${formatSize(info.size)})`}</button>}
      </footer>
    </Modal>
  )
}
