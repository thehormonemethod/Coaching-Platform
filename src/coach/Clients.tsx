import { useState } from 'react'
import { currentProtocols, getClients, lastCheckins, useLoad, weightChanges } from '../lib/data'
import { Icon, Loading } from '../components/ui'
import ClientTable, { clientState } from './ClientTable'
import NewClient from './NewClient'
import { CLIENT_TAGS } from '../lib/defaults'

export default function Clients() {
  const [q, setQ] = useState('')
  const [filter, setFilter] = useState('All')
  const [adding, setAdding] = useState(false)
  const [note, setNote] = useState('')
  const { data, reload } = useLoad(async () => {
    const [clients, last, weights, protos] = await Promise.all([getClients(true), lastCheckins(), weightChanges(), currentProtocols()])
    return { clients, last, weights, protos }
  })
  const all = data?.clients ?? []
  const needs = (c: (typeof all)[number]) => clientState(c, data?.last[c.id]).needs
  const match = (c: (typeof all)[number], f: string) => f === 'Archived' ? c.status === 'archived' : c.status !== 'archived' && (
    f === 'All' || (f === 'Paused' ? c.status === 'paused' : f === 'Need you' ? needs(c) : c.tags.includes(f)))
  const filters = ['All', 'Need you', ...CLIENT_TAGS, ...new Set(all.flatMap((c) => c.tags).filter((t) => !CLIENT_TAGS.includes(t))), 'Paused', 'Archived']
  const count = (f: string) => all.filter((c) => match(c, f)).length
  const list = all.filter((c) => match(c, filter) &&
    (c.full_name + ' ' + (c.email ?? '') + ' ' + (c.plan_name ?? '')).toLowerCase().includes(q.toLowerCase()))
  const active = all.filter((c) => c.status === 'active').length
  const needN = count('Need you')
  return (
    <div className="wrap clients-page">
      {note && <div className="toast" role="status" onClick={() => setNote('')}>{note}</div>}
      <div className="between" style={{ flexWrap: 'wrap', gap: 12 }}>
        <div className="row" style={{ gap: 14 }}>
          <span className="page-icon" aria-hidden="true"><Icon name="users" size={22} /></span>
          <div>
            <h1 style={{ fontSize: 34 }}>Clients</h1>
            <div className="small muted">{active} active{needN > 0 && <> · <b style={{ color: 'var(--berry)', fontWeight: 600 }}>{needN} need you this week</b></>}</div>
          </div>
        </div>
        <button className="btn" onClick={() => setAdding(true)}>+ Add client</button>
      </div>
      <div className="fpills" role="tablist" aria-label="Filter clients">
        {filters.filter((f) => f === 'All' || count(f) > 0 || CLIENT_TAGS.includes(f)).map((f) => (
          <button key={f} role="tab" aria-selected={filter === f} className={`fpill ${filter === f ? 'on' : ''}`} onClick={() => setFilter(f)}>
            {f === 'All' ? 'All clients' : f}<span className="fpill-n">{count(f)}</span>
          </button>
        ))}
      </div>
      <div className="card" style={{ padding: 0, overflow: 'hidden' }}>
        <div className="between clients-bar" style={{ flexWrap: 'wrap', gap: 12 }}>
          <label className="searchbox"><Icon name="search" size={17} /><input aria-label="Search clients" placeholder="Search by name, email or plan" value={q} onChange={(e) => setQ(e.target.value)} /></label>
          <span className="small muted">{list.length} {list.length === 1 ? 'client' : 'clients'}{needN > 0 && filter !== 'Need you' && <> · {needN} need you</>}</span>
        </div>
        {data ? <ClientTable clients={list} last={data.last} weights={data.weights} protos={data.protos} /> : <div style={{ padding: 24 }}><Loading /></div>}
      </div>
      {adding && <NewClient onClose={() => setAdding(false)} onDone={(m) => { setAdding(false); setNote(m); reload() }} />}
    </div>
  )
}
