// Run before publishing website/. Adds a content hash to the addresses of files
// that change together with the page, so browsers never mix old and new ones.
import { createHash } from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'

const root = path.resolve(import.meta.dirname, '../website')
const page = path.join(root, 'index.html')
const html = fs.readFileSync(page, 'utf8').replace(
  /"(style\.css|site\.js|img\/demo\.(?:mp4|jpg))(?:\?v=\w+)?"/g,
  (_, file) => `"${file}?v=${createHash('sha256').update(fs.readFileSync(path.join(root, file))).digest('hex').slice(0, 8)}"`
)
fs.writeFileSync(page, html)
