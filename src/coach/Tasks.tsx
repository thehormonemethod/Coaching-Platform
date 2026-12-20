import { useState } from 'react'
import { supabase } from '../lib/supabase'
import { getClients, useLoad } from '../lib/data'
import { startOfTodayIso } from '../lib/dates'
import type { Task } from '../lib/types'
import { Loading } from '../components/ui'
import TaskList, { AddTask } from './TaskList'

export default function Tasks() {
  const [showDone, setShowDone] = useState(false)
  const { data, reload } = useLoad(async () => {
    let q = supabase.from('tasks').select('*').order('due_date', { nullsFirst: false })
    // Tasks finished today stay on the list, crossed out, until midnight.
    if (!showDone) q = q.or(`done_at.is.null,done_at.gte.${startOfTodayIso()}`)
    const [{ data: tasks }, clients] = await Promise.all([q, getClients(true)])
    return { tasks: (tasks ?? []) as Task[], clients }
  }, [showDone])
  return (
    <div className="wrap" style={{ maxWidth: 860 }}>
      <h1>Tasks</h1>
      <div className="card stack">
        {data ? <AddTask clients={data.clients} onAdded={reload} /> : null}
        <label className="row small"><input type="checkbox" checked={showDone} onChange={(e) => setShowDone(e.target.checked)} />Show finished tasks</label>
        {data ? <TaskList tasks={data.tasks} clients={data.clients} onChange={reload} /> : <Loading />}
      </div>
    </div>
  )
}
