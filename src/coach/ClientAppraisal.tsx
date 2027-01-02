import { useState } from 'react'
import { Link } from 'react-router-dom'
import { callFn, supabase } from '../lib/supabase'
import { useLoad } from '../lib/data'
import { nice } from '../lib/dates'
import type { Profile } from '../lib/types'
import { answerWord, compare, dueAt, headline, isOpen, LEVELS, progress, systemsOf, type Appraisal, type Row } from '../lib/appraisal'
import { loadAppraisals } from '../lib/appraisalData'
import { AppraisalBar, LevelPill, NowDot, WasDot } from '../components/AppraisalBar'
import { Empty, Loading } from '../components/ui'

const day = (iso: string | null | undefined) => nice(iso, { day: 'numeric', month: 'short', year: 'numeric' })
const FILTERS = ['All', 'High', 'Moderate', 'Got worse'] as const

/** Answers that matter whatever the score is, like chest pain or unusual bleeding. */
function flagsIn(now: Appraisal, rows: Row[], before?: Appraisal | null) {
  return rows.flatMap(({ part }) => part.questions.flatMap((q, i) => {
    const v = now.answers[part.id]?.[i] ?? 0, w = before?.answers[part.id]?.[i]
    return q.flag && Math.max(v, w ?? 0) >= 4 ? [{ text: q.text, area: part.coach, now: answerWord(q, v), was: w == null ? '' : answerWord(q, w).toLowerCase() }] : []
  }))
}

export default function ClientAppraisal({ c, onSaved }: { c: Profile; onSaved: () => void }) {
  const first = c.full_name.split(' ')[0]
  const { data, error } = useLoad(() => loadAppraisals(c.id), [c.id])
  const [filter, setFilter] = useState<(typeof FILTERS)[number]>('All')
  const [openPart, setOpenPart] = useState('')
  const [against, setAgainst] = useState('')
  const [msg, setMsg] = useState('')
  const [busy, setBusy] = useState(false)

  async function change(next: { appraisal_from?: string | null; appraisal_every?: number }, said: string, tell = false) {
    setBusy(true); setMsg('')
    const { error } = await supabase.from('profiles').update(next).eq('id', c.id)
    setBusy(false)
    if (error) return setMsg(error.message)
    if (tell) callFn('notify', { appraisal_client_id: c.id }).catch(() => {})
    setMsg(said); onSaved()
  }

  if (error) return <div className="card"><Empty>Couldn't load appraisals: {error}</Empty></div>
  if (!data) return <Loading />
  const now = data.sent[0] as Appraisal | undefined
  const before = data.sent.slice(1).find((a) => a.id === against) ?? data.sent[1] ?? null
  const due = dueAt(c, now?.submitted_at)
  const open = isOpen(c, now?.submitted_at)
  const every = c.appraisal_every ?? 8
  const pr = data.open && open ? progress(data.open.has_period, data.open.answers) : null
  const state = !due ? 'Not switched on for her yet'
    : open ? (pr?.done ? `She's part way through: ${pr.done} of ${pr.total} answered` : `On her Home screen now, not started`)
    : `Next one opens ${day(due.toISOString())}`

  const rows = now ? compare(now, before) : []
  const shown = rows.filter((r) => filter === 'All' || (filter === 'High' && r.level === 2) || (filter === 'Moderate' && r.level === 1) || (filter === 'Got worse' && (r.change ?? 0) > 0))
  const count = (k: 'level' | 'wasLevel', v: number) => rows.filter((r) => r[k] === v).length
  const movers = rows.filter((r) => r.change).sort((a, b) => Math.abs(b.change!) - Math.abs(a.change!)).slice(0, 5)
  const flags = now ? flagsIn(now, rows, before) : []
  const cell = (r: Row) => r.change == null ? '' : r.change < 0 ? `−${-r.change} better` : r.change > 0 ? `+${r.change} worse` : 'Same'
  const ink = (n: number | null) => (!n ? 'var(--muted)' : n > 0 ? '#9A5B3C' : 'var(--berry)')

  return (
    <div className="stack" style={{ gap: 20 }}>
      <div className="between" style={{ alignItems: 'flex-end' }}>
        <div><h2>Health appraisal</h2><div className="small muted" style={{ marginTop: 4 }}>{state}</div></div>
        <div className="row" style={{ gap: 6, flexWrap: 'wrap' }}>
          <span className="small muted">Redo every</span>
          {[6, 8, 12].map((n) => <button key={n} className={'chip' + (due && every === n ? ' on' : '')} aria-pressed={Boolean(due) && every === n} disabled={busy || !due} onClick={() => change({ appraisal_every: n }, `${first} will redo it every ${n} weeks.`)}>{n} weeks</button>)}
          {!open && <button className="btn ghost sm" disabled={busy} onClick={() => change({ appraisal_from: new Date().toISOString() }, `It's on ${first}'s Home screen now, and she's been told.`, true)}>Send one now</button>}
          {due && <button className="linkbtn small" disabled={busy} onClick={() => change({ appraisal_from: null }, `Turned off. ${first} won't be asked again until you send one.`)}>Turn off</button>}
        </div>
      </div>
      {msg && <div className="notice small" role="status">{msg}</div>}

      {!now ? <div className="card"><Empty>{open ? `${first}'s results show up here as soon as she sends her first one.` : `Press Send one now and it goes on ${first}'s Home screen. After that she gets it every ${every} weeks.`}</Empty></div> : <>
        <div className="grid" style={{ gap: 16, gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 300px), 1fr))', alignItems: 'stretch' }}>
          <div className="card" style={{ background: 'var(--plum)', color: '#fff', display: 'flex', flexDirection: 'column', justifyContent: 'space-between', gap: 18 }}>
            <div style={{ fontFamily: 'var(--serif)', fontSize: 30, lineHeight: 1.15 }}>{headline(rows)}</div>
            <div>{([[before, 'wasLevel'], [now, 'level']] as const).map(([a, k]) => a && (
              <div key={k} style={{ marginTop: 12 }}>
                <div className="between" style={{ fontSize: 13, color: 'var(--rose)' }}><span>{day(a.submitted_at)}</span><span>{[2, 1, 0].map((v) => `${count(k, v)} ${LEVELS[v].toLowerCase()}`).join(', ')}</span></div>
                <div className="hq-count" aria-hidden><i style={{ width: `${(100 * count(k, 2)) / rows.length}%` }} /><i style={{ width: `${(100 * count(k, 1)) / rows.length}%` }} /></div>
              </div>
            ))}</div>
          </div>
          <div className="card">
            <h2 style={{ marginBottom: 6 }}>{before ? 'Biggest changes' : 'Highest right now'}</h2>
            {(before ? movers : top(rows, 5)).map((r) => (
              <button key={r.part.id} className="item" style={{ padding: '10px 0' }} onClick={() => { setFilter('All'); setOpenPart(r.part.id); setTimeout(() => document.getElementById(`hq-${r.part.id}`)?.scrollIntoView({ behavior: 'smooth', block: 'center' }), 50) }}>
                <span style={{ flex: 1 }}>{r.part.coach}</span>
                {before ? <span style={{ whiteSpace: 'nowrap' }}><span className="muted">{r.was} to </span><b>{r.now}</b> <span style={{ fontSize: 13, fontWeight: 600, marginLeft: 6, color: ink(r.change) }}>{r.change! > 0 ? 'worse' : 'better'}</span></span> : <LevelPill level={r.level} />}
              </button>
            ))}
            {before && !movers.length && <p className="small muted" style={{ margin: 0 }}>Nothing moved this time.</p>}
          </div>
          <div className="card">
            <h2 style={{ marginBottom: 6 }}>Worth a closer look</h2>
            {flags.map((f) => <div key={f.area + f.text} style={{ padding: '12px 0', borderBottom: '1px solid var(--line)' }}><div style={{ lineHeight: 1.45 }}>{f.text}</div><div className="small muted" style={{ marginTop: 4 }}>{f.area} · <b style={{ color: 'var(--plum)' }}>{f.now}</b>{f.was && `, was ${f.was}`}</div></div>)}
            <p className="small muted" style={{ margin: '12px 0 0' }}>{flags.length ? '' : 'Nothing this time. '}Answers like chest pain, unusual bleeding or feeling hopeless land here so they don't get lost in a score. Only you see this.</p>
          </div>
        </div>

        <div className="card">
          <div className="between">
            <h2>Where her symptoms sit</h2>
            <div className="chips">{FILTERS.filter((f) => before || f !== 'Got worse').map((f) => <button key={f} className={'chip' + (filter === f ? ' on' : '')} aria-pressed={filter === f} onClick={() => setFilter(f)}>{f}</button>)}</div>
          </div>
          {data.sent.length > 2 && <label className="row small" style={{ marginTop: 10 }}>Compared with
            <select style={{ width: 'auto', padding: '8px 12px' }} value={before?.id} onChange={(e) => setAgainst(e.target.value)}>{data.sent.slice(1).map((a) => <option key={a.id} value={a.id}>{day(a.submitted_at)}</option>)}</select>
          </label>}
          <div className="hq-scroll"><div>
            <div className="hq-row small muted">
              <span style={{ display: 'flex', gap: 14 }}>{before && <span className="hq-key"><WasDot />{nice(before.submitted_at)}</span>}<span className="hq-key"><NowDot />{nice(now.submitted_at)}</span></span>
              <span style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)' }}><span>Low</span><span>Moderate</span><span>High</span></span><span>Score</span><span>{before && 'Change'}</span><span>Now</span>
            </div>
            {systemsOf(shown).map((g) => (
              <div key={g.name}>
                <div className="small" style={{ fontWeight: 600, color: 'var(--berry)', padding: '16px 0 2px' }}>{g.name}</div>
                {g.rows.map((r) => (
                  <div key={r.part.id} id={`hq-${r.part.id}`}>
                    <button className="hq-row" aria-expanded={openPart === r.part.id} onClick={() => setOpenPart(openPart === r.part.id ? '' : r.part.id)}>
                      <span><b style={{ fontWeight: 600, color: 'var(--plum)' }}>{r.part.coach}</b> <span className="small muted">{r.part.id}</span></span>
                      <AppraisalBar r={r} />
                      <span>{r.was != null && <span className="muted">{r.was} to </span>}<b>{r.now}</b></span>
                      <span className="small" style={{ fontWeight: 600, color: ink(r.change) }}>{cell(r)}</span>
                      <span><LevelPill level={r.level} /></span>
                    </button>
                    {openPart === r.part.id && <PartAnswers r={r} now={now} before={r.was == null ? null : before} />}
                  </div>
                ))}
              </div>
            ))}
            {!shown.length && <p style={{ margin: '18px 0' }}>Nothing here this time.</p>}
          </div></div>
        </div>
      </>}
    </div>
  )
}

const top = (rows: Row[], n: number) => [...rows].sort((a, b) => b.level - a.level || b.now / b.part.max - a.now / a.part.max).slice(0, n)

/** Her own answers in one part, worst first. */
function PartAnswers({ r, now, before }: { r: Row; now: Appraisal; before: Appraisal | null }) {
  const all = r.part.questions.map((q, i) => ({ q, v: now.answers[r.part.id]?.[i] ?? 0, w: before?.answers[r.part.id]?.[i] ?? null })).sort((a, b) => b.v - a.v || (b.w ?? 0) - (a.w ?? 0))
  const shown = all.filter((x) => x.v || x.w)
  const rest = all.length - shown.length
  return (
    <div className="hq-answers">
      <div className="hq-answer"><span>Her answers, worst first</span><span>{before && nice(before.submitted_at)}</span><span>{nice(now.submitted_at)}</span></div>
      {shown.map(({ q, v, w }) => <div key={q.text} className="hq-answer"><span>{q.text}</span><span className="muted">{before && answerWord(q, w)}</span><span style={{ fontWeight: v >= 4 ? 700 : 400 }}>{answerWord(q, v)}</span></div>)}
      <div className="small muted" style={{ paddingTop: 10, borderTop: '1px solid var(--line)' }}>{rest ? `${rest} more she answered rarely or no${before ? ' both times' : ''}` : "That's every question in this part"}</div>
    </div>
  )
}

/** The short version on Overview, once she has sent one. */
export function AppraisalOverview({ c }: { c: Profile }) {
  const { data } = useLoad(() => loadAppraisals(c.id), [c.id])
  if (!data?.sent.length) return null
  const rows = compare(data.sent[0], data.sent[1])
  return (
    <div className="card">
      <div className="between"><h2>Health appraisal</h2><span className="small muted">{nice(data.sent[0].submitted_at)}</span></div>
      <p style={{ margin: '12px 0 4px' }}>{headline(rows)}. Highest right now:</p>
      {top(rows, 3).map((r) => (
        <div key={r.part.id} style={{ padding: '12px 0', borderBottom: '1px solid var(--line)' }}>
          <div className="between" style={{ marginBottom: 10 }}><span style={{ fontWeight: 500 }}>{r.part.coach}</span><LevelPill level={r.level} /></div>
          <AppraisalBar r={r} />
        </div>
      ))}
      <Link to={`/clients/${c.id}/appraisal`} className="btn ghost sm" style={{ marginTop: 14 }}>See everything</Link>
    </div>
  )
}
