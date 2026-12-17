import { useEffect, useState } from 'react'
import { NavLink, Outlet, useLocation } from 'react-router-dom'
import { supabase } from '../lib/supabase'
import { useAuth } from '../lib/auth'
import { DEFAULT_QUESTIONS } from '../lib/defaults'
import { Icon } from '../components/ui'

export default function CoachLayout() {
  const { profile } = useAuth()
  const loc = useLocation()
  const [counts, setCounts] = useState({ review: 0, unread: 0 })

  useEffect(() => {
    if (!profile) return
    Promise.all([
      supabase.from('checkins').select('id', { count: 'exact', head: true }).is('reviewed_at', null),
      supabase.from('messages').select('id', { count: 'exact', head: true }).is('read_at', null).neq('sender_id', profile.id),
    ]).then(([a, b]) => setCounts({ review: a.count ?? 0, unread: b.count ?? 0 }))
  }, [profile, loc.pathname])

  // Make sure there is always a check-in form to start from
  useEffect(() => {
    if (!profile) return
    supabase.from('checkin_forms').select('id').limit(1).then(({ data }) => {
      if (data && data.length === 0) supabase.from('checkin_forms').insert({ title: 'Weekly check-in', questions: DEFAULT_QUESTIONS, is_default: true }).then(() => {})
    })
  }, [profile])

  const link = (to: string, icon: string, label: string, badge?: number) => (
    <NavLink to={to} end={to === '/'} className={({ isActive }) => (isActive ? 'active' : '')}>
      <Icon name={icon} />{label}{badge ? <span className="badge">{badge}</span> : null}
    </NavLink>
  )

  return (
    <div className="shell">
      <nav className="side" aria-label="Main">
        <div className="brand">Sammie <em className="accent">Coaching</em><div className="small muted" style={{ fontFamily: 'var(--sans)', marginTop: 4 }}>Coach portal</div></div>
        {link('/', 'grid', 'Overview')}
        {link('/clients', 'users', 'Clients')}
        {link('/workouts', 'dumbbell', 'Workouts')}
        {link('/nutrition', 'leaf', 'Nutrition')}
        {link('/checkins', 'check', 'Check-ins', counts.review)}
        {link('/messages', 'chat', 'Messages', counts.unread)}
        {link('/tasks', 'list', 'Tasks')}
        {link('/forms', 'form', 'Check-in forms')}
        {link('/settings', 'user', 'Settings')}
      </nav>
      <main className="main"><Outlet /></main>
    </div>
  )
}
