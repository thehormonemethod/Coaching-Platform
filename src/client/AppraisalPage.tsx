import { useEffect, useRef, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { callFn, supabase } from '../lib/supabase'
import { useAuth } from '../lib/auth'
import { useLoad } from '../lib/data'
import { nice } from '../lib/dates'
import { blocked, viewAs } from '../lib/viewAs'
import { answered, compare, dueAt, headline, isFull, isOpen, partsFor, progress, SCALE, systemsOf, tidy, YES_NO, type Answers, type Appraisal, type Score } from '../lib/appraisal'
import { loadAppraisals } from '../lib/appraisalData'
import { AppraisalBar, LevelPill, NowDot, WasDot } from '../components/AppraisalBar'
import { Empty, Loading } from '../components/ui'

const back = { display: 'inline-flex', alignItems: 'center', minHeight: 44, fontWeight: 600, textDecoration: 'none', alignSelf: 'flex-start' } as const
const longDay = { day: 'numeric', month: 'long' } as const

/** On Home when one is due, until she sends it. */
export function AppraisalCard() {
  const { profile } = useAuth()
  const p = profile!
  const { data } = useLoad(() => loadAppraisals(p.id), [p.id])
  if (!data || !isOpen(p, data.sent[0]?.submitted_at)) return null
  const last = data.sent[0]
  const pr = progress(data.open?.has_period ?? last?.has_period ?? !p.cycle_off, data.open?.answers ?? {})
  return (
    <div className="card tight stack" style={{ gap: 10, padding: 18, background: 'var(--petal)', borderColor: 'var(--petal)' }}>
      <div style={{ fontWeight: 600, fontSize: 17, color: 'var(--plum)' }}>{last ? 'Time to redo your health appraisal' : 'Your health appraisal'}</div>
      <div className="small">{last ? `See how your symptoms have moved since ${nice(last.submitted_at, longDay)}.` : 'This shows where all your symptoms sit right now.'} About {pr.minutes} {pr.minutes === 1 ? 'minute' : 'minutes'}{pr.done ? ' to go' : ''}, and it saves as you go.</div>
      {pr.done > 0 && <div className="hq-track" style={{ background: '#fff' }}><i style={{ width: `${(100 * pr.done) / pr.total}%` }} /></div>}
      <Link to="/appraisal" className="btn">{pr.done ? 'Keep going' : 'Start'}</Link>
    </div>
  )
}

/** On My progress once she has results. */
export function AppraisalProgressCard() {
  const { profile } = useAuth()
  const { data } = useLoad(() => loadAppraisals(profile!.id), [profile!.id])
  if (!data?.sent.length) return null
  return (
    <Link to="/appraisal/results" className="card tight row" style={{ textDecoration: 'none', color: 'inherit' }}>
      <span style={{ flex: 1 }}><b>Health appraisal</b><span className="small muted" style={{ display: 'block' }}>Where your symptoms sit, from {nice(data.sent[0].submitted_at, longDay)}</span></span>
      <span aria-hidden style={{ color: 'var(--berry)', fontSize: 20 }}>›</span>
    </Link>
  )
}

interface Draft { id: string | null; has_period: boolean; answers: Answers }

/** The questionnaire, its thank you page and her results, all under /appraisal. */
export default function AppraisalPage() {
  const { profile } = useAuth()
  const p = profile!
  const { data, error, reload } = useLoad(() => loadAppraisals(p.id), [p.id])
  const sub = useParams()['*'] ?? ''
  useEffect(() => { window.scrollTo(0, 0) }, [sub])
  if (error) return <Empty>Couldn't open your appraisal. <button className="linkbtn" onClick={() => window.location.reload()}>Try again</button></Empty>
  if (!data) return <Loading />
  if (sub === 'results') return <Results sent={data.sent} />
  if (sub === 'done') return <Done sent={data.sent} />
  if (!isOpen(p, data.sent[0]?.submitted_at)) {
    const due = dueAt(p, data.sent[0]?.submitted_at)
    return <>
      <Link to="/" style={back}>‹ Home</Link>
      <h1 style={{ fontSize: 32 }}>Your health <em className="accent">appraisal</em></h1>
      <p style={{ margin: 0 }}>{due ? `Your next one opens on ${nice(due.toISOString(), longDay)}.` : "There isn't one to fill in right now."}</p>
      {data.sent.length > 0 && <Link to="/appraisal/results" className="btn">See my results</Link>}
    </>
  }
  return <Questionnaire sub={sub} open={data.open} last={data.sent[0]} onSent={reload} />
}

function Questionnaire({ sub, open, last, onSent }: { sub: string; open: Appraisal | null; last?: Appraisal; onSent: () => void }) {
  const { profile } = useAuth()
  const p = profile!
  const nav = useNavigate()
  const key = `appraisal-draft-${p.id}`
  // Anything that hadn't reached the database yet is still on her phone, so it goes on top of what was saved.
  const [draft, setDraft] = useState<Draft>(() => {
    const saved: Draft = { id: open?.id ?? null, has_period: open?.has_period ?? last?.has_period ?? !p.cycle_off, answers: open?.answers ?? {} }
    if (viewAs) return saved
    try {
      const kept = JSON.parse(localStorage.getItem(key) || 'null') as Draft & { after?: string | null } | null
      // Left over from one she has since sent from another device
      if (!kept || (kept.after ?? null) !== (last?.id ?? null)) return saved
      return { id: saved.id, has_period: kept.has_period, answers: { ...saved.answers, ...kept.answers } }
    } catch { return saved }
  })
  const [offline, setOffline] = useState(false)
  const [nudge, setNudge] = useState(false)
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState('')
  const latest = useRef(draft)
  const dirty = useRef(false)
  const saving = useRef<Promise<void> | null>(null)
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined)

  /** Saves one at a time, and goes again if she answered more while it was saving. */
  function flush(): Promise<void> {
    clearTimeout(timer.current)
    if (viewAs) return Promise.resolve()
    saving.current ??= (async () => {
      await null // so the finally below always runs after saving.current is set
      try {
        while (dirty.current) {
          dirty.current = false
          const d = latest.current, row = { has_period: d.has_period, answers: d.answers }
          if (!d.id) {
            const { data, error } = await supabase.from('appraisals').insert({ client_id: p.id, ...row }).select('id').single()
            let id = data?.id as string | undefined
            if (error) {
              // Already started on another device: carry on with that one
              const { data: other } = error.code === '23505' ? await supabase.from('appraisals').select('id').eq('client_id', p.id).is('submitted_at', null).maybeSingle() : { data: null }
              if (!other) throw new Error(error.message)
              id = other.id; dirty.current = true
            }
            latest.current = { ...latest.current, id: id! }
          } else {
            const { data, error } = await supabase.from('appraisals').update(row).eq('id', d.id).is('submitted_at', null).select('id')
            if (error) throw new Error(error.message)
            if (!data.length) throw new Error('This one has already been sent.')
          }
        }
        localStorage.removeItem(key); setOffline(false)
      } catch (e) { dirty.current = true; setOffline(true); throw e } finally { saving.current = null }
    })()
    return saving.current
  }
  const here = useRef(true)
  const quietly = () => { flush().catch(() => { if (here.current) timer.current = setTimeout(() => flushRef.current(), 15000) }) }
  const flushRef = useRef(quietly)
  flushRef.current = quietly
  useEffect(() => {
    here.current = true
    if (localStorage.getItem(key) && !viewAs) { dirty.current = true; flushRef.current() }
    const hide = () => flushRef.current()
    document.addEventListener('visibilitychange', hide); window.addEventListener('online', hide)
    return () => { document.removeEventListener('visibilitychange', hide); window.removeEventListener('online', hide); here.current = false; flushRef.current() }
  }, [key])

  function change(next: Partial<Draft>) {
    if (viewAs) return blocked()
    const d = { ...latest.current, ...next }
    latest.current = d; setDraft(d); setNudge(false); setErr('')
    dirty.current = true
    try { localStorage.setItem(key, JSON.stringify({ ...d, after: last?.id ?? null })) } catch { /* private browsing: the database copy is enough */ }
    clearTimeout(timer.current); timer.current = setTimeout(() => flushRef.current(), 900)
  }

  const parts = partsFor(draft.has_period)
  const pr = progress(draft.has_period, draft.answers)
  const firstOpen = parts.findIndex((x) => !isFull(x, draft.answers))
  const width = `${(100 * pr.done) / pr.total}%`

  async function send() {
    if (viewAs) return blocked()
    setBusy(true); setErr('')
    try {
      change({ answers: tidy(latest.current.has_period, latest.current.answers) })
      await flush()
      const { data, error } = await supabase.from('appraisals').update({ submitted_at: new Date().toISOString() }).eq('id', latest.current.id!).is('submitted_at', null).select('id')
      if (error) throw new Error(error.message)
      if (data.length) callFn('notify', { new_appraisal_id: latest.current.id }).catch(() => {})
      nav('/appraisal/done', { replace: true }); onSent()
    } catch { setErr("That didn't send. Your answers are safe, so check your connection and try again."); setBusy(false) }
  }

  const i = parts.findIndex((x) => x.id === sub)
  if (i < 0) return (
    <>
      <Link to="/" style={back}>‹ Home</Link>
      <h1 style={{ fontSize: 32 }}>Your health <em className="accent">appraisal</em></h1>
      <p style={{ margin: 0 }}>Think back over the last four months. Tap how often each thing happens, and do a part at a time if that's easier. Only you and Sammie see it.</p>
      <div className="card tight">
        <h2 style={{ marginBottom: 6 }}>What each answer means</h2>
        {[['Rarely', 'Never, or once a month or less'], ['Sometimes', 'Comes and goes, and you can usually pick why (stress, food, being tired)'], ['Often', '2 to 3 times a week, or enough to bother you'], ['Most days', '4 or more times a week, or every month with your cycle']].map(([a, b]) => (
          <div key={a} className="item" style={{ padding: '10px 0' }}><b style={{ width: 86, flex: 'none' }}>{a}</b><span className="small">{b}</span></div>
        ))}
      </div>
      <div className="card tight">
        <h2>Do you still get a period?</h2>
        <p className="small muted" style={{ margin: '6px 0 10px' }}>This picks the right cycle questions for you.</p>
        <div className="hq-opts two">{[true, false].map((v) => <button key={String(v)} className={'hq-opt' + (draft.has_period === v ? ' on' : '')} aria-pressed={draft.has_period === v} onClick={() => change({ has_period: v })}>{v ? 'Yes' : 'No'}</button>)}</div>
      </div>
      <div className="card tight">
        <div className="between"><h2>Parts</h2><span className="small muted">{pr.done} of {pr.total}</span></div>
        <div className="hq-track" style={{ margin: '12px 0 4px' }}><i style={{ width }} /></div>
        {[...new Set(parts.map((x) => x.system))].map((name) => {
          const g = parts.filter((x) => x.system === name)
          const total = g.reduce((n, x) => n + x.questions.length, 0), done = g.reduce((n, x) => n + answered(x, draft.answers), 0), full = done === total
          return (
            <Link key={name} to={`/appraisal/${(g.find((x) => !isFull(x, draft.answers)) ?? g[0]).id}`} className="item">
              <span className={'hq-tick' + (full ? ' on' : '')} aria-hidden>{full ? '✓' : ''}</span>
              <b style={{ flex: 1, fontWeight: 600 }}>{name}</b><span className="small muted">{full ? 'Done' : done ? `${done} of ${total}` : `${total} questions`}</span><span aria-hidden style={{ color: 'var(--berry)' }}>›</span>
            </Link>
          )
        })}
      </div>
      {firstOpen >= 0 ? <Link to={`/appraisal/${parts[firstOpen].id}`} className="btn block">{pr.done ? 'Keep going' : 'Start'}</Link>
        : <button className="btn block" disabled={busy} onClick={send}>{busy ? 'Sending…' : 'Send to Sammie'}</button>}
      {err && <p className="error" role="alert" style={{ margin: 0 }}>{err}</p>}
    </>
  )

  const part = parts[i]
  const mine = draft.answers[part.id] ?? []
  const left = part.questions.length - answered(part, draft.answers)
  const fill = (fn: (v: Score | null, k: number) => Score | null) => change({ answers: { ...latest.current.answers, [part.id]: part.questions.map((_, k) => fn((latest.current.answers[part.id] ?? [])[k] ?? null, k)) } })
  const ready = firstOpen === -1
  function next() {
    if (viewAs) return nav(i < parts.length - 1 ? `/appraisal/${parts[i + 1].id}` : '/appraisal')
    if (left) return setNudge(true)
    quietly()
    if (ready && i === parts.length - 1) return send()
    nav(i < parts.length - 1 ? `/appraisal/${parts[i + 1].id}` : `/appraisal/${parts[firstOpen].id}`)
  }
  return (
    <>
      <div className="between"><Link to="/appraisal" style={back}>‹ All parts</Link><span className="small muted">Page {i + 1} of {parts.length}</span></div>
      <div className="hq-track" role="progressbar" aria-label="How far through you are" aria-valuemin={0} aria-valuemax={pr.total} aria-valuenow={pr.done}><i style={{ width }} /></div>
      <div><p className="kicker">{part.system}</p><h1 style={{ fontSize: 30, marginTop: 6 }}>{part.name}</h1></div>
      {part.lead && <p style={{ margin: 0 }}>{part.lead}</p>}
      {part.questions.map((q, k) => (
        <div key={k} className="card tight" role="group" aria-label={q.text} style={nudge && mine[k] == null ? { borderColor: 'var(--berry)' } : undefined}>
          <div style={{ fontWeight: 500, lineHeight: 1.4, color: 'var(--plum)', paddingBottom: 10 }}>{q.text}</div>
          <div className={'hq-opts' + (q.yesNo ? ' two' : '')}>{(q.yesNo ? YES_NO : SCALE).map(([label, n]) => <button key={label} className={'hq-opt' + (mine[k] === n ? ' on' : '')} aria-pressed={mine[k] === n} onClick={() => fill((v, j) => (j === k ? n : v))}>{label}</button>)}</div>
        </div>
      ))}
      {left > 0 && <button className="btn ghost block" onClick={() => fill((v) => v ?? 0)}>{left === part.questions.length ? 'None of these are me' : `The rest are ${part.questions.every((q) => q.yesNo) ? 'no' : part.questions.some((q) => q.yesNo) ? 'rarely or no' : 'rarely'}`}</button>}
      <div className="row">
        {i > 0 && <Link to={`/appraisal/${parts[i - 1].id}`} className="btn quiet" style={{ minHeight: 50 }}>Back</Link>}
        <button className="btn block" style={{ flex: 1 }} disabled={busy} onClick={next}>{busy ? 'Sending…' : ready && i === parts.length - 1 ? 'Send to Sammie' : 'Next'}</button>
      </div>
      <p role="status" className={err ? 'error' : 'small muted'} style={{ margin: 0, textAlign: 'center' }}>{err || (nudge ? `${left} ${left === 1 ? 'question' : 'questions'} left on this page` : offline ? "That hasn't saved yet. Your answers are kept on this phone and we'll keep trying." : 'Saved as you go, so you can finish later.')}</p>
    </>
  )
}

function Done({ sent }: { sent: Appraisal[] }) {
  const { profile } = useAuth()
  const due = dueAt(profile!, sent[0]?.submitted_at)
  return (
    <div className="stack" style={{ alignItems: 'center', textAlign: 'center', paddingTop: 90 }}>
      <h1 style={{ fontSize: 36 }}>All <em className="accent">done</em></h1>
      <p style={{ margin: 0, maxWidth: 300 }}>Your results are ready to look at, and Sammie can see them too.{due && due > new Date() ? ` The next one opens on ${nice(due.toISOString(), longDay)}.` : ''}</p>
      <Link to="/appraisal/results" className="btn">See my results</Link>
      <Link to="/" className="small">Back to Home</Link>
    </div>
  )
}

function Results({ sent }: { sent: Appraisal[] }) {
  const [now, before] = sent
  if (!now) return <><Link to="/" style={back}>‹ Home</Link><Empty>Your results show up here once you've sent your first appraisal.</Empty></>
  const rows = compare(now, before)
  const both = rows.filter((r) => r.was != null)
  const high = (k: 'level' | 'wasLevel') => both.filter((r) => r[k] === 2).length
  return (
    <>
      <Link to="/progress" style={back}>‹ My progress</Link>
      <h1 style={{ fontSize: 32 }}>Where your <em className="accent">symptoms sit</em></h1>
      {before && <div style={{ background: 'var(--plum)', color: '#fff', borderRadius: 18, padding: 18 }}>
        <div style={{ fontFamily: 'var(--serif)', fontSize: 26, lineHeight: 1.15 }}>{headline(rows)}</div>
        <div className="small" style={{ color: 'var(--rose)', marginTop: 8 }}>High areas went from {high('wasLevel')} to {high('level')}.</div>
      </div>}
      <div className="small muted row" style={{ gap: 14, flexWrap: 'wrap' }}>
        <span className="hq-key"><NowDot />{nice(now.submitted_at, longDay)}</span>
        {before && <span className="hq-key"><WasDot />{nice(before.submitted_at, longDay)}</span>}
        <span>Further left is better</span>
      </div>
      {systemsOf(rows).map((g) => (
        <div key={g.name} className="card tight">
          <h2>{g.name}</h2>
          {g.rows.map((r) => (
            <div key={r.part.id} style={{ padding: '14px 0', borderTop: '1px solid var(--line)' }}>
              <div className="between" style={{ marginBottom: 12, flexWrap: 'nowrap' }}><span>{r.part.name}</span><LevelPill level={r.level} /></div>
              <AppraisalBar r={r} />
            </div>
          ))}
        </div>
      ))}
    </>
  )
}
