import { TYPE } from '../lib.js'

// Glass tile for audio files. The bars move only while the file is playing.
export default function AudioArt({ type, playing }) {
  const { icon: Icon, tint } = TYPE[type]
  return (
    <span className={`art${playing ? ' playing' : ''}`} style={{ '--c': tint }} aria-hidden="true">
      <Icon size={26} strokeWidth={1.7} />
      <span className="eq">{[0, 1, 2, 3, 4].map((i) => <i key={i} style={{ animationDelay: `${i * -0.23}s` }} />)}</span>
    </span>
  )
}
