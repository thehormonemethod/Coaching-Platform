import { LEVELS, placeOf, type Level, type Row } from '../lib/appraisal'

const COLOURS = [['var(--blush)', 'var(--ink)'], ['var(--rose)', 'var(--plum)'], ['var(--berry)', '#fff']]

export function LevelPill({ level }: { level: Level }) {
  return <span className="pill" style={{ fontSize: 12, padding: '3px 10px', background: COLOURS[level][0], color: COLOURS[level][1] }}>{LEVELS[level]}</span>
}

/** Low, moderate and high in equal thirds: hollow dot for last time, solid dot for now. */
export function AppraisalBar({ r }: { r: Row }) {
  return (
    <span className="hq-bar" aria-hidden>
      <span className="hq-zones"><i /><i /><i /></span>
      {r.was != null && <span className="hq-was" style={{ left: placeOf(r.part, r.was) + '%' }} />}
      <span className="hq-now" style={{ left: placeOf(r.part, r.now) + '%' }} />
    </span>
  )
}

export const NowDot = () => <span className="hq-now key" aria-hidden />
export const WasDot = () => <span className="hq-was key" aria-hidden />
