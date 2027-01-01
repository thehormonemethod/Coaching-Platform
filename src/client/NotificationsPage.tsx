import { useEffect } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { useAuth } from '../lib/auth'
import { useLoad } from '../lib/data'
import { loadNotices, markRead, noticeIcon, noticeTime, type Notice } from '../lib/notices'
import { viewAs } from '../lib/viewAs'
import { Empty, Icon, Loading } from '../components/ui'

/** Loads her notices, and again whenever she comes back to the app. */
function useNotices() {
  const { profile } = useAuth()
  const id = profile!.id
  const { data, reload } = useLoad(() => loadNotices(id), [id])
  useEffect(() => {
    const again = () => { if (document.visibilityState === 'visible') reload() }
    document.addEventListener('visibilitychange', again)
    return () => document.removeEventListener('visibilitychange', again)
  }, [reload])
  return { data, reload }
}

/** The bell on her Home screen, with how many notices are new. */
export function Bell() {
  const { data } = useNotices()
  const count = data?.filter((n) => !n.read_at).length ?? 0
  return (
    <Link to="/notifications" className="bell" aria-label={count ? `Notifications, ${count} new` : 'Notifications'}>
      <Icon name="bell" size={22} />
      {count > 0 && <span className="bell-count">{count > 9 ? '9+' : count}</span>}
    </Link>
  )
}

/** Everything she has been told in the last 30 days, even if her phone never showed it. */
export default function NotificationsPage() {
  const nav = useNavigate()
  const { data, reload } = useNotices()
  if (!data) return <Loading />
  const fresh = data.filter((n) => !n.read_at)
  const old = data.filter((n) => n.read_at)
  function open(n: Notice) { if (!n.read_at) markRead([n.id]); nav(n.url) }
  const list = (title: string, rows: Notice[]) => rows.length > 0 && (
    <div className="card tight" style={{ paddingBottom: 4 }}>
      <h2 style={{ marginBottom: 6 }}>{title}</h2>
      {rows.map((n) => (
        <button key={n.id} className="item" style={{ alignItems: 'flex-start' }} onClick={() => open(n)}>
          <span className="icon-chip" style={n.read_at ? undefined : { background: 'var(--petal)' }}><Icon name={noticeIcon(n.url)} /></span>
          <span style={{ flex: 1, minWidth: 0, overflowWrap: 'anywhere' }}>
            <span style={{ display: 'block', fontWeight: n.read_at ? 500 : 700 }}>{n.title}</span>
            {n.body && <span className="notice-body">{n.body}</span>}
            <span className="small muted" style={{ display: 'block', marginTop: 2 }}>{noticeTime(n.created_at)}</span>
          </span>
          {!n.read_at && <span role="img" aria-label="New" style={{ width: 9, height: 9, borderRadius: 99, background: 'var(--berry)', flex: 'none', marginTop: 7 }} />}
        </button>
      ))}
    </div>
  )
  return (
    <>
      <Link to="/" className="small" style={{ fontWeight: 600, color: 'var(--berry)', textDecoration: 'none' }}>‹ Home</Link>
      <div className="between" style={{ alignItems: 'flex-end' }}>
        <h1 style={{ fontSize: 32 }}>Your <em className="accent">notifications</em></h1>
        {fresh.length > 0 && <button className="linkbtn small" style={{ flex: 'none' }} onClick={async () => { await markRead(fresh.map((n) => n.id)); reload() }}>Mark all read</button>}
      </div>
      {viewAs ? <div className="card tight"><Empty>This list is private to her phone, so it can't be shown here.</Empty></div> : data.length === 0 && <div className="card tight"><Empty>Nothing yet. Messages, reviews and reminders from Sammie will show up here 🤎</Empty></div>}
      {list('New', fresh)}
      {list('Earlier', old)}
      {data.length > 0 && <p className="small muted" style={{ margin: 0, textAlign: 'center' }}>Everything from the last 30 days stays here, even if your phone didn't buzz.</p>}
    </>
  )
}
