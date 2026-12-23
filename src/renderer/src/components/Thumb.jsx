import { useState } from 'react'
import { mediaUrl } from '../lib.js'

// The built-in ffmpeg can't read AV1 video, but the app's own player can, so
// clips without a thumbnail show a still from the video itself.
export default function Thumb({ id, onFail }) {
  const [still, setStill] = useState(false)
  return still
    ? <video src={`${mediaUrl(id, 'play')}#t=1`} muted preload="metadata" onError={onFail} />
    : <img src={mediaUrl(id, 'thumb')} alt="" loading="lazy" draggable={false} onError={() => setStill(true)} />
}
