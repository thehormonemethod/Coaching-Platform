import { useState } from 'react'
import { Link } from 'react-router-dom'
import { callFn, supabase } from '../lib/supabase'
import { missedSince } from '../lib/schedule'
import { useAuth } from '../lib/auth'
import { currentProtocols, daysUntil, getClients, lastCheckins, useLoad, weightChanges } from '../lib/data'
import { Icon } from '../components/ui'
import type { Checkin, Profile, Task } from '../lib/types'
import { ago, greeting, isoDay, nice, startOfTodayIso } from '../lib/dates'
import { Empty, Loading } from '../components/ui'
import ActivityFeed from './ActivityFeed'
import { setReviewedQuietly } from '../lib/reviews'
import { unreadMarks } from '../lib/unread'
import ClientTable from './ClientTable'
import NewClient from './NewClient'
import UpcomingCalls from './UpcomingCalls'
import TaskList from './TaskList'

export default function CoachHome() {
  const { profile } = useAuth()
  const [adding, setAdding] = useState(false)
  const [note, setNote] = useState('')
  const [ticked, setTicked] = useState<Checkin[]>([]) // reviewed just now, kept in the list so she can undo
  const [nudged, setNudged] = useState<string[]>([])
  const { data, reload } = useLoad(async () => {
    const [clients, last, weights, pending, unread, tasks, protos, marks] = await Promise.all([
      getClients(), lastCheckins(), weightChanges(),
      supabase.from('checkins').select('id, client_id, submitted_at').eq('kind', 'checkin').is('reviewed_at', null).order('submitted_at'),
      supabase.from('messages').select('id', { count: 'exact', head: true }).is('read_at', null).neq('sender_id', profile!.id),
      supabase.from('tasks').select('*').or(`done_at.is.null,done_at.gte.${startOfTodayIso()}`).lte('due_date', isoDay()).order('due_date'),
      currentProtocols(), unreadMarks(),
    ])
    return { clients, last, weights, pending: (pending.data ?? []) as Checkin[], unread: (unread.count ?? 0) + Object.keys(marks).length, tasks: (tasks.data ?? []) as Task[], protos }
  })

  if (!data) return <Loading />
  const byId = Object.fromEntries(data.clients.map((c) => [c.id, c])) as Record<string, Profile>
  const first = (profile?.full_name || 'Sammie').split(' ')[0]
  const active = data.clients.filter((c) => c.status === 'active')
  const ending: { key: string; client: Profile; what: string; days: number; icon: string; to: string }[] = []
  for (const c of active) {
    const p = data.protos[c.id]
    if (p?.ends_on) ending.push({ key: 'p' + p.id, client: c, what: `Protocol ends ${nice(p.ends_on)}`, days: daysUntil(p.ends_on), icon: 'doc', to: `/clients/${c.id}/protocols` })
    if (c.end_date) ending.push({ key: 'c' + c.id, client: c, what: `Coaching ends ${nice(c.end_date)}`, days: daysUntil(c.end_date), icon: 'leaf', to: `/clients/${c.id}/settings` })
  }
  const today = isoDay()
  const missed = active.flatMap((c) => {
    const last = data.last[c.id]
    const m = missedSince(c, today, last ? [isoDay(new Date(last.submitted_at))] : [], c.start_date ?? isoDay(new Date(c.created_at)), new Date().getHours())
    return m ? [{ client: c, ...m }] : []
  }).sort((a, b) => b.days - a.days)
  async function nudge(c: Profile) {
    const first = c.full_name.split(' ')[0]
    const { data: msg } = await supabase.from('messages').insert({ client_id: c.id, body: `Hey ${first}, just checking in 🤎 Your check-in is waiting for you whenever you're ready.`, kind: 'text' }).select().single()
    if (msg) callFn('notify', { message_id: msg.id }).catch(() => {})
    setNudged((n) => [...n, c.id])
  }
  async function tick(c: Checkin, on: boolean) {
    try {
      await setReviewedQuietly(c.id, on)
      setTicked((t) => (on ? [...t, c] : t.filter((x) => x.id !== c.id))); reload()
    } catch (e) { setNote((e as Error).message) }
  }
  const isTicked = (c: Checkin) => ticked.some((x) => x.id === c.id)
  const waiting = data.pending.filter((c) => !isTicked(c))
  const reviewRows = [...waiting, ...ticked].sort((a, b) => a.submitted_at.localeCompare(b.submitted_at))
  const soon = ending.filter((e) => e.days <= 14 && e.days >= -7).sort((a, b) => a.days - b.days)

  return (
    <div className="wrap">
      {note && <div className="toast" role="status" onClick={() => setNote('')}>{note}</div>}
      <div className="between" style={{ alignItems: 'flex-end' }}>
        <div>
          <p className="kicker">{nice(new Date().toISOString(), { weekday: 'long', day: 'numeric', month: 'long' })}</p>
          <h1 style={{ marginTop: 8 }}>{greeting()}, <em className="accent">{first}</em></h1>
        </div>
        <button className="btn" onClick={() => setAdding(true)}>+ Add client</button>
      </div>

      <div className="card">
        <h2>Needs attention</h2>
        <div className="attn">
          <Link to="/checkins" className="attn-tile"><span className="icon-chip"><Icon name="check" size={20} /></span><span><b>{waiting.length}</b>Check-ins to review</span></Link>
          <a href="#missed" className="attn-tile"><span className="icon-chip"><Icon name="bell" size={20} /></span><span><b>{missed.length}</b>Missed check-ins</span></a>
          <a href="#ending" className="attn-tile"><span className="icon-chip"><Icon name="calendar" size={20} /></span><span><b>{soon.filter((e) => e.days >= 0).length}</b>Ending in 14 days</span></a>
          <Link to="/tasks" className="attn-tile"><span className="icon-chip"><Icon name="list" size={20} /></span><span><b>{data.tasks.filter((t) => !t.done_at).length}</b>Tasks today</span></Link>
          <Link to="/clients" className="attn-tile"><span className="icon-chip"><Icon name="user" size={20} /></span><span><b>{active.length}</b>Active clients</span></Link>
        </div>
      </div>

      <ActivityFeed clients={byId} />

      <div className="masonry">
        <UpcomingCalls clients={byId} />
        <div className="card">
          <h2 style={{ marginBottom: 8 }}>Check-ins to review</h2>
          {reviewRows.length === 0 ? <Empty>All caught up 🤎</Empty> : reviewRows.map((c) => (
            <div key={c.id} className="item" style={{ flexWrap: 'wrap', rowGap: 8 }}>
              <span className={isTicked(c) ? 'dot' : 'dot on'} style={{ width: 10, height: 10, flex: 'none' }} />
              <Link to={`/clients/${c.client_id}/checkins?c=${c.id}`} style={{ flex: '1 1 110px', minWidth: 0, color: 'inherit', textDecoration: 'none' }}><b>{byId[c.client_id]?.full_name ?? 'Client'}</b><br /><span className="small muted">Sent {ago(c.submitted_at).toLowerCase()}</span></Link>
              {isTicked(c) ? <span className="small muted">Reviewed <button className="linkbtn small" onClick={() => tick(c, false)}>Undo</button></span> : (
                <span className="row" style={{ gap: 8 }}>
                  <button className="btn quiet sm" title="Ticks it off without sending anything" onClick={() => tick(c, true)}>Mark reviewed</button>
                  <Link to={`/clients/${c.client_id}/checkins?c=${c.id}`} className="btn sm">Review</Link>
                </span>
              )}
            </div>
          ))}
        </div>
        <div className="card" id="missed">
          <div className="between" style={{ marginBottom: 8 }}><h2>Missed check-ins</h2><span className="small muted">Past their due day</span></div>
          {missed.length === 0 ? <Empty>Everyone's on track 🤎</Empty> : missed.map((m) => (
            <div key={m.client.id} className="item">
              <Link to={`/clients/${m.client.id}`} style={{ flex: 1, minWidth: 0, color: 'inherit', textDecoration: 'none' }}><b>{m.client.full_name}</b><br /><span className="small muted">Due {nice(m.due + 'T12:00:00', { weekday: 'short', day: 'numeric', month: 'short' })} · {m.days} day{m.days === 1 ? '' : 's'} ago</span></Link>
              {nudged.includes(m.client.id) ? <span className="small muted">Nudged</span> : <button className="btn quiet sm" onClick={() => nudge(m.client)}>Nudge</button>}
            </div>
          ))}
        </div>
        <div className="card" id="ending">
          <div className="between" style={{ marginBottom: 8 }}><h2>Ending soon</h2><span className="small muted">Next 14 days</span></div>
          {soon.length === 0 ? <Empty>Nothing ending soon</Empty> : soon.map((e) => (
            <Link key={e.key} to={e.to} className="item">
              <span style={{ width: 40, height: 40, borderRadius: 12, background: e.icon === 'doc' ? 'var(--cream)' : 'var(--petal)', color: e.icon === 'doc' ? 'var(--chocolate)' : 'var(--plum)', display: 'flex', alignItems: 'center', justifyContent: 'center', flex: 'none' }}><Icon name={e.icon} /></span>
              <span style={{ flex: 1, minWidth: 0 }}><b>{e.client.full_name}</b><br /><span className="small muted">{e.what}</span></span>
              <span className="pill" style={e.days <= 4 ? { background: 'var(--berry)', color: '#fff' } : undefined}>{e.days < 0 ? 'Ended' : e.days === 0 ? 'Today' : `${e.days} day${e.days === 1 ? '' : 's'}`}</span>
            </Link>
          ))}
        </div>
        <div className="card">
          <div className="between" style={{ marginBottom: 8 }}><h2>Today's tasks</h2><Link to="/tasks" className="small">All tasks</Link></div>
          <TaskList tasks={data.tasks} clients={data.clients} onChange={reload} />
        </div>
      </div>

      <div className="card" style={{ minWidth: 0 }}>
        <div className="between" style={{ marginBottom: 8 }}><h2>Your clients</h2><Link to="/clients" className="small">See all</Link></div>
        <ClientTable clients={active} last={data.last} weights={data.weights} protos={data.protos} />
      </div>
      {adding && <NewClient onClose={() => setAdding(false)} onDone={(m) => { setAdding(false); setNote(m); reload() }} />}
    </div>
  )
}
