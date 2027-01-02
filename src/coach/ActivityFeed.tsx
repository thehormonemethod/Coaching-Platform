import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { ACTIVITY_DAYS, recentActivity, type Activity, type ActivityKind } from '../lib/activity'
import { useLoad } from '../lib/data'
import { addDays, isoDay, nice } from '../lib/dates'
import type { Profile } from '../lib/types'
import { Empty, Icon, Loading } from '../components/ui'

const KINDS: ['all' | ActivityKind, string, string][] = [['all', 'All', 'Nothing logged in the last 7 days'], ['workout', 'Workouts', 'No workouts in the last 7 days'], ['checkin', 'Check-ins', 'No check-ins in the last 7 days'], ['weighin', 'Weigh-ins', 'No weigh-ins in the last 7 days'], ['appraisal', 'Appraisals', 'No appraisals in the last 7 days']]
const ICONS: Record<ActivityKind, string> = { workout: 'dumbbell', checkin: 'check', weighin: 'chart', appraisal: 'doc' }
const FIRST = 5

/** What clients have been doing: workouts, check-ins, weigh-ins and measurements, newest first. */
export default function ActivityFeed({ clients }: { clients: Record<string, Profile> }) {
  const { data, error, reload } = useLoad(recentActivity)
  const [kind, setKind] = useState<'all' | ActivityKind>('all')
  const [more, setMore] = useState(false)
  // Catch up when she comes back to a tab she left open, or marks a check-in reviewed
  useEffect(() => {
    const f = () => { if (document.visibilityState === 'visible') reload() }
    document.addEventListener('visibilitychange', f); window.addEventListener('reviews-changed', reload)
    return () => { document.removeEventListener('visibilitychange', f); window.removeEventListener('reviews-changed', reload) }
  }, [reload])

  const items = (data ?? []).filter((a) => clients[a.client_id] && (kind === 'all' || a.kind === kind))
  const days: { day: string; items: Activity[] }[] = []
  for (const a of more ? items : items.slice(0, FIRST)) {
    if (days[days.length - 1]?.day !== a.day) days.push({ day: a.day, items: [] })
    days[days.length - 1].items.push(a)
  }
  const today = isoDay()
  const yesterday = isoDay(addDays(new Date(), -1))
  const label = (d: string) => (d === today ? 'Today' : d === yesterday ? 'Yesterday' : nice(d, { weekday: 'long', day: 'numeric', month: 'long' }))

  return (
    <div className="card" id="activity">
      <div className="between"><h2>Client activity</h2><span className="small muted">Last {ACTIVITY_DAYS} days</span></div>
      <div className="chips" style={{ padding: '10px 0 4px' }}>
        {KINDS.map(([k, name]) => <button key={k} className={`chip ${kind === k ? 'on' : ''}`} aria-pressed={kind === k} onClick={() => { setKind(k); setMore(false) }}>{name}</button>)}
      </div>
      {!data ? (error ? <Empty>Couldn't load activity. <button className="linkbtn" onClick={reload}>Try again</button></Empty> : <Loading />)
        : items.length === 0 ? <Empty>{KINDS.find(([k]) => k === kind)![2]}</Empty>
        : days.map((d) => (
          <div key={d.day} style={{ paddingTop: 12 }}>
            <div className="small muted" style={{ fontWeight: 600, paddingBottom: 6 }}>{label(d.day)}</div>
            {d.items.map((a) => (
              <Link key={a.kind + a.id} to={a.to} className="item">
                <span className="icon-chip"><Icon name={ICONS[a.kind]} /></span>
                <span style={{ flex: 1, minWidth: 0, overflowWrap: 'anywhere' }}><b>{clients[a.client_id].full_name || clients[a.client_id].email}</b> {a.what}{a.detail && <><br /><span className="small muted">{a.detail}</span></>}</span>
                {a.timed && <span className="small muted" style={{ whiteSpace: 'nowrap' }}>{new Date(a.at).toLocaleTimeString('en-AU', { hour: 'numeric', minute: '2-digit' })}</span>}
              </Link>
            ))}
          </div>
        ))}
      {!more && items.length > FIRST && <button className="btn ghost sm" style={{ marginTop: 12 }} onClick={() => setMore(true)}>Show {items.length - FIRST} more</button>}
    </div>
  )
}
