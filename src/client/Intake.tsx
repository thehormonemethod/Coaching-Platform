import { useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { callFn, supabase, upload } from '../lib/supabase'
import { useAuth } from '../lib/auth'
import { useLoad } from '../lib/data'
import type { Answer, CheckinForm } from '../lib/types'
import { isoDay } from '../lib/dates'
import { Icon, Loading } from '../components/ui'
import FormSteps, { isBlank } from '../components/FormSteps'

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
  const [answers, setAnswers] = useState<Record<string, Answer>>({})
  const [photos, setPhotos] = useState<File[]>([])
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState('')
  if (!loaded) return <Loading />
  if (!loaded.form) return <p>That form isn't available.</p>
  const form: CheckinForm = loaded.form
  const qs = form.questions

  async function submit() {
    const missing = qs.find((q) => q.required && q.type !== 'photos' && q.type !== 'section' && isBlank(answers[q.id]))
    if (missing) { setErr(`Please answer: ${missing.label}`); return }
    setBusy(true); setErr('')
    try {
      const photo_paths = await Promise.all(photos.map((f) => upload('photos', p.id, f)))
      const clean: Record<string, Answer> = {}
      for (const q of qs) if (!isBlank(answers[q.id])) clean[q.id] = q.type === 'number' ? Number(answers[q.id]) : answers[q.id]
      const { data: c, error } = await supabase.from('checkins').insert({ client_id: p.id, kind: 'intake', form_id: form.id, form_snapshot: qs, answers: clean, photo_paths }).select().single()
      if (error) throw new Error(error.message)
      const metrics = qs.filter((q) => q.metric && typeof clean[q.id] === 'number').map((q) => ({ client_id: p.id, metric: q.metric, value: clean[q.id], unit: q.unit ?? '', measured_on: isoDay(), checkin_id: c.id }))
      if (metrics.length) await supabase.from('metric_entries').insert(metrics)
      // A last period date in the intake starts her cycle tracker.
      const lp = qs.find((q) => q.type === 'date' && /period/i.test(q.label) && typeof clean[q.id] === 'string')
      if (lp && String(clean[lp.id]) <= isoDay()) await supabase.from('period_starts').upsert({ client_id: p.id, day: clean[lp.id] })
      // Her contraception answer becomes a reminder on her profile for Sammie.
      const bc = clean.contraception
      if (typeof bc === 'string' && bc && bc !== 'None') await supabase.from('profiles').update({ contraception: bc }).eq('id', p.id)
      callFn('notify', { new_checkin_id: c.id }).catch(() => {})
      nav('/')
    } catch (e) { setErr((e as Error).message); setBusy(false) }
  }

  return (
    <FormSteps kicker="Getting to know you" firstTitle={form.title} questions={qs} answers={answers} onAnswer={(k, v) => setAnswers((a) => ({ ...a, [k]: v }))}
      photos={photos} onPhotos={setPhotos} before={form.intro ? <p style={{ margin: 0 }}>{form.intro}</p> : undefined}
      submitLabel="Send to Sammie" busy={busy} error={err} onSubmit={submit} />
  )
}
