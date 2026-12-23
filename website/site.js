// Always points at the DMG in the newest GitHub release. If this is empty, the
// buttons lead to the install section, which says it isn't available yet.
const DOWNLOAD_URL = 'https://github.com/mcclipsorganizer/mcclipsorganizer.github.io/releases/latest/download/MC-Clips-Organizer.dmg'

for (const a of document.querySelectorAll('[data-download]')) if (DOWNLOAD_URL) a.href = DOWNLOAD_URL
document.querySelector('.pending').hidden = !!DOWNLOAD_URL

const still = matchMedia('(prefers-reduced-motion: reduce)').matches

// ---- blur-in text: headings word by word, everything else as one piece ----
for (const h of document.querySelectorAll('h1[data-blur], h2[data-blur]')) {
  // styled words (data-word) stay whole so their shape and glow blur in with them
  const walk = document.createTreeWalker(h, NodeFilter.SHOW_ELEMENT | NodeFilter.SHOW_TEXT, (node) =>
    node.dataset?.word !== undefined ? NodeFilter.FILTER_REJECT : NodeFilter.FILTER_ACCEPT)
  const texts = []
  while (walk.nextNode()) if (walk.currentNode.nodeType === 3) texts.push(walk.currentNode)
  for (const t of texts) {
    t.replaceWith(...t.data.split(/(\s+)/).filter(Boolean).map((word) => {
      if (!word.trim()) return ' '
      const span = document.createElement('span')
      span.className = 'w'
      span.textContent = word
      return span
    }))
  }
  h.querySelectorAll('.w').forEach((el, i) => el.style.setProperty('--i', i))
}

// ---- cherry blossom petals drifting off "here" ----
const here = document.querySelector('.here')
if (!still) for (let i = 0; i < 16; i++) {
  const petal = document.createElement('i')
  const r = Math.random
  petal.setAttribute('aria-hidden', 'true')
  petal.style.cssText = `left:${-12 + r() * 118}%;--x:${(r() * 2 - 0.7).toFixed(2)}em;--s:${(0.05 + r() * 0.05).toFixed(3)}em;animation-duration:${(4 + r() * 4).toFixed(1)}s;animation-delay:${(-r() * 8).toFixed(1)}s`
  here.append(petal)
}

const seen = new IntersectionObserver((entries) => {
  for (const e of entries) {
    if (!e.isIntersecting) continue
    e.target.classList.add('in')
    seen.unobserve(e.target)
  }
}, { rootMargin: '0px 0px -12% 0px' })
document.querySelectorAll('[data-blur]').forEach((el) => seen.observe(el))

// ---- demo video: plays while on screen, with a button per part ----
const demo = document.querySelector('.demo')
const video = demo.querySelector('video')
const playButton = demo.querySelector('[data-play]')
const chapters = [...demo.querySelectorAll('[data-at]')]
const starts = chapters.map((b) => +b.dataset.at)
let stopped = still // someone pressed pause, or prefers no motion

const toggle = () => {
  stopped = !video.paused
  stopped ? video.pause() : video.play()
}
playButton.addEventListener('click', toggle)
video.addEventListener('click', toggle)
for (const type of ['play', 'pause']) video.addEventListener(type, () => {
  demo.classList.toggle('playing', !video.paused)
  playButton.setAttribute('aria-label', video.paused ? 'Play the demo' : 'Pause the demo')
})
demo.querySelector('[data-full]').addEventListener('click', () => {
  if (video.requestFullscreen) video.requestFullscreen()
  else video.webkitEnterFullscreen?.() // iPhone
  stopped = false
  video.play()
})
chapters.forEach((b, i) => b.addEventListener('click', () => {
  stopped = false
  const jump = () => { video.currentTime = starts[i] }
  if (video.readyState) jump()
  else video.addEventListener('loadedmetadata', jump, { once: true })
  video.play()
}))
const progress = () => {
  const now = video.currentTime
  chapters.forEach((b, i) => {
    const end = starts[i + 1] ?? video.duration
    const done = Math.min(1, Math.max(0, (now - starts[i]) / (end - starts[i]))) || 0
    b.style.setProperty('--done', done)
    b.classList.toggle('on', done > 0 && done < 1)
  })
  if (!video.paused) requestAnimationFrame(progress)
}
video.addEventListener('play', progress)
video.addEventListener('seeked', progress)
new IntersectionObserver(([e]) => {
  if (!e.isIntersecting) video.pause()
  else if (!stopped) video.play().catch(() => {}) // some browsers wait for a tap
}, { threshold: 0.3 }).observe(video)

// ---- themes: scroll position wipes from one screenshot to the next ----
const section = document.querySelector('.themes')
const pin = document.querySelector('.pin')
const shots = [...document.querySelectorAll('.stack img')]
const buttons = [...document.querySelectorAll('[data-theme]')]
const LAST = shots.length - 1
const clamp = (v) => Math.min(1, Math.max(0, v))
const ease = (v) => v * v * (3 - 2 * v)

function select(i, tint = true) {
  buttons.forEach((b, k) => b.setAttribute('aria-pressed', k === i))
  // the page takes on the theme's colours only while this section is showing
  document.documentElement.dataset.look = tint ? buttons[i].dataset.theme : 'black'
}

const step = () => (section.offsetHeight - pin.offsetHeight) / (LAST + 0.6)

function onScroll() {
  const box = section.getBoundingClientRect()
  const at = Math.max(0, -box.top / step()) // 2.0 = resting on the third theme
  let active = 0
  shots.forEach((img, i) => {
    // each theme rests for a while, then the next one wipes up over it
    const shown = i === 0 ? 1 : ease(clamp((at - (i - 1) - 0.4) / 0.6))
    img.style.setProperty('--cut', `${(1 - shown) * 100}%`)
    if (shown > 0.5) active = i
  })
  const showing = box.top < innerHeight * 0.5 && box.bottom > innerHeight * 0.5
  select(active, showing)
}

if (still) {
  const show = (i) => {
    shots.forEach((img, k) => img.style.setProperty('--cut', k <= i ? '0%' : '100%'))
    select(i)
  }
  show(0)
  buttons.forEach((b, i) => b.addEventListener('click', () => show(i)))
} else {
  let queued = false
  const queue = () => {
    if (queued) return
    queued = true
    requestAnimationFrame(() => { queued = false; onScroll() })
  }
  addEventListener('scroll', queue, { passive: true })
  addEventListener('resize', queue)
  onScroll()
  buttons.forEach((b, i) => b.addEventListener('click', () => {
    scrollTo({ top: section.getBoundingClientRect().top + scrollY + step() * (i + (i ? 0.1 : 0)), behavior: 'smooth' })
  }))
}
