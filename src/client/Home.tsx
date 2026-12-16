import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { supabase } from '../lib/supabase'
import { useAuth } from '../lib/auth'
import { useLoad } from '../lib/data'
import type { Habit, HabitLog, Metric } from '../lib/types'
import { DAY_NAMES, isoDay, nice } from '../lib/dates'
import { Avatar, Empty, Loading } from '../components/ui'
import { checkinStatus } from './useCheckinStatus'
import { currentFocus, FocusList } from '../components/Focus'

export default function Home() {
  const { profile } = useAuth()
  const p = profile!
  const today = isoDay()
  const { data, reload } = useLoad(async () => {
    const [status, habits, logs, weights] = await Promise.all([
      checkinStatus(p),
      supabase.from('habits').select('*').eq('client_id', p.id).eq('active', true).order('sort'),
      supabase.from('habit_logs').select('*').eq('client_id', p.id).eq('day', today),
      supabase.from('metric_entries').select('*').eq('client_id', p.id).eq('metric', 'weight').order('measured_on', { ascending: false }).limit(8),
    ])
    return { status, habits: (habits.data ?? []) as Habit[], weights: ((weights.data ?? []) as Metric[]).reverse(), logs: (logs.data ?? []) as HabitLog[] }
  })
  const [done, setDone] = useState<Record<string, boolean>>({})
  useEffect(() => { if (data) setDone(Object.fromEntries(data.logs.map((l) => [l.habit_id, l.done]))) }, [data])
  const [w, setW] = useState('')

  async function toggle(h: Habit) {
    const v = !done[h.id]; setDone({ ...done, [h.id]: v })
    await supabase.from('habit_logs').upsert({ habit_id: h.id, client_id: p.id, day: today, done: v })
  }
  async function logWeight(e: React.FormEvent) {
    e.preventDefault(); const v = parseFloat(w); if (!v) return
    await supabase.from('metric_entries').insert({ client_id: p.id, metric: 'weight', value: v, unit: 'kg', measured_on: today })
    setW(''); reload()
  }

  if (!data) return <Loading />
  const first = p.full_name.split(' ')[0] || 'lovely'
  const { status } = data
  const ws = data.weights
  const vals = ws.map((x) => Number(x.value)); const lo = Math.min(...vals), hi = Math.max(...vals)
  const lastReview = status.all.find((c) => c.review && c.reviewed_at && Date.now() - new Date(c.reviewed_at).getTime() < 7 * 86400000)
  return (
    <>
      <div className="between">
        <div><p className="kicker">{nice(new Date().toISOString(), { weekday: 'long', day: 'numeric', month: 'long' })}</p><h1 style={{ fontSize: 34, marginTop: 6 }}>Hey <em className="accent">{first}</em></h1></div>
        <Link to="/me" aria-label="Me"><Avatar name={p.full_name} path={p.avatar_path} /></Link>
      </div>

      <div className="hero">
        {status.done ? <>
          <div style={{ fontWeight: 600, fontSize: 17 }}>Check-in sent 🤎</div>
          <div className="sub">Next one is due {DAY_NAMES[p.checkin_day]}. Sammie will review this one soon.</div>
        </> : <>
          <div style={{ fontWeight: 600, fontSize: 17 }}>{status.dueToday ? 'Your check-in is due today' : `Your check-in is due ${DAY_NAMES[p.checkin_day]}`}</div>
          <div className="sub">Takes about 5 minutes.</div>
          <Link to="/checkin" className="btn" style={{ background: '#fff', color: 'var(--plum)' }}>Start check-in</Link>
        </>}
      </div>

      {lastReview && (
        <Link to={`/checkin?c=${lastReview.id}`} className="card tight" style={{ textDecoration: 'none', color: 'inherit' }}>
          <p className="kicker">New from Sammie</p>
          <div style={{ marginTop: 6, display: '-webkit-box', WebkitLineClamp: 3, WebkitBoxOrient: 'vertical', overflow: 'hidden' }}>{lastReview.review}</div>
          <div className="small" style={{ color: 'var(--berry)', fontWeight: 600, marginTop: 6 }}>Read your review</div>
        </Link>
      )}

      {(() => {
        const f = currentFocus(status.all)
        if (!f || f.next) return null
        return (
          <div className="card tight" style={{ border: '1.5px solid var(--pink)' }}>
            <p className="kicker">Your focus until {DAY_NAMES[p.checkin_day]}</p>
            <FocusList items={f.set.focus} />
          </div>
        )
      })()}

      <div className="card tight">
        <div className="between"><h2>Today's habits</h2><b className="small">{data.habits.filter((h) => done[h.id]).length}/{data.habits.length}</b></div>
        {data.habits.length === 0 ? <Empty>Sammie hasn't set any habits yet.</Empty> : data.habits.map((h) => (
          <button key={h.id} className="item" onClick={() => toggle(h)} aria-pressed={!!done[h.id]}>
            <span className={`dot ${done[h.id] ? 'on' : ''}`} style={{ width: 30, height: 30, display: 'flex', alignItems: 'center', justifyContent: 'center', color: '#fff' }}>{done[h.id] ? '✓' : ''}</span>
            <span style={{ flex: 1 }}>{h.name}</span>
          </button>
        ))}
      </div>

      <div className="card tight">
        <div className="between"><h2>Weight</h2>{vals.length > 0 && <b style={{ color: 'var(--plum)' }}>{vals[vals.length - 1]} kg</b>}</div>
        {vals.length > 1 && <>
          <div className="bars" style={{ margin: '16px 0 6px' }}>{ws.map((x, i) => <span key={x.id} className={i === ws.length - 1 ? 'last' : ''} style={{ height: `${hi === lo ? 60 : 20 + (80 * (Number(x.value) - lo)) / (hi - lo)}%` }} />)}</div>
          <div className="between small muted"><span>{nice(ws[0].measured_on)}</span><span>{nice(ws[ws.length - 1].measured_on)}</span></div>
        </>}
        <form className="row" style={{ marginTop: 14 }} onSubmit={logWeight}>
          <label className="hide" htmlFor="w">Today's weight in kilos</label>
          <input id="w" inputMode="decimal" placeholder="Today's weight (kg)" value={w} onChange={(e) => setW(e.target.value)} />
          <button className="btn">Log</button>
        </form>
      </div>
    </>
  )
}
