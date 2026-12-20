import { useState } from 'react'
import { Link } from 'react-router-dom'
import { supabase } from '../lib/supabase'
import type { Profile, Task } from '../lib/types'
import { isoDay, nice } from '../lib/dates'
import { Empty, Icon } from '../components/ui'

export default function TaskList({ tasks, clients, onChange, showClient = true }: { tasks: Task[]; clients: Profile[]; onChange: () => void; showClient?: boolean }) {
  const name = (id: string | null) => clients.find((c) => c.id === id)?.full_name
  async function toggle(t: Task) {
    await supabase.from('tasks').update({ done_at: t.done_at ? null : new Date().toISOString() }).eq('id', t.id); onChange()
  }
  async function remove(t: Task) { await supabase.from('tasks').delete().eq('id', t.id); onChange() }
  if (!tasks.length) return <Empty>Nothing due. Nice.</Empty>
  return (
    <div className="list">
      {[...tasks].sort((a, b) => Number(!!a.done_at) - Number(!!b.done_at)).map((t) => (
        <div key={t.id} className="row" style={{ padding: '12px 0' }}>
          <input type="checkbox" checked={!!t.done_at} onChange={() => toggle(t)} aria-label={`Done: ${t.title}`} />
          <span style={{ flex: 1, minWidth: 0, textDecoration: t.done_at ? 'line-through' : 'none', color: t.done_at ? 'var(--muted)' : undefined }}>
            {t.title}
            {showClient && t.client_id && <><br /><Link to={`/clients/${t.client_id}`} className="small">{name(t.client_id)}</Link></>}
          </span>
          <span className="small" style={{ color: t.due_date && t.due_date < isoDay() && !t.done_at ? 'var(--berry)' : 'var(--muted)', fontWeight: 600 }}>
            {t.due_date ? (t.due_date === isoDay() ? 'Today' : nice(t.due_date)) : ''}
          </span>
          <button className="iconbtn" aria-label={`Delete ${t.title}`} onClick={() => remove(t)}><Icon name="trash" size={18} /></button>
        </div>
      ))}
    </div>
  )
}

export function AddTask({ clients, clientId, onAdded }: { clients: Profile[]; clientId?: string; onAdded: () => void }) {
  const [f, setF] = useState({ title: '', client_id: clientId ?? '', due_date: isoDay() })
  async function add(e: React.FormEvent) {
    e.preventDefault()
    if (!f.title.trim()) return
    await supabase.from('tasks').insert({ title: f.title.trim(), client_id: f.client_id || null, due_date: f.due_date || null })
    setF({ ...f, title: '' }); onAdded()
  }
  return (
    <form onSubmit={add} style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
      <label className="hide" htmlFor="t-title">Task</label>
      <input id="t-title" placeholder="Add a task" style={{ flex: '3 1 220px' }} value={f.title} onChange={(e) => setF({ ...f, title: e.target.value })} />
      {!clientId && (
        <select aria-label="Client" style={{ flex: '1 1 160px' }} value={f.client_id} onChange={(e) => setF({ ...f, client_id: e.target.value })}>
          <option value="">No client</option>
          {clients.map((c) => <option key={c.id} value={c.id}>{c.full_name}</option>)}
        </select>
      )}
      <input aria-label="Due date" type="date" style={{ flex: '1 1 150px' }} value={f.due_date} onChange={(e) => setF({ ...f, due_date: e.target.value })} />
      <button className="btn">Add</button>
    </form>
  )
}
