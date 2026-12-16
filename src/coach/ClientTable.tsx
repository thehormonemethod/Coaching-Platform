import { Link } from 'react-router-dom'
import type { Profile } from '../lib/types'
import { ago } from '../lib/dates'
import { fmtChange } from '../lib/data'
import { Avatar, Empty, statusPill } from '../components/ui'

interface Props {
  clients: Profile[]
  last: Record<string, { submitted_at: string; reviewed_at: string | null }>
  weights: Record<string, { first: number; last: number }>
}

export default function ClientTable({ clients, last, weights }: Props) {
  if (!clients.length) return <Empty>No clients yet. Press “Add client” to invite your first one.</Empty>
  return (
    <div style={{ overflowX: 'auto' }}>
      <div style={{ minWidth: 560 }}>
        {clients.map((c) => {
          const w = weights[c.id]
          const l = last[c.id]
          const overdue = !l || Date.now() - new Date(l.submitted_at).getTime() > 8 * 86400000
          return (
            <Link key={c.id} to={`/clients/${c.id}`} className="item">
              <Avatar name={c.full_name} path={c.avatar_path} />
              <span style={{ flex: '1 1 180px', minWidth: 0 }}>
                <span style={{ display: 'block', fontWeight: 600 }}>{c.full_name || c.email}</span>
                <span className="small muted">{c.plan_name || 'No plan set'}</span>
              </span>
              <span className="small" style={{ flex: '0 0 130px' }}>
                Check-in {l ? ago(l.submitted_at).toLowerCase() : 'not yet'}
              </span>
              <span style={{ flex: '0 0 90px', fontWeight: 600, color: 'var(--plum)' }}>{w ? fmtChange(w.first, w.last) : ''}</span>
              <span style={{ flex: '0 0 120px', textAlign: 'right' }}>
                {c.status !== 'active' ? statusPill(c.status) : l && !l.reviewed_at ? <span className="pill">To review</span> : overdue ? <span className="pill beige">Needs a nudge</span> : <span className="pill brown">On track</span>}
              </span>
            </Link>
          )
        })}
      </div>
    </div>
  )
}
