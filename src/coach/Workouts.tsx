import { useState } from 'react'
import { supabase } from '../lib/supabase'
import { getClients, useLoad } from '../lib/data'
import { isoDay } from '../lib/dates'
import { assignProgram, defaultDays, loadProgram, WEEKDAYS, youtubeId, type Exercise, type Program, type PWorkout } from '../lib/workouts'
import { Empty, Icon, Loading, Modal } from '../components/ui'

/** Workout library: your program templates, and the builder. */
export default function Workouts() {
  const { data, reload } = useLoad(async () => {
    const { data } = await supabase.from('programs').select('*').is('client_id', null).eq('archived', false).order('created_at')
    return (data ?? []) as Program[]
  })
  const [selId, setSelId] = useState('')
  const [assigning, setAssigning] = useState<Program | null>(null)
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
        <div className="row"><button className="btn ghost" onClick={() => create('Home')}>+ Home program</button><button className="btn" onClick={() => create('Gym')}>+ Gym program</button></div>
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
        {sel ? <ProgramEditor key={sel.id} programId={sel.id} onChanged={reload} onAssign={setAssigning} /> : <div className="card"><Empty>Make your first template. You can reuse it for every client and tweak their copy.</Empty></div>}
      </div>
      {assigning && <AssignModal program={assigning} onClose={() => setAssigning(null)} />}
    </div>
  )
}

/** Edit a program (a template, or a client's own copy). */
export function ProgramEditor({ programId, onChanged, onAssign, clientCopy }: { programId: string; onChanged?: () => void; onAssign?: (p: Program) => void; clientCopy?: boolean }) {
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
  const upEx = (i: number, k: number, e: Partial<Exercise>) => upW(i, { exercises: ws[i].exercises.map((x, j) => (j === k ? { ...x, ...e } : x)) })
  const moveEx = (i: number, k: number, d: number) => { const ex = [...ws[i].exercises]; const t = ex[k]; ex[k] = ex[k + d]; ex[k + d] = t; upW(i, { exercises: ex }) }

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
    const { error } = await supabase.from('programs').update({ title: p!.title, location: p!.location, weeks: Number(p!.weeks) || 1, notes: p!.notes || null }).eq('id', p!.id)
    const errs = await Promise.all(ws!.map((w, i) => supabase.from('program_workouts').update({ title: w.title, notes: w.notes || null, position: i, exercises: w.exercises.filter((e) => e.name.trim()) }).eq('id', w.id)))
    const bad = error ?? errs.find((r) => r.error)?.error
    setMsg(bad ? bad.message : 'Saved'); if (!bad) { setDirty(false); onChanged?.(); reload() }
    setTimeout(() => setMsg(''), 2500)
  }
  async function archive() {
    if (!confirm('Archive this template? Clients who already have it keep their copy.')) return
    await supabase.from('programs').update({ archived: true }).eq('id', p!.id); onChanged?.()
  }

  return (
    <div className="card stack">
      <div className="between">
        <input aria-label="Program name" value={p.title} onChange={(e) => upP('title', e.target.value)} style={{ fontFamily: 'var(--serif)', fontSize: 24, border: 0, padding: 0, flex: '1 1 240px', background: 'transparent' }} />
        <div className="row">
          {onAssign && <button className="btn ghost sm" onClick={() => onAssign(p)}>Assign to a client</button>}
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

      <div className="chips" role="tablist" aria-label="Workouts">
        {ws.map((w, i) => <button key={w.id} role="tab" aria-selected={open === i} className={`chip ${open === i ? 'on' : ''}`} onClick={() => setOpen(i)}>{w.title || `Workout ${i + 1}`}</button>)}
        <button className="chip" onClick={addWorkout}>+ Add workout</button>
      </div>

      {ws[open] && (() => {
        const w = ws[open]
        return (
          <div className="stack" style={{ gap: 12 }}>
            <div className="row">
              <input aria-label="Workout name" value={w.title} onChange={(e) => upW(open, { title: e.target.value })} style={{ fontWeight: 600 }} />
              <button className="iconbtn" aria-label="Remove workout" onClick={() => removeWorkout(open)}><Icon name="trash" size={18} /></button>
            </div>
            <textarea rows={2} aria-label="Workout notes" placeholder="Notes for this workout (optional)" value={w.notes ?? ''} onChange={(e) => upW(open, { notes: e.target.value })} style={{ minHeight: 0 }} />
            {w.exercises.map((e, k) => (
              <div key={k} style={{ border: '1px solid var(--line)', borderRadius: 14, padding: 12 }} className="stack">
                <div className="row" style={{ gap: 8 }}>
                  <span style={{ width: 26, height: 26, borderRadius: 99, background: 'var(--petal)', color: 'var(--plum)', display: 'inline-flex', alignItems: 'center', justifyContent: 'center', fontSize: 13, fontWeight: 700, flex: 'none' }}>{k + 1}</span>
                  <input aria-label="Exercise" placeholder="Exercise, e.g. Goblet squat" value={e.name} onChange={(ev) => upEx(open, k, { name: ev.target.value })} style={{ fontWeight: 600 }} />
                  <button className="iconbtn" aria-label="Move up" disabled={k === 0} onClick={() => moveEx(open, k, -1)}><Icon name="up" size={18} /></button>
                  <button className="iconbtn" aria-label="Move down" disabled={k === w.exercises.length - 1} onClick={() => moveEx(open, k, 1)}><Icon name="down" size={18} /></button>
                  <button className="iconbtn" aria-label="Remove exercise" onClick={() => upW(open, { exercises: w.exercises.filter((_, j) => j !== k) })}><Icon name="x" size={18} /></button>
                </div>
                <div className="row" style={{ flexWrap: 'wrap', gap: 8 }}>
                  <label className="field small" style={{ flex: '0 1 80px' }}>Sets<input value={e.sets} onChange={(ev) => upEx(open, k, { sets: ev.target.value })} /></label>
                  <label className="field small" style={{ flex: '0 1 110px' }}>Reps<input placeholder="e.g. 8-10" value={e.reps} onChange={(ev) => upEx(open, k, { reps: ev.target.value })} /></label>
                  <label className="field small" style={{ flex: '0 1 100px' }}>Rest<input placeholder="e.g. 90s" value={e.rest ?? ''} onChange={(ev) => upEx(open, k, { rest: ev.target.value })} /></label>
                  <label className="field small" style={{ flex: '1 1 220px' }}>YouTube demo<input placeholder="Paste a YouTube link" value={e.video ?? ''} onChange={(ev) => upEx(open, k, { video: ev.target.value })} /></label>
                </div>
                {e.video && !youtubeId(e.video) && <div className="small" style={{ color: 'var(--plum)' }}>That doesn't look like a YouTube link, but it will still open as a link.</div>}
                <input aria-label="Exercise notes" placeholder="Coaching cue (optional)" value={e.notes ?? ''} onChange={(ev) => upEx(open, k, { notes: ev.target.value })} />
              </div>
            ))}
            <button className="btn quiet sm" style={{ alignSelf: 'flex-start' }} onClick={() => upW(open, { exercises: [...w.exercises, { name: '', sets: '3', reps: '10' }] })}>+ Add exercise</button>
          </div>
        )
      })()}
      {!clientCopy && <button className="btn ghost sm" style={{ alignSelf: 'flex-start' }} onClick={archive}>Archive template</button>}
    </div>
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
    try { await assignProgram(program.id, who, start, days!); setDone(true); onDone?.() } catch (x) { setErr((x as Error).message) }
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
