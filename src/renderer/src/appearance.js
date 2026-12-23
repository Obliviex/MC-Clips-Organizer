import '@fontsource-variable/bricolage-grotesque'
import '@fontsource-variable/fredoka'
import '@fontsource-variable/lexend'
import '@fontsource-variable/nunito'
import '@fontsource-variable/space-grotesk'
import '@fontsource-variable/pixelify-sans'
import './fonts.css'

// bg: page. solid: menus and dialogs. tint: glass highlights. deep: shading
// under floating bars. glow: the three drifting lights (none = flat backdrop).
export const THEMES = [
  { id: 'black', label: 'Blackstone', bg: '#000000', solid: '#161618', tint: '255 255 255', deep: '14 14 16' },
  { id: 'stone', label: 'Stone', bg: '#17181a', solid: '#242629', tint: '235 240 250', deep: '24 25 28' },
  { id: 'midnight', label: 'Ocean', bg: '#060a14', solid: '#111a2e', tint: '170 200 255', deep: '9 17 38', glow: ['#1d58c9', '#143a94', '#1478b8'] },
  { id: 'overworld', label: 'Overworld', bg: '#050c07', solid: '#12211a', tint: '190 240 205', deep: '9 24 15', glow: ['#1d7a3c', '#14553a', '#5f7f1f'] },
  { id: 'nether', label: 'Nether', bg: '#0f0504', solid: '#2a1210', tint: '255 205 190', deep: '32 11 9', glow: ['#a32a1a', '#6e1420', '#b05a16'] },
  { id: 'end', label: 'End', bg: '#0a0612', solid: '#1d142e', tint: '220 200 255', deep: '20 12 36', glow: ['#5b2ba6', '#3a1c78', '#8a3a9c'] },
  { id: 'deepdark', label: 'Deep Dark', bg: '#020b0d', solid: '#0d2227', tint: '180 240 245', deep: '6 24 29', glow: ['#0b6470', '#0a3f4c', '#127a72'] }
]

export const ACCENTS = [
  ['#3d8bff', 'Blue'], ['#22c7e6', 'Diamond'], ['#2fd07a', 'Emerald'], ['#a4d43a', 'Lime'], ['#ffc83d', 'Gold'],
  ['#ff8a3d', 'Copper'], ['#ff5252', 'Redstone'], ['#ff6bb0', 'Pink'], ['#a375ff', 'Amethyst'], ['#e8e8ec', 'Iron']
]

// weight: how much of the interface's boldness a font gets (1 = all of it).
// Round, wide fonts look heavier than the rest at the same number.
export const FONTS = [
  { id: 'bricolage', label: 'Bricolage', family: "'Bricolage Grotesque Variable'" },
  { id: 'fredoka', label: 'Fredoka', family: "'Fredoka Variable'", weight: 0.25 },
  { id: 'sniglet', label: 'Sniglet', family: "'Sniglet'" },
  { id: 'lexend', label: 'Lexend', family: "'Lexend Variable'", weight: 0.4 },
  { id: 'nunito', label: 'Nunito', family: "'Nunito Variable'" },
  { id: 'space', label: 'Space Grotesk', family: "'Space Grotesk Variable'" },
  { id: 'pixel', label: 'Pixelify Sans', family: "'Pixelify Sans Variable'" },
  { id: 'system', label: 'System', family: 'system-ui' }
]

export const DEFAULTS = { theme: 'black', accent: '#3d8bff', font: 'bricolage', size: 100, bold: 0 }
export const SIZE = { min: 85, max: 130, step: 5 }
export const BOLD = { min: -200, max: 200, step: 25 }

const inRange = (v, r, fallback) => (Number.isFinite(v) ? Math.min(r.max, Math.max(r.min, v)) : fallback)
const isUserFont = (id) => /^user-[0-9a-f-]+$/.test(id)

export function loadAppearance() {
  let saved = {}
  try { saved = JSON.parse(localStorage.getItem('appearance')) || {} } catch {}
  return {
    theme: THEMES.some((t) => t.id === saved.theme) ? saved.theme : DEFAULTS.theme,
    accent: /^#[0-9a-f]{6}$/i.test(saved.accent) ? saved.accent : DEFAULTS.accent,
    font: isUserFont(saved.font) || FONTS.some((f) => f.id === saved.font) ? saved.font : DEFAULTS.font,
    size: inRange(saved.size, SIZE, DEFAULTS.size),
    bold: inRange(saved.bold, BOLD, DEFAULTS.bold)
  }
}

export const themeOf = (a) => THEMES.find((t) => t.id === a.theme)

export function applyAppearance(a) {
  const t = themeOf(a)
  const css = document.documentElement.style
  css.setProperty('--bg', t.bg)
  css.setProperty('--solid', t.solid)
  css.setProperty('--tint', t.tint)
  css.setProperty('--deep', t.deep)
  ;[0, 1, 2].forEach((i) => css.setProperty(`--glow-${i + 1}`, t.glow?.[i] || 'transparent'))
  css.setProperty('--pick', a.accent)
  const font = FONTS.find((f) => f.id === a.font)
  css.setProperty('--font', font ? font.family : `'${a.font}'`)
  css.setProperty('--weight', font?.weight ?? 1)
  css.setProperty('--bold', a.bold)
  css.setProperty('--size', a.size / 100)
  // an added font may have a single weight, so let the browser thicken it
  css.setProperty('font-synthesis-weight', font ? 'none' : 'auto')
  localStorage.setItem('appearance', JSON.stringify(a))
}
