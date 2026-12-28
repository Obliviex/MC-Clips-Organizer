# MC Clips Organizer

A local-only desktop app for organizing Minecraft clips, thumbnails, music,
SFX, and other media into a browsable library.
Download it at https://mcclipsorganizer.github.io. Built with Electron + Vite +
React + SQLite (better-sqlite3). No web server, no auth — everything lives on
your machine. It only goes online to look for new versions and download them.

## Requirements

- Node 22 LTS (see `.nvmrc`)
- Xcode Command Line Tools on macOS. The first `npm run dist` builds the small
  LGPL ffmpeg that ships in the app; run `npm run ffmpeg` to build it earlier
  for development. An ffmpeg on your PATH works as a fallback.

## Setup

```sh
nvm use            # or any Node 22
npm install        # also runs electron-builder install-app-deps (rebuilds
                   # better-sqlite3 against Electron's Node)
```

## Instant replay

`native/replay.swift` is a small macOS 14+ recorder that the app runs as a helper.
Build it with `npm run replay` (`npm run dist` does it for you). It keeps the last
seconds of the Minecraft window in memory, using ScreenCaptureKit and the hardware
encoder, and writes a clip to `~/Movies/MC Clips Replays` when the shortcut is pressed.

## Develop

```sh
npm run dev        # launches the app with hot reload
```

## Seed test data

```sh
npm run seed       # inserts fake rows into the local hub.db
```

The database lives at `~/Library/Application Support/mc-content-hub/hub.db`
on macOS (platform equivalent elsewhere). The folder
keeps the app's original name so existing libraries carry over. Override with `MC_HUB_DB=/path/to.db`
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
    replay.js instant replay: settings, shortcut, runs the native recorder
  preload/    contextBridge → window.api (contextIsolation on,
              nodeIntegration off)
  free/       stand-ins for the paid features, which aren't in this repository;
              building this code gives you the free app
  renderer/   React UI; calls window.api.* over IPC
native/
  replay.swift  the instant replay recorder
scripts/
  seed.mjs    fake rows for testing
```

### IPC API (exposed as `window.api`)

| Method | Description |
|---|---|
| `pickFiles()` / `pickFolder()` | Native pickers |
| `addFiles(paths, typeHint?)` / `onImportProgress(cb)` | Add files or folders (recursive, read-only). Audio is sorted into music/sfx/voice by drop target, then name or folder, then length |
| `listAssets(type?)` / `updateAssets(ids, { type, used })` / `deleteAssets(ids)` | List, move between audio shelves, mark used, remove from library |
| `listAssetTags()` / `tagAssets(ids, name)` / `untagAsset(id, name)` | Tags |
| `setCredit(id, fields)` | Artist, license and credit text |
| `reveal(id)` / `relink(id)` | Show in Finder, point at a moved file |
| `search(q)` | Global search across assets, tags, scripts and projects |
| `listScripts` / `createScript` / `updateScript` / `deleteScript` | Script CRUD (autosaved) |
| `scriptAssets` / `attachAsset` / `detachAsset` | Script ↔ media attachments |
| `listProjects` / `createProject` / `updateProject` / `deleteProject` / `assetProjects` / `projectAssets` / `attachProject` / `detachProject` | Project grouping |
| `getPathForFile(file)` | Resolve dropped `File` → absolute path |
| `minimize` / `toggleMaximize` / `close` / `isMaximized` | Frameless window controls |

Media is streamed to the renderer over a custom `media://` protocol
(`media://localhost/asset/<id>`, `media://localhost/thumb/<id>`) with
HTTP Range support for video seeking. Clip thumbnails are generated
lazily with ffmpeg into `userData/media-cache/thumbs/`.

### Database schema

- `assets(id, type, filename, path UNIQUE, size, duration, created_at, used)`
  — type ∈ `clip | thumbnail | music | sfx | audio`
- `tags(id, name UNIQUE)`, `asset_tags(asset_id, tag_id)`
- `projects(id, title, notes, created_at)`, `project_assets(project_id, asset_id)`
- `music_meta(asset_id, artist, license, credit_text, needs_credit)`

## Troubleshooting

- The `dev`/`start` scripts unset `ELECTRON_RUN_AS_NODE` automatically — if
  Electron ever launches as plain Node (e.g. a wrapper script bypasses npm),
  run `env -u ELECTRON_RUN_AS_NODE npm run dev`.
- If better-sqlite3 fails to load after switching Node/Electron versions,
  run `npx electron-builder install-app-deps` to rebuild it.

## Rules

- The app **never modifies, moves, or deletes** your original media files —
  scanning is strictly read-only.

## License

Copyright (c) 2026 Obliviex. All rights reserved. The code is public to read,
but it may not be copied, changed or redistributed without permission.
Third-party parts, such as FFmpeg, keep their own licenses.
