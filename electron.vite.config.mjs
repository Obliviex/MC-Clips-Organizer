import { defineConfig } from 'electron-vite'
import react from '@vitejs/plugin-react'
import fs from 'node:fs'
import path from 'node:path'

const at = (p) => path.resolve(import.meta.dirname, p)
// The paid features live in pro/, which isn't part of the public code. Without
// that folder (or with MC_FREE=1) the build is the free app.
const pro = fs.existsSync(at('pro/main.js')) && !process.env.MC_FREE ? at('pro') : at('src/free')
const alias = (app) => ({ alias: { '@pro': pro, '@app': at(app) } })

export default defineConfig({
  main: {
    resolve: alias('src/main'),
    build: {
      rollupOptions: {
        external: ['better-sqlite3']
      }
    }
  },
  preload: { resolve: alias('src/preload') },
  renderer: {
    resolve: alias('src/renderer/src'),
    plugins: [react()]
  }
})
