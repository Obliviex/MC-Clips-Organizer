import { useEffect, useState } from 'react'
import { Download } from 'lucide-react'
import { Modal } from './ui.jsx'
import { formatSize } from '../lib.js'

// step: offer -> loading -> ready (or failed, which can be retried)
export default function Update({ info, onClose }) {
  const [step, setStep] = useState('offer')
  const [percent, setPercent] = useState(0)
  useEffect(() => window.api.onUpdateProgress(setPercent), [])

  const download = async () => {
    setPercent(0)
    setStep('loading')
    setStep(await window.api.downloadUpdate() ? 'ready' : 'failed')
  }
  const install = async () => { if (!await window.api.installUpdate()) setStep('failed') }

  return (
    <Modal onClose={onClose} label={`Update to version ${info.version}`} className="update">
      <h2>Version {info.version} is here</h2>
      <p className="quiet">You have {info.current}.</p>
      {step !== 'ready' && info.notes.length > 0 && <ul>{info.notes.map((n) => <li key={n}>{n}</li>)}</ul>}
      {step === 'loading' && <label className="loading">Downloading, {percent}% <progress max="100" value={percent} /></label>}
      {step === 'failed' && <p className="bad" role="alert">The update didn't download. Check your internet connection and try again.</p>}
      {step === 'ready' && <ol>
        <li>The app closes and the update opens.</li>
        <li>Drag MC Clips Organizer into Applications and choose Replace.</li>
        <li>Open the app again. Your library and settings stay as they are.</li>
      </ol>}
      <footer>
        <button className="btn" onClick={onClose}>Later</button>
        {step === 'ready'
          ? <button className="btn primary" onClick={install}>Quit and open the update</button>
          : <button className="btn primary" disabled={step === 'loading'} onClick={download}><Download size={16} /> {step === 'failed' ? 'Try again' : `Download (${formatSize(info.size)})`}</button>}
      </footer>
    </Modal>
  )
}
