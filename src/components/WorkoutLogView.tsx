import { nice } from '../lib/dates'
import type { PWorkout, WLog } from '../lib/workouts'

/** Read-only view of what a client logged for a workout. */
export function WorkoutLogView({ log, workout }: { log: WLog; workout?: PWorkout }) {
  const names = workout?.exercises ?? []
  const keys = Object.keys(log.sets ?? {}).sort((a, b) => Number(a) - Number(b))
  return (
    <div className="stack" style={{ gap: 12 }}>
      <div className="small muted">Done {nice(log.done_on + 'T12:00:00', { weekday: 'long', day: 'numeric', month: 'short' })}</div>
      {log.quick && keys.length === 0 && <div className="notice">Ticked off as done, without tracking sets.</div>}
      {keys.map((k) => {
        const rows = (log.sets[k] ?? []).filter((s) => s.done || s.reps || s.weight)
        if (!rows.length) return null
        return (
          <div key={k}>
            <div style={{ fontWeight: 600 }}>{log.swaps?.[k] ? <>{log.swaps[k]} <span className="small muted" style={{ fontWeight: 400 }}>swapped from {names[Number(k)]?.name ?? 'the planned exercise'}</span></> : names[Number(k)]?.name ?? `Exercise ${Number(k) + 1}`}</div>
            <div className="small" style={{ display: 'flex', flexWrap: 'wrap', gap: 6, marginTop: 4 }}>
              {names[Number(k)]?.kind === 'circuit' && names[Number(k)]?.group ? <span className="pill" style={{ fontWeight: 500 }}>{rows.length} round{rows.length === 1 ? '' : 's'}</span>
                : rows.map((s, i) => <span key={i} className="pill" style={{ fontWeight: 500 }}>{s.weight ? `${s.weight} kg × ` : ''}{s.reps || '✓'}</span>)}
            </div>
          </div>
        )
      })}
      {log.notes && <div className="soft" style={{ whiteSpace: 'pre-wrap' }}>{log.notes}</div>}
    </div>
  )
}
