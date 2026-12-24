import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { supabase } from '../lib/supabase'
import { useLoad } from '../lib/data'
import { youtubeId } from '../lib/workouts'
import { Empty, Icon, Loading, Modal } from '../components/ui'

export interface LibEx { id: string; coach_id: string; name: string; category: string | null; equipment: string | null; cues: string | null; video_url: string | null; swaps: string[]; created_at: string }

export const LIB_CATS = ['Lower', 'Glutes', 'Upper', 'Core', 'Full body', 'Mobility', 'Cardio']

/** Your saved exercises. Empty if the library table isn't set up yet. */
export async function loadLibrary(): Promise<{ list: LibEx[]; ready: boolean }> {
  const { data, error } = await supabase.from('exercise_library').select('*').order('name')
  return { list: (data ?? []) as LibEx[], ready: !error }
}

// A starter set, so the library isn't empty on day one. Videos are added by Sammie.
const STARTERS: [string, string, string, string, string[]][] = [
  ['Goblet squat', 'Lower', 'Dumbbell or kettlebell', 'Elbows inside knees, sit between your heels.', ['Box squat', 'Leg press']],
  ['Box squat', 'Lower', 'Box or bench', 'Sit back to the box, stand tall.', ['Goblet squat']],
  ['Leg press', 'Lower', 'Leg press machine', 'Feet hip width, lower until knees reach 90.', ['Goblet squat']],
  ['Romanian deadlift', 'Lower', 'Dumbbells or barbell', 'Soft knees, push your hips back, flat back.', ['Kettlebell deadlift']],
  ['Kettlebell deadlift', 'Lower', 'Kettlebell', 'Hinge, flat back, stand tall and squeeze.', ['Romanian deadlift']],
  ['Trap bar deadlift', 'Lower', 'Trap bar', 'Brace, push the floor away.', ['Kettlebell deadlift']],
  ['Walking lunge', 'Lower', 'Bodyweight or dumbbells', 'Long step, back knee kisses the floor.', ['Reverse lunge', 'Split squat']],
  ['Reverse lunge', 'Lower', 'Bodyweight or dumbbells', 'Step back, front heel stays down.', ['Split squat']],
  ['Split squat', 'Lower', 'Bodyweight or dumbbells', 'Straight down and up, tall chest.', ['Reverse lunge']],
  ['Bulgarian split squat', 'Lower', 'Bench, dumbbells', 'Front foot far enough to see your toes.', ['Split squat', 'Step up']],
  ['Step up', 'Lower', 'Box or bench', 'Whole foot on the box, drive through the heel.', ['Reverse lunge']],
  ['Leg curl', 'Lower', 'Machine', 'Slow on the way back.', ['Swiss ball hamstring curl']],
  ['Hip thrust', 'Glutes', 'Bench, barbell or dumbbell', 'Chin tucked, ribs down, squeeze at the top.', ['Glute bridge']],
  ['Glute bridge', 'Glutes', 'Bodyweight or dumbbell', 'Push through heels, squeeze at the top.', ['Hip thrust']],
  ['Kettlebell swing', 'Glutes', 'Kettlebell', 'Hips, not arms. Snap and squeeze.', ['Glute bridge']],
  ['Cable kickback', 'Glutes', 'Cable machine', 'Small range, squeeze, no arching.', ['Glute bridge']],
  ['Dumbbell bench press', 'Upper', 'Bench, dumbbells', 'Shoulder blades back and down.', ['Push up', 'Floor press']],
  ['Push up', 'Upper', 'Bodyweight', 'Body in one line. Knees down is fine.', ['Incline push up']],
  ['Incline push up', 'Upper', 'Bench or bench top', 'Hands on a bench, body in one line.', ['Push up']],
  ['Seated cable row', 'Upper', 'Cable machine', 'Lead with your elbows, squeeze for one.', ['Single arm row']],
  ['Single arm row', 'Upper', 'Dumbbell and bench', 'Pull to your hip, no twisting.', ['Seated cable row']],
  ['Lat pulldown', 'Upper', 'Cable machine', 'Pull to your collarbone, chest proud.', ['Band pulldown']],
  ['Shoulder press', 'Upper', 'Dumbbells', 'Ribs down, press up and slightly back.', ['Landmine press']],
  ['Face pull', 'Upper', 'Cable or band', 'Pull to your eyes, thumbs back.', ['Band pull apart']],
  ['Band pull apart', 'Upper', 'Band', 'Arms straight, squeeze shoulder blades.', ['Face pull']],
  ['Bicep curl', 'Upper', 'Dumbbells', 'Elbows still, slow down.', []],
  ['Tricep pushdown', 'Upper', 'Cable machine', 'Elbows pinned to your sides.', ['Bench dip']],
  ['Dead bug', 'Core', 'Bodyweight', 'Low back stays heavy on the floor.', ['Bird dog']],
  ['Bird dog', 'Core', 'Bodyweight', 'Reach long, hips stay level.', ['Dead bug']],
  ['Plank', 'Core', 'Bodyweight', 'Squeeze glutes, push the floor away.', ['Knee plank']],
  ['Side plank', 'Core', 'Bodyweight', 'Hips high, top hip forward.', ['Knee side plank']],
  ['Pallof press', 'Core', 'Cable or band', 'Press out, do not let it twist you.', ['Dead bug']],
  ['Farmer carry', 'Full body', 'Dumbbells or kettlebells', 'Tall, slow steps, shoulders down.', ['Suitcase carry']],
  ['Mountain climber', 'Full body', 'Bodyweight', 'Hips low, knees drive in.', ['Slow mountain climber']],
  ['Wall sit', 'Lower', 'Wall', 'Thighs parallel, back flat on the wall.', ['Bodyweight squat']],
  ['Bodyweight squat', 'Lower', 'Bodyweight', 'Sit between your heels, chest up.', []],
  ["World's greatest stretch", 'Mobility', 'Bodyweight', 'Lunge, elbow to instep, then rotate up.', []],
  ['Cat cow', 'Mobility', 'Bodyweight', 'Slow, move one segment at a time.', []],
  ['Hip 90 90', 'Mobility', 'Bodyweight', 'Tall spine, rotate from the hips.', []],
  ['Inchworm', 'Mobility', 'Bodyweight', 'Walk hands out to a plank and back.', []],
]

export function videoHint(url?: string | null) {
  if (!url) return ''
  if (youtubeId(url)) return 'YouTube'
  if (/instagram\.com/.test(url)) return 'Instagram'
  if (/tiktok\.com/.test(url)) return 'TikTok'
  return 'Video link'
}

/** The library page: every exercise saved once, with its video, cues and swaps. */
export default function ExerciseLibrary() {
  const { data, reload } = useLoad(loadLibrary)
  const [q, setQ] = useState('')
  const [cat, setCat] = useState('All')
  const [edit, setEdit] = useState<Partial<LibEx> | null>(null)
  const [busy, setBusy] = useState(false)
  const shown = useMemo(() => (data?.list ?? []).filter((x) => (cat === 'All' || x.category === cat) && x.name.toLowerCase().includes(q.trim().toLowerCase())), [data, q, cat])
  if (!data) return <Loading />

  async function addStarters() {
    setBusy(true)
    const have = new Set(data!.list.map((x) => x.name.toLowerCase()))
    const rows = STARTERS.filter((r) => !have.has(r[0].toLowerCase())).map((r) => ({ name: r[0], category: r[1], equipment: r[2], cues: r[3], swaps: r[4] }))
    if (rows.length) await supabase.from('exercise_library').insert(rows)
    setBusy(false); reload()
  }

  return (
    <div className="wrap">
      <div className="between">
        <div><Link to="/workouts" className="small" style={{ fontWeight: 600 }}>← Workout programs</Link><h1 style={{ marginTop: 8 }}>Exercise <em className="accent">library</em></h1><p className="muted" style={{ margin: '6px 0 0' }}>Save each exercise once with its video and cues. Every program picks from here.</p></div>
        <div className="row">
          {data.ready && <button className="btn ghost" disabled={busy} onClick={addStarters}>{busy ? 'Adding…' : `+ Add ${data.list.length ? 'missing ' : ''}starter exercises`}</button>}
          <button className="btn" disabled={!data.ready} onClick={() => setEdit({ name: '', category: 'Lower', swaps: [] })}>+ New exercise</button>
        </div>
      </div>
      {!data.ready ? <div className="card"><Empty>The exercise library needs the latest database update. Run the SQL Claude gave you in Supabase, then refresh.</Empty></div> : (
        <div className="card stack">
          <input aria-label="Search exercises" placeholder={`Search ${data.list.length} exercises`} value={q} onChange={(e) => setQ(e.target.value)} />
          <div className="chips">{['All', ...LIB_CATS].map((c) => <button key={c} className={`chip ${cat === c ? 'on' : ''}`} onClick={() => setCat(c)}>{c}</button>)}</div>
          {shown.length === 0 ? <Empty>{data.list.length ? 'Nothing matches that.' : 'Your library is empty. Add the starter exercises, or make your own.'}</Empty> : (
            <div style={{ display: 'grid', gap: 12, gridTemplateColumns: 'repeat(auto-fill, minmax(240px, 1fr))' }}>
              {shown.map((x) => (
                <button key={x.id} onClick={() => setEdit(x)} className="card tight" style={{ textAlign: 'left', cursor: 'pointer', font: 'inherit', color: 'inherit', display: 'flex', flexDirection: 'column', gap: 4 }}>
                  <b>{x.name}</b>
                  <span className="small muted">{[x.category, x.equipment].filter(Boolean).join(' · ')}</span>
                  {x.cues && <span className="small">{x.cues}</span>}
                  {x.swaps?.length > 0 && <span className="small muted">Swaps: {x.swaps.join(', ')}</span>}
                  <span className="small" style={{ color: x.video_url ? 'var(--berry)' : 'var(--muted)', fontWeight: 600 }}>{x.video_url ? `▶ ${videoHint(x.video_url)} demo` : 'No video yet'}</span>
                </button>
              ))}
            </div>
          )}
        </div>
      )}
      {edit && <LibEditor ex={edit} onClose={() => setEdit(null)} onSaved={() => { setEdit(null); reload() }} />}
    </div>
  )
}

/** Add or change one library exercise. */
export function LibEditor({ ex, onClose, onSaved }: { ex: Partial<LibEx>; onClose: () => void; onSaved: (x: LibEx) => void }) {
  const [f, setF] = useState({ name: ex.name ?? '', category: ex.category ?? '', equipment: ex.equipment ?? '', cues: ex.cues ?? '', video_url: ex.video_url ?? '', swaps: (ex.swaps ?? []).join(', ') })
  const [err, setErr] = useState('')
  const set = (k: keyof typeof f, v: string) => setF({ ...f, [k]: v })
  async function save(e: React.FormEvent) {
    e.preventDefault()
    const row = { name: f.name.trim(), category: f.category || null, equipment: f.equipment.trim() || null, cues: f.cues.trim() || null, video_url: f.video_url.trim() || null, swaps: f.swaps.split(',').map((s) => s.trim()).filter(Boolean) }
    const r = ex.id ? await supabase.from('exercise_library').update(row).eq('id', ex.id).select().single() : await supabase.from('exercise_library').insert(row).select().single()
    if (r.error) { setErr(r.error.message); return }
    onSaved(r.data as LibEx)
  }
  async function remove() {
    if (!ex.id || !confirm(`Delete ${ex.name} from your library? Programs that already use it keep it.`)) return
    await supabase.from('exercise_library').delete().eq('id', ex.id); onSaved(ex as LibEx)
  }
  return (
    <Modal title={ex.id ? ex.name ?? 'Exercise' : 'New exercise'} onClose={onClose}>
      <form className="stack" onSubmit={save}>
        <label className="field">Name<input required value={f.name} onChange={(e) => set('name', e.target.value)} placeholder="e.g. Hip thrust" /></label>
        <div className="field">Type<div className="chips">{LIB_CATS.map((c) => <button type="button" key={c} className={`chip ${f.category === c ? 'on' : ''}`} onClick={() => set('category', c)}>{c}</button>)}</div></div>
        <label className="field">Equipment<input value={f.equipment} onChange={(e) => set('equipment', e.target.value)} placeholder="e.g. Bench, barbell or dumbbell" /></label>
        <label className="field">Demo video<input value={f.video_url} onChange={(e) => set('video_url', e.target.value)} placeholder="Paste a YouTube, Instagram or TikTok link" /></label>
        <label className="field">Cues<textarea rows={2} value={f.cues} onChange={(e) => set('cues', e.target.value)} placeholder="The one or two things she needs to remember" /></label>
        <label className="field">Swap options <span className="small muted" style={{ fontWeight: 400 }}>Separate with commas. These come with it whenever you add it to a workout.</span><input value={f.swaps} onChange={(e) => set('swaps', e.target.value)} placeholder="e.g. Glute bridge, Cable kickback" /></label>
        {err && <div className="error">{err}</div>}
        <div className="between">{ex.id ? <button type="button" className="btn ghost sm" onClick={remove}>Delete</button> : <span />}<button className="btn">Save</button></div>
      </form>
    </Modal>
  )
}

/** Pick an exercise from the library, or type a new one. */
export function LibraryPicker({ title, onPick, onClose }: { title: string; onPick: (name: string, lib?: LibEx) => void; onClose: () => void }) {
  const { data, reload } = useLoad(loadLibrary)
  const [q, setQ] = useState('')
  const [cat, setCat] = useState('All')
  const [keep, setKeep] = useState(true)
  const list = (data?.list ?? []).filter((x) => (cat === 'All' || x.category === cat) && x.name.toLowerCase().includes(q.trim().toLowerCase()))
  const exact = (data?.list ?? []).some((x) => x.name.toLowerCase() === q.trim().toLowerCase())

  async function addNew() {
    const name = q.trim(); if (!name) return
    if (keep && data?.ready) {
      const { data: row } = await supabase.from('exercise_library').insert({ name, category: cat === 'All' ? null : cat }).select().single()
      reload(); onPick(name, (row ?? undefined) as LibEx | undefined); return
    }
    onPick(name)
  }
  return (
    <Modal title={title} onClose={onClose}>
      <input autoFocus aria-label="Search exercises" placeholder={data ? `Search ${data.list.length} exercises, or type a new one` : 'Search'} value={q} onChange={(e) => setQ(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); if (list.length === 1) onPick(list[0].name, list[0]); else if (q.trim() && !exact) addNew() } }} />
      <div className="chips">{['All', ...LIB_CATS].map((c) => <button key={c} className={`chip ${cat === c ? 'on' : ''}`} onClick={() => setCat(c)}>{c}</button>)}</div>
      {!data ? <Loading /> : (
        <div style={{ maxHeight: '50vh', overflowY: 'auto' }}>
          {q.trim() && !exact && (
            <div className="soft stack" style={{ gap: 8, marginBottom: 8 }}>
              <button className="btn sm" style={{ alignSelf: 'flex-start' }} onClick={addNew}><Icon name="plus" size={16} />Add “{q.trim()}”</button>
              {data.ready && <label className="row small" style={{ gap: 8 }}><input type="checkbox" checked={keep} onChange={(e) => setKeep(e.target.checked)} style={{ width: 'auto' }} />Save it to my library too</label>}
            </div>
          )}
          {list.map((x) => (
            <button key={x.id} className="item" onClick={() => onPick(x.name, x)}>
              <span style={{ flex: 1, minWidth: 0 }}><b>{x.name}</b><br /><span className="small muted">{[x.category, x.equipment, x.video_url ? '▶ video' : ''].filter(Boolean).join(' · ')}</span></span>
              <span className="pill">Add</span>
            </button>
          ))}
          {list.length === 0 && !q.trim() && <Empty>{data.ready ? 'Your library is empty. Type a name above, or add the starter exercises on the Exercise library page.' : 'Type the exercise name above.'}</Empty>}
        </div>
      )}
    </Modal>
  )
}
