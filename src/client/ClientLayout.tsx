import { useEffect, useState } from 'react'
import { NavLink, Outlet, useLocation } from 'react-router-dom'
import { supabase } from '../lib/supabase'
import { useAuth } from '../lib/auth'
import { Icon } from '../components/ui'
import { markRead } from '../lib/notices'
import { BackToCoach } from '../components/AccountSwap'

export default function ClientLayout() {
  const { profile } = useAuth()
  const loc = useLocation()
  const [unread, setUnread] = useState(0)
  useEffect(() => {
    if (!profile) return
    supabase.from('messages').select('id', { count: 'exact', head: true }).eq('client_id', profile.id).is('read_at', null).neq('sender_id', profile.id)
      .then(({ count }) => setUnread(count ?? 0))
  }, [profile, loc.pathname])
  // Opened from a phone notification: that notice is read now.
  const opened = new URLSearchParams(loc.search).get('n')
  useEffect(() => { if (opened) markRead([opened]) }, [opened])
  const tab = (to: string, icon: string, label: string, badge = 0) => (
    <NavLink to={to} end={to === '/'} className={({ isActive }) => (isActive ? 'active' : '')}>
      <span className="ic" style={{ position: 'relative' }}><Icon name={icon} />{badge > 0 && <span className="badge" style={{ position: 'absolute', top: -4, right: -2, fontSize: 10, padding: '0 5px', minWidth: 16 }}>{badge}</span>}</span>{label}
    </NavLink>
  )
  return (
    <div className="phone">
      <BackToCoach />
      <main><Outlet /></main>
      <div className="tabbar"><nav aria-label="Main">
        {tab('/', 'home', 'Home')}
        {tab('/train', 'dumbbell', 'Train')}
        {tab('/food', 'leaf', 'Food')}
        {tab('/checkin', 'check', 'Check-in')}
        {tab('/protocols', 'doc', 'Library')}
        {tab('/chat', 'chat', 'Chat', unread)}
      </nav></div>
    </div>
  )
}
