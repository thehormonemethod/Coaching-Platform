import { useState } from 'react'
import { supabase } from '../lib/supabase'
import { useLoad } from '../lib/data'
import { isoDay, nice } from '../lib/dates'
import { addDaysIso } from '../lib/schedule'
import { Empty, Loading, Modal } from './ui'

/** The things a client can log herself, outside her program. */
export const ACTIVITY_KINDS = ['Walk', 'Run', 'Hike', 'Cycle', 'Swim', 'Pilates', 'Yoga', 'Strength', 'HIIT', 'Muay Thai', 'Other'] as const
/** These also get a distance. */
const WITH_DISTANCE = new Set(['Walk', 'Run', 'Hike', 'Cycle', 'Swim'])

export interface Activity { id: string; client_id: string; kind: string; done_on: string; minutes: number | null; distance_km: number | null; note: string | null; created_at: string }

async function loadActivities(clientId: string, days: number) {
  return await supabase.from('activities').select('*').eq('client_id', clientId).gte('done_on', addDaysIso(isoDay(), -days)).order('done_on', { ascending: false }).order('created_at', { ascending: false })
    .then(({ data }) => (data ?? []) as Activity[])
}

function line(a: Activity) {
  const bits = [a.minutes ? `${a.minutes} min` : null, a.distance_km ? `${Number(a.distance_km)} km` : null].filter(Boolean)
  return bits.join(' · ')
}

/** Her own activities with an add button (client) or just the list (coach). */
export function ActivityCard({ clientId, mine, title = 'Your own activity', days = 30 }: { clientId: string; mine?: boolean; title?: string; days?: number }) {
  const { data, reload } = useLoad(() => loadActivities(clientId, days), [clientId])
  const [adding, setAdding] = useState(false)
  async function remove(a: Activity) {
    if (!confirm(`Delete this ${a.kind.toLowerCase()}?`)) return
    await supabase.from('activities').delete().eq('id', a.id); reload()
  }
  const week = (data ?? []).filter((a) => a.done_on > addDaysIso(isoDay(), -7))
  const weekMin = week.reduce((s, a) => s + (a.minutes ?? 0), 0)
  return (
    <div className="card tight stack" style={{ gap: 10 }}>
      <div className="between">
        <div><h2>{title}</h2>{data && week.length > 0 && <div className="small muted">{week.length} this week{weekMin ? ` · ${weekMin} min` : ''}</div>}</div>
        {mine && <button className="btn sm" onClick={() => setAdding(true)} aria-label="Add an activity">+ Add</button>}
      </div>
      {!data ? <Loading /> : data.length === 0
        ? <Empty>{mine ? 'Went for a walk or did a class? Tap + Add to log it.' : `Nothing logged in the last ${days} days.`}</Empty>
        : <div className="stack" style={{ gap: 0 }}>
            {data.map((a, i) => (
              <div key={a.id} className="between" style={{ padding: '10px 0', borderTop: i ? '1px solid var(--line)' : undefined, gap: 10 }}>
                <div style={{ minWidth: 0 }}>
                  <b style={{ fontWeight: 600 }}>{a.kind}</b>{line(a) && <span className="muted"> · {line(a)}</span>}
                  {a.note && <div className="small muted" style={{ whiteSpace: 'pre-wrap' }}>{a.note}</div>}
                </div>
                <span className="row" style={{ gap: 10, flex: 'none' }}>
                  <span className="small muted">{nice(a.done_on + 'T12:00:00', { weekday: 'short', day: 'numeric', month: 'short' })}</span>
                  {mine && <button className="linkbtn small" style={{ padding: 0 }} aria-label={`Delete ${a.kind}`} onClick={() => remove(a)}>✕</button>}
                </span>
              </div>
            ))}
          </div>}
      {adding && <AddActivity onClose={() => setAdding(false)} onSaved={() => { setAdding(false); reload() }} />}
    </div>
  )
}

function AddActivity({ onClose, onSaved }: { onClose: () => void; onSaved: () => void }) {
  const [kind, setKind] = useState('')
  const [day, setDay] = useState(isoDay())
  const [minutes, setMinutes] = useState('')
  const [km, setKm] = useState('')
  const [note, setNote] = useState('')
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState('')
  const dist = WITH_DISTANCE.has(kind)
  async function save() {
    const m = minutes ? Math.round(Number(minutes)) : null
    const d = dist && km ? Number(km.replace(',', '.')) : null
    if (!kind) return setErr('Pick what you did.')
    if (!m || m <= 0 || m > 1440) return setErr('Add how many minutes.')
    if (d != null && (!(d > 0) || d >= 1000)) return setErr('Check the distance.')
    setBusy(true); setErr('')
    const { error } = await supabase.from('activities').insert({ kind, done_on: day, minutes: m, distance_km: d, note: note.trim() || null })
    setBusy(false)
    if (error) return setErr(error.message)
    onSaved()
  }
  return (
    <Modal title="Add an activity" onClose={onClose}>
      <div className="stack" style={{ gap: 14 }}>
        <div className="chips" role="group" aria-label="What did you do?">
          {ACTIVITY_KINDS.map((k) => <button key={k} type="button" className={'chip' + (kind === k ? ' on' : '')} aria-pressed={kind === k} onClick={() => setKind(k)}>{k}</button>)}
        </div>
        <div className="row" style={{ gap: 10 }}>
          <label className="field" style={{ flex: 1 }}>Minutes<input type="number" inputMode="numeric" min={1} max={1440} value={minutes} onChange={(e) => setMinutes(e.target.value)} placeholder="30" /></label>
          {dist && <label className="field" style={{ flex: 1 }}>Distance (km)<input type="number" inputMode="decimal" step="0.1" min={0} value={km} onChange={(e) => setKm(e.target.value)} placeholder="Optional" /></label>}
        </div>
        <label className="field">Date<input type="date" value={day} max={isoDay()} onChange={(e) => setDay(e.target.value || isoDay())} /></label>
        <label className="field">Note (optional)<textarea rows={2} value={note} onChange={(e) => setNote(e.target.value)} placeholder="How did it feel?" /></label>
        {err && <div className="small" style={{ color: 'var(--berry)' }} role="alert">{err}</div>}
        <button className="btn block" disabled={busy} onClick={save}>{busy ? 'Saving…' : 'Save'}</button>
      </div>
    </Modal>
  )
}
