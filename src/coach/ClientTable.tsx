import { useState } from 'react'
import { Link } from 'react-router-dom'
import type { Profile } from '../lib/types'
import { ago, nice } from '../lib/dates'
import { fmtChange } from '../lib/data'
import ClientAppView from './ClientAppView'
import { Avatar, Empty, Icon } from '../components/ui'
import { TAG_COLOURS } from '../lib/defaults'

interface Props {
  clients: Profile[]
  last: Record<string, { submitted_at: string; reviewed_at: string | null }>
  weights: Record<string, { first: number; last: number }>
  protos?: Record<string, { ends_on: string | null }>
}

const DAY = 86400000

/** Where a client is at: the same rule drives the status pill and the "need you" count. */
export function clientState(c: Profile, l?: { submitted_at: string; reviewed_at: string | null }) {
  if (c.status === 'paused') return { key: 'paused', label: 'Paused', needs: false }
  if (c.status === 'archived') return { key: 'archived', label: 'Archived', needs: false }
  if (l && !l.reviewed_at) return { key: 'review', label: 'To review', needs: true }
  const every = Math.max(1, c.checkin_every || 1) * 7
  if (!l || Date.now() - new Date(l.submitted_at).getTime() > (every + 1) * DAY) return { key: 'nudge', label: 'Needs a nudge', needs: true }
  return { key: 'ok', label: 'On track', needs: false }
}

const cadence = (c: Profile) => (c.checkin_every > 1 ? `Every ${c.checkin_every} weeks` : 'Weekly')

export default function ClientTable({ clients, last, weights, protos = {} }: Props) {
  const [viewing, setViewing] = useState<Profile | null>(null)
  if (!clients.length) return <Empty>No clients here. Press “Add client” to invite your first one.</Empty>
  return (
    <div className="ctable" role="table" aria-label="Clients">
      <div className="ctable-line ctable-head"><div className="ctable-row" role="row">
        <span role="columnheader">Client</span><span role="columnheader">Status</span><span role="columnheader">Last check-in</span>
        <span role="columnheader">Weight</span><span role="columnheader">Protocol ends</span><span role="columnheader">Coaching ends</span>
      </div><span className="ctable-eye" aria-hidden="true">App</span></div>
      {clients.map((c) => {
        const w = weights[c.id]
        const l = last[c.id]
        const st = clientState(c, l)
        const every = Math.max(1, c.checkin_every || 1) * 7
        const days = l ? (Date.now() - new Date(l.submitted_at).getTime()) / DAY : null
        const fill = days == null ? 0 : Math.min(100, (days / every) * 100)
        const late = days == null || days > every + 1
        const drop = w ? w.last - w.first : 0
        return (
          <div key={c.id} className="ctable-line">
          <Link to={`/clients/${c.id}`} className="ctable-row" role="row">
            <span className="ctable-client" role="cell">
              <Avatar name={c.full_name} path={c.avatar_path} />
              <span style={{ minWidth: 0 }}>
                <span className="ctable-name">{c.full_name || c.email}</span>
                <span className="ctable-sub">{c.plan_name || 'No plan set'} · {cadence(c)}</span>
                {c.tags.length > 0 && <span className="ctable-tags">{c.tags.map((t) => <span key={t} className="ctable-tag" style={{ background: TAG_COLOURS[t]?.[0] ?? 'var(--blush)', color: TAG_COLOURS[t]?.[1] ?? 'var(--plum)' }}>{t}</span>)}</span>}
              </span>
            </span>
            <span role="cell"><span className={`spill ${st.key}`}><i />{st.label}</span></span>
            <span role="cell">
              <span className={`ctable-when ${late ? 'late' : ''}`}>{l ? ago(l.submitted_at) : 'Not yet'}</span>
              <span className="ctable-bar" aria-hidden="true"><i className={late ? 'late' : ''} style={{ width: `${late ? 100 : fill}%` }} /></span>
            </span>
            <span role="cell">
              {w ? <><span className="ctable-num">{Math.round(w.last * 10) / 10} kg</span><span className="ctable-sub">{drop === 0 ? 'No change' : `${fmtChange(w.first, w.last)} since start`}</span></> : <span className="ctable-sub">No weigh-ins</span>}
            </span>
            <span role="cell" className="ctable-date">{protos[c.id]?.ends_on ? nice(protos[c.id]!.ends_on) : <span className="ctable-sub">Not set</span>}</span>
            <span role="cell" className="ctable-date">{c.end_date ? nice(c.end_date) : <span className="ctable-sub">Not set</span>}</span>
          </Link>
          <span className="ctable-eye">{c.status !== 'archived' && <button className="iconbtn" aria-label={`See ${c.full_name || c.email}'s app`} title="See their app" onClick={() => setViewing(c)}><Icon name="eye" /></button>}</span>
          </div>
        )
      })}
      {viewing && <ClientAppView client={viewing} onClose={() => setViewing(null)} />}
    </div>
  )
}
