import { useCallback, useEffect, useRef, useState } from 'react'
import { Plus, Trash2, FileText, X } from 'lucide-react'
import { EmptyState, IconBtn } from './ui.jsx'
import DropSquare from './DropSquare.jsx'
import Picker, { MiniThumb } from './Picker.jsx'
import { baseName, parseDate, plural } from '../lib.js'

const countWords = (t) => t.trim().split(/\s+/).filter(Boolean).length

export default function Scripts({ assets, projects, openId, importFiles, openAsset, refresh, tool }) {
  const [scripts, setScripts] = useState(null)
  const [draft, setDraft] = useState(null)
  const [attached, setAttached] = useState([])
  const [saved, setSaved] = useState(true)
  const [picking, setPicking] = useState(false)
  const pending = useRef(null) // { id, fields } not yet written
  const timer = useRef(null)

  // Always writes what was typed to the script it was typed in, even if
  // another script has been opened since.
  const flush = useCallback(async () => {
    clearTimeout(timer.current)
    const p = pending.current
    if (!p) return
    pending.current = null
    const row = await window.api.updateScript(p.id, p.fields)
    if (row) setScripts((list) => list?.map((s) => (s.id === row.id ? row : s)))
    if (!pending.current) setSaved(true)
  }, [])

  const select = useCallback(async (s) => {
    await flush()
    setDraft(s)
    setAttached(s ? await window.api.scriptAssets(s.id) : [])
  }, [flush])

  useEffect(() => {
    window.api.listScripts().then((list) => {
      setScripts(list)
      select(list.find((s) => s.id === openId) || list[0] || null)
    })
    window.addEventListener('beforeunload', flush)
    return () => { window.removeEventListener('beforeunload', flush); flush() }
  }, [openId, flush, select])

  // Re-read attachments after library changes (removed or relinked files).
  const id = draft?.id
  useEffect(() => { if (id) window.api.scriptAssets(id).then(setAttached) }, [assets, id])

  const edit = (fields) => {
    setDraft((d) => ({ ...d, ...fields }))
    pending.current = { id, fields: { ...pending.current?.fields, ...fields } }
    setSaved(false)
    clearTimeout(timer.current)
    timer.current = setTimeout(flush, 600)
  }

  const create = async () => {
    await flush()
    const s = await window.api.createScript('Untitled script')
    setScripts(await window.api.listScripts())
    select(s)
    refresh()
  }

  const remove = async () => {
    if (!confirm(`Delete “${draft.title || 'Untitled script'}”? This can't be undone.`)) return
    pending.current = null
    await window.api.deleteScript(id)
    const list = await window.api.listScripts()
    setScripts(list)
    select(list[0] || null)
    refresh()
  }

  const attach = async (ids) => {
    for (const a of ids) await window.api.attachAsset(id, a)
    setAttached(await window.api.scriptAssets(id))
  }

  if (!scripts) return null
  const words = countWords(draft?.body || '')
  const mins = words / 150

  return (
    <div className="page split">
      <aside className="list">
        <header><h1>Scripts</h1><IconBtn icon={Plus} label="New script" onClick={create} /></header>
        {scripts.map((s) => {
          const live = s.id === id ? draft : s
          return (
            <button key={s.id} className={`list-item${s.id === id ? ' on' : ''}`} aria-current={s.id === id} onClick={() => select(s)}>
              <strong>{live.title || 'Untitled script'}</strong>
              <small>{parseDate(s.updated_at).toLocaleDateString()} · {plural(countWords(live.body), 'word')}</small>
            </button>
          )
        })}
      </aside>

      {!draft ? (
        <EmptyState icon={FileText} title="Write your first script" sub="Hooks, voiceover lines, shot lists. Everything saves as you type.">
          <button className="btn primary" onClick={create}><Plus size={16} /> New script</button>
        </EmptyState>
      ) : (
        <div className="desk">
          <div className="paper" key={id}>
            <input className="paper-title" value={draft.title} placeholder="Script title" aria-label="Script title" onChange={(e) => edit({ title: e.target.value })} />
            <textarea value={draft.body} placeholder="Open on the best moment of the video…" aria-label="Script" spellCheck
              onChange={(e) => edit({ body: e.target.value })} />
          </div>
          <aside className="desk-side">
            <dl>
              <div><dt>Words</dt><dd>{words}</dd></div>
              <div><dt>Read aloud</dt><dd>{words === 0 ? '0 min' : mins < 1 ? `${Math.ceil(mins * 60)} sec` : `${Math.round(mins)} min`}</dd></div>
            </dl>
            <p className="quiet" role="status">{saved ? 'Saved' : 'Saving…'}</p>
            {tool && <button className="btn small" disabled={!words} onClick={() => tool.onClick(draft)}><tool.icon size={14} /> {tool.label} {tool.badge && <span className="badge">{tool.badge}</span>}</button>}
            <fieldset>
              <legend>Project</legend>
              <select value={draft.project_id || ''} aria-label="Project" onChange={async (e) => { edit({ project_id: +e.target.value || null }); await flush(); refresh() }}>
                <option value="">None</option>
                {projects.map((p) => <option key={p.id} value={p.id}>{p.title}</option>)}
              </select>
            </fieldset>
            <fieldset>
              <legend>Media for this script</legend>
              {attached.map((a) => (
                <div key={a.id} className="row">
                  <button onClick={() => openAsset(a)}><MiniThumb asset={a} /><span>{baseName(a.filename)}</span></button>
                  <IconBtn icon={X} size={13} label={`Detach ${a.filename}`} onClick={async () => {
                    await window.api.detachAsset(id, a.id)
                    setAttached(await window.api.scriptAssets(id))
                  }} />
                </div>
              ))}
              <button className="btn small" onClick={() => setPicking(true)}><Plus size={14} /> From library</button>
              <DropSquare small onFiles={async (p) => attach((await importFiles(p)).ids)} />
            </fieldset>
            <button className="btn small danger" onClick={remove}><Trash2 size={14} /> Delete script</button>
          </aside>
        </div>
      )}
      {picking && <Picker title="Add media to this script" assets={assets} exclude={attached.map((a) => a.id)} onClose={() => setPicking(false)}
        onPick={async (ids) => { setPicking(false); await attach(ids) }} />}
    </div>
  )
}
