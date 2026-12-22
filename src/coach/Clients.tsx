import { useState } from 'react'
import { currentProtocols, getClients, lastCheckins, useLoad, weightChanges } from '../lib/data'
import { Loading } from '../components/ui'
import ClientTable from './ClientTable'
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
  const match = (c: (typeof all)[number], f: string) => f === 'Archived' ? c.status === 'archived' : c.status !== 'archived' && (f === 'All' || (f === 'Paused' ? c.status === 'paused' : c.tags.includes(f)))
  const filters = ['All', ...CLIENT_TAGS, ...new Set(all.flatMap((c) => c.tags).filter((t) => !CLIENT_TAGS.includes(t))), 'Paused', 'Archived']
  const list = all.filter((c) => match(c, filter) &&
    (c.full_name + ' ' + (c.email ?? '') + ' ' + (c.plan_name ?? '')).toLowerCase().includes(q.toLowerCase()))
  return (
    <div className="wrap">
      {note && <div className="toast" role="status" onClick={() => setNote('')}>{note}</div>}
      <div className="between"><h1>Clients</h1><button className="btn" onClick={() => setAdding(true)}>+ Add client</button></div>
      <div className="card stack">
        <div className="row" style={{ flexWrap: 'wrap' }}>
          <input aria-label="Search clients" placeholder="Search by name, email or plan" style={{ flex: '3 1 240px' }} value={q} onChange={(e) => setQ(e.target.value)} />
        </div>
        <div className="chips" role="tablist" aria-label="Filter clients">
          {filters.map((f) => <button key={f} role="tab" aria-selected={filter === f} className={`chip ${filter === f ? 'on' : ''}`} onClick={() => setFilter(f)}>{f} <span style={{ opacity: .7 }}>{all.filter((c) => match(c, f)).length}</span></button>)}
        </div>
        {data ? <ClientTable clients={list} last={data.last} weights={data.weights} protos={data.protos} /> : <Loading />}
      </div>
      {adding && <NewClient onClose={() => setAdding(false)} onDone={(m) => { setAdding(false); setNote(m); reload() }} />}
    </div>
  )
}
