import { barOf, fmt, isOk, stateOf, type MarkerSeries } from '../lib/labs'
import { nice } from '../lib/dates'

const GOOD = { bg: '#E3EFE6', ink: '#2F6B45' }
const WATCH = { bg: '#F6E7D8', ink: '#8A5A2B' }
const BAND = '#DCEBDF'

export const shortDate = (d: string) => nice(d + 'T12:00:00', { day: 'numeric', month: 'short' })
export const longDate = (d: string) => nice(d + 'T12:00:00', { day: 'numeric', month: 'short', year: 'numeric' })

export function rangeText(s: MarkerSeries) {
  if (s.lo != null && s.hi != null) return `Usual ${fmt(s.lo)} to ${fmt(s.hi)}`
  if (s.hi != null) return `Usual under ${fmt(s.hi)}`
  if (s.lo != null) return `Usual over ${fmt(s.lo)}`
  return 'No range given'
}

export function LabPill({ s }: { s: MarkerSeries }) {
  const last = s.points[s.points.length - 1].value
  const st = stateOf(last, s.lo, s.hi)
  const c = isOk(st) ? GOOD : WATCH
  return <span style={{ fontSize: 12, fontWeight: 600, padding: '3px 10px', borderRadius: 99, background: c.bg, color: c.ink, whiteSpace: 'nowrap' }}>{st}</span>
}

/** The range bar: green band for the usual range, hollow dot for last time, filled dot for now. */
export function RangeBar({ s }: { s: MarkerSeries }) {
  const b = barOf(s)
  const last = s.points[s.points.length - 1].value
  const ok = isOk(stateOf(last, s.lo, s.hi))
  return (
    <div style={{ position: 'relative', height: 14, margin: '10px 0 6px' }} aria-hidden>
      <div style={{ position: 'absolute', top: 5, left: 0, right: 0, height: 4, borderRadius: 99, background: 'var(--blush)' }} />
      <div style={{ position: 'absolute', top: 5, left: b.bandL + '%', width: b.bandR - b.bandL + '%', height: 4, borderRadius: 99, background: BAND }} />
      {b.was != null && <span style={{ position: 'absolute', top: 1, left: `calc(${b.was}% - 6px)`, width: 12, height: 12, borderRadius: 99, border: '2px solid var(--muted)', background: '#fff', boxSizing: 'border-box' }} />}
      <span style={{ position: 'absolute', top: 0, left: `calc(${b.now}% - 7px)`, width: 14, height: 14, borderRadius: 99, background: ok ? 'var(--berry)' : '#C49A6C', border: '2px solid #fff', boxSizing: 'border-box' }} />
    </div>
  )
}

function Spark({ s }: { s: MarkerSeries }) {
  if (s.points.length < 2) return null
  const v = s.points.map((p) => p.value)
  const lo = Math.min(...v), hi = Math.max(...v), span = hi - lo || 1
  const pts = v.map((x, i) => `${(i / (v.length - 1)) * 70},${22 - ((x - lo) / span) * 18}`).join(' ')
  return <svg width="70" height="26" viewBox="-2 0 74 26" aria-hidden style={{ flex: 'none' }}><polyline points={pts} fill="none" stroke="var(--muted)" strokeWidth="1.5" strokeLinejoin="round" /></svg>
}

export function MarkerCard({ s, onOpen, active }: { s: MarkerSeries; onOpen?: () => void; active?: boolean }) {
  const last = s.points[s.points.length - 1]
  const prev = s.points.length > 1 ? s.points[s.points.length - 2] : null
  const ch = prev ? Math.round((last.value - prev.value) * 100) / 100 : null
  return (
    <button type="button" onClick={onOpen} className="card tight" aria-pressed={active}
      style={{ textAlign: 'left', cursor: onOpen ? 'pointer' : 'default', font: 'inherit', color: 'inherit', display: 'block', width: '100%', outline: active ? '2px solid var(--berry)' : 'none', outlineOffset: -1 }}>
      <div className="between" style={{ alignItems: 'flex-start', gap: 8 }}>
        <span><span className="small muted" style={{ display: 'block', fontSize: 12 }}>{s.panel}</span><b style={{ fontWeight: 600 }}>{s.marker}</b></span>
        <LabPill s={s} />
      </div>
      <div className="between" style={{ alignItems: 'flex-end', marginTop: 8 }}>
        <span><span style={{ fontFamily: 'var(--serif)', fontSize: 30 }}>{fmt(last.value)}</span> <span className="small muted">{s.unit}</span></span>
        <Spark s={s} />
      </div>
      <RangeBar s={s} />
      <div className="between small muted" style={{ fontSize: 12, gap: 8, flexWrap: 'wrap' }}>
        <span>{prev ? <>Was {fmt(prev.value)} on {shortDate(prev.day)} · <b style={{ color: 'var(--ink)' }}>{ch! > 0 ? '+' : ''}{fmt(ch!)}</b></> : `Tested ${shortDate(last.day)}`}</span>
        <span>{rangeText(s)}</span>
      </div>
    </button>
  )
}

/** A bigger chart of every result, with the usual range shaded. */
export function MarkerChart({ s }: { s: MarkerSeries }) {
  const W = 560, H = 200, L = 40, R = 30, T = 24, B = 36
  const v = s.points.map((p) => p.value)
  // Zoom to her results; show the range edge only when it's near them (a 30 to 200 range shouldn't flatten 18 to 39).
  let top = Math.max(...v), bot = Math.min(...v)
  if (s.lo != null && s.lo >= bot - (top - bot || top) * 1.5) bot = Math.min(bot, s.lo)
  if (s.hi != null && s.hi <= top + (top - bot || top) * 1.5) top = Math.max(top, s.hi)
  const pad = (top - bot || Math.abs(top) || 1) * 0.25
  const yMax = top + pad, yMin = Math.max(0, bot - pad)
  const y = (x: number) => T + (1 - (x - yMin) / (yMax - yMin || 1)) * (H - T - B)
  const x = (i: number) => (v.length === 1 ? (L + W - R) / 2 : L + (i / (v.length - 1)) * (W - L - R))
  const bandTop = Math.max(4, y(Math.min(s.hi ?? yMax, yMax))), bandBot = Math.min(H - B + 6, y(Math.max(s.lo ?? yMin, yMin)))
  return (
    <svg viewBox={`0 0 ${W} ${H}`} style={{ width: '100%', height: 'auto' }} role="img" aria-label={`${s.marker} over time`}>
      {(s.lo != null || s.hi != null) && <rect x={L - 16} y={bandTop} width={W - L - R + 32} height={Math.max(0, bandBot - bandTop)} fill={BAND} rx="6" />}
      <polyline points={v.map((p, i) => `${x(i)},${y(p)}`).join(' ')} fill="none" stroke="var(--berry)" strokeWidth="2" strokeLinejoin="round" />
      {s.points.map((p, i) => (
        <g key={p.day}>
          <circle cx={x(i)} cy={y(p.value)} r="6" fill={i === v.length - 1 ? 'var(--berry)' : '#fff'} stroke="var(--berry)" strokeWidth="2" />
          <text x={x(i)} y={y(p.value) - 12} textAnchor="middle" fontSize="13" fontWeight="600" fill="var(--ink)">{fmt(p.value)}</text>
          <text x={x(i)} y={H - 10} textAnchor="middle" fontSize="12" fill="var(--muted)">{shortDate(p.day)}</text>
        </g>
      ))}
    </svg>
  )
}

/** "12 of 15 in range" ring. */
export function InRangeRing({ series }: { series: MarkerSeries[] }) {
  const ok = series.filter((s) => isOk(stateOf(s.points[s.points.length - 1].value, s.lo, s.hi))).length
  const n = series.length, r = 34, c = 2 * Math.PI * r
  return (
    <svg width="84" height="84" viewBox="0 0 84 84" aria-label={`${ok} of ${n} in range`} style={{ flex: 'none' }}>
      <circle cx="42" cy="42" r={r} fill="none" stroke="var(--petal)" strokeWidth="9" />
      <circle cx="42" cy="42" r={r} fill="none" stroke="var(--berry)" strokeWidth="9" strokeLinecap="round" strokeDasharray={`${n ? (ok / n) * c : 0} ${c}`} transform="rotate(-90 42 42)" />
      <text x="42" y="48" textAnchor="middle" fontSize="20" fontFamily="var(--serif)" fill="var(--plum)">{ok}</text>
    </svg>
  )
}

export function watchList(series: MarkerSeries[]) {
  return series.filter((s) => !isOk(stateOf(s.points[s.points.length - 1].value, s.lo, s.hi)))
}
