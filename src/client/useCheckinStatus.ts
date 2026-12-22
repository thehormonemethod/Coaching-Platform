import { supabase } from '../lib/supabase'
import type { Checkin, Profile } from '../lib/types'
import { isoDay, nice } from '../lib/dates'
import { addDaysIso, cycle, DUE_HOUR, nextDueIso, OPENS_DAYS_BEFORE } from '../lib/schedule'

const pretty = (iso: string) => nice(iso + 'T12:00:00', { weekday: 'long', day: 'numeric', month: 'short' })
const time = DUE_HOUR > 12 ? `${DUE_HOUR - 12}pm` : `${DUE_HOUR}am`

/**
 * Where the client is with check-ins.
 * state: 'open' (send it now), 'done' (this one's in), 'late' (deadline passed, nothing sent), 'notyet' (next one hasn't opened).
 */
export async function checkinStatus(p: Profile) {
  const now = new Date()
  const today = isoDay(now)
  const c = cycle(p, today, now.getHours())
  const { data } = await supabase.from('checkins').select('*').eq('client_id', p.id).eq('kind', 'checkin').order('submitted_at', { ascending: false }).limit(20)
  const all = (data ?? []) as Checkin[]
  const sentSince = (iso: string) => all.some((x) => isoDay(new Date(x.submitted_at)) >= iso)
  const started = p.start_date ?? isoDay(new Date(p.created_at))

  let state: 'open' | 'done' | 'late' | 'notyet'
  if (c.isOpen) state = sentSince(c.nextOpens) ? 'done' : 'open'
  else if (c.lastOpened && sentSince(c.lastOpened)) state = 'done'
  else if (c.last && c.last >= started) state = 'late'
  else state = 'notyet'

  // After this one's in, point at the one after it.
  const upcoming = state === 'done' && c.isOpen ? nextDueIso(p, addDaysIso(c.next, 1)) : c.next
  const upcomingOpens = addDaysIso(upcoming, -OPENS_DAYS_BEFORE)
  return {
    state, all, done: state === 'done',
    due: c.next, dueToday: c.next === today,
    dueLabel: c.next === today ? `today by ${time}` : `${pretty(c.next)}, ${time}`,
    opensLabel: upcomingOpens === today ? 'today' : pretty(upcomingOpens),
    nextLabel: `${pretty(upcoming)}, ${time}`,
    lateLabel: c.last ? pretty(c.last) : '',
    untilLabel: pretty(c.next),
  }
}

/**
 * The weekly weigh-in opens every week on the day check-ins open (Monday for a Wednesday check-in) and stays open until the next one.
 * state: 'open' (do it now) or 'done' (this week's is in).
 */
export async function weighinStatus(p: Profile) {
  const today = isoDay()
  const weekly = { checkin_day: p.checkin_day, checkin_every: 1, checkin_anchor: p.checkin_anchor }
  let opened = addDaysIso(nextDueIso(weekly, today), -OPENS_DAYS_BEFORE)
  if (opened > today) opened = addDaysIso(opened, -7)
  const { data } = await supabase.from('checkins').select('id, submitted_at').eq('client_id', p.id).eq('kind', 'weighin').order('submitted_at', { ascending: false }).limit(1)
  const last = data?.[0]
  const done = !!last && isoDay(new Date(last.submitted_at)) >= opened
  const nextOpens = addDaysIso(opened, 7)
  return { state: done ? 'done' as const : 'open' as const, opened, nextOpensLabel: nextOpens === today ? 'today' : pretty(nextOpens) }
}
