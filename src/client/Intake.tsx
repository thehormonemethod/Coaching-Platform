import { useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { callFn, supabase, upload } from '../lib/supabase'
import { useAuth } from '../lib/auth'
import { useLoad } from '../lib/data'
import type { CheckinForm } from '../lib/types'
import { isoDay } from '../lib/dates'
import { Icon, Loading } from '../components/ui'

/** Intake forms the client still has to fill in. */
export function useIntake() {
  const { profile } = useAuth()
  const ids = profile?.intake_form_ids ?? []
  return useLoad(async () => {
    if (!ids.length) return []
    const [{ data: forms }, { data: done }] = await Promise.all([
      supabase.from('checkin_forms').select('*').in('id', ids),
      supabase.from('checkins').select('form_id').eq('client_id', profile!.id).eq('kind', 'intake'),
    ])
    const doneIds = new Set((done ?? []).map((d) => d.form_id))
    return ids.map((id) => (forms ?? []).find((f) => f.id === id)).filter(Boolean).map((f) => ({ form: f as CheckinForm, done: doneIds.has(f!.id) }))
  }, [ids.join(',')])
}

export function IntakeCard() {
  const { data } = useIntake()
  if (!data?.length || data.every((d) => d.done)) return null
  const count = data.filter((d) => d.done).length
  return (
    <div className="card" style={{ background: 'var(--beige)', borderColor: 'var(--beige)' }}>
      <div className="between"><h2 style={{ fontFamily: 'var(--sans)', fontWeight: 600, fontSize: 17, color: 'var(--plum)' }}>Welcome! Let's get you set up</h2><b className="small">{count}/{data.length}</b></div>
      <div className="stack" style={{ gap: 8, marginTop: 12 }}>
        {data.map(({ form, done }) => done
          ? <div key={form.id} className="row" style={{ background: '#fff', borderRadius: 12, padding: '12px 14px', opacity: .7 }}><Icon name="check" size={18} /><s style={{ flex: 1 }}>{form.title}</s></div>
          : <Link key={form.id} to={`/intake/${form.id}`} className="row" style={{ background: '#fff', borderRadius: 12, padding: '12px 14px', color: 'inherit', textDecoration: 'none' }}><span style={{ width: 20, height: 20, borderRadius: 99, border: '1.5px solid var(--berry)', flex: 'none' }} /><span style={{ flex: 1 }}>{form.title}</span><span className="small muted">{form.questions.length} questions</span></Link>)}
      </div>
    </div>
  )
}

export default function IntakePage() {
  const { profile } = useAuth()
  const p = profile!
  const { id } = useParams()
  const nav = useNavigate()
  const { data: loaded } = useLoad(async () => ({ form: (await supabase.from('checkin_forms').select('*').eq('id', id!).maybeSingle()).data as CheckinForm | null }), [id])
  const [answers, setAnswers] = useState<Record<string, string | number | boolean>>({})
  const [photos, setPhotos] = useState<File[]>([])
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState('')
  if (!loaded) return <Loading />
  if (!loaded.form) return <p>That form isn't available.</p>
  const form: CheckinForm = loaded.form
  const qs = form.questions
  const set = (k: string, v: string | number | boolean) => setAnswers({ ...answers, [k]: v })

  async function submit(e: React.FormEvent) {
    e.preventDefault()
    const missing = qs.find((q) => q.required && q.type !== 'photos' && (answers[q.id] === undefined || answers[q.id] === ''))
    if (missing) { setErr(`Please answer: ${missing.label}`); return }
    setBusy(true); setErr('')
    try {
      const photo_paths = await Promise.all(photos.map((f) => upload('photos', p.id, f)))
      const clean: Record<string, string | number | boolean> = {}
      for (const q of qs) if (answers[q.id] !== undefined && answers[q.id] !== '') clean[q.id] = q.type === 'number' ? Number(answers[q.id]) : answers[q.id]
      const { data: c, error } = await supabase.from('checkins').insert({ client_id: p.id, kind: 'intake', form_id: form.id, form_snapshot: qs, answers: clean, photo_paths }).select().single()
      if (error) throw new Error(error.message)
      const metrics = qs.filter((q) => q.metric && typeof clean[q.id] === 'number').map((q) => ({ client_id: p.id, metric: q.metric, value: clean[q.id], unit: q.unit ?? '', measured_on: isoDay(), checkin_id: c.id }))
      if (metrics.length) await supabase.from('metric_entries').insert(metrics)
      callFn('notify', { new_checkin_id: c.id }).catch(() => {})
      nav('/')
    } catch (e) { setErr((e as Error).message); setBusy(false) }
  }

  return (
    <form className="stack" onSubmit={submit}>
      <div><p className="kicker">Getting to know you</p><h1 style={{ fontSize: 30, marginTop: 6 }}>{form.title}</h1></div>
      {form.intro && <p style={{ margin: 0 }}>{form.intro}</p>}
      {qs.map((q) => (
        <div key={q.id} className="card tight stack" style={{ gap: 8 }}>
          <label htmlFor={`q-${q.id}`} style={{ fontWeight: 600 }}>{q.label}{q.unit ? ` (${q.unit})` : ''}{q.required ? '' : <span className="muted small" style={{ fontWeight: 400 }}> optional</span>}</label>
          {q.type === 'text' && <input id={`q-${q.id}`} value={String(answers[q.id] ?? '')} onChange={(e) => set(q.id, e.target.value)} />}
          {q.type === 'long' && <textarea id={`q-${q.id}`} rows={3} value={String(answers[q.id] ?? '')} onChange={(e) => set(q.id, e.target.value)} />}
          {q.type === 'number' && <input id={`q-${q.id}`} inputMode="decimal" value={String(answers[q.id] ?? '')} onChange={(e) => set(q.id, e.target.value.replace(',', '.'))} />}
          {q.type === 'scale' && <div className="scale" id={`q-${q.id}`} role="group">{[1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map((n) => <button type="button" key={n} className={answers[q.id] === n ? 'on' : ''} aria-pressed={answers[q.id] === n} onClick={() => set(q.id, n)}>{n}</button>)}</div>}
          {q.type === 'yesno' && <div className="row" id={`q-${q.id}`}>{[true, false].map((v) => <button type="button" key={String(v)} className={`btn ${answers[q.id] === v ? '' : 'quiet'}`} onClick={() => set(q.id, v)}>{v ? 'Yes' : 'No'}</button>)}</div>}
          {q.type === 'photos' && <>
            <input id={`q-${q.id}`} type="file" accept="image/*" multiple onChange={(e) => setPhotos([...photos, ...Array.from(e.target.files ?? [])])} />
            {photos.length > 0 && <div className="small">{photos.length} photo{photos.length > 1 ? 's' : ''} ready</div>}
          </>}
        </div>
      ))}
      {err && <div className="error">{err}</div>}
      <button className="btn block" disabled={busy}>{busy ? 'Sending…' : 'Send to Sammie'}</button>
    </form>
  )
}
