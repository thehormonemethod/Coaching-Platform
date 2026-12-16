import { useParams, Link } from 'react-router-dom'
import { supabase } from '../lib/supabase'
import { useAuth } from '../lib/auth'
import { getClients, useLoad } from '../lib/data'
import type { Message } from '../lib/types'
import { ago } from '../lib/dates'
import { Avatar, Empty, Loading } from '../components/ui'
import Chat from '../components/Chat'

export default function Inbox() {
  const { id } = useParams()
  const { profile } = useAuth()
  const { data } = useLoad(async () => {
    const [clients, { data: msgs }] = await Promise.all([getClients(), supabase.from('messages').select('client_id, sender_id, body, created_at, read_at').order('created_at', { ascending: false }).limit(2000)])
    const last: Record<string, Message> = {}; const unread: Record<string, number> = {}
    for (const m of (msgs ?? []) as Message[]) {
      if (!last[m.client_id]) last[m.client_id] = m
      if (!m.read_at && m.sender_id !== profile!.id) unread[m.client_id] = (unread[m.client_id] ?? 0) + 1
    }
    const sorted = [...clients].sort((a, b) => (last[b.id]?.created_at ?? '').localeCompare(last[a.id]?.created_at ?? ''))
    return { clients: sorted, last, unread }
  }, [id])
  if (!data) return <Loading />
  const sel = data.clients.find((c) => c.id === id)
  return (
    <div className="wrap">
      <h1>Messages</h1>
      <div style={{ display: 'grid', gap: 24, gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 300px), 1fr))', alignItems: 'start' }}>
        <div className="card tight">
          {data.clients.length === 0 && <Empty>No clients yet</Empty>}
          {data.clients.map((c) => (
            <Link key={c.id} to={`/messages/${c.id}`} className="item" style={c.id === id ? { background: 'var(--petal)', borderRadius: 16 } : undefined}>
              <Avatar name={c.full_name} path={c.avatar_path} />
              <span style={{ flex: 1, minWidth: 0 }}>
                <b>{c.full_name}</b>
                <span className="small muted" style={{ display: 'block', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{data.last[c.id]?.body || 'No messages yet'}</span>
              </span>
              <span style={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-end', gap: 4 }}>
                <span className="small muted">{data.last[c.id] ? ago(data.last[c.id].created_at) : ''}</span>
                {data.unread[c.id] ? <span className="badge">{data.unread[c.id]}</span> : null}
              </span>
            </Link>
          ))}
        </div>
        <div className="card" style={{ gridColumn: 'span 2' }}>
          {sel ? <><h2 style={{ marginBottom: 16 }}>{sel.full_name}</h2><Chat key={sel.id} clientId={sel.id} meId={profile!.id} /></> : <Empty>Pick a client to open your conversation.</Empty>}
        </div>
      </div>
    </div>
  )
}
