import { useEffect, useState } from 'react'

const TYPES = ['all', 'clip', 'thumbnail', 'music', 'sfx', 'audio']

function formatDuration(d) {
  if (d == null) return '—'
  const m = Math.floor(d / 60)
  const s = Math.round(d % 60)
  return `${m}:${String(s).padStart(2, '0')}`
}

export default function App() {
  const [assets, setAssets] = useState([])
  const [filter, setFilter] = useState('all')
  const [status, setStatus] = useState('')

  async function refresh() {
    setAssets(await window.api.listAssets(filter === 'all' ? null : filter))
  }

  useEffect(() => {
    refresh()
  }, [filter])

  async function addFolder() {
    const folder = await window.api.pickFolder()
    if (!folder) return
    setStatus(`Scanning ${folder}…`)
    const result = await window.api.scanFolder(folder)
    setStatus(`Scanned ${result.scanned} file(s): ${result.added} added, ${result.skipped} already known.`)
    await refresh()
  }

  return (
    <div className="app">
      <header>
        <h1>MC Content Hub</h1>
        <div className="controls">
          <select value={filter} onChange={(e) => setFilter(e.target.value)}>
            {TYPES.map((t) => (
              <option key={t} value={t}>{t}</option>
            ))}
          </select>
          <button onClick={addFolder}>Add Folder</button>
        </div>
      </header>
      {status && <p className="status">{status}</p>}
      <table>
        <thead>
          <tr>
            <th>Type</th>
            <th>Filename</th>
            <th>Size</th>
            <th>Duration</th>
            <th>Path</th>
          </tr>
        </thead>
        <tbody>
          {assets.map((a) => (
            <tr key={a.id}>
              <td>{a.type}</td>
              <td>{a.filename}</td>
              <td>{a.size != null ? `${(a.size / 1024 / 1024).toFixed(1)} MB` : '—'}</td>
              <td>{formatDuration(a.duration)}</td>
              <td className="path">{a.path}</td>
            </tr>
          ))}
          {assets.length === 0 && (
            <tr>
              <td colSpan="5" className="empty">No assets yet — click "Add Folder".</td>
            </tr>
          )}
        </tbody>
      </table>
    </div>
  )
}
