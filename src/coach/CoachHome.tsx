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
import ClientTable from './ClientTable'
import AddClient from './AddClient'
import TaskList from './TaskList'

export default function CoachHome() {
  const { profile } = useAuth()
  const [adding, setAdding] = useState(false)
  const [nudged, setNudged] = useState<string[]>([])
  const { data, reload } = useLoad(async () => {
    const [clients, last, weights, pending, unread, tasks, protos] = await Promise.all([
      getClients(), lastCheckins(), weightChanges(),
      supabase.from('checkins').select('id, client_id, submitted_at').is('reviewed_at', null).order('submitted_at'),
      supabase.from('messages').select('id', { count: 'exact', head: true }).is('read_at', null).neq('sender_id', profile!.id),
      supabase.from('tasks').select('*').or(`done_at.is.null,done_at.gte.${startOfTodayIso()}`).lte('due_date', isoDay()).order('due_date'),
      currentProtocols(),
    ])
    return { clients, last, weights, pending: (pending.data ?? []) as Checkin[], unread: unread.count ?? 0, tasks: (tasks.data ?? []) as Task[], protos }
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
  const soon = ending.filter((e) => e.days <= 14 && e.days >= -7).sort((a, b) => a.days - b.days)

  return (
    <div className="wrap">
      <div className="between" style={{ alignItems: 'flex-end' }}>
        <div>
          <p className="kicker">{nice(new Date().toISOString(), { weekday: 'long', day: 'numeric', month: 'long' })}</p>
          <h1 style={{ marginTop: 8 }}>{greeting()}, <em className="accent">{first}</em></h1>
        </div>
        <button className="btn" onClick={() => setAdding(true)}>+ Add client</button>
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(190px, 1fr))', gap: 16 }}>
        <Link to="/clients" className="card" style={{ textDecoration: 'none', color: 'inherit' }}><p className="kicker">Active clients</p><div className="stat">{active.length}</div></Link>
        <Link to="/checkins" className="card" style={{ textDecoration: 'none', color: 'inherit' }}><p className="kicker">Check-ins to review</p><div className="stat">{data.pending.length}</div></Link>
        <a href="#missed" className="card" style={{ textDecoration: 'none', color: 'inherit' }}><p className="kicker">Missed check-ins</p><div className="stat">{missed.length}</div></a>
        <div className="card"><p className="kicker">Ending in 14 days</p><div className="stat">{soon.filter((e) => e.days >= 0).length}</div></div>
        <Link to="/tasks" className="card" style={{ textDecoration: 'none', color: 'inherit' }}><p className="kicker">Tasks due</p><div className="stat">{data.tasks.filter((t) => !t.done_at).length}</div></Link>
      </div>

      <div style={{ display: 'grid', gap: 24, gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 300px), 1fr))', alignItems: 'start' }}>
        <div className="card">
          <h2 style={{ marginBottom: 8 }}>Check-ins to review</h2>
          {data.pending.length === 0 ? <Empty>All caught up 🤎</Empty> : data.pending.map((c) => (
            <Link key={c.id} to={`/clients/${c.client_id}/checkins?c=${c.id}`} className="item">
              <span className="dot on" style={{ width: 10, height: 10 }} />
              <span style={{ flex: 1 }}><b>{byId[c.client_id]?.full_name ?? 'Client'}</b><br /><span className="small muted">Sent {ago(c.submitted_at).toLowerCase()}</span></span>
              <span style={{ color: 'var(--berry)', fontWeight: 600 }}>Review</span>
            </Link>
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
        <div className="card">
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
      {adding && <AddClient onClose={() => setAdding(false)} onAdded={reload} />}
    </div>
  )
}
