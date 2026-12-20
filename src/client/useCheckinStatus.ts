import { supabase } from '../lib/supabase'
import type { Checkin, Profile } from '../lib/types'
import { isoDay, nice } from '../lib/dates'
import { addDaysIso, nextDueIso } from '../lib/schedule'

const pretty = (iso: string) => nice(iso + 'T12:00:00', { weekday: 'long', day: 'numeric', month: 'short' })

/** Is the upcoming check-in done? A check-in counts for the 6 days before its due day and the due day itself. */
export async function checkinStatus(p: Profile) {
  const today = isoDay()
  const due = nextDueIso(p, today)
  const windowStart = addDaysIso(due, -6)
  const { data } = await supabase.from('checkins').select('*').eq('client_id', p.id).eq('kind', 'checkin').order('submitted_at', { ascending: false }).limit(20)
  const all = (data ?? []) as Checkin[]
  const done = all.some((c) => isoDay(new Date(c.submitted_at)) >= windowStart)
  const following = nextDueIso(p, addDaysIso(due, 1))
  const dueToday = due === today
  return { due, done, dueToday, all, dueLabel: dueToday ? 'today' : pretty(due), nextLabel: pretty(done ? following : due) }
}
