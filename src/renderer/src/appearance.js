import '@fontsource-variable/bricolage-grotesque'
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

export const FONTS = [
  { id: 'bricolage', label: 'Bricolage', family: "'Bricolage Grotesque Variable'" },
  { id: 'fredoka', label: 'Fredoka', family: "'Fredoka Soft'" },
  { id: 'sniglet', label: 'Sniglet', family: "'Sniglet'" },
  { id: 'lexend', label: 'Lexend', family: "'Lexend Variable'" },
  { id: 'nunito', label: 'Nunito', family: "'Nunito Variable'" },
  { id: 'space', label: 'Space Grotesk', family: "'Space Grotesk Variable'" },
  { id: 'pixel', label: 'Pixelify Sans', family: "'Pixelify Sans Variable'" },
  { id: 'system', label: 'System', family: 'system-ui' }
]

export const DEFAULTS = { theme: 'black', accent: '#3d8bff', font: 'bricolage' }

export function loadAppearance() {
  let saved = {}
  try { saved = JSON.parse(localStorage.getItem('appearance')) || {} } catch {}
  return {
    theme: THEMES.some((t) => t.id === saved.theme) ? saved.theme : DEFAULTS.theme,
    accent: /^#[0-9a-f]{6}$/i.test(saved.accent) ? saved.accent : DEFAULTS.accent,
    font: FONTS.some((f) => f.id === saved.font) ? saved.font : DEFAULTS.font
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
  css.setProperty('--font', FONTS.find((f) => f.id === a.font).family)
  localStorage.setItem('appearance', JSON.stringify(a))
}
