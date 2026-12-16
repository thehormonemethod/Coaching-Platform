import { useState } from 'react'
import { Link } from 'react-router-dom'
import { supabase } from '../lib/supabase'
import { useAuth } from '../lib/auth'
import { getClients, lastCheckins, useLoad, weightChanges } from '../lib/data'
import type { Checkin, Profile, Task } from '../lib/types'
import { ago, greeting, isoDay, nice } from '../lib/dates'
import { Empty, Loading } from '../components/ui'
import ClientTable from './ClientTable'
import AddClient from './AddClient'
import TaskList from './TaskList'

export default function CoachHome() {
  const { profile } = useAuth()
  const [adding, setAdding] = useState(false)
  const { data, reload } = useLoad(async () => {
    const [clients, last, weights, pending, unread, tasks] = await Promise.all([
      getClients(), lastCheckins(), weightChanges(),
      supabase.from('checkins').select('id, client_id, submitted_at').is('reviewed_at', null).order('submitted_at'),
      supabase.from('messages').select('id', { count: 'exact', head: true }).is('read_at', null).neq('sender_id', profile!.id),
      supabase.from('tasks').select('*').is('done_at', null).lte('due_date', isoDay()).order('due_date'),
    ])
    return { clients, last, weights, pending: (pending.data ?? []) as Checkin[], unread: unread.count ?? 0, tasks: (tasks.data ?? []) as Task[] }
  })

  if (!data) return <Loading />
  const byId = Object.fromEntries(data.clients.map((c) => [c.id, c])) as Record<string, Profile>
  const first = (profile?.full_name || 'Sammie').split(' ')[0]
  const active = data.clients.filter((c) => c.status === 'active')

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
        <Link to="/messages" className="card" style={{ textDecoration: 'none', color: 'inherit' }}><p className="kicker">Unread messages</p><div className="stat">{data.unread}</div></Link>
        <Link to="/tasks" className="card" style={{ textDecoration: 'none', color: 'inherit' }}><p className="kicker">Tasks due</p><div className="stat">{data.tasks.length}</div></Link>
      </div>

      <div style={{ display: 'grid', gap: 24, gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 380px), 1fr))', alignItems: 'start' }}>
        <div className="card" style={{ gridColumn: 'span 1', minWidth: 0 }}>
          <div className="between" style={{ marginBottom: 8 }}><h2>Your clients</h2><Link to="/clients" className="small">See all</Link></div>
          <ClientTable clients={active} last={data.last} weights={data.weights} />
        </div>
        <div className="stack" style={{ gap: 24 }}>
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
          <div className="card">
            <div className="between" style={{ marginBottom: 8 }}><h2>Today's tasks</h2><Link to="/tasks" className="small">All tasks</Link></div>
            <TaskList tasks={data.tasks} clients={data.clients} onChange={reload} />
          </div>
        </div>
      </div>
      {adding && <AddClient onClose={() => setAdding(false)} onAdded={reload} />}
    </div>
  )
}
