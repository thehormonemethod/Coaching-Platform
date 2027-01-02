import { useEffect, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { callFn, supabase, upload } from '../lib/supabase'
import { useAuth } from '../lib/auth'
import { viewAs } from '../lib/viewAs'
import { useLoad } from '../lib/data'
import type { Answer, CheckinForm, Question } from '../lib/types'
import { isoDay, nice } from '../lib/dates'
import { DEFAULT_QUESTIONS } from '../lib/defaults'
import FormSteps, { isBlank, isShown, type FocusStatus } from '../components/FormSteps'
import { Loading } from '../components/ui'
import CheckinAnswers from '../components/CheckinAnswers'
import { checkinStatus } from './useCheckinStatus'
import { reviewedQuietly } from '../lib/reviews'
import { EVERY_LABEL } from '../lib/schedule'
import { Linkify, ReviewAudio } from '../coach/ClientPage'

export default function CheckinPage() {
  const { profile } = useAuth()
  const p = profile!
  const { data, reload } = useLoad(async () => {
    const status = await checkinStatus(p)
    let form: CheckinForm | null = null
    if (p.checkin_form_id) form = (await supabase.from('checkin_forms').select('*').eq('id', p.checkin_form_id).maybeSingle()).data as CheckinForm | null
    if (!form) form = (await supabase.from('checkin_forms').select('*').eq('kind', 'checkin').order('is_default', { ascending: false }).order('created_at').limit(1)).data?.[0] as CheckinForm | null
    // The homework set at the last review, so she can say how it went. One ticked off without a review keeps the homework before it.
    const prev = status.all.find((c) => c.reviewed_at && !reviewedQuietly(c))
    const workouts = (await supabase.from('workout_logs').select('id', { count: 'exact', head: true }).eq('client_id', p.id).gte('done_on', isoDay(new Date(Date.now() - 14 * 86400000)))).count ?? null
    return { status, form, focus: prev?.focus ?? [], workouts }
  })
  const draftKey = `checkin-draft-${p.id}`
  const [answers, setAnswers] = useState<Record<string, Answer>>(() => { try { return JSON.parse(localStorage.getItem(draftKey) || '{}') } catch { return {} } })
  const [focusStatus, setFocusStatus] = useState<Record<string, FocusStatus>>({})
  useEffect(() => { if (!viewAs) localStorage.setItem(draftKey, JSON.stringify(answers)) }, [answers, draftKey])
  const [photos, setPhotos] = useState<File[]>([])
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState('')
  const [again, setAgain] = useState(false)
  const [params] = useSearchParams()
  const [open, setOpen] = useState<string | null>(params.get('c'))
  useEffect(() => {
    const id = params.get('c'); if (!id || !data) return
    setOpen(id); setTimeout(() => document.getElementById(`ci-${id}`)?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 50)
  }, [params, data])

  if (!data) return <Loading />
  // Cycle day comes from the cycle tracker now, so period date questions are skipped.
  const qs: Question[] = (data.form?.questions ?? DEFAULT_QUESTIONS).filter((q) => q.id !== 'cycle' && !(q.type === 'date' && /period/i.test(q.label)))
  const set = (id: string, v: Answer) => setAnswers((a) => ({ ...a, [id]: v }))

  async function submit() {
    const asked = qs.filter((q) => isShown(q, answers))
    const missing = asked.find((q) => q.required && q.type !== 'photos' && q.type !== 'section' && isBlank(answers[q.id]))
    if (missing) { setErr(`Please answer: ${missing.label}`); return }
    setBusy(true); setErr('')
    try {
      const photo_paths = await Promise.all(photos.map((f) => upload('photos', p.id, f)))
      const clean: Record<string, Answer> = {}
      for (const q of asked) if (!isBlank(answers[q.id])) clean[q.id] = q.type === 'number' ? Number(answers[q.id]) : answers[q.id]
      if (!isBlank(answers.focus_note)) clean.focus_note = answers.focus_note
      const { data: c, error } = await supabase.from('checkins').insert({ client_id: p.id, form_id: data!.form?.id ?? null, form_snapshot: qs, answers: clean, photo_paths, focus_followup: focusStatus }).select().single()
      if (error) throw new Error(error.message)
      const metrics = qs.filter((q) => q.metric && typeof clean[q.id] === 'number').map((q) => ({ client_id: p.id, metric: q.metric, value: clean[q.id], unit: q.unit ?? '', measured_on: isoDay(), checkin_id: c.id }))
      if (metrics.length) await supabase.from('metric_entries').insert(metrics)
      callFn('notify', { new_checkin_id: c.id }).catch(() => {})
      setAnswers({}); setFocusStatus({}); localStorage.removeItem(draftKey); setPhotos([]); setAgain(false); reload()
    } catch (e) { setErr((e as Error).message) }
    setBusy(false)
  }

  const st = data.status
  const showForm = st.state === 'open' || st.state === 'late' || again
  const every = p.checkin_every || 1
  return (
    <>
      {showForm ? (
        <FormSteps
          kicker={`${EVERY_LABEL[every] ?? 'Your'} check-in`} firstTitle={every === 1 ? 'Your week' : 'Your fortnight'}
          questions={qs} answers={answers} onAnswer={set} photos={photos} onPhotos={setPhotos}
          focus={again ? [] : data.focus} focusStatus={focusStatus} onFocus={(i, st) => setFocusStatus({ ...focusStatus, [i]: st })}
          extraHints={data.workouts !== null ? { training: `You logged ${data.workouts} workout${data.workouts === 1 ? '' : 's'} in the last two weeks` } : undefined}
          before={<>
            {!again && st.state === 'open' && <div className="soft small">Due by <b>{st.dueLabel}</b>.</div>}
            {!again && st.state === 'late' && <div className="soft small">This one was due {st.lateLabel} at 6pm, so it's late. Send it anyway so Sammie has your update.</div>}
            {data.form?.intro && <p style={{ margin: 0 }}>{data.form.intro}</p>}
          </>}
          submitLabel="Send to Sammie" busy={busy} error={err} onSubmit={submit}
        />
      ) : st.state === 'done' ? (
        <div className="stack" style={{ alignItems: 'center', textAlign: 'center', padding: '32px 0 8px' }}>
          <div style={{ fontFamily: 'var(--serif)', fontSize: 34, color: 'var(--plum)' }}>Check-in <em className="accent">sent</em></div>
          <p style={{ margin: 0, maxWidth: 300 }}>Your check-in is with Sammie. The next one opens <b>{st.opensLabel}</b> and is due by <b>{st.nextLabel}</b>.</p>
          <div className="hand">proud of you 🤎</div>
          <button className="btn ghost sm" onClick={() => setAgain(true)}>Send another one</button>
        </div>
      ) : (
        <div className="stack" style={{ alignItems: 'center', textAlign: 'center', padding: '32px 0 8px' }}>
          <p className="kicker">{EVERY_LABEL[every] ?? 'Your'} check-in</p>
          <div style={{ fontFamily: 'var(--serif)', fontSize: 30, color: 'var(--plum)' }}>Not due <em className="accent">yet</em></div>
          <p style={{ margin: 0, maxWidth: 300 }}>Your next check-in opens <b>{st.opensLabel}</b>. Have it in by <b>{st.nextLabel}</b>.</p>
        </div>
      )}

      {data.status.all.length > 0 && (
        <div className="card tight">
          <h2 style={{ marginBottom: 8 }}>Past check-ins</h2>
          {data.status.all.map((c) => (
            <div key={c.id} id={`ci-${c.id}`} style={{ borderTop: '1px solid var(--rose)', padding: '12px 0' }}>
              <button className="between" style={{ all: 'unset', cursor: 'pointer', display: 'flex', width: '100%', justifyContent: 'space-between' }} onClick={() => setOpen(open === c.id ? null : c.id)} aria-expanded={open === c.id}>
                <b>{nice(c.submitted_at, { weekday: 'short', day: 'numeric', month: 'short' })}</b>
                {reviewedQuietly(c) ? <span className="small muted">Reviewed</span> : c.reviewed_at ? <span className="pill">Review in</span> : <span className="small muted">Waiting for review</span>}
              </button>
              {open === c.id && (
                <div className="stack" style={{ marginTop: 12 }}>
                  {(c.review || c.review_audio_path) && <div className="soft stack" style={{ background: 'var(--petal)', gap: 6 }}><p className="kicker">From Sammie</p>{c.review && <div style={{ whiteSpace: 'pre-wrap' }}><Linkify text={c.review} /></div>}{c.review_audio_path && <ReviewAudio path={c.review_audio_path} />}</div>}
                  <CheckinAnswers c={c} />
                </div>
              )}
            </div>
          ))}
        </div>
      )}
    </>
  )
}
