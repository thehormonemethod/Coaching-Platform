import { useEffect, useState } from 'react'
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom'
import { supabase } from '../lib/supabase'
import { useAuth } from '../lib/auth'
import { useLoad } from '../lib/data'
import { isoDay, nice } from '../lib/dates'
import { addDaysIso } from '../lib/schedule'
import { blocksOf, clock, extrasOf, mondayOf, planFor, restSeconds, SECTIONS, targetText, WEEKDAYS, weekOf, youtubeId, type Block, type Program, type PWorkout, type SetLog, type WDay, type WLog } from '../lib/workouts'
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

/** Doing a workout: sections, supersets and circuits, timers, swaps, and last time's numbers. Or just tick it done. */
export function DoWorkout() {
  const { profile } = useAuth()
  const { workoutId } = useParams()
  const [params] = useSearchParams()
  const dayId = params.get('day')
  const nav = useNavigate()
  const { data } = useLoad(async () => {
    const [w, prev, existing, day] = await Promise.all([
      supabase.from('program_workouts').select('*').eq('id', workoutId!).single(),
      supabase.from('workout_logs').select('*').eq('client_id', profile!.id).eq('workout_id', workoutId!).order('done_on', { ascending: false }).limit(2),
      dayId ? supabase.from('workout_logs').select('*').eq('day_id', dayId).limit(1) : Promise.resolve({ data: [] }),
      dayId ? supabase.from('workout_days').select('*').eq('id', dayId).maybeSingle() : Promise.resolve({ data: null }),
    ])
    const wk = w.data as PWorkout | null
    const prog = wk ? (await supabase.from('programs').select('*').eq('id', wk.program_id).maybeSingle()).data as Program | null : null
    const ex = ((existing.data ?? [])[0] ?? null) as WLog | null
    const prevLog = ((prev.data ?? []) as WLog[]).find((l) => l.id !== ex?.id) ?? null
    return { w: wk, prev: prevLog, existing: ex, prog, onDate: (day.data as WDay | null)?.on_date ?? isoDay() }
  }, [workoutId, dayId])
  const [sets, setSets] = useState<Record<string, SetLog[]> | null>(null)
  const [rounds, setRounds] = useState<Record<string, number>>({})
  const [swaps, setSwaps] = useState<Record<string, string>>({})
  const [swapOpen, setSwapOpen] = useState<number | null>(null)
  const [notes, setNotes] = useState('')
  const [busy, setBusy] = useState(false)
  const [done, setDone] = useState(false)
  const [err, setErr] = useState('')
  const [video, setVideo] = useState('')
  const [rest, setRest] = useState<{ end: number; total: number; next: string } | null>(null)
  const [timer, setTimer] = useState<{ i: number; end: number; total: number } | null>(null)
  const [now, setNow] = useState(Date.now())
  useEffect(() => {
    if (!rest && !timer) return
    const t = setInterval(() => {
      const n = Date.now(); setNow(n)
      if (rest && n >= rest.end) { navigator.vibrate?.(300); setRest(null) }
      if (timer && n >= timer.end) { navigator.vibrate?.([200, 100, 200]); setTimer(null) }
    }, 250)
    return () => clearInterval(t)
  }, [rest, timer])

  if (!data) return <Loading />
  const { w, prev, existing, prog } = data
  if (!w) return <Empty>That workout isn't available any more.</Empty>
  const weekNo = prog ? weekOf(prog, data.onDate) : 1
  const step = prog?.progression?.[weekNo - 1] ?? null
  const blocks = blocksOf(w.exercises)
  if (!sets) {
    const start: Record<string, SetLog[]> = {}
    const r: Record<string, number> = {}
    for (const b of blocks) for (const it of b.items) {
      if (b.kind === 'circuit') { start[it.i] = existing?.sets?.[it.i] ?? []; r[b.group!] = Math.max(r[b.group!] ?? 0, start[it.i].length); continue }
      const n = Math.max(1, Math.min(10, parseInt(planFor(it.e, step).sets) || b.rounds || 3))
      start[it.i] = existing?.sets?.[it.i] ?? Array.from({ length: n }, () => ({}))
    }
    setSets(start); setRounds(r); setSwaps(existing?.swaps ?? {}); setNotes(existing?.notes ?? '')
    return null
  }
  const upSet = (i: number, j: number, s: Partial<SetLog>) => setSets({ ...sets, [i]: sets[i].map((x, k) => (k === j ? { ...x, ...s } : x)) })
  const startRest = (sec: number, next: string) => { if (sec > 0) { setRest({ end: Date.now() + sec * 1000, total: sec, next }); setNow(Date.now()) } }

  async function finish(quick: boolean) {
    setBusy(true); setErr('')
    const logged: Record<string, SetLog[]> = { ...sets! }
    for (const b of blocks) if (b.kind === 'circuit') for (const it of b.items) logged[it.i] = Array.from({ length: rounds[b.group!] ?? 0 }, (_, k) => ({ ...(sets![it.i]?.[k] ?? {}), done: true }))
    const row: Record<string, unknown> = { client_id: profile!.id, workout_id: w!.id, day_id: dayId, title: w!.title, done_on: isoDay(), sets: quick ? {} : logged, quick, notes: notes || null }
    if (Object.values(swaps).some(Boolean)) row.swaps = swaps
    const r = existing ? await supabase.from('workout_logs').update(row).eq('id', existing.id) : await supabase.from('workout_logs').insert(row)
    if (r.error) { setErr(r.error.message); setBusy(false); return }
    if (dayId) await supabase.from('workout_days').update({ done_at: new Date().toISOString() }).eq('id', dayId)
    setBusy(false); setDone(true)
  }

  if (done) return (
    <div className="stack" style={{ alignItems: 'center', textAlign: 'center', padding: '48px 0 8px' }}>
      <div style={{ fontFamily: 'var(--serif)', fontSize: 34, color: 'var(--plum)' }}>Done, <em className="accent">legend</em></div>
      <p style={{ margin: 0 }}>{w.title} is logged. Sammie can see it too.</p>
      <div className="hand">strong girl era 🤎</div>
      <button className="btn" onClick={() => nav('/train')}>Back to training</button>
    </div>
  )

  const total = blocks.reduce((a, b) => a + b.items.length, 0)
  const secsUsed = SECTIONS.filter(([k]) => blocks.some((b) => b.section === k)).map((x) => x[1].toLowerCase())

  const exHead = (it: Block['items'][number], b: Block) => {
    const e = it.e; const nm = swaps[it.i] || e.name; const swapped = !!swaps[it.i]
    const yt = swapped ? '' : youtubeId(e.video)
    const extras = extrasOf(e, step)
    const before = prev?.sets?.[it.i]?.filter((s) => s.weight || s.reps)
    const tOn = timer?.i === it.i
    const secs = e.timed ? parseInt(planFor(e, step).reps) || 30 : 0
    return (
      <>
        <div className="row" style={{ alignItems: 'baseline', justifyContent: 'space-between' }}>
          <b style={{ fontSize: 17 }}>{it.code} · {nm}</b>
          <span className="small" style={{ fontWeight: 600, whiteSpace: 'nowrap' }}>{targetText(e, step, b.kind === 'circuit')}</span>
        </div>
        {swapped && <div className="small" style={{ color: 'var(--berry)', fontWeight: 600 }}>Swapped from {e.name}</div>}
        {(extras.length > 0 || (b.kind !== 'circuit' && !b.group && e.rest)) && <div className="small muted">{[...extras, !b.group && e.rest ? `rest ${e.rest}` : ''].filter(Boolean).join(' · ')}</div>}
        <div className="row" style={{ gap: 8, flexWrap: 'wrap' }}>
          {swapped ? <a className="btn quiet sm" href={`https://www.youtube.com/results?search_query=${encodeURIComponent(nm + ' how to')}`} target="_blank" rel="noreferrer"><Icon name="play" size={16} />Watch</a>
            : e.video && (yt ? <button className="btn quiet sm" onClick={() => setVideo(video === `${it.i}` ? '' : `${it.i}`)}><Icon name="play" size={16} />Watch</button> : <a className="btn quiet sm" href={e.video} target="_blank" rel="noreferrer"><Icon name="play" size={16} />Watch</a>)}
          {(e.swaps?.length ?? 0) > 0 && <button className="btn ghost sm" aria-expanded={swapOpen === it.i} onClick={() => setSwapOpen(swapOpen === it.i ? null : it.i)}>Swap</button>}
          {e.timed && <button className="btn sm" style={tOn ? { background: 'var(--plum)' } : { background: 'var(--petal)', color: 'var(--plum)' }} onClick={() => setTimer(tOn ? null : { i: it.i, end: Date.now() + secs * 1000, total: secs })}>⏱ {tOn ? `${clock(Math.ceil((timer!.end - now) / 1000))} · stop` : `Start ${secs} sec`}</button>}
        </div>
        {swapOpen === it.i && (
          <div className="soft stack" style={{ gap: 8 }}>
            <span className="small muted">Sammie says these work instead:</span>
            <div className="chips">
              {swapped && <button className="chip" onClick={() => { setSwaps({ ...swaps, [it.i]: '' }); setSwapOpen(null) }}>Back to {e.name}</button>}
              {(e.swaps ?? []).filter((a) => a !== nm).map((a) => <button key={a} className="chip" onClick={() => { setSwaps({ ...swaps, [it.i]: a }); setSwapOpen(null) }}>{a}</button>)}
            </div>
          </div>
        )}
        {video === `${it.i}` && yt && <div style={{ position: 'relative', paddingTop: '56.25%', borderRadius: 14, overflow: 'hidden' }}><iframe src={`https://www.youtube-nocookie.com/embed/${yt}`} title={`${nm} demo`} allow="encrypted-media; picture-in-picture" allowFullScreen style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', border: 0 }} /></div>}
        {e.notes && <div className="small" style={{ background: 'var(--cream)', borderRadius: 10, padding: '8px 12px' }}>Sammie: {e.notes}</div>}
        {before && before.length > 0 && !swapped && <div className="small muted">Last time{prev?.swaps?.[it.i] ? ` (as ${prev.swaps[it.i]})` : ''}: <b style={{ color: 'var(--ink)' }}>{before.map((s) => `${s.weight ? s.weight + ' kg × ' : ''}${s.reps ?? '✓'}`).join(', ')}</b></div>}
      </>
    )
  }

  const setRows = (it: Block['items'][number], b: Block) => {
    const e = it.e; const last = b.items[b.items.length - 1].i === it.i
    return (
      <>
        {sets[it.i].map((s, j) => (
          <div key={j} className="row" style={{ gap: 8 }}>
            <span className="small muted" style={{ width: 22 }}>{j + 1}</span>
            {!e.timed && <input inputMode="decimal" aria-label={`Set ${j + 1} weight in kilos`} placeholder={prev?.sets?.[it.i]?.[j]?.weight ? `${prev.sets[it.i][j].weight} kg` : 'kg'} value={s.weight ?? ''} onChange={(ev) => upSet(it.i, j, { weight: ev.target.value })} />}
            <input inputMode="numeric" aria-label={`Set ${j + 1} ${e.timed ? 'seconds' : 'reps'}`} placeholder={e.timed ? 'sec' : planFor(e, step).reps || 'reps'} value={s.reps ?? ''} onChange={(ev) => upSet(it.i, j, { reps: ev.target.value })} />
            <button className={`dot ${s.done ? 'on' : ''}`} aria-label={`Set ${j + 1} done`} aria-pressed={!!s.done} style={{ width: 40, height: 40, color: '#fff', cursor: 'pointer', flex: 'none' }}
              onClick={() => {
                upSet(it.i, j, { done: !s.done })
                if (s.done) return
                if (!b.group) startRest(restSeconds(e.rest), j + 1 < sets[it.i].length ? `Next: set ${j + 2} of ${swaps[it.i] || e.name}` : 'Next exercise when you are ready')
                else if (last) startRest(restSeconds(b.rest), j + 1 < sets[it.i].length ? `Next: ${b.letter}1, round ${j + 2}` : 'Superset done. On to the next one.')
              }}>{s.done ? '✓' : ''}</button>
          </div>
        ))}
        <button className="btn ghost sm" style={{ alignSelf: 'flex-start' }} onClick={() => setSets({ ...sets, [it.i]: [...sets[it.i], {}] })}>+ Add a set</button>
      </>
    )
  }

  return (
    <>
      <div className="row"><button className="iconbtn" aria-label="Back" onClick={() => nav('/train')}><Icon name="back" /></button><h1 style={{ fontSize: 30 }}>{w.title}</h1></div>
      <div className="small muted" style={{ marginTop: -8 }}>{total} exercises · {secsUsed.join(', ')}{prog && prog.weeks > 1 ? ` · week ${weekNo} of ${prog.weeks}` : ''}{step?.note ? ` · ${step.note}` : ''}</div>
      {w.notes && <div className="card tight small" style={{ whiteSpace: 'pre-wrap' }}>{w.notes}</div>}
      <button className="btn quiet block" disabled={busy} onClick={() => finish(true)}>Just mark it done</button>
      <div className="small muted" style={{ textAlign: 'center', marginTop: -6 }}>Or log your sets below. Totally up to you.</div>

      {SECTIONS.map(([sec, label]) => {
        const bl = blocks.filter((b) => b.section === sec)
        if (!bl.length) return null
        return (
          <div key={sec} className="stack" style={{ gap: 12 }}>
            <p className="kicker" style={{ margin: '6px 2px -4px' }}>{label}</p>
            {bl.map((b) => {
              if (!b.group) { const it = b.items[0]; return <div key={it.i} className="card tight stack" style={{ gap: 10 }}>{exHead(it, b)}{setRows(it, b)}</div> }
              const circ = b.kind === 'circuit'; const r = rounds[b.group] ?? 0; const all = r >= b.rounds
              return (
                <div key={b.group} className="card tight stack" style={{ gap: 12, border: `1.5px ${circ ? 'dashed' : 'solid'} var(--pink)` }}>
                  <div className="between"><span className="kicker">{circ ? 'Circuit' : 'Superset'} {b.letter}</span><b className="small">{circ ? (all ? 'Done ✓' : `Round ${r + 1} of ${b.rounds}`) : `${Math.max(...b.items.map((x) => sets[x.i]?.length ?? 0))} rounds`}</b></div>
                  <div className="small muted" style={{ marginTop: -8 }}>{circ ? `Move through each one${b.rest ? `, then rest ${b.rest}` : ''}.` : `Do ${b.items.map((x) => x.code).join(' then ')} back to back${b.rest ? `, then rest ${b.rest}` : ''}.`}</div>
                  {circ && <div style={{ display: 'flex', gap: 6 }}>{Array.from({ length: b.rounds }, (_, k) => <span key={k} style={{ flex: 1, height: 6, borderRadius: 99, background: k < r ? 'var(--berry)' : 'var(--line)' }} />)}</div>}
                  {b.items.map((it, n) => <div key={it.i} className="stack" style={{ gap: 8, borderTop: n ? '1px solid var(--line)' : 0, paddingTop: n ? 12 : 0 }}>{exHead(it, b)}{!circ && setRows(it, b)}</div>)}
                  {circ && (
                    <div className="row" style={{ gap: 8 }}>
                      <button className="btn block" style={all ? undefined : { background: 'var(--petal)', color: 'var(--plum)' }} disabled={all}
                        onClick={() => { setRounds({ ...rounds, [b.group!]: r + 1 }); if (r + 1 < b.rounds) startRest(restSeconds(b.rest), `Round ${r + 2} next`) }}>{all ? 'Circuit done ✓' : `Round ${r + 1} done`}</button>
                      {r > 0 && <button className="btn ghost sm" onClick={() => setRounds({ ...rounds, [b.group!]: r - 1 })}>Undo</button>}
                    </div>
                  )}
                </div>
              )
            })}
          </div>
        )
      })}
      <label className="field">Notes for Sammie (optional)<textarea rows={2} value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="How did it feel?" /></label>
      {err && <div className="error">{err}</div>}
      <button className="btn block" disabled={busy} onClick={() => finish(false)}>{busy ? 'Saving…' : 'Finish workout'}</button>
      {rest && (
        <div role="timer" aria-live="polite" style={{ position: 'fixed', left: 12, right: 12, bottom: 'calc(84px + env(safe-area-inset-bottom))', maxWidth: 536, margin: '0 auto', background: 'var(--plum)', color: 'var(--cream)', borderRadius: 18, padding: '12px 16px', zIndex: 15, boxShadow: '0 8px 24px rgba(26,34,50,.25)' }}>
          <div className="between"><b style={{ fontSize: 17 }}>Rest {clock(Math.ceil((rest.end - now) / 1000))}</b>
            <span className="row" style={{ gap: 14 }}><button onClick={() => setRest({ ...rest, end: rest.end + 30000, total: rest.total + 30 })} style={{ all: 'unset', cursor: 'pointer', fontWeight: 600 }}>+30s</button><button onClick={() => setRest(null)} style={{ all: 'unset', cursor: 'pointer', fontWeight: 600 }}>Skip</button></span></div>
          <div style={{ height: 6, borderRadius: 99, background: 'rgba(255,255,255,.25)', marginTop: 8, overflow: 'hidden' }}><div style={{ width: `${Math.max(0, Math.min(100, ((rest.end - now) / (rest.total * 1000)) * 100))}%`, height: '100%', background: 'var(--cream)', borderRadius: 99 }} /></div>
          <div className="small" style={{ marginTop: 6, opacity: .9 }}>{rest.next}</div>
        </div>
      )}
    </>
  )
}
