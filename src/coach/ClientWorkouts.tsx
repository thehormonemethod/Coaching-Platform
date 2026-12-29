import { useEffect, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { supabase } from '../lib/supabase'
import { useLoad } from '../lib/data'
import { isoDay, nice } from '../lib/dates'
import { addDaysIso } from '../lib/schedule'
import { mondayOf, WEEKDAYS, type Program, type PWorkout, type WDay, type WLog } from '../lib/workouts'
import type { Profile } from '../lib/types'
import { Empty, Icon, Loading, Modal } from '../components/ui'
import { AssignModal, DeleteProgramModal, ProgramEditor } from './Workouts'
import { WorkoutLogView } from '../components/WorkoutLogView'
import ExerciseProgress from './ExerciseProgress'
import { ActivityCard } from '../components/Activities'

/** A client's workouts: calendar (drag and drop to move), their program, and what they logged. */
export default function ClientWorkouts({ c }: { c: Profile }) {
  const today = isoDay()
  const [from, setFrom] = useState(mondayOf(today))
  const to = addDaysIso(from, 27)
  const { data, reload } = useLoad(async () => {
    const [progs, days, logs, templates] = await Promise.all([
      supabase.from('programs').select('*').eq('client_id', c.id).order('start_date', { ascending: false }),
      supabase.from('workout_days').select('*').eq('client_id', c.id).gte('on_date', from).lte('on_date', to),
      supabase.from('workout_logs').select('*').eq('client_id', c.id).gte('done_on', from).lte('done_on', to),
      supabase.from('programs').select('*').is('client_id', null).eq('archived', false).order('title'),
    ])
    const all = (progs.data ?? []) as Program[]
    const programs = all.filter((p) => !p.archived)
    // Deleted programs' workouts are loaded too, so what they logged keeps its names
    const { data: ws } = all.length ? await supabase.from('program_workouts').select('*').in('program_id', all.map((p) => p.id)) : { data: [] }
    return { programs, days: (days.data ?? []) as WDay[], logs: (logs.data ?? []) as WLog[], templates: (templates.data ?? []) as Program[], workouts: (ws ?? []) as PWorkout[] }
  }, [c.id, from])
  const [drag, setDrag] = useState<string | null>(null)
  const [pickTemplate, setPickTemplate] = useState(false)
  const [assign, setAssign] = useState<Program | null>(null)
  const [editing, setEditing] = useState('')
  const [deleting, setDeleting] = useState<Program | null>(null)
  const [openLog, setOpenLog] = useState<WLog | null>(null)
  const [adding, setAdding] = useState('')
  // Opened from the activity feed: go to that week and show what they logged
  const [params, setParams] = useSearchParams()
  const logId = params.get('log')
  useEffect(() => {
    if (!logId) return
    supabase.from('workout_logs').select('*').eq('id', logId).eq('client_id', c.id).maybeSingle().then(({ data: l }) => {
      if (l) { setFrom(mondayOf((l as WLog).done_on)); setOpenLog(l as WLog) }
      setParams({}, { replace: true })
    })
  }, [logId, c.id]) // eslint-disable-line react-hooks/exhaustive-deps
  const first = c.full_name.split(' ')[0]

  if (!data) return <Loading />
  const wById = Object.fromEntries(data.workouts.map((w) => [w.id, w]))
  const current = data.programs.find((p) => p.start_date && p.start_date <= today && addDaysIso(p.start_date, p.weeks * 7) > today) ?? data.programs[0]

  async function moveTo(dayId: string, date: string) {
    await supabase.from('workout_days').update({ on_date: date }).eq('id', dayId); setDrag(null); reload()
  }
  async function addOn(date: string, workoutId: string) {
    await supabase.from('workout_days').insert({ client_id: c.id, workout_id: workoutId, on_date: date }); setAdding(''); reload()
  }
  async function removeDay(d: WDay) { await supabase.from('workout_days').delete().eq('id', d.id); reload() }

  const weekNo = current?.start_date ? Math.floor((new Date(today).getTime() - new Date(current.start_date).getTime()) / (7 * 86400000)) + 1 : 0

  return (
    <div className="stack" style={{ gap: 24 }}>
      <div className="card stack">
        <div className="between">
          <div>
            <h2>{current ? current.title : `${first} has no program yet`}</h2>
            {current && <div className="small muted">{current.location} · {current.weeks} weeks · started {nice(current.start_date + 'T12:00:00')}{weekNo > 0 && weekNo <= current.weeks ? ` · week ${weekNo} of ${current.weeks}` : ''}</div>}
          </div>
          <div className="row">
            {current && <button className="btn ghost sm" onClick={() => setEditing(current.id)}>Edit {first}'s program</button>}
            {current && <button className="btn ghost sm" onClick={() => setDeleting(current)}><Icon name="trash" size={16} />Delete</button>}
            <button className="btn sm" onClick={() => setPickTemplate(true)}>{current ? 'Assign next phase' : 'Assign a program'}</button>
          </div>
        </div>
        {current?.notes && <div className="soft small" style={{ whiteSpace: 'pre-wrap' }}>{current.notes}</div>}
      </div>

      <div className="card stack">
        <div className="between">
          <h2>Calendar</h2>
          <div className="row" style={{ gap: 6 }}>
            <button className="iconbtn" aria-label="Earlier weeks" onClick={() => setFrom(addDaysIso(from, -28))}><Icon name="back" /></button>
            <button className="btn ghost sm" onClick={() => setFrom(mondayOf(today))}>This week</button>
            <button className="iconbtn" aria-label="Later weeks" onClick={() => setFrom(addDaysIso(from, 28))} style={{ transform: 'scaleX(-1)' }}><Icon name="back" /></button>
          </div>
        </div>
        <div className="small muted">Drag a workout to another day to move it. Ticks show what {first} has logged.</div>
        <div style={{ overflowX: 'auto' }}>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(7, minmax(110px, 1fr))', gap: 6, minWidth: 770 }}>
            {WEEKDAYS.map((d) => <div key={d} className="small" style={{ fontWeight: 700, color: 'var(--muted)', textAlign: 'center' }}>{d}</div>)}
            {Array.from({ length: 28 }, (_, i) => {
              const date = addDaysIso(from, i)
              const items = data.days.filter((d) => d.on_date === date)
              const logs = data.logs.filter((l) => l.done_on === date && !items.some((d) => d.id === l.day_id))
              const isToday = date === today
              return (
                <div key={date} onDragOver={(e) => { if (drag) e.preventDefault() }} onDrop={() => drag && moveTo(drag, date)}
                  style={{ minHeight: 96, borderRadius: 12, padding: 6, background: drag ? 'var(--blush)' : date < today ? '#F7F5F2' : '#fff', border: `1px ${drag ? 'dashed var(--pink)' : 'solid var(--line)'}`, display: 'flex', flexDirection: 'column', gap: 4 }}>
                  <div className="between" style={{ gap: 2 }}>
                    <span className="small" style={{ fontWeight: isToday ? 700 : 500, color: isToday ? '#fff' : 'var(--muted)', background: isToday ? 'var(--berry)' : 'transparent', borderRadius: 99, padding: '0 7px' }}>{Number(date.slice(8))}</span>
                    {current && <button className="iconbtn" style={{ width: 24, height: 24 }} aria-label={`Add a workout on ${date}`} onClick={() => setAdding(adding === date ? '' : date)}><Icon name="plus" size={14} /></button>}
                  </div>
                  {adding === date && current && (
                    <select autoFocus aria-label="Workout to add" onChange={(e) => e.target.value && addOn(date, e.target.value)} defaultValue="" style={{ padding: '4px 6px', fontSize: 13 }}>
                      <option value="">Add…</option>
                      {data.workouts.filter((w) => w.program_id === current.id).map((w) => <option key={w.id} value={w.id}>{w.title}</option>)}
                    </select>
                  )}
                  {items.map((d) => {
                    const log = data.logs.find((l) => l.day_id === d.id)
                    const done = Boolean(d.done_at || log)
                    return (
                      <div key={d.id} draggable onDragStart={() => setDrag(d.id)} onDragEnd={() => setDrag(null)}
                        onClick={() => log && setOpenLog(log)} title={done ? 'Open what they logged' : 'Drag to move'}
                        style={{ fontSize: 13, fontWeight: 600, padding: '5px 8px', borderRadius: 8, cursor: 'grab', background: done ? 'var(--berry)' : 'var(--petal)', color: done ? '#fff' : 'var(--plum)', display: 'flex', alignItems: 'center', gap: 4 }}>
                        <span style={{ flex: 1, minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{done ? '✓ ' : ''}{wById[d.workout_id]?.title ?? 'Workout'}</span>
                        {!done && <button onClick={(e) => { e.stopPropagation(); removeDay(d) }} aria-label="Remove from this day" style={{ border: 0, background: 'none', color: 'inherit', cursor: 'pointer', padding: 0, lineHeight: 1 }}>×</button>}
                      </div>
                    )
                  })}
                  {logs.map((l) => <button key={l.id} onClick={() => setOpenLog(l)} style={{ fontSize: 13, fontWeight: 600, padding: '5px 8px', borderRadius: 8, border: 0, background: 'var(--cream)', color: 'var(--chocolate)', textAlign: 'left', cursor: 'pointer' }}>✓ {l.title}</button>)}
                </div>
              )
            })}
          </div>
        </div>
      </div>

      <ExerciseProgress clientId={c.id} first={first} />

      {data.programs.length > 1 && (
        <div className="card">
          <h2 style={{ marginBottom: 8 }}>All of {first}'s programs</h2>
          {data.programs.map((p) => (
            <div key={p.id} className="item">
              <span style={{ flex: 1 }}><b>{p.title}</b><br /><span className="small muted">{p.location} · {p.weeks} weeks · {p.start_date ? `from ${nice(p.start_date + 'T12:00:00')}` : 'not started'}</span></span>
              <button className="btn ghost sm" onClick={() => setEditing(p.id)}>Edit</button>
              <button className="iconbtn sm" aria-label={`Delete ${p.title}`} onClick={() => setDeleting(p)}><Icon name="trash" size={18} /></button>
            </div>
          ))}
        </div>
      )}

      {pickTemplate && (
        <Modal title="Choose a template" onClose={() => setPickTemplate(false)}>
          {data.templates.length === 0 ? <Empty>No templates yet. Make one in Workouts first.</Empty> : data.templates.map((t) => (
            <button key={t.id} className="item" onClick={() => { setPickTemplate(false); setAssign(t) }}>
              <span style={{ flex: 1 }}><b>{t.title}</b><br /><span className="small muted">{t.location} · {t.weeks} weeks</span></span>
            </button>
          ))}
        </Modal>
      )}
      {assign && <AssignModal program={assign} clientId={c.id} onClose={() => setAssign(null)} onDone={reload} />}
      {deleting && <DeleteProgramModal program={deleting} first={first} onClose={() => setDeleting(null)} onDone={() => { setDeleting(null); reload() }} />}
      {editing && (
        <Modal title={`${first}'s copy`} onClose={() => { setEditing(''); reload() }}>
          <div className="small muted">Changes here only affect {first}. Your template stays as it is.</div>
          <ProgramEditor programId={editing} clientCopy onChanged={reload} />
        </Modal>
      )}
      {openLog && (
        <Modal title={openLog.title} onClose={() => setOpenLog(null)}>
          <WorkoutLogView log={openLog} workout={openLog.workout_id ? wById[openLog.workout_id] : undefined} />
        </Modal>
      )}
      <ActivityCard clientId={c.id} title={`${first}'s own activity`} days={60} />
    </div>
  )
}
