import { useState } from 'react'
import { Link } from 'react-router-dom'
import type { Profile } from '../lib/types'
import { ago } from '../lib/dates'
import { fmtChange } from '../lib/data'
import { nice } from '../lib/dates'
import ClientAppView from './ClientAppView'
import { Avatar, Empty, Icon, statusPill } from '../components/ui'
import { TAG_COLOURS } from '../lib/defaults'

interface Props {
  clients: Profile[]
  last: Record<string, { submitted_at: string; reviewed_at: string | null }>
  weights: Record<string, { first: number; last: number }>
  protos?: Record<string, { ends_on: string | null }>
}

export default function ClientTable({ clients, last, weights, protos = {} }: Props) {
  const [viewing, setViewing] = useState<Profile | null>(null)
  if (!clients.length) return <Empty>No clients yet. Press “Add client” to invite your first one.</Empty>
  return (
    <div style={{ overflowX: 'auto' }}>
      <div style={{ minWidth: 860 }}>
        <div className="row small" style={{ padding: '4px 4px 10px', fontWeight: 700, letterSpacing: '.1em', textTransform: 'uppercase', fontSize: 12, color: 'var(--muted)', gap: 14 }}>
          <span style={{ flex: '1 1 224px' }}>Client</span><span style={{ flex: '0 0 130px' }}>Last check-in</span><span style={{ flex: '0 0 90px' }}>Change</span>
          <span style={{ flex: '0 0 110px' }}>Protocol ends</span><span style={{ flex: '0 0 110px' }}>Coaching ends</span><span style={{ flex: '0 0 120px', textAlign: 'right' }}>Status</span><span style={{ flex: '0 0 44px', textAlign: 'center' }}>App</span>
        </div>
        {clients.map((c) => {
          const w = weights[c.id]
          const l = last[c.id]
          const overdue = !l || Date.now() - new Date(l.submitted_at).getTime() > 8 * 86400000
          return (
            <div key={c.id} className="client-row">
            <Link to={`/clients/${c.id}`} className="item">
              <Avatar name={c.full_name} path={c.avatar_path} />
              <span style={{ flex: '1 1 180px', minWidth: 0 }}>
                <span style={{ display: 'block', fontWeight: 600 }}>{c.full_name || c.email}</span>
                <span className="small muted">{c.plan_name || 'No plan set'}</span>
                {c.tags.length > 0 && <span style={{ display: 'flex', gap: 4, flexWrap: 'wrap', marginTop: 4 }}>{c.tags.map((t) => <span key={t} className="pill" style={{ fontSize: 12, padding: '1px 9px', background: TAG_COLOURS[t]?.[0] ?? 'var(--blush)', color: TAG_COLOURS[t]?.[1] ?? 'var(--ink)' }}>{t}</span>)}</span>}
              </span>
              <span className="small" style={{ flex: '0 0 130px' }}>
                {l ? ago(l.submitted_at) : 'Not yet'}
              </span>
              <span style={{ flex: '0 0 90px', fontWeight: 600, color: 'var(--plum)' }}>{w ? fmtChange(w.first, w.last) : ''}</span>
              <span className="small" style={{ flex: '0 0 110px' }}>{protos[c.id]?.ends_on ? nice(protos[c.id]!.ends_on) : 'Not set'}</span>
              <span className="small" style={{ flex: '0 0 110px' }}>{c.end_date ? nice(c.end_date) : 'Not set'}</span>
              <span style={{ flex: '0 0 120px', textAlign: 'right' }}>
                {c.status !== 'active' ? statusPill(c.status) : l && !l.reviewed_at ? <span className="pill">To review</span> : overdue ? <span className="pill beige">Needs a nudge</span> : <span className="pill brown">On track</span>}
              </span>
            </Link>
            {c.status === 'archived' ? <span style={{ flex: '0 0 44px' }} />
              : <button className="iconbtn" aria-label={`See ${c.full_name || c.email}'s app`} title="See their app" style={{ flex: 'none', color: 'var(--berry)' }} onClick={() => setViewing(c)}><Icon name="eye" /></button>}
            </div>
          )
        })}
      </div>
      {viewing && <ClientAppView client={viewing} onClose={() => setViewing(null)} />}
    </div>
  )
}
