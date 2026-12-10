// Seed the hub database with fake rows for testing.
// Run via `npm run seed` — uses Electron's Node so better-sqlite3 ABI matches.
import path from 'node:path'
import { initDb, getDbPath } from '../src/main/db.mjs'

const db = initDb(getDbPath())

const insertAsset = db.prepare(
  `INSERT OR IGNORE INTO assets (type, filename, path, size, duration, used)
   VALUES (?, ?, ?, ?, ?, ?)`
)
const insertTag = db.prepare('INSERT OR IGNORE INTO tags (name) VALUES (?)')
const linkTag = db.prepare(
  'INSERT OR IGNORE INTO asset_tags (asset_id, tag_id) VALUES (?, ?)'
)
const insertProject = db.prepare(
  `INSERT OR IGNORE INTO projects (title, notes) VALUES (?, ?)`
)
const linkProject = db.prepare(
  'INSERT OR IGNORE INTO project_assets (project_id, asset_id) VALUES (?, ?)'
)
const insertMusicMeta = db.prepare(
  `INSERT OR IGNORE INTO music_meta (asset_id, artist, license, credit_text, needs_credit)
   VALUES (?, ?, ?, ?, ?)`
)

const seedAssets = [
  ['clip', 'epic-parkour-final.mp4', '/media/clips/epic-parkour-final.mp4', 84_200_000, 95.4, 1],
  ['clip', 'speedrun-attempt-3.mov', '/media/clips/speedrun-attempt-3.mov', 112_000_000, 142.1, 0],
  ['clip', 'funny-fail-compilation.mkv', '/media/clips/funny-fail-compilation.mkv', 240_500_000, 310.0, 1],
  ['thumbnail', 'thumbnail-parkour.png', '/media/thumbs/thumbnail-parkour.png', 1_240_000, null, 0],
  ['thumbnail', 'thumbnail-fails.jpg', '/media/thumbs/thumbnail-fails.jpg', 980_000, null, 1],
  ['music', 'chill-lobby-theme.mp3', '/media/music/chill-lobby-theme.mp3', 8_400_000, 214.0, 0],
  ['music', 'epic-boss-battle.flac', '/media/music/epic-boss-battle.flac', 24_100_000, 187.5, 0],
  ['sfx', 'creeper-hiss.wav', '/media/sfx/creeper-hiss.wav', 420_000, 3.2, 0],
  ['audio', 'voiceover-intro.wav', '/media/vo/voiceover-intro.wav', 1_100_000, 12.8, 0]
]

const seed = db.transaction(() => {
  for (const a of seedAssets) {
    const res = insertAsset.run(...a)
    const assetId = res.changes
      ? res.lastInsertRowid
      : db.prepare('SELECT id FROM assets WHERE path = ?').get(a[2]).id

    if (a[0] === 'clip') {
      linkTag.run(assetId, tagId('minecraft'))
      linkTag.run(assetId, tagId('parkour'))
    }
    if (a[0] === 'music') {
      insertMusicMeta.run(
        assetId,
        'Kevin MacLeod',
        'CC-BY 4.0',
        '"Song Title" Kevin MacLeod (incompetech.com)',
        1
      )
    }
  }

  const proj = insertProject.run(
    'Summer Series Ep. 1',
    'Intro + parkour montage + boss fight'
  )
  const projectId = proj.changes
    ? proj.lastInsertRowid
    : db.prepare('SELECT id FROM projects WHERE title = ?').get('Summer Series Ep. 1').id

  const clipIds = db
    .prepare(`SELECT id FROM assets WHERE type = 'clip' ORDER BY id LIMIT 2`)
    .all()
  for (const c of clipIds) linkProject.run(projectId, c.id)
})

function tagId(name) {
  insertTag.run(name)
  return db.prepare('SELECT id FROM tags WHERE name = ?').get(name).id
}

seed()

const counts = {
  assets: db.prepare('SELECT COUNT(*) c FROM assets').get().c,
  tags: db.prepare('SELECT COUNT(*) c FROM tags').get().c,
  projects: db.prepare('SELECT COUNT(*) c FROM projects').get().c
}
console.log(`Seeded ${counts.assets} assets, ${counts.tags} tags, ${counts.projects} projects.`)
console.log(`Database: ${getDbPath()}`)
