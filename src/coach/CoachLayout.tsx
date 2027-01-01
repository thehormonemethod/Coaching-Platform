import { useEffect, useState } from 'react'
import { NavLink, Outlet, useLocation } from 'react-router-dom'
import { supabase } from '../lib/supabase'
import { useAuth } from '../lib/auth'
import { DEFAULT_QUESTIONS } from '../lib/defaults'
import { unreadMarks } from '../lib/unread'
import { Icon } from '../components/ui'
import { GROUP_COLOURS, type Group } from '../components/GroupView'
import { NewGroup } from './Groups'
import { useCoachSwap } from '../components/AccountSwap'

export default function CoachLayout() {
  const { profile } = useAuth()
  const loc = useLocation()
  const [counts, setCounts] = useState({ review: 0, unread: 0 })
  const [groups, setGroups] = useState<Group[]>([])
  const [newGroup, setNewGroup] = useState(false)
  const [menu, setMenu] = useState(false)
  const swap = useCoachSwap()
  useEffect(() => { setMenu(false) }, [loc.pathname])
  useEffect(() => {
    const load = () => supabase.from('groups').select('*').eq('archived', false).order('created_at').then(({ data }) => setGroups((data ?? []) as Group[]))
    load(); window.addEventListener('groups-changed', load)
    return () => window.removeEventListener('groups-changed', load)
  }, [])

  useEffect(() => {
    if (!profile) return
    const load = () => Promise.all([
      supabase.from('checkins').select('id', { count: 'exact', head: true }).eq('kind', 'checkin').is('reviewed_at', null),
      supabase.from('messages').select('id', { count: 'exact', head: true }).is('read_at', null).neq('sender_id', profile.id),
      unreadMarks(),
    ]).then(([a, b, m]) => setCounts({ review: a.count ?? 0, unread: (b.count ?? 0) + Object.keys(m).length }))
    load(); window.addEventListener('reviews-changed', load); window.addEventListener('unread-changed', load)
    return () => { window.removeEventListener('reviews-changed', load); window.removeEventListener('unread-changed', load) }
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

  const tab = (to: string, icon: string, label: string, badge = 0) => (
    <NavLink to={to} end={to === '/'} className={({ isActive }) => (isActive ? 'active' : '')}>
      <span className="ic" style={{ position: 'relative' }}><Icon name={icon} />{badge > 0 && <span className="badge" style={{ position: 'absolute', top: -4, right: -2, fontSize: 10, padding: '0 5px', minWidth: 16 }}>{badge}</span>}</span>{label}
    </NavLink>
  )

  // On a phone the open menu would sit on top of the swap login box
  const menuOpen = menu && !swap.dialog
  return (
    <div className={'shell' + (menuOpen ? ' menu-open' : '')}>
      <header className="coach-top">
        <div className="brand">Sammie <em className="accent">Coaching</em></div>
        <button className="btn ghost sm" aria-expanded={menu} onClick={() => setMenu(!menu)}>{menu ? 'Close' : 'Menu'}</button>
      </header>
      {menuOpen && <div className="coach-menu-back" onClick={() => setMenu(false)} />}
      <nav className="side" aria-label="Main">
        <div className="brand">Sammie <em className="accent">Coaching</em><div className="small muted" style={{ fontFamily: 'var(--sans)', marginTop: 4 }}>Coach portal</div></div>
        {swap.button}
        {link('/', 'grid', 'Overview')}
        {link('/clients', 'users', 'Clients')}
        {link('/workouts', 'dumbbell', 'Workouts')}
        {link('/nutrition', 'leaf', 'Nutrition')}
        {link('/resources', 'play', 'Resources')}
        {link('/checkins', 'check', 'Check-ins', counts.review)}
        {link('/messages', 'chat', 'Messages', counts.unread)}
        {link('/calendar', 'calendar', 'Calendar')}
        {link('/tasks', 'list', 'Tasks')}
        {link('/forms', 'form', 'Forms')}
        {link('/onboarding', 'bolt', 'Onboarding')}
        {link('/settings', 'user', 'Settings')}
        <div className="between" style={{ padding: '20px 14px 6px' }}><span style={{ fontSize: 12, fontWeight: 700, letterSpacing: '.2em', textTransform: 'uppercase', color: 'var(--muted)' }}>Groups</span><button className="iconbtn" style={{ width: 28, height: 28, color: 'var(--berry)' }} aria-label="New group" onClick={() => setNewGroup(true)}><Icon name="plus" size={16} /></button></div>
        {groups.map((g) => (
          <NavLink key={g.id} to={`/groups/${g.id}`} className={({ isActive }) => (isActive ? 'active' : '')}>
            <span style={{ width: 14, height: 14, borderRadius: 4, background: GROUP_COLOURS[g.colour] ?? 'var(--plum)', flex: 'none' }} /><span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{g.name}</span>
          </NavLink>
        ))}
        {groups.length === 0 && <button className="btn quiet sm" style={{ margin: '0 14px', alignSelf: 'flex-start' }} onClick={() => setNewGroup(true)}>+ New group</button>}
        {newGroup && <NewGroup onClose={() => setNewGroup(false)} />}
      </nav>
      {swap.dialog}
      <main className="main"><Outlet /></main>
      <div className="tabbar coach-tabbar"><nav aria-label="Quick">
        {tab('/', 'grid', 'Overview')}
        {tab('/messages', 'chat', 'Messages', counts.unread)}
        {tab('/checkins', 'check', 'Check-ins', counts.review)}
        {tab('/tasks', 'list', 'Tasks')}
        {tab('/clients', 'users', 'Clients')}
      </nav></div>
    </div>
  )
}
