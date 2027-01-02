import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { callFn, supabase, upload } from '../lib/supabase'
import { useAuth } from '../lib/auth'
import { viewAs } from '../lib/viewAs'
import { useLoad } from '../lib/data'
import type { Answer, CheckinForm, Metric, Question } from '../lib/types'
import { isoDay } from '../lib/dates'
import { WEIGHIN } from '../lib/defaults'
import { Loading } from '../components/ui'
import FormSteps, { isBlank } from '../components/FormSteps'
import { weighinStatus } from './useCheckinStatus'

/** The weekly weigh-in: weight, measurements and photos. Every number saves to Progress. */
export default function WeighinPage() {
  const { profile } = useAuth()
  const p = profile!
  const { data, reload } = useLoad(async () => {
    const [status, form, metrics] = await Promise.all([
      weighinStatus(p),
      supabase.from('checkin_forms').select('*').eq('kind', 'weighin').order('is_default', { ascending: false }).order('created_at').limit(1),
      supabase.from('metric_entries').select('*').eq('client_id', p.id).order('measured_on', { ascending: false }).limit(60),
    ])
    const f = form.data?.[0] as CheckinForm | undefined
    const last: Record<string, Metric> = {}
    for (const m of (metrics.data ?? []) as Metric[]) if (!last[m.metric]) last[m.metric] = m
    return { status, form: f ?? null, last }
  })
  const draftKey = `weighin-draft-${p.id}`
  const [answers, setAnswers] = useState<Record<string, Answer>>(() => { try { return JSON.parse(localStorage.getItem(draftKey) || '{}') } catch { return {} } })
  useEffect(() => { if (!viewAs) localStorage.setItem(draftKey, JSON.stringify(answers)) }, [answers, draftKey])
  const [photos, setPhotos] = useState<File[]>([])
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState('')
  const [again, setAgain] = useState(false)

  if (!data) return <Loading />
  // Forms saved before clients could see their own photos still carry the old wording.
  const qs: Question[] = (data.form?.questions ?? WEIGHIN).map((q) => (q.hint ? { ...q, hint: q.hint.replace('Only Sammie sees these.', 'Only you and Sammie see these.') } : q))
  const hints: Record<string, string> = {}
  for (const q of qs) { const m = q.metric && data.last[q.metric]; if (m) hints[q.id] = `Last time ${m.value} ${m.unit}` }

  async function submit() {
    setBusy(true); setErr('')
    try {
      const photo_paths = await Promise.all(photos.map((f) => upload('photos', p.id, f)))
      const clean: Record<string, Answer> = {}
      for (const q of qs) if (!isBlank(answers[q.id])) clean[q.id] = q.type === 'number' ? Number(answers[q.id]) : answers[q.id]
      const bad = qs.find((q) => q.type === 'number' && clean[q.id] !== undefined && !Number.isFinite(clean[q.id]))
      if (bad) throw new Error(`Please check the number for ${bad.label}`)
      const { data: c, error } = await supabase.from('checkins').insert({ client_id: p.id, kind: 'weighin', form_id: data!.form?.id ?? null, form_snapshot: qs, answers: clean, photo_paths }).select().single()
      if (error) throw new Error(error.message)
      const metrics = qs.filter((q) => q.metric && typeof clean[q.id] === 'number').map((q) => ({ client_id: p.id, metric: q.metric, value: clean[q.id], unit: q.unit ?? '', measured_on: isoDay(), checkin_id: c.id }))
      if (metrics.length) await supabase.from('metric_entries').insert(metrics)
      callFn('notify', { new_weighin_id: c.id }).catch(() => {})
      setAnswers({}); localStorage.removeItem(draftKey); setPhotos([]); setAgain(false); reload()
    } catch (e) { setErr((e as Error).message) }
    setBusy(false)
  }

  if (data.status.state === 'done' && !again) return (
    <div className="stack" style={{ alignItems: 'center', textAlign: 'center', padding: '32px 0 8px' }}>
      <div style={{ fontFamily: 'var(--serif)', fontSize: 34, color: 'var(--plum)' }}>Weigh-in <em className="accent">saved</em></div>
      <p style={{ margin: 0, maxWidth: 300 }}>Your numbers are on your Progress charts. The next weigh-in opens <b>{data.status.nextOpensLabel}</b>.</p>
      <Link to="/progress" className="btn ghost sm">See my progress</Link>
      <button className="btn quiet sm" onClick={() => setAgain(true)}>Redo this week's</button>
    </div>
  )
  return (
    <FormSteps kicker="Weekly weigh-in" firstTitle="Weekly weigh-in" questions={qs} answers={answers} onAnswer={(id, v) => setAnswers((a) => ({ ...a, [id]: v }))}
      photos={photos} onPhotos={setPhotos} extraHints={hints} submitLabel="Save my weigh-in" busy={busy} error={err} onSubmit={submit} />
  )
}
