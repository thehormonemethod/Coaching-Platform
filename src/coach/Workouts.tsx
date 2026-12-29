import { useState } from 'react'
import { Link } from 'react-router-dom'
import { callFn, supabase } from '../lib/supabase'
import { getClients, useLoad } from '../lib/data'
import { isoDay } from '../lib/dates'
import { assignProgram, blocksOf, defaultDays, deleteProgram, extrasOf, loadProgram, newGroupId, secOf, SECTIONS, targetText, WEEKDAYS, type Block, type Exercise, type GroupKind, type Program, type PWorkout, type Section, type WeekStep } from '../lib/workouts'
import { LibraryPicker, videoHint, type LibEx } from './ExerciseLibrary'
import { Empty, Icon, Loading, Modal } from '../components/ui'

/** Workout library: your program templates, and the builder. */
export default function Workouts() {
  const { data, reload } = useLoad(async () => {
    const { data } = await supabase.from('programs').select('*').is('client_id', null).eq('archived', false).order('created_at')
    return (data ?? []) as Program[]
  })
  const [selId, setSelId] = useState('')
  const [assigning, setAssigning] = useState<Program | null>(null)
  const [deleting, setDeleting] = useState<Program | null>(null)
  const sel = data?.find((p) => p.id === selId) ?? data?.[0]

  async function create(location: string) {
    const { data: p } = await supabase.from('programs').insert({ title: `New ${location.toLowerCase()} program`, location, weeks: 8 }).select().single()
    if (p) {
      await supabase.from('program_workouts').insert([{ program_id: p.id, title: 'Workout A', position: 0, exercises: [] }])
      setSelId(p.id)
    }
    reload()
  }
  if (!data) return <Loading />
  return (
    <div className="wrap">
      <div className="between">
        <div><p className="kicker">Train</p><h1 style={{ marginTop: 6 }}>Workout <em className="accent">programs</em></h1></div>
        <div className="row"><Link className="btn ghost" to="/workouts/library">Exercise library</Link><button className="btn ghost" onClick={() => create('Home')}>+ Home program</button><button className="btn" onClick={() => create('Gym')}>+ Gym program</button></div>
      </div>
      <div style={{ display: 'grid', gap: 24, gridTemplateColumns: 'minmax(220px, 280px) minmax(0, 1fr)', alignItems: 'start' }} className="lib-grid">
        <div className="card tight">
          <p className="kicker" style={{ padding: '4px 4px 8px' }}>Templates</p>
          {data.length === 0 ? <Empty>Start with a gym or home program</Empty> : data.map((p) => (
            <button key={p.id} className="item" style={p.id === sel?.id ? { background: 'var(--blush)', borderRadius: 14 } : undefined} onClick={() => setSelId(p.id)}>
              <span style={{ flex: 1, minWidth: 0 }}><b>{p.title}</b><br /><span className="small muted">{p.location} · {p.weeks} weeks</span></span>
            </button>
          ))}
        </div>
        {sel ? <ProgramEditor key={sel.id} programId={sel.id} onChanged={reload} onAssign={setAssigning} onDelete={setDeleting} /> : <div className="card"><Empty>Make your first template. You can reuse it for every client and tweak their copy.</Empty></div>}
      </div>
      {assigning && <AssignModal program={assigning} onClose={() => setAssigning(null)} />}
      {deleting && <DeleteProgramModal program={deleting} onClose={() => setDeleting(null)} onDone={() => { setDeleting(null); setSelId(''); reload() }} />}
    </div>
  )
}

/** Edit a program (a template, or a client's own copy). */
export function ProgramEditor({ programId, onChanged, onAssign, onDelete, clientCopy }: { programId: string; onChanged?: () => void; onAssign?: (p: Program) => void; onDelete?: (p: Program) => void; clientCopy?: boolean }) {
  const { data, reload } = useLoad(() => loadProgram(programId), [programId])
  const [p, setP] = useState<Program | null>(null)
  const [ws, setWs] = useState<PWorkout[] | null>(null)
  const [open, setOpen] = useState(0)
  const [msg, setMsg] = useState('')
  const [dirty, setDirty] = useState(false)
  if (data && !p) { setP(data.program); setWs(data.workouts) }
  if (!p || !ws) return <div className="card"><Loading /></div>

  const upP = (k: keyof Program, v: unknown) => { setP({ ...p, [k]: v }); setDirty(true) }
  const upW = (i: number, w: Partial<PWorkout>) => { setWs(ws.map((x, j) => (j === i ? { ...x, ...w } : x))); setDirty(true) }

  async function addWorkout() {
    const { data: w } = await supabase.from('program_workouts').insert({ program_id: p!.id, title: `Workout ${String.fromCharCode(65 + ws!.length)}`, position: ws!.length, exercises: [] }).select().single()
    if (w) { setWs([...ws!, w as PWorkout]); setOpen(ws!.length) }
  }
  async function removeWorkout(i: number) {
    if (!confirm(`Remove ${ws![i].title}?${clientCopy ? ' It also comes off the calendar.' : ''}`)) return
    await supabase.from('program_workouts').delete().eq('id', ws![i].id)
    setWs(ws!.filter((_, j) => j !== i)); setOpen(0)
  }
  async function save() {
    const { error } = await supabase.from('programs').update({ title: p!.title, location: p!.location, weeks: Number(p!.weeks) || 1, notes: p!.notes || null, ...('progression' in p! ? { progression: p!.progression?.length ? p!.progression : null } : {}) }).eq('id', p!.id)
    const errs = await Promise.all(ws!.map((w, i) => supabase.from('program_workouts').update({ title: w.title, notes: w.notes || null, position: i, exercises: w.exercises.filter((e) => e.name.trim()).sort((a, b) => SECTIONS.findIndex((x) => x[0] === secOf(a)) - SECTIONS.findIndex((x) => x[0] === secOf(b))) }).eq('id', w.id)))
    const bad = error ?? errs.find((r) => r.error)?.error
    setMsg(bad ? bad.message : 'Saved'); if (!bad) { setDirty(false); onChanged?.(); reload() }
    setTimeout(() => setMsg(''), 2500)
  }

  return (
    <div className="card stack">
      <div className="between">
        <input aria-label="Program name" value={p.title} onChange={(e) => upP('title', e.target.value)} style={{ fontFamily: 'var(--serif)', fontSize: 24, border: 0, padding: 0, flex: '1 1 240px', background: 'transparent' }} />
        <div className="row">
          {onAssign && <button className="btn ghost sm" onClick={() => onAssign(p)}>Assign to a client</button>}
          {onDelete && <button className="btn ghost sm" onClick={() => onDelete(p)}><Icon name="trash" size={16} />Delete program</button>}
          <button className="btn sm" disabled={!dirty} onClick={save}>{dirty ? 'Save changes' : 'Saved'}</button>
        </div>
      </div>
      {msg && <div className="notice small">{msg}</div>}
      <div className="row" style={{ flexWrap: 'wrap', gap: 16 }}>
        <div className="chips">{['Gym', 'Home'].map((l) => <button key={l} type="button" className={`chip ${p.location === l ? 'on' : ''}`} onClick={() => upP('location', l)}>{l}</button>)}</div>
        <label className="row small" style={{ gap: 8 }}>Length<input type="number" min={1} max={52} value={p.weeks} onChange={(e) => upP('weeks', e.target.value)} style={{ width: 80 }} />weeks</label>
      </div>
      <label className="field">Program notes <span className="small muted" style={{ fontWeight: 400 }}>Shown to the client at the top of their program: the phase goal, warm up, how to progress.</span>
        <textarea rows={3} value={p.notes ?? ''} onChange={(e) => upP('notes', e.target.value)} placeholder="e.g. Phase 1: build the base. Add a little weight when the last set feels easy." />
      </label>
      <ProgressionEditor p={p} onChange={(v) => upP('progression', v)} />

      <div className="chips" role="tablist" aria-label="Workouts">
        {ws.map((w, i) => <button key={w.id} role="tab" aria-selected={open === i} className={`chip ${open === i ? 'on' : ''}`} onClick={() => setOpen(i)}>{w.title || `Workout ${i + 1}`}</button>)}
        <button className="chip" onClick={addWorkout}>+ Add workout</button>
      </div>

      {ws[open] && (
        <div className="stack" style={{ gap: 12 }}>
          <div className="row">
            <input aria-label="Workout name" value={ws[open].title} onChange={(e) => upW(open, { title: e.target.value })} style={{ fontWeight: 600 }} />
            <button className="iconbtn" aria-label="Remove workout" onClick={() => removeWorkout(open)}><Icon name="trash" size={18} /></button>
          </div>
          <textarea rows={2} aria-label="Workout notes" placeholder="Notes for this workout (optional)" value={ws[open].notes ?? ''} onChange={(e) => upW(open, { notes: e.target.value })} style={{ minHeight: 0 }} />
          <WorkoutBlocks key={ws[open].id} exercises={ws[open].exercises} hasProg={!!p.progression?.length} step={p.progression?.[0]} onChange={(ex) => upW(open, { exercises: ex })} />
        </div>
      )}
    </div>
  )
}

/** Check before deleting a template or a client's copy, and say what stays. */
export function DeleteProgramModal({ program, first, onClose, onDone }: { program: Program; first?: string; onClose: () => void; onDone: () => void }) {
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState('')
  async function go() {
    setBusy(true); setErr('')
    try { await deleteProgram(program); onDone() } catch (x) { setErr((x as Error).message); setBusy(false) }
  }
  return (
    <Modal title={`Delete ${program.title}?`} onClose={onClose}>
      <p style={{ margin: 0 }}>{program.client_id
        ? `It comes off ${first}'s app, along with any workouts on the calendar that aren't done yet. Everything ${first} has already logged stays, and so does your template.`
        : "This deletes the template for good. Clients who already have it keep their own copy, their calendar and everything they've logged."}</p>
      {err && <div className="error">{err}</div>}
      <div className="between"><button className="btn ghost sm" onClick={onClose}>Keep it</button><button className="btn" disabled={busy} onClick={go}>{busy ? 'Deleting…' : 'Delete program'}</button></div>
    </Modal>
  )
}

/** Copy a template to a client and put it on their calendar. */
export function AssignModal({ program, clientId, onClose, onDone }: { program: Program; clientId?: string; onClose: () => void; onDone?: () => void }) {
  const { data } = useLoad(async () => {
    const [clients, { workouts }] = await Promise.all([getClients(), loadProgram(program.id)])
    return { clients, workouts }
  }, [program.id])
  const [who, setWho] = useState(clientId ?? '')
  const [start, setStart] = useState(isoDay())
  const [days, setDays] = useState<number[] | null>(null)
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState('')
  const [done, setDone] = useState(false)
  if (data && !days) setDays(defaultDays(data.workouts.length))

  async function go(e: React.FormEvent) {
    e.preventDefault(); setBusy(true); setErr('')
    try { const copy = await assignProgram(program.id, who, start, days!); callFn('notify', { program_id: copy.id }).catch(() => {}); setDone(true); onDone?.() } catch (x) { setErr((x as Error).message) }
    setBusy(false)
  }
  const name = data?.clients.find((c) => c.id === who)?.full_name.split(' ')[0]
  return (
    <Modal title={`Assign ${program.title}`} onClose={onClose}>
      {!data || !days ? <Loading /> : done ? <>
        <p style={{ margin: 0 }}>Done. {name} has their own copy now, so you can tweak it on their Workouts tab without changing your template.</p>
        <button className="btn" onClick={onClose}>Close</button>
      </> : <form className="stack" onSubmit={go}>
        {!clientId && <label className="field">Client<select required value={who} onChange={(e) => setWho(e.target.value)}><option value="">Choose a client</option>{data.clients.filter((c) => c.status === 'active').map((c) => <option key={c.id} value={c.id}>{c.full_name}</option>)}</select></label>}
        <label className="field">Start date<input type="date" required value={start} onChange={(e) => setStart(e.target.value)} /></label>
        <div className="stack" style={{ gap: 8 }}>
          <div style={{ fontWeight: 600, fontSize: 15 }}>Which day for each workout? <span className="small muted" style={{ fontWeight: 400 }}>They can move days around themselves.</span></div>
          {data.workouts.map((w, i) => (
            <div key={w.id} className="row" style={{ flexWrap: 'wrap', gap: 8 }}>
              <span style={{ flex: '0 0 130px', fontWeight: 500 }}>{w.title}</span>
              <div className="chips">{WEEKDAYS.map((d, j) => <button type="button" key={d} className={`chip ${days[i] === j ? 'on' : ''}`} onClick={() => setDays(days.map((x, k) => (k === i ? j : x)))}>{d}</button>)}</div>
            </div>
          ))}
          {data.workouts.length === 0 && <div className="small muted">This program has no workouts yet.</div>}
        </div>
        <div className="small muted">{program.weeks} weeks · {data.workouts.length * program.weeks} workouts go on the calendar.</div>
        {err && <div className="error">{err}</div>}
        <button className="btn" disabled={busy || !who || data.workouts.length === 0}>{busy ? 'Assigning…' : 'Assign program'}</button>
      </form>}
    </Modal>
  )
}

/** The weekly progression: sets, reps and effort for each week. Exercises that follow it change week by week. */
function ProgressionEditor({ p, onChange }: { p: Program; onChange: (v: WeekStep[] | null) => void }) {
  if (!('progression' in p)) return null
  const prog = p.progression ?? []
  const weeks = Math.max(1, Math.min(52, Number(p.weeks) || 1))
  if (!prog.length) return (
    <div className="soft row" style={{ flexWrap: 'wrap', gap: 12 }}>
      <span style={{ flex: '1 1 260px' }}><b>Weekly progression</b><br /><span className="small muted">Set sets, reps and effort for each week, like 3 × 12 in week 1 up to 4 × 6, then a deload. Main lifts follow it automatically.</span></span>
      <button className="btn ghost sm" onClick={() => onChange(Array.from({ length: weeks }, (_, i) => ({ sets: '3', reps: i < weeks / 2 ? '12' : '10', rpe: String(Math.min(8, 6 + Math.floor((i * 3) / weeks))), note: '' })))}>+ Add weekly progression</button>
    </div>
  )
  const rows = Array.from({ length: weeks }, (_, i) => prog[i] ?? prog[prog.length - 1] ?? {})
  const up = (i: number, k: keyof WeekStep, v: string) => onChange(rows.map((r, j) => (j === i ? { ...r, [k]: v } : r)))
  return (
    <div className="soft stack" style={{ gap: 10 }}>
      <div className="between"><b>Weekly progression</b><button className="btn quiet sm" onClick={() => { if (confirm('Remove the weekly progression? Exercises go back to their own sets and reps.')) onChange(null) }}>Remove</button></div>
      <div className="small muted">Exercises marked “follows the weekly progression” use these numbers. Anything you leave blank keeps the exercise's own.</div>
      <div style={{ display: 'grid', gap: 8, gridTemplateColumns: 'repeat(auto-fill, minmax(150px, 1fr))' }}>
        {rows.map((r, i) => (
          <div key={i} style={{ background: '#fff', borderRadius: 12, padding: 10, border: '1px solid var(--line)' }} className="stack">
            <b className="small" style={{ color: 'var(--berry)' }}>Week {i + 1}</b>
            <div className="row" style={{ gap: 4 }}>
              <input aria-label={`Week ${i + 1} sets`} value={r.sets ?? ''} onChange={(e) => up(i, 'sets', e.target.value)} placeholder="sets" style={{ padding: '6px 8px', minWidth: 0 }} />
              <span className="muted">×</span>
              <input aria-label={`Week ${i + 1} reps`} value={r.reps ?? ''} onChange={(e) => up(i, 'reps', e.target.value)} placeholder="reps" style={{ padding: '6px 8px', minWidth: 0 }} />
            </div>
            <input aria-label={`Week ${i + 1} effort`} value={r.rpe ?? ''} onChange={(e) => up(i, 'rpe', e.target.value)} placeholder="RPE, e.g. 7" style={{ padding: '6px 8px' }} />
            <input aria-label={`Week ${i + 1} note`} value={r.note ?? ''} onChange={(e) => up(i, 'note', e.target.value)} placeholder="Note, e.g. Deload" style={{ padding: '6px 8px' }} />
          </div>
        ))}
      </div>
    </div>
  )
}

type PickFor = { section: Section; mode: 'single' | GroupKind | 'join'; group?: string }

/** A workout laid out as warm-up, main work and finisher, with supersets and circuits as boxes. */
function WorkoutBlocks({ exercises, hasProg, step, onChange }: { exercises: Exercise[]; hasProg: boolean; step?: WeekStep; onChange: (ex: Exercise[]) => void }) {
  const [pick, setPick] = useState<PickFor | null>(null)
  const [edit, setEdit] = useState<number | null>(null)
  const blocks = blocksOf(exercises)

  function add(name: string, lib?: LibEx) {
    if (!pick) return
    const base: Exercise = { name, sets: pick.mode === 'circuit' ? '' : '3', reps: '10', section: pick.section, video: lib?.video_url ?? undefined, notes: lib?.cues ?? undefined, swaps: lib?.swaps?.length ? lib.swaps : undefined, follow: hasProg && pick.section === 'main' && pick.mode !== 'circuit' ? true : undefined }
    const ex = [...exercises]
    if (pick.mode === 'join' && pick.group) {
      const members = ex.map((e, i) => ({ e, i })).filter((x) => x.e.group === pick.group)
      const head = members[0].e
      ex.splice(members[members.length - 1].i + 1, 0, { ...base, sets: head.kind === 'circuit' ? '' : head.sets || '3', group: head.group, kind: head.kind, rounds: head.rounds, groupRest: head.groupRest, follow: head.kind === 'circuit' ? undefined : base.follow })
    } else {
      const grouped = pick.mode === 'superset' || pick.mode === 'circuit'
      const e: Exercise = grouped ? { ...base, group: newGroupId(), kind: pick.mode as GroupKind, rounds: '3', groupRest: pick.mode === 'circuit' ? '60s' : '90s' } : { ...base, rest: pick.section === 'main' ? '90s' : '' }
      let at = ex.length
      for (let i = ex.length - 1; i >= 0; i--) if (secOf(ex[i]) === pick.section) { at = i + 1; break }
      if (at === ex.length) { const order = SECTIONS.map((x) => x[0]); const after = ex.findIndex((x) => order.indexOf(secOf(x)) > order.indexOf(pick.section)); if (after >= 0) at = after }
      ex.splice(at, 0, e)
    }
    onChange(ex); setPick(null)
  }
  const upGroup = (g: string, patch: Partial<Exercise>) => onChange(exercises.map((e) => (e.group === g ? { ...e, ...patch } : e)))
  const ungroup = (g: string) => onChange(exercises.map((e) => (e.group === g ? { ...e, group: undefined, kind: undefined, rounds: undefined, groupRest: undefined, sets: e.sets || '3' } : e)))
  function move(b: Block, d: -1 | 1) {
    // Move a whole block up or down within its section.
    const same = blocks.filter((x) => x.section === b.section)
    const k = same.indexOf(b); const other = same[k + d]
    if (!other) return
    const order = blocks.flatMap((x) => (x === b ? [other] : x === other ? [b] : [x]))
    onChange(order.flatMap((x) => x.items.map((it) => exercises[it.i])))
  }
  function moveIn(b: Block, n: number, d: -1 | 1) {
    const a = b.items[n], c = b.items[n + d]; if (!c) return
    const ex = [...exercises]; ex[a.i] = exercises[c.i]; ex[c.i] = exercises[a.i]; onChange(ex)
  }
  const remove = (i: number) => onChange(exercises.filter((_, j) => j !== i))

  return (
    <div className="stack" style={{ gap: 18 }}>
      {SECTIONS.map(([sec, label]) => {
        const bl = blocks.filter((b) => b.section === sec)
        const n = bl.reduce((a, b) => a + b.items.length, 0)
        return (
          <div key={sec} className="stack" style={{ gap: 8 }}>
            <div className="between" style={{ borderBottom: '1px solid var(--line)', paddingBottom: 6 }}><span style={{ fontFamily: 'var(--serif)', fontSize: 20 }}>{label}</span><span className="small muted">{n ? `${n} exercise${n === 1 ? '' : 's'}` : 'Optional'}</span></div>
            {bl.map((b, bi) => {
              const blockMove = (
                <span className="row" style={{ gap: 0 }}>
                  <button className="iconbtn sm" aria-label="Move up" disabled={bi === 0} onClick={() => move(b, -1)}><Icon name="up" size={16} /></button>
                  <button className="iconbtn sm" aria-label="Move down" disabled={bi === bl.length - 1} onClick={() => move(b, 1)}><Icon name="down" size={16} /></button>
                </span>
              )
              const row = (it: Block['items'][number], n2: number) => {
                const e = it.e
                const tags = [e.timed ? 'timed' : '', ...extrasOf(e, hasProg ? step : null), e.follow && hasProg ? 'follows progression' : '', e.video ? `▶ ${videoHint(e.video)}` : ''].filter(Boolean)
                return (
                  <div key={it.i} className="row" style={{ gap: 8, background: '#fff', border: '1px solid var(--line)', borderRadius: 12, padding: '8px 10px', flexWrap: 'wrap' }}>
                    <span style={{ width: 30, color: 'var(--berry)', fontWeight: 700, fontSize: 13, textAlign: 'center' }}>{it.code}</span>
                    <button onClick={() => setEdit(it.i)} style={{ all: 'unset', cursor: 'pointer', flex: '1 1 220px', minWidth: 0 }}>
                      <b>{e.name || 'Untitled exercise'}</b> <span className="small" style={{ fontWeight: 600, marginLeft: 6 }}>{targetText(e, hasProg ? step : null, b.kind === 'circuit')}</span>
                      <span style={{ display: 'flex', flexWrap: 'wrap', gap: 4, marginTop: 4 }}>{tags.map((t) => <span key={t} className="pill" style={{ fontWeight: 500, fontSize: 12 }}>{t}</span>)}{e.swaps?.length ? <span className="small muted">{e.swaps.length} swap{e.swaps.length === 1 ? '' : 's'}</span> : null}</span>
                    </button>
                    {b.group ? <span className="row" style={{ gap: 0 }}>
                      <button className="iconbtn sm" aria-label="Move up in group" disabled={n2 === 0} onClick={() => moveIn(b, n2, -1)}><Icon name="up" size={16} /></button>
                      <button className="iconbtn sm" aria-label="Move down in group" disabled={n2 === b.items.length - 1} onClick={() => moveIn(b, n2, 1)}><Icon name="down" size={16} /></button>
                    </span> : blockMove}
                    <button className="btn quiet sm" onClick={() => setEdit(it.i)}>Edit</button>
                    <button className="iconbtn sm" aria-label={`Remove ${e.name}`} onClick={() => remove(it.i)}><Icon name="x" size={16} /></button>
                  </div>
                )
              }
              if (!b.group) return row(b.items[0], 0)
              const head = b.items[0].e
              return (
                <div key={b.group} className="stack" style={{ gap: 6, border: `1.5px ${b.kind === 'circuit' ? 'dashed' : 'solid'} var(--pink)`, borderRadius: 14, padding: 10, background: 'var(--blush)' }}>
                  <div className="row" style={{ flexWrap: 'wrap', gap: 8 }}>
                    <b className="small" style={{ letterSpacing: '.1em', textTransform: 'uppercase', color: 'var(--berry)', flex: '0 0 auto' }}>{b.kind === 'circuit' ? 'Circuit' : 'Superset'} {b.letter}</b>
                    <div className="chips">{(['superset', 'circuit'] as GroupKind[]).map((k) => <button key={k} className={`chip ${b.kind === k ? 'on' : ''}`} style={{ padding: '3px 10px', fontSize: 13 }} onClick={() => upGroup(b.group!, { kind: k })}>{k === 'superset' ? 'Superset' : 'Circuit'}</button>)}</div>
                    <label className="row small" style={{ gap: 6 }}>{b.kind === 'circuit' ? 'Rounds' : 'Sets'}<input value={head.rounds ?? ''} onChange={(e) => upGroup(b.group!, { rounds: e.target.value, ...(b.kind === 'superset' ? { sets: e.target.value } : {}) })} style={{ width: 56, padding: '4px 8px' }} /></label>
                    <label className="row small" style={{ gap: 6 }}>Rest {b.kind === 'circuit' ? 'between rounds' : 'after each round'}<input value={head.groupRest ?? ''} placeholder="90s" onChange={(e) => upGroup(b.group!, { groupRest: e.target.value })} style={{ width: 70, padding: '4px 8px' }} /></label>
                    <span style={{ marginLeft: 'auto' }} className="row">{blockMove}<button className="btn quiet sm" onClick={() => ungroup(b.group!)}>Ungroup</button></span>
                  </div>
                  <div className="small muted">{b.kind === 'circuit' ? 'Move through each one, then rest. She ticks off each round.' : `Do ${b.letter}1 then ${b.letter}2 back to back, then rest.`}</div>
                  {b.items.map((it, n2) => row(it, n2))}
                  <button className="btn ghost sm" style={{ alignSelf: 'flex-start' }} onClick={() => setPick({ section: sec, mode: 'join', group: b.group })}>+ Add to this {b.kind === 'circuit' ? 'circuit' : 'superset'}</button>
                </div>
              )
            })}
            <div className="row" style={{ flexWrap: 'wrap', gap: 8 }}>
              <button className="btn ghost sm" onClick={() => setPick({ section: sec, mode: 'single' })}>+ Exercise</button>
              <button className="btn ghost sm" onClick={() => setPick({ section: sec, mode: 'superset' })}>+ Superset</button>
              <button className="btn ghost sm" onClick={() => setPick({ section: sec, mode: 'circuit' })}>+ Circuit</button>
            </div>
          </div>
        )
      })}
      {pick && <LibraryPicker title={pick.mode === 'join' ? 'Add to the group' : pick.mode === 'single' ? `Add to ${SECTIONS.find((x) => x[0] === pick.section)![1]}` : `Start a ${pick.mode}`} onClose={() => setPick(null)} onPick={add} />}
      {edit !== null && exercises[edit] && <ExerciseModal e={exercises[edit]} hasProg={hasProg} inCircuit={exercises[edit].kind === 'circuit' && !!exercises[edit].group} grouped={!!exercises[edit].group} onClose={() => setEdit(null)} onSave={(x) => { onChange(exercises.map((y, j) => (j === edit ? x : y))); setEdit(null) }} />}
    </div>
  )
}

/** Everything about one exercise: target, timing, effort, swaps and video. */
function ExerciseModal({ e, hasProg, inCircuit, grouped, onClose, onSave }: { e: Exercise; hasProg: boolean; inCircuit: boolean; grouped: boolean; onClose: () => void; onSave: (e: Exercise) => void }) {
  const [x, setX] = useState<Exercise>(e)
  const [swap, setSwap] = useState('')
  const [pickSwap, setPickSwap] = useState(false)
  const up = (p: Partial<Exercise>) => setX({ ...x, ...p })
  const addSwap = (name: string) => { const n = name.trim(); if (n && !(x.swaps ?? []).includes(n)) up({ swaps: [...(x.swaps ?? []), n] }); setSwap('') }
  return (
    <Modal title={x.name || 'Exercise'} onClose={onClose}>
      <div className="stack" style={{ gap: 14 }}>
        <label className="field">Exercise<input value={x.name} onChange={(ev) => up({ name: ev.target.value })} /></label>
        <label className="field">Demo video<input placeholder="Paste a YouTube, Instagram or TikTok link" value={x.video ?? ''} onChange={(ev) => up({ video: ev.target.value })} /></label>
        <div className="field">Target<div className="chips">{[['Reps', false], ['Time', true]].map(([l, t]) => <button type="button" key={String(l)} className={`chip ${!!x.timed === t ? 'on' : ''}`} onClick={() => up({ timed: t as boolean })}>{l as string}</button>)}</div></div>
        <div style={{ display: 'grid', gap: 12, gridTemplateColumns: 'repeat(auto-fill, minmax(130px, 1fr))' }}>
          {!inCircuit && !grouped && <label className="field small">Sets<input value={x.sets} onChange={(ev) => up({ sets: ev.target.value })} /></label>}
          <label className="field small">{x.timed ? 'Seconds' : 'Reps'}<input placeholder={x.timed ? 'e.g. 30' : 'e.g. 8-10'} value={x.reps} onChange={(ev) => up({ reps: ev.target.value })} /></label>
          <label className="field small">Each side<button type="button" className={`chip ${x.side ? 'on' : ''}`} style={{ alignSelf: 'flex-start', padding: '9px 14px' }} onClick={() => up({ side: !x.side })}>{x.side ? 'Yes, each side' : 'No'}</button></label>
          <label className="field small">Tempo<input placeholder="e.g. 3-1-1" value={x.tempo ?? ''} onChange={(ev) => up({ tempo: ev.target.value })} /></label>
          <label className="field small">Effort (RPE)<input placeholder="e.g. 7" value={x.rpe ?? ''} onChange={(ev) => up({ rpe: ev.target.value })} /></label>
          {!grouped && <label className="field small">Rest<input placeholder="e.g. 90s" value={x.rest ?? ''} onChange={(ev) => up({ rest: ev.target.value })} /></label>}
          <label className="field small">Suggested weight<input placeholder="e.g. 12 kg" value={x.weight ?? ''} onChange={(ev) => up({ weight: ev.target.value })} /></label>
        </div>
        {grouped && <div className="small muted">Sets and rest are set on the {inCircuit ? 'circuit' : 'superset'} box.</div>}
        <label className="field">Note for her<input placeholder="A cue she sees under the exercise" value={x.notes ?? ''} onChange={(ev) => up({ notes: ev.target.value })} /></label>
        {hasProg && !inCircuit && <label className="row small" style={{ gap: 8 }}><input type="checkbox" checked={!!x.follow} onChange={(ev) => up({ follow: ev.target.checked })} style={{ width: 'auto' }} />Follows the weekly progression (sets, reps and RPE change each week)</label>}
        <div className="field">Swap options she can pick
          <div className="chips" style={{ alignItems: 'center' }}>
            {(x.swaps ?? []).map((s) => <span key={s} className="pill" style={{ gap: 6 }}>{s}<button aria-label={`Remove ${s}`} onClick={() => up({ swaps: (x.swaps ?? []).filter((y) => y !== s) })} style={{ border: 0, background: 'none', cursor: 'pointer', color: 'inherit', padding: 0 }}>×</button></span>)}
          </div>
          <div className="row" style={{ gap: 8 }}><input placeholder="Type a swap, e.g. Glute bridge" value={swap} onChange={(ev) => setSwap(ev.target.value)} onKeyDown={(ev) => { if (ev.key === 'Enter') { ev.preventDefault(); addSwap(swap) } }} /><button type="button" className="btn ghost sm" onClick={() => (swap.trim() ? addSwap(swap) : setPickSwap(true))}>{swap.trim() ? 'Add' : 'From library'}</button></div>
          <span className="small muted" style={{ fontWeight: 400 }}>For no bench, a sore knee or a busy gym. You'll see what she swapped in her log.</span>
        </div>
        <div className="between"><button className="btn ghost sm" onClick={onClose}>Cancel</button><button className="btn" onClick={() => onSave(x)}>Done</button></div>
      </div>
      {pickSwap && <LibraryPicker title="Add a swap option" onClose={() => setPickSwap(false)} onPick={(n) => { addSwap(n); setPickSwap(false) }} />}
    </Modal>
  )
}
