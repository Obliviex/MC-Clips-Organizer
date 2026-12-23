import { useEffect, useRef, useState } from 'react'
import { motion } from 'framer-motion'
import { Play, Pause, X } from 'lucide-react'
import { baseName, formatTime, mediaUrl } from '../lib.js'
import { IconBtn } from './ui.jsx'

const BARS = 140
const MAX_DECODE = 40e6 // decoding very large files would use too much memory
const cache = new Map()

async function loadPeaks(asset) {
  if (cache.has(asset.path)) return cache.get(asset.path)
  if (asset.size > MAX_DECODE) return null
  const buf = await (await fetch(mediaUrl(asset.id, 'play'))).arrayBuffer()
  const audio = await new OfflineAudioContext(1, 1, 22050).decodeAudioData(buf)
  const data = audio.getChannelData(0)
  const step = Math.max(1, Math.floor(data.length / BARS))
  const peaks = Array.from({ length: BARS }, (_, i) => {
    let max = 0
    for (let j = i * step; j < (i + 1) * step && j < data.length; j += 8) max = Math.max(max, Math.abs(data[j]))
    return max
  })
  const top = Math.max(...peaks, 0.01)
  const out = peaks.map((p) => p / top)
  cache.set(asset.path, out)
  return out
}

// Floating player along the bottom of the window. `audioRef` is owned by App so cards
// can pause and resume the same element.
export default function Player({ asset, playing, setPlaying, audioRef, onClose, onOpen }) {
  const [time, setTime] = useState(0)
  const [duration, setDuration] = useState(asset.duration || 0)
  const [peaks, setPeaks] = useState(null)
  const [error, setError] = useState(false)

  useEffect(() => {
    let live = true
    setTime(0)
    setError(false)
    setPeaks(null)
    setDuration(asset.duration || 0)
    loadPeaks(asset).then((p) => live && setPeaks(p)).catch(() => {})
    audioRef.current.play().catch(() => {})
    return () => { live = false }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [asset.id, asset.path])

  const toggle = () => (playing ? audioRef.current.pause() : audioRef.current.play().catch(() => {}))
  const ratio = duration ? time / duration : 0

  return (
    <motion.section className="player" aria-label="Player" initial={{ y: 100, opacity: 0 }} animate={{ y: 0, opacity: 1 }}
      exit={{ y: 100, opacity: 0 }} transition={{ type: 'spring', stiffness: 320, damping: 32 }}>
      <audio ref={audioRef} src={mediaUrl(asset.id, 'play')}
        onPlay={() => setPlaying(true)} onPause={() => setPlaying(false)} onEnded={() => setPlaying(false)}
        onTimeUpdate={(e) => setTime(e.target.currentTime)}
        onLoadedMetadata={(e) => Number.isFinite(e.target.duration) && setDuration(e.target.duration)}
        onError={() => { setError(true); setPlaying(false) }} />
      <button className="play-btn" onClick={toggle} aria-label={playing ? 'Pause' : 'Play'} disabled={error}>
        {playing ? <Pause size={18} fill="currentColor" /> : <Play size={18} fill="currentColor" />}
      </button>
      <button className="player-name" onClick={onOpen} title="Show details">{baseName(asset.filename)}</button>
      {error ? <p className="player-error">This file can't be played. It may have moved, or the format isn't supported.</p> : (
        <>
          <span className="time">{formatTime(time) || '0:00'}</span>
          <div className="seek">
            <svg viewBox={`0 0 ${BARS * 4} 40`} preserveAspectRatio="none" aria-hidden="true">
              {(peaks || Array(BARS).fill(0)).map((p, i) => {
                const h = Math.max(2, p * 38)
                return <rect key={i} x={i * 4} y={20 - h / 2} width="2.4" height={h} className={i / BARS < ratio ? 'past' : ''} />
              })}
            </svg>
            <input type="range" min="0" max={duration || 0} step="0.05" value={Math.min(time, duration)} aria-label="Seek"
              aria-valuetext={formatTime(time)}
              onChange={(e) => { audioRef.current.currentTime = +e.target.value; setTime(+e.target.value) }} />
          </div>
          <span className="time">{formatTime(duration)}</span>
        </>
      )}
      <IconBtn icon={X} label="Close player" onClick={onClose} />
    </motion.section>
  )
}
