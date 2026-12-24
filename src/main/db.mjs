import Database from 'better-sqlite3'
import path from 'node:path'
import os from 'node:os'
import fs from 'node:fs'

export const SCHEMA = `
CREATE TABLE IF NOT EXISTS assets (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  type TEXT NOT NULL CHECK (type IN ('clip','thumbnail','music','sfx','audio')),
  filename TEXT NOT NULL,
  path TEXT NOT NULL UNIQUE,
  size INTEGER,
  duration REAL,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  used INTEGER NOT NULL DEFAULT 0,
  favorite INTEGER NOT NULL DEFAULT 0,
  rating INTEGER NOT NULL DEFAULT 0
);
CREATE TABLE IF NOT EXISTS tags (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL UNIQUE
);
CREATE TABLE IF NOT EXISTS asset_tags (
  asset_id INTEGER NOT NULL REFERENCES assets(id) ON DELETE CASCADE,
  tag_id INTEGER NOT NULL REFERENCES tags(id) ON DELETE CASCADE,
  PRIMARY KEY (asset_id, tag_id)
);
CREATE TABLE IF NOT EXISTS projects (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  title TEXT NOT NULL,
  notes TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE TABLE IF NOT EXISTS project_assets (
  project_id INTEGER NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  asset_id INTEGER NOT NULL REFERENCES assets(id) ON DELETE CASCADE,
  PRIMARY KEY (project_id, asset_id)
);
CREATE TABLE IF NOT EXISTS music_meta (
  asset_id INTEGER PRIMARY KEY REFERENCES assets(id) ON DELETE CASCADE,
  artist TEXT,
  license TEXT,
  credit_text TEXT,
  needs_credit INTEGER NOT NULL DEFAULT 0
);
CREATE TABLE IF NOT EXISTS scripts (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  title TEXT NOT NULL,
  body TEXT NOT NULL DEFAULT '',
  updated_at TEXT NOT NULL DEFAULT (datetime('now')),
  project_id INTEGER REFERENCES projects(id) ON DELETE SET NULL
);
CREATE TABLE IF NOT EXISTS script_assets (
  script_id INTEGER NOT NULL REFERENCES scripts(id) ON DELETE CASCADE,
  asset_id INTEGER NOT NULL REFERENCES assets(id) ON DELETE CASCADE,
  PRIMARY KEY (script_id, asset_id)
);
`

export function getDbPath() {
  if (process.env.MC_HUB_DB) return process.env.MC_HUB_DB
  const appData =
    process.platform === 'darwin'
      ? path.join(os.homedir(), 'Library', 'Application Support')
      : process.platform === 'win32'
        ? process.env.APPDATA || os.homedir()
        : process.env.XDG_CONFIG_HOME || path.join(os.homedir(), '.config')
  return path.join(appData, 'mc-content-hub', 'hub.db')
}

export function initDb(dbPath) {
  fs.mkdirSync(path.dirname(dbPath), { recursive: true })
  const db = new Database(dbPath)
  db.pragma('journal_mode = WAL')
  db.pragma('foreign_keys = ON')
  db.exec(SCHEMA)
  // libraries made before 1.5.0
  const columns = db.pragma('table_info(assets)').map((c) => c.name)
  for (const name of ['favorite', 'rating']) {
    if (!columns.includes(name)) db.exec(`ALTER TABLE assets ADD COLUMN ${name} INTEGER NOT NULL DEFAULT 0`)
  }
  return db
}

// Returns true if `path` is already in the assets table.
export function assetExists(db, filePath) {
  return !!db.prepare('SELECT 1 FROM assets WHERE path = ?').get(filePath)
}
