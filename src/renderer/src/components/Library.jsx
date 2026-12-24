import { useEffect, useMemo, useRef, useState } from 'react'
import { AnimatePresence, motion } from 'framer-motion'
import { ChevronDown, Search, X, Check, Trash2, Heart } from 'lucide-react'
import AssetCard from './AssetCard.jsx'
import DropSquare from './DropSquare.jsx'
import { EmptyState, HeartBtn, TagInput } from './ui.jsx'
import { AUDIO_TYPES, formatSize, isAudio, plural, TYPE, TYPES } from '../lib.js'

const HEAD = {
  all: ['Every block of footage,', 'in one place.'],
  clip: ['Raw footage,', 'ready to cut.'],
  thumbnail: ['Thumbnails', 'worth a click.'],
  music: ['Music for', 'every build.'],
  sfx: ['Sounds that', 'hit hard.'],
  audio: ['Voice takes,', 'all in order.']
}

const GLIDE = { type: 'spring', stiffness: 420, damping: 36 }

const SORTS = {
  newest: ['Newest first', (a, b) => b.id - a.id],
  oldest: ['Oldest first', (a, b) => a.id - b.id],
  name: ['Name', (a, b) => a.filename.localeCompare(b.filename, undefined, { numeric: true })],
  rated: ['Best rated', (a, b) => b.rating - a.rating || b.favorite - a.favorite || b.id - a.id],
  longest: ['Longest', (a, b) => (b.duration || 0) - (a.duration || 0)],
  largest: ['Largest', (a, b) => (b.size || 0) - (a.size || 0)]
}

const loadClosed = () => {
  try { return JSON.parse(localStorage.getItem('closedShelves')) || {} } catch { return {} }
}

export default function Library({ assets, tagMap, allTags, projects, view, setView, importFiles, refresh, notify, openAsset, player }) {
  const { type, q, tag, sort, unused, favorite, stars } = view
  const set = (patch) => setView((v) => ({ ...v, ...patch }))
  const [selected, setSelected] = useState(() => new Set())
  const [closed, setClosed] = useState(loadClosed)
  const lastPick = useRef(null)

  const stats = useMemo(() => {
    const s = { all: { n: assets.length, size: 0 } }
    for (const t of TYPES) s[t.id] = { n: 0, size: 0 }
    for (const a of assets) { s[a.type].n++; s[a.type].size += a.size || 0; s.all.size += a.size || 0 }
    return s
  }, [assets])

  const shown = useMemo(() => {
    const needle = q.trim().toLowerCase()
    return assets
      .filter((a) =>
        (type === 'all' || a.type === type) &&
        (!unused || !a.used) &&
        (!favorite || a.favorite) &&
        a.rating >= stars &&
        (!tag || tagMap[a.id]?.includes(tag)) &&
        (!needle || a.filename.toLowerCase().includes(needle) || a.artist?.toLowerCase().includes(needle) ||
          tagMap[a.id]?.some((t) => t.includes(needle))))
      .sort(SORTS[sort][1])
  }, [assets, tagMap, type, q, tag, sort, unused, favorite, stars])

  // In "Everything" the shelves are grouped, so keep one order for viewer
  // arrows and shift-select that matches what is on screen.
  const groups = useMemo(
    () => (type === 'all' ? TYPES.map((t) => [t, shown.filter((a) => a.type === t.id)]).filter(([, l]) => l.length)
      : [[TYPE[type], shown]]),
    [shown, type]
  )
  const ordered = useMemo(
    () => groups.filter(([t]) => type !== 'all' || !closed[t.id]).flatMap(([, l]) => l),
    [groups, closed, type]
  )

  // Never act on items the current filter hides.
  useEffect(() => {
    setSelected((s) => {
      const visible = new Set(ordered.map((a) => a.id))
      const next = [...s].filter((id) => visible.has(id))
      return next.length === s.size ? s : new Set(next)
    })
  }, [ordered])

  const pick = (asset, range) => {
    const anchor = lastPick.current // read now; the updater below may run later
    lastPick.current = asset.id
    setSelected((s) => {
      const next = new Set(s)
      const from = ordered.findIndex((a) => a.id === anchor)
      const to = ordered.findIndex((a) => a.id === asset.id)
      if (range && from >= 0) {
        for (let i = Math.min(from, to); i <= Math.max(from, to); i++) next.add(ordered[i].id)
      } else if (!next.delete(asset.id)) next.add(asset.id)
      return next
    })
  }

  const toggleShelf = (id) => {
    const next = { ...closed, [id]: !closed[id] }
    setClosed(next)
    localStorage.setItem('closedShelves', JSON.stringify(next))
  }

  const grid = (list) => (
    <div className="grid">
      {list.map((a, i) => (
        <AssetCard key={a.id} index={i} asset={a} tags={tagMap[a.id] || []} selected={selected.has(a.id)} selecting={selected.size > 0}
          playing={player.playing && player.asset?.id === a.id} onPlay={player.toggle}
          onOpen={() => openAsset(a, ordered.map((x) => x.id))} onSelect={pick}
          onFavorite={async () => { await window.api.updateAssets([a.id], { favorite: !a.favorite }); refresh() }} />
      ))}
    </div>
  )

  const filtered = q || tag || unused || favorite || stars
  const label = type === 'all' ? null : TYPE[type]
  const summary = `${plural(stats[type].n, label ? label.one : 'file')}${stats[type].n ? `, ${formatSize(stats[type].size)}` : ''}`

  return (
    <div className="page">
      <section className="hero">
        <div>
          <h1>{HEAD[type][0]} <em>{HEAD[type][1]}</em></h1>
          <p>{type === 'all'
            ? 'Clips, thumbnails, music, sounds and voice. Your files stay where they are; nothing is moved or changed.'
            : `${summary}. Files you drop here land ${isAudio({ type }) ? `in ${label.label}` : 'on the right shelf automatically'}.`}</p>
        </div>
        <DropSquare label={label ? `Drop ${label.label.toLowerCase()} here` : 'Drop files here'}
          onFiles={(p) => importFiles(p, isAudio({ type }) ? type : null)} />
      </section>

      <div className="tracks" role="group" aria-label="Media type">
        {[{ id: 'all', label: 'Everything' }, ...TYPES].map((t) => (
          <button key={t.id} className={type === t.id ? 'on' : ''} aria-pressed={type === t.id} onClick={() => set({ type: t.id })}>
            {type === t.id && <motion.i className="glider" layoutId="type" transition={GLIDE} />}
            <b>{stats[t.id].n}</b>
            <span>{t.label}</span>
          </button>
        ))}
      </div>

      {assets.length > 0 && (
        <div className="toolbar">
          <label className="field"><Search size={15} />
            <input value={q} onChange={(e) => set({ q: e.target.value })} placeholder="Filter by name or tag" aria-label="Filter by name or tag" />
            {q && <button onClick={() => set({ q: '' })} aria-label="Clear filter"><X size={14} /></button>}
          </label>
          <div className="tag-filters">
            {allTags.map((t) => (
              <button key={t} className={`chip${tag === t ? ' on' : ''}`} aria-pressed={tag === t}
                onClick={() => set({ tag: tag === t ? null : t })}>{t}</button>
            ))}
          </div>
          <button className={`chip heart-chip${favorite ? ' on' : ''}`} aria-pressed={favorite} onClick={() => set({ favorite: !favorite })}>
            <Heart size={13} fill={favorite ? 'currentColor' : 'none'} /> Favorites
          </button>
          <button className={`chip${unused ? ' on' : ''}`} aria-pressed={unused} onClick={() => set({ unused: !unused })}>Not used yet</button>
          <select value={stars} onChange={(e) => set({ stars: +e.target.value })} aria-label="Rating">
            <option value={0}>Any rating</option>
            {[1, 2, 3, 4].map((n) => <option key={n} value={n}>{'★'.repeat(n)} and up</option>)}
            <option value={5}>★★★★★</option>
          </select>
          <select value={sort} onChange={(e) => set({ sort: e.target.value })} aria-label="Sort by">
            {Object.entries(SORTS).map(([k, [l]]) => <option key={k} value={k}>{l}</option>)}
          </select>
        </div>
      )}

      {shown.length === 0 ? (
        filtered ? (
          <EmptyState icon={Search} title="Nothing matches those filters">
            <button className="btn" onClick={() => set({ q: '', tag: null, unused: false, favorite: false, stars: 0 })}>Clear filters</button>
          </EmptyState>
        ) : (
          <EmptyState icon={label?.icon} title={label ? `No ${label.label.toLowerCase()} yet` : 'Your library is empty'}
            sub={label ? 'Drop some in the square above, or click it to browse.' : 'Drop a whole recordings folder in the square above and everything gets sorted by type.'} />
        )
      ) : type === 'all' ? (
        groups.map(([t, list]) => (
          <section key={t.id} className="shelf" style={{ '--c': t.tint }}>
            <h2>
              <button onClick={() => toggleShelf(t.id)} aria-expanded={!closed[t.id]}>
                <t.icon size={18} /> {t.label} <small>{list.length}</small>
                <ChevronDown size={17} className="chev" />
              </button>
            </h2>
            <AnimatePresence initial={false}>
              {!closed[t.id] && (
                <motion.div className="fold" initial={{ height: 0, opacity: 0 }} animate={{ height: 'auto', opacity: 1 }}
                  exit={{ height: 0, opacity: 0 }} transition={{ duration: 0.34, ease: [0.22, 1, 0.36, 1] }}>{grid(list)}</motion.div>
              )}
            </AnimatePresence>
          </section>
        ))
      ) : <div key={type}>{grid(shown)}</div>}

      <AnimatePresence>{selected.size > 0 && (
        <BulkBar ids={[...selected]} assets={assets} allTags={allTags} projects={projects} refresh={refresh} notify={notify}
          clear={() => setSelected(new Set())} selectAll={() => setSelected(new Set(ordered.map((a) => a.id)))} />
      )}</AnimatePresence>
    </div>
  )
}

function BulkBar({ ids, assets, allTags, projects, refresh, notify, clear, selectAll }) {
  const items = assets.filter((a) => ids.includes(a.id))
  const n = plural(ids.length, 'file')
  const run = async (fn, msg) => { await fn(); await refresh(); notify(msg) }
  const allUsed = items.every((a) => a.used)
  const allFavorite = items.every((a) => a.favorite)
  return (
    <motion.div className="bulk" role="toolbar" aria-label="Actions for selected files" style={{ x: '-50%' }}
      initial={{ y: 40, opacity: 0 }} animate={{ y: 0, opacity: 1 }} exit={{ y: 40, opacity: 0 }} transition={GLIDE}>
      <strong>{ids.length} selected</strong>
      <button className="btn small" onClick={selectAll}>Select all</button>
      <HeartBtn on={allFavorite} label="Favorite the selected files" onClick={() => run(() => window.api.updateAssets(ids, { favorite: !allFavorite }),
        allFavorite ? `Removed ${n} from favorites` : `Added ${n} to favorites`)} />
      <select value="" aria-label="Rate" onChange={(e) => {
        const rating = +e.target.value
        run(() => window.api.updateAssets(ids, { rating }), rating ? `Rated ${n} ${plural(rating, 'star')}` : `Cleared the rating of ${n}`)
      }}>
        <option value="" disabled>Rate</option>
        {[5, 4, 3, 2, 1].map((r) => <option key={r} value={r}>{'★'.repeat(r)}</option>)}
        <option value={0}>No rating</option>
      </select>
      <TagInput allTags={allTags} placeholder="Tag them" onAdd={(t) => run(() => window.api.tagAssets(ids, t), `Tagged ${n} “${t.toLowerCase()}”`)} />
      {projects.length > 0 && (
        <select value="" aria-label="Add to project" onChange={(e) => {
          const p = projects.find((x) => x.id === +e.target.value)
          run(() => Promise.all(ids.map((id) => window.api.attachProject(p.id, id))), `Added ${n} to ${p.title}`)
        }}>
          <option value="" disabled>Add to project</option>
          {projects.map((p) => <option key={p.id} value={p.id}>{p.title}</option>)}
        </select>
      )}
      {items.every(isAudio) && (
        <select value="" aria-label="Move to shelf" onChange={(e) => {
          const t = e.target.value
          run(() => window.api.updateAssets(ids, { type: t }), `Moved ${n} to ${TYPE[t].label}`)
        }}>
          <option value="" disabled>Move to</option>
          {AUDIO_TYPES.map((t) => <option key={t} value={t}>{TYPE[t].label}</option>)}
        </select>
      )}
      <button className="btn small" onClick={() => run(() => window.api.updateAssets(ids, { used: !allUsed }), allUsed ? `Marked ${n} as not used` : `Marked ${n} as used`)}>
        <Check size={14} /> {allUsed ? 'Mark not used' : 'Mark used'}
      </button>
      <button className="btn small danger" onClick={() => {
        if (!confirm(`Remove ${n} from your library?\n\nThe files stay on your disk, but their tags, ratings and credits here are lost.`)) return
        clear()
        run(() => window.api.deleteAssets(ids), `Removed ${n} from the library`)
      }}><Trash2 size={14} /> Remove</button>
      <button className="icon-btn" onClick={clear} aria-label="Clear selection"><X size={16} /></button>
    </motion.div>
  )
}
