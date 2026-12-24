import { useEffect, useRef, useState } from 'react'
import type { CSSProperties } from 'react'

const SPEEDS = [1, 1.5, 2]
const KEY = 'voice-speed'

/** An audio player with a 1x / 1.5x / 2x speed button. The chosen speed is remembered. */
export default function VoicePlayer({ src, style }: { src: string; style?: CSSProperties }) {
  const ref = useRef<HTMLAudioElement>(null)
  const [speed, setSpeed] = useState(() => Number(localStorage.getItem(KEY)) || 1)
  useEffect(() => { if (ref.current) ref.current.playbackRate = speed }, [speed, src])
  function next() {
    const s = SPEEDS[(SPEEDS.indexOf(speed) + 1) % SPEEDS.length]
    setSpeed(s); localStorage.setItem(KEY, String(s))
  }
  return (
    <span style={{ display: 'flex', alignItems: 'center', gap: 6, maxWidth: '100%' }}>
      <audio ref={ref} controls src={src} onPlay={(e) => { e.currentTarget.playbackRate = speed }} style={{ display: 'block', height: 40, minWidth: 0, ...style }} />
      <button type="button" onClick={next} aria-label={`Playback speed ${speed}x, tap to change`}
        style={{ flex: 'none', border: 0, borderRadius: 99, padding: '6px 10px', minWidth: 46, font: '600 13px var(--sans)', background: speed === 1 ? '#fff' : 'var(--berry)', color: speed === 1 ? 'var(--plum)' : '#fff', cursor: 'pointer' }}>
        {speed}x
      </button>
    </span>
  )
}
