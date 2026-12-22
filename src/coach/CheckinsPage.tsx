import { Link } from 'react-router-dom'
import { supabase } from '../lib/supabase'
import { getClients, useLoad } from '../lib/data'
import type { Checkin } from '../lib/types'
import { ago, nice } from '../lib/dates'
import { Avatar, Empty, Loading } from '../components/ui'

export default function CheckinsPage() {
  const { data } = useLoad(async () => {
    const [clients, pending, recent] = await Promise.all([
      getClients(true),
      supabase.from('checkins').select('id, client_id, submitted_at').neq('kind', 'weighin').is('reviewed_at', null).order('submitted_at'),
      supabase.from('checkins').select('id, client_id, submitted_at, reviewed_at').neq('kind', 'weighin').not('reviewed_at', 'is', null).order('reviewed_at', { ascending: false }).limit(30),
    ])
    return { clients, pending: (pending.data ?? []) as Checkin[], recent: (recent.data ?? []) as Checkin[] }
  })
  if (!data) return <Loading />
  const who = (id: string) => data.clients.find((c) => c.id === id)
  const row = (c: Checkin, label: string) => {
    const p = who(c.client_id)
    return (
      <Link key={c.id} to={`/clients/${c.client_id}/checkins?c=${c.id}`} className="item">
        <Avatar name={p?.full_name ?? '?'} path={p?.avatar_path} />
        <span style={{ flex: 1 }}><b>{p?.full_name}</b><br /><span className="small muted">{label}</span></span>
        <span className="small">{nice(c.submitted_at, { weekday: 'short', day: 'numeric', month: 'short' })}</span>
      </Link>
    )
  }
  return (
    <div className="wrap" style={{ maxWidth: 900 }}>
      <h1>Check-ins</h1>
      <div className="card"><h2 style={{ marginBottom: 8 }}>Waiting for your review</h2>
        {data.pending.length ? data.pending.map((c) => row(c, `Sent ${ago(c.submitted_at).toLowerCase()}`)) : <Empty>All caught up 🤎</Empty>}
      </div>
      <div className="card"><h2 style={{ marginBottom: 8 }}>Recently reviewed</h2>
        {data.recent.length ? data.recent.map((c) => row(c, `Reviewed ${ago(c.reviewed_at).toLowerCase()}`)) : <Empty>Nothing yet</Empty>}
      </div>
      <p className="small muted">Want to change the questions? Go to <Link to="/forms">Check-in forms</Link>.</p>
    </div>
  )
}
