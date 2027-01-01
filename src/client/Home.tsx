import { LineChart } from '../components/ProgressChart'
import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { supabase } from '../lib/supabase'
import { useAuth } from '../lib/auth'
import { useLoad } from '../lib/data'
import type { Habit, HabitLog, Metric } from '../lib/types'
import { isoDay, nice } from '../lib/dates'
import { Avatar, Empty, Icon, Loading } from '../components/ui'
import { checkinStatus, weighinStatus } from './useCheckinStatus'
import { currentFocus, FocusList } from '../components/Focus'
import { IntakeCard } from './Intake'
import { CallHomeCard } from './CallPage'
import InstallGuide from './InstallGuide'
import { Bell } from './NotificationsPage'
import { CycleCard } from './CyclePage'
import WearableCard from './WearableCard'
import { SHOW_WEARABLES } from '../lib/wearables'

export default function Home() {
  const { profile } = useAuth()
  const p = profile!
  const today = isoDay()
  const { data, reload } = useLoad(async () => {
    const [status, weigh, habits, logs, weights, wdays] = await Promise.all([
      checkinStatus(p),
      weighinStatus(p),
      supabase.from('habits').select('*').eq('client_id', p.id).eq('active', true).order('sort'),
      supabase.from('habit_logs').select('*').eq('client_id', p.id).eq('day', today),
      supabase.from('metric_entries').select('*').eq('client_id', p.id).eq('metric', 'weight').order('measured_on', { ascending: false }).limit(8),
      supabase.from('workout_days').select('id, done_at, workout:program_workouts(id, title, exercises)').eq('client_id', p.id).eq('on_date', today),
    ])
    return { status, weigh, habits: (habits.data ?? []) as Habit[], weights: ((weights.data ?? []) as Metric[]).reverse(), logs: (logs.data ?? []) as HabitLog[], wdays: (wdays.data ?? []) as unknown as { id: string; done_at: string | null; workout: { id: string; title: string; exercises: unknown[] } | null }[] }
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
  const vals = ws.map((x) => Number(x.value))
  const lastReview = status.all.find((c) => c.review && c.reviewed_at && Date.now() - new Date(c.reviewed_at).getTime() < 7 * 86400000)
  return (
    <>
      <div className="between">
        <div><p className="kicker">{nice(new Date().toISOString(), { weekday: 'long', day: 'numeric', month: 'long' })}</p><h1 style={{ fontSize: 34, marginTop: 6 }}>Hey <em className="accent">{first}</em></h1></div>
        <div className="row" style={{ gap: 10 }}><Bell /><Link to="/me" aria-label="Me"><Avatar name={p.full_name} path={p.avatar_path} /></Link></div>
      </div>
      <InstallGuide />
      <IntakeCard />
      <CallHomeCard />

      <div className="hero">
        {status.state === 'done' ? <>
          <div style={{ fontWeight: 600, fontSize: 17 }}>Check-in sent 🤎</div>
          <div className="sub">The next one opens {status.opensLabel} and is due by {status.nextLabel}.</div>
        </> : status.state === 'notyet' ? <>
          <div style={{ fontWeight: 600, fontSize: 17 }}>Your next check-in opens {status.opensLabel}</div>
          <div className="sub">Have it in by {status.nextLabel}.</div>
        </> : <>
          <div style={{ fontWeight: 600, fontSize: 17 }}>{status.state === 'late' ? 'Your check-in is late' : `Your check-in is due ${status.dueLabel}`}</div>
          <div className="sub">{status.state === 'late' ? `It was due ${status.lateLabel} at 6pm. Send it when you can.` : 'Takes about 5 minutes.'}</div>
          <Link to="/checkin" className="btn" style={{ background: '#fff', color: 'var(--plum)' }}>Start check-in</Link>
        </>}
      </div>

      <Link to="/weigh-in" className="card tight row" style={{ textDecoration: 'none', color: 'inherit' }}>
        <span className="icon-chip"><Icon name="chart" /></span>
        <span style={{ flex: 1 }}>
          <b>{data.weigh.state === 'done' ? 'Weigh-in done ✓' : 'Weekly weigh-in is open'}</b>
          <span className="small muted" style={{ display: 'block' }}>{data.weigh.state === 'done' ? `Saved to your progress. Next one opens ${data.weigh.nextOpensLabel}.` : 'Weight, measurements and photos. About 3 minutes.'}</span>
        </span>
        {data.weigh.state !== 'done' && <span className="btn sm">Start</span>}
      </Link>
      <CycleCard />
      {SHOW_WEARABLES && <WearableCard />}

      {data.wdays.filter((d) => d.workout).map((d) => (
        <Link key={d.id} to={`/train/${d.workout!.id}?day=${d.id}`} className="card tight row" style={{ textDecoration: 'none', color: 'inherit' }}>
          <span style={{ width: 44, height: 44, borderRadius: 14, background: d.done_at ? 'var(--berry)' : 'var(--petal)', color: d.done_at ? '#fff' : 'var(--plum)', display: 'flex', alignItems: 'center', justifyContent: 'center', flex: 'none' }}><Icon name="dumbbell" /></span>
          <span style={{ flex: 1 }}><p className="kicker">Today's workout</p><b>{d.workout!.title}</b>{d.done_at ? ' · done 🤎' : <span className="small muted"> · {d.workout!.exercises.length} exercises</span>}</span>
        </Link>
      ))}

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
            <p className="kicker">Your focus until {status.untilLabel}</p>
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
        {ws.length > 0 && <div style={{ marginTop: 8 }}><LineChart points={ws} unit="kg" height={150} width={340} /></div>}
        <form className="row" style={{ marginTop: 14 }} onSubmit={logWeight}>
          <label className="hide" htmlFor="w">Today's weight in kilos</label>
          <input id="w" inputMode="decimal" placeholder="Today's weight (kg)" value={w} onChange={(e) => setW(e.target.value)} />
          <button className="btn">Log</button>
        </form>
      </div>
    </>
  )
}
