import { useState } from 'react'
import { supabase } from '../lib/supabase'
import { useLoad } from '../lib/data'
import { addDays, isoDay, nice } from '../lib/dates'
import { MACROS, MEALS, total, type FoodLog } from '../lib/food'
import type { Profile } from '../lib/types'
import { Empty, Loading } from '../components/ui'

/** A client's nutrition targets, plus what they've logged. */
export default function ClientNutrition({ c, onSaved }: { c: Profile; onSaved: () => void }) {
  const first = c.full_name.split(' ')[0]
  const since = isoDay(addDays(new Date(), -6))
  const { data } = useLoad(async () => {
    const { data } = await supabase.from('food_logs').select('*').eq('client_id', c.id).gte('day', since).order('created_at')
    return (data ?? []) as FoodLog[]
  }, [c.id])
  const [f, setF] = useState({ track_food: c.track_food, kcal_target: c.kcal_target ?? '', protein_target: c.protein_target ?? '', carbs_target: c.carbs_target ?? '', fat_target: c.fat_target ?? '', fibre_target: c.fibre_target ?? '' })
  const [rest, setRest] = useState<Record<string, string>>(() => Object.fromEntries(Object.entries(c.rest_targets ?? {}).map(([k, v]) => [k, String(v)])))
  const [restOn, setRestOn] = useState(!!c.rest_targets && Object.keys(c.rest_targets).length > 0)
  const [notes, setNotes] = useState(c.nutrition_notes ?? '')
  const [msg, setMsg] = useState('')
  const [day, setDay] = useState(isoDay())

  async function save(e: React.FormEvent) {
    e.preventDefault()
    const n = (v: unknown) => (v === '' || v == null ? null : Math.round(Number(v)))
    const restTargets = restOn ? Object.fromEntries(Object.entries(rest).filter(([, v]) => v !== '' && Number.isFinite(Number(v))).map(([k, v]) => [k, Math.round(Number(v))])) : null
    const { error } = await supabase.from('profiles').update({ rest_targets: restTargets && Object.keys(restTargets).length ? restTargets : null, nutrition_notes: notes.trim() || null, track_food: f.track_food, kcal_target: n(f.kcal_target), protein_target: n(f.protein_target), carbs_target: n(f.carbs_target), fat_target: n(f.fat_target), fibre_target: n(f.fibre_target) }).eq('id', c.id)
    setMsg(error ? error.message : 'Saved'); if (!error) onSaved()
    setTimeout(() => setMsg(''), 2500)
  }

  const days = data ? [...new Set(data.map((l) => l.day))] : []
  const avg = data && days.length ? (() => { const t = total(data); return Object.fromEntries(Object.entries(t).map(([k, v]) => [k, v / days.length])) as Record<string, number> })() : null
  const dayLogs = (data ?? []).filter((l) => l.day === day)

  return (
    <div className="grid">
      <form className="card stack" onSubmit={save}>
        <h2>Targets</h2>
        <label className="row" style={{ gap: 10, fontWeight: 500 }}><input type="checkbox" checked={f.track_food} onChange={(e) => setF({ ...f, track_food: e.target.checked })} />{first} tracks food in the app</label>
        <div className="small muted" style={{ marginTop: -8 }}>Leave a target blank to hide it. {first} always sees your recipe books.</div>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(100px, 1fr))', gap: 8 }}>
          {MACROS.map((m) => <label key={m.key} className="field small">{m.label} ({m.unit})<input inputMode="numeric" value={String((f as Record<string, unknown>)[m.target] ?? '')} onChange={(e) => setF({ ...f, [m.target]: e.target.value })} /></label>)}
        </div>
        <label className="row" style={{ gap: 10, fontWeight: 500 }}><input type="checkbox" checked={restOn} onChange={(e) => setRestOn(e.target.checked)} />Different targets on rest days</label>
        {restOn && <>
          <div className="small muted" style={{ marginTop: -8 }}>The targets above are for training days (any day with a workout on {first}'s calendar). Leave one blank to use the training-day number.</div>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(100px, 1fr))', gap: 8 }}>
            {MACROS.map((m) => <label key={m.key} className="field small">Rest {m.label.toLowerCase()} ({m.unit})<input inputMode="numeric" value={rest[m.key] ?? ''} onChange={(e) => setRest({ ...rest, [m.key]: e.target.value })} /></label>)}
          </div>
        </>}
        <label className="field">Focus notes for {first}<textarea rows={3} value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="e.g. Protein at every meal, 25 g fibre, eat breakfast before coffee" /></label>
        <div className="small muted" style={{ marginTop: -8 }}>Shows at the top of {first}'s Food screen.</div>
        <div className="row"><button className="btn">Save targets</button>{msg && <span className="small" style={{ color: 'var(--plum)', fontWeight: 600 }}>{msg}</span>}</div>
      </form>

      <div className="card stack">
        <div className="between"><h2>Last 7 days</h2><span className="small muted">{days.length} day{days.length === 1 ? '' : 's'} logged</span></div>
        {!data ? <Loading /> : !avg ? <Empty>Nothing logged yet</Empty> : MACROS.map((m) => {
          const goal = Number((c as unknown as Record<string, number | null>)[m.target]) || 0
          const v = avg[m.key]
          return (
            <div key={m.key}>
              <div className="between small"><b>{m.label}</b><span>avg {Math.round(v)}{goal ? ` / ${goal}` : ''} {m.unit}</span></div>
              {goal > 0 && <div style={{ height: 8, background: 'var(--blush)', borderRadius: 99, marginTop: 4 }}><div style={{ width: `${Math.min(100, (v / goal) * 100)}%`, height: '100%', background: m.key === 'fibre' ? 'var(--chocolate)' : 'var(--berry)', borderRadius: 99 }} /></div>}
            </div>
          )
        })}
      </div>

      <div className="card stack" style={{ gridColumn: '1 / -1' }}>
        <div className="between">
          <h2>Food diary</h2>
          <div className="chips">{Array.from({ length: 7 }, (_, i) => isoDay(addDays(new Date(), -i))).map((d) => <button key={d} className={`chip ${day === d ? 'on' : ''}`} onClick={() => setDay(d)}>{d === isoDay() ? 'Today' : nice(d + 'T12:00:00', { weekday: 'short', day: 'numeric' })}</button>)}</div>
        </div>
        {dayLogs.length === 0 ? <Empty>Nothing logged this day</Empty> : MEALS.map((meal) => {
          const items = dayLogs.filter((l) => l.meal === meal)
          if (!items.length) return null
          return (
            <div key={meal}>
              <div style={{ fontWeight: 600, color: 'var(--plum)' }}>{meal}</div>
              {items.map((l) => <div key={l.id} className="row small" style={{ padding: '6px 0', borderTop: '1px solid var(--line)' }}><span style={{ flex: 1 }}>{l.name}{l.amount ? <span className="muted"> · {l.amount}</span> : ''}</span><span>{Math.round(l.kcal)} kcal · {l.protein} g P · {l.fibre} g fibre</span></div>)}
            </div>
          )
        })}
        {dayLogs.length > 0 && (() => { const t = total(dayLogs); return <div className="small" style={{ fontWeight: 600 }}>Total: {Math.round(t.kcal)} kcal · {Math.round(t.protein)} g protein · {Math.round(t.carbs)} g carbs · {Math.round(t.fat)} g fat · {Math.round(t.fibre)} g fibre</div> })()}
      </div>
    </div>
  )
}
