# MC Content Hub

A local-only desktop app for organizing Minecraft clips, thumbnails, music,
SFX, and other media into a browsable library. Built with Electron + Vite +
React + SQLite (better-sqlite3). No web server, no auth — everything lives on
your machine.

## Requirements

- Node 22 LTS (see `.nvmrc`)
- `ffprobe`/`ffmpeg` on PATH (optional — used only to read media durations;
  the app works without it)

## Setup

```sh
nvm use            # or any Node 22
npm install        # also runs electron-builder install-app-deps (rebuilds
                   # better-sqlite3 against Electron's Node)
```

## Develop

```sh
npm run dev        # launches the app with hot reload
```

## Seed test data

```sh
npm run seed       # inserts fake rows into the local hub.db
```

The database lives at `~/Library/Application Support/mc-content-hub/hub.db`
on macOS (platform equivalent elsewhere). Override with `MC_HUB_DB=/path/to.db`
if needed.

## Build an installer

```sh
npm run dist       # electron-vite build + electron-builder
```

Output goes to `release/` (dmg/zip on macOS, nsis on Windows, AppImage on Linux).

## Architecture

```
src/
  main/       Electron main process
    index.js  app lifecycle, BrowserWindow, IPC handlers
    db.js     better-sqlite3 schema + connection (userData/hub.db)
    scan.js   recursive folder scan + ffprobe duration probing
  preload/    contextBridge → window.api (contextIsolation on,
              nodeIntegration off)
  renderer/   React UI; calls window.api.* over IPC
scripts/
  seed.mjs    fake rows for testing
```

### IPC API (exposed as `window.api`)

| Method | Description |
|---|---|
| `pickFolder()` | Native folder picker dialog → returns path or `null` |
| `scanFolder(path)` | Recursively scan a folder, insert new files, skip existing |
| `listAssets(type?)` | List assets, optionally filtered by type |

### Database schema

- `assets(id, type, filename, path UNIQUE, size, duration, created_at, used)`
  — type ∈ `clip | thumbnail | music | sfx | audio`
- `tags(id, name UNIQUE)`, `asset_tags(asset_id, tag_id)`
- `projects(id, title, notes, created_at)`, `project_assets(project_id, asset_id)`
- `music_meta(asset_id, artist, license, credit_text, needs_credit)`

## Troubleshooting

- If `npm run dev`/`npm start` launches a plain Node process instead of the
  app, `ELECTRON_RUN_AS_NODE` is probably set in your environment — unset it
  (`env -u ELECTRON_RUN_AS_NODE npm run dev`).

## Rules

- The app **never modifies, moves, or deletes** your original media files —
  scanning is strictly read-only.
