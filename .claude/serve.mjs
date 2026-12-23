// Local preview of website/. Unlike python's http.server it answers range
// requests, which video seeking needs.
import http from 'node:http'
import fs from 'node:fs'
import path from 'node:path'
const root = path.resolve(import.meta.dirname, '../website')
const types = { '.html': 'text/html', '.css': 'text/css', '.js': 'text/javascript', '.jpg': 'image/jpeg', '.mp4': 'video/mp4', '.woff2': 'font/woff2' }
http.createServer((req, res) => {
  const name = decodeURIComponent(new URL(req.url, 'http://x').pathname)
  const file = path.join(root, name.endsWith('/') ? name + 'index.html' : name)
  if (!file.startsWith(root + path.sep) || !fs.existsSync(file)) return res.writeHead(404).end()
  const { size } = fs.statSync(file)
  const head = { 'Content-Type': types[path.extname(file)] || 'text/plain', 'Accept-Ranges': 'bytes', 'Cache-Control': 'no-cache' }
  const range = /^bytes=(\d+)-(\d*)$/.exec(req.headers.range || '')
  const start = range ? +range[1] : 0
  const end = range?.[2] ? Math.min(+range[2], size - 1) : size - 1
  if (range) head['Content-Range'] = `bytes ${start}-${end}/${size}`
  res.writeHead(range ? 206 : 200, { ...head, 'Content-Length': end - start + 1 })
  fs.createReadStream(file, { start, end }).on('error', () => res.destroy()).pipe(res)
}).listen(4173, '127.0.0.1')
