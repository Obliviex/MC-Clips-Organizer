import { useEffect, useMemo, useRef, useState } from 'react'
import { motion, AnimatePresence } from 'framer-motion'
import {
  Plus, Trash2, FileText, Clock, Type, Paperclip, X, Film, Image as ImageIcon
} from 'lucide-react'
import { EmptyState, IconBtn } from './ui.jsx'

const EASE = [0.22, 1, 0.36, 1]

function wordCount(text) {
  const t = text.trim()
  return t ? t.split(/\s+/).length : 0
}

export default function Scripts({ assets }) {
  const [scripts, setScripts] = useState([])
  const [activeId, setActiveId] = useState(null)
  const [title, setTitle] = useState('')
  const [body, setBody] = useState('')
  const [attached, setAttached] = useState([])
  const [dragOver, setDragOver] = useState(false)
  const saveTimer = useRef(null)

  const load = async () => {
    const list = await window.api.listScripts()
    setScripts(list)
    return list
  }

  useEffect(() => {
    load().then((list) => {
      if (list.length && !activeId) select(list[0])
    })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const select = async (s) => {
    setActiveId(s.id)
    setTitle(s.title)
    setBody(s.body || '')
    setAttached(await window.api.scriptAssets(s.id))
  }

  const scheduleSave = () => {
    clearTimeout(saveTimer.current)
    saveTimer.current = setTimeout(async () => {
      if (!activeId) return
      const updated = await window.api.updateScript(activeId, { title, body })
      setScripts((prev) => prev.map((s) => (s.id === activeId ? updated : s)))
    }, 700)
  }

  const create = async () => {
    const s = await window.api.createScript('Untitled script')
    await load()
    select(s)
  }

  const remove = async () => {
    if (!activeId) return
    if (!confirm('Delete this script?')) return
    await window.api.deleteScript(activeId)
    setActiveId(null)
    setTitle('')
    setBody('')
    setAttached([])
    load()
  }

  const attachPaths = async (paths) => {
    if (!activeId || !paths?.length) return
    const res = await window.api.addFiles(paths)
    for (const id of res.ids || []) await window.api.attachAsset(activeId, id)
    setAttached(await window.api.scriptAssets(activeId))
  }

  const attachAssetId = async (assetId) => {
    if (!activeId) return
    await window.api.attachAsset(activeId, assetId)
    setAttached(await window.api.scriptAssets(activeId))
  }

  const words = useMemo(() => wordCount(body), [body])
  const spokenMin = Math.max(1, Math.round(words / 150))

  return (
    <div className="page scripts-page">
      <div className="scripts-layout">
        {/* script list */}
        <div className="scripts-list glass">
          <div className="scripts-list-head">
            <h3>Scripts</h3>
            <IconBtn icon={Plus} onClick={create} label="New script" />
          </div>
          <div className="scripts-items">
            <AnimatePresence initial={false}>
              {scripts.map((s) => (
                <motion.button
                  key={s.id}
                  className={`script-item${s.id === activeId ? ' active' : ''}`}
                  onClick={() => select(s)}
                  layout
                  initial={{ opacity: 0, x: -10 }}
                  animate={{ opacity: 1, x: 0 }}
                  exit={{ opacity: 0, x: -10 }}
                  transition={{ duration: 0.25, ease: EASE }}
                >
                  <FileText size={14} />
                  <span className="script-item-title">{s.title || 'Untitled'}</span>
                  <span className="script-item-date">
                    {new Date(s.updated_at.replace(' ', 'T') + 'Z').toLocaleDateString()}
                  </span>
                </motion.button>
              ))}
            </AnimatePresence>
            {scripts.length === 0 && (
              <EmptyState icon={FileText} title="No scripts" sub="Create one to start writing." />
            )}
          </div>
        </div>

        {/* editor */}
        <div className="scripts-editor glass">
          {!activeId ? (
            <EmptyState icon={FileText} title="Select or create a script" />
          ) : (
            <>
              <div className="editor-head">
                <input
                  className="editor-title"
                  value={title}
                  placeholder="Script title"
                  onChange={(e) => { setTitle(e.target.value); scheduleSave() }}
                />
                <div className="editor-stats">
                  <span><Type size={12} /> {words} words</span>
                  <span><Clock size={12} /> ~{spokenMin} min spoken</span>
                  <IconBtn icon={Trash2} onClick={remove} label="Delete script" danger />
                </div>
              </div>
              <textarea
                className="editor-body"
                value={body}
                placeholder="Start writing…"
                onChange={(e) => { setBody(e.target.value); scheduleSave() }}
              />

              {/* attachments */}
              <div className="editor-attach">
                <div className="attach-label"><Paperclip size={13} /> Attached media</div>
                <div className="attach-row">
                  {attached.map((a) => (
                    <div key={a.id} className="attach-chip glass">
                      {a.type === 'clip' ? <Film size={12} /> : <ImageIcon size={12} />}
                      <span>{a.filename}</span>
                      <button
                        className="attach-remove"
                        onClick={async () => {
                          await window.api.detachAsset(activeId, a.id)
                          setAttached(await window.api.scriptAssets(activeId))
                        }}
                        aria-label="Detach"
                      >
                        <X size={11} />
                      </button>
                    </div>
                  ))}
                  {attached.length === 0 && <span className="attach-empty">Drop clips or thumbnails here</span>}
                </div>
                <div
                  className={`attach-drop${dragOver ? ' over' : ''}`}
                  onDragOver={(e) => {
                    e.preventDefault()
                    setDragOver(true)
                  }}
                  onDragLeave={() => setDragOver(false)}
                  onDrop={async (e) => {
                    e.preventDefault()
                    setDragOver(false)
                    const assetId = e.dataTransfer.getData('application/x-mc-asset')
                    if (assetId) return attachAssetId(Number(assetId))
                    const paths = [...e.dataTransfer.files]
                      .map((f) => window.api.getPathForFile(f))
                      .filter(Boolean)
                    attachPaths(paths)
                  }}
                >
                  <Paperclip size={14} /> Drop files or drag assets from the library
                </div>
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  )
}
