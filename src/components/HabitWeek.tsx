import { useEffect, useState } from 'react'
import { supabase } from '../lib/supabase'
import type { Habit, HabitLog } from '../lib/types'
import { isoDay, weekDays } from '../lib/dates'
import { Empty } from './ui'

/** A client's habits with a Monday to Sunday row of dots. Coach view is read only. */
export default function HabitWeek({ clientId, big = false, onCount }: { clientId: string; big?: boolean; onCount?: (done: number, total: number) => void }) {
  const [habits, setHabits] = useState<Habit[]>([])
  const [logs, setLogs] = useState<HabitLog[]>([])
  const days = weekDays()
  const today = isoDay()

  useEffect(() => {
    supabase.from('habits').select('*').eq('client_id', clientId).eq('active', true).order('sort').then(({ data }) => setHabits((data as Habit[]) ?? []))
    supabase.from('habit_logs').select('*').eq('client_id', clientId).gte('day', isoDay(days[0])).then(({ data }) => setLogs((data as HabitLog[]) ?? []))
  }, [clientId]) // eslint-disable-line react-hooks/exhaustive-deps

  const done = (h: string, d: string) => logs.some((l) => l.habit_id === h && l.day === d && l.done)
  useEffect(() => { onCount?.(habits.filter((h) => done(h.id, today)).length, habits.length) }) // eslint-disable-line react-hooks/exhaustive-deps

  if (!habits.length) return <Empty>No habits set yet.</Empty>
  return (
    <div className="list">
      {habits.map((h) => {
        const streakDays = days.filter((d) => done(h.id, isoDay(d))).length
        return (
          <div key={h.id} className="row" style={{ padding: '14px 0', flexWrap: 'wrap' }}>
            <div style={{ flex: '1 1 160px', minWidth: 0 }}>
              <div style={{ fontWeight: 600 }}>{h.name}</div>
              {big && <div className="small muted">{streakDays} of 7 days this week</div>}
            </div>
            <div className="row" style={{ gap: big ? 10 : 6 }}>
              {days.map((d) => {
                const id = isoDay(d)
                const cls = done(h.id, id) ? 'on' : id > today ? 'future' : ''
                return (
                  <span key={id} style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 2, fontSize: 12 }}>
                    <span className={`dot ${cls}`} style={big ? { width: 30, height: 30 } : undefined} title={d.toLocaleDateString('en-AU', { weekday: 'long' })} />
                    {big && d.toLocaleDateString('en-AU', { weekday: 'narrow' })}
                  </span>
                )
              })}
            </div>
          </div>
        )
      })}
    </div>
  )
}
