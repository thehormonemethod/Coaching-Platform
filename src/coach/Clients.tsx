import { useState } from 'react'
import { currentProtocols, getClients, lastCheckins, useLoad, weightChanges } from '../lib/data'
import { Loading } from '../components/ui'
import ClientTable from './ClientTable'
import AddClient from './AddClient'

export default function Clients() {
  const [q, setQ] = useState('')
  const [status, setStatus] = useState('active')
  const [adding, setAdding] = useState(false)
  const { data, reload } = useLoad(async () => {
    const [clients, last, weights, protos] = await Promise.all([getClients(true), lastCheckins(), weightChanges(), currentProtocols()])
    return { clients, last, weights, protos }
  })
  const list = (data?.clients ?? []).filter((c) => (status === 'all' || c.status === status) &&
    (c.full_name + ' ' + (c.email ?? '') + ' ' + (c.plan_name ?? '')).toLowerCase().includes(q.toLowerCase()))
  return (
    <div className="wrap">
      <div className="between"><h1>Clients</h1><button className="btn" onClick={() => setAdding(true)}>+ Add client</button></div>
      <div className="card stack">
        <div className="row" style={{ flexWrap: 'wrap' }}>
          <input aria-label="Search clients" placeholder="Search by name, email or plan" style={{ flex: '3 1 240px' }} value={q} onChange={(e) => setQ(e.target.value)} />
          <select aria-label="Status" style={{ flex: '1 1 140px' }} value={status} onChange={(e) => setStatus(e.target.value)}>
            <option value="active">Active</option><option value="paused">Paused</option><option value="archived">Archived</option><option value="all">Everyone</option>
          </select>
        </div>
        {data ? <ClientTable clients={list} last={data.last} weights={data.weights} protos={data.protos} /> : <Loading />}
      </div>
      {adding && <AddClient onClose={() => setAdding(false)} onAdded={reload} />}
    </div>
  )
}
