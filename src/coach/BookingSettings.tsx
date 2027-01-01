import { useRef, useState } from 'react'
import { supabase } from '../lib/supabase'
import { clock, placeOf, WEEKDAYS, type BookingSettings as Settings, type CallType } from '../lib/booking'

const TIMES = Array.from({ length: 33 }, (_, i) => 360 + i * 30) // 6am to 10pm
const ZONES = ['Australia/Brisbane', 'Australia/Sydney', 'Australia/Melbourne', 'Australia/Adelaide', 'Australia/Darwin', 'Australia/Perth', 'Australia/Hobart', 'Pacific/Auckland']

function Switch({ on, label, onClick }: { on: boolean; label: string; onClick: () => void }) {
  return <button role="switch" aria-checked={on} aria-label={label} className="switch" onClick={onClick}><span /></button>
}

/** When Sammie takes calls and what kinds. Every change saves itself. */
export default function BookingSettings({ coachId, initial, connected, onSaved }: { coachId: string; initial: Settings; connected: boolean; onSaved: () => void }) {
  const [s, setS] = useState(initial)
  const [state, setState] = useState('')
  const [adding, setAdding] = useState(false)
  const latest = useRef(initial), queue = useRef(Promise.resolve())
  function save(change: Partial<Settings>) {
    const next = { ...latest.current, ...change }
    latest.current = next; setS(next); setState('Saving…')
    queue.current = queue.current.then(async () => {
      const { hours, types, meet, gap_minutes, notice_hours, ahead_days, timezone } = next
      const { error } = await supabase.from('booking_settings').upsert({ coach_id: coachId, hours, types, meet, gap_minutes, notice_hours, ahead_days, timezone, updated_at: new Date().toISOString() })
      if (latest.current === next || error) setState(error ? `That didn't save: ${error.message}` : 'Saved')
      if (!error) onSaved()
    })
  }
  const setDay = (k: string, c: Partial<Settings['hours'][string]>) => {
    const h = { ...latest.current.hours[k], ...c }
    if (h.to <= h.from) { if (c.from !== undefined) h.to = Math.min(h.from + 60, 1320); else h.from = Math.max(h.to - 60, 360) }
    save({ hours: { ...latest.current.hours, [k]: h } })
  }
  const setType = (id: string, c: Partial<CallType>) => save({ types: latest.current.types.map((t) => (t.id === id ? { ...t, ...c } : t)) })
  const pick = (label: string, value: number, key: 'gap_minutes' | 'notice_hours' | 'ahead_days', opts: [number, string][]) => (
    <label className="field">{label}<select value={value} onChange={(e) => save({ [key]: Number(e.target.value) })}>{opts.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select></label>
  )
  return (
    <div className="cal-set">
      <div>
        <section>
          <div className="between"><h2>When you take calls</h2><span className="small muted" role="status">{state}</span></div>
          {WEEKDAYS.map(([k, name]) => {
            const h = s.hours[k]
            return <div key={k} className="cal-day">
              <Switch on={h.on} label={`Take calls on ${name}`} onClick={() => setDay(k, { on: !h.on })} />
              <b className={h.on ? '' : 'muted'}>{name}</b>
              {h.on ? <span className="cal-from"><select aria-label={`${name} from`} value={h.from} onChange={(e) => setDay(k, { from: Number(e.target.value) })}>{TIMES.slice(0, -1).map((t) => <option key={t} value={t}>{clock(t)}</option>)}</select>to<select aria-label={`${name} to`} value={h.to} onChange={(e) => setDay(k, { to: Number(e.target.value) })}>{TIMES.slice(1).map((t) => <option key={t} value={t}>{clock(t)}</option>)}</select></span> : <span className="small muted">No calls</span>}
            </div>
          })}
          <label className="field" style={{ marginTop: 16, maxWidth: 260 }}>Your time zone<select value={s.timezone} onChange={(e) => save({ timezone: e.target.value })}>{[...new Set([...ZONES, s.timezone])].map((z) => <option key={z} value={z}>{placeOf(z)}</option>)}</select></label>
          <p className="small muted" style={{ margin: '10px 0 0' }}>Clients somewhere else see times in their own.</p>
        </section>
      </div>
      <div>
        <section>
          <h2>Types of call</h2>
          {s.types.map((t) => (
            <div key={t.id} className="cal-day">
              <span style={{ flex: 1, minWidth: 0 }}><b>{t.name}</b><span className="small muted" style={{ display: 'block' }}>{t.minutes} minutes{t.about ? `. ${t.about}` : ''}</span></span>
              {s.types.length > 1 && <button className="linkbtn small" aria-label={`Remove ${t.name}`} onClick={() => save({ types: latest.current.types.filter((x) => x.id !== t.id) })}>Remove</button>}
              <Switch on={t.on} label={`Offer ${t.name}`} onClick={() => setType(t.id, { on: !t.on })} />
            </div>
          ))}
          {adding ? <NewType onCancel={() => setAdding(false)} onAdd={(t) => { setAdding(false); save({ types: [...latest.current.types, t] }) }} /> : <button className="linkbtn small" style={{ padding: '14px 0 0' }} onClick={() => setAdding(true)}>+ Add a type of call</button>}
        </section>
        <section>
          <h2>How you meet</h2>
          <div className="chips" style={{ paddingTop: 14 }}>{([['google', 'Google Meet'], ['phone', 'Phone']] as const).map(([k, l]) => <button key={k} className={'chip' + (s.meet === k ? ' on' : '')} aria-pressed={s.meet === k} onClick={() => save({ meet: k })}>{l}</button>)}</div>
          <p className="small muted" style={{ margin: '12px 0 0' }}>{s.meet === 'phone' ? 'You ring her on the number in her profile.' : connected ? 'A video link is made for each call and sent to her for you.' : 'Connect Google Calendar so a video link can be made for each call.'}</p>
        </section>
        <section>
          <h2>Breathing room</h2>
          <div className="cal-three">
            {pick('Gap after each call', s.gap_minutes, 'gap_minutes', [[0, 'None'], [5, '5 minutes'], [10, '10 minutes'], [15, '15 minutes'], [30, '30 minutes'], [60, '1 hour']])}
            {pick('Least notice', s.notice_hours, 'notice_hours', [[2, '2 hours'], [12, '12 hours'], [24, '1 day'], [48, '2 days'], [72, '3 days'], [168, '1 week']])}
            {pick('Book up to', s.ahead_days, 'ahead_days', [[7, '1 week ahead'], [14, '2 weeks ahead'], [21, '3 weeks ahead'], [28, '4 weeks ahead'], [56, '8 weeks ahead']])}
          </div>
        </section>
      </div>
    </div>
  )
}

function NewType({ onAdd, onCancel }: { onAdd: (t: CallType) => void; onCancel: () => void }) {
  const [name, setName] = useState(''), [about, setAbout] = useState(''), [minutes, setMinutes] = useState(45)
  return (
    <form className="stack" style={{ paddingTop: 16, gap: 12 }} onSubmit={(e) => { e.preventDefault(); if (name.trim()) onAdd({ id: crypto.randomUUID(), name: name.trim(), about: about.trim(), minutes, on: true }) }}>
      <label className="field">Name<input autoFocus maxLength={60} placeholder="Protocol walk-through" value={name} onChange={(e) => setName(e.target.value)} /></label>
      <label className="field">What it's for<input maxLength={120} placeholder="Optional" value={about} onChange={(e) => setAbout(e.target.value)} /></label>
      <label className="field">How long<select value={minutes} onChange={(e) => setMinutes(Number(e.target.value))}>{[15, 20, 30, 45, 60, 90].map((m) => <option key={m} value={m}>{m} minutes</option>)}</select></label>
      <div className="row"><button className="btn sm" disabled={!name.trim()}>Add</button><button type="button" className="btn ghost sm" onClick={onCancel}>Cancel</button></div>
    </form>
  )
}
