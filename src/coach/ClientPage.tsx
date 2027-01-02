import { useEffect, useRef, useState } from 'react'
import { Link, NavLink, useNavigate, useParams, useSearchParams } from 'react-router-dom'
import { callFn, supabase, upload } from '../lib/supabase'
import { VoiceRecorder } from '../lib/recorder'
import { useSigned } from '../components/ui'
import { useAuth } from '../lib/auth'
import { metricSummary, useLoad } from '../lib/data'
import type { Checkin, CheckinForm, Habit, Note, Profile, Protocol, Task } from '../lib/types'
import { age, ago, isoDay, nice } from '../lib/dates'
import { CLIENT_TAGS, METRICS } from '../lib/defaults'
import { ProgressChart } from '../components/ProgressChart'
import ProgressPhotos from '../components/ProgressPhotos'
import { ScheduleFields } from '../components/ScheduleFields'
import ClientWorkouts from './ClientWorkouts'
import ClientNutrition from './ClientNutrition'
import { nextDueIso, scheduleLabel } from '../lib/schedule'
import { Avatar, Empty, Icon, Loading, statusPill } from '../components/ui'
import Chat from '../components/Chat'
import HabitWeek from '../components/HabitWeek'
import CheckinAnswers from '../components/CheckinAnswers'
import OnboardingInfo, { loadOnboarding } from '../components/OnboardingInfo'
import VoicePlayer from '../components/VoicePlayer'
import { CycleOnDay, CycleSummary } from '../components/Cycle'
import { cycleInfo, loadPeriods } from '../lib/cycle'
import TaskList, { AddTask } from './TaskList'
import ProtocolViewer from '../components/ProtocolViewer'
import ProtocolBuilder from './ProtocolBuilder'
import ClientAppView from './ClientAppView'
import ClientLabs from './ClientLabs'
import ClientAppraisal, { AppraisalOverview } from './ClientAppraisal'
import WearableSummary from '../components/WearableSummary'
import { focusOf, type PBlock } from '../lib/protocol'
import { reviewedQuietly, setReviewedQuietly } from '../lib/reviews'
import { currentFocus, FocusList, previousFocus, STATUS, type FollowStatus } from '../components/Focus'

const TABS = [['', 'Overview'], ['checkins', 'Check-ins'], ['workouts', 'Workouts'], ['nutrition', 'Nutrition'], ['habits', 'Habits'], ['protocols', 'Protocols'], ['appraisal', 'Appraisal'], ['labs', 'Labs'], ['messages', 'Messages'], ['progress', 'Progress'], ['settings', 'Settings']]

export default function ClientPage() {
  const { id, tab = '' } = useParams()
  const { data: client, reload } = useLoad(async () => {
    const { data } = await supabase.from('profiles').select('*').eq('id', id!).single()
    return data as Profile
  }, [id])
  const [side, setSide] = useState<Side>(null)
  const [viewing, setViewing] = useState(false)
  if (!client) return <Loading />
  return (
    <div className={'wrap' + (side ? ' with-side' : '')}>
      <div className="between">
        <div className="row"><Avatar name={client.full_name} path={client.avatar_path} /><h1 style={{ fontSize: 32 }}>{client.full_name}</h1></div>
        <div className="row" style={{ gap: 8, flexWrap: 'wrap' }}>
          {(['chat', 'tasks', 'notes'] as const).map((k) => (
            <button key={k} className={'btn ghost sm' + (side === k ? ' on' : '')} aria-pressed={side === k} onClick={() => setSide(side === k ? null : k)}>
              <Icon name={k === 'chat' ? 'chat' : k === 'tasks' ? 'check' : 'doc'} size={18} /> {k === 'chat' ? 'Chat' : k === 'tasks' ? 'Tasks' : 'Notes'}
            </button>
          ))}
          <button className="btn ghost sm" onClick={() => setViewing(true)}><Icon name="eye" size={18} /> View their app</button>
          <Link to="/clients" className="btn ghost sm">All clients</Link>
        </div>
      </div>
      <nav className="tabs" aria-label="Client sections">
        {TABS.map(([k, label]) => <NavLink key={k} end to={`/clients/${id}${k ? '/' + k : ''}`}>{label}</NavLink>)}
      </nav>
      {tab === '' && <Overview c={client} />}
      {tab === 'checkins' && <Checkins c={client} />}
      {tab === 'workouts' && <ClientWorkouts c={client} />}
      {tab === 'nutrition' && <ClientNutrition c={client} onSaved={reload} />}
      {tab === 'habits' && <Habits c={client} />}
      {tab === 'protocols' && <ProtocolBuilder c={client} />}
      {tab === 'appraisal' && <ClientAppraisal c={client} onSaved={reload} />}
      {tab === 'labs' && <ClientLabs c={client} />}
      {tab === 'messages' && <Messages c={client} />}
      {tab === 'progress' && <Progress c={client} />}
      {tab === 'tasks' && <ClientTasks c={client} />}
      {tab === 'settings' && <Settings c={client} onSaved={reload} />}
      {side && <SidePanel c={client} kind={side} onClose={() => setSide(null)} />}
      {viewing && <ClientAppView client={client} onClose={() => setViewing(false)} />}
    </div>
  )
}

type Side = 'chat' | 'tasks' | 'notes' | null

/** Chat, tasks and private notes that slide out on the right, so you can use them beside any client tab. */
function SidePanel({ c, kind, onClose }: { c: Profile; kind: Exclude<Side, null>; onClose: () => void }) {
  const { profile } = useAuth()
  const first = c.full_name.split(' ')[0]
  useEffect(() => {
    const k = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose() }
    window.addEventListener('keydown', k); return () => window.removeEventListener('keydown', k)
  }, [onClose])
  const title = kind === 'chat' ? `Chat with ${first}` : kind === 'tasks' ? 'Tasks' : 'Notes'
  return (
    <aside className="side-dock" aria-label={title}>
      <div className="side-head">
        <Icon name={kind === 'chat' ? 'chat' : kind === 'tasks' ? 'check' : 'doc'} size={20} />
        <h2 style={{ flex: 1 }}>{title}</h2>
        <button className="iconbtn" aria-label="Close" onClick={onClose}><Icon name="x" size={18} /></button>
      </div>
      <div className="side-body">
        {kind === 'chat' && <Chat clientId={c.id} meId={profile!.id} placeholder={`Message ${first}`} compact />}
        {kind === 'tasks' && <SideTasks c={c} />}
        {kind === 'notes' && <SideNotes c={c} />}
      </div>
    </aside>
  )
}

function SideTasks({ c }: { c: Profile }) {
  const { data, reload } = useLoad(async () => {
    const { data } = await supabase.from('tasks').select('*').eq('client_id', c.id).order('done_at', { nullsFirst: true }).order('due_date')
    return (data ?? []) as Task[]
  }, [c.id])
  return (
    <div className="stack" style={{ padding: 20 }}>
      <AddTask clients={[c]} clientId={c.id} onAdded={reload} />
      {data ? <TaskList tasks={data} clients={[c]} onChange={reload} showClient={false} /> : <Loading />}
    </div>
  )
}

function SideNotes({ c }: { c: Profile }) {
  const { data } = useLoad(async () => {
    const { data } = await supabase.from('coach_notes').select('*').eq('client_id', c.id).order('pinned', { ascending: false }).order('created_at', { ascending: false })
    return (data ?? []) as Note[]
  }, [c.id])
  const [notes, setNotes] = useState<Note[]>([])
  const [draft, setDraft] = useState('')
  useEffect(() => { if (data) setNotes(data) }, [data])
  async function add(e: React.FormEvent) {
    e.preventDefault()
    if (!draft.trim()) return
    const { data: n } = await supabase.from('coach_notes').insert({ client_id: c.id, body: draft.trim() }).select().single()
    if (n) setNotes([n as Note, ...notes]); setDraft('')
  }
  async function del(n: Note) { await supabase.from('coach_notes').delete().eq('id', n.id); setNotes(notes.filter((x) => x.id !== n.id)) }
  return (
    <div className="stack" style={{ padding: 20 }}>
      <div className="small muted">Only you see these.</div>
      <form onSubmit={add} className="stack">
        <label className="hide" htmlFor="side-note">New note</label>
        <textarea id="side-note" rows={3} placeholder={`Write a note about ${c.full_name.split(' ')[0]}`} value={draft} onChange={(e) => setDraft(e.target.value)} />
        <button className="btn sm" style={{ alignSelf: 'flex-end' }}>Add note</button>
      </form>
      {!data ? <Loading /> : notes.length === 0 ? <Empty>No notes yet</Empty> : notes.map((n) => (
        <div key={n.id} className="soft row" style={{ alignItems: 'flex-start' }}>
          <div style={{ flex: 1, whiteSpace: 'pre-wrap' }}>{n.body}<div className="small muted">{nice(n.created_at)}</div></div>
          <button className="iconbtn" aria-label="Delete note" onClick={() => del(n)}><Icon name="trash" size={18} /></button>
        </div>
      ))}
    </div>
  )
}

export function Overview({ c }: { c: Profile }) {
  const nav = useNavigate()
  const [habitCount, setHabitCount] = useState<[number, number]>([0, 0])
  const { data } = useLoad(async () => {
    const [metrics, notes, last, proto, periods, onb] = await Promise.all([
      metricSummary(c.id),
      supabase.from('coach_notes').select('*').eq('client_id', c.id).order('pinned', { ascending: false }).order('created_at', { ascending: false }),
      supabase.from('checkins').select('*').eq('client_id', c.id).eq('kind', 'checkin').order('submitted_at', { ascending: false }).limit(12),
      supabase.from('protocols').select('*').eq('client_id', c.id).eq('status', 'live').order('created_at', { ascending: false }).limit(1),
      loadPeriods(c.id),
      loadOnboarding(c),
    ])
    return { onb, periods, metrics, notes: (notes.data ?? []) as Note[], last: (last.data?.[0] ?? null) as Checkin | null, recent: (last.data ?? []) as Checkin[], proto: (proto.data?.[0] ?? null) as Protocol | null }
  }, [c.id])
  const [noteDraft, setNoteDraft] = useState('')
  const [notes, setNotes] = useState<Note[]>([])
  useEffect(() => { if (data) setNotes(data.notes) }, [data])

  async function addNote(e: React.FormEvent) {
    e.preventDefault()
    if (!noteDraft.trim()) return
    const { data: n } = await supabase.from('coach_notes').insert({ client_id: c.id, body: noteDraft.trim() }).select().single()
    if (n) setNotes([n as Note, ...notes]); setNoteDraft('')
  }
  async function delNote(n: Note) { await supabase.from('coach_notes').delete().eq('id', n.id); setNotes(notes.filter((x) => x.id !== n.id)) }

  if (!data) return <Loading />
  const a = age(c.birth_date)
  const body = [c.sex, a ? `${a} yrs` : '', c.height_cm ? `${c.height_cm} cm` : ''].filter(Boolean).join(' · ') || 'Not set'
  const focus = currentFocus(data.recent)
  const cyc = c.cycle_off ? null : cycleInfo(data.periods)
  return (
    <div className="grid">
      <div className="card stack">
        <div className="row">
          <Avatar name={c.full_name} path={c.avatar_path} size="lg" />
          <div style={{ minWidth: 0 }}><div style={{ fontFamily: 'var(--serif)', fontSize: 24 }}>{c.full_name}</div><div className="small muted" style={{ overflowWrap: 'anywhere' }}>{c.email}</div></div>
        </div>
        <div className="row" style={{ flexWrap: 'wrap', gap: 8 }}>{statusPill(c.status)}{c.plan_name && <span className="pill brown">{c.plan_name}</span>}{c.tags.map((t) => <span key={t} className="pill beige">{t}</span>)}</div>
        <div style={{ display: 'grid', gridTemplateColumns: '1fr auto', rowGap: 10, borderTop: '1px solid var(--rose)', paddingTop: 16 }}>
          <span className="muted">Body</span><span>{body}</span>
          <span className="muted">Last check-in</span><span>{data.last ? ago(data.last.submitted_at) : 'Not yet'}</span>
          <span className="muted">Last active</span><span>{ago(c.last_active_at)}</span>
          <span className="muted">Started</span><span>{nice(c.start_date, { day: 'numeric', month: 'short', year: 'numeric' }) || 'Not set'}</span>
          <span className="muted">Onboarding</span><Link to={`/clients/${c.id}/settings#onboarding`}>{data.onb.rows.length ? `${data.onb.rows.filter((r) => r.sub).length} of ${data.onb.rows.length} forms done` : 'No forms set'}</Link>
          <span className="muted">Finishes</span><span>{c.end_date ? nice(c.end_date, { day: 'numeric', month: 'short', year: 'numeric' }) : <Link to={`/clients/${c.id}/settings`}>Set duration</Link>}</span>
        </div>
      </div>
      <div className="card">
        <div className="between" style={{ marginBottom: 10 }}><h2>Cycle</h2><span className="small muted">{c.cycle_off ? 'Turned off' : 'Logged by her'}</span></div>
        {c.contraception && <div className="small" style={{ marginBottom: 12, padding: '8px 12px', borderRadius: 10, background: '#F6EBDD' }}>On <b>{c.contraception}</b></div>}
        {c.cycle_off ? <p className="small muted" style={{ margin: 0 }}>Cycle tracking is off for her. Turn it back on in Settings.</p>
          : cyc ? <CycleSummary info={cyc} nextCheckin={cycleInfo(data.periods, nextDueIso(c, isoDay()))} />
          : <p className="small muted" style={{ margin: 0 }}>Nothing logged yet. She logs the first day of each period in her app, under Your cycle on Home.</p>}
      </div>
      <div className="card stack">
        <div className="between"><h2>Check-in schedule</h2><Link to={`/clients/${c.id}/settings`} className="small">Change</Link></div>
        <div className="soft" style={{ background: 'var(--petal)' }}>
          <div style={{ fontWeight: 600 }}>Next due {nice(nextDueIso(c, isoDay()), { weekday: 'long', day: 'numeric', month: 'short' })}</div>
          <div className="small">{scheduleLabel(c)}</div>
          <div className="small muted">Reminders go out the evening before and the morning it's due.</div>
        </div>
        {data.last ? <div className="small">Last sent {ago(data.last.submitted_at).toLowerCase()} · {data.last.reviewed_at ? 'reviewed' : <b style={{ color: 'var(--berry)' }}>waiting for your review</b>}</div> : <div className="small muted">No check-ins yet</div>}
        <button className="btn ghost sm" style={{ alignSelf: 'flex-start' }} onClick={() => nav(`/clients/${c.id}/checkins`)}>Open check-ins</button>
      </div>
      <AppraisalOverview c={c} />
      <WearableSummary clientId={c.id} name={c.full_name.split(' ')[0]} />
      <div className="card" style={{ border: '1.5px solid var(--pink)' }}>
        <div className="between" style={{ marginBottom: 6 }}>
          <h2>Focus until next check-in</h2>
          {focus && <span className="small muted">Set {nice(focus.set.reviewed_at)} · due {nice(nextDueIso(c, isoDay()))}</span>}
        </div>
        {focus ? <FocusList items={focus.set.focus} statuses={focus.next?.focus_followup ?? {}} />
          : <Empty>No focus set yet. Add one when you review a check-in.</Empty>}
        <button className="btn ghost sm" style={{ marginTop: 12 }} onClick={() => nav(`/clients/${c.id}/checkins`)}>{focus?.next ? 'Follow up in check-in' : 'Open check-ins'}</button>
      </div>
      <div className="card stack">
        <div className="between"><h2>Coach notes</h2><span className="small muted">Only you see these</span></div>
        <form onSubmit={addNote} className="row"><label className="hide" htmlFor="note">New note</label><input id="note" placeholder="Add a note" value={noteDraft} onChange={(e) => setNoteDraft(e.target.value)} /><button className="btn sm" aria-label="Add note"><Icon name="plus" /></button></form>
        {notes.length === 0 ? <Empty>No notes yet</Empty> : notes.map((n) => (
          <div key={n.id} className="soft row" style={{ alignItems: 'flex-start' }}>
            <div style={{ flex: 1, whiteSpace: 'pre-wrap' }}>{n.body}<div className="small muted">{nice(n.created_at)}</div></div>
            <button className="iconbtn" aria-label="Delete note" onClick={() => delNote(n)}><Icon name="trash" size={18} /></button>
          </div>
        ))}
      </div>
      <div className="card">
        <div className="between" style={{ marginBottom: 8 }}><h2>Measurements</h2><Link to={`/clients/${c.id}/progress`} className="small">All progress</Link></div>
        <ProgressChart metrics={data.metrics} />
      </div>
      <div className="card">
        <div className="between" style={{ marginBottom: 8 }}><h2>Habits</h2><span className="small"><b>{habitCount[0]}/{habitCount[1]}</b> done today</span></div>
        <HabitWeek clientId={c.id} onCount={(d, t) => (d !== habitCount[0] || t !== habitCount[1]) && setHabitCount([d, t])} />
      </div>
      <div className="card stack">
        <h2>Current protocol</h2>
        {data.proto ? <ProtocolRow p={data.proto} current /> : <Empty>No protocol uploaded yet</Empty>}
        <button className="btn ghost sm" style={{ alignSelf: 'flex-start' }} onClick={() => nav(`/clients/${c.id}/protocols`)}>All protocols</button>
      </div>
    </div>
  )
}

export function Checkins({ c }: { c: Profile }) {
  const [params, setParams] = useSearchParams()
  const weighins = useRef<Checkin[]>([])
  const { data, reload } = useLoad(async () => {
    const { data: all } = await supabase.from('checkins').select('*').eq('client_id', c.id).order('submitted_at', { ascending: false })
    const rows = (all ?? []) as Checkin[]
    weighins.current = rows.filter((x) => x.kind === 'weighin')
    return rows.filter((x) => x.kind === 'checkin')
  }, [c.id])
  const [review, setReview] = useState('')
  const [editing, setEditing] = useState(false)
  const [focus, setFocus] = useState<string[]>([])
  const [focusDraft, setFocusDraft] = useState('')
  const { data: protoFocus } = useLoad(async () => {
    const { data } = await supabase.from('protocols').select('blocks').eq('client_id', c.id).eq('status', 'live').not('blocks', 'is', null).order('created_at', { ascending: false }).limit(1)
    return focusOf(((data ?? [])[0] as { blocks: PBlock[] } | undefined)?.blocks)
  }, [c.id])
  const [audio, setAudio] = useState<File | null>(null)
  const [recording, setRecording] = useState(false)
  const [rec] = useState(() => ({ r: null as VoiceRecorder | null }))
  const [msg, setMsg] = useState('')
  const first = c.full_name.split(' ')[0]
  const sel = data?.find((x) => x.id === params.get('c')) ?? data?.[0]
  useEffect(() => { setReview(sel?.review ?? ''); setFocus(sel?.focus ?? []); setFocusDraft(''); setEditing(!sel?.reviewed_at); setAudio(null); setMsg('') }, [sel?.id]) // eslint-disable-line react-hooks/exhaustive-deps

  async function toggleRec() {
    if (!recording) {
      try { rec.r = new VoiceRecorder(); await rec.r.start(); setRecording(true) } catch { setMsg('Microphone access is off in your browser.') }
    } else { setRecording(false); setAudio((await rec.r?.stop()) ?? null) }
  }
  async function send() {
    if (!sel) return
    try {
      const review_audio_path = audio ? await upload('attachments', c.id, audio) : sel.review_audio_path
      const { error } = await supabase.from('checkins').update({ review, review_audio_path, focus: focusDraft.trim() ? [...focus, focusDraft.trim()] : focus, reviewed_at: new Date().toISOString() }).eq('id', sel.id)
      if (error) throw new Error(error.message)
      callFn('notify', { checkin_id: sel.id }).catch(() => {})
      setEditing(false); setMsg(`${first} got a notification. The review sits with this check-in in her app.`); reload(); window.dispatchEvent(new Event('reviews-changed'))
    } catch (e) { setMsg((e as Error).message) }
  }
  async function quiet(on: boolean) {
    if (!sel) return
    try {
      await setReviewedQuietly(sel.id, on)
      setEditing(!on); setMsg(on ? `Ticked off. Nothing was sent to ${first}.` : 'Back on your to-review list.'); reload()
    } catch (e) { setMsg((e as Error).message) }
  }
  async function follow(i: number, st: FollowStatus) {
    if (!sel) return
    const cur = { ...(sel.focus_followup ?? {}) }
    if (cur[String(i)] === st) delete cur[String(i)]; else cur[String(i)] = st
    await supabase.from('checkins').update({ focus_followup: cur }).eq('id', sel.id); reload()
  }
  async function share() {
    if (!sel) return
    const { data: m } = await supabase.from('messages').insert({ client_id: c.id, body: `Your check-in review is in 🤎\n\n${sel.review ?? ''}` }).select().single()
    if (m) callFn('notify', { message_id: m.id }).catch(() => {})
    setMsg(`Shared in your chat with ${first}.`)
  }

  const drafting = Boolean(review.trim() || audio || recording || focus.length || focusDraft.trim())

  if (!data) return <Loading />
  if (!data.length) return <div className="card"><Empty>No check-ins yet. {first} is due {nice(nextDueIso(c, isoDay()), { weekday: 'long', day: 'numeric', month: 'short' })}.</Empty></div>
  return (
    <div style={{ display: 'grid', gap: 24, gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 300px), 1fr))', alignItems: 'start' }}>
      <div className="card">
        <h2 style={{ marginBottom: 8 }}>Submissions <span className="pill brown">{data.length}</span></h2>
        {data.map((x) => (
          <button key={x.id} className="item" style={x.id === sel?.id ? { background: 'var(--petal)', borderRadius: 16 } : undefined} onClick={() => setParams({ c: x.id })}>
            <span style={{ flex: 1 }}><b>{nice(x.submitted_at, { weekday: 'short', day: 'numeric', month: 'short' })}</b></span>
            {x.reviewed_at ? <span className="small muted">Reviewed</span> : <span className="pill">To review</span>}
          </button>
        ))}
      </div>
      {sel && (
        <div className="card stack" style={{ gridColumn: 'span 2' }}>
          <p className="kicker">Check-in · {nice(sel.submitted_at, { weekday: 'long', day: 'numeric', month: 'long' })}</p>
          <CycleOnDay clientId={c.id} iso={sel.submitted_at} />
          <CheckinAnswers c={sel} />
          {(() => {
            // The weigh-in from the same week: up to 6 days before, or the day after
            const t = Date.parse(sel.submitted_at)
            const w = weighins.current.find((x) => { const d = Date.parse(x.submitted_at); return d <= t + 86400000 && d >= t - 6 * 86400000 })
            if (!w) return null
            return <div className="soft stack" style={{ gap: 8 }}><p className="kicker">Weigh-in · {nice(w.submitted_at, { weekday: 'short', day: 'numeric', month: 'short' })}</p><CheckinAnswers c={{ ...w, form_snapshot: (w.form_snapshot ?? []).filter((q) => q.type !== 'section') }} /></div>
          })()}
          {(() => {
            const prev = previousFocus(data, sel)
            if (!prev) return null
            return (
              <div className="soft">
                <p className="kicker">Follow up · focus you set {nice(prev.reviewed_at)}</p>
                {prev.focus.map((t, i) => (
                  <div key={i} className="row" style={{ padding: '10px 0', borderTop: '1px solid var(--rose)', flexWrap: 'wrap' }}>
                    <span style={{ flex: '1 1 220px' }}>{t}</span>
                    {(Object.keys(STATUS) as FollowStatus[]).map((k) => {
                      const on = sel.focus_followup?.[String(i)] === k
                      return <button key={k} className="btn sm" style={on ? { background: STATUS[k].bg, color: STATUS[k].ink } : { background: 'var(--paper)', color: 'var(--ink)' }} aria-pressed={on} onClick={() => follow(i, k)}>{STATUS[k].label}</button>
                    })}
                  </div>
                ))}
              </div>
            )
          })()}
          {editing ? (
            <div className="stack" style={{ border: '1.5px solid var(--rose)', borderRadius: 'var(--r)', padding: 18, gap: 10 }}>
              <label className="field" style={{ color: 'var(--plum)' }}>Your review of this check-in
                <textarea rows={5} value={review} onChange={(e) => setReview(e.target.value)} placeholder="What you noticed, what to focus on next week. You can paste a video link (like a Loom) too." />
              </label>
              <div>
                <div style={{ fontWeight: 600, color: 'var(--plum)' }}>Focus until next check-in</div>
                <div className="small muted">Shows on their dashboard and yours, so you both know what to follow up.</div>
                {focus.map((t, i) => (
                  <div key={i} className="row" style={{ padding: '6px 0' }}>
                    <span style={{ width: 24, height: 24, borderRadius: 99, background: 'var(--petal)', color: 'var(--plum)', display: 'inline-flex', alignItems: 'center', justifyContent: 'center', fontSize: 12, fontWeight: 700 }}>{i + 1}</span>
                    <span style={{ flex: 1 }}>{t}</span>
                    <button className="btn ghost sm" onClick={() => setFocus(focus.filter((_, j) => j !== i))}>Remove</button>
                  </div>
                ))}
                <form className="row" style={{ marginTop: 6 }} onSubmit={(e) => { e.preventDefault(); if (focusDraft.trim()) { setFocus([...focus, focusDraft.trim()]); setFocusDraft('') } }}>
                  <label className="hide" htmlFor="focus-new">New focus</label>
                  <input id="focus-new" placeholder="e.g. Protein at breakfast every day" value={focusDraft} onChange={(e) => setFocusDraft(e.target.value)} />
                  <button className="btn ghost">Add</button>
                </form>
                {(protoFocus ?? []).some((t) => !focus.includes(t)) && <button className="linkbtn small" style={{ alignSelf: 'flex-start', marginTop: 6 }} onClick={() => setFocus([...focus, ...(protoFocus ?? []).filter((t) => !focus.includes(t))])}>+ Add the focus from her protocol</button>}
              </div>
              {audio && <div className="row small"><audio controls src={URL.createObjectURL(audio)} style={{ height: 36 }} /><button className="btn ghost sm" onClick={() => setAudio(null)}>Remove</button></div>}
              <div className="row" style={{ flexWrap: 'wrap' }}>
                <button className="btn" onClick={send} disabled={!review.trim() && !audio && !sel.review_audio_path}>Send review</button>
                <button className="btn ghost" onClick={toggleRec}><Icon name="mic" size={18} />{recording ? 'Stop recording' : audio ? 'Record again' : 'Record voice note'}</button>
                {sel.reviewed_at && <button className="btn quiet" onClick={() => { setEditing(false); setReview(sel.review ?? '') }}>Cancel</button>}
              </div>
              {!sel.reviewed_at && (
                <div className="row" style={{ flexWrap: 'wrap', borderTop: '1px solid var(--rose)', paddingTop: 14, marginTop: 4 }}>
                  <button className="btn quiet" onClick={() => quiet(true)} disabled={drafting}><span aria-hidden="true">✓</span>Check-in reviewed</button>
                  <span className="small muted" style={{ flex: '1 1 220px' }}>{drafting ? "You've started a review. Send it, or clear it to tick this off without sending." : `Nothing to add? This ticks it off without sending ${first} anything.`}</span>
                </div>
              )}
            </div>
          ) : reviewedQuietly(sel) ? (
            <div className="row" style={{ padding: '12px 18px', background: 'var(--petal)', borderRadius: 'var(--r)', flexWrap: 'wrap' }}>
              <span aria-hidden="true" style={{ width: 24, height: 24, borderRadius: 99, background: 'var(--berry)', color: '#fff', display: 'inline-flex', alignItems: 'center', justifyContent: 'center' }}>✓</span>
              <b style={{ color: 'var(--plum)' }}>Check-in reviewed</b>
              <span className="small muted">{nice(sel.reviewed_at, { day: 'numeric', month: 'short', year: 'numeric' })} · nothing sent</span>
              <span style={{ flex: 1 }} />
              <span className="row" style={{ gap: 8 }}>
                <button className="btn ghost sm" onClick={() => { setMsg(''); setEditing(true) }}>Write a review</button>
                <button className="btn ghost sm" onClick={() => quiet(false)}>Undo</button>
              </span>
            </div>
          ) : (
            <div style={{ border: '1px solid var(--rose)', borderRadius: 'var(--r)', overflow: 'hidden' }}>
              <div className="row" style={{ padding: '12px 18px', background: 'var(--petal)', flexWrap: 'wrap' }}>
                <span style={{ width: 24, height: 24, borderRadius: 99, background: 'var(--berry)', color: '#fff', display: 'inline-flex', alignItems: 'center', justifyContent: 'center' }}>✓</span>
                <b style={{ color: 'var(--plum)' }}>Review complete</b>
                <span className="small muted">{nice(sel.reviewed_at, { day: 'numeric', month: 'short', year: 'numeric' })}</span>
                <span style={{ flex: 1 }} />
                <button className="btn ghost sm" onClick={share}>Share in chat</button>
                <button className="btn ghost sm" onClick={() => setEditing(true)}>Edit</button>
              </div>
              <div style={{ padding: '14px 18px', whiteSpace: 'pre-wrap' }} className="stack">
                {sel.review && <Linkify text={sel.review} />}
                {sel.review_audio_path && <ReviewAudio path={sel.review_audio_path} />}
                {sel.focus?.length > 0 && <div><div style={{ fontWeight: 600, color: 'var(--plum)' }}>Focus until next check-in</div><FocusList items={sel.focus} /></div>}
              </div>
            </div>
          )}
          {msg && <div style={{ color: 'var(--plum)', fontWeight: 600 }}>{msg}</div>}
        </div>
      )}
    </div>
  )
}

export function ReviewAudio({ path }: { path: string }) {
  const url = useSigned('attachments', path)
  return url ? <VoicePlayer src={url} style={{ maxWidth: '100%' }} /> : null
}

/** Show text with any web links clickable. */
export function Linkify({ text }: { text: string }) {
  const parts = text.split(/(https?:\/\/\S+)/g)
  return <div>{parts.map((p, i) => (/^https?:\/\//.test(p) ? <a key={i} href={p} target="_blank" rel="noreferrer">{p}</a> : p))}</div>
}

function Habits({ c }: { c: Profile }) {
  const [key, setKey] = useState(0)
  const [name, setName] = useState('')
  const { data, reload } = useLoad(async () => {
    const { data } = await supabase.from('habits').select('*').eq('client_id', c.id).order('sort')
    return (data ?? []) as Habit[]
  }, [c.id])
  async function add(e: React.FormEvent) {
    e.preventDefault(); if (!name.trim()) return
    await supabase.from('habits').insert({ client_id: c.id, name: name.trim(), sort: data?.length ?? 0 })
    setName(''); reload(); setKey(key + 1)
  }
  async function toggle(h: Habit) { await supabase.from('habits').update({ active: !h.active }).eq('id', h.id); reload(); setKey(key + 1) }
  return (
    <div className="grid">
      <div className="card"><h2 style={{ marginBottom: 8 }}>This week</h2><HabitWeek key={key} clientId={c.id} big /></div>
      <div className="card stack">
        <h2>Assigned habits</h2>
        <form className="row" onSubmit={add}><label className="hide" htmlFor="hname">New habit</label><input id="hname" placeholder="e.g. 10 minute morning walk" value={name} onChange={(e) => setName(e.target.value)} /><button className="btn">Add</button></form>
        {(data ?? []).map((h) => (
          <div key={h.id} className="between" style={{ borderTop: '1px solid var(--rose)', paddingTop: 12 }}>
            <span style={{ color: h.active ? undefined : 'var(--muted)' }}>{h.name}</span>
            <button className="btn ghost sm" onClick={() => toggle(h)}>{h.active ? 'Pause' : 'Turn back on'}</button>
          </div>
        ))}
      </div>
    </div>
  )
}

function ProtocolRow({ p, current }: { p: Protocol; current?: boolean }) {
  const [open, setOpen] = useState(false)
  return (<>
    <div className="row" style={{ padding: 14, borderRadius: 16, background: current ? 'var(--cream)' : undefined }}>
      <Icon name="doc" size={26} />
      <div style={{ flex: 1, minWidth: 0 }}><b>{p.title}</b><div className="small">{p.blocks ? 'Started' : 'Uploaded'} {nice(p.created_at, { day: 'numeric', month: 'short', year: 'numeric' })}{p.ends_on ? ` · ends ${nice(p.ends_on)}` : ''}</div>{p.notes && <div className="small muted">{p.notes}</div>}</div>
      {current ? <span className="pill">Current</span> : <span className="pill brown">Past</span>}
      {p.blocks ? <Link className={`btn sm ${current ? '' : 'ghost'}`} to={`/clients/${p.client_id}/protocols`}>Open</Link>
        : <button className={`btn sm ${current ? '' : 'ghost'}`} onClick={() => setOpen(true)}>View</button>}
    </div>
    {open && <ProtocolViewer p={p} onClose={() => setOpen(false)} />}
  </>)
}

function Messages({ c }: { c: Profile }) {
  const { profile } = useAuth()
  return <div className="card" style={{ maxWidth: 820 }}><h2 style={{ marginBottom: 16 }}>Messages with {c.full_name.split(' ')[0]}</h2><Chat clientId={c.id} meId={profile!.id} placeholder={`Message ${c.full_name.split(' ')[0]}`} /></div>
}

export function Progress({ c }: { c: Profile }) {
  const { data, reload } = useLoad(() => metricSummary(c.id), [c.id])
  const [f, setF] = useState({ metric: 'weight', value: '', measured_on: new Date().toISOString().slice(0, 10) })
  async function add(e: React.FormEvent) {
    e.preventDefault(); const m = METRICS.find((x) => x.key === f.metric)!
    await supabase.from('metric_entries').insert({ client_id: c.id, metric: f.metric, value: Number(f.value), unit: m.unit, measured_on: f.measured_on })
    setF({ ...f, value: '' }); reload()
  }
  if (!data) return <Loading />
  return (
    <div className="grid">
      <div className="card" style={{ gridColumn: '1 / -1' }}><h2 style={{ marginBottom: 12 }}>Progress</h2><ProgressChart metrics={data} /></div>
      <form className="card stack" onSubmit={add}>
        <h2>Add a measurement</h2>
        <div className="row" style={{ flexWrap: 'wrap' }}>
          <select aria-label="Measurement" style={{ flex: '1 1 120px' }} value={f.metric} onChange={(e) => setF({ ...f, metric: e.target.value })}>{METRICS.map((m) => <option key={m.key} value={m.key}>{m.label}</option>)}</select>
          <input aria-label="Value" required type="number" step="0.1" style={{ flex: '1 1 100px' }} value={f.value} onChange={(e) => setF({ ...f, value: e.target.value })} />
          <input aria-label="Date" type="date" style={{ flex: '1 1 150px' }} value={f.measured_on} onChange={(e) => setF({ ...f, measured_on: e.target.value })} />
        </div>
        <button className="btn" style={{ alignSelf: 'flex-start' }}>Save</button>
      </form>
      <div className="stack" style={{ gridColumn: '1 / -1', gap: 24 }}><ProgressPhotos clientId={c.id} coach /></div>
    </div>
  )
}

function ClientTasks({ c }: { c: Profile }) {
  const { data, reload } = useLoad(async () => {
    const { data } = await supabase.from('tasks').select('*').eq('client_id', c.id).order('done_at', { nullsFirst: true }).order('due_date')
    return (data ?? []) as Task[]
  }, [c.id])
  return (
    <div className="card stack" style={{ maxWidth: 820 }}>
      <h2>Your tasks for {c.full_name.split(' ')[0]}</h2>
      <AddTask clients={[c]} clientId={c.id} onAdded={reload} />
      {data ? <TaskList tasks={data} clients={[c]} onChange={reload} showClient={false} /> : <Loading />}
    </div>
  )
}

function Settings({ c, onSaved }: { c: Profile; onSaved: () => void }) {
  const [f, setF] = useState({ ...c, tagText: c.tags.join(', ') })
  const [forms, setForms] = useState<CheckinForm[]>([])
  const [msg, setMsg] = useState('')
  const [pw, setPw] = useState('')
  const [confirmName, setConfirmName] = useState('')
  const [welcome, setWelcome] = useState<{ sent: string | null } | null>(null)
  useEffect(() => {
    supabase.from('invites').select('welcome_sent_at').eq('client_id', c.id).eq('status', 'set_up').order('created_at', { ascending: false }).limit(1).maybeSingle()
      .then(({ data, error }) => { if (!error && data) setWelcome({ sent: data.welcome_sent_at ?? null }) })
  }, [c.id])
  async function sendWelcome() {
    setMsg('')
    try { const r = await callFn<{ sent_at: string }>('send-invite', { welcome_client_id: c.id }); setWelcome({ sent: r.sent_at }); setMsg(`Welcome email sent to ${c.email} 🤎`) } catch (e) { setMsg((e as Error).message) }
  }
  const navigate = useNavigate()
  const first = c.full_name.split(' ')[0]
  useEffect(() => { supabase.from('checkin_forms').select('*').order('created_at').then(({ data }) => setForms((data ?? []) as CheckinForm[])) }, [])
  useEffect(() => { if (window.location.hash === '#onboarding') setTimeout(() => document.getElementById('onboarding')?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 400) }, [])
  const set = (k: string, v: unknown) => setF({ ...f, [k]: v })
  async function save(e: React.FormEvent) {
    e.preventDefault()
    const { error } = await supabase.from('profiles').update({
      full_name: f.full_name, phone: f.phone || null, sex: f.sex || null, birth_date: f.birth_date || null,
      height_cm: f.height_cm || null, status: f.status, plan_name: f.plan_name || null, start_date: f.start_date || null,
      end_date: f.end_date || null, checkin_form_id: f.checkin_form_id || null, checkin_day: Number(f.checkin_day), checkin_every: f.checkin_every || 1, checkin_anchor: f.checkin_anchor || null,
      intake_form_ids: f.intake_form_ids ?? [],
      cycle_off: !!f.cycle_off, contraception: f.contraception?.trim() || null,
      timezone: f.timezone, tags: f.tagText.split(',').map((t) => t.trim()).filter(Boolean),
    }).eq('id', c.id)
    setMsg(error ? error.message : 'Saved'); if (!error) onSaved()
  }
  async function setStatus(status: string) {
    const { error } = await supabase.from('profiles').update({ status }).eq('id', c.id)
    if (error) { setMsg(error.message); return }
    setF({ ...f, status: status as Profile['status'] }); setMsg(status === 'archived' ? `${first} is archived. She can't log in to check in, and her history is kept.` : status === 'paused' ? `${first} is paused.` : `${first} is active again.`); onSaved()
  }
  async function del() {
    try { await callFn('delete-client', { client_id: c.id }); navigate('/clients') } catch (e) { setMsg((e as Error).message) }
  }
  async function resetPw() {
    try { await callFn('reset-password', { client_id: c.id, password: pw }); setMsg(`Password changed. Let ${c.full_name.split(' ')[0]} know the new one.`); setPw('') } catch (e) { setMsg((e as Error).message) }
  }
  const field = (label: string, k: keyof typeof f, type = 'text') => (
    <label className="field">{label}<input type={type} value={(f[k] as string | number | null) ?? ''} onChange={(e) => set(k, e.target.value)} /></label>
  )
  return (
    <div className="grid">
      <form className="card stack" onSubmit={save}>
        <h2>Details</h2>
        {field('Full name', 'full_name')}
        {field('Phone', 'phone', 'tel')}
        <div className="row" style={{ flexWrap: 'wrap' }}>
          <label className="field" style={{ flex: '1 1 120px' }}>Sex<select value={f.sex ?? ''} onChange={(e) => set('sex', e.target.value)}><option value="">Not set</option><option>Female</option><option>Male</option><option>Other</option></select></label>
          <div style={{ flex: '1 1 150px' }}>{field('Date of birth', 'birth_date', 'date')}</div>
          <div style={{ flex: '1 1 100px' }}>{field('Height (cm)', 'height_cm', 'number')}</div>
        </div>
        {field('Plan or program', 'plan_name')}
        <div className="row" style={{ flexWrap: 'wrap' }}>
          <div style={{ flex: '1 1 150px' }}>{field('Start date', 'start_date', 'date')}</div>
          <div style={{ flex: '1 1 150px' }}>{field('End date', 'end_date', 'date')}</div>
        </div>
        <label className="field">Status<select value={f.status} onChange={(e) => set('status', e.target.value)}><option value="active">Active</option><option value="paused">Paused</option><option value="archived">Archived (hidden, can’t check in)</option></select></label>
        <div className="field" style={{ fontWeight: 600, fontSize: 15 }}>Tags
          <div className="chips" style={{ marginTop: 6 }}>
            {CLIENT_TAGS.map((t) => { const tags = f.tagText.split(',').map((x) => x.trim()).filter(Boolean); const on = tags.includes(t); return <button type="button" key={t} className={`chip ${on ? 'on' : ''}`} aria-pressed={on} onClick={() => set('tagText', (on ? tags.filter((x) => x !== t) : [...tags, t]).join(', '))}>{t}</button> })}
          </div>
        </div>
        {field('Tags list (type your own, comma separated)', 'tagText')}
        <h2 style={{ marginTop: 8 }}>Check-ins</h2>
        <label className="field">Form<select value={f.checkin_form_id ?? ''} onChange={(e) => set('checkin_form_id', e.target.value)}><option value="">Default form</option>{forms.filter((x) => x.kind === 'checkin' || !x.kind).map((x) => <option key={x.id} value={x.id}>{x.title}</option>)}</select></label>
        <ScheduleFields value={f} onChange={(sch) => setF({ ...f, ...sch })} />
        <div className="field">Intake forms she fills in when she starts
          {forms.some((x) => x.kind === 'intake')
            ? <div className="chips" style={{ marginTop: 6 }}>{forms.filter((x) => x.kind === 'intake').map((x) => {
                const on = (f.intake_form_ids ?? []).includes(x.id)
                return <button type="button" key={x.id} className={'chip' + (on ? ' on' : '')} aria-pressed={on} onClick={() => set('intake_form_ids', on ? (f.intake_form_ids ?? []).filter((i) => i !== x.id) : [...(f.intake_form_ids ?? []), x.id])}>{x.title}</button>
              })}</div>
            : <span className="small muted">None yet. In Forms, tick "Intake form" on a form to use it here.</span>}
        </div>
        <h2 style={{ marginTop: 8 }}>Cycle</h2>
        <label className="row" style={{ gap: 10, cursor: 'pointer' }}>
          <input type="checkbox" checked={!f.cycle_off} onChange={(e) => set('cycle_off', !e.target.checked)} style={{ width: 20, height: 20 }} />
          <span>Track her cycle <span className="small muted">(turn off if she has no cycle, is pregnant or in menopause)</span></span>
        </label>
        <label className="field">Contraception or HRT (a reminder for you)
          <input list="contraception-options" value={f.contraception ?? ''} placeholder="None" onChange={(e) => set('contraception', e.target.value)} />
          <datalist id="contraception-options">{['The pill', 'Hormonal IUD (e.g. Mirena)', 'Copper IUD', 'Implant', 'Injection', 'Vaginal ring', 'HRT'].map((o) => <option key={o} value={o} />)}</datalist>
        </label>
        {field('Time zone', 'timezone')}
        <button className="btn" style={{ alignSelf: 'flex-start' }}>Save</button>
        {msg && <div style={{ color: 'var(--plum)', fontWeight: 600 }}>{msg}</div>}
      </form>
      <div className="card stack" id="onboarding">
        <h2>Onboarding forms</h2>
        <OnboardingInfo c={c} />
      </div>
      <div className="card stack">
        <h2>Login</h2>
        <div className="small">Email: <b>{c.email}</b></div>
        {welcome && (
          <div className="row" style={{ flexWrap: 'wrap', gap: 10 }}>
            <span className="small">{welcome.sent ? `Welcome email sent ${new Date(welcome.sent).toLocaleDateString('en-AU', { day: 'numeric', month: 'short' })}` : <b>Welcome email not sent yet</b>}</span>
            <button className="btn ghost sm" onClick={sendWelcome}>{welcome.sent ? 'Send it again' : 'Send welcome email'}</button>
          </div>
        )}
        <label className="field">Set a new password for her<input value={pw} minLength={8} onChange={(e) => setPw(e.target.value)} placeholder="At least 8 characters" /></label>
        <button className="btn ghost" style={{ alignSelf: 'flex-start' }} disabled={pw.length < 8} onClick={resetPw}>Change password</button>
        <h2 style={{ marginTop: 16 }}>Pause, archive or delete</h2>
        <div className="small">Right now: {statusPill(f.status)}</div>
        <div className="row" style={{ flexWrap: 'wrap' }}>
          {f.status !== 'active' && <button className="btn ghost" onClick={() => setStatus('active')}>{f.status === 'archived' ? 'Restore' : 'Make active'}</button>}
          {f.status === 'active' && <button className="btn ghost" onClick={() => setStatus('paused')}>Pause</button>}
          {f.status !== 'archived' && <button className="btn ghost" onClick={() => setStatus('archived')}>Archive</button>}
        </div>
        <div className="small">Archived clients move to the Archived filter on your client list. Their history is kept and you can restore them any time.</div>
        {f.status === 'archived' && (
          <div className="stack" style={{ marginTop: 8, padding: 14, borderRadius: 14, background: 'var(--soft, #F4F1EE)' }}>
            <b>Delete permanently</b>
            <div className="small">This removes {first}'s login and all her check-ins, photos, messages and logs. It can't be undone. Type <b>{first}</b> to confirm.</div>
            <label className="field">First name<input value={confirmName} onChange={(e) => setConfirmName(e.target.value)} placeholder={first} /></label>
            <button className="btn ghost" style={{ alignSelf: 'flex-start' }} disabled={confirmName.trim().toLowerCase() !== first.toLowerCase()} onClick={del}>Delete {first} permanently</button>
          </div>
        )}
      </div>
    </div>
  )
}
