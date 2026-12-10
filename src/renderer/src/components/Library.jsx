import { useEffect, useRef, useState } from 'react'
import { motion, AnimatePresence } from 'framer-motion'
import {
  ChevronDown, Film, Image as ImageIcon, Music, AudioLines, Package,
  Play, Pause, FolderOpen, MousePointerClick, HardDrive, X, Trash2
} from 'lucide-react'
import { TagChips, EmptyState, Waveform, IconBtn } from './ui.jsx'

export const mediaUrl = (id, kind = 'asset') => `media://localhost/${kind}/${id}`

const SECTIONS = [
  { type: 'clip', label: 'Clips', icon: Film },
  { type: 'thumbnail', label: 'Thumbnails', icon: ImageIcon },
  { type: 'music', label: 'Music', icon: Music },
  { type: 'sfx', label: 'SFX', icon: AudioLines },
  { type: 'audio', label: 'Audio', icon: Package }
]

const TYPE_META = Object.fromEntries(SECTIONS.map((s) => [s.type, s]))

const EASE = [0.22, 1, 0.36, 1]

function formatSize(bytes) {
  if (bytes == null) return ''
  if (bytes > 1e9) return `${(bytes / 1e9).toFixed(1)} GB`
  return `${(bytes / 1e6).toFixed(0)} MB`
}

/* ---------- cards ---------- */

function DeleteBadge({ onDelete }) {
  return (
    <button
      className="card-delete"
      title="Remove from library (file stays on disk)"
      aria-label="Delete asset"
      onClick={(e) => {
        e.stopPropagation()
        onDelete?.()
      }}
    >
      <Trash2 size={13} />
    </button>
  )
}

function MissingBadge() {
  return <span className="missing-badge">missing file</span>
}

function CardShell({ asset, children, onOpen, onDelete, tagMap }) {
  return (
    <motion.div
      className={`asset-card glass${asset.available === false ? ' missing' : ''}`}
      layout
      initial={{ opacity: 0, y: 18, scale: 0.96 }}
      animate={{ opacity: 1, y: 0, scale: 1 }}
      exit={{ opacity: 0, scale: 0.94 }}
      transition={{ duration: 0.35, ease: EASE }}
      draggable
      onDragStart={(e) => {
        e.dataTransfer.setData('application/x-mc-asset', String(asset.id))
        e.dataTransfer.effectAllowed = 'copyMove'
      }}
    >
      <button className="asset-open" onClick={onOpen} aria-label={`Open ${asset.filename}`}>
        {children}
      </button>
      {asset.available === false && <MissingBadge />}
      <DeleteBadge onDelete={onDelete} />
      <div className="asset-meta">
        <span className="asset-name" title={asset.filename}>{asset.filename}</span>
        <TagChips names={tagMap[asset.id] || []} />
        <span className="asset-sub">
          {TYPE_META[asset.type]?.label} · {formatSize(asset.size)}
        </span>
      </div>
    </motion.div>
  )
}

function ClipCard({ asset, onOpen, onDelete, tagMap }) {
  const [hover, setHover] = useState(false)
  const [imgErr, setImgErr] = useState(false)
  const videoRef = useRef(null)
  return (
    <CardShell asset={asset} onOpen={onOpen} onDelete={onDelete} tagMap={tagMap}>
      <div
        className="thumb-frame"
        onMouseEnter={() => {
          setHover(true)
          videoRef.current?.play().catch(() => {})
        }}
        onMouseLeave={() => {
          setHover(false)
          const v = videoRef.current
          if (v) { v.pause(); v.currentTime = 0 }
        }}
      >
        {!imgErr && (
          <img
            src={mediaUrl(asset.id, 'thumb')}
            alt=""
            loading="lazy"
            draggable={false}
            onError={() => setImgErr(true)}
          />
        )}
        <video
          ref={videoRef}
          src={mediaUrl(asset.id)}
          muted
          loop
          playsInline
          preload="none"
          className={hover ? 'preview-on' : ''}
        />
        <span className="thumb-play"><Play size={18} fill="currentColor" /></span>
        {asset.duration != null && (
          <span className="thumb-duration">
            {Math.floor(asset.duration / 60)}:{String(Math.round(asset.duration % 60)).padStart(2, '0')}
          </span>
        )}
      </div>
    </CardShell>
  )
}

function ThumbCard({ asset, onOpen, onDelete, tagMap }) {
  const [imgErr, setImgErr] = useState(false)
  return (
    <CardShell asset={asset} onOpen={onOpen} onDelete={onDelete} tagMap={tagMap}>
      <div className="thumb-frame image">
        {!imgErr ? (
          <img
            src={mediaUrl(asset.id)}
            alt={asset.filename}
            loading="lazy"
            draggable={false}
            onError={() => setImgErr(true)}
          />
        ) : (
          <div className="thumb-broken"><ImageIcon size={22} /></div>
        )}
      </div>
    </CardShell>
  )
}

function AudioCard({ asset, onDelete, tagMap }) {
  const [playing, setPlaying] = useState(false)
  const [missing, setMissing] = useState(asset.available === false)
  const audioRef = useRef(null)
  return (
    <motion.div
      className={`asset-card glass audio-card${asset.available === false ? ' missing' : ''}`}
      layout
      initial={{ opacity: 0, y: 18, scale: 0.96 }}
      animate={{ opacity: 1, y: 0, scale: 1 }}
      exit={{ opacity: 0, scale: 0.94 }}
      transition={{ duration: 0.35, ease: EASE }}
      draggable
      onDragStart={(e) => {
        e.dataTransfer.setData('application/x-mc-asset', String(asset.id))
        e.dataTransfer.effectAllowed = 'copyMove'
      }}
    >
      <div className="audio-row">
        <button
          className="play-btn"
          onClick={() => {
            const a = audioRef.current
            if (!a) return
            if (playing) { a.pause() } else { a.play().catch(() => {}) }
          }}
          aria-label={playing ? 'Pause' : 'Play'}
        >
          {playing ? <Pause size={16} fill="currentColor" /> : <Play size={16} fill="currentColor" />}
        </button>
        <Waveform seed={asset.id} playing={playing} />
        <audio
          ref={audioRef}
          src={mediaUrl(asset.id)}
          onPlay={() => setPlaying(true)}
          onPause={() => setPlaying(false)}
          onEnded={() => setPlaying(false)}
          onError={() => setMissing(true)}
        />
      </div>
      {asset.available === false && <MissingBadge />}
      <DeleteBadge onDelete={onDelete} />
      <div className="asset-meta">
        <span className="asset-name" title={asset.filename}>{asset.filename}</span>
        <TagChips names={tagMap[asset.id] || []} />
        <span className="asset-sub">
          {TYPE_META[asset.type]?.label} · {formatSize(asset.size)}
        </span>
      </div>
    </motion.div>
  )
}

function AssetCard({ asset, onOpen, onDelete, tagMap }) {
  if (asset.type === 'clip') return <ClipCard asset={asset} onOpen={onOpen} onDelete={onDelete} tagMap={tagMap} />
  if (asset.type === 'thumbnail') return <ThumbCard asset={asset} onOpen={onOpen} onDelete={onDelete} tagMap={tagMap} />
  return <AudioCard asset={asset} onDelete={onDelete} tagMap={tagMap} />
}

/* ---------- drop zone ---------- */

function DropZone({ type, label, onFiles, onAsset, hero = false }) {
  const [over, setOver] = useState(false)
  return (
    <div
      className={`dropzone${over ? ' over' : ''}${hero ? ' hero' : ''}`}
      onDragOver={(e) => {
        if (e.dataTransfer.types.includes('Files') || e.dataTransfer.types.includes('application/x-mc-asset')) {
          e.preventDefault()
          setOver(true)
        }
      }}
      onDragLeave={() => setOver(false)}
      onDrop={async (e) => {
        e.preventDefault()
        setOver(false)
        const assetId = e.dataTransfer.getData('application/x-mc-asset')
        if (assetId && type) {
          onAsset?.(Number(assetId), type)
          return
        }
        if (assetId) return
        const paths = [...e.dataTransfer.files]
          .map((f) => window.api.getPathForFile(f))
          .filter(Boolean)
        if (paths.length) onFiles?.(paths)
      }}
    >
      <HardDrive size={hero ? 26 : 16} />
      <span>{hero ? `Drop ${label.toLowerCase()} here` : `Drop ${label.toLowerCase()} here`}</span>
      {hero && <span className="dropzone-sub">or drag existing assets onto a section to recategorize</span>}
    </div>
  )
}

/* ---------- section ---------- */

function Section({ type, assets, tagMap, defaultOpen = false, onFiles, onAsset, onOpen, onChanged }) {
  const [open, setOpen] = useState(defaultOpen)
  const meta = TYPE_META[type]
  const items = assets.filter((a) => a.type === type)
  const Icon = meta.icon

  return (
    <section className="library-section">
      <button className="section-header glass" onClick={() => setOpen(!open)}>
        <span className="section-icon"><Icon size={16} /></span>
        <span className="section-title">{meta.label}</span>
        <span className="section-count">{items.length}</span>
        <motion.span
          className="section-chevron"
          animate={{ rotate: open ? 0 : -90 }}
          transition={{ duration: 0.3, ease: EASE }}
        >
          <ChevronDown size={16} />
        </motion.span>
      </button>

      <AnimatePresence initial={false}>
        {open && (
          <motion.div
            className="section-body"
            initial={{ height: 0, opacity: 0 }}
            animate={{ height: 'auto', opacity: 1 }}
            exit={{ height: 0, opacity: 0 }}
            transition={{ duration: 0.35, ease: EASE }}
          >
            <DropZone
              type={type}
              label={meta.label}
              onFiles={onFiles}
              onAsset={(id, targetType) => onAsset(id, targetType, onChanged)}
            />
            {items.length === 0 ? (
              <EmptyState
                icon={Icon}
                title={`No ${meta.label.toLowerCase()} yet`}
                sub="Drag files here or use Add Folder."
              />
            ) : (
              <motion.div className="asset-grid" layout>
                <AnimatePresence mode="popLayout">
                  {items.map((a) => (
                    <AssetCard
                      key={a.id}
                      asset={a}
                      tagMap={tagMap}
                      onOpen={() => onOpen(a)}
                      onDelete={async () => {
                        await window.api.deleteAssets([a.id])
                        onChanged?.()
                      }}
                    />
                  ))}
                </AnimatePresence>
              </motion.div>
            )}
          </motion.div>
        )}
      </AnimatePresence>
    </section>
  )
}

/* ---------- viewers ---------- */

export function AssetModal({ asset, onClose, onDeleted }) {
  const [err, setErr] = useState(false)
  if (!asset) return null
  const remove = async () => {
    await window.api.deleteAssets([asset.id])
    onDeleted?.()
    onClose()
  }
  return (
    <motion.div
      className="modal-backdrop"
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      onClick={onClose}
    >
      <motion.div
        className="modal glass"
        initial={{ opacity: 0, scale: 0.92, y: 20 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        exit={{ opacity: 0, scale: 0.95, y: 10 }}
        transition={{ duration: 0.3, ease: EASE }}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="modal-head">
          <span className="asset-name">{asset.filename}</span>
          <div className="modal-actions">
            <button className="glass-btn small danger" onClick={remove}>
              <Trash2 size={13} /> Delete
            </button>
            <IconBtn icon={X} onClick={onClose} label="Close" />
          </div>
        </div>
        {err ? (
          <div className="modal-error">
            This file can't be played — it may be missing or in an unsupported format.
          </div>
        ) : (
          <video
            className="modal-video"
            src={mediaUrl(asset.id, 'play')}
            controls
            autoPlay
            playsInline
            onError={() => setErr(true)}
          />
        )}
      </motion.div>
    </motion.div>
  )
}

export function Lightbox({ asset, onClose, onDeleted }) {
  const [err, setErr] = useState(false)
  if (!asset) return null
  const remove = async () => {
    await window.api.deleteAssets([asset.id])
    onDeleted?.()
    onClose()
  }
  return (
    <motion.div
      className="modal-backdrop"
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      onClick={onClose}
    >
      <motion.div
        className="lightbox"
        initial={{ opacity: 0, scale: 0.9 }}
        animate={{ opacity: 1, scale: 1 }}
        exit={{ opacity: 0, scale: 0.95 }}
        transition={{ duration: 0.25, ease: EASE }}
        onClick={(e) => e.stopPropagation()}
      >
        {err ? (
          <div className="modal-error">This image can't be loaded — the file may be missing.</div>
        ) : (
          <img src={mediaUrl(asset.id)} alt={asset.filename} onError={() => setErr(true)} />
        )}
        <div className="modal-head lightbox-head">
          <span className="asset-name">{asset.filename}</span>
          <div className="modal-actions">
            <button className="glass-btn small danger" onClick={remove}>
              <Trash2 size={13} /> Delete
            </button>
            <IconBtn icon={X} onClick={onClose} label="Close" />
          </div>
        </div>
      </motion.div>
    </motion.div>
  )
}

/* ---------- page ---------- */

export default function Library({ page, assets, tagMap, onChanged, openViewer }) {
  const single = page !== 'library' ? TYPE_META[{ thumbnails: 'thumbnail', clips: 'clip', music: 'music', audio: 'audio', sfx: 'sfx' }[page]]?.type : null

  const handleFiles = async (paths) => {
    await window.api.addFiles(paths)
    onChanged?.()
  }

  const handleAssetDrop = async (id, targetType, refresh) => {
    const asset = assets.find((a) => a.id === id)
    if (asset && asset.type !== targetType) {
      await window.api.setAssetType(id, targetType)
    }
    refresh?.()
  }

  const openAsset = (a) => {
    if (a.type === 'clip') openViewer({ kind: 'video', asset: a })
    else if (a.type === 'thumbnail') openViewer({ kind: 'image', asset: a })
  }

  if (single) {
    const meta = TYPE_META[single]
    const items = assets.filter((a) => a.type === single)
    return (
      <div className="page">
        <DropZone
          type={single}
          label={meta.label}
          hero
          onFiles={handleFiles}
          onAsset={(id, targetType) => handleAssetDrop(id, targetType, onChanged)}
        />
        <Section
          type={single}
          assets={assets}
          tagMap={tagMap}
          onFiles={handleFiles}
          onAsset={handleAssetDrop}
          onOpen={openAsset}
          onChanged={onChanged}
        />
        {items.length === 0 && null}
        <p className="page-hint"><MousePointerClick size={13} /> {meta.label} — {items.length} item(s)</p>
      </div>
    )
  }

  return (
    <div className="page">
      <div className="library-hero">
        <div className="page-head">
          <h2>Library</h2>
          <p>Your local media, organized by type. Expand a section to browse, or drag files onto the square to add them.</p>
        </div>
        <DropZone
          type={null}
          label="Media"
          hero
          onFiles={handleFiles}
        />
      </div>
      {SECTIONS.map((s) => (
        <Section
          key={s.type}
          type={s.type}
          assets={assets}
          tagMap={tagMap}
          onFiles={handleFiles}
          onAsset={handleAssetDrop}
          onOpen={openAsset}
          onChanged={onChanged}
        />
      ))}
    </div>
  )
}

export { SECTIONS }
export const LIBRARY_ICONS = { Film, ImageIcon, Music, AudioLines, Package, FolderOpen }
