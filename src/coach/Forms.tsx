import { useEffect, useState } from 'react'
import { supabase } from '../lib/supabase'
import { useLoad } from '../lib/data'
import type { CheckinForm, Question } from '../lib/types'
import { DEFAULT_QUESTIONS, METRICS, QUESTION_TYPES } from '../lib/defaults'
import { Icon, Loading } from '../components/ui'

export default function Forms() {
  const { data, reload } = useLoad(async () => {
    const { data } = await supabase.from('checkin_forms').select('*').order('created_at')
    return (data ?? []) as CheckinForm[]
  })
  const [selId, setSelId] = useState<string>('')
  const sel = data?.find((f) => f.id === selId) ?? data?.[0]

  async function create() {
    const { data: f } = await supabase.from('checkin_forms').insert({ title: 'New check-in form', questions: DEFAULT_QUESTIONS.slice(0, 4) }).select().single()
    reload(); if (f) setSelId(f.id)
  }
  if (!data) return <Loading />
  return (
    <div className="wrap">
      <div className="between"><h1>Forms</h1><button className="btn" onClick={create}>+ New form</button></div>
      <div style={{ display: 'grid', gap: 24, gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 260px), 1fr))', alignItems: 'start' }}>
        <div className="card tight">
          {data.map((f) => (
            <button key={f.id} className="item" style={f.id === sel?.id ? { background: 'var(--petal)', borderRadius: 16 } : undefined} onClick={() => setSelId(f.id)}>
              <span style={{ flex: 1 }}><b>{f.title}</b><br /><span className="small muted">{f.kind === 'intake' ? 'Intake · ' : ''}{f.questions.length} questions</span></span>
              {f.is_default && <span className="pill">Default</span>}
            </button>
          ))}
        </div>
        {sel && <Editor key={sel.id} form={sel} onSaved={reload} />}
      </div>
    </div>
  )
}

function Editor({ form, onSaved }: { form: CheckinForm; onSaved: () => void }) {
  const [f, setF] = useState(form)
  const [msg, setMsg] = useState('')
  useEffect(() => setMsg(''), [f])
  const setQ = (i: number, q: Partial<Question>) => setF({ ...f, questions: f.questions.map((x, j) => (j === i ? { ...x, ...q } : x)) })
  const move = (i: number, d: number) => { const qs = [...f.questions]; const [q] = qs.splice(i, 1); qs.splice(i + d, 0, q); setF({ ...f, questions: qs }) }
  async function save() {
    if (f.is_default) await supabase.from('checkin_forms').update({ is_default: false }).neq('id', f.id)
    const { error } = await supabase.from('checkin_forms').update({ title: f.title, intro: f.intro, questions: f.questions, is_default: f.is_default, kind: f.kind ?? 'checkin' }).eq('id', f.id)
    setMsg(error ? error.message : 'Saved. Clients see the new questions next time they check in.'); onSaved()
  }
  return (
    <div className="card stack" style={{ gridColumn: 'span 2' }}>
      <label className="field">Form name<input value={f.title} onChange={(e) => setF({ ...f, title: e.target.value })} /></label>
      <label className="field">Intro message (optional)<textarea rows={2} value={f.intro ?? ''} onChange={(e) => setF({ ...f, intro: e.target.value })} placeholder="Shown at the top of the form" /></label>
      <label className="row small"><input type="checkbox" checked={f.kind === 'intake'} onChange={(e) => setF({ ...f, kind: e.target.checked ? 'intake' : 'checkin', is_default: e.target.checked ? false : f.is_default })} />Intake form (filled in once when someone joins, not part of their check-ins)</label>
      {f.kind !== 'intake' && <label className="row small"><input type="checkbox" checked={f.is_default} onChange={(e) => setF({ ...f, is_default: e.target.checked })} />Use this form for new clients</label>}
      <h2>Questions</h2>
      {f.questions.map((q, i) => (
        <div key={q.id} className="soft stack" style={{ gap: 10 }}>
          <div className="row" style={{ flexWrap: 'wrap' }}>
            <input aria-label={`Question ${i + 1}`} style={{ flex: '3 1 240px' }} value={q.label} onChange={(e) => setQ(i, { label: e.target.value })} />
            <select aria-label="Answer type" style={{ flex: '1 1 140px' }} value={q.type} onChange={(e) => setQ(i, { type: e.target.value as Question['type'] })}>
              {QUESTION_TYPES.map((t) => <option key={t.value} value={t.value}>{t.label}</option>)}
            </select>
          </div>
          <div className="row" style={{ flexWrap: 'wrap' }}>
            <label className="row small"><input type="checkbox" checked={!!q.required} onChange={(e) => setQ(i, { required: e.target.checked })} />Required</label>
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
      <div className="row"><button className="btn" onClick={save}>Save form</button><span style={{ color: 'var(--plum)', fontWeight: 600 }}>{msg}</span></div>
    </div>
  )
}
