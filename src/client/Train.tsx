import { useState } from 'react'
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom'
import { supabase } from '../lib/supabase'
import { useAuth } from '../lib/auth'
import { useLoad } from '../lib/data'
import { isoDay, nice } from '../lib/dates'
import { addDaysIso } from '../lib/schedule'
import { mondayOf, WEEKDAYS, youtubeId, type Program, type PWorkout, type SetLog, type WDay, type WLog } from '../lib/workouts'
import { Empty, Icon, Loading } from '../components/ui'

async function loadTraining(clientId: string, today: string) {
  const monday = mondayOf(today)
  const [progs, days, logs] = await Promise.all([
    supabase.from('programs').select('*').eq('client_id', clientId).eq('archived', false).order('start_date', { ascending: false }),
    supabase.from('workout_days').select('*').eq('client_id', clientId).gte('on_date', monday).lte('on_date', addDaysIso(monday, 6)).order('on_date'),
    supabase.from('workout_logs').select('*').eq('client_id', clientId).gte('done_on', addDaysIso(today, -60)).order('done_on', { ascending: false }),
  ])
  const programs = (progs.data ?? []) as Program[]
  const current = programs.find((p) => p.start_date && p.start_date <= today && addDaysIso(p.start_date, p.weeks * 7) > today) ?? programs.find((p) => p.start_date && p.start_date > today) ?? programs[0]
  const { data: ws } = current ? await supabase.from('program_workouts').select('*').eq('program_id', current.id).order('position') : { data: [] }
  return { current, workouts: (ws ?? []) as PWorkout[], days: (days.data ?? []) as WDay[], logs: (logs.data ?? []) as WLog[], monday }
}

export default function Train() {
  const { profile } = useAuth()
  const today = isoDay()
  const nav = useNavigate()
  const { data, reload } = useLoad(() => loadTraining(profile!.id, today), [profile?.id])
  const [moving, setMoving] = useState<WDay | null>(null)
  if (!data) return <Loading />
  const { current, workouts, days, logs, monday } = data
  const wById = Object.fromEntries(workouts.map((w) => [w.id, w]))
  const doneDay = (d: WDay) => Boolean(d.done_at || logs.some((l) => l.day_id === d.id))

  async function moveTo(date: string) {
    if (!moving) return
    await supabase.from('workout_days').update({ on_date: date }).eq('id', moving.id); setMoving(null); reload()
  }

  if (!current) return (
    <>
      <div><p className="kicker">Train</p><h1 style={{ fontSize: 34, marginTop: 6 }}>Your <em className="accent">workouts</em></h1></div>
      <div className="card tight"><Empty>Sammie hasn't added a program for you yet. It shows up here as soon as she does 🤎</Empty></div>
    </>
  )
  const weekNo = current.start_date ? Math.floor((new Date(today).getTime() - new Date(current.start_date).getTime()) / (7 * 86400000)) + 1 : 1
  const todays = days.filter((d) => d.on_date === today)

  return (
    <>
      <div><p className="kicker">{current.start_date && current.start_date > today ? `Starts ${nice(current.start_date + 'T12:00:00')}` : `Week ${Math.max(1, weekNo)} of ${current.weeks}`}</p><h1 style={{ fontSize: 32, marginTop: 6 }}>{current.title}</h1></div>
      {current.notes && <div className="card tight" style={{ whiteSpace: 'pre-wrap' }}><p className="kicker" style={{ marginBottom: 6 }}>Program notes</p>{current.notes}</div>}

      <div className="card tight stack" style={{ gap: 10 }}>
        <div className="between"><h2>This week</h2>{moving ? <button className="btn quiet sm" onClick={() => setMoving(null)}>Cancel</button> : null}</div>
        <div className="small muted">{moving ? `Tap the day you'd like to do ${wById[moving.workout_id]?.title ?? 'it'}` : 'Need to swap days? Tap a workout, then tap the new day.'}</div>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(7, 1fr)', gap: 4 }}>
          {WEEKDAYS.map((label, i) => {
            const date = addDaysIso(monday, i)
            const items = days.filter((d) => d.on_date === date)
            const isToday = date === today
            return (
              <button key={date} onClick={() => moving && moveTo(date)} disabled={!moving && items.length === 0}
                style={{ border: moving ? '1.5px dashed var(--pink)' : '1px solid var(--line)', background: isToday ? 'var(--blush)' : '#fff', borderRadius: 12, padding: '6px 2px', minHeight: 74, display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 4, cursor: moving ? 'pointer' : 'default', font: 'inherit', color: 'inherit' }}>
                <span className="small" style={{ fontWeight: isToday ? 700 : 500, color: isToday ? 'var(--plum)' : 'var(--muted)' }}>{label}</span>
                {items.map((d) => (
                  <span key={d.id} role="button" tabIndex={0} aria-label={`Move ${wById[d.workout_id]?.title ?? 'workout'}`}
                    onClick={(e) => { if (!moving && !doneDay(d)) { e.stopPropagation(); setMoving(d) } }}
                    style={{ width: 30, height: 30, borderRadius: 99, display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 13, fontWeight: 700, background: doneDay(d) ? 'var(--berry)' : moving?.id === d.id ? 'var(--plum)' : 'var(--petal)', color: doneDay(d) || moving?.id === d.id ? '#fff' : 'var(--plum)' }}>
                    {doneDay(d) ? '✓' : (wById[d.workout_id]?.title ?? '?').replace(/^workout\s*/i, '').slice(0, 2)}
                  </span>
                ))}
              </button>
            )
          })}
        </div>
      </div>

      {todays.length > 0 && todays.map((d) => {
        const w = wById[d.workout_id]
        if (!w) return null
        return (
          <Link key={d.id} to={`/train/${w.id}?day=${d.id}`} className="hero" style={{ textDecoration: 'none' }}>
            <div className="sub">Today</div>
            <div style={{ fontWeight: 600, fontSize: 19 }}>{doneDay(d) ? `${w.title} done 🤎` : w.title}</div>
            <div className="sub">{w.exercises.length} exercises</div>
            <span className="btn" style={{ background: '#fff', color: 'var(--plum)', alignSelf: 'flex-start' }}>{doneDay(d) ? 'See it' : 'Start workout'}</span>
          </Link>
        )
      })}

      <div>
        <h2 style={{ marginBottom: 10 }}>Your workouts</h2>
        <div style={{ display: 'flex', gap: 12, overflowX: 'auto', scrollSnapType: 'x mandatory', paddingBottom: 6, scrollbarWidth: 'none' }}>
          {workouts.map((w) => {
            const last = logs.find((l) => l.workout_id === w.id)
            return (
              <button key={w.id} onClick={() => nav(`/train/${w.id}`)} className="card tight" style={{ flex: '0 0 78%', scrollSnapAlign: 'start', textAlign: 'left', cursor: 'pointer', font: 'inherit', color: 'inherit', display: 'flex', flexDirection: 'column', gap: 8 }}>
                <p className="kicker">{current.location}</p>
                <div style={{ fontFamily: 'var(--serif)', fontSize: 22 }}>{w.title}</div>
                <div className="small" style={{ color: 'var(--ink)' }}>{w.exercises.slice(0, 4).map((e) => e.name).join(' · ')}{w.exercises.length > 4 ? ` +${w.exercises.length - 4}` : ''}</div>
                <div className="small muted">{last ? `Last done ${nice(last.done_on + 'T12:00:00')}` : 'Not done yet'}</div>
              </button>
            )
          })}
        </div>
      </div>
    </>
  )
}

/** Doing a workout: log sets, reps and weight, or just tick it done. */
export function DoWorkout() {
  const { profile } = useAuth()
  const { workoutId } = useParams()
  const [params] = useSearchParams()
  const dayId = params.get('day')
  const nav = useNavigate()
  const { data } = useLoad(async () => {
    const [w, prev, existing] = await Promise.all([
      supabase.from('program_workouts').select('*').eq('id', workoutId!).single(),
      supabase.from('workout_logs').select('*').eq('client_id', profile!.id).eq('workout_id', workoutId!).order('done_on', { ascending: false }).limit(1),
      dayId ? supabase.from('workout_logs').select('*').eq('day_id', dayId).limit(1) : Promise.resolve({ data: [] }),
    ])
    return { w: w.data as PWorkout, prev: ((prev.data ?? [])[0] ?? null) as WLog | null, existing: ((existing.data ?? [])[0] ?? null) as WLog | null }
  }, [workoutId, dayId])
  const [sets, setSets] = useState<Record<string, SetLog[]> | null>(null)
  const [notes, setNotes] = useState('')
  const [busy, setBusy] = useState(false)
  const [done, setDone] = useState(false)
  const [video, setVideo] = useState('')

  if (!data) return <Loading />
  const { w, prev, existing } = data
  if (!w) return <Empty>That workout isn't available any more.</Empty>
  if (!sets) {
    const start: Record<string, SetLog[]> = {}
    w.exercises.forEach((e, i) => { const n = Math.max(1, Math.min(10, parseInt(e.sets) || 3)); start[i] = existing?.sets?.[i] ?? Array.from({ length: n }, () => ({})) })
    setSets(start); setNotes(existing?.notes ?? '')
    return null
  }
  const upSet = (i: number, j: number, s: Partial<SetLog>) => setSets({ ...sets, [i]: sets[i].map((x, k) => (k === j ? { ...x, ...s } : x)) })

  async function finish(quick: boolean) {
    setBusy(true)
    const row = { client_id: profile!.id, workout_id: w.id, day_id: dayId, title: w.title, done_on: isoDay(), sets: quick ? {} : sets, quick, notes: notes || null }
    if (existing) await supabase.from('workout_logs').update(row).eq('id', existing.id)
    else await supabase.from('workout_logs').insert(row)
    if (dayId) await supabase.from('workout_days').update({ done_at: new Date().toISOString() }).eq('id', dayId)
    setBusy(false); setDone(true)
  }

  if (done) return (
    <div className="stack" style={{ alignItems: 'center', textAlign: 'center', padding: '48px 0 8px' }}>
      <div style={{ fontFamily: 'var(--serif)', fontSize: 34, color: 'var(--plum)' }}>Done, <em className="accent">legend</em></div>
      <p style={{ margin: 0 }}>{w.title} is logged. Sammie can see it too.</p>
      <div className="hand">proud of you 🤎</div>
      <button className="btn" onClick={() => nav('/train')}>Back to training</button>
    </div>
  )

  return (
    <>
      <div className="row"><button className="iconbtn" aria-label="Back" onClick={() => nav('/train')}><Icon name="back" /></button><h1 style={{ fontSize: 30 }}>{w.title}</h1></div>
      {w.notes && <div className="card tight small" style={{ whiteSpace: 'pre-wrap' }}>{w.notes}</div>}
      <button className="btn quiet block" disabled={busy} onClick={() => finish(true)}>Just mark it done</button>
      <div className="small muted" style={{ textAlign: 'center', marginTop: -6 }}>Or log your sets below. Totally up to you.</div>

      {w.exercises.map((e, i) => {
        const yt = youtubeId(e.video)
        const before = prev?.sets?.[i]?.filter((s) => s.weight || s.reps)
        return (
          <div key={i} className="card tight stack" style={{ gap: 10 }}>
            <div className="row" style={{ alignItems: 'flex-start' }}>
              <span style={{ flex: 1 }}><b style={{ fontSize: 17 }}>{e.name}</b><br /><span className="small muted">{e.sets} sets × {e.reps}{e.rest ? ` · rest ${e.rest}` : ''}</span></span>
              {e.video && (yt ? <button className="btn quiet sm" onClick={() => setVideo(video === `${i}` ? '' : `${i}`)}><Icon name="play" size={16} />Demo</button> : <a className="btn quiet sm" href={e.video} target="_blank" rel="noreferrer"><Icon name="play" size={16} />Demo</a>)}
            </div>
            {video === `${i}` && yt && <div style={{ position: 'relative', paddingTop: '56.25%', borderRadius: 14, overflow: 'hidden' }}><iframe src={`https://www.youtube-nocookie.com/embed/${yt}`} title={`${e.name} demo`} allow="encrypted-media; picture-in-picture" allowFullScreen style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', border: 0 }} /></div>}
            {e.notes && <div className="small" style={{ color: 'var(--plum)' }}>{e.notes}</div>}
            {before && before.length > 0 && <div className="small muted">Last time: {before.map((s) => `${s.weight ? s.weight + 'kg × ' : ''}${s.reps ?? ''}`).join(', ')}</div>}
            {sets[i].map((s, j) => (
              <div key={j} className="row" style={{ gap: 8 }}>
                <span className="small muted" style={{ width: 22 }}>{j + 1}</span>
                <input inputMode="decimal" aria-label={`Set ${j + 1} weight in kilos`} placeholder="kg" value={s.weight ?? ''} onChange={(ev) => upSet(i, j, { weight: ev.target.value })} />
                <input inputMode="numeric" aria-label={`Set ${j + 1} reps`} placeholder="reps" value={s.reps ?? ''} onChange={(ev) => upSet(i, j, { reps: ev.target.value })} />
                <button className={`dot ${s.done ? 'on' : ''}`} aria-label={`Set ${j + 1} done`} aria-pressed={!!s.done} onClick={() => upSet(i, j, { done: !s.done })} style={{ width: 40, height: 40, color: '#fff', cursor: 'pointer' }}>{s.done ? '✓' : ''}</button>
              </div>
            ))}
            <button className="btn ghost sm" style={{ alignSelf: 'flex-start' }} onClick={() => setSets({ ...sets, [i]: [...sets[i], {}] })}>+ Add a set</button>
          </div>
        )
      })}
      <label className="field">Notes for Sammie (optional)<textarea rows={2} value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="How did it feel?" /></label>
      <button className="btn block" disabled={busy} onClick={() => finish(false)}>{busy ? 'Saving…' : 'Finish workout'}</button>
    </>
  )
}
