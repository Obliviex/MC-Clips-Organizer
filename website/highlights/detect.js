// Picks the moments that are much louder than what surrounds them.

const median = (list) => Float32Array.from(list).sort()[list.length >> 1] ?? -60

export function findHighlights(power, step, duration, { count, length }) {
  // loudness in dB, averaged over a second so a single click doesn't win
  const half = Math.round(0.5 / step)
  const level = new Float32Array(power.length)
  let sum = 0
  for (let i = -half; i < power.length; i++) {
    if (i + half < power.length) sum += power[i + half]
    if (i - half - 1 >= 0) sum -= power[i - half - 1]
    if (i >= 0) level[i] = Math.max(-60, 10 * Math.log10(Math.max(1e-9, sum / (2 * half + 1))))
  }

  // "normal" is mostly the 90 seconds around a moment, partly the whole video
  const overall = median(level)
  const block = Math.round(5 / step)
  const reach = Math.round(45 / step)
  const usual = []
  for (let i = 0; i < level.length; i += block) usual.push(median(level.subarray(Math.max(0, i - reach), i + reach)))
  const score = level.map((v, i) => v - Math.max(-45, 0.7 * usual[(i / block) | 0] + 0.3 * overall))

  const picked = []
  for (const i of [...score.keys()].sort((a, b) => score[b] - score[a])) {
    if (picked.length === count || score[i] < 5) break
    const peak = i * step
    if (picked.some((p) => Math.abs(p.peak - peak) < length)) continue
    // the good part usually comes just before the shouting
    const start = Math.max(0, Math.min(duration - length, peak - length * 0.65))
    picked.push({ peak, start, end: Math.min(duration, start + length), score: score[i] })
  }
  return picked.sort((a, b) => a.start - b.start)
}
