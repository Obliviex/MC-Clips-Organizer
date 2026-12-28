import { openMovie, readLoudness, cutMovie, STEP } from './mp4.js'
import { findHighlights } from './detect.js'

const $ = (id) => document.getElementById(id)
const video = $('video')
const MESSAGES = {
  format: 'That file isn\'t an MP4 or MOV video. If it\'s an MKV from OBS, open OBS and use File, then Remux Recordings to turn it into an MP4.',
  unfinished: 'That video is damaged or wasn\'t finished saving, so it can\'t be read.',
  silent: 'That video has no sound. The finder works by listening, so it needs a recording with audio.',
  picture: 'That file has no picture, only sound.',
  sound: 'This browser can\'t read the sound in that video. Try the newest Chrome or Edge.',
  browser: 'This browser is too old to read the sound in a video. Try the newest Chrome or Edge.'
}

let movie = null
let power = null
let clips = []
let current = null
let job = null // the running analysis, so a new one can stop it
let url = null

const clock = (t) => {
  t = Math.round(t)
  const mm = Math.floor(t / 60) % 60
  const ss = String(t % 60).padStart(2, '0')
  return t >= 3600 ? `${Math.floor(t / 3600)}:${String(mm).padStart(2, '0')}:${ss}` : `${mm}:${ss}`
}
const show = (id) => { for (const s of ['intro', 'working', 'results']) $(s).hidden = s !== id }
const say = (text) => { $('message').textContent = text ?? ''; $('message').hidden = !text }

function reset() {
  job?.abort()
  job = null
  video.pause()
  video.removeAttribute('src')
  video.load()
  if (url) URL.revokeObjectURL(url)
  url = movie = power = current = null
  clips = []
  $('file').value = ''
  show('intro')
}

async function listen(track) {
  job?.abort()
  const mine = job = new AbortController()
  $('progress').value = 0
  show('working')
  const result = await readLoudness(movie, track, (p) => { if (job === mine) $('progress').value = p }, mine.signal)
  if (job !== mine) throw new Error('stopped')
  power = result
  show('results')
  find()
}

function fail(e) {
  if (e.message === 'stopped') return
  console.error(e)
  reset()
  say(MESSAGES[e.message] ?? 'Something went wrong reading that video. It may be damaged or in an unusual format.')
}

async function open(file) {
  reset()
  say()
  const mine = job = new AbortController()
  $('working-name').textContent = file.name
  $('progress').value = 0
  show('working')
  try {
    const opened = await openMovie(file)
    if (job !== mine) return
    if (!opened.video) throw new Error('picture')
    if (!opened.audio.length) throw new Error('silent')
    movie = opened
    url = URL.createObjectURL(file)
    video.src = url
    // OBS can record the microphone as its own track, which is best for reactions
    $('track-label').hidden = movie.audio.length < 2
    $('track').replaceChildren(...movie.audio.map((_, i) => new Option(`Audio track ${i + 1}`, i)))
    await listen(movie.audio[0])
  } catch (e) { fail(e) }
}

// ---- results ----
function find() {
  clips = findHighlights(power, STEP, movie.duration, { count: +$('count').value, length: +$('length').value })
  current = null
  $('summary').textContent = clips.length ? `${clips.length} highlight${clips.length > 1 ? 's' : ''} found` : 'No moments stood out'
  $('save-all').hidden = clips.length < 2
  drawWave()
  drawClips()
  drawThumbs()
}

function drawClips() {
  $('marks').replaceChildren(...clips.map((c) => {
    const b = document.createElement('button')
    b.style.left = `${c.start / movie.duration * 100}%`
    b.style.width = `${(c.end - c.start) / movie.duration * 100}%`
    b.setAttribute('aria-label', `Play highlight at ${clock(c.start)}`)
    b.onclick = (e) => { e.stopPropagation(); play(c) }
    c.mark = b
    return b
  }))
  $('list').replaceChildren(...clips.map((c) => {
    const li = document.createElement('li')
    const pick = document.createElement('button')
    const text = document.createElement('span')
    const save = document.createElement('button')
    c.thumb = Object.assign(document.createElement('canvas'), { width: 192, height: 108 })
    c.time = document.createElement('b')
    const loud = document.createElement('small')
    loud.textContent = `${Math.round(c.score)} dB louder`
    text.append(c.time, loud)
    pick.className = 'pick'
    pick.append(c.thumb, text)
    pick.onclick = () => play(c)
    save.className = 'save'
    save.textContent = 'Save'
    save.onclick = () => saveClip(c)
    li.append(pick, save)
    c.row = li
    return li
  }))
  update()
}

function update() {
  for (const c of clips) {
    c.time.textContent = `${clock(c.start)} – ${clock(c.end)}`
    c.mark.style.left = `${c.start / movie.duration * 100}%`
    c.mark.style.width = `${(c.end - c.start) / movie.duration * 100}%`
    c.row.classList.toggle('on', c === current)
    c.mark.classList.toggle('on', c === current)
  }
  $('trim').hidden = !current
  if (current) { $('t-start').textContent = clock(current.start); $('t-end').textContent = clock(current.end) }
}

function drawWave() {
  const canvas = $('wave')
  const w = canvas.width = canvas.clientWidth * devicePixelRatio
  const h = canvas.height = canvas.clientHeight * devicePixelRatio
  const g = canvas.getContext('2d')
  g.fillStyle = 'rgb(255 255 255 / .55)'
  const bar = 3 * devicePixelRatio
  const top = Math.sqrt(power.reduce((m, v) => Math.max(m, v), 1e-9))
  for (let x = 0; x < w; x += bar) {
    let peak = 0
    const to = Math.max((x + bar) / w * power.length, x / w * power.length + 1)
    for (let i = Math.floor(x / w * power.length); i < to && i < power.length; i++) peak = Math.max(peak, power[i])
    const tall = Math.max(2, Math.sqrt(peak) / top * h * 0.86)
    g.fillRect(x, (h - tall) / 2, bar * 0.6, tall)
  }
}

// A picture of the loudest moment for each clip, taken with a second player.
async function drawThumbs() {
  const mine = clips
  const v = Object.assign(document.createElement('video'), { muted: true, preload: 'auto', playsInline: true, src: url })
  const until = (type) => new Promise((ok, no) => { v.addEventListener(type, ok, { once: true }); v.addEventListener('error', no, { once: true }) })
  try {
    await until('loadeddata')
    for (const c of mine) {
      if (clips !== mine) break
      v.currentTime = Math.max(0.01, c.peak)
      await until('seeked')
      const scale = Math.max(192 / v.videoWidth, 108 / v.videoHeight)
      const [w, h] = [v.videoWidth * scale, v.videoHeight * scale]
      c.thumb.getContext('2d').drawImage(v, (192 - w) / 2, (108 - h) / 2, w, h)
    }
  } catch { /* the clip still works without a picture */ }
  v.removeAttribute('src')
  v.load()
}

function play(c) {
  current = c
  video.currentTime = c.start
  video.play().catch(() => {})
  update()
}

for (const b of document.querySelectorAll('[data-edge]')) b.onclick = () => {
  const c = current
  const by = +b.dataset.by
  if (b.dataset.edge === 'start') {
    c.start = Math.max(0, Math.min(c.end - 1, c.start + by))
    video.currentTime = c.start
  } else {
    c.end = Math.min(movie.duration, Math.max(c.start + 1, c.end + by))
    video.currentTime = Math.max(c.start, c.end - 2)
  }
  update()
}

let before = 0
function tick() {
  if (movie && !$('results').hidden) {
    const now = video.currentTime
    $('head').style.left = `${now / movie.duration * 100}%`
    // stop at the end of the clip, unless someone skipped past it themselves
    if (current && !video.paused && before < current.end && now >= current.end && now - before < 1) video.pause()
    before = now
  }
  requestAnimationFrame(tick)
}
tick()

$('timeline').onclick = (e) => {
  const r = $('timeline').getBoundingClientRect()
  current = null
  video.currentTime = (e.clientX - r.left) / r.width * movie.duration
  update()
}

// ---- saving ----
function saveClip(c) {
  const [, base, ext] = /^(.*?)(\.\w+)?$/.exec(movie.file.name)
  const a = document.createElement('a')
  const link = URL.createObjectURL(cutMovie(movie, c.start, c.end))
  a.href = link
  a.download = `${base} ${clock(c.start).replaceAll(':', '.')}${ext ?? '.mp4'}`
  a.click()
  setTimeout(() => URL.revokeObjectURL(link), 120000)
}
$('save-all').onclick = async () => {
  for (const c of [...clips]) {
    if (!clips.includes(c)) break
    saveClip(c)
    await new Promise((ok) => setTimeout(ok, 700)) // browsers drop downloads that start together
  }
}

// ---- controls ----
$('file').onchange = (e) => { if (e.target.files[0]) open(e.target.files[0]) }
$('cancel').onclick = $('again').onclick = () => { say(); reset() }
$('length').onchange = $('count').onchange = find
$('track').onchange = (e) => listen(movie.audio[+e.target.value]).catch(fail)
addEventListener('resize', () => { if (power && !$('results').hidden) drawWave() })
let depth = 0
addEventListener('dragenter', () => { depth++; document.body.classList.add('dragging') })
addEventListener('dragleave', () => { if (--depth <= 0) { depth = 0; document.body.classList.remove('dragging') } })
addEventListener('dragover', (e) => e.preventDefault())
addEventListener('drop', (e) => {
  e.preventDefault()
  depth = 0
  document.body.classList.remove('dragging')
  if (e.dataTransfer.files[0]) open(e.dataTransfer.files[0])
})
