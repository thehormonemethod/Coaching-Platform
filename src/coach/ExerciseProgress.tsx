import { useMemo, useState } from 'react'
import { supabase } from '../lib/supabase'
import { useLoad } from '../lib/data'
import { addDaysIso } from '../lib/schedule'
import { isoDay, nice } from '../lib/dates'
import type { PWorkout, WLog } from '../lib/workouts'
import { Empty, Loading } from '../components/ui'

interface Pt { date: string; kg: number; reps: string }

/** Heaviest set per session for each exercise she has logged with a weight. */
async function loadProgress(clientId: string) {
  const { data: logs } = await supabase.from('workout_logs').select('*').eq('client_id', clientId).gte('done_on', addDaysIso(isoDay(), -180)).order('done_on')
  const ls = (logs ?? []) as WLog[]
  const ids = [...new Set(ls.map((l) => l.workout_id).filter(Boolean))] as string[]
  const { data: ws } = ids.length ? await supabase.from('program_workouts').select('id, exercises').in('id', ids) : { data: [] }
  const byId = Object.fromEntries(((ws ?? []) as PWorkout[]).map((w) => [w.id, w]))
  const series: Record<string, Pt[]> = {}
  for (const l of ls) {
    const w = l.workout_id ? byId[l.workout_id] : undefined
    for (const [k, rows] of Object.entries(l.sets ?? {})) {
      const name = l.swaps?.[k] || w?.exercises?.[Number(k)]?.name
      if (!name) continue
      let best: Pt | null = null
      for (const r of rows ?? []) { const kg = parseFloat(String(r.weight ?? '').replace(',', '.')); if (isFinite(kg) && kg > 0 && (!best || kg > best.kg)) best = { date: l.done_on, kg, reps: r.reps ?? '' } }
      if (best) (series[name] ??= []).push(best)
    }
  }
  for (const v of Object.values(series)) v.sort((a, b) => a.date.localeCompare(b.date))
  return Object.entries(series).filter(([, v]) => v.length >= 2).sort((a, b) => b[1].length - a[1].length)
}

export default function ExerciseProgress({ clientId, first }: { clientId: string; first: string }) {
  const { data } = useLoad(() => loadProgress(clientId), [clientId])
  const [pick, setPick] = useState('')
  const [hover, setHover] = useState<number | null>(null)
  const [table, setTable] = useState(false)
  const cur = useMemo(() => data?.find((x) => x[0] === pick) ?? data?.[0], [data, pick])
  if (!data) return <div className="card"><Loading /></div>
  return (
    <div className="card stack">
      <div className="between"><h2>Exercise progress</h2><span className="small muted">Heaviest set each session, from {first}'s logs</span></div>
      {!cur ? <Empty>Once {first} logs the same exercise with a weight twice, her progress shows here.</Empty> : (() => {
        const pts = cur[1]
        const W = 900, H = 260, L = 56, R = 24, T = 16, B = 34
        const min = Math.min(...pts.map((p) => p.kg)), max = Math.max(...pts.map((p) => p.kg))
        const lo = Math.max(0, Math.floor((min - (max - min || 5) * 0.15) / 2.5) * 2.5), hi = Math.ceil((max + (max - min || 5) * 0.15) / 2.5) * 2.5
        const x = (i: number) => L + (pts.length === 1 ? 0 : (i * (W - L - R)) / (pts.length - 1))
        const y = (kg: number) => T + (1 - (kg - lo) / (hi - lo || 1)) * (H - T - B)
        const ticks = [lo, (lo + hi) / 2, hi]
        const every = Math.ceil(pts.length / 6)
        const best = pts.reduce((a, b) => (b.kg > a.kg ? b : a))
        const h = hover === null ? null : pts[hover]
        return <>
          <div className="chips">{data.slice(0, 12).map(([n]) => <button key={n} className={`chip ${n === cur[0] ? 'on' : ''}`} onClick={() => { setPick(n); setHover(null) }}>{n}</button>)}</div>
          <div style={{ position: 'relative' }}>
            <svg viewBox={`0 0 ${W} ${H}`} style={{ width: '100%', height: 'auto', display: 'block' }} role="img" aria-label={`${cur[0]}: heaviest set went from ${pts[0].kg} kg to ${pts[pts.length - 1].kg} kg over ${pts.length} sessions`} onMouseLeave={() => setHover(null)}>
              {ticks.map((t) => <g key={t}><line x1={L} x2={W - R} y1={y(t)} y2={y(t)} stroke="var(--line)" strokeWidth={1} /><text x={L - 8} y={y(t) + 4} textAnchor="end" fontSize={12} fill="var(--muted)">{+t.toFixed(1)} kg</text></g>)}
              {pts.map((p, i) => i % every === 0 || i === pts.length - 1 ? <text key={i} x={x(i)} y={H - 10} textAnchor={i === 0 ? 'start' : i === pts.length - 1 ? 'end' : 'middle'} fontSize={12} fill="var(--muted)">{nice(p.date + 'T12:00:00', { day: 'numeric', month: 'short' })}</text> : null)}
              {hover !== null && <line x1={x(hover)} x2={x(hover)} y1={T} y2={H - B} stroke="var(--muted)" strokeWidth={1} strokeDasharray="3 3" />}
              <polyline points={pts.map((p, i) => `${x(i)},${y(p.kg)}`).join(' ')} fill="none" stroke="var(--berry)" strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" />
              {pts.map((p, i) => <circle key={i} cx={x(i)} cy={y(p.kg)} r={hover === i ? 6 : 4.5} fill="#fff" stroke="var(--berry)" strokeWidth={2} />)}
              {pts.map((_, i) => <rect key={`h${i}`} x={x(i) - (W - L - R) / Math.max(1, pts.length - 1) / 2} y={T} width={(W - L - R) / Math.max(1, pts.length - 1)} height={H - T - B} fill="transparent" onMouseEnter={() => setHover(i)} onClick={() => setHover(i)} />)}
            </svg>
            {h && <div style={{ position: 'absolute', left: `${(x(hover!) / W) * 100}%`, top: 0, transform: `translateX(${hover! > pts.length / 2 ? '-105%' : '5%'})`, background: '#fff', border: '1px solid var(--line)', borderRadius: 10, padding: '6px 10px', fontSize: 13, pointerEvents: 'none', whiteSpace: 'nowrap' }}><b>{h.kg} kg{h.reps ? ` × ${h.reps}` : ''}</b><br /><span className="muted">{nice(h.date + 'T12:00:00', { weekday: 'short', day: 'numeric', month: 'short' })}</span></div>}
          </div>
          <div style={{ display: 'grid', gap: 12, gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))' }}>
            <div className="soft"><div className="small muted">Change</div><div style={{ fontFamily: 'var(--serif)', fontSize: 22 }}>{pts[pts.length - 1].kg - pts[0].kg >= 0 ? '+' : ''}{+(pts[pts.length - 1].kg - pts[0].kg).toFixed(1)} kg</div></div>
            <div className="soft"><div className="small muted">Best set</div><div style={{ fontFamily: 'var(--serif)', fontSize: 22 }}>{best.kg} kg{best.reps ? ` × ${best.reps}` : ''}</div></div>
            <div className="soft"><div className="small muted">Sessions logged</div><div style={{ fontFamily: 'var(--serif)', fontSize: 22 }}>{pts.length}</div></div>
          </div>
          <button className="btn quiet sm" style={{ alignSelf: 'flex-start' }} onClick={() => setTable(!table)}>{table ? 'Hide the numbers' : 'Show the numbers'}</button>
          {table && <table className="small" style={{ borderCollapse: 'collapse' }}><thead><tr><th style={{ textAlign: 'left', padding: 4 }}>Date</th><th style={{ textAlign: 'left', padding: 4 }}>Heaviest set</th></tr></thead><tbody>{pts.map((p, i) => <tr key={i}><td style={{ padding: 4 }}>{nice(p.date + 'T12:00:00', { day: 'numeric', month: 'short' })}</td><td style={{ padding: 4 }}>{p.kg} kg{p.reps ? ` × ${p.reps}` : ''}</td></tr>)}</tbody></table>}
        </>
      })()}
    </div>
  )
}
