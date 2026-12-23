// Fonts people add themselves. The files are copied into IndexedDB, so a font
// keeps working after the original file is moved or deleted.
const open = () => new Promise((resolve, reject) => {
  const r = indexedDB.open('fonts', 1)
  r.onupgradeneeded = () => r.result.createObjectStore('fonts', { keyPath: 'id' })
  r.onsuccess = () => resolve(r.result)
  r.onerror = () => reject(r.error)
})

async function store(mode, run) {
  const db = await open()
  try {
    return await new Promise((resolve, reject) => {
      const tx = db.transaction('fonts', mode)
      const req = run(tx.objectStore('fonts'))
      tx.oncomplete = () => resolve(req.result)
      tx.onerror = tx.onabort = () => reject(tx.error)
    })
  } finally { db.close() }
}

// The boldness range of a variable .ttf or .otf, read from its fvar table.
function weightRange(data) {
  try {
    const v = new DataView(data)
    for (let i = 0; i < v.getUint16(4); i++) {
      const rec = 12 + i * 16
      if (v.getUint32(rec) !== 0x66766172) continue // 'fvar'
      const table = v.getUint32(rec + 8)
      const axes = table + v.getUint16(table + 4)
      for (let a = 0; a < v.getUint16(table + 8); a++) {
        const axis = axes + a * v.getUint16(table + 10)
        if (v.getUint32(axis) === 0x77676874) return `${v.getInt32(axis + 4) >> 16} ${v.getInt32(axis + 12) >> 16}` // 'wght'
      }
    }
  } catch {} // compressed (.woff) or unusual files are used as a single weight
  return '400'
}

async function register({ id, data }) {
  const face = new FontFace(id, data, { weight: weightRange(data) })
  await face.load() // throws if this isn't a usable font
  document.fonts.add(face)
}

const entry = ({ id, name }) => ({ id, label: name, family: `'${id}'`, user: true })

export async function loadUserFonts() {
  const rows = await store('readonly', (s) => s.getAll())
  const good = []
  for (const row of rows) {
    try { await register(row); good.push(row) } catch {}
  }
  return good.sort((a, b) => a.added - b.added).map(entry)
}

export async function addUserFont(file) {
  if (file.size > 40e6) throw new Error('too big')
  const row = {
    id: `user-${crypto.randomUUID()}`,
    name: file.name.replace(/\.[^.]+$/, '').replace(/[-_]+/g, ' ').trim() || 'My font',
    added: Date.now(),
    data: await file.arrayBuffer()
  }
  await register(row)
  await store('readwrite', (s) => s.put(row))
  return entry(row)
}

export async function removeUserFont(id) {
  await store('readwrite', (s) => s.delete(id))
  for (const f of document.fonts) if (f.family.replace(/["']/g, '') === id) document.fonts.delete(f)
}
