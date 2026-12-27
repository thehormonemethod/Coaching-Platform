import { INTAKE_PRESETS } from '../lib/intakeForms'
import { useEffect, useState } from 'react'
import { supabase } from '../lib/supabase'
import { useLoad } from '../lib/data'
import type { CheckinForm, Question } from '../lib/types'
import { CHECKIN_2, DEFAULT_QUESTIONS, METRICS, QUESTION_TYPES, WEIGHIN } from '../lib/defaults'
import { Icon, Loading } from '../components/ui'

export default function Forms() {
  const { data, reload } = useLoad(async () => {
    const { data } = await supabase.from('checkin_forms').select('*').order('created_at')
    return (data ?? []) as CheckinForm[]
  })
  const [selId, setSelId] = useState<string>('')
  const sel = data?.find((f) => f.id === selId) ?? data?.[0]

  async function create(kind: 'blank' | 'checkin2' | 'weighin' = 'blank') {
    const row = kind === 'checkin2' ? { title: 'Check In 2.0', kind: 'checkin', questions: CHECKIN_2 }
      : kind === 'weighin' ? { title: 'Weekly weigh-in', kind: 'weighin', questions: WEIGHIN }
      : { title: 'New check-in form', kind: 'checkin', questions: DEFAULT_QUESTIONS.slice(0, 4) }
    const { data: f } = await supabase.from('checkin_forms').insert(row).select().single()
    reload(); if (f) setSelId(f.id)
  }
  async function addIntake() {
    const rows = INTAKE_PRESETS.filter((p) => !has('intake', p.title)).map((p) => ({ title: p.title, kind: 'intake', questions: p.questions }))
    if (rows.length) await supabase.from('checkin_forms').insert(rows)
    reload()
  }
  // Swaps in the latest questions on the same form, so clients and packages already using it stay on it
  async function updateCheckin(f: CheckinForm) {
    const { error } = await supabase.from('checkin_forms').update({ questions: CHECKIN_2 }).eq('id', f.id)
    if (!error) await reload()
    return error?.message ?? ''
  }
  const has = (k: string, t?: string) => data?.some((f) => (f.kind ?? 'checkin') === k && (!t || f.title === t))
  if (!data) return <Loading />
  return (
    <div className="wrap">
      <div className="between" style={{ flexWrap: 'wrap', gap: 10 }}><h1>Forms</h1>
        <span className="row" style={{ flexWrap: 'wrap' }}>
          {!has('checkin', 'Check In 2.0') && <button className="btn ghost" onClick={() => create('checkin2')}>+ Add Check In 2.0</button>}
          {INTAKE_PRESETS.some((p) => !has('intake', p.title)) && <button className="btn ghost" onClick={addIntake}>+ Add my 3 intake forms</button>}
          {!has('weighin') && <button className="btn ghost" onClick={() => create('weighin')}>+ Add weekly weigh-in</button>}
          <button className="btn" onClick={() => create()}>+ New form</button>
        </span></div>
      <div style={{ display: 'grid', gap: 24, gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 260px), 1fr))', alignItems: 'start' }}>
        <div className="card tight">
          {data.map((f) => (
            <button key={f.id} className="item" style={f.id === sel?.id ? { background: 'var(--petal)', borderRadius: 16 } : undefined} onClick={() => setSelId(f.id)}>
              <span style={{ flex: 1 }}><b>{f.title}</b><br /><span className="small muted">{f.kind === 'intake' ? 'Intake · ' : f.kind === 'weighin' ? 'Weekly weigh-in · ' : ''}{f.questions.filter((q) => q.type !== 'section').length} questions</span></span>
              {f.is_default && <span className="pill">Default</span>}
            </button>
          ))}
        </div>
        {sel && <Editor key={sel.id + (isOldCheckin(sel) ? '-old' : '')} form={sel} onUpdate={isOldCheckin(sel) ? () => updateCheckin(sel) : undefined} onSaved={reload} onDeleted={() => { setSelId(''); reload() }} />}
      </div>
    </div>
  )
}

/** Check In 2.0 as it was before the Dec 2026 rewording. */
const isOldCheckin = (f: CheckinForm) => (f.kind ?? 'checkin') === 'checkin' && f.questions.some((q) => q.id === 'changed_what') && !f.questions.some((q) => q.id === 'feeling')

function UpdateCard({ onUpdate }: { onUpdate: () => Promise<string> }) {
  const [sure, setSure] = useState(false)
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState('')
  async function go() { setBusy(true); const e = await onUpdate(); if (e) { setErr(e); setBusy(false) } }
  return (
    <div className="soft stack" style={{ background: 'var(--petal)', gap: 10 }}>
      <b>Your new check-in questions are ready</b>
      <span className="small">{sure ? 'This replaces every question on this form, including any changes you made to it here. Check-ins already sent stay as they are.' : 'The reworded version, with mood, what\'s coming up, and follow-ups that only show when they\'re needed.'}</span>
      <span className="row">
        {sure ? <><button className="btn sm" disabled={busy} onClick={go}>{busy ? 'Updating…' : 'Yes, update'}</button><button className="btn ghost sm" disabled={busy} onClick={() => setSure(false)}>Cancel</button></>
          : <button className="btn sm" onClick={() => setSure(true)}>Use the new questions</button>}
      </span>
      {err && <div className="error">{err}</div>}
    </div>
  )
}

function Editor({ form, onUpdate, onSaved, onDeleted }: { form: CheckinForm; onUpdate?: () => Promise<string>; onSaved: () => void; onDeleted: () => void }) {
  const [f, setF] = useState(form)
  const [msg, setMsg] = useState('')
  const [sure, setSure] = useState(false)
  async function remove() {
    // Past check-ins keep their own copy of the questions, so nothing a client sent is lost
    const { data: pk } = await supabase.from('packages').select('id, intake_form_ids').contains('intake_form_ids', [f.id])
    for (const p of pk ?? []) await supabase.from('packages').update({ intake_form_ids: (p.intake_form_ids as string[]).filter((x) => x !== f.id) }).eq('id', p.id)
    const { error } = await supabase.from('checkin_forms').delete().eq('id', f.id)
    if (error) { setMsg(error.message); setSure(false) } else onDeleted()
  }
  useEffect(() => setMsg(''), [f])
  const setQ = (i: number, q: Partial<Question>) => setF({ ...f, questions: f.questions.map((x, j) => (j === i ? { ...x, ...q } : x)) })
  const move = (i: number, d: number) => { const qs = [...f.questions]; const [q] = qs.splice(i, 1); qs.splice(i + d, 0, q); setF({ ...f, questions: qs }) }
  async function save() {
    if (f.is_default && f.kind !== 'weighin') await supabase.from('checkin_forms').update({ is_default: false }).neq('id', f.id).neq('kind', 'weighin')
    const { error } = await supabase.from('checkin_forms').update({ title: f.title, intro: f.intro, questions: f.questions, is_default: f.kind === 'checkin' || !f.kind ? f.is_default : false, kind: f.kind ?? 'checkin' }).eq('id', f.id)
    setMsg(error ? error.message : 'Saved. Clients see the new questions next time they check in.'); onSaved()
  }
  return (
    <div className="card stack" style={{ gridColumn: 'span 2' }}>
      {onUpdate && <UpdateCard onUpdate={onUpdate} />}
      <label className="field">Form name<input value={f.title} onChange={(e) => setF({ ...f, title: e.target.value })} /></label>
      <label className="field">Intro message (optional)<textarea rows={2} value={f.intro ?? ''} onChange={(e) => setF({ ...f, intro: e.target.value })} placeholder="Shown at the top of the form" /></label>
      {f.kind === 'weighin' ? <p className="small muted" style={{ margin: 0 }}>Opens every week on the day check-ins open, with its own reminder. Numbers set to track on progress charts save to Progress.</p> : <>
      <label className="row small"><input type="checkbox" checked={f.kind === 'intake'} onChange={(e) => setF({ ...f, kind: e.target.checked ? 'intake' : 'checkin', is_default: e.target.checked ? false : f.is_default })} />Intake form (filled in once when someone joins, not part of their check-ins)</label>
      {f.kind !== 'intake' && <label className="row small"><input type="checkbox" checked={f.is_default} onChange={(e) => setF({ ...f, is_default: e.target.checked })} />Use this form for new clients</label>}
      </>}
      <p className="small muted" style={{ margin: 0 }}>Add a "New page" question to start a new page with its own heading. Clients see one page at a time.</p>
      <h2>Questions</h2>
      {f.questions.map((q, i) => (
        <div key={q.id} className="soft stack" style={{ gap: 10 }}>
          <div className="row" style={{ flexWrap: 'wrap' }}>
            <input aria-label={`Question ${i + 1}`} style={{ flex: '3 1 240px' }} value={q.label} onChange={(e) => setQ(i, { label: e.target.value })} />
            <select aria-label="Answer type" style={{ flex: '1 1 140px' }} value={q.type} onChange={(e) => setQ(i, { type: e.target.value as Question['type'] })}>
              {QUESTION_TYPES.map((t) => <option key={t.value} value={t.value}>{t.label}</option>)}
            </select>
          </div>
          {q.type !== 'section' && <input aria-label="Hint" className="small" value={q.hint ?? ''} onChange={(e) => setQ(i, { hint: e.target.value || undefined })} placeholder="Hint under the question (optional)" />}
          {q.showIf && <span className="small muted">Follow-up: only shows when it's needed, based on her answer to "{f.questions.find((x) => x.id === q.showIf!.id)?.label ?? 'a question you removed'}"</span>}
          {(q.type === 'one' || q.type === 'multi') && (
            <label className="field small">Options, one per line
              <textarea rows={Math.max(3, (q.options?.length ?? 0) + 1)} value={(q.options ?? []).join('\n')} onChange={(e) => setQ(i, { options: e.target.value.split('\n') })} onBlur={() => setQ(i, { options: (q.options ?? []).map((o) => o.trim()).filter(Boolean) })} />
            </label>
          )}
          {q.type === 'rating' && (
            <div className="row" style={{ flexWrap: 'wrap' }}>
              <input aria-label="Label for 1" style={{ flex: '1 1 160px' }} value={q.lo ?? ''} onChange={(e) => setQ(i, { lo: e.target.value || undefined })} placeholder="Label for 1, like Not at all" />
              <input aria-label="Label for 5" style={{ flex: '1 1 160px' }} value={q.hi ?? ''} onChange={(e) => setQ(i, { hi: e.target.value || undefined })} placeholder="Label for 5, like Very" />
            </div>
          )}
          <div className="row" style={{ flexWrap: 'wrap' }}>
            {q.type !== 'section' && <label className="row small"><input type="checkbox" checked={!!q.required} onChange={(e) => setQ(i, { required: e.target.checked })} />Required</label>}
            {q.type === 'number' && (
              <select aria-label="Save to progress as" style={{ width: 'auto' }} value={q.metric ?? ''} onChange={(e) => { const m = METRICS.find((x) => x.key === e.target.value); setQ(i, { metric: m?.key, unit: m?.unit ?? q.unit }) }}>
                <option value="">Don't track on progress charts</option>
                {METRICS.map((m) => <option key={m.key} value={m.key}>Track as {m.label.toLowerCase()} ({m.unit})</option>)}
              </select>
            )}
            <span style={{ marginLeft: 'auto' }} className="row">
              <button className="btn ghost sm" disabled={i === 0} onClick={() => move(i, -1)}>Up</button>
              <button className="btn ghost sm" disabled={i === f.questions.length - 1} onClick={() => move(i, 1)}>Down</button>
              <button className="iconbtn" aria-label="Remove question" onClick={() => setF({ ...f, questions: f.questions.filter((_, j) => j !== i) })}><Icon name="trash" size={18} /></button>
            </span>
          </div>
        </div>
      ))}
      <button className="btn quiet" style={{ alignSelf: 'flex-start' }} onClick={() => setF({ ...f, questions: [...f.questions, { id: 'q' + Date.now(), label: 'New question', type: 'long' }] })}>+ Add question</button>
      <div className="row" style={{ flexWrap: 'wrap' }}><button className="btn" onClick={save}>Save form</button><span style={{ color: 'var(--plum)', fontWeight: 600 }}>{msg}</span>
        <span style={{ marginLeft: 'auto' }} className="row">
          {sure ? <>
            <span className="small">Delete "{f.title}"? Past check-ins stay saved.</span>
            <button className="btn ghost sm" onClick={() => setSure(false)}>Cancel</button>
            <button className="btn sm" style={{ background: 'var(--danger, #9B3B3B)' }} onClick={remove}>Yes, delete</button>
          </> : <button className="btn ghost sm" onClick={() => setSure(true)}><Icon name="trash" size={16} /> Delete form</button>}
        </span>
      </div>
    </div>
  )
}
