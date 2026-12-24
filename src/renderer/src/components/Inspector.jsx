import { useEffect, useRef, useState } from 'react'
import { X, ChevronLeft, ChevronRight, FolderOpen, Trash2, Play, Pause, Link2, Copy } from 'lucide-react'
import AudioArt from './AudioArt.jsx'
import { HeartBtn, IconBtn, Modal, Stars, Tag, TagInput } from './ui.jsx'
import { AUDIO_TYPES, baseName, creditLine, formatSize, formatTime, isAudio, isTyping, mediaUrl, parseDate, TYPE } from '../lib.js'

export default function Inspector({ asset, step, onClose, tags, allTags, projects, refresh, notify, player }) {
  const [err, setErr] = useState(false)
  const [inProjects, setInProjects] = useState([])
  const audio = isAudio(asset)
  const playing = player.playing && player.asset?.id === asset.id
  const Icon = TYPE[asset.type].icon

  useEffect(() => {
    setErr(false)
    window.api.assetProjects(asset.id).then(setInProjects)
  }, [asset.id, asset.path])

  useEffect(() => {
    if (!step) return
    const onKey = (e) => {
      if (isTyping(e) || e.target.tagName === 'VIDEO') return
      if (e.key === 'ArrowLeft') step(-1)
      if (e.key === 'ArrowRight') step(1)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [step])

  const update = async (fields) => { await window.api.updateAssets([asset.id], fields); refresh() }
  const relink = async () => {
    const r = await window.api.relink(asset.id)
    if (r.ok) { await refresh(); notify('File found again') } else if (r.error) notify(r.error)
  }

  return (
    <Modal onClose={onClose} label={asset.filename} className="inspector">
      <div className={`stage${audio ? ' sound' : ''}`}>
        {!asset.available || err ? (
          <div className="stage-error">
            <Icon size={32} strokeWidth={1.4} />
            <p>{asset.available ? "This file can't be shown. The format may not be supported." : "This file isn't where it was. It may have been moved, renamed or deleted."}</p>
            {!asset.available && <button className="btn" onClick={relink}><Link2 size={15} /> Find the file</button>}
          </div>
        ) : audio ? (
          <button className="stage-sound" onClick={() => player.toggle(asset)} aria-label={playing ? 'Pause' : 'Play'}>
            <AudioArt type={asset.type} playing={playing} />
            <span className="btn primary">{playing ? <Pause size={15} fill="currentColor" /> : <Play size={15} fill="currentColor" />} {playing ? 'Pause' : 'Play'}</span>
          </button>
        ) : asset.type === 'clip' ? (
          <video key={asset.id + asset.path} src={mediaUrl(asset.id, 'play')} controls autoPlay playsInline onError={() => setErr(true)} />
        ) : (
          <img key={asset.id + asset.path} src={mediaUrl(asset.id)} alt={asset.filename} onError={() => setErr(true)} />
        )}
        {step && <div className="steps">
          <IconBtn icon={ChevronLeft} label="Previous" onClick={() => step(-1)} />
          <IconBtn icon={ChevronRight} label="Next" onClick={() => step(1)} />
        </div>}
      </div>

      <div className="details">
        <header>
          <h2>{baseName(asset.filename)}</h2>
          <IconBtn icon={X} label="Close" onClick={onClose} />
        </header>
        <p className="facts">
          {[asset.filename.split('.').pop().toUpperCase(), formatTime(asset.duration), formatSize(asset.size),
            `added ${parseDate(asset.created_at).toLocaleDateString()}`].filter(Boolean).join(' · ')}
        </p>

        <div className="rate">
          <Stars value={asset.rating} onChange={(rating) => update({ rating })} />
          <HeartBtn on={asset.favorite} size={20} onClick={() => update({ favorite: !asset.favorite })} />
        </div>

        <label className="switch">
          <input type="checkbox" checked={!!asset.used} onChange={(e) => update({ used: e.target.checked })} />
          <span>Used in a video</span>
        </label>

        {audio && (
          <fieldset>
            <legend>Shelf</legend>
            <div className="seg">
              {AUDIO_TYPES.map((t) => (
                <button key={t} className={asset.type === t ? 'on' : ''} aria-pressed={asset.type === t}
                  onClick={() => update({ type: t })}>{TYPE[t].label}</button>
              ))}
            </div>
          </fieldset>
        )}

        <fieldset>
          <legend>Tags</legend>
          <div className="wrap">
            {tags.map((t) => <Tag key={t} name={t} onRemove={async () => { await window.api.untagAsset(asset.id, t); refresh() }} />)}
          </div>
          <TagInput allTags={allTags} onAdd={async (t) => { await window.api.tagAssets([asset.id], t); refresh() }} />
        </fieldset>

        {projects.length > 0 && (
          <fieldset>
            <legend>Projects</legend>
            <div className="wrap">
              {projects.map((p) => {
                const on = inProjects.includes(p.id)
                return (
                  <button key={p.id} className={`chip${on ? ' on' : ''}`} aria-pressed={on} onClick={async () => {
                    await (on ? window.api.detachProject(p.id, asset.id) : window.api.attachProject(p.id, asset.id))
                    setInProjects(await window.api.assetProjects(asset.id))
                    refresh()
                  }}>{p.title}</button>
                )
              })}
            </div>
          </fieldset>
        )}

        {audio && asset.type !== 'audio' && <Credit key={asset.id} asset={asset} refresh={refresh} notify={notify} />}

        <footer>
          <button className="btn small" disabled={!asset.available} onClick={() => window.api.reveal(asset.id)}>
            <FolderOpen size={14} /> {window.api.platform === 'darwin' ? 'Show in Finder' : 'Show in folder'}
          </button>
          <button className="btn small danger" onClick={async () => {
            if (!confirm(`Remove “${asset.filename}” from your library?\n\nThe file stays on your disk, but its tags, rating and credits here are lost.`)) return
            onClose()
            await window.api.deleteAssets([asset.id])
            refresh()
          }}><Trash2 size={14} /> Remove</button>
        </footer>
      </div>
    </Modal>
  )
}

function Credit({ asset, refresh, notify }) {
  const [f, setF] = useState({
    artist: asset.artist || '', license: asset.license || '',
    credit_text: asset.credit_text || '', needs_credit: !!asset.needs_credit
  })
  const latest = useRef(f)
  const dirty = useRef(false)
  const save = async () => {
    if (!dirty.current) return
    dirty.current = false
    await window.api.setCredit(asset.id, latest.current)
    refresh()
  }
  // also saves when the window is closed with a field still focused
  useEffect(() => () => { save() }, []) // eslint-disable-line react-hooks/exhaustive-deps
  const change = (patch, now) => {
    latest.current = { ...latest.current, ...patch }
    dirty.current = true
    setF(latest.current)
    if (now) save()
  }
  const line = creditLine({ ...f, filename: asset.filename })
  return (
    <fieldset>
      <legend>Credit</legend>
      <label className="switch">
        <input type="checkbox" checked={f.needs_credit} onChange={(e) => change({ needs_credit: e.target.checked }, true)} />
        <span>Must be credited in the description</span>
      </label>
      <div className="two">
        <input value={f.artist} placeholder="Artist" aria-label="Artist" onChange={(e) => change({ artist: e.target.value })} onBlur={save} />
        <input value={f.license} placeholder="License" aria-label="License" onChange={(e) => change({ license: e.target.value })} onBlur={save} />
      </div>
      <textarea rows={2} value={f.credit_text} placeholder="Exact credit text, if the artist gives one" aria-label="Exact credit text"
        onChange={(e) => change({ credit_text: e.target.value })} onBlur={save} />
      {line && <button className="btn small" onClick={async () => { await window.api.copyText(line); notify('Credit copied') }}><Copy size={13} /> Copy credit</button>}
    </fieldset>
  )
}
