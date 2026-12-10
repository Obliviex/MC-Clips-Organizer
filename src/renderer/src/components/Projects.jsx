import { useEffect, useState } from 'react'
import { motion, AnimatePresence } from 'framer-motion'
import { Plus, FolderKanban, Film, Image as ImageIcon, Music, Trash2 } from 'lucide-react'
import { EmptyState, IconBtn } from './ui.jsx'
import { mediaUrl } from './Library.jsx'

const EASE = [0.22, 1, 0.36, 1]

const TYPE_ICON = { clip: Film, thumbnail: ImageIcon, music: Music, sfx: Music, audio: Music }

export default function Projects({ onChanged }) {
  const [projects, setProjects] = useState([])
  const [activeId, setActiveId] = useState(null)
  const [items, setItems] = useState([])
  const [dragOver, setDragOver] = useState(false)

  const load = async () => {
    const list = await window.api.listProjects()
    setProjects(list)
    return list
  }

  useEffect(() => {
    load().then((list) => {
      if (list.length && !activeId) select(list[0])
    })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const select = async (p) => {
    setActiveId(p.id)
    setItems(await window.api.projectAssets(p.id))
  }

  const create = async () => {
    const p = await window.api.createProject(`Project ${projects.length + 1}`)
    await load()
    select(p)
  }

  const attachPaths = async (paths) => {
    if (!activeId || !paths?.length) return
    const res = await window.api.addFiles(paths)
    for (const id of res.ids || []) await window.api.attachProject(activeId, id)
    setItems(await window.api.projectAssets(activeId))
    load()
    onChanged?.()
  }

  return (
    <div className="page">
      <div className="page-head">
        <h2>Projects</h2>
        <p>Group assets into videos and series. Drag assets here or drop files to add them.</p>
      </div>

      <div className="projects-layout">
        <div className="scripts-list glass">
          <div className="scripts-list-head">
            <h3>Projects</h3>
            <IconBtn icon={Plus} onClick={create} label="New project" />
          </div>
          <div className="scripts-items">
            <AnimatePresence initial={false}>
              {projects.map((p) => (
                <motion.button
                  key={p.id}
                  className={`script-item${p.id === activeId ? ' active' : ''}`}
                  onClick={() => select(p)}
                  layout
                  initial={{ opacity: 0, x: -10 }}
                  animate={{ opacity: 1, x: 0 }}
                  exit={{ opacity: 0, x: -10 }}
                  transition={{ duration: 0.25, ease: EASE }}
                >
                  <FolderKanban size={14} />
                  <span className="script-item-title">{p.title}</span>
                  <span className="script-item-date">{p.asset_count} asset(s)</span>
                </motion.button>
              ))}
            </AnimatePresence>
            {projects.length === 0 && (
              <EmptyState icon={FolderKanban} title="No projects" sub="Create one to group assets." />
            )}
          </div>
        </div>

        <div className="scripts-editor glass">
          {!activeId ? (
            <EmptyState icon={FolderKanban} title="Select a project" />
          ) : (
            <>
              <div className="editor-head">
                <h3 className="project-title">
                  {projects.find((p) => p.id === activeId)?.title}
                </h3>
                <IconBtn
                  icon={Trash2}
                  danger
                  label="Delete project"
                  onClick={async () => {
                    await window.api.deleteProject(activeId)
                    setActiveId(null)
                    setItems([])
                    load()
                  }}
                />
              </div>

              <div
                className={`project-drop${dragOver ? ' over' : ''}`}
                onDragOver={(e) => {
                  if (e.dataTransfer.types.includes('Files') || e.dataTransfer.types.includes('application/x-mc-asset')) {
                    e.preventDefault()
                    setDragOver(true)
                  }
                }}
                onDragLeave={() => setDragOver(false)}
                onDrop={async (e) => {
                  e.preventDefault()
                  setDragOver(false)
                  const assetId = e.dataTransfer.getData('application/x-mc-asset')
                  if (assetId) {
                    await window.api.attachProject(activeId, Number(assetId))
                    setItems(await window.api.projectAssets(activeId))
                    load()
                    return
                  }
                  const paths = [...e.dataTransfer.files]
                    .map((f) => window.api.getPathForFile(f))
                    .filter(Boolean)
                  attachPaths(paths)
                }}
              >
                Drop assets or files to add to this project
              </div>

              <div className="project-grid">
                <AnimatePresence mode="popLayout">
                  {items.map((a) => {
                    const Icon = TYPE_ICON[a.type] || Film
                    return (
                      <motion.div
                        key={a.id}
                        className="attach-chip glass project-asset"
                        layout
                        initial={{ opacity: 0, scale: 0.9 }}
                        animate={{ opacity: 1, scale: 1 }}
                        exit={{ opacity: 0, scale: 0.9 }}
                        transition={{ duration: 0.25, ease: EASE }}
                      >
                        {a.type === 'clip' || a.type === 'thumbnail' ? (
                          <img
                            className="project-thumb"
                            src={a.type === 'clip' ? mediaUrl(a.id, 'thumb') : mediaUrl(a.id)}
                            alt=""
                            loading="lazy"
                          />
                        ) : (
                          <span className="project-icon"><Icon size={16} /></span>
                        )}
                        <span className="project-asset-name">{a.filename}</span>
                        <button
                          className="attach-remove"
                          onClick={async () => {
                            await window.api.detachProject(activeId, a.id)
                            setItems(await window.api.projectAssets(activeId))
                            load()
                          }}
                          aria-label="Remove"
                        >
                          ×
                        </button>
                      </motion.div>
                    )
                  })}
                </AnimatePresence>
                {items.length === 0 && (
                  <EmptyState icon={FolderKanban} title="Empty project" sub="Drag assets here." />
                )}
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  )
}
