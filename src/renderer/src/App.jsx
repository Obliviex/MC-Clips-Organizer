import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { AnimatePresence, motion } from 'framer-motion'
import Nav from './components/Nav.jsx'
import Library from './components/Library.jsx'
import Scripts from './components/Scripts.jsx'
import Projects from './components/Projects.jsx'
import Inspector from './components/Inspector.jsx'
import CommandPalette from './components/CommandPalette.jsx'
import Replay from './components/Replay.jsx'
import Appearance from './components/Appearance.jsx'
import Update from './components/Update.jsx'
import Player from './components/Player.jsx'
import { useProUi } from '@pro/ui.jsx'
import { droppedPaths } from './components/DropSquare.jsx'
import { applyAppearance, DEFAULTS, loadAppearance, themeOf } from './appearance.js'
import { loadUserFonts } from './userFonts.js'
import { plural, TYPES } from './lib.js'

function importMessage(r) {
  if (!r.scanned) return 'No video, image or audio files in there'
  const parts = TYPES.filter((t) => r.counts[t.id]).map((t) => plural(r.counts[t.id], t.one))
  if (!parts.length) return r.skipped ? 'Already in your library' : "Those files couldn't be read"
  return `Added ${parts.join(', ')}${r.skipped ? ` (${r.skipped} already here)` : ''}`
}

export default function App() {
  const [route, setRoute] = useState({ page: 'library', id: null })
  const [assets, setAssets] = useState(null)
  const [tagLinks, setTagLinks] = useState([])
  const [projects, setProjects] = useState([])
  const [view, setView] = useState({ type: 'all', q: '', tag: null, sort: 'newest', unused: false, favorite: false, stars: 0 })
  const [palette, setPalette] = useState(false)
  const [viewer, setViewer] = useState(null) // { id, ids } — ids is the list the arrows step through
  const [toast, setToast] = useState(null)
  const [importing, setImporting] = useState(null)
  const [dragging, setDragging] = useState(false)
  const [trackId, setTrackId] = useState(null)
  const [playing, setPlaying] = useState(false)
  const [appearance, setAppearance] = useState(loadAppearance)
  const audioRef = useRef(null)
  const mainRef = useRef(null)

  const refresh = useCallback(async () => {
    const [a, t, p] = await Promise.all([window.api.listAssets(), window.api.listAssetTags(), window.api.listProjects()])
    setAssets(a)
    setTagLinks(t)
    setProjects(p)
  }, [])
  useEffect(() => { refresh() }, [refresh])
  // files may have been moved in Finder while the app was in the background
  useEffect(() => {
    window.addEventListener('focus', refresh)
    return () => window.removeEventListener('focus', refresh)
  }, [refresh])

  const changeAppearance = (a) => { applyAppearance(a); setAppearance(a) }
  const [userFonts, setUserFonts] = useState([])
  useEffect(() => {
    loadUserFonts().catch(() => []).then((fonts) => {
      setUserFonts(fonts)
      const a = loadAppearance()
      if (a.font.startsWith('user-') && !fonts.some((f) => f.id === a.font)) changeAppearance({ ...a, font: DEFAULTS.font })
    })
  }, [])

  const [update, setUpdate] = useState(null) // the newer version, if there is one
  const [version, setVersion] = useState(null)
  // 'ready': downloaded, a restart installs it. 'ask': needs a click to download.
  // Until either is known the download is under way, and nothing is shown.
  const [updateStep, setUpdateStep] = useState(null)
  const [updating, setUpdating] = useState(null) // the open window: 'offer' or 'now'
  const latest = useRef(null)
  const checkUpdate = useCallback(async () => {
    const r = await window.api.checkUpdate()
    setVersion(r.current)
    if (r.version) {
      setUpdate(r)
      const show = (step) => { if (r.version === latest.current) setUpdateStep(step) }
      if (latest.current !== r.version) { latest.current = r.version; setUpdateStep(null) }
      if (r.auto) window.api.downloadUpdate().then((ok) => show(ok ? 'ready' : 'ask'))
      else show('ask')
    }
    return r
  }, [])
  useEffect(() => {
    let last = 0
    const check = () => { last = Date.now(); checkUpdate() }
    // coming back to the window checks too, but not on every switch between apps
    const onFocus = () => { if (Date.now() - last >= 10 * 60e3) check() }
    check()
    const t = setInterval(check, 3600e3)
    window.addEventListener('online', check)
    window.addEventListener('focus', onFocus)
    return () => {
      clearInterval(t)
      window.removeEventListener('online', check)
      window.removeEventListener('focus', onFocus)
    }
  }, [checkUpdate])

  // Rest the moving backdrop while another app is in front (e.g. your editor).
  const [idle, setIdle] = useState(false)
  useEffect(() => {
    const on = () => setIdle(false)
    const off = () => setIdle(true)
    window.addEventListener('focus', on)
    window.addEventListener('blur', off)
    return () => { window.removeEventListener('focus', on); window.removeEventListener('blur', off) }
  }, [])

  const go = useCallback((page, id = null) => {
    setRoute({ page, id })
    mainRef.current?.scrollTo(0, 0)
  }, [])

  const notify = useCallback((text) => setToast({ text, key: Date.now() }), [])
  useEffect(() => {
    if (!toast) return
    const t = setTimeout(() => setToast(null), 3500)
    return () => clearTimeout(t)
  }, [toast])

  // `result` is set when files were added without anyone asking (watched folders)
  useEffect(() => window.api.onLibraryChanged(async (result) => {
    await refresh()
    if (result) notify(importMessage(result))
  }), [refresh, notify])
  const pro = useProUi({ notify })

  const importFiles = useCallback(async (paths, typeHint) => {
    setImporting({ done: 0, total: 0 })
    try {
      const r = await window.api.addFiles(paths, typeHint)
      await refresh()
      notify(importMessage(r))
      return r
    } finally { setImporting(null) }
  }, [refresh, notify])
  useEffect(() => window.api.onImportProgress((p) => setImporting((i) => i && p)), [])

  useEffect(() => {
    const onKey = (e) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') { e.preventDefault(); setPalette((o) => !o) }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])

  // Dropping anywhere works; a DropSquare that took the drop marks it handled.
  useEffect(() => {
    const over = (e) => { if (e.dataTransfer.types.includes('Files')) { e.preventDefault(); setDragging(true) } }
    const leave = (e) => { if (!e.relatedTarget) setDragging(false) }
    const drop = (e) => {
      setDragging(false)
      if (e.defaultPrevented) return
      e.preventDefault()
      const paths = droppedPaths(e)
      if (paths.length) importFiles(paths)
    }
    window.addEventListener('dragover', over)
    window.addEventListener('dragleave', leave)
    window.addEventListener('drop', drop)
    return () => {
      window.removeEventListener('dragover', over)
      window.removeEventListener('dragleave', leave)
      window.removeEventListener('drop', drop)
    }
  }, [importFiles])

  const tagMap = useMemo(() => {
    const m = {}
    for (const l of tagLinks) (m[l.asset_id] ||= []).push(l.name)
    return m
  }, [tagLinks])
  const allTags = useMemo(() => [...new Set(tagLinks.map((l) => l.name))].sort(), [tagLinks])
  useEffect(() => {
    if (view.tag && !allTags.includes(view.tag)) setView((v) => ({ ...v, tag: null }))
  }, [allTags, view.tag])

  const track = assets?.find((a) => a.id === trackId)
  const toggle = (asset) => {
    if (asset.id !== trackId) setTrackId(asset.id)
    else if (playing) audioRef.current?.pause()
    else audioRef.current?.play().catch(() => {})
  }
  const player = { asset: track, playing: playing && !!track, toggle }

  const openAsset = (a, ids = [a.id]) => {
    if (a.type === 'clip') audioRef.current?.pause()
    setViewer({ id: a.id, ids })
  }
  const viewed = viewer && assets?.find((a) => a.id === viewer.id)
  const step = (d) => setViewer((v) => {
    const ids = v.ids.filter((id) => assets.some((a) => a.id === id))
    return { ids, id: ids[(ids.indexOf(v.id) + d + ids.length) % ids.length] }
  })

  if (!assets) return null
  const shared = { assets, tagMap, allTags, projects, importFiles, refresh, notify, openAsset, player }

  return (
    <div className={`app${idle ? ' idle' : ''}`}>
      {themeOf(appearance).glow && <div className="aurora" aria-hidden="true"><i /><i /><i /></div>}
      <Nav page={route.page} go={go} onSearch={() => setPalette(true)} update={updateStep && update} updateReady={updateStep === 'ready'}
        onUpdate={() => setUpdating(updateStep === 'ready' ? 'now' : 'offer')}
        onAddFiles={async () => { const p = await window.api.pickFiles(); if (p.length) importFiles(p) }}
        onAddFolder={async () => { const f = await window.api.pickFolder(); if (f) importFiles([f]) }} extras={pro.menu} />
      <main ref={mainRef}>
        <motion.div key={route.page + (route.page === 'projects' ? route.id : '')} className="view"
          initial={{ opacity: 0, y: 16 }} animate={{ opacity: 1, y: 0, transitionEnd: { transform: 'none' } }}
          transition={{ duration: 0.38, ease: [0.22, 1, 0.36, 1] }}>
        {route.page === 'library' && <Library {...shared} view={view} setView={setView} />}
        {route.page === 'scripts' && <Scripts {...shared} openId={route.id} tool={pro.script} />}
        {route.page === 'projects' && <Projects {...shared} openId={route.id} go={go} />}
        {route.page === 'replay' && <Replay notify={notify} />}
          {route.page === 'appearance' && <Appearance value={appearance} onChange={changeAppearance} userFonts={userFonts} setUserFonts={setUserFonts}
            notify={notify} version={version} checkUpdate={checkUpdate} onUpdate={() => setUpdating('offer')} pro={pro.settings} />}
        </motion.div>
      </main>

      <AnimatePresence>{track && <Player key="player" asset={track} playing={playing} setPlaying={setPlaying} audioRef={audioRef}
        onOpen={() => openAsset(track)} onClose={() => { setTrackId(null); setPlaying(false) }} />}</AnimatePresence>

      <div className="toasts" role="status">
        {importing ? (
          <div className="toast">{importing.total ? `Adding ${importing.done} of ${importing.total}` : 'Looking for media…'}
            <progress max={importing.total || 1} value={importing.done} /></div>
        ) : toast && <div className="toast" key={toast.key}>{toast.text}</div>}
      </div>
      {dragging && <div className="drag-hint">Let go to add to your library</div>}

      <AnimatePresence>
        {viewed && <Inspector key="inspector" asset={viewed} step={viewer.ids.length > 1 ? step : null} onClose={() => setViewer(null)}
          tags={tagMap[viewed.id] || []} allTags={allTags} projects={projects} refresh={refresh} notify={notify} player={player} />}
        {updating && update && <Update key={`update-${updating}`} info={update} ready={updateStep === 'ready'} now={updating === 'now'} onClose={() => setUpdating(null)} />}
        {pro.modal}
        {palette && <CommandPalette key="palette" onClose={() => setPalette(false)} go={go} openAsset={openAsset} />}
      </AnimatePresence>
    </div>
  )
}
