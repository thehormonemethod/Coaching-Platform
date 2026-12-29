import { useEffect, useMemo, useState } from 'react'
import { callFn, supabase, upload } from '../lib/supabase'
import { useAuth } from '../lib/auth'
import { useLoad } from '../lib/data'
import { nice } from '../lib/dates'
import type { Profile, Protocol, ProtocolTemplate, Supplement } from '../lib/types'
import { hasContent } from '../components/ProtocolDoc'
import { BLOCKS, BUILT_IN, blockInfo, cloneBlocks, newBlock, TICKABLE, TIMES, uid, type PBlock, type PCard, type PMeal, type POpt, type PSupp } from '../lib/protocol'
import { Empty, Icon, Loading } from '../components/ui'
import ProtocolViewer from '../components/ProtocolViewer'
import ProtocolDoc from '../components/ProtocolDoc'

interface RecipeLite { id: string; title: string; ingredients: string | null; kcal: number | null }

/** Phases on the left, the selected phase's blocks on the right. Uploaded PDFs still work. */
export default function ProtocolBuilder({ c }: { c: Profile }) {
  const { profile } = useAuth()
  const coachId = profile!.id
  const [sel, setSel] = useState<string | null>(null)
  const [panel, setPanel] = useState<'new' | 'upload' | null>(null)
  const { data, reload } = useLoad(async () => {
    const { data } = await supabase.from('protocols').select('*').eq('client_id', c.id).order('created_at', { ascending: true })
    return (data ?? []) as Protocol[]
  }, [c.id])
  const list = data ?? []
  const newestLive = [...list].reverse().find((p) => p.status === 'live')
  useEffect(() => {
    if (!data) return
    if (!sel || !data.some((p) => p.id === sel)) setSel((newestLive ?? data[data.length - 1])?.id ?? null)
  }, [data]) // eslint-disable-line react-hooks/exhaustive-deps
  const cur = list.find((p) => p.id === sel) ?? null
  const phaseNo = (p: Protocol) => list.indexOf(p) + 1
  const status = (p: Protocol) => p.status === 'draft' ? 'Draft' : p.id === newestLive?.id ? 'Current' : 'Done'

  if (!data) return <Loading />
  return (
    <div className="pb">
      <div className="card tight stack" style={{ gap: 10 }}>
        <h2>Phases</h2>
        {list.length === 0 && <p className="small muted" style={{ margin: 0 }}>No protocols yet. Start one from a template.</p>}
        {list.map((p) => (
          <button key={p.id} className={`pb-phase ${p.id === sel ? 'on' : ''}`} onClick={() => setSel(p.id)}>
            <span className="between" style={{ gap: 6 }}><span className="pb-k">Phase {phaseNo(p)}</span><span className={`pb-pill ${status(p).toLowerCase()}`}>{status(p)}</span></span>
            <b>{p.title}</b>
            <span className="small muted">{p.blocks ? (p.length_label || 'Built here') : 'Uploaded file'}{p.starts_on ? ` · from ${nice(p.starts_on)}` : ''}</span>
          </button>
        ))}
        <button className="btn ghost" onClick={() => setPanel('new')}><Icon name="plus" size={16} />New phase</button>
        <button className="linkbtn small" style={{ alignSelf: 'center' }} onClick={() => setPanel('upload')}>Or upload a PDF instead</button>
      </div>

      {!cur ? <div className="card"><Empty>Pick a phase, or start a new one.</Empty></div>
        : cur.blocks ? <PhaseEditor key={cur.id} p={cur} c={c} coachId={coachId} phase={phaseNo(cur)} status={status(cur)} onChange={reload} onDeleted={() => { setSel(null); reload() }} />
        : <FileProtocol key={cur.id} p={cur} phase={phaseNo(cur)} onDeleted={() => { setSel(null); reload() }} />}

      {panel === 'new' && <NewPhasePanel c={c} current={newestLive ?? null} onClose={(id) => { setPanel(null); if (id) { setSel(id); reload() } }} />}
      {panel === 'upload' && <UploadPanel c={c} onClose={(done) => { setPanel(null); if (done) { setSel(null); reload() } }} />}
    </div>
  )
}

function FileProtocol({ p, phase, onDeleted }: { p: Protocol; phase: number; onDeleted: () => void }) {
  const [open, setOpen] = useState(false)
  const [sure, setSure] = useState(false)
  return (
    <div className="card stack">
      <div><p className="kicker">Phase {phase} · uploaded file</p><h2 style={{ fontFamily: 'var(--serif)', fontSize: 28, marginTop: 4 }}>{p.title}</h2>
        <div className="small muted">Uploaded {nice(p.created_at, { day: 'numeric', month: 'short', year: 'numeric' })}{p.ends_on ? ` · ends ${nice(p.ends_on)}` : ''}</div></div>
      {p.notes && <div className="notice">{p.notes}</div>}
      <div className="row" style={{ flexWrap: 'wrap' }}>
        <button className="btn" onClick={() => setOpen(true)} disabled={!p.file_path}>View file</button>
        {sure ? <><span className="small">Delete this protocol?</span><button className="btn ghost sm" onClick={() => setSure(false)}>No</button><button className="btn sm" onClick={async () => { await supabase.from('protocols').delete().eq('id', p.id); onDeleted() }}>Yes, delete</button></>
          : <button className="btn ghost" onClick={() => setSure(true)}><Icon name="trash" size={16} />Delete</button>}
      </div>
      {open && <ProtocolViewer p={p} onClose={() => setOpen(false)} />}
    </div>
  )
}

function summary(b: PBlock) {
  if (b.pdf && !hasContent({ ...b, pdf: false })) return 'Points her to your PDF'
  if (b.k === 'supps') return (b.supps ?? []).map((s) => s.name).filter(Boolean).join(', ')
  if (b.k === 'meals') return (b.meals ?? []).map((m) => m.o1.title ? `${m.name}: ${m.o1.title}` : m.name).join(' · ')
  if (b.k === 'focus' || b.k === 'why') return (b.cards ?? []).map((x) => x.v || x.t).filter(Boolean).join(' · ')
  return (b.cards ?? []).map((x) => x.t || x.v).filter(Boolean).join(' · ')
}

/** A PDF attached to a built phase, for sections that say "see your PDF". */
function PdfRow({ p, c, onChange, setErr }: { p: Protocol; c: Profile; onChange: () => void; setErr: (s: string) => void }) {
  const [busy, setBusy] = useState(false)
  const [path, setPath] = useState(p.file_path)
  const [view, setView] = useState(false)
  async function pick(file: File | undefined) {
    if (!file) return
    setBusy(true); setErr('')
    try {
      const fp = await upload('protocols', c.id, file)
      const { error } = await supabase.from('protocols').update({ file_path: fp }).eq('id', p.id)
      if (error) throw error
      setPath(fp); onChange()
    } catch (e) { setErr((e as Error).message) }
    setBusy(false)
  }
  async function remove() {
    const { error } = await supabase.from('protocols').update({ file_path: null }).eq('id', p.id)
    if (error) return setErr(error.message)
    setPath(null); onChange()
  }
  return (
    <div className="between" style={{ gap: 10, flexWrap: 'wrap', background: 'var(--paper)', border: '1px solid var(--line)', borderRadius: 16, padding: '10px 14px' }}>
      <span className="small"><b style={{ fontWeight: 600 }}>Your PDF</b> <span className="muted">{path ? 'Attached. She can open it from this phase.' : 'Attach your own meal plan or supplement PDF, then tick "Tell her to see her PDF" in those sections.'}</span></span>
      <span className="row" style={{ gap: 8 }}>
        {path && <button className="btn ghost sm" onClick={() => setView(true)}>View</button>}
        <label className="btn ghost sm" style={{ cursor: 'pointer' }}>{busy ? 'Uploading…' : path ? 'Replace' : 'Attach PDF'}<input type="file" accept="application/pdf,image/*" className="hide" disabled={busy} onChange={(e) => pick(e.target.files?.[0])} /></label>
        {path && <button className="linkbtn small" onClick={remove}>Remove</button>}
      </span>
      {view && path && <ProtocolViewer p={{ ...p, file_path: path }} onClose={() => setView(false)} />}
    </div>
  )
}

function PhaseEditor({ p, c, coachId, phase, status, onChange, onDeleted }: { p: Protocol; c: Profile; coachId: string; phase: number; status: string; onChange: () => void; onDeleted: () => void }) {
  const first = c.full_name.split(' ')[0]
  const [blocks, setBlocks] = useState<PBlock[]>(p.blocks ?? [])
  const [head, setHead] = useState({ title: p.title, length_label: p.length_label ?? '', starts_on: p.starts_on ?? '', ends_on: p.ends_on ?? '' })
  const [edit, setEdit] = useState<number | null>(null)
  const [adding, setAdding] = useState(false)
  const [pdf, setPdf] = useState(false)
  const [sure, setSure] = useState(false)
  const [msg, setMsg] = useState('')
  const [err, setErr] = useState('')

  async function save(patch: Partial<Protocol>) {
    setErr('')
    const { error } = await supabase.from('protocols').update(patch).eq('id', p.id)
    if (error) setErr(error.message)
    return !error
  }
  async function setAndSave(bl: PBlock[]) { setBlocks(bl); await save({ blocks: bl }) }
  const move = (i: number, d: number) => { const j = i + d; if (j < 0 || j >= blocks.length) return; const bl = blocks.slice(); [bl[i], bl[j]] = [bl[j], bl[i]]; setAndSave(bl) }
  async function saveHead() {
    if (!head.title.trim()) { setErr('Give this phase a name'); return }
    await save({ title: head.title.trim(), length_label: head.length_label.trim() || null, starts_on: head.starts_on || null, ends_on: head.ends_on || null })
    onChange()
  }
  async function send() {
    const ok = await save({ status: 'live', blocks })
    if (!ok) return
    callFn('notify', { protocol_client_id: c.id }).catch(() => {})
    setMsg(status === 'Draft' ? `Sent. It's on ${first}'s phone now.` : `Updated on ${first}'s phone.`)
    onChange()
  }
  async function saveTemplate() {
    const { error } = await supabase.from('protocol_templates').insert({ coach_id: coachId, name: head.title.trim() || 'My template', length_label: head.length_label.trim() || null, blocks: cloneBlocks(blocks) })
    setMsg(error ? '' : 'Saved as a template. It shows when you start a new phase.'); if (error) setErr(error.message)
  }
  async function del() { await supabase.from('protocols').delete().eq('id', p.id); onDeleted() }
  const used = blocks.map((b) => b.k)

  return (
    <div className="card stack">
      <div className="between" style={{ alignItems: 'flex-start' }}>
        <div style={{ minWidth: 0 }}>
          <p className="kicker">Phase {phase}{head.length_label ? ` · ${head.length_label}` : ''}</p>
          <h2 style={{ fontFamily: 'var(--serif)', fontSize: 28, marginTop: 4 }}>{head.title}</h2>
          <div className="small muted">{status === 'Draft' ? `Draft. ${first} can't see it yet.` : status === 'Current' ? `Live on ${first}'s phone` : 'Finished phase, kept in her history'}</div>
        </div>
        <div className="row" style={{ flexWrap: 'wrap', gap: 8 }}>
          <button className="btn ghost sm" onClick={() => setPdf(true)}>Preview PDF</button>
          <button className="btn ghost sm" onClick={saveTemplate}>Save as template</button>
          <button className="btn sm" onClick={send}>{status === 'Draft' ? `Send to ${first}'s app` : 'Update her app'}</button>
        </div>
      </div>
      {msg && <div className="notice">{msg}</div>}
      {err && <div className="error">{err}</div>}

      <details className="pb-details">
        <summary>Name, length and dates</summary>
        <div className="pb-head-grid">
          <label className="field small">Name<input value={head.title} onChange={(e) => setHead({ ...head, title: e.target.value })} onBlur={saveHead} /></label>
          <label className="field small">Length<input value={head.length_label} placeholder="e.g. 30 days" onChange={(e) => setHead({ ...head, length_label: e.target.value })} onBlur={saveHead} /></label>
          <label className="field small">Starts<input type="date" value={head.starts_on} onChange={(e) => setHead({ ...head, starts_on: e.target.value })} onBlur={saveHead} /></label>
          <label className="field small">Ends (shows in Ending soon)<input type="date" value={head.ends_on} onChange={(e) => setHead({ ...head, ends_on: e.target.value })} onBlur={saveHead} /></label>
        </div>
      </details>

      <PdfRow p={p} c={c} onChange={onChange} setErr={setErr} />

      <p className="small muted" style={{ margin: 0 }}>These blocks build {first}'s phone view and the PDF. Use the arrows to reorder them.</p>
      <div className="stack" style={{ gap: 10 }}>
        {blocks.length === 0 && <div className="pb-empty">No blocks yet. Add your first one below.</div>}
        {blocks.map((b, i) => (
          <div className="pb-block" key={b.id}>
            <span className="pb-num">{i + 1}</span>
            <span style={{ flex: 1, minWidth: 0 }}><b>{blockInfo(b.k).label}</b><span className="pb-sum">{summary(b) || 'Empty. Tap Edit to fill it in.'}</span></span>
            {b.pdf && <span className="pb-pill">See PDF</span>}
            {(TICKABLE.includes(b.k) || b.k === 'focus' || b.k === 'targets') && <span className="pb-pill today">On her Today list</span>}
            <button className="iconbtn sm" aria-label="Move up" disabled={i === 0} onClick={() => move(i, -1)}><Icon name="up" size={16} /></button>
            <button className="iconbtn sm" aria-label="Move down" disabled={i === blocks.length - 1} onClick={() => move(i, 1)}><Icon name="down" size={16} /></button>
            <button className="btn ghost sm" onClick={() => setEdit(i)}>Edit</button>
            <button className="pb-del" onClick={() => setAndSave(blocks.filter((_, j) => j !== i))}><Icon name="x" size={14} />Remove</button>
          </div>
        ))}
      </div>
      <div style={{ position: 'relative' }}>
        <button className="btn ghost" onClick={() => setAdding(!adding)}><Icon name="plus" size={16} />Add a block</button>
        {adding && (
          <div className="pb-menu">
            {BLOCKS.map((t) => (
              <button key={t.k} onClick={() => { setAdding(false); const bl = [...blocks, newBlock(t.k)]; setAndSave(bl); setEdit(bl.length - 1) }}>
                <b>{t.label}{used.includes(t.k) ? ' (another one)' : ''}</b><span>{t.desc}</span>
              </button>
            ))}
          </div>
        )}
      </div>

      <div className="row" style={{ borderTop: '1px solid var(--line)', paddingTop: 14 }}>
        {sure ? <><span className="small">Delete this whole phase? This can't be undone.</span><button className="btn ghost sm" onClick={() => setSure(false)}>No</button><button className="btn sm" onClick={del}>Yes, delete</button></>
          : <button className="linkbtn small" onClick={() => setSure(true)}>Delete this phase</button>}
      </div>

      {edit !== null && blocks[edit] && <BlockPanel b={blocks[edit]} coachId={coachId} title={`Phase ${phase} · ${head.title}`}
        onClose={async (nb) => { if (nb) { const bl = blocks.slice(); bl[edit] = nb; await setAndSave(bl) } setEdit(null) }} />}
      {pdf && (
        <div className="modal-back" onClick={() => setPdf(false)}>
          <div className="modal" role="dialog" aria-modal="true" aria-label="PDF preview" style={{ width: 'min(860px, 100%)', height: 'min(92vh, 1200px)', padding: 0, gap: 0 }} onClick={(e) => e.stopPropagation()}>
            <div className="between" style={{ padding: '14px 20px', borderBottom: '1px solid var(--rose)' }}>
              <div><b>PDF preview</b><div className="small muted">Made from the blocks, in your brand.</div></div>
              <div className="row"><a className="btn sm" href={`/protocol/${p.id}`} target="_blank" rel="noreferrer">Download PDF</a><button className="iconbtn" aria-label="Close" onClick={() => setPdf(false)}><Icon name="x" /></button></div>
            </div>
            <div style={{ flex: 1, overflowY: 'auto', background: '#E8E3DF', padding: 18 }}>
              <ProtocolDoc p={{ ...p, ...head, blocks, length_label: head.length_label || null }} clientName={c.full_name} phase={phase} />
            </div>
          </div>
        </div>
      )}
    </div>
  )
}

/** Side panel for one block. Works on a copy; Save hands it back. */
function BlockPanel({ b, coachId, title, onClose }: { b: PBlock; coachId: string; title: string; onClose: (b: PBlock | null) => void }) {
  const [d, setD] = useState<PBlock>(() => JSON.parse(JSON.stringify(b)))
  const [toLib, setToLib] = useState(true)
  const [libOpen, setLibOpen] = useState(false)
  const info = blockInfo(b.k)
  const { data: lib } = useLoad(async () => {
    if (b.k !== 'supps') return [] as Supplement[]
    const { data } = await supabase.from('supplements').select('*').order('name'); return (data ?? []) as Supplement[]
  }, [b.k])
  const { data: recipes } = useLoad(async () => {
    if (b.k !== 'meals') return [] as RecipeLite[]
    const { data } = await supabase.from('recipes').select('id, title, ingredients, kcal').order('title'); return (data ?? []) as RecipeLite[]
  }, [b.k])
  useEffect(() => {
    const k = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(null) }
    window.addEventListener('keydown', k); return () => window.removeEventListener('keydown', k)
  }, [onClose])

  const cards = d.cards ?? []
  const setCards = (cs: PCard[]) => setD({ ...d, cards: cs })
  const meals = d.meals ?? []
  const setMeals = (ms: PMeal[]) => setD({ ...d, meals: ms })
  const supps = d.supps ?? []
  const setSupps = (ss: PSupp[]) => setD({ ...d, supps: ss })
  const have = useMemo(() => new Set(supps.map((s) => s.name.trim().toLowerCase())), [supps])

  async function save() {
    if (b.k === 'supps' && toLib) {
      const rows = supps.filter((s) => s.name.trim()).map((s) => ({ coach_id: coachId, name: s.name.trim(), times: s.times, how: s.how || null, link: s.link || null }))
      if (rows.length) await supabase.from('supplements').upsert(rows, { onConflict: 'coach_id,name' })
    }
    onClose(d)
  }
  const pickRecipe = (r: RecipeLite | undefined): POpt => r ? { recipe_id: r.id, title: r.title, ingredients: r.ingredients ?? '', kcal: r.kcal } : { recipe_id: null, title: '', ingredients: '' }

  return (
    <div className="panel-back" onClick={() => onClose(null)}>
      <aside className="panel" role="dialog" aria-modal="true" aria-label={info.label} onClick={(e) => e.stopPropagation()}>
        <div className="between"><div><p className="kicker">{title}</p><h1 style={{ fontSize: 30, marginTop: 6 }}>{info.label}</h1></div><button className="iconbtn" aria-label="Close" onClick={() => onClose(null)}><Icon name="x" /></button></div>
        <div className="panel-body">
          <p className="small muted" style={{ margin: 0 }}>{info.help}</p>
          <label className="row small" style={{ gap: 8, fontWeight: 500 }}><input type="checkbox" checked={!!d.pdf} onChange={(e) => setD({ ...d, pdf: e.target.checked })} />Tell her to see her PDF for this section</label>

          {b.k === 'supps' && <>
            {supps.map((s, i) => (
              <div className="pb-edit" key={i}>
                <div className="row"><input value={s.name} placeholder="Supplement name" style={{ fontWeight: 600 }} onChange={(e) => setSupps(supps.map((x, j) => j === i ? { ...x, name: e.target.value } : x))} /><button className="pb-del" onClick={() => setSupps(supps.filter((_, j) => j !== i))}><Icon name="x" size={14} />Delete</button></div>
                <div className="field small">When<div className="chips">{TIMES.map(([t, l]) => {
                  const on = s.times.includes(t)
                  return <button type="button" key={t} className={`chip ${on ? 'on' : ''}`} aria-pressed={on} onClick={() => setSupps(supps.map((x, j) => j === i ? { ...x, times: on ? x.times.replace(t, '') : x.times + t } : x))}>{l}</button>
                })}</div></div>
                <label className="field small">How to take it and why<textarea rows={2} value={s.how} onChange={(e) => setSupps(supps.map((x, j) => j === i ? { ...x, how: e.target.value } : x))} /></label>
                <label className="field small">Product link<input value={s.link} placeholder="https://" onChange={(e) => setSupps(supps.map((x, j) => j === i ? { ...x, link: e.target.value } : x))} /></label>
              </div>
            ))}
            <div className="row" style={{ flexWrap: 'wrap' }}>
              <button className="btn ghost sm" onClick={() => setLibOpen(!libOpen)}><Icon name="plus" size={16} />Add from my library</button>
              <button className="btn ghost sm" onClick={() => setSupps([...supps, { name: '', times: 'm', how: '', link: '' }])}><Icon name="plus" size={16} />New supplement</button>
            </div>
            {libOpen && (
              <div className="pb-lib">
                {!lib ? <Loading /> : lib.filter((l) => !have.has(l.name.toLowerCase())).length === 0
                  ? <div className="small muted" style={{ padding: 12 }}>{lib.length ? 'All your saved supplements are already added.' : 'Your library is empty. Supplements you add here are saved to it when you press Save.'}</div>
                  : lib.filter((l) => !have.has(l.name.toLowerCase())).map((l) => (
                    <div className="row" key={l.id}>
                      <span style={{ flex: 1 }}><b>{l.name}</b><span className="small muted" style={{ display: 'block' }}>{TIMES.filter(([t]) => l.times.includes(t)).map(([, x]) => x).join(' and ')}</span></span>
                      <button className="btn ghost sm" onClick={() => setSupps([...supps, { name: l.name, times: l.times, how: l.how ?? '', link: l.link ?? '' }])}>Add</button>
                      <button className="iconbtn sm" aria-label={`Remove ${l.name} from library`} onClick={async () => { await supabase.from('supplements').delete().eq('id', l.id); setLibOpen(false); setTimeout(() => setLibOpen(true), 0) }}><Icon name="trash" size={14} /></button>
                    </div>
                  ))}
              </div>
            )}
            <label className="row small"><input type="checkbox" checked={toLib} onChange={(e) => setToLib(e.target.checked)} />Save these to my library too, so the next client gets them</label>
          </>}

          {b.k === 'meals' && <>
            {meals.map((m, i) => (
              <div className="pb-edit" key={i}>
                <div className="row"><span className="pb-num">{i + 1}</span><input value={m.name} style={{ fontWeight: 600 }} onChange={(e) => setMeals(meals.map((x, j) => j === i ? { ...x, name: e.target.value } : x))} /><button className="pb-del" onClick={() => setMeals(meals.filter((_, j) => j !== i))}><Icon name="x" size={14} />Delete</button></div>
                {([['o1', 'Option 1'], ['o2', 'Option 2 (optional)']] as const).map(([k, label]) => {
                  const o = m[k]
                  return (
                    <div key={k} className="stack" style={{ gap: 6 }}>
                      <label className="field small">{label}
                        <select value={o?.recipe_id ?? (o?.title ? '__own' : '')} onChange={(e) => {
                          const v = e.target.value
                          const opt = v === '' ? (k === 'o2' ? null : pickRecipe(undefined)) : v === '__own' ? { recipe_id: null, title: o?.title || 'My option', ingredients: o?.ingredients ?? '' } : pickRecipe(recipes?.find((r) => r.id === v))
                          setMeals(meals.map((x, j) => j === i ? { ...x, [k]: opt ?? (k === 'o1' ? pickRecipe(undefined) : null) } : x))
                        }}>
                          <option value="">{k === 'o2' ? 'No second option' : 'Pick a recipe'}</option>
                          {(recipes ?? []).map((r) => <option key={r.id} value={r.id}>{r.title}</option>)}
                          <option value="__own">Type my own</option>
                        </select>
                      </label>
                      {o && (o.title || o.recipe_id) && <>
                        {!o.recipe_id && <input value={o.title} placeholder="Option name" onChange={(e) => setMeals(meals.map((x, j) => j === i ? { ...x, [k]: { ...o, title: e.target.value } } : x))} />}
                        <textarea rows={3} value={o.ingredients} placeholder="Ingredients and amounts, one per line" onChange={(e) => setMeals(meals.map((x, j) => j === i ? { ...x, [k]: { ...o, ingredients: e.target.value } } : x))} />
                      </>}
                    </div>
                  )
                })}
                <label className="field small">Coach note (optional)<input value={m.note} placeholder="Swaps or adjustments for her" onChange={(e) => setMeals(meals.map((x, j) => j === i ? { ...x, note: e.target.value } : x))} /></label>
              </div>
            ))}
            {meals.length === 0 && <div className="pb-empty">No meals yet.</div>}
            <div className="between">
              <button className="btn ghost sm" onClick={() => setMeals([...meals, { name: `Meal ${meals.length + 1}`, o1: pickRecipe(undefined), o2: null, note: '' }])}><Icon name="plus" size={16} />Add a meal</button>
              {meals.length > 0 && <button className="linkbtn small" onClick={() => setMeals([])}>Delete all meals</button>}
            </div>
            <p className="small muted" style={{ margin: 0 }}>Changing ingredients here only changes them for this client. Edit the recipe in Nutrition to change it for everyone.</p>
          </>}

          {b.k !== 'supps' && b.k !== 'meals' && <>
            {cards.map((x, i) => (
              <div className="pb-edit" key={i}>
                <div className="row" style={{ justifyContent: 'flex-end' }}><button className="pb-del" onClick={() => setCards(cards.filter((_, j) => j !== i))}><Icon name="x" size={14} />{b.k === 'focus' ? 'Delete' : 'Delete card'}</button></div>
                {b.k !== 'focus' && <input value={x.t} placeholder="Title, e.g. Water" style={{ fontWeight: 600 }} onChange={(e) => setCards(cards.map((y, j) => j === i ? { ...y, t: e.target.value } : y))} />}
                <textarea rows={b.k === 'why' ? 4 : 2} value={x.v} placeholder={b.k === 'focus' ? 'e.g. Protein at every meal' : 'What she needs to know'} onChange={(e) => setCards(cards.map((y, j) => j === i ? { ...y, v: e.target.value } : y))} />
              </div>
            ))}
            {cards.length === 0 && <div className="pb-empty">No cards yet. Add your own for this client.</div>}
            <div className="between">
              <button className="btn ghost sm" onClick={() => setCards([...cards, { t: '', v: '' }])}><Icon name="plus" size={16} />{b.k === 'focus' ? 'Add a focus' : 'Add a card'}</button>
              {cards.length > 0 && <button className="linkbtn small" onClick={() => setCards([])}>Delete all cards</button>}
            </div>
          </>}
        </div>
        <div className="panel-foot">
          <button className="btn ghost" onClick={() => onClose(null)}>Cancel</button>
          <button className="btn" onClick={save}>Save block</button>
        </div>
      </aside>
    </div>
  )
}

function NewPhasePanel({ c, current, onClose }: { c: Profile; current: Protocol | null; onClose: (id: string | null) => void }) {
  const first = c.full_name.split(' ')[0]
  const today = new Date().toISOString().slice(0, 10)
  const [pick, setPick] = useState<string>('Foundations')
  const [f, setF] = useState({ title: 'Foundations', length_label: '2 weeks', starts_on: today })
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState('')
  const { data: mine, reload } = useLoad(async () => {
    const { data } = await supabase.from('protocol_templates').select('*').order('created_at', { ascending: false }); return (data ?? []) as ProtocolTemplate[]
  })
  const options: { key: string; name: string; length: string; blocks: () => PBlock[]; own?: ProtocolTemplate }[] = [
    ...BUILT_IN.map((t) => ({ key: t.name, name: t.name, length: t.length, blocks: t.make })),
    ...(mine ?? []).map((t) => ({ key: t.id, name: t.name, length: t.length_label ?? '', blocks: () => cloneBlocks(t.blocks), own: t })),
    ...(current?.blocks ? [{ key: 'copy', name: `Copy ${first}'s current phase`, length: current.length_label ?? '', blocks: () => cloneBlocks(current.blocks!) }] : []),
    { key: 'blank', name: 'Blank', length: '', blocks: () => [] as PBlock[] },
  ]
  const choose = (o: typeof options[number]) => { setPick(o.key); setF({ ...f, title: o.key === 'blank' || o.key === 'copy' ? (o.key === 'copy' ? current!.title : '') : o.name, length_label: o.length }) }
  async function create() {
    const o = options.find((x) => x.key === pick)!
    if (!f.title.trim()) { setErr('Give this phase a name'); return }
    setBusy(true); setErr('')
    const { data, error } = await supabase.from('protocols').insert({ client_id: c.id, title: f.title.trim(), length_label: f.length_label.trim() || null, starts_on: f.starts_on || null, status: 'draft', blocks: o.blocks().map((b) => ({ ...b, id: b.id || uid() })) }).select('id').single()
    setBusy(false)
    if (error) setErr(error.message); else onClose(data.id)
  }
  return (
    <div className="panel-back" onClick={() => onClose(null)}>
      <aside className="panel" role="dialog" aria-modal="true" aria-label="New phase" onClick={(e) => e.stopPropagation()}>
        <div className="between"><div><p className="kicker">New phase for {first}</p><h1 style={{ fontSize: 30, marginTop: 6 }}>Start from a <em className="accent">template</em></h1></div><button className="iconbtn" aria-label="Close" onClick={() => onClose(null)}><Icon name="x" /></button></div>
        <div className="panel-body">
          <p className="small muted" style={{ margin: 0 }}>It starts as a draft, so {first} won't see it until you send it. You can change anything.</p>
          {options.map((o) => (
            <div key={o.key} className={`pb-tpl ${pick === o.key ? 'on' : ''}`}>
              <button onClick={() => choose(o)}>
                <span className="between"><b>{o.name}</b><span className="small muted">{o.length}</span></span>
                <span className="small muted">{o.key === 'blank' ? 'Start empty and add your own blocks' : o.blocks().map((b) => blockInfo(b.k).label).join(' · ') || 'No blocks'}</span>
              </button>
              {o.own && <button className="iconbtn sm" aria-label={`Delete template ${o.name}`} onClick={async () => { await supabase.from('protocol_templates').delete().eq('id', o.own!.id); if (pick === o.key) setPick('Foundations'); reload() }}><Icon name="trash" size={14} /></button>}
            </div>
          ))}
          <label className="field">Name<input value={f.title} placeholder="e.g. Hormone Rebuild" onChange={(e) => setF({ ...f, title: e.target.value })} /></label>
          <div className="pb-head-grid">
            <label className="field small">Length<input value={f.length_label} placeholder="e.g. 30 days" onChange={(e) => setF({ ...f, length_label: e.target.value })} /></label>
            <label className="field small">Starts<input type="date" value={f.starts_on} onChange={(e) => setF({ ...f, starts_on: e.target.value })} /></label>
          </div>
          {err && <div className="error">{err}</div>}
        </div>
        <div className="panel-foot"><button className="btn ghost" onClick={() => onClose(null)}>Cancel</button><button className="btn" disabled={busy} onClick={create}>{busy ? 'Creating…' : 'Create draft'}</button></div>
      </aside>
    </div>
  )
}

function UploadPanel({ c, onClose }: { c: Profile; onClose: (done: boolean) => void }) {
  const [f, setF] = useState<{ title: string; notes: string; ends_on: string; file: File | null }>({ title: '', notes: '', ends_on: '', file: null })
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState('')
  async function save(e: React.FormEvent) {
    e.preventDefault(); setBusy(true); setErr('')
    try {
      const file_path = f.file ? await upload('protocols', c.id, f.file) : null
      const { error } = await supabase.from('protocols').insert({ client_id: c.id, title: f.title, notes: f.notes || null, ends_on: f.ends_on || null, file_path, status: 'live' })
      if (error) throw new Error(error.message)
      callFn('notify', { protocol_client_id: c.id }).catch(() => {})
      onClose(true)
    } catch (e) { setErr((e as Error).message) }
    setBusy(false)
  }
  return (
    <div className="panel-back" onClick={() => onClose(false)}>
      <aside className="panel" role="dialog" aria-modal="true" aria-label="Upload a protocol" onClick={(e) => e.stopPropagation()}>
        <div className="between"><h1 style={{ fontSize: 30 }}>Upload a <em className="accent">protocol</em></h1><button className="iconbtn" aria-label="Close" onClick={() => onClose(false)}><Icon name="x" /></button></div>
        <form className="panel-body" onSubmit={save} id="upload-proto">
          <p className="small muted" style={{ margin: 0 }}>For a PDF you made somewhere else. It goes straight to her phone.</p>
          <label className="field">Title<input required placeholder="e.g. Protocol 4: Cycle sync" value={f.title} onChange={(e) => setF({ ...f, title: e.target.value })} /></label>
          <label className="field">File (PDF or image)<input type="file" accept="application/pdf,image/*" onChange={(e) => setF({ ...f, file: e.target.files?.[0] ?? null })} /></label>
          <label className="field">Ends on (shows in your Ending soon list)<input type="date" value={f.ends_on} onChange={(e) => setF({ ...f, ends_on: e.target.value })} /></label>
          <label className="field">Note for her (optional)<textarea rows={3} value={f.notes} onChange={(e) => setF({ ...f, notes: e.target.value })} /></label>
          {err && <div className="error">{err}</div>}
        </form>
        <div className="panel-foot"><button className="btn ghost" onClick={() => onClose(false)}>Cancel</button><button className="btn" form="upload-proto" disabled={busy}>{busy ? 'Uploading…' : 'Upload protocol'}</button></div>
      </aside>
    </div>
  )
}

