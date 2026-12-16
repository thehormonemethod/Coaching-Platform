import { supabase } from '../lib/supabase'
import type { Checkin, Profile } from '../lib/types'
import { addDays, isoDay, nextDue } from '../lib/dates'

/** Is this week's check-in done? A check-in counts for the 6 days before its due day and the due day itself. */
export async function checkinStatus(p: Profile) {
  const today = new Date()
  const due = nextDue(p.checkin_day, today)
  const windowStart = addDays(due, -6)
  const { data } = await supabase.from('checkins').select('*').eq('client_id', p.id).order('submitted_at', { ascending: false }).limit(20)
  const all = (data ?? []) as Checkin[]
  const thisWeek = all.find((c) => isoDay(new Date(c.submitted_at)) >= isoDay(windowStart))
  return { due, done: Boolean(thisWeek), dueToday: isoDay(due) === isoDay(today), all }
}
