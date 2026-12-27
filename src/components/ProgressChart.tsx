import { useState } from 'react'
import { METRICS } from '../lib/defaults'
import { fmtChange } from '../lib/data'

type Point = { id?: string; value: number | string; measured_on: string }
type Series = Record<string, { all: Point[] }>

type RangeKey = 'month' | 'three' | 'all'
const RANGES: { key: RangeKey; label: string; months: number }[] = [
  { key: 'month', label: 'Last month', months: 1 },
  { key: 'three', label: '3 months', months: 3 },
  { key: 'all', label: 'All time', months: 0 },
]
const monthsAgo = (n: number) => { const d = new Date(); d.setMonth(d.getMonth() - n); return d.toLocaleDateString('en-CA') }
const short = (d: string) => new Date(d + 'T12:00:00').toLocaleDateString('en-AU', { day: 'numeric', month: 'short' })

export function LineChart({ points, unit, height = 170, width = 600, max = 12 }: { points: Point[]; unit: string; height?: number; width?: number; max?: number }) {
  const pts = points.slice(-max)
  const dense = pts.length > 20
  if (pts.length < 2) return <div className="small muted" style={{ padding: '12px 0' }}>{pts.length ? `${Number(pts[0].value)} ${unit} so far. The graph starts after the next entry.` : 'No entries yet.'}</div>
  const W = width, H = height, padX = 26, top = 24, bottom = 26
  const vals = pts.map((p) => Number(p.value))
  let lo = Math.min(...vals), hi = Math.max(...vals)
  if (hi === lo) { lo -= 1; hi += 1 }
  const pad = (hi - lo) * 0.15; lo -= pad; hi += pad
  const x = (i: number) => padX + (i * (W - padX * 2)) / (pts.length - 1)
  const y = (v: number) => top + ((hi - v) * (H - top - bottom)) / (hi - lo)
  const line = pts.map((p, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)},${y(Number(p.value)).toFixed(1)}`).join(' ')
  const base = H - bottom
  const area = `${line} L${x(pts.length - 1).toFixed(1)},${base} L${x(0).toFixed(1)},${base} Z`
  const last = pts.length - 1
  const every = Math.ceil(pts.length / 6)
  return (
    <svg viewBox={`0 0 ${W} ${H}`} width="100%" role="img" aria-label={`Line graph from ${vals[0]} to ${vals[last]} ${unit}`} style={{ display: 'block' }}>
      <line x1={padX} x2={W - padX} y1={base} y2={base} stroke="var(--rose)" strokeWidth={1} />
      <path d={area} fill="var(--petal)" opacity={0.7} />
      <path d={line} fill="none" stroke="var(--berry)" strokeWidth={2.5} strokeLinejoin="round" strokeLinecap="round" />
      {pts.map((p, i) => (
        <g key={p.id ?? i}>
          <circle cx={x(i)} cy={y(Number(p.value))} r={i === last ? 5.5 : dense ? 2.5 : 3.5} fill={i === last ? 'var(--berry)' : '#fff'} stroke="var(--berry)" strokeWidth={2}><title>{`${short(p.measured_on)}: ${Number(p.value)} ${unit}`}</title></circle>
          {(i === 0 || i === last) && <text x={x(i)} y={y(Number(p.value)) - 11} textAnchor={i === 0 ? 'start' : 'end'} fontSize={13} fontWeight={600} fill="var(--ink)">{Number(p.value)}</text>}
          {(i % every === 0 || i === last) && <text x={x(i)} y={H - 6} textAnchor={i === 0 ? 'start' : i === last ? 'end' : 'middle'} fontSize={12} fill="var(--muted)">{short(p.measured_on)}</text>}
        </g>
      ))}
    </svg>
  )
}

export function ProgressChart({ metrics, empty = 'No measurements yet. They fill in from check-ins.', compact }: { metrics: Series; empty?: string; compact?: boolean }) {
  const keys = METRICS.filter((m) => metrics[m.key]?.all.length)
  const [sel, setSel] = useState('')
  const [range, setRange] = useState<RangeKey>('month')
  if (!keys.length) return <div className="empty">{empty}</div>
  const m = keys.find((k) => k.key === sel) ?? keys[0]
  const every = metrics[m.key].all
  const r = RANGES.find((x) => x.key === range)!
  const from = r.months ? monthsAgo(r.months) : ''
  const all = from ? every.filter((p) => p.measured_on >= from) : every
  const lastV = Number(every[every.length - 1].value)
  const first = all.length ? Number(all[0].value) : lastV
  return (
    <div className="stack" style={{ gap: 10 }}>
      {keys.length > 1 && <div className="chips" role="tablist" aria-label="Measurement">
        {keys.map((k) => <button key={k.key} role="tab" aria-selected={k.key === m.key} className={`chip ${k.key === m.key ? 'on' : ''}`} onClick={() => setSel(k.key)}>{k.label}</button>)}
      </div>}
      <div className="row" style={{ alignItems: 'baseline', gap: 10 }}>
        <span style={{ fontFamily: 'var(--serif)', fontSize: 30, color: 'var(--plum)', lineHeight: 1 }}>{lastV}<span style={{ fontSize: 16 }}> {m.unit}</span></span>
        {all.length > 1 && <span className="small" style={{ color: 'var(--berry)', fontWeight: 600 }}>{fmtChange(first, lastV, m.unit)} since {short(all[0].measured_on)}</span>}
      </div>
      <div className="chips" role="tablist" aria-label="Time range">
        {RANGES.map((x) => <button key={x.key} role="tab" aria-selected={x.key === range} className={`chip ${x.key === range ? 'on' : ''}`} style={{ fontSize: 13, padding: '4px 12px' }} onClick={() => setRange(x.key)}>{x.label}</button>)}
      </div>
      {all.length
        ? <LineChart points={all} unit={m.unit} max={Infinity} {...(compact ? { width: 340, height: 160 } : {})} />
        : <div className="small muted" style={{ padding: '12px 0' }}>No {m.label.toLowerCase()} entries {r.label === 'Last month' ? 'in the last month' : 'in the last 3 months'}. Last one was {short(every[every.length - 1].measured_on)}.</div>}
    </div>
  )
}
