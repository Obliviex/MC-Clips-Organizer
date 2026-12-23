import { useCallback, useEffect, useRef, useState } from 'react'
import { ArrowLeft, Copy, FileText, Plus, Trash2, X, AlertTriangle, Clapperboard } from 'lucide-react'
import { EmptyState, IconBtn } from './ui.jsx'
import DropSquare from './DropSquare.jsx'
import Picker from './Picker.jsx'
import AssetCard from './AssetCard.jsx'
import { creditLine, mediaUrl, plural, TYPES } from '../lib.js'

function Cover({ project }) {
  const [bad, setBad] = useState(false)
  return project.cover_id && !bad
    ? <div className="frame"><img src={mediaUrl(project.cover_id, 'thumb')} alt="" onError={() => setBad(true)} /></div>
    : <div className="frame"><Clapperboard className="frame-icon" size={30} strokeWidth={1.4} /></div>
}

export default function Projects({ projects, openId, go, ...rest }) {
  const create = async () => {
    const p = await window.api.createProject('Untitled video')
    await rest.refresh()
    go('projects', p.id)
  }
  const project = projects.find((p) => p.id === openId)
  if (project) return <Project key={project.id} project={project} go={go} {...rest} />

  return (
    <div className="page">
      <section className="page-head">
        <div>
          <h1>Everything for <em>each video.</em></h1>
          <p>Keep an upload together: footage, thumbnail, music, scripts and credits.</p>
        </div>
        {projects.length > 0 && <button className="btn primary" onClick={create}><Plus size={16} strokeWidth={2.6} /> New project</button>}
      </section>
      {projects.length === 0 ? (
        <EmptyState icon={Clapperboard} title="No projects yet" sub="Start one for the next video you're working on.">
          <button className="btn primary" onClick={create}><Plus size={16} /> New project</button>
        </EmptyState>
      ) : (
        <div className="grid wide">
          {projects.map((p, i) => (
            <article className="card" key={p.id} style={{ '--i': Math.min(i, 14) }}>
              <button className="card-open" onClick={() => go('projects', p.id)}>
                <Cover key={p.cover_id} project={p} />
                <span className="card-meta">
                  <span className="card-name">{p.title || 'Untitled video'}</span>
                  <span className="card-sub">{plural(p.asset_count, 'file')} · {plural(p.script_count, 'script')}</span>
                </span>
              </button>
            </article>
          ))}
        </div>
      )}
    </div>
  )
}

function Project({ project, go, assets, tagMap, importFiles, openAsset, refresh, notify, player }) {
  const [items, setItems] = useState([])
  const [scripts, setScripts] = useState([])
  const [title, setTitle] = useState(project.title)
  const [notes, setNotes] = useState(project.notes || '')
  const [picking, setPicking] = useState(false)
  const pending = useRef({})
  const timer = useRef(null)
  const titleRef = useRef(null)

  const load = useCallback(async () => {
    setItems(await window.api.projectAssets(project.id))
    setScripts((await window.api.listScripts()).filter((s) => s.project_id === project.id))
  }, [project.id])
  useEffect(() => { load() }, [load, assets, project.asset_count])

  const flush = useCallback(async () => {
    clearTimeout(timer.current)
    if (!Object.keys(pending.current).length) return
    const fields = pending.current
    pending.current = {}
    await window.api.updateProject(project.id, fields)
    refresh()
  }, [project.id, refresh])
  useEffect(() => {
    if (project.title === 'Untitled video') titleRef.current?.select()
    window.addEventListener('beforeunload', flush)
    return () => { window.removeEventListener('beforeunload', flush); flush() }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [flush])
  const edit = (f) => {
    Object.assign(pending.current, f)
    clearTimeout(timer.current)
    timer.current = setTimeout(flush, 600)
  }

  const attach = async (ids) => {
    for (const id of ids) await window.api.attachProject(project.id, id)
    await refresh()
    await load()
  }

  const credits = items.map((a) => [a, creditLine(a)]).filter(([, l]) => l)
  const missing = items.filter((a) => a.needs_credit && !creditLine(a))

  return (
    <div className="page">
      <button className="back" onClick={() => go('projects')}><ArrowLeft size={15} /> All projects</button>
      <section className="project-head">
        <input ref={titleRef} className="project-title" value={title} placeholder="Video title" aria-label="Project title"
          onChange={(e) => { setTitle(e.target.value); edit({ title: e.target.value }) }} />
        <button className="btn" onClick={() => setPicking(true)}><Plus size={15} /> From library</button>
        <IconBtn icon={Trash2} danger label="Delete project" onClick={async () => {
          if (!confirm(`Delete “${title}”?\n\nIts files and scripts stay in your library.`)) return
          clearTimeout(timer.current)
          pending.current = {}
          await window.api.deleteProject(project.id)
          go('projects')
          refresh()
        }} />
      </section>

      <div className="project-body">
        <div>
          {items.length === 0 && <EmptyState icon={Clapperboard} title="Nothing in this project yet" sub="Add files from your library, or drop new ones on the square." />}
          {TYPES.map((t) => {
            const list = items.filter((a) => a.type === t.id)
            return list.length > 0 && (
              <section key={t.id} className="shelf" style={{ '--c': t.tint }}>
                <h2 className="static"><t.icon size={18} /> {t.label} <small>{list.length}</small></h2>
                <div className="grid">
                  {list.map((a) => (
                    <div key={a.id} className="removable">
                      <AssetCard asset={a} tags={tagMap[a.id] || []} selected={false} selecting={false}
                        playing={player.playing && player.asset?.id === a.id} onPlay={player.toggle}
                        onOpen={() => openAsset(a, TYPES.flatMap((x) => items.filter((i) => i.type === x.id)).map((i) => i.id))} onSelect={() => openAsset(a)} />
                      <IconBtn icon={X} size={14} label={`Take ${a.filename} out of this project`} onClick={async () => {
                        await window.api.detachProject(project.id, a.id)
                        refresh()
                      }} />
                    </div>
                  ))}
                </div>
              </section>
            )
          })}
        </div>
        <aside className="desk-side">
          <DropSquare label="Drop files for this video" onFiles={async (p) => attach((await importFiles(p)).ids)} />
          <fieldset>
            <legend>Notes</legend>
            <textarea rows={5} value={notes} placeholder="Upload date, title ideas, things to reshoot…" aria-label="Notes"
              onChange={(e) => { setNotes(e.target.value); edit({ notes: e.target.value }) }} />
          </fieldset>
          <fieldset>
            <legend>Scripts</legend>
            {scripts.map((s) => <div key={s.id} className="row"><button onClick={() => go('scripts', s.id)}><FileText size={15} /><span>{s.title || 'Untitled script'}</span></button></div>)}
            <button className="btn small" onClick={async () => {
              const s = await window.api.createScript(`${title || 'Untitled video'} script`)
              await window.api.updateScript(s.id, { project_id: project.id })
              refresh()
              go('scripts', s.id)
            }}><Plus size={14} /> Write a script</button>
          </fieldset>
          <fieldset>
            <legend>Credits for the description</legend>
            {missing.length > 0 && <p className="warn"><AlertTriangle size={15} /> <span>Credit still needed for {missing.map((a) => a.filename).join(', ')}.</span></p>}
            {credits.length > 0 ? (
              <>
                <ul className="credits">{credits.map(([a, l]) => <li key={a.id}>{l}</li>)}</ul>
                <button className="btn small" onClick={async () => { await window.api.copyText(credits.map(([, l]) => l).join('\n')); notify('Credits copied') }}><Copy size={13} /> Copy credits</button>
              </>
            ) : !missing.length && <p className="quiet">Fill in an artist on any music here and the credit shows up, ready to paste.</p>}
          </fieldset>
        </aside>
      </div>
      {picking && <Picker title="Add media to this project" assets={assets} exclude={items.map((a) => a.id)} onClose={() => setPicking(false)}
        onPick={async (ids) => { setPicking(false); await attach(ids) }} />}
    </div>
  )
}
