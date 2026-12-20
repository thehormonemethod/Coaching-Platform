import { useEffect, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { callFn, supabase, upload } from '../lib/supabase'
import { useAuth } from '../lib/auth'
import { useLoad } from '../lib/data'
import type { CheckinForm, Question } from '../lib/types'
import { isoDay, nice } from '../lib/dates'
import { DEFAULT_QUESTIONS } from '../lib/defaults'
import { Loading } from '../components/ui'
import CheckinAnswers from '../components/CheckinAnswers'
import { checkinStatus } from './useCheckinStatus'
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
    return { status, form }
  })
  const [answers, setAnswers] = useState<Record<string, string | number | boolean>>({})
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
  const qs: Question[] = data.form?.questions ?? DEFAULT_QUESTIONS
  const set = (id: string, v: string | number | boolean) => setAnswers({ ...answers, [id]: v })

  async function submit(e: React.FormEvent) {
    e.preventDefault()
    const missing = qs.find((q) => q.required && q.type !== 'photos' && (answers[q.id] === undefined || answers[q.id] === ''))
    if (missing) { setErr(`Please answer: ${missing.label}`); return }
    setBusy(true); setErr('')
    try {
      const photo_paths = await Promise.all(photos.map((f) => upload('photos', p.id, f)))
      const clean: Record<string, string | number | boolean> = {}
      for (const q of qs) if (answers[q.id] !== undefined && answers[q.id] !== '') clean[q.id] = q.type === 'number' ? Number(answers[q.id]) : answers[q.id]
      const { data: c, error } = await supabase.from('checkins').insert({ client_id: p.id, form_id: data!.form?.id ?? null, form_snapshot: qs, answers: clean, photo_paths }).select().single()
      if (error) throw new Error(error.message)
      const metrics = qs.filter((q) => q.metric && typeof clean[q.id] === 'number').map((q) => ({ client_id: p.id, metric: q.metric, value: clean[q.id], unit: q.unit ?? '', measured_on: isoDay(), checkin_id: c.id }))
      if (metrics.length) await supabase.from('metric_entries').insert(metrics)
      callFn('notify', { new_checkin_id: c.id }).catch(() => {})
      setAnswers({}); setPhotos([]); setAgain(false); reload()
    } catch (e) { setErr((e as Error).message) }
    setBusy(false)
  }

  const st = data.status
  const showForm = st.state === 'open' || st.state === 'late' || again
  const every = p.checkin_every || 1
  const span = every === 1 ? <>How was your <em className="accent">week</em>?</> : <>How have the last {every === 2 ? 'two' : 'four'} <em className="accent">weeks</em> been?</>
  return (
    <>
      {showForm ? (
        <form className="stack" onSubmit={submit}>
          <div><p className="kicker">{EVERY_LABEL[every] ?? 'Your'} check-in</p><h1 style={{ fontSize: 30, marginTop: 6 }}>{span}</h1></div>
          {!again && st.state === 'open' && <div className="soft small">Due by <b>{st.dueLabel}</b>.</div>}
          {!again && st.state === 'late' && <div className="soft small">This one was due {st.lateLabel} at 6pm, so it's late. Send it anyway so Sammie has your update.</div>}
          {data.form?.intro && <p style={{ margin: 0 }}>{data.form.intro}</p>}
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
      ) : st.state === 'done' ? (
        <div className="stack" style={{ alignItems: 'center', textAlign: 'center', padding: '32px 0 8px' }}>
          <div style={{ fontFamily: 'var(--serif)', fontSize: 34, color: 'var(--plum)' }}>Done, <em className="accent">legend</em></div>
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
                {c.reviewed_at ? <span className="pill">Review in</span> : <span className="small muted">Waiting for review</span>}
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
