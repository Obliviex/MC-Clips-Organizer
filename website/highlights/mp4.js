// Reads MP4/MOV files piece by piece (they can be many gigabytes) and cuts
// parts out by copying the original samples, so nothing is re-encoded.

const CONTAINERS = new Set(['moov', 'trak', 'mdia', 'minf', 'stbl', 'edts', 'mvex', 'moof', 'traf'])
const enc = new TextEncoder()
const view = (u8) => new DataView(u8.buffer, u8.byteOffset, u8.byteLength)
const name = (v, at) => String.fromCharCode(v.getUint8(at), v.getUint8(at + 1), v.getUint8(at + 2), v.getUint8(at + 3))
const bytes = async (file, from, to) => new Uint8Array(await file.slice(from, to).arrayBuffer())

// ---- reading ----
function parse(u8) {
  const v = view(u8)
  const boxes = []
  for (let at = 0; at + 8 <= u8.length;) {
    let size = v.getUint32(at)
    let head = 8
    if (size === 1 && at + 16 <= u8.length) { size = Number(v.getBigUint64(at + 8)); head = 16 }
    if (size === 0) size = u8.length - at
    if (size < head || at + size > u8.length) break
    const type = name(v, at + 4)
    const body = u8.subarray(at + head, at + size)
    boxes.push({ type, body, raw: u8.subarray(at, at + size), kids: CONTAINERS.has(type) ? parse(body) : [] })
    at += size
  }
  return boxes
}
const get = (box, ...path) => path.reduce((b, type) => b?.kids.find((k) => k.type === type), box)
const all = (box, type) => box?.kids.filter((k) => k.type === type) ?? []

const newSamples = () => ({ dts: [], dur: [], cts: [], size: [], at: [], sync: [] })

function readTable(stbl, s) {
  const table = (type) => { const b = get(stbl, type); return b && view(b.body) }
  const stsz = table('stsz')
  const count = stsz ? stsz.getUint32(8) : 0
  if (!count) return
  const fixed = stsz.getUint32(4)
  for (let i = 0; i < count; i++) s.size.push(fixed || stsz.getUint32(12 + i * 4))

  const stts = table('stts')
  let time = 0
  for (let i = 0, n = stts.getUint32(4); i < n; i++) {
    const dur = stts.getUint32(12 + i * 8)
    for (let k = stts.getUint32(8 + i * 8); k-- && s.dts.length < count;) { s.dts.push(time); s.dur.push(dur); time += dur }
  }
  while (s.dts.length < count) { s.dts.push(time); s.dur.push(0) }

  const ctts = table('ctts')
  if (ctts) for (let i = 0, n = ctts.getUint32(4); i < n; i++) {
    for (let k = ctts.getUint32(8 + i * 8); k-- && s.cts.length < count;) s.cts.push(ctts.getInt32(12 + i * 8))
  }
  while (s.cts.length < count) s.cts.push(0)

  const stss = table('stss')
  s.sync = new Array(count).fill(!stss)
  if (stss) for (let i = 0, n = stss.getUint32(4); i < n; i++) s.sync[stss.getUint32(8 + i * 4) - 1] = true

  const wide = table('co64')
  const co = wide ?? table('stco')
  const stsc = table('stsc')
  const groups = stsc.getUint32(4)
  for (let c = 0, g = 0, i = 0, n = co.getUint32(4); c < n && i < count; c++) {
    while (g + 1 < groups && stsc.getUint32(8 + (g + 1) * 12) <= c + 1) g++
    let at = wide ? Number(co.getBigUint64(8 + c * 8)) : co.getUint32(8 + c * 4)
    for (let k = stsc.getUint32(12 + g * 12); k-- && i < count; i++) { s.at.push(at); at += s.size[i] }
  }
}

// Recordings saved as "fragmented" MP4 keep their sample lists in moof boxes.
function readFragment(moof, start, tracks) {
  for (const traf of all(moof, 'traf')) {
    const h = view(get(traf, 'tfhd').body)
    const track = tracks.find((t) => t.id === h.getUint32(4))
    if (!track) continue
    const s = track.samples
    const flags = h.getUint32(0) & 0xffffff
    let p = 8
    let base = start
    const def = { ...track.defaults }
    if (flags & 1) { base = Number(h.getBigUint64(p)); p += 8 }
    if (flags & 2) p += 4
    if (flags & 8) { def.dur = h.getUint32(p); p += 4 }
    if (flags & 16) { def.size = h.getUint32(p); p += 4 }
    if (flags & 32) def.flags = h.getUint32(p)
    const tfdt = get(traf, 'tfdt')
    let time = s.dts.length ? s.dts.at(-1) + s.dur.at(-1) : 0
    if (tfdt) { const t = view(tfdt.body); time = t.getUint8(0) ? Number(t.getBigUint64(4)) : t.getUint32(4) }
    let at = base
    for (const trun of all(traf, 'trun')) {
      const r = view(trun.body)
      const f = r.getUint32(0) & 0xffffff
      let q = 8
      if (f & 1) { at = base + r.getInt32(q); q += 4 }
      let first = null
      if (f & 4) { first = r.getUint32(q); q += 4 }
      for (let i = 0, n = r.getUint32(4); i < n; i++) {
        let { dur, size, flags: sf } = def
        let cts = 0
        if (f & 0x100) { dur = r.getUint32(q); q += 4 }
        if (f & 0x200) { size = r.getUint32(q); q += 4 }
        if (f & 0x400) { sf = r.getUint32(q); q += 4 }
        if (f & 0x800) { cts = r.getInt32(q); q += 4 }
        if (i === 0 && first !== null) sf = first
        s.dts.push(time); s.dur.push(dur); s.cts.push(cts); s.size.push(size); s.at.push(at)
        s.sync.push(!(sf & 0x10000))
        time += dur
        at += size
      }
    }
  }
}

// How far a track's own clock is shifted from the movie's, in seconds.
function readShift(trak, timescale, movieScale) {
  const elst = get(trak, 'edts', 'elst')
  if (!elst) return 0
  const v = view(elst.body)
  const wide = v.getUint8(0) === 1
  let shift = 0
  for (let i = 0, p = 8, n = v.getUint32(4); i < n; i++, p += wide ? 20 : 12) {
    const length = wide ? Number(v.getBigUint64(p)) : v.getUint32(p)
    const media = wide ? Number(v.getBigInt64(p + 8)) : v.getInt32(p + 4)
    if (media >= 0) return shift - media / timescale
    shift += length / movieScale
  }
  return shift
}

const scaleOf = (box) => { const v = view(box.body); return v.getUint32(v.getUint8(0) ? 20 : 12) }

export async function openMovie(file) {
  let ftyp = null
  let moov = null
  const fragments = []
  for (let at = 0; at + 8 <= file.size;) {
    const v = view(await bytes(file, at, at + 16))
    const type = name(v, 4)
    let size = v.getUint32(0)
    if (size === 1) size = Number(v.getBigUint64(8))
    if (size === 0) size = file.size - at
    if (at === 0 && !/^(ftyp|moov|mdat|wide|free|skip)$/.test(type)) throw new Error('format')
    if (size < 8) break
    if (type === 'ftyp') ftyp = await bytes(file, at, at + size)
    if (type === 'moov') moov = parse(await bytes(file, at, at + size))[0]
    if (type === 'moof') fragments.push([at, size])
    at += size
  }
  if (!moov) throw new Error('unfinished')

  const movieScale = scaleOf(get(moov, 'mvhd'))
  const tracks = []
  for (const trak of all(moov, 'trak')) {
    const kind = { vide: 'video', soun: 'audio' }[name(view(get(trak, 'mdia', 'hdlr').body), 8)]
    if (!kind) continue
    const tkhd = view(get(trak, 'tkhd').body)
    const id = tkhd.getUint32(tkhd.getUint8(0) ? 20 : 12)
    const timescale = scaleOf(get(trak, 'mdia', 'mdhd'))
    const trex = all(get(moov, 'mvex'), 'trex').map((b) => view(b.body)).find((v) => v.getUint32(4) === id)
    const track = {
      id, kind, trak, timescale, samples: newSamples(), shift: readShift(trak, timescale, movieScale),
      defaults: { dur: trex?.getUint32(12) ?? 0, size: trex?.getUint32(16) ?? 0, flags: trex?.getUint32(20) ?? 0 }
    }
    readTable(get(trak, 'mdia', 'minf', 'stbl'), track.samples)
    tracks.push(track)
  }
  for (const [at, size] of fragments) readFragment(parse(await bytes(file, at, at + size))[0], at, tracks)

  const used = tracks.filter((t) => t.samples.at.length)
  const ends = used.map((t) => {
    const s = t.samples
    return (s.dts.at(-1) + s.dur.at(-1)) / t.timescale + t.shift
  })
  return {
    file, ftyp, moov,
    video: used.find((t) => t.kind === 'video'),
    audio: used.filter((t) => t.kind === 'audio'),
    duration: Math.max(0, ...ends)
  }
}

const pts = (t, i) => (t.samples.dts[i] + t.samples.cts[i]) / t.timescale + t.shift

// ---- loudness ----
function audioConfig(track) {
  const stsd = get(track.trak, 'mdia', 'minf', 'stbl', 'stsd').body
  const v = view(stsd)
  const format = name(v, 12)
  const config = { numberOfChannels: v.getUint16(32) || 2, sampleRate: v.getUint16(40) || 48000 }
  if (format === 'Opus') return { ...config, codec: 'opus', sampleRate: 48000 }
  if (format !== 'mp4a') return null
  let p = 12
  while (p < stsd.length - 4 && name(v, p) !== 'esds') p++
  p += 8
  const tag = () => {
    const id = stsd[p++]
    let size = 0
    let b
    do { b = stsd[p++]; size = size * 128 + (b & 127) } while (b & 128)
    return [id, size]
  }
  if (tag()[0] !== 3) return null
  const flags = stsd[p + 2]
  p += 3
  if (flags & 128) p += 2
  if (flags & 64) p += 1 + stsd[p]
  if (flags & 32) p += 2
  if (tag()[0] !== 4) return null
  const object = stsd[p]
  p += 13
  if (object === 0x6b || object === 0x69) return { ...config, codec: 'mp3' }
  const [id, size] = tag()
  if (id !== 5) return null
  const description = stsd.slice(p, p + size)
  const rates = [96000, 88200, 64000, 48000, 44100, 32000, 24000, 22050, 16000, 12000, 11025, 8000]
  config.sampleRate = rates[((description[0] & 7) << 1) | (description[1] >> 7)] ?? config.sampleRate
  return { ...config, codec: `mp4a.40.${description[0] >> 3}`, description }
}

export const STEP = 0.1 // seconds per loudness reading

// Average power of the sound for every tenth of a second.
export async function readLoudness(movie, track, onProgress, signal) {
  if (!('AudioDecoder' in window)) throw new Error('browser')
  const config = audioConfig(track)
  if (!config || !(await AudioDecoder.isConfigSupported(config).catch(() => null))?.supported) throw new Error('sound')

  const size = Math.ceil(movie.duration / STEP) + 1
  const sum = new Float64Array(size)
  const count = new Float64Array(size)
  let failed = null
  let plane = new Float32Array(0)
  const decoder = new AudioDecoder({
    error: (e) => { failed = e },
    output: (data) => {
      const n = data.numberOfFrames
      if (plane.length < n) plane = new Float32Array(n)
      const start = data.timestamp / 1e6 / STEP
      const per = 1 / (data.sampleRate * STEP)
      for (let c = 0; c < data.numberOfChannels; c++) {
        data.copyTo(plane, { planeIndex: c, format: 'f32-planar' })
        for (let i = 0; i < n; i++) {
          const slot = (start + i * per) | 0
          if (slot >= 0 && slot < size) { sum[slot] += plane[i] * plane[i]; count[slot]++ }
        }
      }
      data.close()
    }
  })
  decoder.configure(config)

  // Neighbouring samples are read together: far fewer trips to the disk.
  const s = track.samples
  const runs = []
  for (let i = 0; i < s.at.length; i++) {
    const run = runs.at(-1)
    const end = s.at[i] + s.size[i]
    if (run && s.at[i] >= run.end && s.at[i] - run.end < 65536 && end - run.start < 4e6) { run.end = end; run.last = i }
    else runs.push({ start: s.at[i], end, first: i, last: i })
  }
  try {
    for (let r = 0; r < runs.length; r += 32) {
      const group = runs.slice(r, r + 32)
      const data = await Promise.all(group.map((g) => bytes(movie.file, g.start, g.end)))
      for (let g = 0; g < group.length; g++) {
        const { first, last, start } = group[g]
        for (let i = first; i <= last; i++) {
          if (signal.aborted) throw new Error('stopped')
          if (failed) throw new Error('sound')
          decoder.decode(new EncodedAudioChunk({
            type: 'key', timestamp: Math.round(pts(track, i) * 1e6),
            data: data[g].subarray(s.at[i] - start, s.at[i] - start + s.size[i])
          }))
          while (decoder.decodeQueueSize > 300 && !failed) await new Promise((ok) => setTimeout(ok, 1))
        }
      }
      onProgress((group.at(-1).last + 1) / s.at.length)
    }
    await decoder.flush().catch(() => { throw new Error('sound') })
  } finally {
    if (decoder.state !== 'closed') decoder.close()
  }
  return Float32Array.from(sum, (v, i) => (count[i] ? v / count[i] : 0))
}

// ---- writing ----
const join = (parts) => {
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0))
  let at = 0
  for (const p of parts) { out.set(p, at); at += p.length }
  return out
}
const u32 = (...n) => { const v = new DataView(new ArrayBuffer(n.length * 4)); n.forEach((x, i) => v.setInt32(i * 4, x)); return new Uint8Array(v.buffer) }
const box = (type, ...parts) => { const body = join(parts); return join([u32(body.length + 8), enc.encode(type), body]) }

function patched(src, write) {
  const body = src.body.slice()
  write(view(body), body[0] === 1)
  return box(src.type, body)
}
const setLength = (v, at, wide, value) => (wide ? v.setBigUint64(at, BigInt(value)) : v.setUint32(at, value))
const setClock = (src, scale, length) => patched(src, (v, wide) => {
  v.setUint32(wide ? 20 : 12, scale)
  setLength(v, wide ? 24 : 16, wide, length)
})
const pairs = (values) => {
  const out = []
  for (const x of values) out.length && out.at(-1) === x ? out[out.length - 2]++ : out.push(1, x)
  return out
}

const MOVIE_SCALE = 90000

export function cutMovie(movie, start, end) {
  const pieces = []
  for (const track of [movie.video, ...movie.audio]) {
    const s = track.samples
    const n = s.at.length
    // Video can only start on a keyframe. The edit list below hides the extra.
    let first = 0
    for (let i = 0; i < n && s.dts[i] / track.timescale + track.shift <= start; i++) if (s.sync[i] && pts(track, i) <= start + 1e-6) first = i
    let last = first
    while (last < n && s.dts[last] / track.timescale + track.shift < end) last++
    if (last === first) continue
    const skip = Math.max(0, s.cts[first], Math.round((start - track.shift) * track.timescale - s.dts[first]))
    const chunks = [] // about half a second each, so sound and picture alternate
    for (let i = first; i < last; i++) {
      const t = (s.dts[i] - s.dts[first]) / track.timescale
      if (!chunks.length || t - chunks.at(-1).t >= 0.5) chunks.push({ t, first: i, count: 0, at: 0 })
      chunks.at(-1).count++
    }
    pieces.push({ track, first, last, skip, chunks })
  }

  const order = pieces.flatMap((p) => p.chunks.map((c) => ({ c, s: p.track.samples }))).sort((a, b) => a.c.t - b.c.t)
  const media = []
  let length = 0
  for (const { c, s } of order) {
    c.at = length
    for (let i = c.first; i < c.first + c.count; i++) {
      const tail = media.at(-1)
      if (tail?.[1] === s.at[i]) tail[1] += s.size[i]
      else media.push([s.at[i], s.at[i] + s.size[i]])
      length += s.size[i]
    }
  }

  const long = Math.round((end - start) * MOVIE_SCALE)
  const buildMoov = (base) => box('moov', setClock(get(movie.moov, 'mvhd'), MOVIE_SCALE, long), ...pieces.map((p) => {
    const { trak, timescale, samples: s } = p.track
    const mdia = get(trak, 'mdia')
    const stbl = get(mdia, 'minf', 'stbl')
    const part = (list) => list.slice(p.first, p.last)
    const total = s.dts[p.last - 1] + s.dur[p.last - 1] - s.dts[p.first]
    const stts = pairs(part(s.dur))
    const ctts = pairs(part(s.cts))
    const keys = part(s.sync).flatMap((k, i) => (k ? [i + 1] : []))
    const tables = [get(stbl, 'stsd').raw, box('stts', u32(0, stts.length / 2, ...stts))]
    if (ctts.length > 2 || ctts[1]) tables.push(box('ctts', u32(1 << 24, ctts.length / 2, ...ctts)))
    if (keys.length < p.last - p.first) tables.push(box('stss', u32(0, keys.length, ...keys)))
    tables.push(
      box('stsc', u32(0, p.chunks.length, ...p.chunks.flatMap((c, i) => [i + 1, c.count, 1]))),
      box('stsz', u32(0, 0, p.last - p.first), u32(...part(s.size))),
      box('co64', u32(0, p.chunks.length, ...p.chunks.flatMap((c) => [Math.floor((base + c.at) / 2 ** 32), (base + c.at) % 2 ** 32 | 0])))
    )
    return box('trak',
      patched(get(trak, 'tkhd'), (v, wide) => setLength(v, wide ? 28 : 20, wide, long)),
      box('edts', box('elst', u32(0, 1, long, p.skip, 1 << 16))),
      box('mdia', ...mdia.kids.map((k) =>
        k.type === 'mdhd' ? setClock(k, timescale, total)
          : k.type === 'minf' ? box('minf', ...k.kids.filter((m) => m.type !== 'stbl').map((m) => m.raw), box('stbl', ...tables))
            : k.raw)))
  }))
  const ftyp = movie.ftyp ?? box('ftyp', enc.encode('isom'), u32(512), enc.encode('isommp41'))
  const base = ftyp.length + buildMoov(0).length + 16
  const head = [u32(1), enc.encode('mdat'), u32(Math.floor((length + 16) / 2 ** 32), (length + 16) % 2 ** 32 | 0)]
  return new Blob([ftyp, buildMoov(base), ...head, ...media.map(([a, b]) => movie.file.slice(a, b))], { type: 'video/mp4' })
}
