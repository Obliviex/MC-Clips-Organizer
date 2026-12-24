import { memo, useRef, useState } from 'react'
import { Play, Pause, Check, ImageOff, Star } from 'lucide-react'
import AudioArt from './AudioArt.jsx'
import Thumb from './Thumb.jsx'
import { HeartBtn } from './ui.jsx'
import { baseName, formatSize, formatTime, isAudio, mediaUrl, TYPE } from '../lib.js'

function Visual({ asset }) {
  const [broken, setBroken] = useState(false)
  const [preview, setPreview] = useState(false)
  const timer = useRef(null)
  const clip = asset.type === 'clip'
  const Icon = clip ? TYPE.clip.icon : ImageOff
  return (
    <div className="frame"
      onMouseEnter={() => { if (clip && asset.available) timer.current = setTimeout(() => setPreview(true), 250) }}
      onMouseLeave={() => { clearTimeout(timer.current); setPreview(false) }}>
      {broken || !asset.available ? <Icon className="frame-icon" size={26} strokeWidth={1.4} />
        : <Thumb id={asset.id} onFail={() => setBroken(true)} />}
      {preview && <video src={mediaUrl(asset.id, 'play')} muted loop autoPlay playsInline />}
      {clip && asset.duration != null && <span className="duration">{formatTime(asset.duration)}</span>}
    </div>
  )
}

function AssetCard({ asset, tags, selected, selecting, playing, index = 0, onOpen, onSelect, onPlay, onFavorite }) {
  const audio = isAudio(asset)
  return (
    <article className={`card ${asset.type}${selected ? ' selected' : ''}${asset.available ? '' : ' missing'}${selecting ? ' selecting' : ''}`}
      style={{ '--i': Math.min(index, 14) }}>
      <button className="card-open" aria-label={`Open ${asset.filename}`}
        onClick={(e) => (selecting || e.metaKey || e.ctrlKey || e.shiftKey ? onSelect(asset, e.shiftKey) : onOpen(asset))}>
        {audio
          ? <span className="frame audio">
              <AudioArt type={asset.type} playing={playing} />
              {asset.duration != null && <span className="duration">{formatTime(asset.duration)}</span>}
            </span>
          : <Visual key={asset.path} asset={asset} />}
        <span className="card-meta">
          <span className="card-name" title={asset.filename}>{baseName(asset.filename)}</span>
          <span className="card-sub">
            {asset.available ? formatSize(asset.size) : <b className="bad">File not found</b>}
            {asset.rating > 0 && <span className="rated" aria-label={`Rated ${asset.rating} of 5`}><Star size={12} fill="currentColor" strokeWidth={0} />{asset.rating}</span>}
            {!!asset.used && <span className="used">Used</span>}
            {tags.slice(0, 3).map((t) => <span key={t} className="tag">{t}</span>)}
            {tags.length > 3 && <span>+{tags.length - 3}</span>}
          </span>
        </span>
      </button>
      <button className="check" role="checkbox" aria-checked={selected} aria-label={`Select ${asset.filename}`}
        onClick={(e) => onSelect(asset, e.shiftKey)}>
        {selected && <Check size={14} strokeWidth={3} />}
      </button>
      {onFavorite && <HeartBtn className="card-heart" size={16} on={asset.favorite} label={`Favorite ${asset.filename}`} onClick={() => onFavorite(asset)} />}
      {audio && asset.available && (
        <button className="card-play" aria-label={`${playing ? 'Pause' : 'Play'} ${asset.filename}`} onClick={() => onPlay(asset)}>
          {playing ? <Pause size={17} fill="currentColor" /> : <Play size={17} fill="currentColor" />}
        </button>
      )}
    </article>
  )
}

export default memo(AssetCard)
