import { useEffect, useMemo, useState } from 'react'
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom'
import { supabase } from '../lib/supabase'
import { useAuth } from '../lib/auth'
import { getClients, lastCheckins, useLoad } from '../lib/data'
import type { Answer, Checkin, Message, Profile, Question } from '../lib/types'
import { ago, isoDay, nice } from '../lib/dates'
import { clearUnread, unreadMarks } from '../lib/unread'
import { missedSince } from '../lib/schedule'
import { Avatar, Empty, Icon, Loading } from '../components/ui'
import Chat, { type ChatEvent } from '../components/Chat'
import OnboardingInfo from '../components/OnboardingInfo'
import ClientWorkouts from './ClientWorkouts'
import ClientNutrition from './ClientNutrition'
import { Checkins, Overview, Progress } from './ClientPage'

type Filter = 'all' | 'checkin' | 'unread' | 'missed' | 'quiet' | 'none' | 'ending' | 'tasks'
type Sort = 'unread' | 'recent' | 'name' | 'oldest'
const FILTERS: [Filter, string][] = [['all', 'All clients'], ['checkin', 'New check-ins'], ['unread', 'Unread messages'], ['missed', 'Missing check-ins'], ['quiet', 'No contact in 7 days'], ['none', 'No messages'], ['ending', 'Ending soon'], ['tasks', 'Tasks overdue']]
const SORTS: [Sort, string][] = [['unread', 'Unread first'], ['recent', 'Recent activity'], ['name', 'Client name'], ['oldest', 'Oldest first']]
type Pane = 'checkins' | 'overview' | 'nutrition' | 'workouts' | 'progress'
const PANES: [Pane, string][] = [['checkins', 'Check-ins'], ['overview', 'Overview'], ['progress', 'Progress'], ['nutrition', 'Nutrition'], ['workouts', 'Workouts']]

/** The coach's power centre: every client conversation, with check-ins and workouts arriving in the chat. */
export default function Inbox() {
  const { id } = useParams()
  const nav = useNavigate()
  const [, setParams] = useSearchParams()
  const { profile } = useAuth()
  const me = profile!.id
  const { data, reload } = useLoad(async () => {
    const today = isoDay()
    const [clients, last, { data: msgs }, { data: pending }, { data: tasks }, marks] = await Promise.all([
      getClients(), lastCheckins(),
      supabase.from('messages').select('client_id, sender_id, body, created_at, read_at').order('created_at', { ascending: false }).limit(3000),
      supabase.from('checkins').select('id, client_id, submitted_at').eq('kind', 'checkin').is('reviewed_at', null),
      supabase.from('tasks').select('client_id, due_date').is('done_at', null).lt('due_date', today),
      unreadMarks(),
    ])
    const lastMsg: Record<string, Message> = {}; const unread: Record<string, number> = {}; const bodies: Record<string, string> = {}
    for (const m of (msgs ?? []) as Message[]) {
      if (!lastMsg[m.client_id]) lastMsg[m.client_id] = m
      if (!m.read_at && m.sender_id !== me) unread[m.client_id] = (unread[m.client_id] ?? 0) + 1
      bodies[m.client_id] = (bodies[m.client_id] ?? '') + ' ' + (m.body ?? '').toLowerCase()
    }
    for (const cid of Object.keys(marks)) unread[cid] = unread[cid] || 1
    const newCheckin: Record<string, string> = {}
    for (const c of (pending ?? []) as Checkin[]) newCheckin[c.client_id] = c.submitted_at
    const overdue: Record<string, number> = {}
    for (const t of (tasks ?? []) as { client_id: string | null }[]) if (t.client_id) overdue[t.client_id] = (overdue[t.client_id] ?? 0) + 1
    const missed: Record<string, boolean> = {}
    for (const c of clients) {
      if (c.status !== 'active') continue
      const l = last[c.id]
      missed[c.id] = !!missedSince(c, today, l ? [isoDay(new Date(l.submitted_at))] : [], c.start_date ?? isoDay(new Date(c.created_at)), new Date().getHours())
    }
    return { clients: clients.filter((c) => c.status !== 'archived'), lastMsg, unread, bodies, newCheckin, overdue, missed }
  }, [id])
  useEffect(() => { window.addEventListener('unread-changed', reload); return () => window.removeEventListener('unread-changed', reload) }, [reload])

  const [q, setQ] = useState('')
  const [filter, setFilter] = useState<Filter>('all')
  const [sort, setSort] = useState<Sort>('unread')
  const [menu, setMenu] = useState<'' | 'filter' | 'sort'>('')
  const [pane, setPane] = useState<Pane | null>(null)
  const [info, setInfo] = useState(false)

  const test = useMemo(() => {
    if (!data) return () => false
    const weekAgo = Date.now() - 7 * 86400000
    const daysLeft = (d: string | null) => (d ? (Date.parse(d) - Date.now()) / 86400000 : 999)
    return (c: Profile, f: Filter) => {
      const lm = data.lastMsg[c.id]
      switch (f) {
        case 'all': return true
        case 'checkin': return !!data.newCheckin[c.id]
        case 'unread': return !!data.unread[c.id]
        case 'missed': return !!data.missed[c.id]
        case 'quiet': return !lm || Date.parse(lm.created_at) < weekAgo
        case 'none': return !lm
        case 'ending': { const d = daysLeft(c.end_date); return d >= -1 && d <= 14 }
        case 'tasks': return !!data.overdue[c.id]
      }
    }
  }, [data])

  if (!data) return <Loading />
  const activity = (c: Profile) => [data.lastMsg[c.id]?.created_at ?? '', data.newCheckin[c.id] ?? ''].sort().pop() || ''
  const needle = q.trim().toLowerCase()
  const list = data.clients
    .filter((c) => test(c, filter))
    .filter((c) => !needle || c.full_name.toLowerCase().includes(needle) || (data.bodies[c.id] ?? '').includes(needle))
    .sort((a, b) => {
      if (sort === 'name') return a.full_name.localeCompare(b.full_name)
      if (sort === 'oldest') return (activity(a) || '9').localeCompare(activity(b) || '9')
      if (sort === 'unread') {
        const ua = (data.unread[a.id] ? 2 : 0) + (data.newCheckin[a.id] ? 1 : 0), ub = (data.unread[b.id] ? 2 : 0) + (data.newCheckin[b.id] ? 1 : 0)
        if (ua !== ub) return ub - ua
      }
      return activity(b).localeCompare(activity(a))
    })
  const sel = data.clients.find((c) => c.id === id)
  const cols = ['280px', 'minmax(340px, 1fr)']
  if (sel && pane) cols.push('minmax(0, 1.3fr)')
  if (sel && info) cols.push('260px')

  return (
    <div className={'inbox' + (sel ? ' has-sel' : '')} style={{ gridTemplateColumns: cols.join(' ') }}>
      <section className="inbox-list" aria-label="Conversations">
        <div className="inbox-tools">
          <h1 style={{ fontSize: 28, margin: 0 }}>Messages</h1>
          <label className="hide" htmlFor="inbox-q">Search</label>
          <input id="inbox-q" type="search" placeholder="Search clients or messages" style={{ fontSize: 15 }} value={q} onChange={(e) => setQ(e.target.value)} />
          <div className="row" style={{ gap: 6, position: 'relative' }}>
            <button className={'btn ghost sm' + (filter !== 'all' ? ' on' : '')} aria-expanded={menu === 'filter'} onClick={() => setMenu(menu === 'filter' ? '' : 'filter')}><Icon name="filter" size={16} /> {FILTERS.find((f) => f[0] === filter)![1]}</button>
            <button className="btn ghost sm" aria-expanded={menu === 'sort'} onClick={() => setMenu(menu === 'sort' ? '' : 'sort')}>{SORTS.find((s) => s[0] === sort)![1]}</button>
            {menu && (
              <div className="menu" role="menu">
                {menu === 'filter'
                  ? FILTERS.map(([k, label]) => (
                    <button key={k} role="menuitemradio" aria-checked={filter === k} className={filter === k ? 'on' : ''} onClick={() => { setFilter(k); setMenu('') }}>
                      <span style={{ flex: 1 }}>{label}</span><span className="small muted">{data.clients.filter((c) => test(c, k)).length}</span>
                    </button>))
                  : SORTS.map(([k, label]) => (
                    <button key={k} role="menuitemradio" aria-checked={sort === k} className={sort === k ? 'on' : ''} onClick={() => { setSort(k); setMenu('') }}>{label}</button>))}
              </div>
            )}
          </div>
        </div>
        <div className="inbox-scroll">
          {list.length === 0 && <Empty>{needle || filter !== 'all' ? 'Nobody matches' : 'No clients yet'}</Empty>}
          {list.map((c) => {
            const lm = data.lastMsg[c.id]
            return (
              <Link key={c.id} to={`/messages/${c.id}`} onClick={() => { if (c.id === id) clearUnread(c.id).catch(() => {}) }} className={'item' + (c.id === id ? ' sel' : '')}>
                <Avatar name={c.full_name} path={c.avatar_path} />
                <span style={{ flex: 1, minWidth: 0 }}>
                  <span className="between" style={{ gap: 6 }}><b style={{ whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{c.full_name}</b><span className="small muted" style={{ flex: 'none' }}>{activity(c) ? ago(activity(c)) : ''}</span></span>
                  <span className="small muted" style={{ display: 'block', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{lm ? (lm.sender_id === me ? 'You: ' : '') + (lm.body || 'Sent an attachment') : 'No messages yet'}</span>
                  <span className="row" style={{ gap: 4, flexWrap: 'wrap', marginTop: 4 }}>
                    {data.newCheckin[c.id] && <span className="pill">New check-in</span>}
                    {data.missed[c.id] && <span className="pill brown">Missed check-in</span>}
                    {data.overdue[c.id] && <span className="pill brown">Task overdue</span>}
                  </span>
                </span>
                {data.unread[c.id] ? <span className="badge">{data.unread[c.id]}</span> : null}
              </Link>
            )
          })}
        </div>
      </section>

      <section className="inbox-chat" aria-label="Conversation">
        {sel ? <>
          <div className="inbox-head">
            <Link to="/messages" className="iconbtn inbox-back" aria-label="Back to all messages"><Icon name="back" size={18} /></Link>
            <Avatar name={sel.full_name} path={sel.avatar_path} />
            <Link to={`/clients/${sel.id}`} title="Open full profile" style={{ flex: 1, minWidth: 0, color: 'inherit', textDecoration: 'none', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}><b>{sel.full_name}</b><span className="small muted" style={{ display: 'block' }}>Open profile</span></Link>
            <button className={'btn ghost sm' + (info ? ' on' : '')} aria-pressed={info} onClick={() => setInfo(!info)}><Icon name="doc" size={16} /> Info</button>
            <button className={'btn ghost sm' + (pane ? ' on' : '')} aria-pressed={!!pane} onClick={() => setPane(pane ? null : 'checkins')}>{pane ? 'Hide client' : 'Show client'}</button>
          </div>
          <ChatWithEvents key={sel.id} c={sel} meId={me} onReview={(cid) => { setPane('checkins'); setParams({ c: cid }) }} />
        </> : <div style={{ margin: 'auto' }}><Empty>Pick a client to open your conversation.</Empty></div>}
      </section>

      {sel && pane && (
        <section className="inbox-pane" aria-label={`${sel.full_name}'s dashboard`}>
          <div className="inbox-head" style={{ gap: 4, flexWrap: 'wrap' }}>
            {PANES.map(([k, label]) => <button key={k} className={'btn quiet sm' + (pane === k ? ' on' : '')} aria-pressed={pane === k} onClick={() => setPane(k)}>{label}</button>)}
            <button className="iconbtn" style={{ marginLeft: 'auto' }} aria-label="Hide client" onClick={() => setPane(null)}><Icon name="x" size={18} /></button>
          </div>
          <div className="inbox-scroll" style={{ padding: 16 }}>
            {pane === 'checkins' && <Checkins c={sel} />}
            {pane === 'overview' && <Overview c={sel} />}
            {pane === 'progress' && <Progress c={sel} />}
            {pane === 'nutrition' && <ClientNutrition c={sel} onSaved={() => {}} />}
            {pane === 'workouts' && <ClientWorkouts c={sel} />}
          </div>
        </section>
      )}

      {sel && info && <InfoPanel c={sel} onClose={() => setInfo(false)} onOpen={() => nav(`/clients/${sel.id}/settings`)} />}
    </div>
  )
}

/** The conversation, with check-ins, weigh-ins and finished workouts dropped in as cards by date. */
function ChatWithEvents({ c, meId, onReview }: { c: Profile; meId: string; onReview: (checkinId: string) => void }) {
  const first = c.full_name.split(' ')[0]
  const [events, setEvents] = useState<ChatEvent[]>([])
  useEffect(() => {
    let live = true
    const since = new Date(Date.now() - 90 * 86400000).toISOString()
    Promise.all([
      supabase.from('checkins').select('*').eq('client_id', c.id).neq('kind', 'intake').gte('submitted_at', since).order('submitted_at'),
      supabase.from('workout_logs').select('id, title, done_on, quick, notes, sets, created_at').eq('client_id', c.id).gte('created_at', since),
    ]).then(([{ data: cs }, { data: ws }]) => {
      if (!live) return
      const out: ChatEvent[] = []
      let prevWeight: number | null = null
      for (const x of (cs ?? []) as Checkin[]) {
        if (x.kind === 'weighin') {
          const w = numberFor(x, 'weight')
          const diff = w !== null && prevWeight !== null ? Math.round((w - prevWeight) * 10) / 10 : null
          if (w !== null) prevWeight = w
          out.push({ id: x.id, at: x.submitted_at, node: (
            <div className="event-card">
              <div className="event-top"><span className="icon-chip"><Icon name="chart" size={18} /></span><b style={{ flex: 1 }}>Weekly weigh-in</b><span className="small muted">{nice(x.submitted_at, { weekday: 'short', day: 'numeric', month: 'short' })}</span></div>
              <div className="row" style={{ gap: 8, flexWrap: 'wrap' }}>
                {w !== null && <span className="stat-mini"><b>{w} kg</b>{diff !== null && <span className="small muted">{diff > 0 ? '+' : ''}{diff} kg</span>}</span>}
                {(x.photo_paths?.length ?? 0) > 0 && <span className="stat-mini"><b>{x.photo_paths.length}</b><span className="small muted">photos</span></span>}
              </div>
            </div>) })
        } else {
          const ratings = (x.form_snapshot ?? []).filter((q) => q.type === 'rating' && typeof x.answers[q.id] === 'number').slice(0, 5)
          out.push({ id: x.id, at: x.submitted_at, node: (
            <div className="event-card">
              <div className="event-top"><span className="icon-chip"><Icon name="check" size={18} /></span><b style={{ flex: 1 }}>{first} checked in</b>{x.reviewed_at ? <span className="small muted">Reviewed</span> : <span className="pill">To review</span>}</div>
              {ratings.length > 0 && <div className="row" style={{ gap: 8, flexWrap: 'wrap' }}>{ratings.map((q) => <span key={q.id} className="stat-mini"><b>{String(x.answers[q.id])}/5</b><span className="small muted">{shortLabel(q)}</span></span>)}</div>}
              {typeof x.answers.wins === 'string' && x.answers.wins && <p className="small" style={{ margin: 0 }}><b>Wins:</b> {x.answers.wins}</p>}
              <button className="btn sm" style={{ alignSelf: 'flex-start' }} onClick={() => onReview(x.id)}>{x.reviewed_at ? 'See check-in' : 'Review check-in'}</button>
            </div>) })
        }
      }
      for (const w of (ws ?? []) as { id: string; title: string; done_on: string; quick: boolean; notes: string | null; sets: Record<string, unknown>; created_at: string }[]) {
        const n = Object.keys(w.sets ?? {}).length
        out.push({ id: w.id, at: w.created_at, node: (
          <div className="event-card">
            <div className="event-top"><span className="icon-chip"><Icon name="dumbbell" size={18} /></span><b style={{ flex: 1 }}>Finished {w.title}</b><span className="small muted">{nice(w.done_on, { weekday: 'short', day: 'numeric', month: 'short' })}</span></div>
            <span className="small muted">{w.quick ? 'Ticked as done' : `${n} exercise${n === 1 ? '' : 's'} logged`}</span>
            {w.notes && <p className="small" style={{ margin: 0 }}>“{w.notes}”</p>}
          </div>) })
      }
      setEvents(out)
    })
    return () => { live = false }
  }, [c.id, first]) // eslint-disable-line react-hooks/exhaustive-deps
  return <Chat clientId={c.id} meId={meId} placeholder={`Message ${first}`} compact events={events} />
}

function numberFor(x: Checkin, metric: string): number | null {
  const q = (x.form_snapshot ?? []).find((q) => q.metric === metric)
  const v: Answer | undefined = q ? x.answers[q.id] : undefined
  return typeof v === 'number' ? v : null
}
function shortLabel(q: Question) {
  const l = q.label.replace(/\?$/, '')
  return l.length > 28 ? l.slice(0, 26) + '…' : l
}

/** Their onboarding answers, kept beside you while you work through their dashboard. */
function InfoPanel({ c, onClose, onOpen }: { c: Profile; onClose: () => void; onOpen: () => void }) {
  return (
    <aside className="inbox-info" aria-label="Client info">
      <div className="inbox-head"><b style={{ flex: 1 }}>Info</b><button className="iconbtn" aria-label="Close info" onClick={onClose}><Icon name="x" size={18} /></button></div>
      <div className="inbox-scroll" style={{ padding: 16 }}>
        <div className="stack" style={{ gap: 6, marginBottom: 16 }}>
          <span className="small"><b>Email</b><br />{c.email}</span>
          {c.start_date && <span className="small"><b>Started</b><br />{nice(c.start_date)}</span>}
          {c.end_date && <span className="small"><b>Ends</b><br />{nice(c.end_date)}</span>}
          <span className="small"><b>Cycle</b><br />{c.cycle_off ? 'Not tracking' : 'Tracking her cycle'}</span>
          {c.contraception && <span className="small" style={{ padding: '8px 12px', borderRadius: 10, background: '#F6EBDD' }}><b>Contraception or HRT</b><br />{c.contraception}</span>}
          <button className="linkbtn small" style={{ alignSelf: 'flex-start' }} onClick={onOpen}>Edit details</button>
        </div>
        <p className="kicker" style={{ marginBottom: 10 }}>Onboarding forms</p>
        <OnboardingInfo c={c} />
      </div>
    </aside>
  )
}
