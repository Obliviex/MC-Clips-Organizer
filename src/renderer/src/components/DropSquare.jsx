import { useState } from 'react'
import { ArrowDownToLine } from 'lucide-react'

// Files dragged in from Finder, as absolute paths.
export const droppedPaths = (e) =>
  [...e.dataTransfer.files].map((f) => window.api.getPathForFile(f)).filter(Boolean)

// The one drop target used across the app. Click to browse, or drop files.
export default function DropSquare({ label = 'Drop files here', sub = 'or click to browse', onFiles, small }) {
  const [over, setOver] = useState(false)
  return (
    <button
      className={`drop-square${over ? ' over' : ''}${small ? ' small' : ''}`}
      onClick={async () => {
        const paths = await window.api.pickFiles()
        if (paths.length) onFiles(paths)
      }}
      onDragOver={(e) => {
        if (!e.dataTransfer.types.includes('Files')) return
        e.preventDefault()
        setOver(true)
      }}
      onDragLeave={() => setOver(false)}
      onDrop={(e) => {
        e.preventDefault() // also tells the window-level handler this drop is taken
        setOver(false)
        const paths = droppedPaths(e)
        if (paths.length) onFiles(paths)
      }}
    >
      <ArrowDownToLine size={small ? 18 : 26} strokeWidth={1.8} />
      <strong>{label}</strong>
      <span>{sub}</span>
    </button>
  )
}
