import { Link } from 'react-router-dom'
import { supabase } from '../lib/supabase'
import { useLoad } from '../lib/data'
import { callTime, minutesOf, type Call } from '../lib/booking'
import type { Profile } from '../lib/types'
import { Icon } from '../components/ui'

/** Booked calls on the Overview. Hidden when there are none, since calls are only now and then. */
export default function UpcomingCalls({ clients }: { clients: Record<string, Profile> }) {
  const { data } = useLoad(async () => (await supabase.from('calls').select('*').eq('status', 'booked').gt('ends_at', new Date().toISOString()).order('starts_at').limit(5)).data as Call[] | null)
  if (!data?.length) return null
  return (
    <div className="card">
      <div className="between" style={{ marginBottom: 8 }}><h2>Upcoming calls</h2><Link to="/calendar" className="small">Open calendar</Link></div>
      {data.map((c) => (
        <Link key={c.id} to="/calendar" className="item"><span className="icon-chip"><Icon name="calendar" /></span>
          <span style={{ flex: 1, minWidth: 0 }}><b>{clients[c.client_id]?.full_name ?? 'Client'}</b><br /><span className="small muted">{c.type_name}, {minutesOf(c)} min</span></span><span className="small muted">{callTime(c.starts_at)}</span></Link>
      ))}
    </div>
  )
}
